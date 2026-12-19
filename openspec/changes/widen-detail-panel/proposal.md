# Proposal

## Why

Panel chi tiết của issue và pull request chỉ kéo rộng được tới 720 point. Trên màn hình lớn, phần thân, bảng và diff vẫn chật trong khi list hoặc board bên cạnh còn thừa nhiều chỗ; muốn rộng hơn thì chỉ còn cách phóng to ra toàn workspace và mất list.

## What Changes

- Độ rộng lớn nhất của panel chi tiết tăng từ 720 lên 1200 point. Mức nhỏ nhất (360), mặc định (440) và phần chừa 320 point cho list hoặc board giữ nguyên.
- Khi cửa sổ không đủ chỗ nên panel đang hiện hẹp hơn độ rộng đã nhớ, kéo mép hoặc bấm phím mũi tên bắt đầu từ độ rộng đang hiện, để mép đi theo con trỏ ngay.
- README ghi mức lớn nhất mới.

## Capabilities

### New Capabilities

Không có.

### Modified Capabilities

- `detail-panel`: requirement "Giới hạn độ rộng panel" đổi mức lớn nhất và thêm scenario về resize khi panel đang bị cửa sổ ép hẹp.

## Impact

- `src/features/workspace/pane-resizer.tsx` (mức lớn nhất của `DETAIL`, điểm bắt đầu của một lần resize ở mép trái), test của nó, `README.md`.
- Không thêm thư viện, không đổi backend.
