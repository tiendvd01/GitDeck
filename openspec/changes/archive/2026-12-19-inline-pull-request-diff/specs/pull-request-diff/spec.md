# Spec Delta

## MODIFIED Requirements

### Requirement: Nội dung là các đoạn thay đổi của pull request

Phần thay đổi SHALL hiện các đoạn thay đổi GitHub tính cho pull request ở dạng một cột, theo đúng thứ tự trong patch, mỗi đoạn bắt đầu bằng dòng `@@` của nó. Mỗi dòng SHALL có số dòng cũ và mới (dòng thêm không có số cũ, dòng xoá không có số mới), dấu `+` hoặc `-`, và nền riêng cho dòng thêm và dòng xoá. Nội dung SHALL chỉ đọc, tô màu cú pháp bằng màu code của theme, không gạch chân chữ nào.

#### Scenario: Một đoạn sửa một dòng

- **WHEN** patch của file là một đoạn bắt đầu ở dòng 10 của cả hai bản, đổi dòng thứ hai từ `b = 2` thành `b = 3`
- **THEN** dòng `- b = 2` mang số cũ 11 và không có số mới, ngay sau nó là dòng `+ b = 3` mang số mới 11 và không có số cũ

#### Scenario: Hai đoạn cách xa nhau

- **WHEN** patch có một đoạn ở dòng 10 và một đoạn ở dòng 200
- **THEN** mỗi đoạn bắt đầu bằng dòng `@@` của nó
- **AND** dòng đầu của đoạn sau mang số 200

#### Scenario: File mới thêm

- **WHEN** người dùng xem một file được thêm trong pull request
- **THEN** mọi dòng có dấu `+` và số mới đánh từ 1

### Requirement: Đọc thay đổi từ GitHub một lần cho mỗi pull request

GitDeck SHALL đọc thay đổi của các file bằng tài khoản GitHub CLI, trong một request cho 100 file đầu của pull request, khi tab Code của pull request được mở. Mở lại tab Code của cùng pull request SHALL dùng lại kết quả đó mà không gửi request, cho tới khi pull request được cập nhật. Một lần đọc lỗi SHALL NOT được giữ lại.

#### Scenario: Mở hai file liên tiếp

- **WHEN** người dùng thu gọn rồi mở lại một file, sau đó mở một file đang thu gọn khác của cùng pull request
- **THEN** GitDeck không gửi thêm request đọc thay đổi nào

#### Scenario: Chuyển tab rồi quay lại

- **WHEN** người dùng mở tab Code, chuyển sang Summary, rồi quay lại tab Code
- **THEN** GitDeck chỉ gửi một request đọc thay đổi

#### Scenario: Pull request có commit mới

- **WHEN** pull request được cập nhật sau lần đọc trước và người dùng mở tab Code
- **THEN** GitDeck đọc lại thay đổi từ GitHub

#### Scenario: Đọc lỗi rồi thử lại

- **WHEN** lần đọc đầu thất bại và người dùng bấm **Try again**
- **THEN** GitDeck gửi request đọc lần nữa

### Requirement: File không có diff dạng chữ

Khi GitHub không trả diff dạng chữ cho file (file nhị phân, diff quá lớn, file chỉ đổi tên) hoặc file không nằm trong 100 file đầu, dưới dòng tên file SHALL hiện một dòng nói lý do và hướng người dùng mở pull request trên GitHub, thay cho nội dung.

#### Scenario: File ảnh

- **WHEN** pull request có một file PNG
- **THEN** dưới tên file đó hiện "GitHub has no text diff for this file: it is binary, too large or only renamed. Open the pull request on GitHub to see it."

### Requirement: Lỗi khi đọc thay đổi của pull request

Khi không đọc được thay đổi (mất mạng, chưa đăng nhập GitHub CLI, không có quyền), tab Code SHALL vẫn liệt kê các file, và SHALL hiện một thông báo lỗi nói điều gì đã hỏng, kèm nút **Try again** để đọc lại.

#### Scenario: Mất mạng

- **WHEN** người dùng mở tab Code khi máy không kết nối được tới GitHub
- **THEN** danh sách file vẫn hiện, kèm thông báo "Could not reach GitHub. Check your connection, then try again." và nút **Try again**

## ADDED Requirements

### Requirement: Thay đổi hiện dưới từng file

Trong tab Code, thay đổi của mỗi file SHALL hiện ngay dưới dòng tên file, không mở hộp thoại hay trình duyệt. Dòng tên file SHALL là nút bấm được bằng chuột và bàn phím để thu gọn hoặc mở lại phần thay đổi, và SHALL cho trình đọc màn hình biết phần đó đang mở hay thu gọn. File có hơn 500 dòng diff SHALL bắt đầu ở trạng thái thu gọn; các file khác bắt đầu ở trạng thái mở.

#### Scenario: Mở tab Code

- **WHEN** người dùng mở tab Code của một pull request có 3 file
- **THEN** thay đổi của từng file hiện ngay dưới tên file đó
- **AND** không có hộp thoại nào mở và trình duyệt không được mở

#### Scenario: Thu gọn một file

- **WHEN** người dùng bấm vào tên file `src/app.tsx`
- **THEN** thay đổi của `src/app.tsx` được ẩn, thay đổi của các file khác vẫn hiện
- **AND** bấm lần nữa hiện lại thay đổi của file đó

#### Scenario: File có diff lớn

- **WHEN** patch của một file có 800 dòng
- **THEN** file đó bắt đầu ở trạng thái thu gọn và hiện thay đổi khi người dùng bấm vào tên file

## REMOVED Requirements

### Requirement: Mở thay đổi của một file trong pull request

**Reason**: Thay đổi không còn mở trong hộp thoại cho từng file; nó hiện ngay dưới tên file trong tab Code.
**Migration**: Xem requirement "Thay đổi hiện dưới từng file".
