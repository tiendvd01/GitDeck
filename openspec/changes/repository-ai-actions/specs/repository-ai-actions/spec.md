# Spec Delta

## Purpose

Cho phép người dùng mở bản nháp chat T3 Code từ PR và issue với prompt có sẵn hoặc prompt được lưu cho repository.

## ADDED Requirements

### Requirement: Menu Action with AI trên panel chi tiết

Trên app desktop, header chi tiết của PR và issue SHALL hiện menu **Action with AI** ở vị trí của nút **Open in T3**. Menu SHALL hiện mẫu phù hợp với loại item và các action cùng loại được lưu cho repository của item.

#### Scenario: Mở menu trên PR

- **WHEN** người dùng mở menu trên một PR
- **THEN** menu hiện **Summarize pull request**, **Review changes** và action dành cho PR của repository đó

#### Scenario: Mở menu trên issue

- **WHEN** người dùng mở menu trên một issue
- **THEN** menu hiện **Summarize issue**, **Plan a fix** và action dành cho issue của repository đó

#### Scenario: Item đến từ board

- **WHEN** người dùng mở menu cho một PR hoặc issue từ board
- **THEN** menu chọn mẫu theo loại item và dùng cấu hình của repository chứa item nếu repository đã được kết nối

#### Scenario: Không đọc được action đã lưu

- **WHEN** GitDeck không tải được action của repository
- **THEN** menu vẫn hiện mẫu và cho biết có thể mở lại menu để thử lại

### Requirement: Điền prompt vào bản nháp T3 Code

Khi người dùng chọn action, GitDeck SHALL mở bản nháp chat mới trong T3 Code cho repository của item và điền prompt của action, một dòng trống và URL của item. Bản nháp SHALL chờ người dùng gửi. Mục **Open in T3** và phím tắt hiện có SHALL điền riêng URL của item.

#### Scenario: Dùng prompt đã chỉnh sửa

- **WHEN** người dùng chọn một action đã lưu có prompt nhiều dòng
- **THEN** bản nháp chứa prompt đã lưu với các dòng được giữ nguyên, theo sau là dòng trống và URL của PR hoặc issue hiện tại

#### Scenario: Mở chat chỉ với URL

- **WHEN** người dùng chọn **Open in T3** hoặc bấm `⌘T` (`Ctrl+T` ngoài macOS) khi có item được chọn
- **THEN** T3 Code mở bản nháp chỉ chứa URL của item

### Requirement: Quản lý action theo repository

Settings › Repositories SHALL cho người dùng thêm, sửa và xoá action riêng cho từng repository. Action SHALL có tên, loại item là PR hoặc issue, và prompt. Tên và prompt SHALL có nội dung sau khi bỏ khoảng trắng ở đầu và cuối.

#### Scenario: Tạo action từ mẫu

- **WHEN** người dùng chọn một mẫu trong màn hình tạo action
- **THEN** form được điền tên, loại item và prompt để chỉnh sửa trước khi lưu

#### Scenario: Lưu một action

- **WHEN** người dùng lưu một action hợp lệ và mở lại menu của item cùng loại trong repository đó
- **THEN** menu hiện tên đã lưu và dùng prompt vừa lưu, kể cả sau khi khởi động lại GitDeck

#### Scenario: Đổi loại item của action

- **WHEN** người dùng đổi một action từ issue sang PR và lưu
- **THEN** action xuất hiện trong menu PR và được bỏ khỏi menu issue của repository đó

#### Scenario: Xoá action

- **WHEN** người dùng xoá một action đã lưu
- **THEN** menu của repository đó bỏ action này và vẫn hiện các action khác

#### Scenario: Lưu form rỗng hoặc gặp lỗi

- **WHEN** form thiếu tên hoặc prompt, hoặc GitDeck không lưu được
- **THEN** form giữ nội dung đang nhập và hiện cách sửa hoặc thử lại
