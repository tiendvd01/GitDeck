# Spec Delta

## MODIFIED Requirements

### Requirement: Sync nền theo trạng thái cửa sổ

GitDeck SHALL tự sync mọi repo khi lần sync gần nhất đã cách ít nhất 5 phút lúc cửa sổ có focus, hoặc ít nhất 20 phút lúc cửa sổ hiện nhưng không có focus. Khi cửa sổ bị ẩn (thu nhỏ hoặc không hiển thị), GitDeck SHALL không sync nền, trừ hai việc: lần hỏi danh sách thông báo của GitHub, và lần sync repo mà một thông báo vừa báo trỏ tới. Mốc "lần sync gần nhất" là lúc một lần sync bất kỳ (nền hoặc do người dùng) kết thúc.

#### Scenario: Cửa sổ có focus

- **WHEN** cửa sổ có focus và lần sync gần nhất kết thúc cách đây 5 phút
- **THEN** GitDeck bắt đầu sync nền trong vòng 30 giây

#### Scenario: Cửa sổ hiện nhưng không có focus

- **WHEN** cửa sổ hiện nhưng không có focus và lần sync gần nhất kết thúc cách đây 6 phút
- **THEN** GitDeck chưa sync nền
- **AND** GitDeck sync nền khi khoảng cách đạt 20 phút

#### Scenario: Cửa sổ bị ẩn

- **WHEN** cửa sổ bị thu nhỏ trong 1 giờ và không có thông báo mới nào
- **THEN** GitDeck không sync repo nào trong thời gian đó

#### Scenario: Có thông báo khi cửa sổ bị ẩn

- **WHEN** cửa sổ đang bị ẩn và GitDeck vừa báo một sự kiện trên một issue của `owner/repo`
- **THEN** GitDeck sync `owner/repo` ngay
- **AND** các repo khác không được sync

#### Scenario: Có focus lại khi đã quá hạn

- **WHEN** cửa sổ có focus lại và lần sync gần nhất đã cách ít nhất 5 phút
- **THEN** GitDeck sync nền ngay, không chờ chu kỳ kế tiếp

#### Scenario: Vừa sync bằng tay

- **WHEN** người dùng bấm Sync rồi 1 phút sau cửa sổ có focus lại
- **THEN** GitDeck không sync nền lúc đó

#### Scenario: Khởi động

- **WHEN** GitDeck mở và đã có ít nhất một repo
- **THEN** GitDeck sync nền một lần ngay khi khởi động
