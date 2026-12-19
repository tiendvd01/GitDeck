# Proposal

## Why

GitDeck chỉ cho biết có việc mới khi người dùng mở cửa sổ ra xem. Khi ai đó nhắc tên, giao việc, nhờ review hay trả lời trong một issue hoặc pull request, người dùng không biết cho tới lần mở app kế tiếp, và trong danh sách cũng không thấy lý do item đó cần mình. GitHub đã có sẵn danh sách thông báo của tài khoản, đọc được bằng token của GitHub CLI mà GitDeck đang dùng.

## What Changes

- GitDeck hỏi GitHub danh sách thông báo mà tài khoản GitHub CLI có tham gia (`participating`), ít nhất 60 giây một lần, kể cả khi cửa sổ đang ẩn, thu nhỏ hoặc không có focus. Request gửi kèm mốc `Last-Modified` lần trước, nên khi không có gì mới thì không tốn quota.
- Mỗi sự kiện mới (được nhắc tên, được giao, được nhờ review, có comment mới) trên issue hoặc pull request của một repo đã kết nối sinh một thông báo của hệ điều hành. Quá 3 sự kiện trong một lần hỏi thì gộp thành một thông báo "N new notifications". Lần hỏi đầu tiên chỉ ghi nhận, không báo gì.
- Bấm vào thông báo thì cửa sổ GitDeck hiện lên, nhận focus và mở item đó trong detail panel.
- Sau khi có sự kiện, GitDeck sync ngay các repo có sự kiện rồi nạp lại danh sách, để item hiện đúng trạng thái mới.
- Trong Inbox, item chưa đọc có sự kiện hiện lý do "Mentioned", "Assigned", "Review requested" hoặc "New comment" và nằm trong nhóm **Needs you**.
- Biểu tượng app trên Dock hoặc taskbar hiện số item chưa đọc có sự kiện.
- Trang **Settings › Notifications** mới: một công tắc chung (mặc định bật) và bốn công tắc theo loại sự kiện.
- Không làm: đánh dấu đã đọc trên GitHub, thông báo của repo chưa kết nối, tự mở app khi đăng nhập máy.

## Capabilities

### New Capabilities

- `notifications`: GitDeck nhận biết sự kiện cần người dùng từ danh sách thông báo của GitHub như thế nào, báo ra hệ điều hành ra sao, bấm vào thì mở gì, sự kiện hiện ở đâu trong Inbox và trên biểu tượng app, và người dùng bật tắt bằng cài đặt nào.

### Modified Capabilities

- `github-sync`: requirement "Sync nền theo trạng thái cửa sổ" đang cấm mọi sync nền khi cửa sổ bị ẩn. Thêm ngoại lệ: lần hỏi thông báo, và lần sync repo mà một thông báo vừa báo trỏ tới, vẫn chạy khi cửa sổ ẩn.

## Impact

- `src-tauri/migrations/0007_notifications.sql`: bảng các thread thông báo đã biết và bảng một dòng giữ cài đặt cùng mốc của lần hỏi gần nhất.
- `src-tauri/src/notifications.rs` (mới): quy tắc đổi một trang thread thành sự kiện, vòng hỏi định kỳ, gửi thông báo, các lệnh đọc và lưu cài đặt, lệnh đặt số trên biểu tượng app.
- `src-tauri/src/github.rs`: hàm đọc `GET /notifications` có `If-Modified-Since`, `Last-Modified` và `X-Poll-Interval`; `get` giữ nguyên kết quả cho các chỗ gọi cũ.
- `src-tauri/src/main.rs`: tách thân lệnh `sync_repositories` thành hàm dùng chung, đăng ký plugin, khởi động vòng hỏi trong `setup`, đăng ký lệnh mới.
- `src-tauri/src/model.rs`, `src-tauri/src/db.rs`, `src/api.ts`: `Dashboard` có thêm danh sách thread đã báo.
- `src/features/work-items/triage.ts`, `work-item-meta.tsx`: lý do của dòng và nhóm **Needs you** tính cả sự kiện.
- `src/features/settings/settings.tsx`: trang Notifications. `src/App.tsx`: nạp lại khi có sự kiện, mở item khi bấm thông báo, đặt số trên biểu tượng app.
- Dependency mới: crate `tauri-plugin-notification`. Không thêm gói npm.
- README: thêm một đoạn về thông báo.
- Test chỉ dùng dữ liệu giả (server HTTP local, file SQLite tạm, mock API). Không test nào gọi GitHub thật hay trung tâm thông báo thật của hệ điều hành.
