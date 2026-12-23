# Design

## Context

Xem `proposal.md` cho lý do và `specs/` cho yêu cầu. Số trong ngoặc là số của điểm trong báo cáo rà soát. Những điểm trong code quyết định cách làm:

- `previewPane()` trong `src/App.tsx` được vẽ ở hai chỗ: trong một `div` khi phóng to, trong `motion.aside` khi ở panel. Đổi qua lại là gỡ rồi dựng lại `Inspector`, nên tab đang mở, chữ trong ô comment và vị trí cuộn đều mất. Danh sách hoặc Board cũng bị gỡ cùng lúc.
- `current` chỉ tra `selected` trong danh sách mọi item, không hỏi item đó có đang hiện hay không. Phím, bảng lệnh và `triage()` đều dựa vào `current`.
- `groupItems` xếp nhóm theo trạng thái đã đọc, còn mở panel thì đánh dấu đã đọc ngay. Dòng vừa click vì thế nhảy nhóm ở lần vẽ kế tiếp.
- Khung ngoài cùng của `App` đóng panel ở mọi click ngoài panel (`onClickCapture`), và thông báo nổi nằm trong khung này. Lớp nền mờ là một `div` phủ kín nên nhận hết click và cuộn.
- Panel là một cột flex cao cố định. Ô viết comment không co lại được, nên phần thừa bị đẩy ra ngoài cửa sổ: ở 900×600, nút Comment bị cắt 13 tới 35 px trên một pull request thường, và tới 77 px, tức nằm hẳn ngoài cửa sổ, khi có thêm dòng báo conflict.
- Nền chip là màu có độ trong (`bg-success/13`), nên tương phản đổi theo thứ nằm dưới: dòng đang chọn, dòng hover, nút tô đầy. `contrastProblems` trong `src/lib/theme.ts` chưa đo chip, code, menu và ô nhập.

Các điểm 1, 2, 3, 6, 7, 14, 16 và 19 đã được dựng thử trên một bản sao riêng của commit `f52deef`, với dữ liệu giả, mở bằng WebKit của Playwright: 28 kiểm tra thao tác đạt, và 266 test hiện có qua sau khi sửa hai test mô tả hành vi cũ. Số đo ở phần dưới lấy từ bản đó.

Tương phản thấp nhất của từng loại, trước → sau:

| Theme | Chip | Chip trên dòng đang chọn | Code trong diff | Chữ gợi ý trong ô nhập | Chữ phụ trong menu |
|---|---|---|---|---|---|
| Light | 4.06 → 4.77 | 3.31 → 4.77 | 3.70 → 4.51 | 4.48 → 6.27 | 5.30 → 5.30 |
| Paper | 3.85 → 4.55 | 3.15 → 4.55 | 3.52 → 4.51 | 4.22 → 5.06 | 5.01 → 5.01 |
| Clear Light | 4.74 → 4.74 | 3.53 → 4.74 | 4.71 → 5.12 | 5.09 → 5.81 | 6.13 → 6.13 |
| Minimal | 3.87 → 4.69 | 3.14 → 4.69 | 3.55 → 4.51 | 6.06 → 6.22 | 7.31 → 7.31 |
| Dark | 5.17 → 5.17 | 3.35 → 5.17 | 5.44 → 6.00 | 4.56 → 5.83 | 5.18 → 5.18 |
| Midnight | 5.97 → 5.97 | 3.88 → 5.97 | 4.86 → 6.70 | 4.26 → 6.10 | 4.83 → 4.83 |
| Catppuccin Frappé | 3.61 → 4.50 | 2.88 → 4.50 | 4.64 → 5.66 | 4.47 → 5.44 | 6.23 → 6.23 |
| One Dark Pro | 3.13 → 4.50 | 2.26 → 4.50 | 4.11 → 5.06 | 4.00 → 4.74 | 4.45 → 4.51 |

Riêng ô viết comment dùng màu gợi ý mặc định của trình duyệt, ở theme Light chỉ đạt 3.32.

## Goals / Non-Goals

**Goals:**

- Sửa ở chỗ chung gây ra lỗi, không vá từng màn hình.
- Các mức tương phản trong spec được test giữ cho mọi theme có sẵn.
- Không thêm thư viện, không đổi mã Rust, không đổi dữ liệu trong SQLite.

**Non-Goals:**

- Giữ bản nháp comment sau khi thoát app.
- Dọn mã Rust và bảng dữ liệu của phiên T3 cũ, vốn đã không còn nơi gọi từ trước.
- Làm lại bố cục cho cửa sổ 900 point. Ở cỡ đó, khi panel Assignees đang hiện, panel chi tiết vẫn che gần hết Board; ẩn Assignees là cách tránh.
- Tương phản của chữ phụ trên dòng đang hover hoặc đang tick và trên mục menu đang hover. Vài theme tối vẫn dưới 4.5:1 ở đó (thấp nhất 3.83, One Dark Pro).
- Chụp lại ảnh trong README. Ảnh đã lệch với app từ trước change này.

## Decisions

### Một chỗ dựng bản xem cho cả panel và bản phóng to (1, 6, 16)

`Inspector` chỉ nằm trong một `motion.aside`. Phóng to chỉ đổi class của nó thành `absolute inset-0`; danh sách hoặc Board vẫn được dựng phía sau, trong một khung `invisible` để ra khỏi thứ tự Tab và trình đọc màn hình. Nhờ vậy tab, chữ đang viết, vị trí cuộn của bản xem và của danh sách đều còn.

Vì danh sách ở phía sau, đổi view hay bộ lọc phải đóng bản xem thì người dùng mới thấy kết quả. Mọi lần đổi view đi qua một hàm `go()`, hàm này đóng bản xem nếu đang phóng to; một effect làm việc tương tự khi chữ lọc, tuỳ chọn lọc, repository hoặc project đổi. Sync và `j`/`k` không đi qua hai chỗ này nên không đóng. Trên Board và Timeline, ô lọc nằm trong khung đang ẩn nên không nhận được focus; ⌘F ở đó đóng bản xem trước, bằng `flushSync`, rồi mới focus ô lọc. Thiếu bước này thì chữ gõ tiếp theo chạy thành phím tắt và pin hoặc archive item.

Hai nút phóng to và thu nhỏ chặn hành vi mặc định của `mousedown`, vì WebKit bỏ focus khỏi ô đang viết khi người dùng bấm một nút.

Khung của workspace dùng `overflow-clip`, không phải `overflow-hidden`: một khung chỉ giấu phần tràn vẫn bị `scrollIntoView` của vạch hôm nay đẩy ngang ở cửa sổ hẹp có zoom lớn, và bản xem phóng to nằm trong khung đó sẽ mất phần bên trái.

Cột chữ 760 point là khoảng đệm ngang `max(22px, calc(50% - 380px))` trên từng phần của bản xem, không phải một khung bọc, để thanh cuộn vẫn ở mép phải và tab Code vẫn rộng hết cỡ.

Phương án khác: đưa state của `Inspector` lên `App`. Loại vì phải chuyển khoảng mười state, mỗi lần gõ phím vẽ lại cả app, mà danh sách vẫn mất vị trí cuộn.

### Bản nháp comment nằm ở cấp module của `inspector.tsx` (1)

Một `Map` từ URL của item sang chữ đang viết là nguồn duy nhất; component chỉ vẽ lại khi gõ. Kèm một `Set` các URL đang chờ GitHub trả lời: trong lúc đó ô viết khoá và nút gửi vô hiệu, kể cả khi người dùng đã sang item khác rồi quay lại. Thiếu `Set` này thì chính việc giữ bản nháp sẽ mở đường gửi trùng một comment.

Lỗi của một lần gửi có thể về khi người dùng đã sang item khác, đã quay lại, hoặc panel đang trượt ra. `Inspector` vì thế ghi ô viết đang mở vào một biến cùng cấp (`commentBox`): lỗi vào ô đó nếu nó thuộc đúng item, còn lại thì ra thông báo nổi. Panel mở ra trong lúc comment của item còn đang gửi sẽ đọc lại chi tiết khi gửi xong, vì lần đọc đầu có thể xảy ra trước khi GitHub nhận comment.

Phương án khác: `localStorage`. Loại vì chữ chưa gửi nằm lại trên đĩa, không có lúc nào chắc chắn để dọn, và có thể chứa nội dung của repository riêng tư.

### "Đang thấy" được tính một lần, ở `current` (2)

`current` chỉ có giá trị khi panel đang mở, hoặc item có dòng đang hiện (`order`), hoặc có card trong project đang mở. Phím, bảng lệnh và menu đều đọc `current`, nên không nơi nào phải tự kiểm tra. Card của Board không thuộc item đã sync theo cùng quy tắc.

`selected` không bị xoá, nên quay lại view cũ thì item vẫn được chọn như trước.

Phương án khác: xoá lựa chọn mỗi khi đổi view. Loại vì dòng còn biến mất khi thu gọn nhóm, đổi bộ lọc hay sync, và phải nhớ xoá ở từng chỗ.

Khi archive hoặc snooze item không có dòng trong danh sách (mở từ thông báo), `triage()` đóng panel. Hiện nay nó lấy item đầu tiên của danh sách, một item không liên quan, và đánh dấu item đó đã đọc.

### Giữ chỗ dòng đang chọn thay vì hoãn đánh dấu đã đọc (3)

Lúc chọn một item, `App` nhớ id của item và nhóm chứa nó. `App` nhớ lại khi panel mở ra và khi item đang chọn được đánh dấu, vì từ lúc chọn tới lúc đó một lần sync có thể đã chuyển dòng sang nhóm khác, hoặc cặp này đã mất vì đổi view. Undo vẽ dòng vừa trở lại xong mới chọn nó, để có nhóm mà nhớ. `groupItems` nhận cặp này và để item ở nhóm đó khi item đã đọc, trừ khi quy tắc xếp nhóm đưa nó vào Needs you. Chọn item khác hoặc chuyển sang view khác thì cặp này mất.

Câu trả lời của một thao tác có thể về sau khi người dùng đã mở item khác. `triage()` vì thế so item lúc nhấn phím với item đang chọn lúc câu trả lời về (`selectedRef`), và chỉ khi còn là một item thì mới giữ chỗ lại, chọn dòng kế tiếp hay đóng panel. Dấu "giữ chưa đọc" cũng chỉ ghi cho item đang chọn: ghi cho một dòng khác thì lần mở dòng đó sẽ không còn đánh dấu đã đọc.

Phương án khác: nhớ lại trước mỗi lần đánh dấu đã đọc. Loại vì khi người dùng approve hay comment, lần sync kế tiếp làm item đang mở thành chưa đọc trong chốc lát; nhớ đúng lúc đó sẽ để dòng ở lại New activity, và `j` đi tiếp từ chỗ người dùng không hề đứng.

Phương án khác: chỉ đánh dấu đã đọc khi rời item. Loại vì badge và số chưa đọc sẽ sai suốt lúc đang đọc, và spec `notifications` quy định mở item là đã đọc.

Pull request chờ mình review luôn vào Needs you, và lý do "Review requested" đứng sau lý do từ sự kiện mới, trước "Assigned".

### Ô viết comment tự thấp lại, lỗi nằm cạnh nút gửi (7, 14)

Nút tròn được thay bằng một thanh trong cột flex ở đáy panel, nên không phủ lên gì. Khi mở ra, ô chữ co được tới khoảng hai dòng, còn hàng nút thì không co. Lỗi hiện thay cho dòng "Posts on GitHub as …" ở cùng hàng với nút, nhiều nhất hai dòng và dài hơn thì cuộn tại chỗ, nên không làm ô viết cao thêm đáng kể. Khoảng cách trên và dưới của phần nội dung nằm trong phần cuộn được, để phần đó co được tới 0 khi thiếu chỗ. Khi ô viết đóng, phần nội dung giữ ít nhất 48 px và thanh viết dính ở đáy, để ở cửa sổ quá nhỏ vẫn cuộn được nội dung (và cuộn thì đầu panel gập lại). Đo với tiêu đề ba dòng, có conflict và có lỗi ở 900×600: hai nút hiện đủ. Với tiêu đề sáu dòng, hoặc ở mức zoom lớn, thì vẫn thiếu chỗ, nên khung panel cuộn được và tự cuộn tới hàng nút lúc ô viết mở ra và lúc có lỗi.

Phương án khác: khung `Notice` phía trên ô chữ, như trong các dialog. Đã thử và loại: ở 900×600 nó đẩy nút gửi ra ngoài cửa sổ 30 tới 52 px. Thu gọn đầu panel khi đang viết cũng bị loại, vì giấu luôn Merge và Review và làm nội dung nhảy trên cửa sổ lớn.

### Thông báo nổi tự tránh ô viết bằng CSS (7)

Thông báo được vẽ ngay sau khung ngoài của `App`, và nâng lên khi trong khung có thanh hoặc ô viết comment (`peer-has-data-[comment=bar]`, `peer-has-data-[comment=form]`). `App` không cần biết ô viết có đang mở hay không. Tailwind v4 đã đòi hỏi bản WebKit có `:has()`. Khi được nâng lên, thông báo rơi vào chỗ của một menu, dialog hay bảng lệnh đang mở, nên nó nằm dưới chúng và trên panel (`z-35` thay vì `z-60`).

Phương án khác: một khoảng cách cố định phía trên thanh viết. Đã thử: nút bấm được nhưng thông báo đè lên chữ đang gõ.

### Lớp nền không nhận chuột, thông báo nằm ngoài khung bắt click (19)

Lớp nền chỉ còn để làm mờ (`pointer-events-none`). Click vào một dòng đi thẳng tới dòng đó: khung ngoài đóng panel, rồi dòng mở lại nó. Với click thật, React vẽ xong lần đóng trước khi dòng nhận được click, nên panel trượt ra rồi trượt vào, còn Board thì nhảy về card cũ. Lần đóng vì thế là một `startTransition`: nó đợi tới sau click của dòng và bị lần mở huỷ đi. Click bằng `element.click()` hay `fireEvent` không lộ ra điều này; test giả lập bằng một listener gọi `flushSync` trên chính dòng đó. Click chỗ trống vẫn đóng panel như spec cũ. Lần click thứ hai của một double-click bị khung ngoài chặn khi panel đang mở: lần đầu đã mở item, và danh sách hay Board có thể đã dịch dưới con trỏ. Vì thông báo nằm ngoài khung, bấm Undo hay Dismiss không còn đóng panel.

Phương án khác: bỏ hẳn lớp nền. Loại vì spec `detail-panel` yêu cầu nó ở mọi độ rộng, và nó cho thấy panel đang nằm trên danh sách.

### Đầu panel dựng từ dữ liệu đã sync (17)

Merge, Review, số comment, dòng nhánh và hàng Reviewers được vẽ ngay từ `WorkItem`, ở trạng thái vô hiệu, rồi bật tại chỗ khi chi tiết về. Dòng nhánh chỉ có một dòng, cắt bằng dấu ba chấm và có tooltip. Số comment chưa biết trước nên hiện "…". Item mở từ Board mà chưa sync thì không có dữ liệu này và giữ cách cũ. Phần cuộn luôn chừa chỗ cho thanh cuộn, vì khi chi tiết về nó mới dài ra và mất 10 px chiều ngang, làm các hàng xuống dòng khác đi.

Phương án khác: chừa sẵn chỗ trống. Loại vì khoảng trống thay đổi theo từng loại item, và nút vô hiệu cho biết điều gì sắp có.

### Rời view đã lưu và xoá bộ lọc (18)

Chọn một view Inbox (sidebar, `g` rồi một phím, bảng lệnh) đi qua `showView()`. Khi bộ lọc đang đúng bằng một view đã lưu, hàm này xoá chữ, tuỳ chọn và repository trước khi đổi view, kể cả khi đang ở Board hay Timeline: bộ lọc của danh sách vẫn nằm chờ ở đó. `⌘1` chỉ quay về danh sách nên không xoá gì.

Phân biệt bằng "bộ lọc đang khớp một view đã lưu", là điều sidebar đã tính sẵn, thay vì nhớ bộ lọc nào do ai đặt. Hệ quả: người dùng tự gõ đúng bộ lọc của một view đã lưu thì cũng được coi là đang ở view đó, giống như sidebar đang tô. Khi không có gì đang lọc thì không view đã lưu nào được coi là khớp; nếu không, một view chỉ lọc theo repository đã bị gỡ sẽ chiếm chỗ của view All.

Reset trên thanh lọc và "Reset filters" ở danh sách trống xoá chữ và tuỳ chọn, giữ repository; "Show all repositories" lo phần repository. Hiện nay mỗi nơi xoá một tập khác nhau.

### Nền chip không trong suốt, và đo thêm bằng `contrastProblems` (26)

Nền chip thành `color-mix(in srgb, var(--success) 13%, var(--background))` với đúng tỉ lệ đang dùng. Chip vì thế có một tương phản duy nhất ở mọi nơi. Cách này cũng sửa con số trên nút More filters, hiện là chữ xanh trên nền xanh.

Phương án khác: đổi màu chữ của chip trên dòng đang chọn. Loại vì còn dòng hover, nút tô đầy và menu, và chip mất màu trạng thái đúng lúc người dùng nhìn vào nó. Riêng biểu tượng CI và review thu gọn vẫn dùng màu chữ chính trên dòng đang chọn, theo spec `pr-status`.

`contrastProblems` đo thêm: chữ trên `popover` và ô nhập, chữ của chip trên nền chip, chữ chính trên nền chip (cho biểu tượng thu gọn), chữ trong nhãn đếm, chữ code thường, màu cú pháp và số dòng trên nền code và trên dòng thêm, dòng xoá. Nền pha được ghi trong bảng cặp màu dưới dạng `[màu phủ, nền, phần trăm]`. Mỗi màu cú pháp chỉ báo một lần, với tỉ lệ thấp nhất, để theme tuỳ chỉnh không nhận hàng chục cảnh báo cho một màu.

Màu đổi, giá trị nhỏ nhất qua được test:

| Theme | Màu cũ → mới |
|---|---|
| Mặc định của theme sáng (`roles`) | primary `#0a63d1` → `#0661cf`, success `#1a7f37` → `#04712c`, destructive `#cf222e` → `#c71527`, warning `#9a6700` → `#855800`, violet `#8250df` → `#7541cf` |
| Mọi theme | `token-comment` theo `subtle-foreground` thay cho `muted-foreground` |
| Light | primary `#0a63d1` → `#0661cf` |
| Paper | primary `#a0480f` → `#9f470e`, thêm subtle-foreground `#625f59` |
| Minimal | success `#1a7537` → `#197436`, warning `#9a6a00` → `#875d04` |
| Catppuccin Frappé | primary `#8caaee` → `#93b1f5`, thêm subtle-foreground `#b5bfe2`, destructive `#e78284` → `#f89193`, violet `#ca9ee6` → `#cda1e9`, draft `#949cbb` → `#abb3d3` |
| One Dark Pro | muted-foreground `#9197a3` → `#9298a4`, destructive `#e06c75` → `#f47e86`, violet `#c678dd` → `#d586ec`, draft `#7f848e` → `#a2a7b2` |

Nền dòng thêm và dòng xoá trong diff giảm từ 12% còn 10%, để màu cú pháp phải đổi ít hơn. Hai nền này cũng không trong suốt, pha trên `--code`: với nền trong suốt, WebKit làm tròn 10% thành 26/255, nên màu vẽ ra đậm hơn màu được đo và hai theme (Light, Minimal) chỉ còn 4.47 tới 4.48. Số dòng trong diff của bản sao trên máy (`change-diff.tsx`) cũng dùng `subtle-foreground`, để cả hai chỗ xem diff cùng một mức đo.

### Công tắc Notifications lưu theo hàng đợi (22)

Mỗi lần đổi hiện ngay trên màn hình và được xếp vào một hàng đợi, lưu lần lượt từng thay đổi. Mỗi lần lưu gửi "giá trị đã lưu thật" cộng với đúng một thay đổi. Sau mỗi lần lưu, màn hình nhận giá trị đã lưu thật cộng với các thay đổi còn chờ, nên chỉ thay đổi thất bại quay về, và quay về cùng lúc lỗi hiện ra. API lưu cả object, nên gửi song song có thể ghi đè lẫn nhau. Lượt lưu nằm ở cấp module (`saving`): nó chạy tiếp khi trang đóng, và trang đợi nó xong rồi mới đọc giá trị đã lưu.

Phương án khác: chỉ khoá công tắc đang lưu. Loại vì hai lần lưu chồng nhau vẫn ghi đè.

### Lỗi sync: chỉ báo khi màn hình chưa nêu lỗi (24)

Khi lần sync kết thúc, `App` xem trang Settings nào đang mở. Không có trang nào thì dải cảnh báo đã nêu lỗi; trang Repositories thì đã có dấu lỗi trên dòng và nội dung lỗi trong phần Connection. Các trang khác mới cần thông báo nổi. Thông báo thành công giữ nguyên ở mọi nơi. Thông báo do sync đặt có dấu `sync`, nói nó thuộc về cả lần sync hay về một repository lỗi. Nhờ dấu này, lần sync kế tiếp gỡ được nó khi không có thông báo mới thay chỗ, và thông báo về một repository mất đi khi người dùng tới nơi đã nêu lỗi, mà không đụng tới thông báo của việc khác, ví dụ Undo.

### Bỏ trang T3 Code, giữ backend (23)

Xoá trang, dialog, phần nối trong `App` và hai hàm trong `src/api.ts`. Lệnh Rust, bảng và giá trị đã lưu giữ nguyên, để bỏ một trang không kéo theo thay đổi dữ liệu. Menu "Action with AI" không đụng tới.

### Các điểm còn lại

| Điểm | Cách làm | Vì sao |
|---|---|---|
| 4 | Nhãn Approved và menu Review là hai điều kiện riêng; nhãn nằm ở hàng tác giả, cạnh nhãn Draft và Merged | Hiện nay nhãn thay chỗ menu, nên không review thêm được. Để cả hai trên hàng nút thì ở độ rộng mặc định 440 point, nút More actions rớt xuống một dòng riêng |
| 5 | Chọn tất cả và tập item đang tick đều tính trên các dòng đang hiện | Cùng nguồn với `j`/`k`, nên thao tác hàng loạt không đụng dòng khuất |
| 8 | Khung Settings luôn giãn hết chiều ngang; cảnh báo về theme nằm dưới dòng "Themes folder" thay vì bên phải | Class này hiện chỉ gắn cho trang Repositories. Ở bên phải, danh sách bị đường dẫn của thư mục đè lên khi cửa sổ nhỏ, và change này làm cảnh báo hiện nhiều hơn |
| 9 | Vạch hôm nay có `scroll-margin` bằng cột tên và chiều cao trục | Trình duyệt tự tính, không cần toạ độ |
| 10 | Nhãn tên project không co (`shrink-0`) | Nhãn cắt chữ bằng `truncate` nên flex được phép bóp chiều cao của nó về 0 |
| 11 | Nhãn số chưa đọc đứng trước tổng số | Cột tổng số vẫn thẳng hàng |
| 12 | Câu khi trống nằm cạnh tên view trong `inboxViews`; `filtersForView` bỏ trạng thái ở view không dùng nó | Thêm view mới thì TypeScript đòi luôn câu này; trạng thái chọn ở view khác không làm view trống thành "No matching items" |
| 13 | `FormDialog` nhận cờ `danger`, vẽ nút như "Remove action" đang có | Một kiểu cho mọi thao tác gỡ bỏ |
| 14 | Xếp check một lần, dùng cho cả menu và tab Summary | Hai danh sách không lệch nhau |
| 15 | `Inspector` nhận thêm `login`; dialog Merge đọc số check từ chi tiết đã tải | Chỉ báo, không chặn, vì GitHub mới là nơi quyết định |
| 20 | Nút ẩn hiện nằm trong thanh lọc của project, nhớ bằng `localStorage`; Board có khoảng đệm cuối bằng độ rộng panel đang vẽ (`--panel-width`, tính một lần ở khung workspace) khi panel mở | Cột cuối cần chỗ để cuộn ra. Khi mở ra, Board hiện card đang chọn, còn Timeline ở hôm nay và nhóm đầu, kể cả khi panel đang mở: click ở sidebar chỉ đóng panel sau lần vẽ đầu của Timeline. Sau đó cả hai chỉ cuộn tới item khi panel mở ra hay đổi item, nếu không thì đóng panel hay đổi bộ lọc cũng làm mất chỗ đang xem. Khi cửa sổ hẹp hơn 720 point (do zoom), nút chỉ còn biểu tượng để ô lọc đủ rộng |
| 21 | Màn hình chào mừng chỉ thay danh sách, không thay Board | Board không cần repository |
| 25 | Một hàm trả tên hiển thị của repository, dùng cho sidebar và tiêu đề | Hai nơi luôn cùng một tên |

### Quan hệ với các change chưa archive

Không requirement nào trong change này trùng với requirement mà bảy change đó thêm hoặc sửa. Những chỗ chạm nhau đã đối chiếu:

- `item-actions`: hiện Approved cùng lúc với Review khớp với "Approve và Request changes"; dialog Merge vẫn chỉ gửi sau khi xác nhận.
- `pr-status`: bốn nhóm của Inbox giữ nguyên, view Pull requests giữ cách chia nhóm riêng.
- `notifications`: lý do từ sự kiện mới vẫn đứng trước; công tắc loại thông báo vẫn khoá khi công tắc chính tắt.
- `saved-views`: view đã lưu mà repository không còn kết nối vẫn mở được, và khi nó còn thứ khác để lọc thì dòng của nó vẫn được tô, tiêu đề là tên của nó. Khác một trường hợp hẹp của scenario "Repository không còn kết nối" trong change đó: view chỉ lọc theo repository đã gỡ thì không còn gì để lọc, nên danh sách là view Inbox thường, và tiêu đề, dòng được tô, bảng lệnh đều theo view Inbox. Nếu giữ nguyên câu chữ cũ thì chọn "All" sẽ luôn tô view đó, và "All" không bao giờ được tô. Khi archive `saved-views`, thêm điều kiện này vào scenario đó.
- `repository-ai-actions`: chỉ đổi nhãn "Projects" thành "Repositories".

## Risks / Trade-offs

- [Dòng được giữ chỗ trông lạc nhóm] → chỉ một dòng, và chỉ tới lần chọn kế tiếp.
- [Khi panel đang mở, click vào ô tick hay nút trên một dòng có tác dụng ngay, trước đây chỉ đóng panel] → đúng với cách click hoạt động khi panel đóng; Archive và Snooze có Undo.
- [Danh sách vẫn được dựng phía sau bản xem phóng to] → các dòng đã được `memo`, và không gọi thêm mạng.
- [Chip không trong suốt nổi hơn một chút trên nền phụ] → soát ảnh chụp cả 8 theme khi kiểm tra cuối.
- [Kéo ô viết cao hơn mặc định thì thông báo nổi có thể đè lên phần trên của ô] → nút vẫn bấm được và thông báo tắt được.
- [Bản nháp ở cấp module còn lại giữa các test cùng file] → test nào để lại bản nháp thì gửi hoặc xoá nó trước khi kết thúc.
- [Nhiều test hiện có mô tả hành vi cũ] → `tasks.md` nêu từng test phải đổi; test khác hỏng là dấu hiệu lỗi, không phải lý do sửa test.
- [Kiểm tra giao diện chạy trong WebKit của Playwright với dữ liệu giả, không phải cửa sổ Tauri thật] → ghi rõ khi bàn giao để người dùng mở app xem lại.
