# Tasks

## 1. Dependency và lưu trữ

- [x] 1.1 Thêm crate `tauri-plugin-notification` vào `src-tauri/Cargo.toml` và đăng ký plugin trong `main.rs`. Đọc source của bản cài được để xác nhận cú bấm trên desktop tới `Notification::on_action`. Kiểm tra: `cargo check --manifest-path src-tauri/Cargo.toml` không báo lỗi ở các file của change này.
- [x] 1.2 Thêm `src-tauri/migrations/0007_notifications.sql`: bảng `notification_threads` và bảng một dòng `notification_settings` (các công tắc mặc định bật, `last_modified`, `polled_at`). Kiểm tra: test mở một file SQLite tạm đọc được cài đặt mặc định.

## 2. Đọc thông báo từ GitHub

- [x] 2.1 Trong `github.rs`: tách thân `get` thành hàm trong nhận điều kiện `(header, giá trị)` và trả body cùng header; `get` giữ nguyên kết quả. Thêm `GitHub::notifications(token, since)` đọc `GET /notifications?participating=true` với `If-Modified-Since`, `Last-Modified`, `X-Poll-Interval`. Kiểm tra bằng test với server giả: header `If-Modified-Since` được gửi, 304 cho `threads = None`, `X-Poll-Interval` được đọc; các test cũ của `github` vẫn qua.

## 3. Quy tắc sự kiện và lưu thread

- [x] 3.1 Tạo `src-tauri/src/notifications.rs` với hàm thuần đổi một trang thread cùng các thread đã biết thành sự kiện (theo design, mục 3) và hàm soạn tiêu đề, nội dung thông báo (quá 3 thì gộp). Kiểm tra bằng test: mention, assign, review request, comment trên thread đã biết, thread không đổi, repo chưa kết nối, chủ đề không phải issue hay pull request, loại bị tắt, lần đầu; 3 sự kiện ra 3 thông báo, 5 sự kiện ra 1 thông báo "5 new notifications".
- [x] 3.2 Hàm lưu một trang: đọc cài đặt và thread đã biết, tính sự kiện, ghi thread cùng mốc mới trong một transaction, trả về các sự kiện vừa ghi nhận. Đọc và lưu cài đặt; bật lại công tắc chung thì xoá mốc. Kiểm tra bằng test với SQLite tạm: lần đầu không có sự kiện, lần sau có; cài đặt giữ được sau khi mở lại file; bật lại công tắc chung thì lần hỏi kế tiếp là lần đầu.
- [x] 3.3 `Dashboard` (`model.rs`, `db::dashboard`) có thêm danh sách thread đã báo, `url` ghép từ `web_url` của repo. Kiểm tra trong test ở 3.2: dashboard trả đúng URL và loại sự kiện, và không trả thread chưa có sự kiện.

## 4. Vòng hỏi, thông báo và cú bấm

- [x] 4.1 Tách thân lệnh `sync_repositories` thành hàm nhận `&AppState`; lệnh gọi lại hàm đó. Kiểm tra: `cargo check` không báo lỗi ở `main.rs` do thay đổi này, lệnh giữ nguyên tham số và kết quả.
- [x] 4.2 Vòng hỏi tokio khởi động trong `setup`: bỏ qua khi công tắc chung tắt hoặc không có token GitHub CLI, ngủ `max(60 s, X-Poll-Interval)`, nuốt mọi lỗi. Khi có sự kiện: xin quyền, gửi thông báo (mang `extra.url`), sync các repo có sự kiện với `background = true`, phát event `notified`. Kiểm tra: `cargo check` qua; đọc lại code xác nhận không đường nào đưa lỗi ra frontend.
- [x] 4.3 Đăng ký `on_action` trong `setup`: hiện cửa sổ, đưa focus về, phát event `open-item` với URL của item. Kiểm tra: `cargo check` qua; người dùng thử bằng tay trên app thật (xem Workflow follow-up).
- [x] 4.4 Các lệnh `notification_settings`, `save_notification_settings`, `set_badge` và đăng ký chúng trong `generate_handler!`. Kiểm tra: `cargo check` qua.

## 5. Frontend

- [x] 5.1 `src/api.ts`: kiểu `NotifiedThread`, `NotificationSettings`, trường `Dashboard.notifications`, các hàm `notificationSettings`, `saveNotificationSettings`, `setBadge`, `onNotified`, `onOpenItem`. Cập nhật `empty` trong `App.tsx`, `fakeDashboard` và mock trong `App.test.tsx`. Kiểm tra: `npx tsc --noEmit` không báo lỗi ở các file này.
- [x] 5.2 `triage.ts`: `describe` nhận thêm thread đã báo và đặt `event` khi item chưa đọc và sự kiện xảy ra sau lần đọc gần nhất; `groupItems` đưa item có `event` vào **Needs you**; `reasonFor` trả lý do theo sự kiện. `work-item-meta.tsx`: biểu tượng cho các lý do mới. Kiểm tra: `npx vitest run src/features/work-items/triage.test.ts` qua, gồm các ca mới (có sự kiện, đã đọc, sự kiện cũ hơn lần đọc, snooze được ưu tiên).
- [x] 5.3 `App.tsx`: nghe `notified` để nạp lại dashboard; nghe `open-item` để rời Settings và mở item trong detail panel (chờ tối đa 30 giây cho item xuất hiện); gọi `setBadge` khi số item đang mở, chưa đọc, có sự kiện đổi. Kiểm tra: `npx vitest run src/App.test.tsx` qua, gồm test mở item khi có `open-item` và test gọi `setBadge`.
- [x] 5.4 Trang **Settings › Notifications**: công tắc chung và bốn công tắc theo loại (cao ít nhất 24 px, `role="switch"`), khoá bốn công tắc khi công tắc chung tắt, hiện lỗi và trả về giá trị đã lưu khi lưu hỏng. Kiểm tra: trang xuất hiện trong command palette ("Settings: Notifications") và `npx tsc --noEmit` không báo lỗi ở `settings.tsx`.

## 6. Tài liệu và kiểm tra tổng

- [x] 6.1 README: thêm một đoạn trong mục "Use GitDeck" về thông báo (nguồn, loại sự kiện, bấm để mở, số trên biểu tượng, trang cài đặt). Kiểm tra: đoạn văn nói đúng "about once a minute" và "more than 3".
- [x] 6.2 Chạy `openspec validate add-notifications --strict`; qua.

## Workflow follow-up

- Một lần chạy đầy đủ `pnpm test`, `npm run build` và `cargo test` diễn ra sau khi mọi agent xong việc.
- Người dùng thử bằng tay trên app thật: nhận thông báo, bấm để mở item, số trên Dock, bật tắt từng công tắc. Agent không gọi GitHub thật và không thử được với trung tâm thông báo của hệ điều hành.
- Archive change sau khi đã merge và người dùng đồng ý.
