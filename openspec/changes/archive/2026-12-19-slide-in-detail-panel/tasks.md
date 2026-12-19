# Tasks

## 1. Resize pane từ mép trái

- [x] 1.1 Trong `src/features/workspace/pane-resizer.tsx`, thêm prop `edge?: 'left' | 'right'` cho `PaneResizer`. Ở mép trái, đảo hướng kéo và ←/→, và đặt tay kéo ở bên trái. Thêm kích thước `DETAIL` (`gitdeck.detail-width`, `--detail-width`, 440, 360–720). Kiểm tra bằng file mới `src/features/workspace/pane-resizer.test.tsx`: trên separator ở mép trái, ← rộng thêm 16, → hẹp đi 16, Home và End đặt 360 và 720, double-click về 440, và `aria-valuenow` đổi theo từng thao tác.

## 2. Một state panel và phím tắt

- [x] 2.1 Thêm `src/App.test.tsx`, render `App` chỉ với dữ liệu giả: mock `@/api` với `desktop: true`, dùng dashboard giả gồm một repository giả và ba item giả (một item chưa đọc), và stub `window.matchMedia` để từng test chọn bố cục rộng hoặc hẹp. Kiểm tra: `pnpm test` chạy được file này và list hiện ra. Không lệnh nào được gọi tới GitHub.
- [x] 2.2 Trong `src/App.tsx`, thay `overlayOpen` và `layout.inspector` bằng một `panelOpen` chỉ sống trong phiên. `select(id, true)` mở panel ở cả hai bố cục. Một effect đóng panel khi `preview` thành null. `inspectorShown` dùng `expanded || panelOpen`. Bỏ `inspector` khỏi `Layout` và `loadLayout`. Kiểm tra trong `App.test.tsx`: click một item thì panel mở. j khi panel đóng thì chuyển dòng chọn, panel vẫn đóng và không gọi `markSeen`. Với fake timers, item chưa đọc hiện trong panel đang mở thì gọi `markSeen` sau 600ms.
- [x] 2.3 Sửa phím trong `handleKey`. Thứ tự Esc: menu snooze, rồi bản xem đang phóng to, rồi panel đang mở, ở cả hai bố cục. ↩ và s mở panel. ⌥⌘I chỉ bật tắt panel khi có item được chọn. Bỏ nút panel trên toolbar trong `src/features/workspace/layout.tsx`. Kiểm tra trong `App.test.tsx`: Esc đóng panel và item vẫn được chọn. Không chọn gì thì ⌥⌘I để panel đóng, và toolbar không còn nút inspector. ↩ trên item đang chọn thì panel mở.
- [x] 2.4 Luôn truyền `onClose` cho `previewPane` (đóng panel, hoặc thu nhỏ khi bản xem đang phóng to), và xoá `InspectorEmpty` khỏi `src/features/work-items/inspector.tsx`. Kiểm tra trong `App.test.tsx` rằng nút đóng đóng được panel, và `rg InspectorEmpty src` không còn kết quả.
- [x] 2.5 Sửa nhãn ⌥⌘I và Esc trong Settings › Shortcuts (`src/features/settings/settings.tsx`), và bước 3, 4 trong README: mở item thì mở panel, Esc hoặc nút đóng thì đóng, j/k chuyển dòng mà không mở panel, và item được tính là đã đọc khi đã hiện trong panel. Kiểm tra bằng diff của README và của nhãn phím tắt.

## 3. Bố cục, animation và resize của panel

- [x] 3.1 Bố cục rộng: hàng chứa list hoặc board thành `@container` có `overflow-hidden`, và list hoặc board là `flex-1`. Panel là một `motion.aside` trong `AnimatePresence`, animation `width` 0 → `auto` → 0, bọc một khung trong `w-[min(var(--detail-width),calc(100cqw-320px))]` chứa `Inspector`, kèm một `PaneResizer` mép trái nằm ở mép trái của `aside`. Dùng cùng panel này trên Board thay cho cột `w-[400px]`. Bỏ kích thước `LIST`, resizer của nó và `--list-width`, và xoá `gitdeck.list-width` cạnh chỗ xoá khoá demo. Kiểm tra trong `App.test.tsx`: ở bố cục rộng, panel có separator "Resize detail panel", list không còn separator "Resize list", và đóng panel thì panel rời khỏi DOM (chờ animation thoát). `rg "LIST\b|list-width" src` chỉ còn dòng xoá khoá cũ.
- [x] 3.2 Giảm chuyển động: panel ở bố cục rộng đọc `useReducedMotion()` và dùng transition có thời gian 0 khi nó là true, vì `MotionConfig reducedMotion="user"` không tắt animation `width`. Kiểm tra bằng `playwright-cli set-reduced-motion reduce` ở task 5.2: mở và đóng panel thì không thấy khung hình trung gian. jsdom không tính layout (độ rộng đo được luôn là 0, animation xong ngay), nên không kiểm được việc này trong `App.test.tsx`.
- [x] 3.3 Overlay ở cửa sổ hẹp: đổi độ rộng thành `w-(--detail-width) max-w-full`, thêm cùng `PaneResizer` mép trái, giữ spring trên `x` và lớp nền mờ. Kiểm tra trong `App.test.tsx` với bố cục hẹp: click item thì panel mở kèm lớp nền, click lớp nền thì panel đóng, và panel có separator để resize.
- [x] 3.4 Truyền `compact={detailWidth < 420}` cho `Inspector` trong panel, dùng độ rộng đã chốt từ `usePaneWidth(DETAIL)`. Kiểm tra trong `App.test.tsx`: đặt `gitdeck.detail-width` là 380 trước khi render thì tiêu đề panel dùng class cỡ chữ compact, đặt 600 thì không.
- [x] 3.5 Sửa đoạn bố cục trong README (câu "three columns" và đoạn về cửa sổ hẹp và resize). Mô tả panel bên phải mở khi mở item, mép trái để resize, độ rộng dùng chung và được nhớ, overlay khi cửa sổ dưới 1000 point. Bỏ câu về kéo mép list. Kiểm tra: diff README khớp con số trong spec (360–720, mặc định 440).

## 4. Header thu gọn khi cuộn

- [x] 4.1 Trong `src/features/work-items/inspector.tsx`, theo dõi cuộn của `#preview-panel`: thu khi cuộn quá 24 và còn chỗ cuộn sau khi gập, mở lại khi dưới 8, luôn đầy đủ khi menu snooze mở. Dòng trên hiện tiêu đề rút gọn; các dòng dưới gập bằng `grid-rows` cùng `invisible`, padding nằm trong hộp bị cắt, và chừa chỗ cho viền focus. Kiểm tra bằng test mới trong `inspector.test.tsx` (thu và mở theo ngưỡng, không thu khi nội dung sắp hết chỗ cuộn, không thu khi menu snooze mở), và bằng `playwright-cli`: header 155 → 53 point, co qua nhiều frame, link bị ẩn không còn hiện, cuộn về đầu thì 155 lại.

## 5. Kiểm tra tích hợp

- [x] 5.1 Chạy `pnpm test` và `npm run build`, kiểm tra cả hai đều qua.
- [x] 5.2 Kiểm tra giao diện bằng `playwright-cli` trên `pnpm dev`, chỉ với cầu nối Tauri giả (init script ở scratchpad, không chạm GitHub). Mở và đóng panel ở List và Board, ở cửa sổ rộng (1280px) và hẹp (900px). Kéo mép trái, reload để thấy độ rộng còn giữ. Bật `set-reduced-motion reduce`. Chụp ảnh từng trạng thái. Kiểm tra: ảnh chụp và snapshot đúng với spec (panel trượt vào, list hẹp lại, độ rộng còn sau reload, không còn màn "No item selected").
