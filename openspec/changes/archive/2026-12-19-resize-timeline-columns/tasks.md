# Tasks

## 1. Đổi độ rộng

- [x] 1.1 Thêm hai cỡ pane `TIMELINE_LABEL` và `ASSIGNEES` vào `src/features/workspace/pane-resizer.tsx`, và cho cột tên item trong `src/features/work-items/project-timeline.tsx` đọc độ rộng từ biến CSS (có giá trị mặc định 260 px khi biến chưa đặt). Kiểm tra: các test Timeline hiện có vẫn qua.
- [x] 1.2 Trong `src/features/work-items/project-board.tsx`, đặt `PaneResizer` ở mép phải panel Assignees (Board và Timeline) và ở mép phải cột tên item (chỉ Timeline, khi Timeline có dòng để vẽ). Kiểm tra: test mới trong `src/features/work-items/project-board.test.tsx` cho các scenario "Đổi cỡ bằng bàn phím", "Giới hạn độ rộng", "Nhớ độ rộng" và "Board không có mép của cột tên item".
- [x] 1.3 Thêm hai mép kéo mới vào đoạn nói về đổi cỡ trong `README.md`. Kiểm tra: diff README khớp spec.

## 2. Kiểm tra tích hợp

- [x] 2.1 Chạy `pnpm test` và `pnpm build`, kiểm tra cả hai đều qua.
- [x] 2.2 Chạy `pnpm dev` với cầu nối Tauri giả và một project giả (init script ở scratchpad, không chạm GitHub), mở Timeline trên trình duyệt, kéo mép cột tên item và mép panel Assignees, cuộn ngang, rồi reload. Chụp ảnh. Kiểm tra: thanh và dải iteration dịch theo cột, mép kéo đứng yên khi cuộn ngang, độ rộng còn sau reload.
