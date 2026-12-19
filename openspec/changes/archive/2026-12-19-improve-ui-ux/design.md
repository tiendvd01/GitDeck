# Design

## Context

Xem `proposal.md` cho lý do. Những điểm trong code quyết định cách làm:

- Mọi phím tắt nằm trong một hàm `handleKey` ở `src/App.tsx`. Hàm này bỏ qua mọi phím khi có dialog đang mở (`[data-slot=dialog-content]`), nên một bảng lệnh dựng bằng `Dialog` sẽ không bị phím tắt chen vào.
- Hoàn tác Archive và Snooze đã có: hàm `restore(item, previous)` trong `src/App.tsx`, hiện chỉ gắn vào nút Undo của thông báo.
- Mọi màu là một "role" trong `src/lib/theme.ts`. `parseThemeFile` đã cảnh báo 4 cặp màu dưới 4.5:1 cho theme tuỳ chỉnh, nhưng không đo theme có sẵn và không đo viền focus.
- Viền focus viết ở 12 chỗ dưới dạng `focus-visible:ring-[3px] focus-visible:ring-ring/40` (hoặc `ring-2 … ring-ring/40`, `ring-ring/30`).
- App chưa đặt menu, nên trên macOS Tauri dùng menu mặc định (`Menu::default`): menu tên app, File, Edit, View, Window, Help. Đã kiểm tra API trong mã nguồn Tauri 2.12.7 đang cài: `Menu::default`, `Menu::items`, `Submenu::insert`, `Submenu::prepend`, `MenuItem::with_id` có tham số phím tắt, `Builder::menu` và `Builder::on_menu_event`.
- Câu lỗi của backend đã có bước tiếp theo cho các trường hợp HTTP (401, 404, thiếu quyền, hết rate limit). Riêng khi không kết nối được, `send()` trong `src-tauri/src/github.rs` bọc lỗi của reqwest bằng `.context("Could not reach GitHub")`, và `command_error` in cả chuỗi nguyên nhân.

Số đo tương phản trước khi sửa (script đo bằng công thức WCAG trên `resolveColors` của từng theme có sẵn):

| Theme | Chữ phụ / nền | Chữ phụ / dòng đang chọn | Chữ chính / dòng đang chọn | `ring` 100% / nền | `ring` 40% / nền |
|---|---|---|---|---|---|
| Light | 5.30 | 4.26 | 13.53 | 5.65 | 1.86 |
| Paper | 3.77 | 3.03 | 11.17 | 5.78 | 1.85 |
| Clear Light | 6.13 | 4.47 | 12.72 | 6.73 | 1.94 |
| Minimal | 7.31 | 5.83 | 14.67 | 9.19 | 2.25 |
| Dark | 6.02 | 3.87 | 9.07 | 6.38 | 2.12 |
| Midnight | 5.46 | 3.58 | 9.39 | 7.32 | 2.19 |
| Catppuccin Frappé | 5.55 | 4.26 | 6.19 | 5.34 | 2.07 |
| One Dark Pro | 3.24 | 2.26 | 4.58 | 5.92 | 2.13 |

## Goals / Non-Goals

**Goals:**

- Một danh sách lệnh duy nhất phục vụ bảng lệnh và thanh menu, để hai nơi không lệch nhau.
- Các mức tương phản trong spec được một test giữ cho mọi theme có sẵn, không chỉ đo một lần.
- Không thêm thư viện.

**Non-Goals:**

- Viết lại `handleKey` thành bảng tra từ danh sách lệnh. Các phím tắt hiện có giữ nguyên chỗ.
- Tìm issue hay pull request trong bảng lệnh (ô lọc `⌘F` đã làm việc này).
- Khớp mờ (fuzzy) hay xếp hạng theo lần dùng gần đây trong bảng lệnh.
- Cho người dùng đổi phím tắt.
- Thanh menu trên Windows và Linux.
- Redo (`⇧⌘Z`) và hoàn tác nhiều bước.
- Đổi màu `selection` của các theme.

## Decisions

### Viền focus: màu `ring` đậm đủ, dày 2 px

Thay mọi `ring-[3px] ring-ring/40` bằng `ring-2 ring-ring`. Ở 100% độ đậm, `ring` đạt từ 4.1:1 trở lên trên mọi nền của cả 8 theme.

Phương án khác: giữ 40% và tăng độ dày. Loại vì tương phản tính trên màu sau khi pha, dày thêm không làm nó đậm hơn. Ô nhập (`controlStyles`) cũng đổi sang `ring-2 ring-ring` để mọi phần tử cùng một kiểu viền và đạt mức 2 px của spec. Các mục trong menu thả xuống trước đây chỉ đổi nền khi focus nay có thêm viền này.

### Dòng đang chọn dùng màu chữ chính, không sửa màu `selection`

Trên dòng đang chọn, giờ cập nhật, tên repository và biểu tượng ghim đổi sang `text-foreground` qua `group-aria-[current=true]:`. Chữ chính trên `selection` đạt từ 4.58:1 trở lên ở cả 8 theme.

Phương án khác: dùng `subtle-foreground`. Loại vì ở theme tự đặt `muted-foreground` (Catppuccin) thì `subtle-foreground` suy ra từ công thức lại nhạt hơn. Phương án làm nhạt `selection` bị loại vì đổi diện mạo của mọi theme và làm dòng đang chọn khó thấy hơn.

### Một hàm `contrastProblems` cho cả theme tuỳ chỉnh và theme có sẵn

Tách vòng đo trong `parseThemeFile` thành `contrastProblems(colors)` trả về danh sách câu cảnh báo, với bảng cặp màu mới: mức 4.5:1 cho chữ chính, chữ phụ, chữ nhạt trên nền chính, nền phụ, nền sidebar, chữ chính trên `selection`, `primary` trên nền chính, chữ trên nút chính; mức 3:1 cho `ring` trên bốn nền. `parseThemeFile` gọi hàm này; một test gọi nó cho từng theme có sẵn và đòi danh sách rỗng. Theme nào chưa đạt thì đặt lại đúng role chưa đạt trong `builtinThemes`, lấy giá trị nhỏ nhất qua được test, không đổi role khác.

### `⌘Z`: nhớ một hàm hoàn tác trong ref

`triage()` đã dựng sẵn `undo.run` cho Archive và Snooze. Lưu nó vào một `useRef`, `⌘Z` gọi rồi xoá. Nút Undo trên thông báo cũng xoá ref khi chạy, để một thao tác chỉ hoàn tác một lần. Nhánh `⌘Z` trong `handleKey` đặt sau kiểm tra `isTyping`, nên ô nhập giữ hoàn tác chữ.

Phương án khác: ngăn xếp nhiều bước. Loại vì chưa ai cần và `restore` dựa vào trạng thái triage ngay trước thao tác, xếp chồng nhiều bước dễ khôi phục sai thứ tự.

### Bảng lệnh: `Dialog` có sẵn, danh sách lệnh dựng lại mỗi lần render

`App` dựng một mảng `commands: { id, title, keys?, run }` từ state hiện tại, chỉ gồm lệnh dùng được lúc đó (không có lệnh bị tắt). File mới `src/features/workspace/command-palette.tsx` nhận mảng này: một `Dialog` với ô nhập mang `role="combobox"` và danh sách `role="listbox"`, lọc bằng "tên chứa mọi từ đã gõ". `⌘K` được xử lý ở đầu `handleKey`, trước kiểm tra Settings và `isTyping`.

Phương án khác: thư viện `cmdk`. Loại vì phần cần dùng (lọc, mũi tên, Enter) khoảng 60 dòng với `Dialog` đang có.

Lệnh Snooze trong bảng mở menu Snooze của panel chi tiết, như phím `s`. Bảng lệnh không nằm trong `AnimatePresence` nên rời màn hình ngay khi đóng, và lệnh được chạy ở lượt kế tiếp (`setTimeout 0`): nhờ vậy focus đã rời bảng trước khi lệnh mở menu hay panel của nó. Đã thử trên trình duyệt với lệnh Snooze.

Các lệnh điều hướng (Inbox, Board, từng view) đóng Settings nếu đang mở, nên `⌘1` và `⌘2` nay chạy được cả trong Settings, giống mục tương ứng trên thanh menu.

### Thanh menu macOS: sửa menu mặc định, phát sự kiện về frontend

Trong `main.rs`, dưới `#[cfg(target_os = "macos")]`: `Builder::menu` lấy `Menu::default`, chèn Settings… vào menu tên app, thêm hai mục vào đầu menu View, và chèn menu Go trước Window. Id của mỗi mục trùng id của lệnh ở frontend (`go-inbox`, `go-board`, `palette`, `sync`, `settings`, `toggle-sidebar`, `toggle-panel`). `on_menu_event` phát sự kiện `menu` kèm id; `App` nghe bằng `listen` của `@tauri-apps/api/event` và chạy lệnh có id đó.

Phương án khác: dựng menu từ frontend bằng API JavaScript của Tauri. Loại vì cần thêm quyền trong `capabilities` và menu chỉ xuất hiện sau khi webview tải xong.

### Chống chạy lệnh hai lần giữa phím tắt và menu

Một mục menu có phím tắt thì cùng một lần nhấn có thể tới cả `handleKey` trong webview lẫn menu của hệ điều hành, tuỳ bên nào bắt phím trước. Với lệnh bật tắt (sidebar, panel) chạy hai lần là mất tác dụng. Bảy lệnh có trên menu vì thế đi qua một hàm `runCommand(id, nguồn)` duy nhất, hàm này bỏ qua lần gọi của cùng một id đến từ nguồn khác (phím so với menu) trong 250 ms. Hai lần nhấn phím liền nhau cùng nguồn vẫn chạy cả hai. Cách này đúng dù bên nào bắt phím, và không phải đoán hành vi của WKWebView.

Phương án khác: bỏ nhánh phím tương ứng trong `handleKey` trên macOS và để menu lo. Loại vì nếu webview nuốt phím trước thì lệnh không chạy lần nào, và hành vi này không kiểm tra được bằng test tự động.

### Câu lỗi mất kết nối viết ở backend

`send()` thay lỗi của reqwest bằng một lỗi mới mang đúng câu trong spec, không giữ chuỗi nguyên nhân. Sửa ở backend vì mọi câu lỗi GitHub khác đều viết ở đó, và `errorText` ở frontend chỉ chuyển tiếp. Vòng thử lại trong `send()` vẫn đọc `is_connect()` trên lỗi gốc trước khi thay, nên không đổi.

## Risks / Trade-offs

- [Không bấm thử được thanh menu macOS bằng test tự động] → `cargo check` và `cargo test` xác nhận mã biên dịch; phần nghe sự kiện `menu` có test ở frontend với `listen` giả. Hành vi thật của menu cần người dùng mở app kiểm tra, và được ghi rõ khi bàn giao.
- [Cửa sổ 250 ms chặn nhầm một lần chạy có chủ ý] → chỉ chặn khi hai lần gọi đến từ hai nguồn khác nhau, tức là nhấn phím rồi click đúng mục menu đó trong 250 ms.
- [Mất chi tiết kỹ thuật của lỗi mạng, khó chẩn đoán hơn] → chấp nhận; app không có nơi xem log, và người dùng không làm gì được với chuỗi đó.
- [Viền focus đậm và nút cao hơn 2 px làm lệch bố cục chật] → sau khi sửa, chạy app với dữ liệu giả và chụp ảnh thanh công cụ, Settings và thông báo ở theme sáng và tối để soát.
- [Đổi màu chữ phụ của Paper và One Dark Pro làm hai theme này bớt phân cấp chữ] → chỉ nâng tới mức vừa qua 4.5:1.
