# project-fields Specification

## Purpose

Inbox và panel chi tiết dùng field của GitHub Project đang chọn (trạng thái, sprint, deadline, độ ưu tiên), để người dùng biết nên làm việc nào trước và cập nhật việc đó mà không phải mở GitHub.

## Requirements

### Requirement: Đọc các item đang mở của project cùng với sync

Khi đã chọn một project, GitDeck SHALL đọc các item đang mở của project đó, không phụ thuộc filter của Board, mỗi lần sync tất cả repository, và khi đổi project hay tài khoản. Lần đọc gần nhất SHALL được dùng ngay khi mở app, tới khi đọc xong lần mới. Đọc lỗi SHALL giữ dữ liệu đã đọc trước đó và SHALL NOT hiện thông báo; lỗi của project vẫn hiện ở Board.

#### Scenario: Chưa đọc được project

- **WHEN** đăng nhập GitHub CLI không có scope để đọc project và người dùng mở Assigned to me
- **THEN** danh sách chia nhóm Needs you, New activity, Yours như khi chưa chọn project, và không có thông báo lỗi

#### Scenario: Mở lại app

- **WHEN** người dùng mở lại app và GitDeck chưa đọc xong project
- **THEN** Assigned to me đã chia nhóm theo lần đọc gần nhất

### Requirement: Field nào là deadline, sprint và độ ưu tiên

Deadline và sprint SHALL là field End và Iteration của Timeline, kể cả khi người dùng đã đổi chúng trong **Fields**. Độ ưu tiên SHALL là field single-select đầu tiên có tên chứa *priority*. Field mà project không có SHALL NOT hiện ở đâu.

#### Scenario: Đổi field trên Timeline

- **WHEN** người dùng đặt End của Timeline thành field "Ship by" rồi quay lại Inbox
- **THEN** Inbox và panel chi tiết dùng "Ship by" làm deadline

### Requirement: Assigned to me chia nhóm theo hạn

Khi có ít nhất một item trong Assigned to me nằm trong project đang chọn và project có field deadline hoặc iteration, view này SHALL chia nhóm theo thứ tự: Overdue (deadline đã qua, hoặc không có deadline và sprint đã hết), sprint hiện tại, sprint kế tiếp, Everything else. Các view khác SHALL giữ cách chia nhóm của chúng.

#### Scenario: Deadline đã qua

- **WHEN** issue A thuộc sprint kế tiếp và có deadline là hôm qua
- **THEN** issue A nằm trong Overdue

#### Scenario: Sprint đã hết

- **WHEN** issue A thuộc một sprint đã hết và không có deadline
- **THEN** issue A nằm trong Overdue, với chữ "<tên sprint> ended" ở chỗ của deadline

### Requirement: Việc gấp đứng trước trong nhóm

Trong mỗi nhóm của Assigned to me chia theo hạn, item được pin SHALL đứng đầu, rồi tới deadline sớm nhất, độ ưu tiên cao nhất, và item mới cập nhật nhất. Thứ tự người dùng tự đặt bằng `sort:` SHALL thay cho deadline và độ ưu tiên.

#### Scenario: Cùng một sprint

- **WHEN** issue A và B thuộc sprint hiện tại, không có deadline, A có độ ưu tiên High và B có Low
- **THEN** cả hai nằm trong nhóm sprint hiện tại, A đứng trên B

### Requirement: Dòng của item nói item đang ở đâu trong project

Ở mọi view trừ Notifications, dòng của một item nằm trong project đang chọn SHALL hiện trạng thái, độ ưu tiên và deadline của nó. Deadline đã qua, và deadline hôm nay hoặc ngày mai, SHALL có màu riêng.

#### Scenario: Deadline ngày mai

- **WHEN** issue A có deadline là ngày mai
- **THEN** dòng của A hiện "Tomorrow"

### Requirement: Đổi field của project trong panel

Với item nằm trong project đang chọn, panel SHALL hiện trạng thái của project ở phần đầu, thay cho trạng thái riêng của issue trên GitHub, và hiện sprint, deadline, độ ưu tiên trong Summary. Người dùng SHALL đổi hoặc xoá được từng giá trị, trên GitHub. Khi tài khoản không có quyền sửa project, các giá trị SHALL chỉ để xem.

#### Scenario: Đổi trạng thái

- **WHEN** panel hiện issue A ở trạng thái Todo và người dùng chọn In Review
- **THEN** GitDeck đổi Status của A trong project, và dòng của A trong Inbox hiện In Review

#### Scenario: Issue không nằm trong project

- **WHEN** panel hiện một issue không nằm trong project đang chọn
- **THEN** phần đầu hiện trạng thái của issue trên GitHub như trước, và Summary không có sprint, deadline hay độ ưu tiên

#### Scenario: Đóng với lý do khác

- **WHEN** issue A nằm trong project, repository của nó có trạng thái Not planned và Duplicate, và người dùng mở More actions
- **THEN** menu có "Close as not planned" và "Close as duplicate…" bên dưới "Close issue"

### Requirement: Giá trị mới hiện ở mọi nơi

Sau khi GitHub nhận một giá trị mới, panel, dòng trong Inbox và card trên Board SHALL cùng hiện giá trị đó, kể cả khi lần đọc kế tiếp còn trả về giá trị cũ. Khi GitHub từ chối, giá trị cũ SHALL được giữ và lý do SHALL được hiện.

#### Scenario: Sync ngay sau khi đổi

- **WHEN** người dùng vừa đổi sprint của issue A, sync ngay sau đó, và GitHub còn trả về sprint cũ
- **THEN** dòng của A vẫn nằm trong nhóm của sprint mới

#### Scenario: Thiếu scope

- **WHEN** đăng nhập GitHub CLI chỉ có scope `read:project` và người dùng đổi deadline của issue A
- **THEN** deadline của A giữ nguyên và GitDeck nêu lệnh `gh auth refresh -s project`
