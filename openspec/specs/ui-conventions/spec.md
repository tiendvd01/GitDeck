# ui-conventions Specification

## Purpose

Các quy ước giao diện mà mọi màn hình của GitDeck phải giữ, để app dùng được bằng bàn phím, đọc được ở mọi theme và không làm mất việc của người dùng khi bấm nhầm.

## Requirements

### Requirement: Vùng bấm tối thiểu

Mọi nút và ô điều khiển bấm được bằng chuột SHALL cao và rộng ít nhất 24 px ở mức zoom 100%. Ba loại sau không thuộc quy định này: liên kết dạng chữ; thanh và mốc trên Timeline, vì nhãn của dòng mở cùng item đó; thanh chia pane, vì đổi cỡ được bằng phím mũi tên.

#### Scenario: Nút biểu tượng nhỏ

- **WHEN** một nút chỉ có biểu tượng ở cỡ nhỏ nhất được vẽ ra, ví dụ nút đóng thông báo
- **THEN** nút cao 24 px và rộng 24 px

#### Scenario: Nút chuyển đoạn

- **WHEN** nút chuyển đoạn (ví dụ System / Light / Dark trong Settings) được vẽ ra
- **THEN** mỗi ô của nó cao 24 px

### Requirement: Viền focus nhìn thấy được

Phần tử đang nhận focus từ bàn phím SHALL có viền focus dày ít nhất 2 px, vẽ bằng màu `ring` không pha trong suốt. Ở mọi theme có sẵn, màu `ring` SHALL tương phản ít nhất 3:1 với nền chính, nền sidebar, nền phụ và nền của dòng đang chọn.

#### Scenario: Tab tới một nút

- **WHEN** người dùng nhấn Tab cho tới khi focus nằm trên một nút
- **THEN** nút có viền focus dày 2 px bằng màu `ring` đậm đủ

#### Scenario: Mọi theme có sẵn

- **WHEN** đo tương phản của màu `ring` với nền chính, nền sidebar, nền phụ và nền dòng đang chọn ở từng theme có sẵn
- **THEN** mọi cặp đạt ít nhất 3:1

### Requirement: Tương phản của chữ

Ở mọi theme có sẵn, chữ chính, chữ phụ (`muted-foreground`) và chữ nhạt (`subtle-foreground`) SHALL tương phản ít nhất 4.5:1 với các nền mà chúng được vẽ lên: nền chính, nền phụ và nền sidebar. Trên dòng đang chọn (danh sách item, sidebar, nhãn dòng của Timeline), chữ vẽ trực tiếp trên nền của dòng SHALL dùng màu chữ chính, và màu chữ chính SHALL tương phản ít nhất 4.5:1 với nền đó. Chip có nền riêng không thuộc quy định này.

#### Scenario: Chữ phụ ở theme Paper và One Dark Pro

- **WHEN** đo tương phản của chữ phụ với nền chính ở theme Paper và One Dark Pro
- **THEN** cả hai đạt ít nhất 4.5:1

#### Scenario: Dòng đang chọn

- **WHEN** một item trong danh sách đang được chọn
- **THEN** giờ cập nhật và tên repository của dòng đó được vẽ bằng màu chữ chính

### Requirement: Mặt kính và nền phía sau

Các vùng của cửa sổ SHALL là những tấm kính nổi trên một nền gồm ba dải màu lấy từ màu nhấn và màu trạng thái của theme đang dùng, với mọi theme có sẵn và theme tuỳ chỉnh. Mỗi dải màu SHALL chỉ đậm tới mức chữ chính, chữ phụ, chữ nhạt và màu `primary` vẽ trên kính còn tương phản ít nhất 4.5:1. Khi hệ thống báo người dùng muốn giảm trong suốt, các tấm kính SHALL là nền đặc.

#### Scenario: Theme có chữ phụ nhạt

- **WHEN** chữ phụ của một theme chỉ vừa đạt 4.5:1 trên nền chính
- **THEN** các dải màu nhạt dần về màu nền cho tới khi chữ phụ trên kính đạt lại 4.5:1

### Requirement: Cảnh báo tương phản cho theme tuỳ chỉnh

Khi đọc một file theme tuỳ chỉnh, app SHALL cảnh báo từng cặp màu không đạt mức ở hai requirement trên, nêu tỉ lệ đo được, tên hai màu và mức cần đạt. Theme vẫn dùng được khi có cảnh báo.

#### Scenario: Viền focus quá nhạt

- **WHEN** một file theme đặt `primary` gần trùng màu nền
- **THEN** theme vẫn được nạp, và danh sách cảnh báo có dòng nói `ring` trên `background` chưa đạt 3:1

#### Scenario: Theme đạt mọi cặp

- **WHEN** một file theme có mọi cặp màu đạt mức
- **THEN** không có cảnh báo tương phản nào

### Requirement: Hoàn tác thao tác triage bằng bàn phím

Sau khi người dùng Archive hoặc Snooze một item, phím `⌘Z` (Ctrl+Z ngoài macOS) SHALL đưa item đó về trạng thái archive, snooze và đã đọc trước thao tác, và chọn lại item đó. Hoàn tác SHALL dùng được cho thao tác gần nhất kể cả khi thông báo có nút Undo đã tắt, và chỉ dùng được một lần cho mỗi thao tác. Khi con trỏ đang ở trong ô nhập chữ, `⌘Z` SHALL giữ nghĩa hoàn tác chữ của ô đó.

#### Scenario: Hoàn tác sau khi thông báo đã tắt

- **WHEN** người dùng archive một item, đợi thông báo tắt, rồi nhấn `⌘Z`
- **THEN** item trở lại danh sách và được chọn

#### Scenario: Không có gì để hoàn tác

- **WHEN** người dùng nhấn `⌘Z` khi chưa archive hay snooze gì, hoặc ngay sau một lần hoàn tác
- **THEN** không có gì thay đổi

#### Scenario: Đang gõ chữ

- **WHEN** người dùng archive một item, rồi nhấn `⌘Z` khi con trỏ đang ở ô lọc
- **THEN** item vẫn ở trạng thái archive

### Requirement: Thông báo lỗi có bước tiếp theo

Thông báo lỗi hiện cho người dùng SHALL nói điều gì đã hỏng và người dùng nên làm gì tiếp, bằng câu thường. Thông báo SHALL NOT chứa chuỗi lỗi kỹ thuật của tầng mạng (địa chỉ request, tên lỗi của thư viện).

#### Scenario: Không kết nối được GitHub

- **WHEN** một lần sync thất bại vì máy không kết nối được tới GitHub
- **THEN** thông báo là "Could not reach GitHub. Check your connection, then try again." và không kèm gì thêm

### Requirement: Màu code trong theme

Mỗi theme SHALL có các màu dùng để tô cú pháp code: `token-keyword`, `token-string`, `token-string-expression`, `token-comment`, `token-constant`, `token-function`, `token-parameter`, `token-punctuation` và `token-link`; chữ thường trong code dùng màu chữ chính. File theme tuỳ chỉnh SHALL đặt được từng màu này trong `colors`. Màu không được đặt SHALL suy ra từ các màu khác của theme đó.

#### Scenario: Theme có sẵn

- **WHEN** app dùng theme One Dark Pro
- **THEN** từ khoá trong code có màu `violet` của theme đó và chuỗi có màu `success` của theme đó

#### Scenario: Theme tuỳ chỉnh đặt màu từ khoá

- **WHEN** một file theme có `"colors": { "token-keyword": "#ff00ff" }`
- **THEN** theme được nạp không có cảnh báo về vai trò lạ, và từ khoá trong code có màu `#ff00ff`
