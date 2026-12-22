# Spec Delta

## Purpose

Cho phép người dùng quản lý action AI và mở bản nháp trong provider ADE từ PR hoặc issue.

## ADDED Requirements

### Requirement: Menu Action with AI trên panel chi tiết

Trên app desktop, header chi tiết của PR và issue SHALL hiện menu **Action with AI** với các action được nhóm dưới tên của provider ADE. Nhóm **T3 Code** SHALL hiện trong một danh sách các action dùng cho mọi repository và action riêng của repository chứa item, lọc theo loại item. GitDeck SHALL bỏ lệnh mở T3 Code chỉ với URL khỏi menu, bảng lệnh và phím tắt.

#### Scenario: Mở menu trên PR

- **WHEN** người dùng mở menu trên một PR
- **THEN** nhóm **T3 Code** hiện **Summarize pull request**, **Review changes** và các action khác dành cho PR của repository đó

#### Scenario: Mở menu trên issue

- **WHEN** người dùng mở menu trên một issue
- **THEN** nhóm **T3 Code** hiện **Summarize issue**, **Plan a fix** và các action khác dành cho issue của repository đó

#### Scenario: Item đến từ board

- **WHEN** người dùng mở menu cho một PR hoặc issue từ board
- **THEN** menu hiện action dùng chung theo loại item, cùng action riêng của repository chứa item nếu repository đã được kết nối

#### Scenario: Không đọc được action đã lưu

- **WHEN** GitDeck không tải được action
- **THEN** menu báo lỗi và cho biết có thể mở lại menu để thử lại

### Requirement: Điền prompt vào bản nháp T3 Code

Khi người dùng chọn action, GitDeck SHALL mở thẳng bản nháp chat mới trong T3 Code cho repository của item và điền prompt tương ứng. GitDeck SHALL thay `{{pr_link}}` hoặc `{{issue_link}}` bằng URL của item tại vị trí token trong prompt. Với prompt thiếu token, GitDeck SHALL nối URL sau một dòng trống. Bản nháp SHALL chờ người dùng gửi trong T3 Code.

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

### Requirement: Action có sẵn là dữ liệu sửa được

GitDeck SHALL lưu bốn action có sẵn là **Summarize pull request**, **Review changes**, **Summarize issue** và **Plan a fix** cùng chỗ với action do người dùng tạo. Danh sách action SHALL hiện chúng như nhau, và người dùng SHALL sửa được tên, loại item, prompt hoặc xoá bất kỳ action nào. Với action có sẵn đã sửa prompt, **Reset prompt** SHALL điền lại prompt ban đầu vào form.

#### Scenario: Sửa prompt của action có sẵn từ một project

- **WHEN** người dùng chọn **Edit** cho **Review changes** trong cài đặt của một project, sửa prompt và lưu
- **THEN** mọi repository dùng prompt vừa lưu cho action này, kể cả sau khi khởi động lại

#### Scenario: Khôi phục prompt ban đầu

- **WHEN** người dùng chọn **Reset prompt** cho một action có sẵn đã sửa rồi lưu
- **THEN** action dùng lại prompt ban đầu

#### Scenario: Nâng cấp từ bản trước

- **WHEN** người dùng mở bản mới sau khi đã sửa prompt mẫu hoặc tạo action riêng ở bản trước
- **THEN** prompt đã sửa và các action riêng vẫn còn nguyên

### Requirement: Quản lý action dùng chung và riêng

**Settings › AI actions** SHALL cho người dùng thêm, sửa và xoá action dùng cho mọi repository. Cài đặt của từng project SHALL hiện các action đó cùng action riêng của project, ghi rõ phạm vi của từng action, và thêm action mới cho riêng project đó. Khi sửa action dùng chung từ một project, form SHALL cho biết thay đổi áp dụng cho mọi repository. Action SHALL có tên, loại item là PR hoặc issue, và prompt. Tên và prompt SHALL có nội dung sau khi bỏ khoảng trắng ở đầu và cuối.

#### Scenario: Tạo action từ action khác

- **WHEN** người dùng chọn một action ở **Copy from** trong màn hình tạo action
- **THEN** form được điền tên, loại item và prompt của action đó để chỉnh sửa trước khi lưu

#### Scenario: Lưu một action

- **WHEN** người dùng lưu một action hợp lệ và mở lại menu của item cùng loại trong repository đó
- **THEN** menu hiện tên đã lưu và điền prompt vừa lưu khi người dùng chọn action, kể cả sau khi khởi động lại GitDeck

#### Scenario: Đổi loại item của action

- **WHEN** người dùng đổi một action từ issue sang PR và lưu
- **THEN** action xuất hiện trong menu PR và được bỏ khỏi menu issue của repository đó

#### Scenario: Xoá action

- **WHEN** người dùng xoá một action đã lưu
- **THEN** menu bỏ action này ở mọi repository đang dùng nó và vẫn hiện các action khác

#### Scenario: Lưu form rỗng hoặc gặp lỗi

- **WHEN** form thiếu tên hoặc prompt, hoặc GitDeck không lưu được
- **THEN** form giữ nội dung đang nhập và hiện cách sửa hoặc thử lại
