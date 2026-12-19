# Spec Delta

## Purpose

GitDeck báo cho người dùng biết khi có việc cần họ trên GitHub (được nhắc tên, được giao, được nhờ review, có comment mới) mà không cần mở cửa sổ ra xem. Capability này quy định GitDeck lấy sự kiện từ đâu, báo ra hệ điều hành thế nào, bấm vào thì mở gì, sự kiện hiện ở đâu trong Inbox và người dùng bật tắt ra sao.

## ADDED Requirements

### Requirement: Hỏi danh sách thông báo của GitHub

GitDeck SHALL hỏi GitHub danh sách thông báo chưa đọc mà tài khoản GitHub CLI có tham gia, lặp lại sau khoảng chờ bằng số lớn hơn giữa 60 giây và khoảng GitHub yêu cầu, bất kể cửa sổ đang hiện, ẩn, thu nhỏ hay không có focus. Mỗi lần hỏi SHALL gửi kèm mốc thay đổi GitHub trả về lần trước. GitDeck SHALL chỉ dùng token của GitHub CLI cho việc này.

#### Scenario: Không có gì mới

- **WHEN** GitHub trả lời rằng danh sách không đổi kể từ mốc lần trước
- **THEN** GitDeck không báo gì và không đổi dữ liệu đã lưu

#### Scenario: Cửa sổ đang ẩn

- **WHEN** cửa sổ GitDeck bị thu nhỏ trong 10 phút
- **THEN** GitDeck vẫn hỏi danh sách thông báo trong thời gian đó

#### Scenario: GitHub yêu cầu chờ lâu hơn

- **WHEN** GitHub yêu cầu chờ 120 giây giữa hai lần hỏi
- **THEN** lần hỏi kế tiếp cách lần này ít nhất 120 giây

#### Scenario: Chưa đăng nhập GitHub CLI

- **WHEN** GitHub CLI chưa cài hoặc chưa đăng nhập
- **THEN** GitDeck không gửi request thông báo nào và không hiện lỗi

#### Scenario: Lần hỏi bị lỗi

- **WHEN** một lần hỏi thất bại vì mất mạng, bị rate limit hoặc token bị từ chối
- **THEN** GitDeck không hiện hộp thoại hay thông báo lỗi nào
- **AND** GitDeck hỏi lại ở lần kế tiếp

### Requirement: Nhận diện sự kiện

Với mỗi thread trong danh sách, GitDeck SHALL xác định nhiều nhất một sự kiện: `mention` khi lý do của thread là được nhắc tên (cá nhân hoặc team), `assign` khi là được giao, `review_requested` khi là được nhờ review, và `comment` khi một thread đã biết có comment mới nhất khác lần trước, hoặc khi một thread mới có lý do khác ba loại trên. GitDeck SHALL chỉ xét thread là issue hoặc pull request thuộc repo đã kết nối.

#### Scenario: Được nhắc tên trong một thread mới

- **WHEN** danh sách có một thread chưa từng thấy, lý do là được nhắc tên, thuộc repo đã kết nối
- **THEN** GitDeck ghi nhận sự kiện `mention` cho thread đó

#### Scenario: Comment mới trên thread đã biết

- **WHEN** một thread đã biết quay lại với comment mới nhất khác lần trước và lý do không đổi
- **THEN** GitDeck ghi nhận sự kiện `comment`

#### Scenario: Thread đã biết không đổi

- **WHEN** một thread đã biết quay lại với cùng lý do và cùng comment mới nhất
- **THEN** GitDeck không ghi nhận sự kiện mới cho thread đó

#### Scenario: Repo chưa kết nối

- **WHEN** danh sách có một thread thuộc repo chưa kết nối trong GitDeck
- **THEN** GitDeck bỏ qua thread đó

#### Scenario: Chủ đề không phải issue hay pull request

- **WHEN** danh sách có một thread về release hoặc discussion
- **THEN** GitDeck bỏ qua thread đó

### Requirement: Lần hỏi đầu tiên chỉ ghi nhận

Ở lần hỏi đầu tiên (chưa có mốc nào được lưu, kể cả ngay sau khi bật lại công tắc chung), GitDeck SHALL lưu các thread đang có mà không ghi nhận sự kiện và không báo gì.

#### Scenario: Mở GitDeck lần đầu với thông báo cũ

- **WHEN** GitDeck hỏi lần đầu và GitHub trả về 12 thread chưa đọc
- **THEN** GitDeck không hiện thông báo nào của hệ điều hành
- **AND** không item nào trong Inbox đổi lý do vì 12 thread đó

#### Scenario: Thread cũ có comment mới ở lần hỏi sau

- **WHEN** một trong các thread đã lưu ở lần đầu có comment mới ở lần hỏi sau
- **THEN** GitDeck ghi nhận sự kiện `comment` cho thread đó

### Requirement: Thông báo của hệ điều hành

Sau lần hỏi đầu tiên, mỗi sự kiện SHALL sinh một thông báo của hệ điều hành, tiêu đề nêu loại sự kiện, repo và số của item, nội dung là tiêu đề của item. Khi một lần hỏi có hơn 3 sự kiện, GitDeck SHALL gộp chúng thành một thông báo duy nhất nêu số sự kiện. GitDeck SHALL xin quyền gửi thông báo của hệ điều hành trước khi gửi thông báo đầu tiên.

#### Scenario: Một sự kiện

- **WHEN** một lần hỏi cho ra sự kiện `mention` trên issue số 12 của `owner/repo`, tiêu đề "Widgets flicker"
- **THEN** hệ điều hành hiện một thông báo tiêu đề "Mentioned in owner/repo #12", nội dung "Widgets flicker"

#### Scenario: Ba sự kiện

- **WHEN** một lần hỏi cho ra 3 sự kiện
- **THEN** hệ điều hành hiện 3 thông báo riêng

#### Scenario: Năm sự kiện

- **WHEN** một lần hỏi cho ra 5 sự kiện
- **THEN** hệ điều hành hiện đúng một thông báo tiêu đề "5 new notifications"

### Requirement: Bấm vào thông báo mở item

Khi người dùng bấm vào thông báo của một sự kiện, GitDeck SHALL hiện cửa sổ, đưa focus về cửa sổ và mở item đó trong detail panel. Bấm vào thông báo gộp SHALL chỉ hiện cửa sổ và đưa focus về.

#### Scenario: Bấm khi cửa sổ đang ẩn

- **WHEN** cửa sổ đang ẩn và người dùng bấm thông báo "Mentioned in owner/repo #12"
- **THEN** cửa sổ GitDeck hiện lên và nhận focus
- **AND** detail panel mở issue số 12 của `owner/repo`

#### Scenario: Bấm khi đang ở Settings

- **WHEN** người dùng đang ở trang Settings và bấm một thông báo
- **THEN** GitDeck rời Settings và mở item đó trong detail panel

#### Scenario: Item chưa kịp sync

- **WHEN** người dùng bấm thông báo trước khi repo của item sync xong
- **THEN** GitDeck mở item ngay khi item có trong danh sách, trong vòng 30 giây

### Requirement: Cập nhật dữ liệu sau khi có sự kiện

Sau khi ghi nhận sự kiện, GitDeck SHALL sync các repo mà sự kiện trỏ tới, rồi nạp lại danh sách đang hiện mà không cần người dùng thao tác. Lần sync này SHALL tuân theo quy định giữ quota của sync nền.

#### Scenario: Comment mới trên một repo

- **WHEN** một lần hỏi cho ra sự kiện `comment` trên một issue của `owner/repo`
- **THEN** GitDeck sync `owner/repo` mà không sync các repo khác
- **AND** danh sách hiện issue đó là chưa đọc mà không cần bấm Sync

### Requirement: Lý do và nhóm trong Inbox

Một item chưa đọc có sự kiện xảy ra sau lần người dùng đọc item gần nhất SHALL hiện loại sự kiện làm lý do của dòng ("Mentioned", "Assigned", "Review requested" hoặc "New comment") và SHALL nằm trong nhóm **Needs you**. Lý do về snooze vẫn được ưu tiên hơn. Item đã đọc SHALL hiện lý do như khi chưa có tính năng này.

#### Scenario: Được nhắc tên trong issue của người khác

- **WHEN** một issue chưa đọc, không phải của người dùng và không giao cho họ, có sự kiện `mention`
- **THEN** dòng của issue hiện lý do "Mentioned"
- **AND** issue nằm trong nhóm **Needs you**

#### Scenario: Đã đọc

- **WHEN** người dùng mở issue đó trong detail panel và issue được tính là đã đọc
- **THEN** dòng của issue hiện lại lý do thường ngày, ví dụ "by ann"

#### Scenario: Đổi khác sau khi đã đọc

- **WHEN** issue đó đổi vì một lý do khác (ví dụ thêm label) sau khi người dùng đã đọc sự kiện
- **THEN** dòng của issue không hiện lại "Mentioned"

### Requirement: Số trên biểu tượng app

Biểu tượng của GitDeck trên Dock hoặc taskbar SHALL hiện số item đang mở, chưa đọc, có sự kiện và đang nằm trong Inbox (không tính item đang snooze, đã archive, đã đóng hoặc đã merge). Khi số đó là 0, biểu tượng SHALL không hiện số.

#### Scenario: Có ba item cần xem

- **WHEN** Inbox có 3 item đang mở, chưa đọc, có sự kiện
- **THEN** biểu tượng app hiện số 3

#### Scenario: Item đã đóng

- **WHEN** một issue chưa đọc có sự kiện đã bị đóng trên GitHub
- **THEN** issue đó không được tính vào số trên biểu tượng app

#### Scenario: Đọc hết

- **WHEN** người dùng đọc item cuối cùng có sự kiện
- **THEN** biểu tượng app không còn hiện số

### Requirement: Cài đặt thông báo

Trang **Settings › Notifications** SHALL có một công tắc chung, mặc định bật, và bốn công tắc cho được nhắc tên, được giao, được nhờ review và comment mới, mặc định bật. Cài đặt SHALL được giữ sau khi mở lại app. Khi công tắc chung tắt, GitDeck SHALL không hỏi danh sách thông báo. Khi công tắc của một loại tắt, GitDeck SHALL không ghi nhận sự kiện loại đó.

#### Scenario: Tắt công tắc chung

- **WHEN** người dùng tắt công tắc chung
- **THEN** GitDeck không gửi request thông báo nào cho tới khi công tắc được bật lại
- **AND** bốn công tắc theo loại không bấm được

#### Scenario: Tắt comment mới

- **WHEN** công tắc comment mới đang tắt và một thread đã biết có comment mới
- **THEN** GitDeck không hiện thông báo và item không hiện lý do "New comment"

#### Scenario: Mở lại app

- **WHEN** người dùng tắt công tắc được nhờ review rồi mở lại GitDeck
- **THEN** công tắc đó vẫn tắt

#### Scenario: Không lưu được cài đặt

- **WHEN** GitDeck không lưu được một thay đổi cài đặt
- **THEN** trang hiện lỗi nói việc gì hỏng và nên làm gì tiếp
- **AND** công tắc trở về giá trị đã lưu
