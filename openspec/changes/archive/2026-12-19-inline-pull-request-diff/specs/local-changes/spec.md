# Spec Delta

## MODIFIED Requirements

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
