# Spec Delta

## MODIFIED Requirements

### Requirement: Tương phản của chữ

Ở mọi theme có sẵn, chữ chính, chữ phụ (`muted-foreground`) và chữ nhạt (`subtle-foreground`) SHALL tương phản ít nhất 4.5:1 với các nền mà chúng được vẽ lên: nền chính, nền phụ, nền sidebar, và nền của menu và dialog. Trên dòng đang chọn (danh sách item, sidebar, nhãn dòng của Timeline), chữ vẽ trực tiếp trên nền của dòng SHALL dùng màu chữ chính, và màu chữ chính SHALL tương phản ít nhất 4.5:1 với nền đó.

#### Scenario: Chữ phụ ở theme Paper và One Dark Pro

- **WHEN** đo tương phản của chữ phụ với nền chính ở theme Paper và One Dark Pro
- **THEN** cả hai đạt ít nhất 4.5:1

#### Scenario: Dòng đang chọn

- **WHEN** một item trong danh sách đang được chọn
- **THEN** giờ cập nhật và tên repository của dòng đó được vẽ bằng màu chữ chính

#### Scenario: Repository đang chọn khi sidebar thu gọn

- **WHEN** sidebar đang thu gọn và `acme/widgets` đang được chọn
- **THEN** hai chữ viết tắt của nó được vẽ bằng màu chữ chính

#### Scenario: Nhãn của dòng đang chọn trên Timeline

- **WHEN** panel đang hiện một item có dòng trên Timeline
- **THEN** số, trạng thái và người được giao trên nhãn của dòng đó được vẽ bằng màu chữ chính

#### Scenario: Chữ phụ trong menu

- **WHEN** đo tương phản của chữ phụ với nền của menu ở từng theme có sẵn
- **THEN** mọi theme đạt ít nhất 4.5:1

### Requirement: Cảnh báo tương phản cho theme tuỳ chỉnh

Khi đọc một file theme tuỳ chỉnh, app SHALL cảnh báo từng cặp màu không đạt mức mà spec này quy định cho viền focus, chữ, chip, code trong diff, ô nhập và nhãn đếm, nêu tỉ lệ đo được, tên hai màu và mức cần đạt. Một màu cú pháp chưa đạt trên nhiều nền SHALL chỉ được nêu một lần, với tỉ lệ thấp nhất. Theme vẫn dùng được khi có cảnh báo.

#### Scenario: Viền focus quá nhạt

- **WHEN** một file theme đặt `primary` gần trùng màu nền
- **THEN** theme vẫn được nạp, và danh sách cảnh báo có dòng nói `ring` trên `background` chưa đạt 3:1

#### Scenario: Theme đạt mọi cặp

- **WHEN** một file theme có mọi cặp màu đạt mức
- **THEN** không có cảnh báo tương phản nào

#### Scenario: Màu cú pháp quá nhạt

- **WHEN** một file theme đặt `token-comment` gần trùng màu nền của khối code
- **THEN** theme vẫn được nạp, và danh sách cảnh báo có đúng một dòng về `token-comment`

#### Scenario: Khối code tối trong theme sáng

- **WHEN** một file theme có `foreground` tối và đặt `code` cũng thành một màu tối
- **THEN** danh sách cảnh báo có dòng nói `foreground` trên `code` chưa đạt 4.5:1

## ADDED Requirements

### Requirement: Tương phản của chip

Ở mọi theme có sẵn, chữ trong chip SHALL tương phản ít nhất 4.5:1 với nền của chính chip đó. Nền của chip SHALL giữ một màu trên mọi dòng, mọi khung và mọi nút chứa nó.

#### Scenario: Mọi theme có sẵn

- **WHEN** đo tương phản giữa chữ và nền của từng loại chip (mở, đã đóng, đã merge, draft, cảnh báo, nhấn, trung tính) ở từng theme có sẵn
- **THEN** mọi cặp đạt ít nhất 4.5:1

#### Scenario: Chip trên dòng đang chọn

- **WHEN** một dòng có chip "Draft" được chọn
- **THEN** chip có cùng màu chữ và màu nền như khi dòng không được chọn

#### Scenario: Con số trên nút More filters

- **WHEN** có hai tuỳ chọn trong More filters đang bật
- **THEN** nút More filters hiện số 2 đọc được trên nền của nút

### Requirement: Tương phản của code trong diff

Ở mọi theme có sẵn, chữ code thường, mỗi màu cú pháp và số dòng SHALL tương phản ít nhất 4.5:1 với nền của khối code, kể cả trên dòng được thêm và dòng bị xoá.

#### Scenario: Dòng được thêm và dòng bị xoá

- **WHEN** đo tương phản của từng màu cú pháp với nền dòng được thêm và nền dòng bị xoá ở từng theme có sẵn
- **THEN** mọi cặp đạt ít nhất 4.5:1

### Requirement: Tương phản trên ô nhập và nhãn đếm

Ở mọi theme có sẵn, chữ gợi ý trong ô nhập và con số trong nhãn đếm SHALL tương phản ít nhất 4.5:1 với nền của ô hoặc nhãn đó.

#### Scenario: Chữ gợi ý

- **WHEN** ô tìm trong Settings, ô tìm label và ô viết comment đang trống ở theme Light
- **THEN** chữ gợi ý của cả ba đạt ít nhất 4.5:1

#### Scenario: Số item của project

- **WHEN** Board hiện số item đang khớp với bộ lọc của project
- **THEN** con số đạt ít nhất 4.5:1 với nền của nhãn

### Requirement: Chữ trong chip hiện đủ

Chữ trong chip SHALL hiện đủ chiều cao, kể cả các nét nằm dưới dòng chữ.

#### Scenario: Chữ có nét dưới dòng

- **WHEN** một chip có chữ g hoặc p, ví dụ "Assigned" hoặc "Approved"
- **THEN** chân của các chữ đó không bị cắt

### Requirement: Nút xác nhận gỡ bỏ khác nút thường

Nút xác nhận một thao tác gỡ bỏ (repository, tài khoản, action AI) SHALL dùng màu của trạng thái lỗi và SHALL NOT dùng kiểu của nút chính.

#### Scenario: Gỡ repository

- **WHEN** người dùng mở dialog gỡ một repository
- **THEN** nút "Remove repository" có chữ màu đỏ, và không phải nút tô đầy màu nhấn

#### Scenario: Gỡ tài khoản

- **WHEN** người dùng mở dialog gỡ một tài khoản GitHub
- **THEN** nút xác nhận có cùng kiểu với nút "Remove repository"

### Requirement: Settings dùng hết chiều ngang

Mọi trang Settings SHALL lấp đầy chiều ngang cửa sổ: danh mục ở bên trái, nội dung chiếm toàn bộ phần còn lại. Chữ mô tả SHALL xuống dòng khi thiếu chỗ và SHALL NOT đè lên phần khác của trang.

#### Scenario: Trang Shortcuts trên cửa sổ rộng

- **WHEN** cửa sổ rộng 1440 point và người dùng mở Settings › Shortcuts
- **THEN** vùng nội dung kéo tới mép phải của cửa sổ, không để lại dải trống

#### Scenario: Cảnh báo về theme ở cửa sổ nhỏ

- **WHEN** cửa sổ ở cỡ nhỏ nhất, 900×600 point, dù app đang phóng to 150%, và một theme tuỳ chỉnh có nhiều cảnh báo
- **THEN** đường dẫn của thư mục theme và từng cảnh báo đều đọc được trọn vẹn, không đè lên nhau và không phải cuộn ngang

### Requirement: Công tắc cài đặt không khoá lẫn nhau

Đổi một công tắc trong Settings SHALL có hiệu lực ngay trên màn hình và SHALL NOT khoá các công tắc khác trong lúc lưu. Khi một thay đổi không lưu được, lỗi SHALL hiện ra và cùng lúc đó chỉ công tắc của nó SHALL trở về giá trị đã lưu, dù các thay đổi khác còn đang chờ lưu. Rời trang trong lúc lưu SHALL NOT làm mất thay đổi nào, và trang mở lại SHALL hiện đúng giá trị đã lưu.

#### Scenario: Đổi hai công tắc liền nhau

- **WHEN** người dùng tắt "Mentions" rồi tắt "Assignments" ngay sau đó, trước khi lần lưu đầu xong
- **THEN** cả hai công tắc đều tắt và cả hai thay đổi được lưu

#### Scenario: Một thay đổi không lưu được

- **WHEN** người dùng đổi hai công tắc và GitDeck chỉ lưu được thay đổi thứ hai
- **THEN** công tắc thứ nhất trở về giá trị cũ ngay khi trang hiện lỗi, và công tắc thứ hai giữ giá trị mới

#### Scenario: Rời trang trong lúc lưu

- **WHEN** người dùng tắt "Mentions" và "Assignments", sang trang Shortcuts trước khi lưu xong, rồi quay lại
- **THEN** cả hai công tắc đều tắt khi trang hiện giá trị
- **AND** đổi thêm một công tắc khác không bật lại hai công tắc đó

### Requirement: Settings chỉ có mục còn tác dụng

Settings SHALL NOT có trang hay mục nào mà giá trị của nó không được phần nào của app dùng tới.

#### Scenario: Link phiên T3 cũ

- **WHEN** người dùng đã từng lưu một link phiên T3 và mở Settings
- **THEN** danh mục và bảng lệnh không có trang T3 Code, và link đã lưu không bị xoá

### Requirement: Một thao tác mang một tên

Cùng một thao tác hoặc một loại đối tượng SHALL mang một tên ở mọi nơi trong giao diện: menu, nút trên dòng, bảng lệnh và Settings.

#### Scenario: Đưa item ra khỏi Archived

- **WHEN** một item đã archive hiện ở view Archived
- **THEN** nút trên dòng, mục trong menu More actions và lệnh trong bảng lệnh đều tên "Unarchive"

#### Scenario: Repository trong Settings

- **WHEN** người dùng mở Settings › Repositories
- **THEN** danh sách mang tên "Repositories", và chữ "project" chỉ dùng cho GitHub Project

#### Scenario: Rời Settings mở từ Board

- **WHEN** người dùng mở Settings khi đang ở Board
- **THEN** nút rời Settings tên "Back" và đưa về Board

### Requirement: Số đếm đi với danh từ đúng số

Nhãn kèm số đếm SHALL dùng danh từ số ít khi số lượng là 1.

#### Scenario: Một item

- **WHEN** view All có đúng một item đang mở và item đó chưa đọc
- **THEN** dòng dưới tiêu đề là "1 open item · 1 unread"

#### Scenario: Một file

- **WHEN** pull request đổi đúng một file
- **THEN** đầu panel hiện "1 file"
