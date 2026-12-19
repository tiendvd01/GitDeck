# Spec Delta

## MODIFIED Requirements

### Requirement: Lệnh có trong bảng

Bảng lệnh SHALL liệt kê: chuyển tới từng view của Inbox và view đã lưu, Board và Timeline; Sync; ẩn hiện sidebar; mở từng trang Settings; hoàn tác thao tác triage gần nhất. Khi có item đang chọn, bảng SHALL có thêm các lệnh trên item đó: Archive hoặc Unarchive, Snooze, Pin hoặc Unpin, đánh dấu đã đọc hoặc chưa đọc, mở trên GitHub, ẩn hiện panel chi tiết, các thao tác GitHub của item. Lệnh không dùng được lúc đó SHALL NOT hiện trong bảng. Mỗi lệnh có phím tắt SHALL hiện phím tắt bên cạnh tên.

#### Scenario: Không có item đang chọn

- **WHEN** bảng lệnh mở khi không có item nào được chọn
- **THEN** bảng không có các lệnh Archive, Snooze, Pin, đánh dấu đã đọc và mở trên GitHub

#### Scenario: Item đã archive

- **WHEN** bảng lệnh mở khi item đang chọn đã được archive
- **THEN** bảng có lệnh Unarchive và không có lệnh Archive

#### Scenario: Phím tắt bên cạnh lệnh

- **WHEN** bảng lệnh hiện lệnh Sync
- **THEN** cùng dòng đó có phím tắt `⌘R`

## ADDED Requirements

### Requirement: Thao tác GitHub của item trong bảng lệnh

Khi bản xem của item trong panel chi tiết đã tải, bảng lệnh SHALL liệt kê các thao tác GitHub đang dùng được trên item đó: "Merge pull request…", "Approve pull request", "Request changes…", và Close hoặc Reopen kèm loại item. Thao tác đang bị chặn hoặc không hợp với trạng thái của item SHALL NOT hiện. Merge từ bảng lệnh SHALL đi qua cùng dialog xác nhận như nút Merge trên panel.

#### Scenario: Pull request đang mở của người khác

- **WHEN** panel hiện một pull request đang mở, merge được, của người khác, và người dùng mở bảng lệnh
- **THEN** bảng có "Merge pull request…", "Approve pull request", "Request changes…" và "Close pull request", không có "Reopen pull request"

#### Scenario: Issue đã đóng

- **WHEN** panel hiện một issue đã đóng và người dùng mở bảng lệnh
- **THEN** bảng có "Reopen issue", không có "Close issue" và không có lệnh nào của pull request

#### Scenario: Merge đang bị chặn

- **WHEN** panel hiện một pull request có conflict và người dùng mở bảng lệnh
- **THEN** bảng không có "Merge pull request…"

#### Scenario: Panel đóng

- **WHEN** đang chọn một item nhưng panel đóng, và người dùng mở bảng lệnh
- **THEN** bảng không có lệnh merge, review, close hay reopen

#### Scenario: Merge từ bảng lệnh

- **WHEN** người dùng chạy "Merge pull request…" từ bảng lệnh
- **THEN** dialog xác nhận merge mở ra và chưa có gì được gửi lên GitHub
