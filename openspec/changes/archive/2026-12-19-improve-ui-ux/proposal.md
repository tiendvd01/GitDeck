# Proposal

## Why

Đối chiếu GitDeck với các bộ quy tắc UI/UX phổ biến (10 heuristic của Nielsen, WCAG 2.2, Apple HIG, cách làm của các app bàn phím trước) cho thấy sáu chỗ lệch đo được trong code:

- Viền focus vẽ bằng màu `ring` ở 40% độ đậm, chỉ đạt 1.9–2.3:1 trên nền ở cả 8 theme có sẵn (cần 3:1).
- Chữ phụ (`muted-foreground`) của theme Paper đạt 3.8:1 và của One Dark Pro đạt 3.2:1 trên nền (cần 4.5:1). Trên dòng đang chọn, chữ phụ dưới 4.5:1 ở 7 trong 8 theme.
- Nút biểu tượng nhỏ và ô của nút chuyển đoạn cao 22 px (cần 24 px).
- Archive và Snooze chỉ hoàn tác được bằng nút trên thông báo trong 6 giây, không có `⌘Z`.
- Khoảng 20 lệnh chỉ tìm được qua trang Settings › Shortcuts: không có bảng lệnh, và trên macOS thanh menu không liệt kê lệnh nào của app.
- Khi mất mạng, thông báo lỗi là cả chuỗi lỗi kỹ thuật của tầng gửi request, không nói người dùng nên làm gì.

## What Changes

- Viền focus của mọi nút, ô chuyển đoạn, dòng trong danh sách và ô tìm kiếm dùng màu `ring` đậm đủ 100%, dày 2 px.
- Chữ phụ trên dòng đang chọn của danh sách dùng màu chữ chính.
- Theme Paper và One Dark Pro có màu chữ phụ mới đạt 4.5:1. Bộ kiểm tra theme tuỳ chỉnh đo thêm các cặp màu mà giao diện thật sự dùng (chữ phụ trên nền phụ và sidebar, chữ chính trên dòng đang chọn, viền focus trên các nền).
- Nút biểu tượng nhỏ và ô của nút chuyển đoạn cao 24 px.
- `⌘Z` (Ctrl+Z ngoài macOS) hoàn tác lần Archive hoặc Snooze gần nhất, kể cả sau khi thông báo đã tắt.
- Bảng lệnh mở bằng `⌘K`: gõ để lọc, mũi tên để chọn, Enter để chạy. Bảng liệt kê các lệnh điều hướng, lệnh trên item đang chọn, lệnh cửa sổ và các trang Settings, kèm phím tắt của từng lệnh.
- Trên macOS, thanh menu có Settings…, một menu Go (Inbox, Board, Command Palette…, Sync Now) và hai mục ẩn hiện sidebar, panel chi tiết trong menu View, đều kèm phím tắt.
- Khi không kết nối được GitHub, thông báo lỗi là một câu ngắn có bước tiếp theo, không kèm chuỗi lỗi kỹ thuật.
- Trang Settings › Shortcuts và README có thêm `⌘K` và `⌘Z`.

## Capabilities

### New Capabilities

- `ui-conventions`: các quy ước giao diện mà mọi màn hình của GitDeck phải giữ: kích thước vùng bấm, độ tương phản của chữ và viền focus, hoàn tác cho thao tác triage, và cách viết thông báo lỗi.
- `app-commands`: các lệnh của app và những nơi tìm thấy chúng ngoài phím tắt: bảng lệnh và thanh menu macOS.

### Modified Capabilities

Không có.

## Impact

- Frontend: `src/App.tsx` (danh sách lệnh, `⌘K`, `⌘Z`, nghe sự kiện menu), file mới `src/features/workspace/command-palette.tsx`, `src/components/ui/button.tsx`, `src/components/ui/toggle-group.tsx`, `src/components/shared/search-input.tsx`, `src/features/work-items/list.tsx`, `src/lib/theme.ts`, `src/features/settings/settings.tsx`, `src/api.ts`, và các chỗ khác đang dùng `ring-ring/40`.
- Backend: `src-tauri/src/main.rs` (menu macOS, phát sự kiện khi chọn mục menu), `src-tauri/src/github.rs` (câu lỗi khi không kết nối được).
- Không thêm thư viện. Không đổi dữ liệu trong SQLite. Không gọi thêm API GitHub.
- Giao diện đổi nhìn thấy được: viền focus đậm hơn, vài nút cao thêm 2 px, màu chữ phụ của hai theme.
