# detail-panel Specification

## Purpose

Panel chi tiết hiện một issue hoặc pull request trong lớp phủ ở bên phải workspace. Nó chỉ mở khi một item được mở, trượt vào và trượt ra, và giữ một độ rộng do người dùng chọn, dùng chung cho List, Board và cửa sổ hẹp.

## Requirements

### Requirement: Mở một item thì mở panel

Workspace SHALL mở panel chi tiết khi người dùng mở một issue hoặc pull request: click item trong list, click một card trên board có trang riêng, bấm ↩ khi đang chọn một item và focus không nằm trên control nào, hoặc bấm s để snooze item đang chọn.

#### Scenario: Click một item trong list

- **WHEN** panel đang đóng và người dùng click một item trong list
- **THEN** item đó được chọn và panel mở ra hiện item đó

#### Scenario: Click một card trên board

- **WHEN** panel đang đóng và người dùng click một card issue hoặc pull request trên board
- **THEN** panel mở ra hiện issue hoặc pull request đó

#### Scenario: Card draft issue

- **WHEN** người dùng click một card draft issue trên board
- **THEN** panel giữ nguyên như trước

#### Scenario: ↩ trên item đang chọn

- **WHEN** đang chọn một item, panel đang đóng và người dùng bấm ↩ khi focus nằm ở thân trang
- **THEN** panel mở ra hiện item đang chọn

#### Scenario: Snooze bằng bàn phím

- **WHEN** đang chọn một item, panel đang đóng và người dùng bấm s
- **THEN** panel mở ra hiện item đó và menu snooze của nó mở ra

### Requirement: Panel đóng khi người dùng yêu cầu

Workspace SHALL đóng panel chi tiết khi người dùng bấm Esc, chọn nút đóng của panel, hoặc bấm ⌥⌘I. Đóng panel SHALL giữ nguyên item đang chọn, và list hoặc board SHALL chiếm hết chiều ngang của workspace.

#### Scenario: Esc đóng panel

- **WHEN** panel đang mở, bản xem không phóng to, không có menu snooze nào mở và người dùng bấm Esc
- **THEN** panel đóng lại và item vẫn được chọn trong list

#### Scenario: Esc khi menu snooze đang mở

- **WHEN** panel đang mở kèm menu snooze đang mở và người dùng bấm Esc
- **THEN** menu snooze đóng lại và panel vẫn mở

#### Scenario: Nút đóng

- **WHEN** người dùng chọn nút đóng ở đầu panel
- **THEN** panel đóng lại

#### Scenario: Panel đóng thì nhường hết chiều ngang

- **WHEN** panel đang đóng
- **THEN** không có màn trống nào thế chỗ panel, và list hoặc board chiếm hết chiều ngang bên cạnh sidebar

### Requirement: ⌥⌘I bật tắt panel theo item đang chọn

⌥⌘I SHALL mở panel cho item đang chọn khi panel đang đóng, và đóng panel khi nó đang mở. Khi không chọn gì, ⌥⌘I SHALL không làm gì. Toolbar SHALL NOT có nút bật tắt panel, vì panel chỉ mở theo item được mở.

#### Scenario: Bật tắt khi có item được chọn

- **WHEN** đang chọn một item, panel đang đóng và người dùng bấm ⌥⌘I
- **THEN** panel mở ra hiện item đang chọn

#### Scenario: Bật tắt khi không chọn gì

- **WHEN** không có item nào được chọn và người dùng bấm ⌥⌘I
- **THEN** panel vẫn đóng

#### Scenario: Toolbar không có nút panel

- **WHEN** người dùng nhìn toolbar của List hoặc Board
- **THEN** không có nút bật tắt panel

### Requirement: Panel đóng khi không còn item nào được chọn

Workspace SHALL đóng panel chi tiết khi không còn item nào được chọn, ví dụ khi bản xem từ board bị xoá hoặc item đang chọn rời khỏi list mà không còn item nào khác để chọn.

#### Scenario: Archive item cuối cùng

- **WHEN** panel đang hiện item duy nhất trong list và người dùng archive item đó
- **THEN** panel đóng lại

### Requirement: Chuyển dòng chọn không đổi trạng thái panel

Chuyển dòng chọn bằng j, k, ↓ hoặc ↑ SHALL đổi item mà panel đang mở hiện ra, và SHALL NOT mở panel đang đóng.

#### Scenario: Chuyển dòng khi panel mở

- **WHEN** panel đang mở và người dùng bấm j
- **THEN** item kế tiếp được chọn và panel hiện item đó

#### Scenario: Chuyển dòng khi panel đóng

- **WHEN** panel đang đóng và người dùng bấm j
- **THEN** item kế tiếp được chọn và panel vẫn đóng

### Requirement: Mở và đóng có animation

Panel SHALL trượt vào từ mép phải của workspace khi mở, và trượt ra về mép phải khi đóng. Hiện một item khác trong panel đang mở SHALL thay nội dung mà không chạy animation đó. Khi hệ thống bật giảm chuyển động, panel SHALL mở và đóng mà không trượt.

#### Scenario: Animation khi mở

- **WHEN** panel mở ra
- **THEN** nó trượt vào từ mép phải

#### Scenario: Animation khi đóng

- **WHEN** panel đóng lại
- **THEN** nó trượt ra về mép phải, vẫn hiện item cũ cho tới khi biến mất

#### Scenario: Đổi item khi panel đang mở

- **WHEN** panel đang mở và một item khác được chọn
- **THEN** panel hiện item mới tại chỗ, không trượt

#### Scenario: Giảm chuyển động

- **WHEN** hệ thống bật giảm chuyển động và panel mở hoặc đóng
- **THEN** panel hiện ra hoặc biến mất mà không trượt

### Requirement: Resize panel từ mép trái

Người dùng SHALL đổi được độ rộng panel bằng cách kéo mép trái của nó. Khi mép đó có focus bàn phím, ← SHALL làm panel rộng thêm 16 point, → SHALL làm panel hẹp đi 16 point, Home SHALL đặt độ rộng nhỏ nhất và End đặt độ rộng lớn nhất. Double-click vào mép SHALL đưa về độ rộng mặc định. Mép SHALL được báo cho công nghệ hỗ trợ là một separator dọc, kèm độ rộng hiện tại, nhỏ nhất và lớn nhất.

#### Scenario: Kéo mép

- **WHEN** người dùng kéo mép trái của panel sang trái
- **THEN** panel rộng ra và che thêm một phần nội dung phía sau, list hoặc board vẫn giữ độ rộng

#### Scenario: Resize bằng bàn phím

- **WHEN** mép của panel có focus và người dùng bấm ←
- **THEN** panel rộng thêm 16 point

#### Scenario: Về mặc định

- **WHEN** người dùng double-click vào mép của panel
- **THEN** panel về độ rộng mặc định 440 point

### Requirement: Giới hạn độ rộng panel

Độ rộng được lưu của panel SHALL nằm trong khoảng 360 đến 1200 point, mặc định 440 point. Ở bố cục rộng, panel SHALL để lộ ít nhất 320 point nội dung. Ở bố cục hẹp, panel SHALL không rộng hơn workspace.

#### Scenario: Kéo quá giới hạn

- **WHEN** người dùng kéo mép quá 1200 point hoặc dưới 360 point
- **THEN** độ rộng lưu dừng ở 1200 point hoặc 360 point

#### Scenario: Cửa sổ nhỏ

- **WHEN** bố cục rộng còn ít chỗ hơn độ rộng panel cộng 320 point
- **THEN** panel hẹp lại để còn thấy ít nhất 320 point nội dung phía sau

### Requirement: Một độ rộng panel được ghi nhớ

Panel SHALL dùng cùng một độ rộng ở List, Board và overlay ở cửa sổ hẹp. Độ rộng đó SHALL được giữ lại sau khi app khởi động lại.

#### Scenario: Độ rộng dùng chung giữa các màn

- **WHEN** người dùng resize panel ở List rồi mở một card trên Board
- **THEN** panel trên Board có cùng độ rộng

#### Scenario: Độ rộng còn sau khi khởi động lại

- **WHEN** người dùng resize panel rồi khởi động lại app
- **THEN** panel mở ra với độ rộng người dùng đã đặt

### Requirement: Vị trí panel theo độ rộng cửa sổ

Panel đang mở SHALL phủ lên list hoặc board và giữ nguyên độ rộng của nội dung phía sau. Panel SHALL là một tấm kính nổi và không làm tối phần list hoặc board còn lộ. Ở List, panel SHALL cách mép của danh sách một khoảng nhỏ. Ở Board và Timeline, panel SHALL bắt đầu bên dưới ô lọc của project, ngang với đầu các cột, và SHALL NOT che ô lọc trừ khi được phóng to. Click vào workspace bên ngoài panel SHALL đóng panel.

#### Scenario: Cửa sổ rộng

- **WHEN** cửa sổ rộng từ 1000 point trở lên và panel mở ra
- **THEN** panel phủ lên list hoặc board, phần nội dung còn lộ giữ nguyên độ sáng

#### Scenario: Cửa sổ hẹp

- **WHEN** cửa sổ hẹp hơn 1000 point và panel mở ra
- **THEN** panel hiện đè lên list hoặc board, không kèm lớp làm tối

#### Scenario: Panel trên Board

- **WHEN** người dùng mở một card trên Board
- **THEN** ô lọc của project vẫn thấy hết và dùng được, và mép trên của panel ngang với đầu các cột

#### Scenario: Click bên cạnh panel

- **WHEN** panel đang mở và người dùng click vào phần list hoặc board còn lộ
- **THEN** panel đóng lại và item hiện tại vẫn được chọn

### Requirement: Item hiện trong panel được tính là đã đọc

Một item đã sync SHALL được đánh dấu đã đọc ngay khi hiện trong panel đang mở hoặc đang phóng to. Trạng thái đã đọc dùng chung giữa các tab và cập nhật cả số thông báo chưa đọc. Chọn một item khi panel đang đóng SHALL NOT đánh dấu nó đã đọc. Item mà người dùng đánh dấu chưa đọc trong lúc nó đang hiện SHALL vẫn là chưa đọc cho tới khi một item khác được hiện.

#### Scenario: Hiện trong panel

- **WHEN** một item chưa đọc xuất hiện trong panel
- **THEN** nó được đánh dấu đã đọc

#### Scenario: Chọn khi panel đóng

- **WHEN** panel đang đóng và người dùng chuyển dòng chọn tới một item chưa đọc
- **THEN** item đó vẫn là chưa đọc

### Requirement: Thứ tự phần đầu của panel

Phần đầu của panel SHALL hiện, từ trên xuống: một dòng có liên kết `owner/repo #số` mở item trên GitHub, menu **Action with AI**, nút phóng to và nút đóng; tiêu đề; tác giả, lần cập nhật và trạng thái; và với pull request, dòng nhánh cùng số file thay đổi rồi tới hàng nút. Số của item SHALL chỉ hiện một lần. Hàng nút của pull request SHALL có các thao tác trên GitHub ở bên trái (**Ready for review**, **Merge**, **Review**, tuỳ trạng thái), và số comment, Snooze, **More actions** ở bên phải. Issue SHALL NOT có hàng nút: số comment, Snooze và **More actions** của nó nằm ở cuối dòng tác giả.

#### Scenario: Pull request đang mở

- **WHEN** panel hiện pull request `acme/widgets#42` đang mở
- **THEN** phần đầu có đúng một chỗ ghi `#42`, là liên kết ở dòng đầu, và Merge cùng Review nằm ngay dưới dòng nhánh

#### Scenario: Issue

- **WHEN** panel hiện một issue
- **THEN** số comment, Snooze và More actions nằm cùng dòng với tác giả, và thanh tab nằm ngay dưới dòng đó

### Requirement: Header thu gọn khi cuộn nội dung

Khi người dùng cuộn nội dung của panel xuống, header SHALL thu lại thành một dòng gồm liên kết có biểu tượng loại và số của item, tiêu đề, menu **Action with AI** và các nút phóng to, đóng. Header gọn và thanh tab SHALL nằm cố định ở đầu panel. Cuộn về gần đầu SHALL đưa header về đầy đủ. Header SHALL NOT thu lại khi nội dung sẽ hết chỗ cuộn sau khi header thu, và SHALL hiện đầy đủ trong lúc menu snooze mở.

#### Scenario: Cuộn xuống

- **WHEN** nội dung panel dài và người dùng cuộn xuống quá 24 point
- **THEN** header thu lại thành một dòng có số và tiêu đề của item, còn thanh tab vẫn ở ngay dưới

#### Scenario: Cuộn về đầu

- **WHEN** header đang thu gọn và người dùng cuộn về cách đầu dưới 8 point
- **THEN** header hiện lại đầy đủ

#### Scenario: Nội dung chỉ dài hơn khung một chút

- **WHEN** nội dung chỉ dài hơn khung đến mức hết chỗ cuộn nếu header thu lại
- **THEN** header vẫn đầy đủ khi cuộn, không nhấp nháy

#### Scenario: Snooze bằng bàn phím khi header đang thu gọn

- **WHEN** header đang thu gọn và người dùng bấm s
- **THEN** header hiện đầy đủ và menu snooze mở ở nút của nó

#### Scenario: Phần bị ẩn không nhận focus

- **WHEN** header đang thu gọn
- **THEN** các nút ở phần bị ẩn không nhận được focus bằng Tab

### Requirement: Timeline mở ở hoạt động mới nhất

Khi người dùng mở tab Timeline của panel, hoặc gửi một comment, panel SHALL cuộn ngay tới hoạt động cuối cùng của Timeline và giữ hoạt động đó trong khung khi ảnh tải xong làm nội dung dài thêm. Panel SHALL thôi giữ khi người dùng cuộn, click hoặc đưa focus vào nội dung. Lần cuộn tự động này SHALL NOT làm header thu lại và SHALL NOT đổi vị trí cuộn của các tab khác.

#### Scenario: Mở Timeline

- **WHEN** Timeline dài hơn khung và người dùng mở tab Timeline
- **THEN** hoạt động mới nhất nằm trong khung mà không cần cuộn, và header giữ nguyên

#### Scenario: Hoạt động mới nhất dài hơn khung

- **WHEN** hoạt động mới nhất là một comment dài hơn khung và người dùng mở tab Timeline
- **THEN** panel hiện từ đầu comment đó

#### Scenario: Ảnh tải xong sau khi mở

- **WHEN** người dùng chưa cuộn và ảnh trong các comment tải xong
- **THEN** hoạt động mới nhất vẫn nằm trong khung

#### Scenario: Người dùng đã cuộn lên

- **WHEN** người dùng cuộn lên đọc hoạt động cũ rồi ảnh tải xong
- **THEN** panel không tự cuộn về hoạt động mới nhất

#### Scenario: Quay lại Summary

- **WHEN** người dùng mở Timeline rồi quay lại tab Summary
- **THEN** Summary ở đúng vị trí cuộn trước đó

### Requirement: Timeline báo khi còn hoạt động cũ hơn

Timeline SHALL hiện 100 hoạt động mới nhất của item. Khi item còn hoạt động cũ hơn, phía trên hoạt động đầu tiên SHALL có liên kết "View older activity on GitHub" mở item trên GitHub.

#### Scenario: Issue có hơn 100 hoạt động

- **WHEN** người dùng mở tab Timeline của một issue có 130 hoạt động
- **THEN** Timeline hiện 100 hoạt động mới nhất, và liên kết "View older activity on GitHub" nằm phía trên chúng

### Requirement: Mở một hoạt động thì tới đúng comment

Khi người dùng click một dòng trong view Notifications, bấm thông báo của hệ điều hành hoặc chọn một mục trong menu khay, và hoạt động đó là một comment hoặc một review, panel SHALL mở tab Timeline và cuộn tới đúng comment hoặc review đó. Review không có nội dung riêng SHALL cuộn tới comment trên code đầu tiên gửi cùng review. Khi GitHub không còn trả về comment đó, Timeline SHALL mở ở hoạt động mới nhất. Hoạt động loại khác SHALL mở panel như bình thường.

#### Scenario: Click một comment mới trong Notifications

- **WHEN** hoạt động mới nhất của một item là một comment và người dùng click dòng của item đó trong view Notifications
- **THEN** panel mở tab Timeline với comment đó nằm trong khung

#### Scenario: Click lại khi panel đang mở

- **WHEN** panel đang hiện tab Summary của item và người dùng click lại dòng đó trong view Notifications
- **THEN** panel chuyển sang Timeline và cuộn tới comment đó

#### Scenario: Review chỉ có comment trên code

- **WHEN** người dùng bấm thông báo "Review comment" của một review không có nội dung riêng
- **THEN** Timeline cuộn tới comment trên code của review đó

#### Scenario: Hoạt động không phải comment

- **WHEN** người dùng click một dòng "Assigned" trong view Notifications
- **THEN** panel mở ở tab Summary

### Requirement: Copy link của từng comment

Mỗi comment, review và comment trên code trong panel, của issue lẫn pull request, SHALL có một nút copy link GitHub của chính nó.

#### Scenario: Copy link một comment

- **WHEN** người dùng bấm nút copy link cạnh một comment
- **THEN** clipboard chứa link GitHub của comment đó và GitDeck báo "Link copied."

### Requirement: Bản xem phóng to được ra toàn cửa sổ

Panel SHALL giữ nút phóng to, cho bản xem chiếm toàn bộ workspace. Esc hoặc nút thu nhỏ SHALL đưa bản xem về lại panel.

#### Scenario: Phóng to rồi thu lại

- **WHEN** panel đang mở, người dùng phóng to rồi bấm Esc
- **THEN** bản xem chiếm toàn workspace, và sau khi bấm Esc nó về lại panel với độ rộng của panel
