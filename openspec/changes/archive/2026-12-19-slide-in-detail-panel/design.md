# Design

## Context

Hiện nay `src/App.tsx` render bản xem theo ba cách:

- **List khi cửa sổ rộng**: `inlineInspector` (`wide && layout.inspector`). List có độ rộng `w-(--list-width)` với một `PaneResizer` ở mép phải. Bản xem (hoặc `InspectorEmpty`) lấp phần còn lại (`flex-1`, tối thiểu 360px). Không có nút đóng, không có animation.
- **Board khi cửa sổ rộng**: một cột cố định `w-[400px]` với kiểu `compact`, không animation, không resizer.
- **Cửa sổ hẹp** (`wideQuery` là `(min-width: 1000px)`): một overlay `motion.div` rộng 440px kèm lớp nền mờ, trượt vào bằng spring trên `x`, do `overlayOpen` điều khiển.

`usePaneWidth` giữ độ rộng pane trong một biến CSS trên `<html>`. Trong lúc kéo, nó chỉ đổi biến đó chứ không render lại App; độ rộng chỉ được lưu khi thả chuột. App được bọc trong `MotionConfig reducedMotion="user"`, và `styles.css` đưa thời gian CSS transition gần về 0 khi bật giảm chuyển động. Item được đánh dấu đã đọc khi `inspectorShown` đúng liên tục 600ms.

## Goals / Non-Goals

**Goals:**

- Một component panel và một state mở panel cho List, Board và overlay ở cửa sổ hẹp.
- Animation vẫn mượt khi người dùng kéo mép panel, và việc kéo không làm render lại App.

**Non-Goals:**

- Animation khi phóng to ra toàn cửa sổ, hay animation nội dung khi đổi item.
- Cho panel nổi đè lên list ở bố cục rộng (nó vẫn nằm bên cạnh list).
- Đổi tên "inspector" trong code hay nhãn UI, ngoài những chỗ danh sách phím tắt cần.

## Decisions

### Một state `panelOpen` thay cho `overlayOpen` và `layout.inspector`

`panelOpen` là state trong phiên và không được lưu, vì item đang chọn cũng không được lưu. Panel hiện khi `!!preview && panelOpen`. Một effect đặt `panelOpen` về false mỗi khi `preview` thành null. `select(id, open)` bật `panelOpen` mỗi khi `open` là true, ở cả bố cục rộng lẫn hẹp. `inspectorShown` thành `!!preview && (expanded || panelOpen)`, nên effect đánh dấu đã đọc giữ nguyên.

`Layout.inspector` bị bỏ khỏi type và khỏi `loadLayout`. Giá trị cũ đã lưu bị bỏ qua.

*Phương án khác*: giữ `layout.inspector` làm trạng thái panel được lưu. Không chọn: lần mở app sau panel sẽ "đang mở" mà không có item nào được chọn, nên không có gì để hiện, và quy tắc khi nào panel được mở trở nên khó theo dõi.

### Bố cục rộng: khung ngoài animation độ rộng tới `auto`, khung trong lấy độ rộng từ biến CSS

```
 hang  (@container, overflow hidden)
 +----------------------------+-----------------------------------+
 | list / board  (flex-1)     | motion.aside                      |
 |                            |   initial width 0                 |
 |                            |   animate width 'auto'            |
 |                            |   exit    width 0                 |
 |                          |<-- PaneResizer edge="left"          |
 |                            |  +-----------------------------+  |
 |                            |  | trong                       |  |
 |                            |  |  w-[min(var(--detail-width),|  |
 |                            |  |    calc(100cqw-320px))]     |  |
 |                            |  |  <Inspector key=url .../>   |  |
 |                            |  +-----------------------------+  |
 +----------------------------+-----------------------------------+
```

Khi animation xong, Motion để độ rộng của `aside` là `auto`, nên nó đi theo khung trong. Lúc kéo chỉ đổi `--detail-width` và không cần render lại, giống sidebar hiện nay. Khung trong luôn giữ độ rộng đầy đủ, nên chữ không bị dàn lại trong lúc trượt. Phần thừa bên phải bị hàng chứa cắt đi (`overflow-hidden`), không phải `aside` cắt. Nhờ vậy tay kéo ở `-left-1.5` của `aside` không bị cắt và đường kẻ nằm đúng trên viền. Giới hạn "chừa 320 point cho list" dùng `100cqw` của hàng chứa, nên không phụ thuộc độ rộng đang animation của `aside`. `AnimatePresence` giữ phần con render lần cuối trong lúc panel thoát ra, nên item cũ vẫn hiện cho tới khi panel biến mất. `Inspector` giữ `key={subject.url}`, nên đổi item thì nội dung được mount lại mà không có hiệu ứng. `AnimatePresence initial={false}` giúp panel không trượt lại khi thu nhỏ từ chế độ phóng to.

*Phương án khác*:

- CSS `transition: width` chuyển giữa `0` và `var(--detail-width)`. Chạy được không cần Motion, nhưng việc kéo cũng bị animation theo trừ khi mỗi lần resize phải tắt transition, và lúc thoát phải tự giữ nội dung tới khi có `transitionend`.
- Trượt bằng `x` trong khi list nhảy ngay sang độ rộng mới. Rẻ hơn nhưng thấy rõ list bị giật.
- Dùng Motion `layout` cho list. Chữ trong list bị co giãn trong lúc animation.

### Overlay ở cửa sổ hẹp giữ spring trên `x`

Overlay giữ spring trên `x` và lớp nền mờ. Nó chỉ đổi độ rộng thành `w-(--detail-width) max-w-full` và có cùng resizer ở mép trái.

### Giảm chuyển động phải tự tắt animation độ rộng

`MotionConfig reducedMotion="user"` chỉ tắt animation transform và layout. Animation `width` vẫn chạy. Vì vậy panel ở bố cục rộng đọc `useReducedMotion()` và dùng `transition={{ duration: 0 }}` khi nó là true. Spring `x` của overlay đã được lo sẵn.

### `PaneResizer` có thêm prop `edge`

`edge?: 'left' | 'right'` mặc định là `right`. Ở mép trái, hướng kéo và phím mũi tên bị đảo lại (← làm rộng ra), và tay kéo nằm ở `-left-1.5` thay vì `-right-1.5`. Thêm kích thước `DETAIL`: `{ key: 'gitdeck.detail-width', cssVar: '--detail-width', initial: 440, min: 360, max: 720 }`. Bỏ `LIST` và resizer của nó, và xoá khoá cũ `gitdeck.list-width` ngay cạnh chỗ đang xoá các khoá demo.

*Phương án khác*: viết một component resizer riêng cho panel. Không chọn, vì sẽ lặp lại phần pointer capture, xử lý phím và ARIA mà `PaneResizer` đã có.

### `compact` theo độ rộng panel

Board dùng `compact` vì panel của nó rộng 400px. Giờ panel truyền `compact={detailWidth < 420}`, nên panel hẹp trông giống panel của Board hiện nay. `detailWidth` là state đã chốt, nên nó cập nhật khi thả chuột chứ không phải mỗi khung hình.

### Panel luôn có nút đóng

`previewPane` luôn nhận một `onClose`: `() => setPanelOpen(false)`, hoặc thao tác thu nhỏ hiện có khi bản xem đang phóng to. `InspectorEmpty` không còn ai gọi nên bị xoá.

### Header thu gọn: gập phần dưới bằng `grid-rows`, có chặn nhấp nháy

Header nằm ngoài vùng cuộn nên vốn đã cố định. Khi thu gọn, dòng trên cùng hiện thêm tiêu đề rút gọn, còn các dòng bên dưới nằm trong một lưới chuyển `grid-rows-[1fr]` → `grid-rows-[0fr]`. Cách này co tới chiều cao 0 mà không cần đo bằng JS. Padding dọc nằm trong hộp bị cắt, nên khi gập hết thì không còn khoảng thừa. `invisible` được chuyển cùng transition, nên các nút bị ẩn rời khỏi thứ tự Tab khi gập xong. Reduced motion dùng sẵn luật CSS trong `styles.css`.

Header thu lại làm vùng cuộn cao thêm, nên nếu nội dung chỉ dài hơn khung một chút thì `scrollTop` bị kéo về 0 và header mở lại, gây vòng lặp. Vì vậy chỉ thu khi `scrollHeight - clientHeight - chiều cao phần gập > 24`, thu khi cuộn quá 24 và chỉ mở lại khi dưới 8. Menu snooze cần nút của nó, nên lúc nó mở thì header luôn đầy đủ.

*Phương án khác*: đưa header vào trong vùng cuộn, rồi hiện một thanh gọn đè lên khi header cuộn khỏi khung (IntersectionObserver). Không chọn vì phải sắp lại cả header lẫn thanh tab (thanh tab sẽ bị thanh gọn che), trong khi cấu trúc hiện tại đã cố định sẵn.

### Bàn phím

- `Esc`: menu snooze vẫn được ưu tiên, sau đó thu nhỏ bản xem đang phóng to, sau đó đóng panel đang mở. Quy tắc này giờ áp dụng cả ở bố cục rộng.
- `↩` và `s`: mở panel qua `setPanelOpen(true)`, không còn phụ thuộc `wide` hay `layout.inspector`.
- `⌥⌘I`: bật tắt `panelOpen` khi có item được chọn, không làm gì khi không có. Nút bật tắt trên toolbar bị bỏ: panel chỉ mở theo item, nên nút đó không còn nghĩa.

### Kiểm tra giao diện bằng Playwright CLI với cầu nối Tauri giả

Trong trình duyệt, `isTauri()` là false nên app chỉ hiện màn Welcome. Để `playwright-cli` xem được giao diện thật với dữ liệu giả, một init script (nằm ngoài repo, chỉ dùng khi kiểm tra) đặt `window.isTauri = true` và một `window.__TAURI_INTERNALS__.invoke` trả về dashboard, chi tiết item và board giả. Lệnh ghi nào cũng chỉ trả về giá trị giả. Nhờ vậy không có yêu cầu nào tới GitHub thật, và không cần thêm code chỉ để test vào app.

*Phương án khác*: thêm vào app một trang fixture chỉ có ở bản dev. Không chọn vì phải thêm code vào app chỉ để kiểm tra.

## Risks / Trade-offs

- [List và board reflow ở mọi khung hình trong 0.2–0.3s animation độ rộng, list dài có thể bị giật] → Giữ animation ngắn (spring không nảy, hoặc khoảng 200ms ease-out). Nếu đo thấy giật thì quay về trượt bằng `x` mà không animation độ rộng list.
- [Kích thước `auto` được đo lúc animation bắt đầu, nên kéo trong lúc panel đang mở sẽ giằng co với animation] → Animation mở ngắn nên chấp nhận được. Khi animation xong thì thao tác kéo thắng.
- [Người quen cột luôn hiện mất thói quen "j/k là đánh dấu đã đọc"] → Đây là thay đổi có chủ ý và đã ghi trong spec. ↩ mở panel, sau đó j/k giữ panel mở.
- [Giá trị cũ `inspector: false` trong `gitdeck.layout`] → Bị bỏ qua, không cần migration.

## Migration Plan

Chỉ đổi phía front-end. Muốn quay lại thì revert commit. Bản build cũ bỏ qua khoá mới `gitdeck.detail-width`.
