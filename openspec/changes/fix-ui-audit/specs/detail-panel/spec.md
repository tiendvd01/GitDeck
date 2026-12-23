# Spec Delta

## MODIFIED Requirements

### Requirement: Vị trí panel theo độ rộng cửa sổ

Panel đang mở SHALL phủ lên list hoặc board và giữ nguyên độ rộng của nội dung phía sau, kèm lớp nền mờ trên phần còn lộ ở mọi độ rộng cửa sổ. Lớp nền SHALL NOT chặn chuột: click một item khác SHALL mở item đó trong panel đang mở, và nội dung phía sau SHALL cuộn được. Click chỗ khác trong workspace bên ngoài panel SHALL đóng panel. Click vào thông báo nổi, click một draft issue, và kéo chọn chữ từ trong panel ra ngoài, SHALL NOT đóng panel.

#### Scenario: Cửa sổ rộng

- **WHEN** cửa sổ rộng từ 1000 point trở lên và panel mở ra
- **THEN** panel phủ lên list hoặc board, kèm lớp nền mờ trên phần nội dung còn lộ

#### Scenario: Cửa sổ hẹp

- **WHEN** cửa sổ hẹp hơn 1000 point và panel mở ra
- **THEN** panel hiện đè lên list hoặc board, kèm lớp nền mờ

#### Scenario: Click lớp nền

- **WHEN** panel đang mở và người dùng click lớp nền ở chỗ không có item nào bên dưới
- **THEN** panel đóng lại và item hiện tại vẫn được chọn

#### Scenario: Click một item khác

- **WHEN** panel đang hiện issue A và người dùng click dòng của issue B, hoặc card của issue B trên board
- **THEN** panel vẫn mở và hiện issue B, không trượt ra rồi trượt vào lại

#### Scenario: Double-click một item

- **WHEN** người dùng double-click dòng của issue B, và lần click đầu làm các dòng dịch chỗ
- **THEN** panel hiện issue B, không phải item vừa nằm dưới con trỏ

#### Scenario: Chọn chữ trong panel

- **WHEN** người dùng kéo chọn chữ trong panel và thả chuột ở phần list còn lộ
- **THEN** panel vẫn mở và chữ vẫn được chọn

#### Scenario: Cuộn nội dung phía sau

- **WHEN** panel đang mở và người dùng cuộn khi con trỏ nằm trên phần list còn lộ
- **THEN** list cuộn và panel vẫn mở

#### Scenario: Undo trên thông báo

- **WHEN** panel đang mở, có thông báo kèm nút Undo, và người dùng bấm Undo
- **THEN** thao tác được hoàn tác và panel vẫn mở

### Requirement: Bản xem phóng to được ra toàn cửa sổ

Panel SHALL giữ nút phóng to, cho bản xem chiếm toàn bộ workspace. Esc hoặc nút thu nhỏ SHALL đưa bản xem về lại panel. Phóng to và thu nhỏ SHALL giữ tab đang mở, chữ đang viết và con trỏ trong ô comment, và vị trí cuộn của list hoặc board phía sau. Khi con trỏ đang ở trong ô comment, Esc SHALL đóng ô comment trước.

#### Scenario: Phóng to rồi thu lại

- **WHEN** panel đang mở, người dùng phóng to rồi bấm Esc
- **THEN** bản xem chiếm toàn workspace, và sau khi bấm Esc nó về lại panel với độ rộng của panel

#### Scenario: Phóng to khi đang viết comment

- **WHEN** người dùng đang viết dở một comment ở tab Timeline rồi bấm nút phóng to
- **THEN** bản xem phóng to vẫn ở tab Timeline, ô viết vẫn mở, giữ nguyên chữ và gõ tiếp được ngay

#### Scenario: Vị trí cuộn phía sau

- **WHEN** list đang cuộn tới giữa, người dùng mở một item, phóng to rồi thu nhỏ
- **THEN** list phía sau vẫn ở vị trí cuộn cũ

## ADDED Requirements

### Requirement: Chuyển view khi bản xem đang phóng to

Khi bản xem đang phóng to và người dùng chọn một view, một view đã lưu, Board hoặc Timeline, hay đổi bộ lọc, repository hoặc project, GitDeck SHALL đóng bản xem và hiện list hoặc board vừa chọn. Sync, ẩn hiện sidebar và chuyển item bằng phím SHALL NOT đóng bản xem.

#### Scenario: Chọn view ở sidebar

- **WHEN** bản xem đang phóng to và người dùng chọn view Issues ở sidebar
- **THEN** bản xem đóng lại và list hiện view Issues

#### Scenario: Gõ vào ô lọc

- **WHEN** bản xem đang phóng to, người dùng nhấn ⌘F rồi gõ "picker"
- **THEN** bản xem đóng lại và list hiện các item khớp "picker"

#### Scenario: Gõ vào ô lọc của project

- **WHEN** bản xem đang phóng to trên Board, người dùng nhấn ⌘F rồi gõ "picker"
- **THEN** bản xem đóng lại và chữ vào ô lọc của project
- **AND** không item nào bị pin hay archive

#### Scenario: Chọn project ở toolbar

- **WHEN** bản xem đang phóng to trên Board và người dùng chọn một project khác ở toolbar, hoặc chọn lại đúng project đang mở để trả bộ lọc của nó về mặc định
- **THEN** bản xem đóng lại và Board hiện project vừa chọn

#### Scenario: Chọn repository từ Board

- **WHEN** bản xem đang phóng to trên Board, list phía sau đang lọc theo một repository và người dùng bấm đúng repository đó ở sidebar
- **THEN** bản xem đóng lại và list của repository đó hiện ra

#### Scenario: Gỡ một repository

- **WHEN** bản xem đang phóng to và người dùng gỡ một repository không nằm trong bộ lọc của list
- **THEN** bản xem vẫn phóng to

#### Scenario: Sync

- **WHEN** bản xem đang phóng to và người dùng bấm Sync
- **THEN** bản xem vẫn phóng to

### Requirement: Độ rộng cột chữ khi phóng to

Khi bản xem đang phóng to, tiêu đề, mô tả, comment, danh sách check và ô viết comment SHALL nằm trong một cột ở giữa, rộng tối đa 760 point. Nội dung tab Code SHALL dùng hết chiều ngang.

#### Scenario: Mô tả trên cửa sổ rộng

- **WHEN** cửa sổ rộng 1440 point và bản xem đang phóng to ở tab Summary
- **THEN** cột chữ không rộng quá 760 point và nằm giữa bản xem

#### Scenario: Tab Code

- **WHEN** người dùng chuyển sang tab Code khi bản xem đang phóng to
- **THEN** các thay đổi của file dùng hết chiều ngang của bản xem

### Requirement: Comment chưa gửi được giữ lại

GitDeck SHALL giữ chữ đang viết trong ô comment, riêng cho từng item, khi ô viết hoặc panel đóng, khi người dùng chuyển sang item khác và khi gửi thất bại, cho tới khi comment được gửi thành công hoặc app đóng. Khi ô viết đang đóng mà còn chữ, thanh mở ô viết SHALL hiện đoạn đầu của bản nháp.

#### Scenario: Chuyển sang item khác rồi quay lại

- **WHEN** người dùng viết "Looks good, but" trên issue A, mở issue B rồi mở lại issue A
- **THEN** ô viết của issue A còn chữ "Looks good, but", và ô viết của issue B trống

#### Scenario: Đóng ô viết

- **WHEN** người dùng viết "Looks good, but" rồi bấm Cancel hoặc Esc
- **THEN** ô viết đóng và thanh ở đáy panel hiện "Draft: Looks good, but"

#### Scenario: Gửi thành công

- **WHEN** người dùng gửi comment và GitHub nhận
- **THEN** bản nháp bị xoá và thanh ở đáy panel trở lại "Write a comment"

### Requirement: Một comment chỉ được gửi một lần

Trong lúc GitHub chưa trả lời cho một comment vừa gửi, GitDeck SHALL NOT nhận thêm lần gửi nào cho item đó, kể cả khi người dùng đã chuyển sang item khác rồi quay lại.

#### Scenario: Quay lại khi đang gửi

- **WHEN** người dùng gửi "Ship it" trên issue A, mở issue B, rồi mở lại issue A và ô viết trước khi GitHub trả lời
- **THEN** ô viết hiện "Ship it" nhưng không sửa được, và nút gửi bị vô hiệu
- **AND** khi GitHub nhận comment, ô viết trống, viết được trở lại, và tab Timeline có comment đó

### Requirement: Lỗi gửi comment hiện trong ô viết

Khi gửi comment thất bại, GitDeck SHALL hiện lỗi trong ô viết, cạnh nút gửi, và giữ nút gửi bấm lại được. Khi ô viết của item đó không mở trên màn hình, kể cả lúc panel đang trượt ra, GitDeck SHALL hiện lỗi bằng thông báo nổi.

#### Scenario: GitHub từ chối

- **WHEN** người dùng gửi comment và GitHub trả lỗi khi ô viết vẫn đang mở
- **THEN** lỗi hiện cạnh nút gửi, chữ còn nguyên, và không có thông báo nổi nào

#### Scenario: Đã chuyển sang item khác

- **WHEN** người dùng gửi comment rồi mở item khác trước khi GitHub trả lỗi
- **THEN** thông báo nổi hiện lỗi, và bản nháp vẫn còn khi người dùng mở lại item đó

#### Scenario: Đã quay lại ô viết

- **WHEN** người dùng gửi comment trên issue A, mở issue B, rồi mở lại issue A và ô viết trước khi GitHub trả lỗi
- **THEN** lỗi hiện trong ô viết của issue A và không có thông báo nổi nào

### Requirement: Nút của ô viết comment luôn bấm được

Khi ô viết comment đang mở, nút Cancel và nút gửi SHALL hiện đủ trong cửa sổ ở mọi cỡ cửa sổ mà app cho phép, kể cả khi ô viết đang hiện lỗi; khi thiếu chỗ, ô chữ SHALL thấp lại trước. Khi vẫn không đủ chỗ, vì tiêu đề rất dài hoặc zoom lớn, panel SHALL cuộn tới hai nút đó lúc ô viết mở ra và lúc lỗi hiện.

#### Scenario: Cửa sổ nhỏ nhất

- **WHEN** cửa sổ ở cỡ 900×600 point, panel hiện một pull request có conflict và tiêu đề ba dòng, và gửi comment thất bại
- **THEN** lỗi, nút Cancel và nút gửi đều hiện đủ trong cửa sổ

#### Scenario: Lỗi dài

- **WHEN** gửi comment thất bại và lỗi dài nhiều dòng
- **THEN** nút Cancel và nút gửi vẫn hiện đủ, và người dùng cuộn trong khung lỗi thì đọc được hết

#### Scenario: Tiêu đề rất dài

- **WHEN** cửa sổ ở cỡ 900×600 point, tiêu đề dài sáu dòng và người dùng mở ô viết
- **THEN** ô chữ, nút Cancel và nút gửi hiện đủ, còn phần đầu của panel cuộn lên trên
- **AND** người dùng cuộn ngược lại thì thấy phần đầu của panel

### Requirement: Thông báo nổi không che ô viết comment

Khi panel đang mở, thông báo nổi SHALL nằm phía trên thanh viết comment, và khi ô viết đang mở ở độ cao mặc định thì nằm phía trên ô viết. Khi một menu, dialog hoặc bảng lệnh đang mở, thông báo nổi SHALL nằm dưới nó.

#### Scenario: Thanh viết comment

- **WHEN** panel đang mở và một thông báo lỗi đang hiện
- **THEN** thanh viết comment hiện đủ và bấm được

#### Scenario: Đang viết

- **WHEN** ô viết đang mở và một thông báo lỗi đang hiện
- **THEN** thông báo không che chữ đang viết và không che nút nào của ô viết

#### Scenario: Dialog đang mở

- **WHEN** ô viết đang mở, người dùng mở dialog Merge và một lần sync kết thúc
- **THEN** thông báo nằm dưới dialog và không che nút nào của dialog

### Requirement: Thanh viết comment không che nội dung

Nút mở ô viết comment SHALL nằm trong một thanh riêng ở đáy panel và SHALL NOT phủ lên nội dung của bản xem.

#### Scenario: Cuộn tới cuối

- **WHEN** người dùng cuộn bản xem tới cuối
- **THEN** dòng cuối cùng hiện đủ ở phía trên thanh viết comment

#### Scenario: Phần đầu panel chiếm hết chỗ

- **WHEN** cửa sổ nhỏ, zoom lớn hoặc tiêu đề rất dài làm phần đầu panel chiếm hết chiều cao
- **THEN** thanh viết comment vẫn hiện đủ
- **AND** người dùng cuộn panel thì phần đầu gập lại và nội dung đọc được

### Requirement: Thao tác ghi nêu tài khoản

Ô viết comment và dialog Merge SHALL nêu login của tài khoản GitHub CLI sẽ thực hiện thao tác. Khi chưa biết login, hai nơi này SHALL nói "your GitHub CLI account".

#### Scenario: Đã biết login

- **WHEN** tài khoản GitHub CLI đang chọn là `ann` và người dùng mở ô viết comment
- **THEN** ô viết nói comment được đăng trên GitHub dưới tên "@ann"

#### Scenario: Chưa biết login

- **WHEN** GitDeck chưa đọc được login và người dùng mở dialog Merge
- **THEN** dialog nói "your GitHub CLI account"

### Requirement: Dialog Merge nêu check chưa qua

Khi pull request có check lỗi hoặc đang chạy, dialog Merge SHALL nói có bao nhiêu check như vậy. GitDeck SHALL NOT chặn merge vì lý do này.

#### Scenario: Có check lỗi và check đang chạy

- **WHEN** pull request có 2 check lỗi, 1 check đang chạy và người dùng mở dialog Merge
- **THEN** dialog nói 2 check lỗi và 1 check đang chạy, và nút Merge vẫn bấm được

#### Scenario: Mọi check đã qua

- **WHEN** mọi check của pull request đã qua hoặc được bỏ qua
- **THEN** dialog Merge không có dòng nào về check

### Requirement: Menu More actions chia nhóm

Menu More actions SHALL tách các mục thành ba nhóm bằng đường kẻ, theo thứ tự: việc lưu trong GitDeck (Pin, đánh dấu đã đọc, Archive), liên kết (Copy link, Open on GitHub), và việc thay đổi item trên GitHub (Close hoặc Reopen). Nhóm không có mục nào SHALL NOT để lại đường kẻ.

#### Scenario: Issue đang mở

- **WHEN** người dùng mở menu More actions của một issue đang mở đã sync
- **THEN** "Close issue" nằm riêng sau một đường kẻ, dưới "Open on GitHub"

#### Scenario: Pull request đã merge

- **WHEN** người dùng mở menu More actions của một pull request đã merge
- **THEN** menu kết thúc ở "Open on GitHub", không có đường kẻ ở cuối

### Requirement: Nhãn Approved không thay chỗ nút Review

Trên một pull request đã được duyệt, panel SHALL hiện nhãn Approved ở hàng tác giả, cạnh các nhãn trạng thái. Nhãn này SHALL NOT thay chỗ nút Review khi tài khoản GitHub CLI vẫn review được pull request đó.

#### Scenario: Người khác đã duyệt

- **WHEN** panel hiện một pull request đang mở của người khác, đã được một reviewer duyệt
- **THEN** panel có cả nhãn Approved và nút Review, với Approve và Request changes

#### Scenario: Pull request của chính mình

- **WHEN** panel hiện một pull request do tài khoản GitHub CLI tạo và đã được duyệt
- **THEN** panel có nhãn Approved và không có nút Review

### Requirement: Check lỗi đứng đầu

Mọi danh sách check trong panel SHALL xếp theo thứ tự: lỗi, đang chạy, đã qua, bỏ qua. Các check cùng trạng thái SHALL giữ thứ tự GitHub trả về.

#### Scenario: Một check lỗi giữa nhiều check đã qua

- **WHEN** pull request có 20 check và chỉ check thứ 15 bị lỗi
- **THEN** check bị lỗi đứng đầu danh sách ở tab Summary và trong menu check

### Requirement: Đầu panel không xê dịch khi tải xong

Trong lúc chờ chi tiết từ GitHub, đầu panel của một item đã sync SHALL hiện sẵn dòng nhánh, nhãn Approved nếu pull request đã được duyệt, và những nút item đó sẽ có (Merge, Review, số comment) ở trạng thái vô hiệu. Khi chi tiết về, các nút SHALL được bật tại chỗ, và tiêu đề, thanh tab cùng các hàng đang hiện ở tab Summary SHALL NOT bị đẩy xuống, trừ khi có thêm dòng nêu lý do Merge bị chặn.

#### Scenario: Pull request đang mở của người khác

- **WHEN** người dùng mở một pull request đang mở đã sync, của người khác, và chi tiết chưa về
- **THEN** đầu panel đã có nút Merge, nút Review, số comment ở trạng thái vô hiệu, và dòng nhánh
- **AND** khi chi tiết về, tiêu đề, thanh tab, hàng Reviewers và hàng Labels vẫn ở nguyên chỗ

#### Scenario: Pull request của chính mình

- **WHEN** người dùng mở một pull request đang mở của mình và chi tiết chưa về
- **THEN** đầu panel không có nút Review, cả trước và sau khi chi tiết về

### Requirement: Card đang mở không bị panel che

Khi người dùng mở một item trên Board, GitDeck SHALL cuộn Board ngang để card của item đó nằm ngoài phần bị panel che, nhiều nhất mà chiều ngang còn lại cho phép. Khi card đã hiện đủ, và khi panel đóng lại hay bộ lọc đổi, GitDeck SHALL NOT tự cuộn Board hay Timeline tới item đang chọn. Khi người dùng mở Board, từ Inbox hay từ Timeline, card đang chọn SHALL hiện ra.

#### Scenario: Card ở cột cuối

- **WHEN** cửa sổ rộng 1280 point và người dùng click một card ở cột cuối cùng của Board
- **THEN** card đó hiện đủ ở bên trái panel

#### Scenario: Card đã hiện đủ

- **WHEN** panel đang mở, người dùng cuộn Board rồi click một card đang hiện đủ
- **THEN** panel hiện item đó và card nằm nguyên chỗ vừa click

#### Scenario: Đóng panel

- **WHEN** người dùng cuộn Board hoặc Timeline rồi đóng panel
- **THEN** Board không giữ khoảng trống thừa ở cuối, và ngoài phần đó thì ở nguyên chỗ vừa cuộn tới

#### Scenario: Quay lại Board

- **WHEN** card của issue A ở cột cuối đang được chọn, panel đang đóng, và người dùng sang Inbox rồi quay lại Board
- **THEN** card của issue A hiện đủ

#### Scenario: Mở Board lần đầu

- **WHEN** issue A đang được chọn trong Inbox, panel đang đóng, và người dùng mở Board lần đầu từ khi khởi động app
- **THEN** card của issue A hiện đủ khi project tải xong

#### Scenario: Từ Timeline về Board

- **WHEN** card của issue A ở cột cuối đang được chọn, panel đang đóng, và người dùng mở Timeline rồi mở Board
- **THEN** card của issue A hiện đủ

#### Scenario: Project tải xong sau khi panel đã mở

- **WHEN** panel đang hiện issue A mở từ Inbox, người dùng nhấn ⌘2 và project tải xong sau đó
- **THEN** card của issue A hiện đủ ở bên trái panel

#### Scenario: Mở Timeline khi có item đang chọn

- **WHEN** issue A đang được chọn, dù panel đang đóng hay đang mở, và người dùng mở Timeline có issue A
- **THEN** nhóm đầu của Timeline hiện ra, không phải chỗ của issue A
