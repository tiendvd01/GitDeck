# Proposal

## Why

GitDeck sync mọi repo 5 phút một lần, mỗi lần ít nhất 2 request REST cho mỗi repo, kể cả khi không có gì đổi, và vẫn sync khi cửa sổ đang nằm sau app khác. Khi GitHub trả 502/503/504 hay mạng chập chờn, sync báo lỗi ngay. Sync nền cũng có thể tiêu hết quota REST, khiến ⌘R hay thêm repo bị rate limit. Orca và T3 Code đều đã giải các việc này bằng ETag, retry ngắn, poll theo focus và giữ quota; GitDeck áp dụng cùng cách.

## What Changes

- Request REST trang đầu của sync tăng dần gửi `If-None-Match` với ETag lần trước. GitHub trả 304 (không tính quota) thì coi như không có gì mới. ETag lưu trong SQLite theo repo và luồng (issues, pull requests), chỉ ghi khi trang đó đã lưu xong.
- Request đọc GitHub (REST GET và GraphQL query, không phải mutation) gặp 502, 503, 504 hoặc không kết nối được thì thử lại 2 lần, sau 250 ms rồi 1 s. Rate limit vẫn xử lý như cũ, không retry.
- Sync nền chạy theo focus: cửa sổ có focus thì 5 phút, hiện nhưng không focus thì 20 phút, bị ẩn (thu nhỏ) thì dừng. Khi cửa sổ có focus lại mà đã quá hạn thì sync ngay.
- Sync nền dừng khi quota REST (core) còn dưới 10% và chờ tới giờ reset, để phần còn lại cho thao tác của người dùng (⌘R, nút Sync, thêm repo). Việc dừng này không hiện như lỗi.
- Sync do người dùng bấm giữ nguyên hành vi.

## Capabilities

### New Capabilities

- `github-sync`: GitDeck lấy issue và pull request từ GitHub như thế nào: khi nào sync nền chạy, request có điều kiện (ETag), thử lại khi lỗi tạm thời, và cách giữ quota cho thao tác của người dùng.

### Modified Capabilities

Không có. Dự án chưa có spec chính nào.

## Impact

- `src-tauri/src/github.rs`: `GitHub::get` và `GitHub::graphql` (ETag, 304, retry, đọc header quota), `SourceProvider::page` nhận và trả ETag, thêm cách hỏi quota còn lại.
- `src-tauri/src/db.rs`: `sync_repository` truyền ETag, lưu ETag cùng transaction với trang, dừng sync nền khi chạm mức giữ quota. Fake provider trong test cập nhật theo trait mới.
- `src-tauri/src/main.rs`: lệnh `sync_repositories` nhận thêm `background`.
- `src-tauri/migrations/0006_sync_etags.sql`: bảng mới lưu ETag.
- `src/api.ts`, `src/App.tsx`: timer sync nền theo focus và visibility, gọi sync với `background`. Thêm một hàm thuần tính lúc đến hạn (có test).
- `src-tauri/Cargo.toml`: dev-dependency `tokio` thêm feature để chạy HTTP server giả trong test. Không thêm crate mới.
- README: mô tả lịch sync nền.
- Test chỉ dùng dữ liệu giả (server HTTP local, fake transport, mock API), không gọi GitHub thật.
