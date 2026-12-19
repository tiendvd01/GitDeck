# Tasks

## 1. Server giả cho test Rust

- [x] 1.1 Thêm `api_base` vào `GitHub` (mặc định `https://api.github.com`, dùng cho cả REST và GraphQL) cùng constructor `#[cfg(test)]`. Bật thêm `net` và `rt-multi-thread` cho dev-dependency `tokio`. Viết helper server HTTP tối giản: trả các response viết sẵn theo thứ tự và ghi lại request nhận được. Kiểm tra: `cargo test --locked` vẫn qua, và một test dùng helper đọc được `repository()` từ server giả.

## 2. Thử lại khi lỗi tạm thời

- [x] 2.1 Trong `GitHub::get`: thử lại tối đa 2 lần (250 ms, 1 s; trong test là 0) khi gặp 502, 503, 504 hoặc lỗi kết nối. 401, 404 và rate limit vẫn trả lỗi ngay. Kiểm tra bằng test với server giả: 502 rồi 200 thì thành công sau đúng 2 request; 503 ×3 thì lỗi sau đúng 3 request; 404 thì lỗi sau 1 request.
- [x] 2.2 Trong `GitHub::graphql`: retry giống trên nhưng chỉ khi văn bản query không bắt đầu bằng `mutation`, kèm comment `shortcut:`. Kiểm tra bằng test: query gặp 502 rồi 200 thì thành công; mutation gặp 502 thì lỗi sau đúng 1 request.

## 3. ETag cho sync tăng dần

- [x] 3.1 Thêm migration `src-tauri/migrations/0006_sync_etags.sql`: bảng `repository_etags (repository_id, stream, etag)`, khoá chính `(repository_id, stream)`, `ON DELETE CASCADE`. Kiểm tra: test mở DB mới chạy migration thành công, và xoá repo thì xoá luôn dòng ETag.
- [x] 3.2 `GitHub::get` nhận ETag tuỳ chọn. Khi có thì gửi `If-None-Match`, trả lại ETag của response, và coi 304 là "không đổi". `SourceProvider::page` nhận `etag` và trả `RemotePage.etag`; 304 cho ra trang rỗng với `has_next = false`. Cập nhật mọi fake provider. Kiểm tra bằng test với server giả: header `If-None-Match` được gửi, và 304 cho ra trang rỗng.
- [x] 3.3 `db::sync_repository` chỉ đọc ETag cho trang 1 của sync tăng dần, và ghi ETag mới trong cùng transaction với `save_sync_page`. Kiểm tra bằng test với fake provider: lần sync đầu không gửi ETag; lần sau gửi đúng ETag đã lưu; 304 không đổi item nào và vẫn cập nhật `last_synced_at`; khi lưu trang lỗi thì ETag cũ được giữ.

## 4. Giữ quota cho sync nền

- [x] 4.1 `GitHub` ghi `x-ratelimit-limit/remaining/reset/resource` của mọi response REST (kể cả 304 và lỗi) theo token, chỉ cho resource `core`, và cài `SourceProvider::quota_reserve_until`: trả giờ reset khi `remaining < limit / 10` và giờ reset ở tương lai. Kiểm tra bằng test với server giả: 400/5000 thì trả `Some(reset)`; 600/5000 thì `None`; reset đã qua thì `None`; token khác thì `None`.
- [x] 4.2 Thêm lỗi `QuotaReserved { until }`. `db::sync_repository(…, background)` kiểm tra quota trước mỗi trang khi chạy nền và không ghi `retry_at`. `with_fallback` dừng ở `QuotaReserved`. `sync_repositories` nhận `background: Option<bool>`, gặp `QuotaReserved` thì không ghi `sync_error`. Kiểm tra bằng test: sync nền với fake báo quota thấp thì dừng trước request đầu, các trang đã lưu được giữ và `sync_error` vẫn là NULL; sync không phải nền thì vẫn chạy; `with_fallback` không thử token kế tiếp.

## 5. Lịch sync nền ở frontend

- [x] 5.1 Thêm `src/lib/sync-schedule.ts` với hàm `syncDue({ lastSyncAt, now, focused, hidden })` (focus thì 5 phút, không focus thì 20 phút, ẩn thì không bao giờ) và test Vitest đủ các nhánh, gồm cả đúng ngưỡng. Kiểm tra: `pnpm test` qua.
- [x] 5.2 `api.sync(repoId, background = false)` truyền `background` vào `sync_repositories`. Trong `App.tsx`, thay interval 5 phút bằng bộ kiểm tra 30 giây cộng các listener `focus` và `visibilitychange`, dùng `syncDue`. `lastSyncAt` được cập nhật khi mọi lần sync kết thúc. Sync lúc khởi động và sync theo lịch gọi với `background = true`; ⌘R, nút Sync và sync sau khi thêm repo giữ `false`. Kiểm tra: `pnpm test` và `npm run build` qua, và test hiện có mock `api.sync` vẫn đúng.
- [x] 5.3 Cập nhật README (mục sync) mô tả lịch sync nền theo focus, ETag, retry và việc giữ quota. Kiểm tra: README nói đúng các con số 5 phút / 20 phút / 10%.

## 6. Kiểm tra tổng

- [x] 6.1 Chạy `pnpm test`, `npm run build` và `cargo test --locked --manifest-path src-tauri/Cargo.toml`; tất cả qua. Không có test nào gọi `api.github.com` (kiểm tra bằng `rg "api.github.com" src-tauri/src` chỉ còn ở giá trị mặc định).
- [x] 6.2 Chạy `openspec validate harden-github-sync --strict`; qua.

## Workflow follow-up

- Người dùng thử bằng tay trên app thật (focus, thu nhỏ, ⌘R) với tài khoản của họ; agent không gọi GitHub thật.
- Archive change sau khi đã merge và người dùng đồng ý.
