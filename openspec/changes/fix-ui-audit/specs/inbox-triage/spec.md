# Spec Delta

## Purpose

Cách Inbox xếp nhóm và hiện các item, phím và thao tác hàng loạt tác động lên dòng nào, và danh sách nói gì khi đang lọc, khi trống hoặc khi sync lỗi. Mục đích chung: người dùng luôn biết mình đang thao tác trên item nào và vì sao danh sách trông như vậy.

## ADDED Requirements

### Requirement: Phím và lệnh chỉ tác động lên item đang thấy

Phím và lệnh trên một item (Archive, Snooze, Pin, đánh dấu đã đọc, chọn, mở panel, mở trên GitHub) SHALL chỉ tác động lên item người dùng đang thấy: item trong panel chi tiết đang mở, dòng đang hiện trong danh sách, hoặc item có card trong project đang mở. Khi item đang chọn không còn thấy theo nghĩa đó, GitDeck SHALL coi như không có item nào đang chọn.

#### Scenario: Đổi view rồi nhấn phím

- **WHEN** issue A đang được chọn ở view Issues, panel đang đóng, người dùng chuyển sang view Pull requests rồi nhấn `e`
- **THEN** issue A không bị archive và không có gì thay đổi

#### Scenario: Dòng nằm trong nhóm vừa thu gọn

- **WHEN** issue A đang được chọn, panel đang đóng, người dùng thu gọn nhóm chứa A rồi nhấn `p`
- **THEN** issue A không bị pin

#### Scenario: Sang Board của một project không có item đó

- **WHEN** issue A đang được chọn trong danh sách, panel đang đóng, và người dùng chuyển sang một project không có card của A rồi mở bảng lệnh
- **THEN** bảng lệnh không có các lệnh trên item

#### Scenario: Item mở từ một thông báo của hệ điều hành

- **WHEN** người dùng click thông báo của một item không thuộc view đang mở, panel hiện item đó, và người dùng nhấn `p`
- **THEN** item đó được pin và panel vẫn hiện nó

### Requirement: Thông báo sau Archive và Snooze nêu tên item

Thông báo sau khi Archive hoặc Snooze một item SHALL nêu repository và số của item đó. Khi thao tác trên nhiều item, thông báo SHALL nêu số lượng.

#### Scenario: Archive một item

- **WHEN** người dùng archive issue số 190 của `acme/widgets`
- **THEN** thông báo là "Archived acme/widgets #190. It comes back when it changes." kèm nút Undo

#### Scenario: Archive ba item đã chọn

- **WHEN** người dùng chọn ba item rồi archive
- **THEN** thông báo là "Archived 3 items. They come back when they change." kèm nút Undo

### Requirement: Archive một item ngoài danh sách thì đóng panel

Ở danh sách Inbox, khi người dùng archive hoặc snooze item đang mở trong panel mà item đó không có dòng nào đang hiện trong danh sách, GitDeck SHALL đóng panel và SHALL NOT chuyển sang một item khác. Trên Board và Timeline, panel SHALL vẫn hiện item đó.

#### Scenario: Item mở từ thông báo

- **WHEN** panel hiện một pull request mở từ thông báo, danh sách phía sau đang ở view Issues, và người dùng nhấn `e`
- **THEN** pull request đó được archive và panel đóng lại
- **AND** không issue nào trong danh sách được mở hay bị đánh dấu đã đọc

#### Scenario: Item có trong danh sách

- **WHEN** panel hiện item đứng giữa danh sách và người dùng nhấn `e`
- **THEN** panel chuyển sang item kế tiếp trong danh sách

#### Scenario: Trên Board

- **WHEN** người dùng archive item đang mở trong panel khi ở Board
- **THEN** panel vẫn hiện item đó, với mục "Unarchive" trong menu More actions

### Requirement: Pull request chờ mình review nằm trong Needs you

Ở các view chia nhóm Needs you, New activity, Yours và Everything else, một pull request đang mở mà tài khoản GitHub CLI được mời review SHALL nằm trong Needs you, kể cả khi đã đọc. Khi không có lý do về snooze hay sự kiện mới, dòng của nó SHALL hiện lý do "Review requested".

#### Scenario: Đã đọc nhưng chưa review

- **WHEN** người dùng đã đọc pull request số 7, đang được mời review nó, và mở view All
- **THEN** pull request số 7 nằm trong Needs you với lý do "Review requested"

#### Scenario: Đã review xong

- **WHEN** lần sync sau cho thấy người dùng không còn được mời review pull request số 7, và nó đã đọc
- **THEN** pull request số 7 rời Needs you và nằm ở Yours hoặc Everything else

#### Scenario: View Pull requests

- **WHEN** người dùng mở view Pull requests
- **THEN** pull request số 7 nằm trong nhóm Needs your review như trước

### Requirement: Đọc một item không làm dòng của nó đổi nhóm

Khi một item trong danh sách được chọn hoặc được mở, dòng của nó SHALL ở lại nhóm đang đứng, kể cả khi item chuyển từ chưa đọc sang đã đọc, cho tới khi một item khác được chọn hoặc người dùng chuyển sang view khác, kể cả view đã lưu. Khi item đang chọn trở lại thành chưa đọc, hoặc thuộc về Needs you, dòng của nó SHALL về nhóm theo quy tắc xếp nhóm. Khi item đang mở trong panel đổi sau một lần sync và được đọc lại ngay, dòng của nó SHALL trở về nhóm nó đứng lúc mở.

#### Scenario: Mở một item chưa đọc

- **WHEN** người dùng click một item chưa đọc trong New activity và item được tính là đã đọc
- **THEN** dòng của nó vẫn ở New activity, tại chỗ vừa click

#### Scenario: Mở lại item đang chọn

- **WHEN** issue A đang được chọn, panel đang đóng, một lần sync làm A thành chưa đọc và đưa nó lên New activity, rồi người dùng nhấn ↩ để mở A
- **THEN** A được tính là đã đọc và dòng của nó ở lại New activity

#### Scenario: Đánh dấu đã đọc bằng phím

- **WHEN** một item chưa đọc trong New activity đang được chọn, panel đang đóng và người dùng nhấn `u`
- **THEN** item thành đã đọc và dòng của nó ở lại New activity

#### Scenario: Item đang mở đổi vì chính việc người dùng làm

- **WHEN** một pull request đã đọc trong Everything else đang mở trong panel, người dùng approve nó và lần sync kế tiếp đưa về bản mới
- **THEN** pull request được tính là đã đọc và dòng của nó vẫn ở Everything else

#### Scenario: Undo đưa item về

- **WHEN** người dùng archive một item chưa đọc của New activity rồi Undo trong khi panel đang mở
- **THEN** panel hiện item đó và dòng của nó ở lại New activity

#### Scenario: Chọn lại view đang mở

- **WHEN** item đang được giữ chỗ và người dùng bấm đúng view đang mở ở sidebar
- **THEN** dòng của item ở nguyên chỗ

#### Scenario: Đi tiếp bằng phím

- **WHEN** item đầu tiên của New activity vừa được mở và người dùng nhấn `j`
- **THEN** item đứng ngay dưới nó trong New activity được chọn
- **AND** dòng của item vừa đọc về nhóm theo quy tắc xếp nhóm

#### Scenario: Mở một item vừa được đánh dấu chưa đọc

- **WHEN** người dùng đánh dấu chưa đọc một item không đang chọn, bằng nút trên dòng của nó, rồi mở item đó
- **THEN** item được tính là đã đọc và dòng của nó ở lại nhóm vừa click

#### Scenario: Đổi view

- **WHEN** item đang được giữ chỗ và người dùng chuyển sang view khác rồi quay lại
- **THEN** dòng của item nằm ở nhóm theo quy tắc xếp nhóm

### Requirement: Thao tác lưu xong muộn không đụng tới item mở sau

Khi một thao tác trên item (Pin, đánh dấu đã đọc hay chưa đọc, Archive, Snooze) được lưu xong sau lúc người dùng đã mở item khác, GitDeck SHALL giữ nguyên item đang mở và chỗ đứng của dòng item đó.

#### Scenario: Pin rồi đi tiếp

- **WHEN** issue A đang mở, người dùng nhấn `p` rồi nhấn `j` để mở issue B chưa đọc trong New activity trước khi GitDeck lưu xong
- **THEN** A được pin, và dòng của B ở lại New activity

#### Scenario: Archive rồi mở item khác

- **WHEN** panel hiện issue A, người dùng nhấn `e` rồi mở issue C trước khi GitDeck lưu xong
- **THEN** A được archive và panel vẫn hiện C

### Requirement: Chọn tất cả chỉ gồm dòng đang thấy

Ô chọn tất cả SHALL luôn hiện phía trên danh sách khi danh sách có item, kể cả khi chưa chọn dòng nào. Bấm ô này khi chưa có dòng nào được chọn SHALL chọn mọi dòng đang hiện, không gồm dòng của nhóm đang thu gọn. Bấm khi đã có dòng được chọn, dù chỉ một phần (dấu trừ) hay tất cả, SHALL bỏ chọn hết. Khi mọi nhóm đều thu gọn, ô này SHALL bị vô hiệu. Thu gọn một nhóm SHALL bỏ chọn các dòng của nhóm đó.

#### Scenario: Có nhóm đang thu gọn

- **WHEN** nhóm Everything else đang thu gọn, chưa có dòng nào được chọn và người dùng bấm ô chọn tất cả
- **THEN** chỉ các dòng đang thấy được chọn, và Archive không đụng tới item nào của Everything else

#### Scenario: Đã chọn một phần

- **WHEN** 4 trong 73 dòng đang được chọn, ô chọn tất cả hiện dấu trừ và người dùng bấm ô đó
- **THEN** không còn dòng nào được chọn, và ô chọn tất cả vẫn hiện

#### Scenario: Thu gọn nhóm có dòng đã chọn

- **WHEN** hai dòng của nhóm Yours đang được chọn và người dùng thu gọn nhóm Yours
- **THEN** hai dòng đó không còn được chọn

### Requirement: Sidebar tách tổng số item và số thông báo chưa đọc

Mỗi view của Inbox ở sidebar SHALL hiện tổng số item của view, và khi có thông báo chưa đọc thì hiện thêm số đó trong một nhãn riêng có màu nhấn. Mục Notifications SHALL chỉ hiện số thông báo chưa đọc. Khi sidebar thu gọn, view có thông báo chưa đọc SHALL có một dấu chấm trên biểu tượng và nêu số đó trong tooltip.

#### Scenario: View có cả hai số

- **WHEN** view Issues có 42 item và 3 item trong đó có thông báo chưa đọc
- **THEN** dòng Issues hiện số 42 và một nhãn số 3 mang tên "3 unread notifications"

#### Scenario: Không có thông báo chưa đọc

- **WHEN** view Issues có 42 item và không có thông báo chưa đọc nào
- **THEN** dòng Issues chỉ hiện số 42

#### Scenario: Sidebar thu gọn

- **WHEN** sidebar đang thu gọn và view Issues có 3 thông báo chưa đọc
- **THEN** biểu tượng Issues có dấu chấm và tooltip của nó có "3 unread notifications"

### Requirement: Phân biệt được các repository ở sidebar

Sidebar và tiêu đề ở toolbar SHALL hiện tên ngắn của repository, và hiện đủ `owner/tên` cho các repository trùng tên ngắn. Khi sidebar thu gọn, mỗi repository SHALL hiện hai chữ viết tắt của tên đó thay cho một biểu tượng chung, và tooltip SHALL là tên đầy đủ.

#### Scenario: Trùng tên ngắn

- **WHEN** GitDeck đã kết nối `acme/api`, `globex/api` và `acme/widgets`
- **THEN** sidebar hiện `acme/api`, `globex/api` và `widgets`
- **AND** khi chọn `acme/api` ở sidebar, tiêu đề ở toolbar có `acme/api`

#### Scenario: Sidebar thu gọn

- **WHEN** sidebar đang thu gọn và GitDeck đã kết nối `acme/widgets`, `acme/gitdeck-web`, `acme/api` và `globex/api`
- **THEN** bốn mục hiện "WI", "GW", "AA" và "GA", với tooltip là tên đầy đủ của từng repository

### Requirement: Màn hình trống nói đúng view

Khi một view của Inbox không có item nào và không có gì đang lọc, danh sách SHALL hiện tiêu đề nói rõ view đó đang trống. "Inbox zero" và gợi ý về item đang snooze SHALL chỉ hiện ở view All. Ở view không lọc theo trạng thái (Notifications, Snoozed, Archived), trạng thái đã chọn ở view khác SHALL NOT tính là đang lọc, và SHALL còn nguyên khi quay lại.

#### Scenario: Không có pull request nào

- **WHEN** không có pull request nào đang mở và người dùng mở view Pull requests
- **THEN** tiêu đề là "No open pull requests", không phải "Inbox zero"

#### Scenario: View All trống và có item đang snooze

- **WHEN** view All trống và có hai item đang snooze
- **THEN** tiêu đề là "Inbox zero" kèm nút mở view Snoozed

#### Scenario: Trạng thái chọn ở view khác

- **WHEN** người dùng chọn Closed ở view All rồi mở view Snoozed không có item nào
- **THEN** tiêu đề là "Nothing snoozed" và không có nút Reset
- **AND** khi quay lại view All, Closed vẫn đang được chọn

### Requirement: Xoá chữ lọc và tuỳ chọn lọc

Khi ô lọc có chữ, ô SHALL có nút xoá chữ. Khi có chữ hoặc có tuỳ chọn lọc khác mặc định, thanh lọc SHALL có nút Reset, và nút này SHALL xoá cả hai mà giữ nguyên repository đang chọn ở sidebar.

#### Scenario: Chỉ có chữ lọc

- **WHEN** ô lọc có chữ "picker" và mọi tuỳ chọn lọc ở mặc định
- **THEN** ô lọc có nút xoá chữ và thanh lọc có nút Reset

#### Scenario: Reset giữ repository

- **WHEN** đang chọn repository `acme/widgets`, có chữ "picker" và một label đang lọc, và người dùng bấm Reset
- **THEN** ô lọc trống, label về mặc định, và danh sách vẫn chỉ gồm item của `acme/widgets`

### Requirement: Danh sách trống vì đang lọc

Khi không item nào khớp với những gì đang lọc, danh sách SHALL nói điều đó và có một nút cho từng thứ đang thu hẹp nó: "Reset filters" khi có chữ hoặc tuỳ chọn lọc, "Show all repositories" khi đang chọn repository.

#### Scenario: Trống vì repository

- **WHEN** đang chọn repository `acme/widgets`, không có chữ hay tuỳ chọn lọc nào, và view không có item nào của repository đó
- **THEN** danh sách hiện "No matching items" với nút "Show all repositories" và không có nút "Reset filters"

#### Scenario: Trống vì cả hai

- **WHEN** đang chọn một repository, ô lọc có chữ "picker" và không item nào khớp
- **THEN** danh sách có cả hai nút "Reset filters" và "Show all repositories"

### Requirement: Tiêu đề nêu view đã lưu đang mở

Khi danh sách đang hiện đúng một view đã lưu, tiêu đề ở toolbar SHALL dùng tên của view đó thay cho tên view Inbox. Một view đã lưu không còn gì để lọc, vì chỉ lọc theo repository đã bị gỡ, SHALL NOT tính là đang hiện: danh sách khi đó là view Inbox thường.

#### Scenario: Mở một view đã lưu

- **WHEN** người dùng chọn view đã lưu "Picker work", được lưu từ view Issues
- **THEN** tiêu đề ở toolbar là "Picker work", không phải "Issues"

#### Scenario: Repository của view đã lưu đã bị gỡ

- **WHEN** view đã lưu "Design" chỉ lọc theo `acme/design`, repository đó đã bị gỡ, và người dùng mở view All không lọc gì
- **THEN** tiêu đề là "All" và sidebar tô mục All, không tô "Design"

### Requirement: Rời view đã lưu thì trả lại bộ lọc

Khi bộ lọc của danh sách đang đúng bằng một view đã lưu và người dùng chọn một view của Inbox, từ danh sách, Board hay Timeline, GitDeck SHALL bỏ chữ lọc, tuỳ chọn lọc và repository mà view đã lưu đã đặt. Bộ lọc người dùng tự đặt SHALL được giữ khi đổi view.

#### Scenario: Rời view đã lưu

- **WHEN** view đã lưu "Picker work" với chữ lọc "picker" đang hiện và người dùng chọn view Issues
- **THEN** ô lọc trống và danh sách hiện mọi issue đang mở

#### Scenario: Rời view đã lưu qua Board

- **WHEN** view đã lưu "Picker work" đang hiện, người dùng mở Board rồi chọn view Issues ở sidebar
- **THEN** ô lọc trống và danh sách hiện mọi issue đang mở

#### Scenario: Bộ lọc tự đặt

- **WHEN** người dùng tự gõ "picker" vào ô lọc, không view đã lưu nào khớp, rồi chọn view Issues
- **THEN** chữ "picker" vẫn còn và danh sách chỉ gồm các issue khớp

### Requirement: Thời gian cũ đọc được

Thời gian tương đối SHALL tính bằng ngày khi dưới 60 ngày, bằng tháng khi từ 60 tới dưới 365 ngày, và bằng năm từ 365 ngày trở lên. Ngày hiện trên dòng của danh sách SHALL kèm năm khi khác năm hiện tại.

#### Scenario: Ba tháng trước

- **WHEN** item được cập nhật cách đây 95 ngày và người dùng mở nó trong panel
- **THEN** panel hiện "updated 3mo ago"

#### Scenario: Hơn một năm trước

- **WHEN** item được cập nhật cách đây 412 ngày và người dùng mở nó trong panel
- **THEN** panel hiện "updated 1y ago"

#### Scenario: Ngày của năm trước trên dòng

- **WHEN** hôm nay là 2026-12-22 và item được cập nhật ngày 2025-03-12
- **THEN** dòng của item hiện ngày kèm năm 2025

#### Scenario: Snooze sang năm sau

- **WHEN** hôm nay là 2026-12-22 và item được snooze tới ngày 2027-03-12
- **THEN** chip trên dòng của item ở view Snoozed hiện ngày kèm năm 2027

### Requirement: Số và tiêu đề của item đọc được trên dòng

Số của item trên dòng SHALL luôn hiện đủ; khi thiếu chỗ, tên repository bị cắt trước. Phần vẫn không đủ chỗ SHALL bị cắt ở cuối dòng, không chạy xuống dưới các nút thao tác và không làm danh sách cuộn ngang. Tiêu đề trên dòng và trên card của Board SHALL có tooltip là tiêu đề đầy đủ.

#### Scenario: Dòng hẹp

- **WHEN** dòng của `acme/very-long-repository-name` số 1234 không đủ chỗ cho cả tên và số
- **THEN** tên repository bị cắt và `#1234` vẫn hiện đủ

#### Scenario: Các nút thao tác đang hiện

- **WHEN** cửa sổ rộng 900 point và người dùng rê chuột lên dòng của một pull request có lý do, kết quả CI và kết quả review
- **THEN** mọi chữ và chip của dòng dừng trước các nút thao tác

#### Scenario: Tiêu đề bị cắt

- **WHEN** người dùng rê chuột lên một tiêu đề bị cắt trên dòng hoặc trên card
- **THEN** tooltip hiện tiêu đề đầy đủ

### Requirement: Các mốc Snooze có sẵn khác nhau

Menu Snooze SHALL NOT có hai mốc có sẵn trỏ tới cùng một thời điểm.

#### Scenario: Chủ nhật

- **WHEN** người dùng mở menu Snooze vào Chủ nhật
- **THEN** menu có "Tomorrow" và không có "Next week"

#### Scenario: Thứ Ba

- **WHEN** người dùng mở menu Snooze vào thứ Ba
- **THEN** menu có cả "Tomorrow" và "Next week"

### Requirement: Lỗi sync của một repository không báo hai lần

Khi một lần sync do người dùng bấm kết thúc với lỗi ở một repository, GitDeck SHALL NOT hiện thông báo nổi ở nơi đã nêu lỗi đó: Inbox, Board và Timeline có dải cảnh báo dưới toolbar, còn Settings › Repositories có dấu lỗi trên dòng của repository và nội dung lỗi trên trang của nó. Ở các trang Settings khác, thông báo nổi SHALL nêu repository và lỗi. Khi cả lần sync không chạy được, GitDeck SHALL hiện thông báo lỗi.

#### Scenario: Một repository lỗi

- **WHEN** người dùng đang ở Inbox, bấm Sync và `acme/widgets` trả lỗi
- **THEN** dải cảnh báo nêu `acme/widgets` và lỗi của nó, và không có thông báo nổi nào

#### Scenario: Bấm Sync ở trang của repository

- **WHEN** người dùng mở `acme/widgets` trong Settings › Repositories, bấm Sync và GitHub trả lỗi
- **THEN** lỗi hiện trong phần Connection của trang đó, và không có thông báo nổi nào

#### Scenario: Sync từ một trang Settings khác

- **WHEN** người dùng đang ở Settings › Appearance, nhấn ⌘R và `acme/widgets` trả lỗi
- **THEN** thông báo nổi nêu `acme/widgets` và lỗi của nó

#### Scenario: Lần sync không chạy được

- **WHEN** người dùng bấm Sync và lệnh sync thất bại trước khi có kết quả cho từng repository
- **THEN** GitDeck hiện thông báo lỗi

### Requirement: Thông báo về một lần sync không nằm lại khi đã cũ

Thông báo nổi về một lần sync SHALL biến mất khi lần sync kế tiếp do người dùng bấm kết thúc. Thông báo nổi về lỗi của một repository SHALL biến mất khi người dùng tới nơi đã nêu lỗi đó. Một lần sync kết thúc mà không có thông báo nổi của riêng nó SHALL NOT gỡ thông báo về việc khác.

#### Scenario: Lần sau lỗi ở một repository

- **WHEN** thông báo "Repositories synced." còn hiện, người dùng bấm Sync lần nữa và `acme/widgets` trả lỗi
- **THEN** dải cảnh báo nêu lỗi và thông báo đó biến mất

#### Scenario: Rời Settings sau khi sync lỗi

- **WHEN** thông báo nổi nêu lỗi của `acme/widgets` đang hiện ở Settings › Appearance và người dùng quay về Inbox
- **THEN** dải cảnh báo nêu lỗi và thông báo nổi đó biến mất

#### Scenario: Thông báo của Archive

- **WHEN** thông báo Archive kèm nút Undo còn hiện, người dùng bấm Sync và `acme/widgets` trả lỗi
- **THEN** thông báo Archive vẫn hiện
