# Tasks

## 1. Biểu tượng khay và menu

- [x] 1.1 Bật feature `tray-icon` của crate `tauri` trong `src-tauri/Cargo.toml`. Kiểm tra: `cargo check --manifest-path src-tauri/Cargo.toml` qua.
- [x] 1.2 Tạo `src-tauri/src/tray.rs`: dựng biểu tượng bằng biểu tượng của app (`default_window_icon`, không cần `image-png`) và menu "Open GitDeck", tối đa 5 item được báo gần nhất, "Sync Now", "Quit GitDeck". Id của mọi mục bắt đầu bằng `tray-`, vì handler menu của Tauri là chung cho cả app và handler của menu bar chuyển mọi id sang frontend. Kiểm tra: `cargo check` qua; đọc lại code xác nhận không id nào trùng id lệnh trong `src/App.tsx`.
- [x] 1.3 Xử lý mục được chọn: "Open GitDeck" hiện và focus cửa sổ; mục item phát event `open-item` với URL của item (cùng đường với bấm thông báo); "Sync Now" phát event `menu` có sẵn với id `sync`; "Quit GitDeck" thoát app. Kiểm tra: `cargo check` qua; người dùng thử bằng tay (xem Workflow follow-up).
- [x] 1.4 Dựng khay lúc khởi động với các item đã báo trong SQLite, dựng lại menu sau mỗi lần vòng hỏi ghi nhận sự kiện, và cập nhật tooltip cùng chữ cạnh biểu tượng (macOS) trong lệnh `set_badge`. Kiểm tra: `cargo check` qua; `set_badge` vẫn xoá số khi nhận 0.

## 2. Chạy nền khi đóng cửa sổ

- [x] 2.1 Xử lý `WindowEvent::CloseRequested`: khi cài đặt chạy nền bật và khay tồn tại thì chặn đóng và ẩn cửa sổ; ngược lại để cửa sổ đóng như cũ. Kiểm tra: `cargo check` qua; đọc lại code xác nhận nhánh "không có khay" không chặn đóng.
- [x] 2.2 Đổi cuối `main()` thành `.build(...)` rồi `.run(|app, event| ...)` và xử lý `RunEvent::Reopen` trên macOS: hiện và focus cửa sổ. Kiểm tra: `cargo check` qua trên macOS.
- [x] 2.3 Cài đặt `keep_running` (mặc định bật) lưu cùng cài đặt thông báo; lưu cài đặt thì đổi cờ đang dùng và ẩn hoặc hiện khay ngay. Thêm công tắc "Keep running in the background when the window is closed" trên trang Notifications. Kiểm tra: test SQLite của `notifications` xác nhận `keep_running` giữ được sau khi mở lại file; `npx vitest run src/App.test.tsx` qua.

## 3. Tài liệu và kiểm tra tổng

- [x] 3.1 README: thêm một đoạn trong mục "Use GitDeck" về biểu tượng khay, menu của nó, việc đóng cửa sổ không thoát app và cài đặt tắt việc đó. Kiểm tra: đoạn văn nêu đúng tên các mục menu và tên cài đặt.
- [x] 3.2 Chạy `openspec validate add-tray --strict`; qua.

## Workflow follow-up

- Một lần chạy đầy đủ `pnpm test`, `npm run build` và `cargo test` diễn ra sau khi mọi agent xong việc.
- Người dùng thử bằng tay trên app thật: biểu tượng khay và số đếm, từng mục menu, đóng cửa sổ rồi mở lại từ Dock và từ khay, ⌘Q, bật tắt cài đặt. Agent không chạy được app.
- Archive change sau `add-notifications`, khi đã merge và người dùng đồng ý.
