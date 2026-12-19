# Tasks

## 1. Nới giới hạn

- [x] 1.1 Trong `src/features/workspace/pane-resizer.tsx`, đổi mức lớn nhất của `DETAIL` thành 1200, và cho mép trái bắt đầu một lần resize (kéo hoặc phím mũi tên) từ độ rộng đang hiện của pane. Kiểm tra: test trong `src/features/workspace/pane-resizer.test.tsx` cho "Kéo quá giới hạn" (End tới 1200) và "Resize khi panel đang bị ép hẹp".
- [x] 1.2 Sửa mức lớn nhất trong `README.md`. Kiểm tra: diff README khớp spec.

## 2. Kiểm tra tích hợp

- [x] 2.1 Chạy `pnpm test`, `npx tsc --noEmit` và `pnpm build`, kiểm tra cả ba đều qua.
- [x] 2.2 Chạy `pnpm dev` với cầu nối Tauri giả (init script ở scratchpad, không chạm GitHub), mở một issue ở cửa sổ 1440 và 2200 point, kéo mép trái panel hết cỡ rồi kéo ngược lại. Kiểm tra: panel vượt 720 point, list còn 320 point, và mép đi theo con trỏ ngay khi kéo ngược.
