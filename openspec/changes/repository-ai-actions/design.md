# Design

## Context

Inspector mở item từ Inbox và từ board. GitDeck đã có lệnh Tauri gửi URL của item vào bản nháp T3 Code bằng deep link `t3code://new`. Settings › Repositories hiển thị các thiết lập của từng repository đã kết nối.

## Goals

- Dùng cùng một menu cho PR và issue ở mọi nơi mở Inspector.
- Nhóm action theo provider ADE và dùng chung nội dung mẫu giữa menu và form tạo action.
- Lưu prompt mẫu dùng chung và action riêng của repository trong SQLite.

## Decisions

### Mở bản nháp theo provider

Mỗi provider cung cấp tên hiển thị, mẫu và hàm mở bản nháp. Chọn action gọi `open_t3_item` với prompt đã cấu hình. Backend xác thực URL GitHub, bỏ query và fragment, thay `{{pr_link}}` hoặc `{{issue_link}}` bằng URL rồi mã hoá nội dung cho deep link. Các action tuỳ chỉnh có prompt cũ dùng URL nối sau prompt. T3 Code khớp repository với project và mở bản nháp chờ người dùng gửi.

### Lưu từng action riêng

Bảng `repository_ai_actions` liên kết với ID của repository. Mỗi lần lưu hoặc xoá tác động tới một action của repository đó. Ràng buộc khoá ngoại dọn action khi người dùng gỡ repository. Mở menu hoặc màn hình quản lý sẽ tải cấu hình hiện tại.

### Lưu prompt mẫu dùng chung

Settings › Repositories đặt danh sách project bên trái, cạnh cài đặt của repository đang chọn và các action tuỳ chỉnh. Trang **Settings › AI actions** hiện mẫu dùng chung theo provider và loại item. Bảng `ai_action_template_prompts` lưu prompt theo provider và ID ổn định của mẫu. **Reset to default** khôi phục prompt mặc định của app.

### Mẫu và thiết lập dùng chung kiểu item

Hai mẫu PR và hai mẫu issue dùng chung giữa menu và form. Chọn mẫu trong form tạo bản sao từ prompt dùng chung. Menu hiện cùng mẫu cho mọi repository, kể cả item đến từ board của repository chưa kết nối. Action tuỳ chỉnh được tải theo ID của repository đã sync hoặc slug của item đến từ board.

## Risks / Trade-offs

- Menu cho chọn mẫu khi tải được prompt chung. Người dùng có thể mở lại menu để thử lại nếu tải lỗi.
- Khi T3 Code mở thất bại, GitDeck hiện lỗi và cho phép chọn action lại.

## Migration Plan

Migration SQLite thêm bảng action tuỳ chỉnh và bảng prompt mẫu chung. GitDeck dùng prompt mặc định cho đến khi người dùng lưu prompt của mẫu.
