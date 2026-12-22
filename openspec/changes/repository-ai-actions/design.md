# Design

## Context

Inspector mở item từ Inbox và từ board. GitDeck đã có lệnh Tauri gửi URL của item vào bản nháp T3 Code bằng deep link `t3code://new`. Settings › Repositories hiển thị các thiết lập của từng repository đã kết nối.

## Goals

- Dùng cùng một menu cho PR và issue ở mọi nơi mở Inspector.
- Dùng chung nội dung mẫu giữa menu và form tạo action.
- Giữ prompt đã lưu trong SQLite cùng dữ liệu cục bộ của repository.

## Decisions

### Mở bản nháp qua lệnh T3 hiện có

Thêm tham số prompt tuỳ chọn vào `open_t3_item`. Backend xác thực URL GitHub như hiện tại, bỏ query và fragment, rồi ghép prompt với URL và mã hoá bằng bộ tạo query của deep link. Cách gọi này dùng quy tắc khớp project hiện có của T3 Code và để người dùng kiểm tra bản nháp trước khi gửi.

### Lưu từng action riêng

Bảng `repository_ai_actions` liên kết với ID của repository. Mỗi lần lưu hoặc xoá tác động tới một action của repository đó. Ràng buộc khoá ngoại dọn action khi người dùng gỡ repository. Mở menu hoặc màn hình quản lý sẽ tải cấu hình hiện tại.

### Mẫu và thiết lập dùng chung kiểu item

Hai mẫu PR và hai mẫu issue dùng chung giữa menu và form. Chọn mẫu trong form tạo bản sao có thể sửa. Menu lấy cấu hình theo ID của repository đã sync hoặc theo slug của item đến từ board. Mẫu sẵn dùng cho cả item thuộc repository chưa kết nối.

## Risks / Trade-offs

- Cấu hình tải chậm hoặc gặp lỗi. Mẫu và **Open in T3** vẫn dùng được. Menu tải lại cấu hình lần mở sau.
- T3 Code không mở được từ deep link. GitDeck hiện lỗi cùng cách thử lại và cho phép chọn action lại.

## Migration Plan

Migration SQLite thêm bảng action, để các repository hiện có dùng mẫu ngay và lưu action tuỳ chỉnh khi người dùng tạo.
