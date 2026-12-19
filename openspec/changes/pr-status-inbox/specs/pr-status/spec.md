# Spec Delta

## Purpose

GitDeck biết trạng thái của pull request đang mở: ai được mời review, kết quả review và kết quả CI. Capability này quy định các dữ liệu đó được lấy và lưu thế nào, và inbox dùng chúng ra sao.

## ADDED Requirements

### Requirement: Lưu người được mời review

Khi sync, GitDeck SHALL lưu cho mỗi pull request danh sách login của những người đang được mời review. Team được mời review không nằm trong danh sách này. Issue luôn có danh sách rỗng.

#### Scenario: Pull request có người được mời review

- **WHEN** sync nhận một pull request mà GitHub báo `ann` và `bob` đang được mời review
- **THEN** item đó được lưu với người được mời review là `ann` và `bob`

#### Scenario: Pull request đã lưu từ trước và chưa đổi

- **WHEN** một pull request đang mở đã được lưu ở lần sync trước, chưa đổi gì, và lần sync này dùng một token
- **THEN** danh sách người được mời review của nó được ghi lại theo GitHub

#### Scenario: Chỉ có team được mời

- **WHEN** pull request chỉ mời một team review
- **THEN** danh sách người được mời review của item là rỗng

### Requirement: Đọc kết quả review và CI ở mỗi lần sync

Mỗi lần sync một repo bằng một token, GitDeck SHALL đọc kết quả review (`APPROVED`, `CHANGES_REQUESTED`, `REVIEW_REQUIRED`) và kết quả CI gộp của commit cuối (`success`, `failure`, `pending`) cho tối đa 100 pull request đang mở mới cập nhật nhất của repo đó, bằng một request, kể cả khi danh sách pull request không đổi (304). Giá trị GitHub không trả về được lưu là chưa biết.

#### Scenario: CI đổi nhưng pull request không đổi

- **WHEN** sync tăng dần một repo, GitHub trả 304 cho danh sách pull request, và CI của PR #7 vừa chuyển sang lỗi
- **THEN** PR #7 được lưu với kết quả CI là `failure`

#### Scenario: Quy đổi kết quả CI

- **WHEN** GitHub báo trạng thái gộp là `ERROR` cho một PR và `EXPECTED` cho một PR khác
- **THEN** PR thứ nhất được lưu là `failure` và PR thứ hai là `pending`

#### Scenario: Chưa có CI hoặc chưa có kết quả review

- **WHEN** GitHub không trả trạng thái CI hoặc kết quả review cho một PR đang mở
- **THEN** giá trị tương ứng của PR đó được lưu là chưa biết

#### Scenario: Trang pull request về sau

- **WHEN** một lần sync sau nhận lại PR #7 từ danh sách pull request vì nó vừa đổi
- **THEN** kết quả review và kết quả CI đã lưu của PR #7 được giữ nguyên cho tới lần đọc kế tiếp

### Requirement: Đọc trạng thái pull request không làm hỏng sync

Việc đọc kết quả review và CI SHALL không làm lần sync thất bại. Không có token thì GitDeck SHALL bỏ qua việc đọc này. Khi request này lỗi, lần sync vẫn tính là thành công, repo không bị ghi lỗi và giá trị đã lưu được giữ. Sync nền đang giữ quota cho người dùng SHALL không gửi request này.

#### Scenario: Không có token

- **WHEN** sync một repo công khai mà không có token nào
- **THEN** GitDeck không gửi request đọc trạng thái pull request
- **AND** lần sync vẫn thành công

#### Scenario: Request lỗi

- **WHEN** các trang đã lưu xong và request đọc trạng thái pull request trả lỗi
- **THEN** lần sync được tính là thành công và repo không hiện lỗi sync
- **AND** kết quả review và CI đã lưu trước đó không đổi

#### Scenario: Sync nền khi quota thấp

- **WHEN** sync nền đã lưu xong các trang và quota REST của token còn dưới 10%
- **THEN** GitDeck không gửi request đọc trạng thái pull request

#### Scenario: Người dùng bấm Sync khi quota thấp

- **WHEN** quota REST còn dưới 10% và người dùng bấm Sync
- **THEN** GitDeck vẫn gửi request đọc trạng thái pull request

### Requirement: Kết quả review và CI không làm item thành chưa đọc

Việc lưu kết quả review và kết quả CI SHALL không đổi thời điểm cập nhật của item. Một item đã đọc vẫn là đã đọc, và một item đã archive vẫn ẩn, khi chỉ có hai giá trị này đổi.

#### Scenario: CI chạy xong trên PR đã đọc

- **WHEN** người dùng đã đọc PR #7 và lần sync sau chỉ ghi nhận CI của nó chuyển từ `pending` sang `success`
- **THEN** PR #7 vẫn là đã đọc và thời điểm cập nhật của nó không đổi

### Requirement: Nhóm của view Pull requests

Trong view **Pull requests**, GitDeck SHALL xếp pull request vào nhóm đầu tiên phù hợp, từ trên xuống: **Needs your review** (đang mở, mình được mời review), **Returned to you** (của mình, bị yêu cầu sửa), **Approved** (của mình, đã duyệt), **Waiting for review** (của mình, không phải draft), **Drafts** (của mình, draft), **Other pull requests**. "Của mình" là PR do login của GitHub CLI mở. Trong mỗi nhóm, item đã pin đứng trước, rồi tới item mới cập nhật nhất. Các view khác giữ nhóm hiện có.

#### Scenario: PR của mình bị yêu cầu sửa

- **WHEN** PR do mình mở có kết quả review là `CHANGES_REQUESTED`
- **THEN** PR đó nằm trong nhóm **Returned to you**

#### Scenario: PR của mình chưa có ai duyệt

- **WHEN** PR do mình mở, không phải draft, có kết quả review là `REVIEW_REQUIRED` hoặc chưa biết
- **THEN** PR đó nằm trong nhóm **Waiting for review**

#### Scenario: Phù hợp nhiều nhóm

- **WHEN** PR do mình mở đã được duyệt và mình cũng được mời review PR đó
- **THEN** PR đó nằm trong nhóm **Needs your review**

#### Scenario: PR của người khác

- **WHEN** PR do người khác mở và mình không được mời review
- **THEN** PR đó nằm trong nhóm **Other pull requests**

#### Scenario: PR đã đóng hoặc đã merge

- **WHEN** bộ lọc trạng thái đang hiện cả PR đã đóng và một PR đã merge của mình từng được duyệt
- **THEN** PR đó nằm trong nhóm **Other pull requests**

#### Scenario: Chưa đăng nhập GitHub CLI

- **WHEN** GitDeck không biết login của GitHub CLI
- **THEN** mọi pull request nằm trong nhóm **Other pull requests**

### Requirement: View Review requests

Sidebar SHALL có view **Review requests** liệt kê các pull request đang mở mà login của GitHub CLI được mời review, không gồm item đang snooze hoặc đã archive. View này SHALL có số đếm ở sidebar, lệnh trong command palette và phím `g` rồi `r`. Khi GitDeck không biết login của GitHub CLI, view SHALL hướng người dùng đăng nhập, như **Assigned to me**.

#### Scenario: Được mời review

- **WHEN** PR #7 đang mở và `ann` (login của GitHub CLI, không phân biệt hoa thường) nằm trong danh sách người được mời review
- **THEN** PR #7 có trong view **Review requests** và được tính vào số đếm của view

#### Scenario: PR đã merge

- **WHEN** PR #7 đã merge nhưng danh sách người được mời review vẫn còn `ann`
- **THEN** PR #7 không có trong view **Review requests**

#### Scenario: Phím tắt

- **WHEN** người dùng nhấn `g` rồi `r` trong vòng 1,5 giây
- **THEN** danh sách chuyển sang view **Review requests**

#### Scenario: Chưa đăng nhập GitHub CLI

- **WHEN** người dùng mở view **Review requests** khi chưa đăng nhập GitHub CLI
- **THEN** danh sách hiện "Sign in to the GitHub CLI" cùng nút mở **GitHub settings**

### Requirement: Biểu tượng trạng thái trên dòng pull request

Mỗi dòng của một pull request đang mở trong danh sách SHALL hiện một biểu tượng cho kết quả CI và một biểu tượng cho kết quả review, mỗi biểu tượng có nhãn cho trình đọc màn hình. Giá trị chưa biết thì không hiện biểu tượng. Trên dòng đang chọn, biểu tượng SHALL vẽ bằng màu chữ chính.

#### Scenario: CI lỗi và chờ review

- **WHEN** một PR đang mở có kết quả CI là `failure` và kết quả review là `REVIEW_REQUIRED`
- **THEN** dòng của nó có biểu tượng mang nhãn "Checks failed" và biểu tượng mang nhãn "Review required"

#### Scenario: Chưa biết

- **WHEN** một PR đang mở chưa có kết quả CI và kết quả review
- **THEN** dòng của nó không có biểu tượng nào trong hai loại này

#### Scenario: Issue và PR đã đóng

- **WHEN** dòng là một issue, hoặc một PR đã đóng hay đã merge
- **THEN** dòng đó không có biểu tượng CI hay review
