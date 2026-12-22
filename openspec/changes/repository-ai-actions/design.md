# Design

## Context

Inspector mở item từ Inbox và từ board. GitDeck đã có lệnh Tauri gửi URL của item vào bản nháp T3 Code bằng deep link `t3code://new`. Settings › Repositories hiển thị các thiết lập của từng repository đã kết nối.

## Goals

- Dùng cùng một menu cho PR và issue ở mọi nơi mở Inspector.
- Nhóm action theo provider ADE trong menu.
- Lưu mọi action trong SQLite và quản lý chúng theo cùng một cách.

## Decisions

### Mở bản nháp theo provider

Mỗi provider cung cấp tên hiển thị và hàm mở bản nháp. Chọn action gọi `open_t3_item` với prompt đã cấu hình. Backend xác thực URL GitHub, bỏ query và fragment, thay `{{pr_link}}` hoặc `{{issue_link}}` bằng URL rồi mã hoá nội dung cho deep link. Prompt thiếu token dùng URL nối ở cuối. T3 Code khớp repository với project và mở bản nháp chờ người dùng gửi.

### Một bảng cho mọi action

Bảng `ai_actions` lưu action có sẵn lẫn action do người dùng tạo. `repository_id` là NULL thì action dùng cho mọi repository, ngược lại action thuộc về một repository. Ràng buộc khoá ngoại dọn action riêng khi người dùng gỡ repository. Người dùng sửa, đổi tên và xoá action có sẵn như các action khác.

Migration thêm bốn action có sẵn vào bảng. Cột `default_prompt` giữ prompt ban đầu của chúng để nút **Reset prompt** điền lại vào form.

### Hai nơi quản lý dùng chung giao diện

**Settings › AI actions** hiện các action dùng cho mọi repository. Cài đặt của từng project hiện các action đó cùng action riêng của project, kèm phạm vi áp dụng trên mỗi dòng. Action tạo ở trang nào có phạm vi của trang đó. Sửa hoặc xoá action dùng chung từ một project có tác động tới mọi repository, và form báo trước điều này.

Menu tải action theo ID của repository đã sync hoặc slug của item đến từ board. Item của repository chưa kết nối dùng các action chung.

## Risks / Trade-offs

- Menu cần đọc được SQLite để hiện action. Người dùng có thể mở lại menu để thử lại nếu tải lỗi.
- Xoá action có sẵn là xoá hẳn. Người dùng tạo lại bằng **New action** nếu cần.
- Khi T3 Code mở thất bại, GitDeck hiện lỗi và cho phép chọn action lại.

## Migration Plan

Migration tạo bảng `ai_actions`, thêm bốn action có sẵn với prompt người dùng đã sửa (nếu có), chuyển action riêng của từng repository sang, rồi xoá hai bảng cũ `repository_ai_actions` và `ai_action_template_prompts`.
