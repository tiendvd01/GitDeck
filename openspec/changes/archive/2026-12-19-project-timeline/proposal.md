# Proposal

## Why

Board hiện chỉ xếp item của một GitHub Project thành cột theo Status, nên không thấy được việc nào chạy lúc nào, dự án nào chồng lấn, việc nào sắp tới hạn. GitHub có view Roadmap (dạng gantt) cho việc này, nhưng API không cho đọc cấu hình của view đó (field ngày, mốc, chia nhóm), nên GitDeck không chép lại được và phải tự vẽ từ các field của project. Trên board Sora Team hôm nay, 95 trong 276 item đang mở có đủ hai ngày, 40 item chỉ có Sprint và 87 item chưa có gì, nên timeline phải xử lý được dữ liệu thiếu.

## What Changes

- Board có nút chuyển **Board / Timeline**. Timeline dùng chung project, filter GitHub, panel Assignees và panel chi tiết với Board. Lựa chọn Board hay Timeline được nhớ.
- Timeline vẽ mỗi item thành một dòng trên trục ngày:
  - có cả ngày bắt đầu và ngày kết thúc: một thanh từ ngày bắt đầu tới ngày kết thúc;
  - chỉ có một ngày: một mốc ở ngày đó;
  - không có ngày nhưng có iteration (Sprint): một thanh nhạt phủ khoảng của iteration đó;
  - không có gì: nằm trong nhóm "Not scheduled" ở cuối.
- Field ngày bắt đầu, ngày kết thúc, iteration và field chia nhóm được tự chọn theo kiểu và tên field (ví dụ `Start date`, `Deadline`, `Sprint`, `Project`). Người dùng sửa được bốn field này, và lựa chọn được nhớ theo từng project.
- Dòng được chia nhóm theo một field single-select (mặc định là field tên `Project` nếu có), theo thứ tự option của field đó.
- Nền timeline có dải cho từng iteration của field iteration đã chọn, kèm tên iteration, và một vạch cho ngày hôm nay. Khi mở, timeline cuộn tới hôm nay.
- Click một thanh hoặc một dòng thì mở issue hay pull request đó trong panel chi tiết, giống click card trên Board. Draft issue không mở được.
- Timeline chỉ đọc: không kéo thanh, không ghi gì lên GitHub.
- Backend đọc thêm các field kiểu date, iteration và single-select của project, cùng giá trị của các field đó trên từng item, trong cùng lần tải với Board.
- README mô tả Timeline.

## Capabilities

### New Capabilities

- `project-timeline`: cách GitDeck vẽ một GitHub Project thành timeline: chọn field ngày, iteration và nhóm; quy tắc thanh, mốc, khoảng iteration và nhóm chưa lên lịch; dải iteration và vạch hôm nay; mở item từ timeline.

### Modified Capabilities

Không có. Board chưa có spec; spec `github-sync` không đổi.

## Impact

- `src-tauri/src/projects.rs`: `board()` đọc thêm danh sách field date, iteration (kèm các iteration hiện có và đã xong) và single-select, và giá trị của chúng trên từng item. `ProjectBoard` và `Card` có thêm các trường đó.
- `src/api.ts`: type `ProjectBoard`, `ProjectCard` có thêm field và giá trị field.
- `src/features/work-items/project-board.tsx`: nút chuyển Board / Timeline, lưu layout và field đã chọn.
- File mới `src/features/work-items/project-timeline.tsx` (component và hàm tính dòng, thanh) cùng test.
- `src/test/fixtures.ts`, `README.md`.
- Không đổi database hay lệnh Tauri. localStorage có thêm khoá `gitdeck.timeline-fields`; `gitdeck.project` có thêm trường `layout`.
- Mỗi lần tải board đọc thêm `fieldValues` của từng item, nên payload GraphQL lớn hơn.
