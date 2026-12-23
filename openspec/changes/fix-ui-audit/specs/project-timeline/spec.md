# Spec Delta

## MODIFIED Requirements

### Requirement: Trục ngày, dải iteration và hôm nay

Trục ngày SHALL phủ mọi thanh, mọi mốc và ngày hôm nay. Khi có field iteration, nền timeline SHALL có một dải cho mỗi iteration của field đó, cả iteration đã xong, nằm trong trục ngày, kèm tên iteration. Timeline SHALL có một vạch ở ngày hôm nay. Khi mở một project, Timeline SHALL cuộn ngang để vạch đó nằm khoảng giữa phần trục đang thấy, không bị cột tên item che, và SHALL NOT tự cuộn dọc.

#### Scenario: Dải iteration

- **WHEN** field iteration có `Sprint 7` bắt đầu 2026-12-01 dài 12 ngày, nằm trong trục ngày
- **THEN** nền timeline có một dải từ 2026-12-01 tới hết 2026-12-12 mang tên `Sprint 7`

#### Scenario: Mở Timeline

- **WHEN** người dùng mở Timeline của một project
- **THEN** vạch hôm nay hiện trong vùng đang nhìn thấy

#### Scenario: Cửa sổ nhỏ nhất

- **WHEN** cửa sổ ở cỡ nhỏ nhất, 900×600 point, panel Assignees đang hiện, và người dùng mở Timeline của một project có nhiều item
- **THEN** vạch hôm nay nằm bên phải cột tên item và nhìn thấy được
- **AND** nhóm đầu tiên hiện ngay dưới trục ngày, không bị cuộn mất

## ADDED Requirements

### Requirement: Ẩn hiện panel Assignees

Filter bar của Board và Timeline SHALL có nút ẩn hiện panel Assignees, và lựa chọn này SHALL được nhớ sau khi khởi động lại app. Ẩn panel SHALL giữ nguyên người đang được chọn; khi đó nút SHALL nêu người đó, để người dùng biết vì sao Board hoặc Timeline chỉ có một phần item.

#### Scenario: Ẩn panel

- **WHEN** người dùng bấm nút ẩn panel Assignees trên Board
- **THEN** panel biến mất và các cột của Board dùng thêm phần chiều ngang đó

#### Scenario: Ẩn khi đang chọn một người

- **WHEN** người dùng chọn `ann` trong panel Assignees rồi ẩn panel
- **THEN** Board vẫn chỉ hiện item của `ann` và nút hiện tên `ann`

#### Scenario: Nhớ lựa chọn

- **WHEN** người dùng ẩn panel Assignees rồi khởi động lại app và mở Timeline
- **THEN** panel Assignees vẫn ẩn

### Requirement: Board và Timeline dùng được khi chưa có repository

Board và Timeline SHALL dùng được khi GitDeck chưa kết nối repository nào. Màn hình chào mừng SHALL chỉ hiện ở danh sách Inbox, và khi nó hiện thì thanh lọc của Inbox SHALL NOT hiện.

#### Scenario: Mở Board khi chưa có repository

- **WHEN** GitDeck chưa kết nối repository nào, đã nhớ một project, và người dùng chọn Board
- **THEN** Board hiện các card của project đó, và click một card mở nó trong panel chi tiết

#### Scenario: Inbox khi chưa có repository

- **WHEN** GitDeck chưa kết nối repository nào và người dùng ở danh sách Inbox
- **THEN** màn hình chào mừng hiện và không có thanh lọc
