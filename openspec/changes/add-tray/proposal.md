# Proposal

## Why

Thông báo (change `add-notifications`) chỉ tới khi GitDeck còn chạy, nhưng hiện nay đóng cửa sổ là thoát app. Người dùng cần một cách để app sống tiếp sau khi đóng cửa sổ, nhìn nhanh số việc cần mình và mở lại item vừa được báo mà không phải tìm cửa sổ.

## What Changes

- Thêm biểu tượng ở menu bar (macOS) hoặc khay hệ thống (Windows, Linux), dùng biểu tượng của app. Tooltip của nó, và trên macOS cả chữ cạnh biểu tượng, hiện số item chưa đọc có sự kiện khi số đó khác 0.
- Menu của biểu tượng: "Open GitDeck", tối đa 5 item được báo gần nhất (chọn một item thì mở nó giống như bấm thông báo của nó), "Sync Now", "Quit GitDeck".
- Đóng cửa sổ thì cửa sổ bị ẩn chứ app không thoát, nên việc hỏi thông báo vẫn chạy. Trên macOS, bấm biểu tượng Dock thì cửa sổ hiện lại. ⌘Q và "Quit GitDeck" thoát thật.
- Một cài đặt mới trên trang **Settings › Notifications**: "Keep running in the background when the window is closed", mặc định bật. Tắt thì đóng cửa sổ là thoát như hiện nay và biểu tượng khay không hiện.
- Không làm: tự mở app khi đăng nhập máy, ẩn biểu tượng Dock, đổi biểu tượng khay theo trạng thái.

## Capabilities

### New Capabilities

- `app-tray`: biểu tượng menu bar hoặc khay hệ thống của GitDeck (số đếm, menu, các mục mở item), và việc app chạy tiếp ở nền khi cửa sổ bị đóng cùng cài đặt bật tắt nó.

### Modified Capabilities

Không có. Việc hỏi thông báo khi cửa sổ ẩn đã được quy định trong change `add-notifications`.

## Impact

- `src-tauri/Cargo.toml`: bật feature `tray-icon` của crate `tauri` có sẵn. Không thêm crate hay gói npm.
- `src-tauri/src/tray.rs` (mới): dựng biểu tượng và menu, xử lý mục được chọn, giữ cờ "chạy nền", xử lý sự kiện đóng cửa sổ.
- `src-tauri/src/main.rs`: nối sự kiện đóng cửa sổ, đổi `.run(...)` thành `.build(...)` rồi `.run(...)` để nhận sự kiện Reopen của macOS.
- `src-tauri/src/notifications.rs`: dựng khay lúc khởi động, cập nhật menu sau mỗi lần có sự kiện, cập nhật số đếm cùng lúc với số trên Dock, áp dụng cài đặt khi lưu.
- `src-tauri/migrations/0007_notifications.sql`: cột `keep_running` trong bảng cài đặt thông báo (cùng migration với `add-notifications`, vì hai change được làm chung một đợt).
- `src/features/settings/settings.tsx`: thêm một công tắc trên trang Notifications.
- README: thêm một đoạn về biểu tượng khay và việc chạy nền.
- Phụ thuộc change `add-notifications`: dùng danh sách thread đã báo, event `open-item` và lệnh `set_badge` của change đó.
