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

### Requirement: View đã lưu trong bảng lệnh

Bảng lệnh SHALL có lệnh "Go to <tên>" cho từng view đã lưu, lệnh "Save current filters as view…" khi đang có bộ lọc để lưu, và lệnh "Delete saved view <tên>" cho view đã lưu đang được chọn.

#### Scenario: Chuyển tới view đã lưu

- **WHEN** có view đã lưu "Pickers" và người dùng mở bảng lệnh rồi chạy lệnh "Go to Pickers"
- **THEN** danh sách hiện bộ lọc của view đó và dòng "Pickers" ở sidebar được đánh dấu đang chọn

#### Scenario: Lưu bộ lọc đang dùng

- **WHEN** bảng lệnh mở khi đang có chữ ở ô lọc, một bộ lọc khác mặc định hoặc một repository đang chọn
- **THEN** bảng có lệnh "Save current filters as view…", và chạy lệnh này mở dialog hỏi tên

#### Scenario: Không có gì để lưu, không view nào đang chọn

- **WHEN** bảng lệnh mở khi ô lọc trống, các bộ lọc ở mặc định, không repository nào đang chọn và không view đã lưu nào đang được chọn
- **THEN** bảng không có lệnh "Save current filters as view…" và không có lệnh "Delete saved view"

#### Scenario: Xoá view đang chọn

- **WHEN** view đã lưu "Picker PRs" đang được chọn và người dùng chạy lệnh "Delete saved view Picker PRs"
- **THEN** view đó biến mất khỏi sidebar và thông báo có nút Undo hiện ra
