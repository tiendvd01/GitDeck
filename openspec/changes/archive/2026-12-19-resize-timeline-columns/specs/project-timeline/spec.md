# Spec Delta

## ADDED Requirements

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
