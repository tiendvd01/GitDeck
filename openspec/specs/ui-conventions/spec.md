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

Ở mọi theme có sẵn, chữ chính, chữ phụ (`muted-foreground`) và chữ nhạt (`subtle-foreground`) SHALL tương phản ít nhất 4.5:1 với các nền mà chúng được vẽ lên: nền chính, nền phụ và nền sidebar. Chữ của một chip có màu nằm trên nền chính SHALL tương phản ít nhất 4.5:1 với nền của chip. Trên dòng đang chọn (danh sách item, sidebar, nhãn dòng của Timeline), chữ vẽ trực tiếp trên nền của dòng SHALL dùng màu chữ chính, và màu chữ chính SHALL tương phản ít nhất 4.5:1 với nền đó. Chip lý do, chip CI và chip review của dòng đang chọn SHALL cũng dùng màu chữ chính thay cho màu của chúng.

#### Scenario: Chữ phụ ở theme Paper và One Dark Pro

- **WHEN** đo tương phản của chữ phụ với nền chính ở theme Paper và One Dark Pro
- **THEN** cả hai đạt ít nhất 4.5:1

#### Scenario: Dòng đang chọn

- **WHEN** một item trong danh sách đang được chọn
- **THEN** giờ cập nhật và tên repository của dòng đó được vẽ bằng màu chữ chính

#### Scenario: Chip của dòng đang chọn

- **WHEN** một pull request có chip lý do, chip CI và chip review đang được chọn trong danh sách
- **THEN** chữ và biểu tượng của cả ba chip được vẽ bằng màu chữ chính

### Requirement: Cửa sổ là một tấm kính

Trên macOS, cửa sổ SHALL là một tấm kính của hệ thống, nhìn xuyên xuống desktop và các cửa sổ phía sau: Liquid Glass từ macOS 26, lớp mờ của hệ thống ở bản cũ hơn. Danh sách, cột Board, Timeline và trang Settings SHALL là những tấm trong suốt một phần nằm trên kính đó. Sidebar, panel chi tiết, menu, dialog và thông báo SHALL là kính nổi. Kính SHALL sáng hoặc tối theo chế độ đang dùng trong app, kể cả khi hệ thống ở chế độ khác. Khi hệ thống bật Reduce transparency, cửa sổ SHALL đặc. Trên Linux và trong trình duyệt, cửa sổ SHALL đặc.

#### Scenario: Nhìn xuyên ra desktop

- **WHEN** GitDeck chạy trên macOS 26 với các cài đặt mặc định
- **THEN** màu của desktop phía sau hiện mờ qua cả cửa sổ, ở khoảng giữa các vùng lẫn dưới danh sách

#### Scenario: App tối trên hệ thống sáng

- **WHEN** hệ thống đang ở chế độ sáng và người dùng chọn Dark trong **Settings › Appearance**
- **THEN** kính của cửa sổ, sidebar và menu tối, cùng với theme tối

#### Scenario: Giảm trong suốt

- **WHEN** Reduce transparency của hệ thống đang bật
- **THEN** cửa sổ là nền đặc màu của theme, dù Transparency đang ở mức nào

#### Scenario: Linux

- **WHEN** GitDeck chạy trên Linux
- **THEN** cửa sổ là nền đặc màu của theme

### Requirement: Chỉnh kính của cửa sổ

Trên macOS, **Settings › Appearance** SHALL có hai thanh kéo: Transparency từ 0 đến 100%, mặc định 70%, và Blur từ 0 đến 60 px, mặc định 20 px. Transparency là phần của desktop hiện qua cửa sổ; ở 0% cửa sổ SHALL đặc. Blur SHALL cộng thêm vào độ mờ có sẵn của kính. Thay đổi SHALL có hiệu lực ngay trong lúc kéo và SHALL được giữ trên máy sau khi khởi động lại app. Thanh kéo đang khác mặc định SHALL có nút Reset. Nơi cửa sổ luôn đặc (Linux, trình duyệt) SHALL NOT có hai thanh kéo này. Khi Reduce transparency của hệ thống đang bật, hai thanh kéo SHALL bị khoá, kèm dòng nói vì sao.

#### Scenario: Kéo Transparency về 0

- **WHEN** người dùng kéo Transparency từ 70% về 0%
- **THEN** cửa sổ đặc dần trong lúc kéo, và ở 0% không còn thấy gì ở phía sau

#### Scenario: Nhớ sau khi khởi động lại

- **WHEN** người dùng đặt Blur 40 px rồi khởi động lại app
- **THEN** Blur vẫn là 40 px

#### Scenario: Về mặc định

- **WHEN** Transparency đang là 35% và người dùng bấm Reset của nó
- **THEN** Transparency trở lại 70% và nút Reset biến mất

### Requirement: Màu chữ trên kính

Khi cửa sổ trong suốt, chữ chính, chữ phụ và chữ nhạt SHALL tương phản ít nhất 4.5:1 với kính, dù phía sau cửa sổ là nền trắng hay nền đen. App SHALL đạt mức đó bằng cách dịch màu chữ về phía trắng ở theme tối, về phía đen ở theme sáng, và chỉ dịch vừa đủ. Màu nhấn và màu trạng thái SHALL dịch cùng cách, nhưng dừng khi dịch thêm sẽ làm các trạng thái khó phân biệt. Khi cửa sổ đặc, app SHALL dùng đúng màu của theme. Màu viền và nền phụ do theme đặt SHALL vẫn có tác dụng trên kính, với theme có sẵn lẫn theme tuỳ chỉnh.

#### Scenario: Desktop trắng sau theme tối

- **WHEN** cửa sổ dùng theme One Dark Pro với Transparency 70% và nằm trên một desktop trắng
- **THEN** chữ chính, chữ phụ và chữ nhạt trên kính đạt ít nhất 4.5:1

#### Scenario: Cửa sổ đặc

- **WHEN** Transparency là 0%
- **THEN** chữ và màu trạng thái có đúng màu mà theme đặt

#### Scenario: Theme tuỳ chỉnh đặt màu viền

- **WHEN** một file theme đặt `border` và người dùng chọn theme đó
- **THEN** viền trên kính mang sắc của màu đó, và khi cửa sổ đặc thì viền trên nền chính đúng bằng màu đó

### Requirement: Cảnh báo tương phản cho theme tuỳ chỉnh

Khi đọc một file theme tuỳ chỉnh, app SHALL cảnh báo từng cặp màu không đạt mức của requirement "Viền focus nhìn thấy được" và requirement "Tương phản của chữ", nêu tỉ lệ đo được, tên hai màu và mức cần đạt. Theme vẫn dùng được khi có cảnh báo.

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
