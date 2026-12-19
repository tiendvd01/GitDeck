# Spec Delta

## Purpose

Các thao tác từ panel chi tiết làm thay đổi trạng thái của một issue hoặc pull request trên GitHub bằng tài khoản GitHub CLI: merge, review, close và reopen. Capability này quy định khi nào mỗi thao tác hiện ra, khi nào bị tắt, phải xác nhận gì trước khi gửi và điều gì xảy ra sau khi gửi.

## ADDED Requirements

### Requirement: Merge pull request từ panel

Panel chi tiết SHALL hiện nút Merge trên pull request đang mở và không phải draft. Người dùng SHALL chọn phương thức merge trong số các phương thức repo cho phép (merge commit, squash, rebase), và GitDeck SHALL gửi đúng phương thức đã chọn.

#### Scenario: Pull request đang mở

- **WHEN** panel hiện một pull request đang mở, không phải draft
- **THEN** panel có nút Merge

#### Scenario: Draft, đã đóng hoặc đã merge

- **WHEN** panel hiện một pull request draft, đã đóng hoặc đã merge
- **THEN** panel không có nút Merge

#### Scenario: Repo chỉ cho phép một số phương thức

- **WHEN** repo cho phép merge commit và squash nhưng không cho rebase, và người dùng mở dialog merge
- **THEN** danh sách phương thức có merge commit và squash, không có rebase

### Requirement: Merge bị tắt kèm lý do

Nút Merge SHALL bị tắt khi GitHub báo pull request có conflict, hoặc khi tài khoản GitHub CLI không có quyền ghi vào repo. Khi nút bị tắt, panel SHALL hiện lý do bằng chữ đọc được ngay trên panel, nói điều gì chặn và người dùng nên làm gì.

#### Scenario: Có conflict

- **WHEN** panel hiện một pull request đang mở mà GitHub báo có conflict
- **THEN** nút Merge bị tắt và panel hiện dòng chữ nói pull request có conflict với nhánh base

#### Scenario: Không có quyền ghi

- **WHEN** panel hiện một pull request đang mở trong repo mà tài khoản chỉ có quyền đọc
- **THEN** nút Merge bị tắt và panel hiện dòng chữ nói tài khoản cần quyền ghi vào repo

#### Scenario: GitHub chưa tính xong

- **WHEN** GitHub chưa biết pull request có merge được không
- **THEN** nút Merge vẫn bấm được, và nếu GitHub từ chối thì lỗi hiện trong dialog

### Requirement: Xác nhận trước khi merge

Merge SHALL hỏi xác nhận trong một dialog nêu số và tiêu đề của pull request, nhánh base và phương thức merge. GitDeck SHALL NOT gửi gì lên GitHub cho tới khi người dùng xác nhận. Khi GitHub từ chối, dialog SHALL ở lại và hiện lỗi.

#### Scenario: Huỷ

- **WHEN** người dùng bấm Merge rồi bấm Cancel trong dialog
- **THEN** dialog đóng và không có gì được gửi lên GitHub

#### Scenario: Xác nhận

- **WHEN** người dùng bấm Merge, chọn squash rồi xác nhận
- **THEN** GitDeck gửi yêu cầu merge pull request đó bằng squash, dialog đóng và có thông báo đã merge

#### Scenario: GitHub từ chối

- **WHEN** người dùng xác nhận merge và GitHub trả lỗi
- **THEN** dialog vẫn mở và hiện lỗi đó

### Requirement: Approve và Request changes

Trên pull request đang mở hoặc draft mà tài khoản GitHub CLI không phải tác giả, panel SHALL có Approve và Request changes. Request changes SHALL yêu cầu người dùng viết nội dung trước khi gửi. Trên pull request của chính tài khoản, panel SHALL NOT có hai thao tác này.

#### Scenario: Approve

- **WHEN** người dùng chọn Approve trên pull request của người khác
- **THEN** GitDeck gửi một review approve và có thông báo đã approve

#### Scenario: Request changes không có nội dung

- **WHEN** người dùng mở Request changes và gửi khi ô nội dung còn trống
- **THEN** không có gì được gửi lên GitHub và dialog nói cần viết điều phải sửa

#### Scenario: Request changes có nội dung

- **WHEN** người dùng mở Request changes, viết nội dung rồi gửi
- **THEN** GitDeck gửi một review request changes kèm nội dung đó

#### Scenario: Pull request của chính mình

- **WHEN** panel hiện một pull request do tài khoản GitHub CLI tạo
- **THEN** panel không có Approve và Request changes

### Requirement: Close và Reopen

Panel SHALL có Close trên issue hoặc pull request đang mở (kể cả draft), và Reopen trên issue hoặc pull request đã đóng. Pull request đã merge SHALL NOT có cả hai.

#### Scenario: Issue đang mở

- **WHEN** panel hiện một issue đang mở
- **THEN** menu More actions có "Close issue" và không có "Reopen issue"

#### Scenario: Pull request đã đóng

- **WHEN** panel hiện một pull request đã đóng mà chưa merge
- **THEN** menu More actions có "Reopen pull request" và không có "Close pull request"

#### Scenario: Pull request đã merge

- **WHEN** panel hiện một pull request đã merge
- **THEN** menu More actions không có Close lẫn Reopen

### Requirement: Sau khi thao tác thành công

Sau khi merge, review, close hoặc reopen thành công, panel SHALL tải lại bản xem từ GitHub. Khi item thuộc một repo đã sync, GitDeck SHALL sync repo đó để dòng trong list theo trạng thái mới. Khi thao tác thất bại, GitDeck SHALL hiện lỗi và giữ nguyên bản xem.

#### Scenario: Đóng một issue đã sync

- **WHEN** người dùng đóng một issue thuộc repo đã sync
- **THEN** bản xem tải lại và hiện issue đã đóng, và repo đó được sync

#### Scenario: Item mở từ board, repo chưa sync

- **WHEN** người dùng đóng một issue mở từ card trên board mà repo của nó không có trong GitDeck
- **THEN** bản xem tải lại, và không có lần sync nào chạy

#### Scenario: Thao tác thất bại

- **WHEN** GitHub từ chối một yêu cầu close
- **THEN** có thông báo lỗi và bản xem giữ nguyên

### Requirement: Kiểm tra đầu vào trước khi gửi

GitDeck SHALL từ chối, không gửi lên GitHub, một yêu cầu ghi có id rỗng hoặc sai dạng, phương thức merge không thuộc merge commit, squash, rebase, loại review không thuộc approve, request changes, hoặc request changes không có nội dung. Yêu cầu ghi SHALL chỉ được gửi một lần, không tự thử lại khi lỗi.

#### Scenario: Phương thức merge lạ

- **WHEN** một yêu cầu merge tới với phương thức không thuộc ba phương thức của GitHub
- **THEN** yêu cầu bị từ chối kèm lỗi và không có request nào tới GitHub

#### Scenario: Request changes rỗng

- **WHEN** một yêu cầu request changes tới với nội dung chỉ gồm khoảng trắng
- **THEN** yêu cầu bị từ chối kèm lỗi và không có request nào tới GitHub

#### Scenario: Id sai dạng

- **WHEN** một yêu cầu close tới với id rỗng hoặc có ký tự ngoài chữ, số, `_`, `-`, `=`
- **THEN** yêu cầu bị từ chối kèm lỗi và không có request nào tới GitHub
