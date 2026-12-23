# Proposal

## Why

Đợt rà soát giao diện ngày 2026-12-22 tìm ra 36 điểm bất hợp lý: 10 nặng, 16 vừa, 10 nhỏ. Nặng nhất là những chỗ làm mất việc hoặc làm trái ý người dùng: chữ đang viết trong ô comment biến mất khi phóng to panel, phím `e` archive một item không nằm trong danh sách đang xem, và mở một pull request chờ mình review thì dòng của nó rơi khỏi nhóm Needs you.

## What Changes

Số trong ngoặc là số của điểm trong báo cáo rà soát.

**Bố cục hỏng**

- (8) Mọi trang Settings dùng hết chiều ngang cửa sổ. Hiện chỉ trang Repositories làm được, các trang khác co lại ở nửa trái.
- (9) Timeline mở ra thấy ngay vạch hôm nay và không tự cuộn xuống.
- (10) Tên project ở sidebar không bị bóp mất chữ khi cửa sổ thấp.

**Không mất việc, không tác động nhầm**

- (1) Chữ đang viết trong ô comment được giữ khi phóng to, thu nhỏ, đóng panel hoặc chuyển sang item khác.
- (2) Phím và lệnh chỉ tác động lên item đang thấy. Thông báo sau Archive và Snooze nêu tên item.
- (3) Pull request chờ mình review nằm trong Needs you cho tới khi review xong. Đọc một item không làm dòng của nó nhảy sang nhóm khác ngay lúc đang xem.
- (5) Ô chọn tất cả chỉ chọn những dòng đang thấy, không gồm nhóm đang thu gọn.
- (6) Chuyển view hoặc đổi bộ lọc khi bản xem đang phóng to thì bản xem đóng lại và hiện danh sách vừa chọn. Hiện nay màn hình đứng yên như không có gì xảy ra.
- (7) Lỗi khi gửi comment hiện cạnh nút gửi thay vì phủ lên nó. Thông báo nổi không che thanh hay ô viết comment, và nút gửi không còn bị đẩy ra ngoài cửa sổ nhỏ.

**Panel chi tiết**

- (4) Nhãn Approved nằm ở hàng tác giả thay vì thay chỗ nút Review, để vẫn review tiếp được một pull request người khác đã duyệt.
- (14) Nút tròn viết comment che nội dung được thay bằng một thanh mỏng ở đáy panel. Check lỗi đứng đầu danh sách check.
- (15) Menu More actions tách ba nhóm: việc trong GitDeck, liên kết, việc trên GitHub. Ô comment và dialog Merge nêu tên tài khoản; dialog Merge nói rõ có bao nhiêu check chưa qua.
- (16) Khi phóng to, chữ nằm trong một cột rộng tối đa 760 point. Tab Code vẫn dùng hết chiều ngang.
- (17) Đầu panel không xê dịch khi dữ liệu từ GitHub về.
- (19) Khi panel đang mở, một click là đủ để mở item khác, và danh sách phía sau cuộn được. Click vào thông báo (Undo, Dismiss) không làm đóng panel.
- (20) Panel Assignees ẩn được, và card đang mở được cuộn ra khỏi chỗ bị panel che.

**Danh sách, sidebar và bộ lọc**

- (11) Sidebar hiện riêng tổng số item và số thông báo chưa đọc. Hiện nay hai số thay chỗ nhau trong cùng một ô.
- (12) Màn hình trống nói đúng view đang mở. "Inbox zero" chỉ còn ở view All.
- (18) Bộ lọc nhìn thấy được và xoá được: nút xoá chữ, một nút Reset cho chữ và tuỳ chọn, nút "Show all repositories" khi danh sách trống vì đang chọn repository, tiêu đề là tên view đã lưu, và rời view đã lưu thì bộ lọc của nó được trả lại.
- (21) Board và Timeline dùng được khi chưa thêm repository nào.
- (24) Lỗi sync của một repository không báo hai lần: nơi đã nêu lỗi (dải cảnh báo dưới toolbar, Settings › Repositories) không kèm thêm thông báo nổi. Các trang Settings khác vẫn dùng thông báo nổi.
- (25) Hai repository trùng tên ngắn hiện tên đầy đủ, ở sidebar và trên tiêu đề. Khi sidebar thu gọn, mỗi repository hiện chữ viết tắt thay cho cùng một hình thư mục.

**Settings**

- (13) Nút xác nhận gỡ repository và gỡ tài khoản trông khác nút thường.
- (22) Các công tắc trong Settings › Notifications không khoá lẫn nhau trong lúc lưu.
- (23) Bỏ trang Settings › T3 Code: link lưu ở đó chỉ dùng để mở lại phiên cũ, việc mà giao diện không còn chỗ nào gọi tới. Link đã lưu được giữ nguyên trong cơ sở dữ liệu.

**Màu và độ đọc được**

- (26) Chip, code trong diff, số đếm và chữ gợi ý đạt 4.5:1 ở cả 8 theme có sẵn. Hiện nay chip thấp nhất chỉ đạt 3.13:1, và 2.26:1 khi nằm trên dòng đang chọn.

**Mười điểm nhỏ**

- Chữ trong chip không bị cắt chân.
- Menu Snooze không còn hai mục cùng giờ vào Chủ nhật.
- Thời gian cũ hiện theo tháng và năm thay vì "412d ago" hay một ngày không có năm.
- Số của item luôn hiện đủ, tiêu đề bị cắt có tooltip.
- Trang Shortcuts nêu cả `g` rồi `n` và `g` rồi `e`.
- "Move to inbox" thành "Unarchive", như trong bảng lệnh.
- Số đếm đi với danh từ đúng số ("1 open item").
- "Back to Inbox" thành "Back", vì Settings mở được từ cả Board.
- "Projects" trong Settings › Repositories thành "Repositories", để không lẫn với GitHub Project.
- Nút "N files" đủ cao và có viền focus.

**Năm lỗi thấy thêm khi lập kế hoạch**, gộp vào các điểm trên:

- (7) Một thông báo lỗi bất kỳ nằm đè lên nút viết comment cho tới khi người dùng tắt nó.
- (7) Ở cửa sổ 900×600, mở ô viết trên một pull request thì nút Comment bị cắt mất một phần, hoặc nằm hẳn ngoài cửa sổ khi pull request có conflict.
- (19) Bấm Undo trên thông báo làm đóng luôn panel.
- (26) Con số trên nút More filters trùng màu nút nên không đọc được.
- (26) Chữ gợi ý trong ô nhập có chỗ chỉ đạt 3.32:1.

## Capabilities

### New Capabilities

- `inbox-triage`: cách Inbox xếp nhóm và hiện item, phím và thao tác hàng loạt tác động lên dòng nào, và danh sách nói gì khi đang lọc, khi trống hoặc khi sync lỗi.

### Modified Capabilities

- `detail-panel`: sửa vị trí panel (lớp nền mờ không chặn chuột) và bản xem phóng to; thêm quy định về ô viết comment, thông báo nổi khi panel mở, thao tác ghi, nhãn Approved, danh sách check, đầu panel khi đang tải và card đang mở trên Board.
- `ui-conventions`: sửa tương phản của chữ (thêm nền menu và dialog, tách phần chip ra) và cảnh báo cho theme tuỳ chỉnh; thêm mức tương phản cho chip, code trong diff, ô nhập và nhãn đếm; thêm quy định về nút gỡ bỏ, trang Settings, công tắc, tên gọi và số đếm.
- `project-timeline`: sửa vị trí mở của Timeline; thêm ẩn hiện panel Assignees và dùng Board khi chưa có repository.
- `app-commands`: thêm quy định trang Shortcuts nêu đủ phím chuyển view.

## Impact

- Frontend: `src/App.tsx`; `inspector.tsx`, `list.tsx`, `triage.ts`, `filters.tsx`, `pull-diff.tsx`, `project-board.tsx`, `project-timeline.tsx`, `project-filter.tsx`, `work-item-meta.tsx` trong `src/features/work-items`; `layout.tsx`, `github-account-menu.tsx` trong `src/features/workspace`; `src/features/settings/settings.tsx`; `src/features/repositories/repositories.tsx`; `src/lib/theme.ts`, `src/lib/format.ts`; `src/components/shared/form-dialog.tsx`, `search-input.tsx`; `src/components/ui/badge.tsx`; `src/styles.css`; `src/api.ts`.
- Xoá `src/features/sessions/session-dialogs.tsx`.
- Không đổi mã Rust, không đổi dữ liệu trong SQLite, không thêm thư viện, không gọi thêm API GitHub.
- Test: vài test hiện có mô tả hành vi cũ và phải đổi theo (danh sách ở `tasks.md`). README sửa các đoạn mô tả những màn hình này.
- Màu của 5 theme có sẵn đổi nhẹ (Light, Paper, Minimal, Catppuccin Frappé, One Dark Pro); comment trong code đậm hơn ở cả 8 theme. Theme tuỳ chỉnh vẫn dùng được, nhưng có thể có thêm cảnh báo tương phản trong Settings › Appearance.
- Bảy change khác chưa archive. Change này không sửa requirement nào mà các change đó đang sửa.
