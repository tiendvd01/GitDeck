# project-timeline Specification

## Purpose

Timeline vẽ các item của GitHub Project đang mở trên Board lên một trục ngày, để thấy việc nào chạy lúc nào, việc nào chồng lấn và việc nào chưa lên lịch. Timeline chỉ đọc và dùng chung project, filter và panel chi tiết với Board.

## Requirements

### Requirement: Chuyển giữa Board và Timeline

Sidebar SHALL có hai mục Board và Timeline để chuyển giữa hai cách xem của project đang chọn; filter bar của Board không có nút chuyển riêng. Hai cách xem SHALL dùng chung project, filter GitHub và lựa chọn trong panel Assignees. Cách xem đang chọn SHALL được nhớ sau khi khởi động lại app.

#### Scenario: Chuyển sang Timeline

- **WHEN** Board đang hiện một project với filter `-status:Done` và người dùng chọn Timeline
- **THEN** Timeline hiện các item mà filter `-status:Done` giữ lại, và filter bar vẫn là `-status:Done`

#### Scenario: Nhớ cách xem

- **WHEN** người dùng chọn Timeline rồi khởi động lại app
- **THEN** Board mở ra ở Timeline

#### Scenario: Panel Assignees

- **WHEN** người dùng chọn một người trong panel Assignees rồi chuyển sang Timeline
- **THEN** Timeline chỉ hiện item của người đó

### Requirement: Tự chọn field cho Timeline

Timeline SHALL tự chọn bốn field từ project. Ngày bắt đầu là field kiểu date đầu tiên có tên chứa "start" hoặc "begin". Ngày kết thúc là field kiểu date đầu tiên khác field bắt đầu, có tên chứa "deadline", "target", "due", "end" hoặc "finish". Iteration là field kiểu iteration đầu tiên. Field chia nhóm là field single-select tên "Project". So tên không phân biệt hoa thường. Không có field phù hợp thì để trống.

#### Scenario: Project có Start date, Deadline, Sprint và Project

- **WHEN** project có field date `Start date` và `Deadline`, field iteration `Sprint` và field single-select `Project`
- **THEN** Timeline dùng `Start date` làm ngày bắt đầu, `Deadline` làm ngày kết thúc, `Sprint` làm iteration và chia nhóm theo `Project`

#### Scenario: Không có field nào khớp tên

- **WHEN** project chỉ có một field date tên `Reviewed on` và không có field iteration nào
- **THEN** ngày bắt đầu, ngày kết thúc và iteration đều trống, và người dùng vẫn chọn được `Reviewed on` bằng tay

### Requirement: Người dùng đổi field của Timeline theo từng project

Người dùng SHALL đổi được ngày bắt đầu, ngày kết thúc, iteration và field chia nhóm. Mỗi field chọn được giá trị trống, field ngày chỉ nhận field kiểu date, iteration chỉ nhận field kiểu iteration, và nhóm chỉ nhận field single-select. Lựa chọn SHALL được nhớ riêng cho từng project. Field đã nhớ mà project không còn nữa SHALL được chọn lại tự động.

#### Scenario: Đổi field nhóm

- **WHEN** người dùng đổi field chia nhóm từ `Project` sang `Priority`
- **THEN** các dòng được chia nhóm theo option của `Priority`

#### Scenario: Nhớ theo project

- **WHEN** người dùng đổi field chia nhóm của project A, rồi chọn project B, rồi chọn lại project A
- **THEN** project B dùng field tự chọn của nó, và project A dùng field người dùng đã đổi

#### Scenario: Field đã nhớ bị xoá khỏi project

- **WHEN** field ngày kết thúc đã nhớ là `Target` và project không còn field `Target`
- **THEN** ngày kết thúc được chọn lại theo quy tắc tự chọn

### Requirement: Cách vẽ một item

Mỗi item SHALL được vẽ thành một dòng. Có cả ngày bắt đầu và ngày kết thúc thì vẽ một thanh từ ngày sớm hơn tới ngày muộn hơn, tính cả hai ngày. Chỉ có một trong hai ngày thì vẽ một mốc ở ngày đó. Không có ngày nào nhưng có iteration thì vẽ một thanh nhạt hơn phủ khoảng của iteration. Không có ngày và không có iteration thì item thuộc nhóm "Not scheduled".

#### Scenario: Có cả hai ngày

- **WHEN** item có ngày bắt đầu 2026-12-01 và ngày kết thúc 2026-12-05
- **THEN** item hiện một thanh từ 2026-12-01 tới hết 2026-12-05

#### Scenario: Ngày kết thúc trước ngày bắt đầu

- **WHEN** item có ngày bắt đầu 2026-12-10 và ngày kết thúc 2026-12-08
- **THEN** item hiện một thanh từ 2026-12-08 tới hết 2026-12-10

#### Scenario: Chỉ có ngày kết thúc

- **WHEN** item chỉ có ngày kết thúc 2026-12-12
- **THEN** item hiện một mốc ở 2026-12-12

#### Scenario: Chỉ có iteration

- **WHEN** item không có ngày nào và thuộc iteration bắt đầu 2026-12-14, dài 12 ngày
- **THEN** item hiện một thanh nhạt từ 2026-12-14 tới hết 2026-12-25

#### Scenario: Không có gì

- **WHEN** item không có ngày nào và không thuộc iteration nào
- **THEN** item nằm trong nhóm "Not scheduled" và không có thanh hay mốc

### Requirement: Chia nhóm các dòng

Khi có field chia nhóm, các item đã lên lịch SHALL được chia nhóm theo option của field đó, theo thứ tự option trong project, và item không có giá trị nằm trong nhóm "No <tên field>" sau cùng. Không có field chia nhóm thì các item đã lên lịch thành một nhóm. Nhóm rỗng SHALL bị ẩn. Trong mỗi nhóm, dòng SHALL xếp theo ngày đầu của thanh hoặc mốc, rồi theo số item. Nhóm "Not scheduled" SHALL nằm cuối cùng.

#### Scenario: Thứ tự nhóm

- **WHEN** field `Project` có option theo thứ tự `Yahagi 168`, `Lunchbox`, `Civilink`, và chỉ có item thuộc `Lunchbox`, `Yahagi 168` và item không có `Project`
- **THEN** các nhóm hiện theo thứ tự `Yahagi 168`, `Lunchbox`, `No Project`, rồi "Not scheduled" nếu có item chưa lên lịch, và không có nhóm `Civilink`

#### Scenario: Số item của nhóm

- **WHEN** nhóm `Lunchbox` có 3 item
- **THEN** tiêu đề nhóm hiện `Lunchbox` kèm số 3

### Requirement: Trục ngày, dải iteration và hôm nay

Trục ngày SHALL phủ mọi thanh, mọi mốc và ngày hôm nay. Khi có field iteration, nền timeline SHALL có một dải cho mỗi iteration của field đó, cả iteration đã xong, nằm trong trục ngày, kèm tên iteration. Trục ngày SHALL hiện tên tháng, và tên của tháng đang xem SHALL vẫn thấy khi cuộn ngang trong tháng đó. Timeline SHALL có một vạch ở ngày hôm nay, với nhãn "Today" kèm số ngày trên trục, và cuộn ngang tới hôm nay khi mở một project.

#### Scenario: Dải iteration

- **WHEN** field iteration có `Sprint 7` bắt đầu 2026-12-01 dài 12 ngày, nằm trong trục ngày
- **THEN** nền timeline có một dải từ 2026-12-01 tới hết 2026-12-12 mang tên `Sprint 7`

#### Scenario: Mở Timeline

- **WHEN** người dùng mở Timeline của một project
- **THEN** vạch hôm nay hiện trong vùng đang nhìn thấy

#### Scenario: Nhãn hôm nay

- **WHEN** hôm nay là 2026-12-30
- **THEN** trục ngày có nhãn "Today 30" ở đầu vạch hôm nay

#### Scenario: Tên tháng khi cuộn ngang

- **WHEN** ngày đầu tháng 12 đã cuộn ra ngoài và các ngày cuối tháng 12 còn hiện
- **THEN** tên tháng 12 vẫn hiện ở đầu phần trục đang thấy

### Requirement: Mở item từ Timeline

Click thanh, mốc hoặc tiêu đề dòng của một issue hay pull request SHALL mở item đó trong panel chi tiết, như click card trên Board. Draft issue SHALL không mở được. Item panel chi tiết đang hiện SHALL được đánh dấu trên Timeline, và Timeline SHALL cuộn cho tới khi phần đầu của thanh hoặc mốc của nó, nơi có số của item, hiện ra giữa cột tên item và panel.

#### Scenario: Click thanh của một issue

- **WHEN** người dùng click thanh của issue `acme/widgets#7`
- **THEN** panel chi tiết hiện `acme/widgets#7`

#### Scenario: Draft issue

- **WHEN** item là draft issue
- **THEN** thanh và tiêu đề dòng của nó bị vô hiệu và không mở panel

#### Scenario: Đánh dấu item đang xem

- **WHEN** panel chi tiết đang hiện `acme/widgets#7`
- **THEN** dòng của `acme/widgets#7` trên Timeline được đánh dấu là item hiện tại

#### Scenario: Thanh của item đang bị che

- **WHEN** người dùng click tiêu đề dòng của `acme/widgets#7` và panel mở ra sẽ che thanh của nó
- **THEN** Timeline cuộn ngang để phần đầu của thanh nằm ngay cạnh cột tên item, không bị cột đó hay panel che

### Requirement: Project không có field ngày hay iteration

Khi project không có field kiểu date và không có field kiểu iteration nào, Timeline SHALL báo rằng project cần một field date hoặc iteration để lên lịch, thay vì hiện một trục ngày trống.

#### Scenario: Project chỉ có Status

- **WHEN** người dùng chọn Timeline cho một project chỉ có field Status và các field mặc định
- **THEN** Timeline hiện thông báo cần một field date hoặc iteration

### Requirement: Timeline chỉ đọc

Timeline SHALL không ghi gì lên GitHub. Không thao tác nào trên Timeline được đổi ngày, iteration hay field nào của item; các field đó đổi được trong panel chi tiết.

#### Scenario: Xem và click trên Timeline

- **WHEN** người dùng chuyển sang Timeline, đổi field, đổi nhóm và click vào các thanh
- **THEN** GitDeck chỉ gửi truy vấn đọc tới GitHub và không gửi mutation nào

### Requirement: Đổi độ rộng cột tên item và panel Assignees

Người dùng SHALL đổi được độ rộng cột tên item của Timeline (160 tới 560 px, mặc định 260 px) và panel Assignees (160 tới 360 px, mặc định 220 px) bằng cách kéo mép phải của chúng. Mép kéo SHALL dùng được bằng bàn phím: mũi tên trái và phải đổi 16 px mỗi lần, Home và End tới mức nhỏ nhất và lớn nhất. Double-click mép SHALL trả về độ rộng mặc định. Hai độ rộng SHALL được nhớ sau khi khởi động lại app.

#### Scenario: Kéo rộng cột tên item

- **WHEN** người dùng kéo mép phải của cột tên item sang phải 100 px từ độ rộng mặc định
- **THEN** cột rộng 360 px, các thanh và dải iteration dịch sang phải theo, và tiêu đề dòng hiện dài hơn

#### Scenario: Giới hạn độ rộng

- **WHEN** người dùng kéo mép của cột tên item sang trái quá mức 160 px
- **THEN** cột dừng ở 160 px

#### Scenario: Đổi cỡ bằng bàn phím

- **WHEN** mép của cột tên item đang nhận focus ở độ rộng mặc định và người dùng nhấn mũi tên phải
- **THEN** cột rộng 276 px

#### Scenario: Nhớ độ rộng

- **WHEN** người dùng đổi cột tên item thành 400 px rồi khởi động lại app và mở Timeline
- **THEN** cột tên item rộng 400 px

#### Scenario: Panel Assignees trên Board và Timeline

- **WHEN** người dùng kéo rộng panel Assignees trên Timeline rồi chuyển sang Board
- **THEN** panel Assignees trên Board có cùng độ rộng đó

#### Scenario: Board không có mép của cột tên item

- **WHEN** project đang hiện ở dạng Board
- **THEN** chỉ có mép kéo của panel Assignees, không có mép kéo của cột tên item
