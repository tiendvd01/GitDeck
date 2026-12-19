# Spec Delta

## Purpose

View đã lưu của Inbox: người dùng lưu bộ lọc đang dùng dưới một cái tên, rồi mở lại nó từ sidebar hoặc bảng lệnh mà không phải đặt lại từng bộ lọc, kể cả sau khi khởi động lại app.

## ADDED Requirements

### Requirement: Lưu bộ lọc đang dùng thành view

Menu của nút lọc SHALL có mục "Save as view…". Mục này SHALL bấm được khi đang có chữ ở ô lọc, một bộ lọc trong menu khác mặc định, hoặc một repository đang chọn ở sidebar; nếu không, mục SHALL bị vô hiệu. Bấm mục này SHALL mở dialog hỏi tên. Khi người dùng xác nhận một tên hợp lệ, app SHALL lưu view Inbox đang mở, chữ ở ô lọc, các bộ lọc trong menu và repository đang chọn dưới tên đó.

#### Scenario: Lưu chữ lọc

- **WHEN** người dùng gõ "picker" vào ô lọc, bấm "Save as view…", nhập tên "Picker work" rồi xác nhận
- **THEN** dialog đóng, sidebar có dòng "Picker work" và dòng đó đang được chọn

#### Scenario: Chưa có gì để lưu

- **WHEN** ô lọc trống, các bộ lọc trong menu ở mặc định và không repository nào đang chọn
- **THEN** mục "Save as view…" bị vô hiệu

### Requirement: Tên của view đã lưu

Tên của view đã lưu SHALL khác rỗng sau khi bỏ khoảng trắng ở hai đầu và SHALL NOT trùng tên một view đã lưu khác, không phân biệt hoa thường. Khi tên không hợp lệ, dialog SHALL ở lại, không lưu gì, và hiện một câu nói người dùng cần làm gì. Khi đổi tên, view SHALL được giữ tên của chính nó, kể cả khi chỉ đổi hoa thường.

#### Scenario: Tên trống

- **WHEN** người dùng xác nhận dialog với tên chỉ có khoảng trắng
- **THEN** dialog hiện "Enter a name for the view." và không view nào được lưu

#### Scenario: Tên trùng

- **WHEN** đã có view "Picker work" và người dùng lưu một view mới tên "picker WORK"
- **THEN** dialog hiện câu báo tên đã có kèm yêu cầu nhập tên khác, và số view đã lưu không đổi

### Requirement: Mục Saved ở sidebar

Sidebar SHALL có mục "Saved" nằm giữa mục Inbox và mục GitHub project khi có ít nhất một view đã lưu, và SHALL NOT hiện mục này khi không có view nào. Mỗi view đã lưu SHALL là một dòng có tên của nó và số item mà view đó liệt kê.

#### Scenario: Chưa có view nào

- **WHEN** người dùng chưa lưu view nào
- **THEN** sidebar không có mục "Saved"

#### Scenario: Số item của view

- **WHEN** view "Picker work" lưu chữ lọc "picker" và có hai item đang mở khớp chữ đó
- **THEN** dòng "Picker work" hiện số 2

### Requirement: Chọn một view đã lưu

Chọn một view đã lưu SHALL chuyển sang danh sách và đặt view Inbox, chữ ở ô lọc, các bộ lọc trong menu và repository theo view đó. Dòng của view SHALL được đánh dấu đang chọn khi và chỉ khi danh sách đang hiện đúng các giá trị đó; khi đó dòng của view Inbox tương ứng SHALL NOT được đánh dấu. Khi người dùng đổi view Inbox, chữ lọc, một bộ lọc hoặc repository, dòng của view đã lưu SHALL thôi được đánh dấu.

#### Scenario: Áp lại bộ lọc

- **WHEN** ô lọc đang trống và người dùng chọn view "Picker work" đã lưu với chữ lọc "picker"
- **THEN** ô lọc có chữ "picker", danh sách chỉ còn các item khớp, và dòng "Picker work" được đánh dấu đang chọn

#### Scenario: Đổi bộ lọc sau khi chọn

- **WHEN** view "Picker work" đang được chọn và người dùng xoá chữ trong ô lọc
- **THEN** dòng "Picker work" không còn được đánh dấu đang chọn

#### Scenario: Chọn từ Board

- **WHEN** app đang hiện Board và người dùng chọn một view đã lưu
- **THEN** app chuyển sang danh sách với bộ lọc của view đó

### Requirement: Đổi tên và xoá view đã lưu

Mỗi dòng view đã lưu SHALL có nút đổi tên và nút xoá, hiện khi rê chuột lên dòng hoặc khi focus bàn phím nằm trong dòng, và tới được bằng phím Tab. Đổi tên SHALL mở dialog có sẵn tên hiện tại. Xoá SHALL bỏ view ngay và hiện thông báo có nút Undo; Undo SHALL đưa view trở lại đúng vị trí cũ. Xoá hay đổi tên SHALL NOT đổi bộ lọc đang áp trên danh sách.

#### Scenario: Xoá rồi hoàn tác

- **WHEN** người dùng xoá view "Picker PRs" rồi bấm Undo trên thông báo
- **THEN** dòng "Picker PRs" trở lại sidebar

#### Scenario: Xoá view cuối cùng

- **WHEN** người dùng xoá view đã lưu duy nhất
- **THEN** mục "Saved" biến mất khỏi sidebar

#### Scenario: Tới nút bằng bàn phím

- **WHEN** focus đang ở một dòng view đã lưu và người dùng nhấn Tab
- **THEN** focus tới nút đổi tên của dòng đó và nút hiện ra

### Requirement: View đã lưu nằm trên máy

View đã lưu SHALL được giữ trên máy này và còn nguyên sau khi khởi động lại app. Repository của view SHALL được nhớ theo slug. Khi dữ liệu đã lưu hỏng hoặc thuộc bản cũ, app SHALL vẫn mở được: mục không có tên dùng được bị bỏ qua, giá trị sai của một mục dùng giá trị mặc định, và bộ lọc chưa có lúc lưu dùng giá trị mặc định. View có repository không còn kết nối SHALL vẫn áp view Inbox, chữ lọc và các bộ lọc còn lại, không lọc theo repository.

#### Scenario: Dữ liệu hỏng

- **WHEN** dữ liệu view đã lưu trên máy không đọc được
- **THEN** app mở bình thường và không có view đã lưu nào

#### Scenario: Repository không còn kết nối

- **WHEN** người dùng chọn một view đã lưu có repository đã bị gỡ khỏi app
- **THEN** view Inbox, chữ lọc và các bộ lọc của view được áp, không repository nào được chọn, và dòng của view được đánh dấu đang chọn
