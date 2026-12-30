# app-commands Specification

## Purpose

Các lệnh của GitDeck và những nơi người dùng tìm thấy chúng ngoài phím tắt: bảng lệnh mở bằng bàn phím và thanh menu của macOS. Nhờ đó người dùng chạy được một lệnh mà không cần nhớ phím tắt của nó.

## Requirements

### Requirement: Mở và đóng bảng lệnh

Phím `⌘K` (Ctrl+K ngoài macOS) SHALL mở bảng lệnh ở mọi màn hình, kể cả trong Settings và khi con trỏ đang ở ô nhập chữ. Khi mở, con trỏ SHALL nằm ở ô tìm của bảng. Phím Esc hoặc click ra ngoài SHALL đóng bảng mà không chạy lệnh nào, và focus trở về chỗ trước khi mở.

#### Scenario: Mở từ danh sách

- **WHEN** người dùng nhấn `⌘K` ở màn hình Inbox
- **THEN** bảng lệnh mở, ô tìm của nó đang nhận focus và danh sách lệnh hiện bên dưới

#### Scenario: Đóng bằng Esc

- **WHEN** bảng lệnh đang mở và người dùng nhấn Esc
- **THEN** bảng đóng và không lệnh nào chạy

### Requirement: Lệnh có trong bảng

Bảng lệnh SHALL liệt kê: chuyển tới từng view của Inbox, tới Board và Timeline; Sync; ẩn hiện sidebar; mở từng trang Settings; hoàn tác thao tác triage gần nhất. Khi có item đang chọn, bảng SHALL có thêm các lệnh trên item đó: Archive hoặc Unarchive, Snooze, Pin hoặc Unpin, đánh dấu đã đọc hoặc chưa đọc, mở trên GitHub, ẩn hiện panel chi tiết. Lệnh không dùng được lúc đó SHALL NOT hiện trong bảng. Mỗi lệnh có phím tắt SHALL hiện phím tắt bên cạnh tên.

#### Scenario: Không có item đang chọn

- **WHEN** bảng lệnh mở khi không có item nào được chọn
- **THEN** bảng không có các lệnh Archive, Snooze, Pin, đánh dấu đã đọc và mở trên GitHub, và không có nhóm Selected item

#### Scenario: Item đã archive

- **WHEN** bảng lệnh mở khi item đang chọn đã được archive
- **THEN** bảng có lệnh Unarchive và không có lệnh Archive

#### Scenario: Phím tắt bên cạnh lệnh

- **WHEN** bảng lệnh hiện lệnh Sync
- **THEN** cùng dòng đó có phím tắt `⌘R`

### Requirement: Nhóm và biểu tượng của lệnh

Bảng lệnh SHALL chia lệnh thành các nhóm có tiêu đề, theo thứ tự: Selected item (lệnh trên item đang chọn), Go to (các view của Inbox, view đã lưu, Board và Timeline), App (các lệnh còn lại) và Settings (từng trang). Nhóm không có lệnh nào để hiện SHALL bị ẩn cùng tiêu đề. Mỗi lệnh SHALL có một biểu tượng trước tên. Trong nhóm Go to và Settings, tên đang hiện SHALL NOT lặp lại tên nhóm, còn ô tìm và trình đọc màn hình SHALL vẫn dùng tên đầy đủ, ví dụ "Go to Board".

#### Scenario: Có item đang chọn

- **WHEN** bảng lệnh mở khi một item đang được chọn
- **THEN** nhóm Selected item đứng đầu danh sách, trước nhóm Go to

#### Scenario: Chỉ còn một nhóm có lệnh khớp

- **WHEN** người dùng gõ "settings"
- **THEN** bảng chỉ hiện nhóm Settings với các trang của nó

#### Scenario: Tìm bằng tên đầy đủ

- **WHEN** người dùng gõ "go to board"
- **THEN** bảng còn lệnh Board trong nhóm Go to

### Requirement: Lọc và chạy lệnh

Gõ vào ô tìm SHALL lọc danh sách còn các lệnh có tên chứa mọi từ đã gõ, không phân biệt hoa thường. Lệnh đầu danh sách SHALL được tô chọn sẵn. Phím mũi tên lên và xuống SHALL đổi lệnh được tô chọn. Enter hoặc click SHALL chạy lệnh đó rồi đóng bảng. Khi không lệnh nào khớp, bảng SHALL hiện dòng "No matching commands".

#### Scenario: Gõ rồi Enter

- **WHEN** người dùng mở bảng lệnh, gõ "snoozed" rồi nhấn Enter
- **THEN** bảng đóng và Inbox chuyển sang view Snoozed

#### Scenario: Chọn bằng mũi tên

- **WHEN** bảng lệnh đang lọc ra hai lệnh và người dùng nhấn mũi tên xuống rồi Enter
- **THEN** lệnh thứ hai chạy

#### Scenario: Không lệnh nào khớp

- **WHEN** người dùng gõ một chuỗi không có trong tên lệnh nào
- **THEN** bảng hiện "No matching commands" và Enter không làm gì

### Requirement: Lệnh trên thanh menu macOS

Trên macOS, thanh menu SHALL có: mục Settings… trong menu tên app; một menu Go gồm Inbox, Board, Command Palette… và Sync Now; hai mục Toggle Sidebar và Toggle Detail Panel trong menu View. Mỗi mục SHALL hiện phím tắt của lệnh và, khi được chọn, làm đúng việc như phím tắt đó. Trên Windows và Linux, app SHALL NOT thêm thanh menu.

#### Scenario: Chọn Board trên menu Go

- **WHEN** người dùng macOS chọn Go › Board trên thanh menu
- **THEN** app chuyển sang Board, như khi nhấn `⌘2`

#### Scenario: Phím tắt chỉ chạy lệnh một lần

- **WHEN** người dùng macOS nhấn `⌘B` khi sidebar đang hiện
- **THEN** sidebar ẩn đi và ở trạng thái ẩn, không bị bật lại ngay
