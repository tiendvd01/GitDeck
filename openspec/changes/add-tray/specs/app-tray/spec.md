# Spec Delta

## Purpose

GitDeck có một biểu tượng ở menu bar hoặc khay hệ thống để người dùng thấy số việc cần mình, mở lại item vừa được báo và điều khiển app khi cửa sổ đã đóng. Capability này quy định biểu tượng đó hiện gì, menu của nó làm gì, và khi nào app chạy tiếp ở nền sau khi cửa sổ bị đóng.

## ADDED Requirements

### Requirement: Biểu tượng khay và số đếm

Khi cài đặt chạy nền đang bật, GitDeck SHALL hiện một biểu tượng ở menu bar (macOS) hoặc khay hệ thống (Windows, Linux), dùng biểu tượng của app. Tooltip của biểu tượng SHALL nêu số đang hiện trên biểu tượng app (item đang mở, chưa đọc, có sự kiện) khi số đó khác 0; trên macOS số đó SHALL hiện thêm bằng chữ cạnh biểu tượng. Khi số đó là 0, tooltip SHALL chỉ là tên app và không có chữ cạnh biểu tượng.

#### Scenario: Có ba item cần xem

- **WHEN** Inbox có 3 item chưa đọc có sự kiện
- **THEN** tooltip của biểu tượng khay là "GitDeck · 3 unread"
- **AND** trên macOS, số 3 hiện cạnh biểu tượng

#### Scenario: Không còn item nào cần xem

- **WHEN** người dùng đọc item cuối cùng có sự kiện
- **THEN** tooltip trở lại "GitDeck" và không còn chữ cạnh biểu tượng

### Requirement: Menu của biểu tượng khay

Menu của biểu tượng khay SHALL có, theo thứ tự: "Open GitDeck"; tối đa 5 item được báo gần nhất, item mới nhất ở trên, mỗi mục nêu repo, số và tiêu đề; "Sync Now"; "Quit GitDeck". Danh sách item SHALL được cập nhật sau mỗi lần GitDeck ghi nhận sự kiện mới.

#### Scenario: Chưa có item nào được báo

- **WHEN** GitDeck chưa ghi nhận sự kiện nào
- **THEN** menu chỉ có "Open GitDeck", "Sync Now" và "Quit GitDeck"

#### Scenario: Bảy item đã được báo

- **WHEN** GitDeck đã ghi nhận sự kiện trên 7 item
- **THEN** menu liệt kê 5 item được báo gần nhất

#### Scenario: Open GitDeck

- **WHEN** cửa sổ đang ẩn và người dùng chọn "Open GitDeck"
- **THEN** cửa sổ hiện lên và nhận focus

#### Scenario: Chọn một item

- **WHEN** người dùng chọn mục của issue số 12 thuộc `owner/repo`
- **THEN** cửa sổ hiện lên, nhận focus và detail panel mở issue đó, giống như khi bấm thông báo của nó

#### Scenario: Sync Now

- **WHEN** người dùng chọn "Sync Now"
- **THEN** GitDeck sync các repo giống như khi nhấn ⌘R trong cửa sổ

#### Scenario: Quit GitDeck

- **WHEN** người dùng chọn "Quit GitDeck"
- **THEN** app thoát hẳn, kể cả khi cài đặt chạy nền đang bật

### Requirement: Đóng cửa sổ thì app chạy tiếp ở nền

Khi cài đặt chạy nền đang bật và biểu tượng khay hiện được, đóng cửa sổ SHALL ẩn cửa sổ chứ không thoát app, và GitDeck SHALL tiếp tục hỏi thông báo. Trên macOS, bấm biểu tượng của app trên Dock SHALL hiện lại cửa sổ và đưa focus về. Lệnh thoát của hệ điều hành (⌘Q) SHALL thoát app.

#### Scenario: Đóng cửa sổ

- **WHEN** người dùng đóng cửa sổ GitDeck
- **THEN** cửa sổ biến mất nhưng biểu tượng khay còn đó
- **AND** một sự kiện mới sau đó vẫn sinh thông báo của hệ điều hành

#### Scenario: Mở lại từ Dock

- **WHEN** cửa sổ đã bị đóng và người dùng bấm biểu tượng GitDeck trên Dock của macOS
- **THEN** cửa sổ hiện lại và nhận focus, với dữ liệu và vị trí như trước khi đóng

#### Scenario: ⌘Q

- **WHEN** người dùng nhấn ⌘Q
- **THEN** app thoát hẳn

#### Scenario: Không dựng được biểu tượng khay

- **WHEN** hệ điều hành không cho dựng biểu tượng khay
- **THEN** đóng cửa sổ thoát app như khi chưa có tính năng này, để người dùng không bị kẹt với một app không có cửa sổ

### Requirement: Cài đặt chạy nền

Trang **Settings › Notifications** SHALL có công tắc "Keep running in the background when the window is closed", mặc định bật, được giữ sau khi mở lại app và có hiệu lực ngay khi đổi. Khi công tắc tắt, đóng cửa sổ SHALL thoát app và biểu tượng khay SHALL không hiện.

#### Scenario: Tắt cài đặt

- **WHEN** người dùng tắt công tắc chạy nền
- **THEN** biểu tượng khay biến mất ngay
- **AND** đóng cửa sổ thì app thoát

#### Scenario: Bật lại cài đặt

- **WHEN** người dùng bật lại công tắc chạy nền
- **THEN** biểu tượng khay hiện lại ngay, không cần mở lại app

#### Scenario: Mở lại app khi cài đặt đang tắt

- **WHEN** cài đặt chạy nền đang tắt và người dùng mở GitDeck
- **THEN** biểu tượng khay không hiện
