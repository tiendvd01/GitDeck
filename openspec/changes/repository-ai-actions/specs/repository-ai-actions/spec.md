# Spec Delta

## Purpose

Cho phép người dùng chỉnh prompt mẫu dùng chung và mở bản nháp trong provider ADE từ PR hoặc issue.

## ADDED Requirements

### Requirement: Menu Action with AI trên panel chi tiết

Trên app desktop, header chi tiết của PR và issue SHALL hiện menu **Action with AI** với các action được nhóm dưới tên của provider ADE. Nhóm **T3 Code** SHALL hiện mẫu phù hợp với loại item và các action cùng loại được lưu cho repository của item. GitDeck SHALL bỏ lệnh mở T3 Code chỉ với URL khỏi menu, bảng lệnh và phím tắt.

#### Scenario: Mở menu trên PR

- **WHEN** người dùng mở menu trên một PR
- **THEN** nhóm **T3 Code** hiện **Summarize pull request**, **Review changes** và action dành cho PR của repository đó

#### Scenario: Mở menu trên issue

- **WHEN** người dùng mở menu trên một issue
- **THEN** nhóm **T3 Code** hiện **Summarize issue**, **Plan a fix** và action dành cho issue của repository đó

#### Scenario: Item đến từ board

- **WHEN** người dùng mở menu cho một PR hoặc issue từ board
- **THEN** menu chọn mẫu theo loại item và dùng cấu hình của repository chứa item nếu repository đã được kết nối

#### Scenario: Không đọc được action đã lưu

- **WHEN** GitDeck không tải được action của repository
- **THEN** menu vẫn hiện các mẫu chung và cho biết có thể mở lại menu để thử lại

### Requirement: Điền prompt vào bản nháp T3 Code

Khi người dùng chọn action, GitDeck SHALL mở thẳng bản nháp chat mới trong T3 Code cho repository của item và điền prompt tương ứng. GitDeck SHALL thay `{{pr_link}}` hoặc `{{issue_link}}` bằng URL của item tại vị trí token trong prompt. Với action tuỳ chỉnh có prompt thiếu token, GitDeck SHALL nối URL sau một dòng trống. Bản nháp SHALL chờ người dùng gửi trong T3 Code.

#### Scenario: Mở action từ menu

- **WHEN** người dùng chọn action có prompt chứa `Link: {{pr_link}}`
- **THEN** bản nháp T3 Code mở với URL của PR ở dòng đó và giữ nguyên các dòng còn lại

#### Scenario: Mở bản nháp thất bại

- **WHEN** T3 Code mở thất bại
- **THEN** GitDeck hiện lỗi và người dùng có thể chọn action để thử lại

### Requirement: Cài đặt theo project

Settings › Repositories SHALL hiện danh sách project bên cạnh phần cài đặt của repository đang chọn. Phần cài đặt SHALL có kết nối, đồng bộ, checkout, trạng thái Git và AI actions của repository đó.

#### Scenario: Chuyển project

- **WHEN** người dùng chọn repository khác trong danh sách project
- **THEN** phần cài đặt hiển thị kết nối, checkout và AI actions của repository vừa chọn

### Requirement: Chỉnh prompt mẫu dùng chung

Settings › AI actions SHALL cho chỉnh và lưu prompt của từng mẫu trong nhóm provider. Prompt đã lưu SHALL được dùng khi chọn cùng mẫu từ PR hoặc issue của mọi repository. Trình chỉnh mẫu SHALL hiện `{{pr_link}}` cho PR và `{{issue_link}}` cho issue. **Reset to default** SHALL khôi phục prompt mặc định của mẫu.

#### Scenario: Lưu prompt cho mẫu PR

- **WHEN** người dùng chọn **Edit prompt** cho **Summarize pull request** hoặc **Review changes**, nhập prompt chứa `{{pr_link}}` và chọn **Save prompt**
- **THEN** GitDeck dùng prompt này cho mẫu tương ứng trên mọi repository, kể cả sau khi khởi động lại

#### Scenario: Dùng mẫu ở repository khác

- **WHEN** người dùng mở cùng mẫu trong repository khác
- **THEN** GitDeck dùng cùng prompt mẫu và chèn URL của item đang mở

### Requirement: Quản lý action theo repository

Settings › Repositories SHALL cho người dùng thêm, sửa và xoá action riêng cho từng repository. Action SHALL có tên, loại item là PR hoặc issue, và prompt. Tên và prompt SHALL có nội dung sau khi bỏ khoảng trắng ở đầu và cuối.

#### Scenario: Tạo action từ mẫu

- **WHEN** người dùng chọn một mẫu trong màn hình tạo action
- **THEN** form được điền tên, loại item và prompt hiện tại của mẫu dùng chung để chỉnh sửa trước khi lưu

#### Scenario: Lưu một action

- **WHEN** người dùng lưu một action hợp lệ và mở lại menu của item cùng loại trong repository đó
- **THEN** menu hiện tên đã lưu và điền prompt vừa lưu khi người dùng chọn action, kể cả sau khi khởi động lại GitDeck

#### Scenario: Đổi loại item của action

- **WHEN** người dùng đổi một action từ issue sang PR và lưu
- **THEN** action xuất hiện trong menu PR và được bỏ khỏi menu issue của repository đó

#### Scenario: Xoá action

- **WHEN** người dùng xoá một action đã lưu
- **THEN** menu của repository đó bỏ action này và vẫn hiện các action khác

#### Scenario: Lưu form rỗng hoặc gặp lỗi

- **WHEN** form thiếu tên hoặc prompt, hoặc GitDeck không lưu được
- **THEN** form giữ nội dung đang nhập và hiện cách sửa hoặc thử lại
