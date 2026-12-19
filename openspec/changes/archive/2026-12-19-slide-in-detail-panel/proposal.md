# Proposal

## Why

Panel chi tiết issue/PR đang chạy mỗi nơi một kiểu. Ở List khi cửa sổ rộng, nó là một cột không bao giờ đóng: chưa mở gì thì hiện "No item selected", và chỉ đổi được cỡ bằng cách kéo mép của list. Trên Board, nó là cột 400px hiện ra không có hiệu ứng và không resize được. Chỉ overlay ở cửa sổ hẹp là có trượt vào. Mục tiêu là một panel bên phải duy nhất: mở khi mở một issue hay PR, trượt vào và trượt ra, resize được, ở mọi màn.

## What Changes

- **BREAKING (UX)**: panel bên phải chỉ mở khi mở một issue hoặc PR: click item trong list, click card trên board, hoặc bấm ↩ hay s. Đóng bằng Esc, nút đóng, hoặc ⌥⌘I. Khi đóng, list hoặc board chiếm hết chiều ngang. Cột inspector luôn hiện, màn trống "No item selected" và nút bật tắt inspector trên toolbar bị bỏ.
- Panel trượt vào từ mép phải khi mở và trượt ra khi đóng. Đổi sang item khác lúc panel đang mở thì nội dung thay tại chỗ, không có animation. Khi hệ thống bật giảm chuyển động (reduced motion), panel mở và đóng mà không trượt.
- Resize panel bằng cách kéo mép trái của nó. Cũng có thể focus vào mép rồi dùng phím mũi tên, Home hoặc End; double-click để về độ rộng mặc định. Cùng một độ rộng áp dụng cho List, Board và overlay ở cửa sổ hẹp, và được nhớ sau khi khởi động lại.
- **BREAKING (UX)**: cột list không còn độ rộng riêng (trước đây chỉnh bằng cách kéo mép phải của list). List lấy phần chỗ panel để lại.
- j và k chuyển dòng đang chọn. Panel đang mở thì đi theo dòng được chọn; panel đang đóng thì vẫn đóng. Một item chỉ được tính là đã đọc khi đã hiện trong panel một lúc. Hiện nay j/k ở List khi cửa sổ rộng đánh dấu đã đọc vì cột luôn hiện.
- Khi cuộn nội dung panel xuống, header thu lại thành một dòng (số, tiêu đề, nút phóng to và đóng) nằm cố định cùng thanh tab, và hiện đầy đủ lại khi cuộn về đầu.
- Phóng to bản xem ra toàn cửa sổ, và thu lại bằng Esc, giữ nguyên như cũ.
- README và Settings › Shortcuts mô tả cách hoạt động mới.

## Capabilities

### New Capabilities

- `detail-panel`: panel chi tiết issue/PR mở, đóng, chạy animation và có độ rộng thế nào ở List, Board và cửa sổ hẹp, và khi nào một item hiện trong đó được tính là đã đọc.

### Modified Capabilities

Không có. Dự án chưa có spec nào.

## Impact

- `src/App.tsx`: state bố cục (`overlayOpen` và `layout.inspector` gộp thành một state mở panel), cách render panel ở list, board và dạng overlay, xử lý phím (↩, Esc, ⌥⌘I, s, j/k), và lúc đánh dấu đã đọc.
- `src/features/workspace/pane-resizer.tsx`: resize từ mép trái, thêm kích thước cho độ rộng panel, bỏ kích thước `LIST`.
- `src/features/workspace/layout.tsx`: bỏ nút bật tắt inspector trên toolbar.
- `src/features/work-items/inspector.tsx`: bỏ `InspectorEmpty`, nút đóng hiện ở mọi chế độ.
- `src/features/settings/settings.tsx` (nhãn phím tắt) và `README.md`.
- Không đổi backend, API hay dữ liệu. localStorage có thêm khoá `gitdeck.detail-width`. `gitdeck.list-width` và trường `inspector` của `gitdeck.layout` không còn được đọc.
