# pull-request-diff Specification

## Purpose

GitDeck cho xem thay đổi của từng file trong một pull request ngay trong app, từ tab Code của panel chi tiết. Capability này quy định cách mở, nội dung được hiện, cách đọc từ GitHub và khi nào không có nội dung.

## Requirements

### Requirement: Mở thay đổi của một file trong pull request

Mỗi file trong tab Code của pull request SHALL là một nút bấm được bằng chuột và bàn phím. Kích hoạt nút SHALL mở hộp thoại có tiêu đề là đường dẫn file và hiện thay đổi của file đó trong pull request, thay vì mở trình duyệt. Đóng hộp thoại SHALL đưa focus về nút vừa bấm.

#### Scenario: Bấm vào một file

- **WHEN** người dùng bấm vào `src/app.tsx` trong tab Code
- **THEN** hộp thoại có tiêu đề `src/app.tsx` mở ra và hiện bản cũ bên trái, bản mới bên phải
- **AND** trình duyệt không được mở

#### Scenario: Đóng bằng Esc

- **WHEN** người dùng nhấn Esc khi hộp thoại đang mở
- **THEN** hộp thoại đóng và focus trở lại file đó trong tab Code

### Requirement: Nội dung là các đoạn thay đổi của pull request

Hộp thoại SHALL hiện các đoạn thay đổi mà GitHub tính cho pull request (so nhánh head với điểm tách khỏi nhánh base), mỗi đoạn kèm các dòng không đổi xung quanh. Dòng bị xoá chỉ có ở bên trái, dòng thêm chỉ có ở bên phải. Số dòng ở mỗi bên SHALL là số dòng thật trong file ở bản đó. Giữa hai đoạn SHALL có một dòng ngăn không mang số dòng. Nội dung SHALL chỉ đọc và được tô màu cú pháp như thay đổi local.

#### Scenario: Một đoạn sửa một dòng

- **WHEN** patch của file là một đoạn bắt đầu ở dòng 10 của cả hai bản, đổi dòng thứ hai từ `b = 2` thành `b = 3`
- **THEN** bên trái có `b = 2` ở dòng số 11 và bên phải có `b = 3` ở dòng số 11

#### Scenario: Hai đoạn cách xa nhau

- **WHEN** patch có một đoạn ở dòng 10 và một đoạn ở dòng 200
- **THEN** hai đoạn hiện nối tiếp nhau với một dòng ngăn ở giữa
- **AND** dòng đầu của đoạn sau mang số 200

#### Scenario: File mới thêm

- **WHEN** người dùng mở một file được thêm trong pull request
- **THEN** bên trái rỗng và bên phải là toàn bộ nội dung file, đánh số từ 1

### Requirement: Đọc thay đổi từ GitHub một lần cho mỗi pull request

GitDeck SHALL đọc thay đổi của các file bằng tài khoản GitHub CLI, trong một request cho 100 file đầu của pull request, khi người dùng mở file đầu tiên. Các lần mở file sau của cùng pull request SHALL dùng lại kết quả đó mà không gửi request, cho tới khi pull request được cập nhật. Một lần đọc lỗi SHALL NOT được giữ lại: lần mở kế tiếp đọc lại.

#### Scenario: Mở hai file liên tiếp

- **WHEN** người dùng mở một file, đóng lại, rồi mở file khác của cùng pull request
- **THEN** GitDeck chỉ gửi một request đọc thay đổi

#### Scenario: Pull request có commit mới

- **WHEN** pull request được cập nhật sau lần đọc trước và người dùng mở một file
- **THEN** GitDeck đọc lại thay đổi từ GitHub

#### Scenario: Đọc lỗi rồi thử lại

- **WHEN** lần đọc đầu thất bại, người dùng đóng hộp thoại và mở lại file
- **THEN** GitDeck gửi request đọc lần nữa

### Requirement: File không có diff dạng chữ

Khi GitHub không trả diff dạng chữ cho file (file nhị phân, diff quá lớn, file chỉ đổi tên) hoặc file không nằm trong 100 file đầu, hộp thoại SHALL hiện một dòng nói lý do và hướng người dùng mở pull request trên GitHub, thay cho nội dung.

#### Scenario: File ảnh

- **WHEN** người dùng mở một file PNG trong tab Code
- **THEN** hộp thoại hiện "GitHub has no text diff for this file: it is binary, too large or only renamed. Open the pull request on GitHub to see it."

### Requirement: Lỗi khi đọc thay đổi của pull request

Khi không đọc được thay đổi (mất mạng, chưa đăng nhập GitHub CLI, không có quyền), hộp thoại SHALL hiện thông báo lỗi nói điều gì đã hỏng và vẫn đóng được.

#### Scenario: Mất mạng

- **WHEN** người dùng mở một file khi máy không kết nối được tới GitHub
- **THEN** hộp thoại hiện "Could not reach GitHub. Check your connection, then try again."
