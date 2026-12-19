# Proposal

## Why

Trên Timeline, cột tên item rộng cố định 260 px nên tiêu đề dài bị cắt, và panel Assignees rộng cố định 220 px. Sidebar và panel chi tiết của app đã kéo đổi cỡ được, hai cột này thì chưa.

## What Changes

- Cột tên item của Timeline đổi được độ rộng: kéo mép phải của cột, hoặc focus vào mép và dùng phím mũi tên; double-click trả về mặc định. Rộng từ 160 tới 560 px, mặc định 260 px.
- Panel Assignees (dùng chung cho Board và Timeline) đổi được độ rộng theo cùng cách. Rộng từ 160 tới 360 px, mặc định 220 px.
- Hai độ rộng được nhớ sau khi khởi động lại app.
- README mô tả hai mép kéo mới.

Không làm trong change này: đổi độ rộng của một ngày trên trục (zoom), đổi chiều cao dòng.

## Capabilities

### New Capabilities

Không có.

### Modified Capabilities

- `project-timeline`: thêm requirement về đổi độ rộng cột tên item và panel Assignees.

## Impact

- `src/features/workspace/pane-resizer.tsx` (hai cỡ pane mới), `src/features/work-items/project-timeline.tsx` (cột tên item đọc độ rộng từ biến CSS), `src/features/work-items/project-board.tsx` (hai mép kéo), `README.md`.
- Dùng lại `PaneResizer` và `usePaneWidth` đang có. Không thêm thư viện, không đổi backend.
