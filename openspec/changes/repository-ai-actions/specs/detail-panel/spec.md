# Spec Delta

## MODIFIED Requirements

### Requirement: Panel đóng khi người dùng yêu cầu

Workspace SHALL đóng panel chi tiết khi người dùng bấm Esc, chọn nút đóng của panel, hoặc bấm ⌥⌘I. Khi menu Snooze hoặc Action with AI đang mở, Esc SHALL ưu tiên đóng menu và giữ panel mở. Đóng panel SHALL giữ nguyên item đang chọn, và list hoặc board SHALL chiếm hết chiều ngang của workspace.

#### Scenario: Esc đóng panel

- **WHEN** panel đang mở, bản xem không phóng to, không có menu snooze hay Action with AI nào mở và người dùng bấm Esc
- **THEN** panel đóng lại và item vẫn được chọn trong list

#### Scenario: Esc khi menu snooze đang mở

- **WHEN** panel đang mở kèm menu snooze đang mở và người dùng bấm Esc
- **THEN** menu snooze đóng lại và panel vẫn mở

#### Scenario: Esc khi menu Action with AI đang mở

- **WHEN** panel đang mở kèm menu Action with AI đang mở và người dùng bấm Esc
- **THEN** menu Action with AI đóng lại và panel vẫn mở

#### Scenario: Nút đóng

- **WHEN** người dùng chọn nút đóng ở đầu panel
- **THEN** panel đóng lại

#### Scenario: Panel đóng thì nhường hết chiều ngang

- **WHEN** panel đang đóng
- **THEN** không có màn trống nào thế chỗ panel, và list hoặc board chiếm hết chiều ngang bên cạnh sidebar
