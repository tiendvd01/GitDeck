# local-changes Specification

## Purpose

GitDeck cho xem nội dung thay đổi chưa commit của từng file trong checkout đã liên kết, ngay trong app. Capability này quy định hai bản nào được so với nhau, cách hiển thị, và khi nào nội dung không được hiện.

## Requirements

### Requirement: Mở thay đổi của một file

Mỗi file trong danh sách thay đổi của Git status SHALL là một nút bấm được bằng chuột và bàn phím. Kích hoạt nút SHALL mở hộp thoại có tiêu đề là đường dẫn file và hiện nội dung thay đổi của file đó. Đóng hộp thoại SHALL đưa focus về nút vừa bấm.

#### Scenario: Bấm vào một file đã sửa

- **WHEN** người dùng bấm vào file `src/app.tsx` trong danh sách thay đổi
- **THEN** hộp thoại có tiêu đề `src/app.tsx` mở ra và hiện bản cũ bên trái, bản mới bên phải

#### Scenario: Dùng bàn phím

- **WHEN** người dùng Tab tới một file trong danh sách và nhấn Enter
- **THEN** hộp thoại thay đổi của file đó mở ra
- **AND** nhấn Esc đóng hộp thoại và focus trở lại file đó trong danh sách

### Requirement: Hai bản được so theo vùng thay đổi

Bản cũ và bản mới SHALL được chọn theo vùng của thay đổi: staged so bản ở HEAD với bản trong index; changed so bản trong index với file đang có; untracked so nội dung rỗng với file đang có; conflict so bản ở HEAD với file đang có. Bản không tồn tại (file mới thêm, file đã xoá, chưa có commit nào) SHALL được coi là rỗng. Với file đổi tên, bản cũ SHALL đọc từ đường dẫn cũ.

#### Scenario: File vừa staged vừa sửa tiếp

- **WHEN** một file có nội dung `one` ở HEAD, `two` trong index và `three` trên đĩa
- **THEN** mở dòng staged của file hiện `one` → `two`
- **AND** mở dòng changed của file hiện `two` → `three`

#### Scenario: File untracked

- **WHEN** người dùng mở một file untracked
- **THEN** bên trái rỗng và bên phải là toàn bộ nội dung file

#### Scenario: File đã xoá

- **WHEN** người dùng mở một file đã xoá khỏi thư mục làm việc
- **THEN** bên trái là nội dung trong index và bên phải rỗng

#### Scenario: File đổi tên đã staged

- **WHEN** người dùng mở một file đã staged với tên đổi từ `old.rs` thành `new.rs`
- **THEN** bên trái là nội dung của `old.rs` ở HEAD và bên phải là nội dung của `new.rs` trong index

### Requirement: Hiển thị thay đổi

Hộp thoại SHALL đánh dấu các dòng thay đổi ở cả hai bên bằng nền riêng và hiện số dòng, không gạch chân chữ nào. Các đoạn không đổi dài SHALL được gấp lại thành một dòng cho biết số dòng bị ẩn, và mở ra được. Nội dung SHALL chỉ đọc. Khi hai bản giống nhau, hộp thoại SHALL nói rằng không có khác biệt thay vì hiện hai cột giống nhau.

#### Scenario: File dài chỉ đổi một dòng

- **WHEN** người dùng mở một file 500 dòng có một dòng thay đổi
- **THEN** dòng thay đổi và vài dòng quanh nó được hiện, phần còn lại được gấp và ghi số dòng bị ẩn

#### Scenario: Không gạch chân phần chữ thay đổi

- **WHEN** người dùng mở một file có một dòng đổi từ `b = 2` thành `b = 3`
- **THEN** dòng đó có nền của dòng thay đổi ở cả hai bên, và không chữ nào trong dòng bị gạch chân

#### Scenario: Hai bản giống nhau

- **WHEN** file đã trở lại đúng nội dung cũ trước khi người dùng mở nó
- **THEN** hộp thoại hiện "No differences."

### Requirement: Tô màu cú pháp

Nội dung ở cả hai bên SHALL được tô màu cú pháp theo ngôn ngữ đoán từ tên file, bằng màu code của theme đang dùng. Khi người dùng đổi theme, màu code SHALL đổi theo mà không cần mở lại. File có ngôn ngữ không nhận ra, hoặc có hai bản cộng lại hơn 200.000 ký tự, SHALL hiện dạng chữ thường không tô màu. Việc tô màu SHALL NOT chặn việc hiện nội dung: thay đổi hiện trước, màu thêm vào sau.

#### Scenario: File TypeScript ở giao diện tối

- **WHEN** người dùng mở `src/app.tsx` khi app đang ở giao diện tối với theme One Dark Pro
- **THEN** từ khoá có màu `token-keyword`, chuỗi có màu `token-string` và chú thích có màu `token-comment` của theme One Dark Pro

#### Scenario: Đổi theme khi hộp thoại đang mở

- **WHEN** người dùng đổi từ theme Light sang theme Paper trong khi hộp thoại đang mở
- **THEN** màu code đổi sang màu của theme Paper

#### Scenario: Ngôn ngữ không nhận ra

- **WHEN** người dùng mở file `notes.xyz`
- **THEN** thay đổi vẫn hiện đầy đủ, ở dạng chữ không tô màu

### Requirement: File không hiện nội dung

GitDeck SHALL NOT hiện nội dung khi một trong hai bản là nhị phân hoặc lớn hơn 1 MB. Thay vào đó hộp thoại SHALL hiện một dòng nói lý do. GitDeck SHALL NOT đọc quá 1 MB của mỗi bản vào bộ nhớ.

#### Scenario: File nhị phân

- **WHEN** người dùng mở một file PNG đã sửa
- **THEN** hộp thoại hiện "Binary file. GitDeck shows changes for text files only."

#### Scenario: File quá lớn

- **WHEN** người dùng mở một file văn bản 5 MB
- **THEN** hộp thoại hiện "This file is larger than 1 MB. Open it in your editor to see the changes."

### Requirement: Đọc thay đổi an toàn

Việc đọc thay đổi SHALL chỉ đọc file nằm trong checkout: đường dẫn tuyệt đối hoặc có `..` SHALL bị từ chối, và symlink SHALL được hiện bằng đường dẫn đích của nó chứ không đọc file đích. Việc đọc SHALL NOT thay đổi index, thư mục làm việc hay bất kỳ ref nào, và SHALL NOT truy cập mạng.

#### Scenario: Đường dẫn ra ngoài checkout

- **WHEN** có yêu cầu đọc thay đổi của `../secret.txt`
- **THEN** yêu cầu bị từ chối và không file nào được đọc

#### Scenario: Symlink trỏ ra ngoài

- **WHEN** người dùng mở một symlink untracked trỏ tới `/etc/hosts`
- **THEN** bên phải hiện chữ `/etc/hosts`, không phải nội dung của file đó

### Requirement: Lỗi khi đọc thay đổi

Khi không đọc được thay đổi (checkout đã bị gỡ liên kết, không chạy được git), hộp thoại SHALL hiện thông báo lỗi nói điều gì đã hỏng và vẫn đóng được.

#### Scenario: Checkout không còn

- **WHEN** người dùng mở một file sau khi thư mục checkout đã bị xoá
- **THEN** hộp thoại hiện thông báo lỗi thay cho nội dung
