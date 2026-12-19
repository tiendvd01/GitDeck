# Design

## Context

`projects::board()` (`src-tauri/src/projects.rs`) tải project bằng hai truy vấn GraphQL qua token của GitHub CLI. `META` chỉ đọc field `Status`. `ITEMS` đọc từng trang 100 item, tối đa 20 trang, và với mỗi item chỉ lấy một giá trị (`fieldValueByName` của Status) cùng nội dung issue, PR hoặc draft. Frontend có `useProjectBoard` (`src/features/work-items/project-board.tsx`) giữ `ProjectSelection` (`owner`, `number`, `title`, `filter`) trong localStorage `gitdeck.project` và tải lại khi project hoặc filter đổi. `ProjectBoardView` vẽ filter bar, panel Assignees (`AssigneeSlice`) và các cột. Click card gọi `onPreview(card)` để mở panel chi tiết.

API của GitHub không cho đọc cấu hình của view Roadmap: `ProjectV2View.configuration` chỉ có `visibleFields`. Vì vậy GitDeck tự chọn field (xem spec, requirement "Tự chọn field cho Timeline").

## Goals / Non-Goals

**Goals:**

- Board và Timeline dùng chung một lần tải. Chuyển giữa hai cách xem hay đổi field không gọi lại GitHub.
- Tách phần tính dòng, thanh và nhóm thành hàm thuần để test không cần render.

**Non-Goals:**

- Kéo thanh để đổi ngày, hay bất kỳ thao tác ghi nào.
- Đọc hay chọn view của GitHub (tên view, filter của view).
- Nhiều mức zoom, mũi tên phụ thuộc, lồng Epic → Story → Task theo parent issue.
- Ảo hoá dòng (virtualization).

## Decisions

### Mở rộng `board()` thay vì thêm lệnh Tauri mới

`META` đọc thêm `fields(first: 50)`, gồm field kiểu date (`ProjectV2Field` có `dataType: DATE`), field iteration (kèm `configuration { iterations completedIterations { id title startDate duration } }`) và field single-select (kèm `options`). GitHub cho tối đa 50 field mỗi project, nên một trang là đủ. `ITEMS` đọc thêm `fieldValues(first: 50)` của từng item, chỉ với fragment cho `ProjectV2ItemFieldDateValue`, `ProjectV2ItemFieldIterationValue` và `ProjectV2ItemFieldSingleSelectValue`. Mỗi fragment lấy `field { ... on ProjectV2FieldCommon { name } }`. Các kiểu giá trị khác chỉ trả về `__typename` và bị bỏ qua (biến thể `#[serde(other)]`).

`ProjectBoard` có thêm `fields: { dates: string[], iterations: { name, iterations: Iteration[] }[], selects: { name, options: Column[] }[] }`. Mỗi `Card` có thêm `dates` (tên field → `YYYY-MM-DD`), `iterations` (tên field → `Iteration { id, title, startDate, duration }`) và `options` (tên field → option id). Khoá là tên field vì GitHub bắt tên field trong một project phải khác nhau, và tên đọc được khi lưu vào localStorage.

*Phương án khác*: thêm lệnh `project_timeline` chỉ đọc bốn field đã chọn bằng `fieldValueByName`. Không chọn: mỗi lần đổi field hay chuyển cách xem phải tải lại, và phải thêm một lệnh, một hàm API, một hook gần giống cái đã có.

### Ngày tính bằng số ngày UTC

`'YYYY-MM-DD'` được đổi thành số ngày kể từ epoch bằng `Date.UTC`. Hôm nay là năm, tháng, ngày theo giờ máy, đổi bằng cùng cách. Như vậy ngày của GitHub (ngày lịch, không có múi giờ) không bị lệch một ngày, và phép cộng `startDate + duration - 1` của iteration đúng tuyệt đối.

### Hàm thuần trong `project-timeline.tsx`

- `pickFields(fields, saved)`: áp quy tắc tự chọn, rồi đè bằng lựa chọn đã lưu nếu field đó còn trong project. Giá trị đã lưu là `null` nghĩa là người dùng chọn để trống.
- `placeCard(card, picked)`: trả về `{ kind: 'bar' | 'marker' | 'iteration', from, to }` hoặc `null` (chưa lên lịch), theo requirement "Cách vẽ một item".
- `timelineGroups(cards, picked, selects)`: chia nhóm, sắp xếp và tách nhóm "Not scheduled", theo requirement "Chia nhóm các dòng".

### Vẽ bằng vị trí tuyệt đối trong một vùng cuộn

```
 vung cuon (overflow auto)
 +--------------+------------------------------------------------+
 | (sticky)     | header sticky: thang / ten iteration           |
 +--------------+------------------------------------------------+
 | tieu de dong | dai iteration (nen) | vach hom nay              |
 | 240px sticky |   [=======]    thanh: left = (from - start)*24 |
 |              |        <>      moc                             |
 +--------------+------------------------------------------------+
```

Mỗi ngày rộng 24px, mỗi dòng cao 32px. Trục ngày đi từ 7 ngày trước ngày sớm nhất tới 14 ngày sau ngày muộn nhất, tính cả mọi thanh, mọi mốc và hôm nay. Cột tiêu đề dòng và header dính (`sticky`) để cuộn hai chiều vẫn đọc được. Thanh, mốc và tiêu đề dòng là `button` có `aria-label` gồm tiêu đề và khoảng ngày, và có `aria-current` khi panel chi tiết đang hiện item đó, giống `Card` của Board. Khi project đổi hoặc Timeline hiện ra, vạch hôm nay gọi `scrollIntoView({ inline: "center" })` để nằm giữa vùng nhìn thấy, không cần tự tính `scrollLeft`.

*Phương án khác*: thư viện gantt. Không chọn: cần thêm phụ thuộc cho một màn chỉ đọc, và khó theo theme và token màu của app.

### Lưu cách xem và field đã chọn

`ProjectSelection` có thêm `layout: 'board' | 'timeline'`, lưu cùng `gitdeck.project`. Giá trị cũ không có `layout` được đọc là `'board'`. Chọn project khác thì giữ `layout` hiện tại. Field đã chọn lưu trong `gitdeck.timeline-fields`, là map `"owner/number"` → `{ start?, end?, iteration?, group? }`. Khoá không có nghĩa là tự chọn, `null` nghĩa là để trống.

### Đặt nút chuyển và nút chọn field trên filter bar

Nút chuyển Board / Timeline dùng `ToggleGroup` có sẵn, nằm cuối filter bar. Khi đang ở Timeline, cạnh nó có nút "Fields" mở `Popover` với bốn `NativeSelect` (Start, End, Iteration, Group by). `ProjectBoardView` giữ phần khung chung (filter bar, `AssigneeSlice`, trạng thái tải và lỗi, cảnh báo `truncated`) và chỉ thay phần bên trong vùng cuộn: các cột, hoặc `ProjectTimeline`.

## Risks / Trade-offs

- [Mỗi item đọc thêm tới 50 giá trị field, nên tải board chậm hơn và tốn điểm rate limit GraphQL hơn] → chỉ có fragment cho ba kiểu giá trị cần dùng. Giới hạn 2.000 item và cảnh báo `truncated` giữ nguyên.
- [Không ảo hoá: 2.000 dòng là 2.000+ phần tử DOM] → chấp nhận được với giới hạn hiện tại. Nâng cấp khi thấy chậm thật.
- [Item có ngày rất xa (ví dụ năm 2030) làm trục ngày rất dài] → trình duyệt vẫn chịu được chiều rộng đó; khi mở, timeline cuộn tới hôm nay nên không lạc.
- [Quy tắc tự chọn theo tên tiếng Anh không bắt được field đặt tên khác] → người dùng chọn bằng tay, và lựa chọn được nhớ theo project.

## Migration Plan

Không có migration. `gitdeck.project` cũ thiếu `layout` mở ra ở Board như trước. Rollback chỉ cần bỏ code; khoá `gitdeck.timeline-fields` bị bỏ qua.
