# Tasks

Số trong ngoặc là số của điểm trong báo cáo rà soát (xem `proposal.md`). Test chạy với tối đa 6 worker. "Trong WebKit" là mở app đã build bằng Playwright WebKit với backend giả ở scratchpad: mọi kiểm tra chỉ dùng dữ liệu giả, không gọi GitHub. Test hiện có nào không được nêu tên ở đây thì phải qua nguyên văn.

## 1. Bố cục hỏng

- [x] 1.1 (8) Trong `src/features/settings/settings.tsx`, cho khung ngoài của `Settings` luôn dùng `flex h-full min-h-0 min-w-0 flex-1`. Kiểm tra: test mới trong `src/App.test.tsx` mở Settings › Shortcuts và thấy khung có `flex-1`; trong WebKit ở cửa sổ 1440 point, vùng nội dung kéo tới mép phải.
- [x] 1.2 (9) Trong `src/features/work-items/project-timeline.tsx`, đặt cho vạch hôm nay `scrollMarginLeft` bằng độ rộng cột tên item và `scrollMarginTop` bằng chiều cao trục ngày (57 px). Kiểm tra: test mới trong `project-timeline.test.tsx` đọc hai giá trị này trên phần tử `today`; trong WebKit ở 900×600, vạch nằm bên phải cột tên và nhóm đầu tiên hiện ngay dưới trục.
- [x] 1.3 (10) Trong `src/features/workspace/layout.tsx`, thêm `shrink-0` cho nhãn tên project ở sidebar. Kiểm tra: test mới trong `src/App.test.tsx` thấy nhãn có class này; trong WebKit ở 900×600 với 14 repository, tên project hiện đủ chiều cao.

## 2. Không mất việc, không tác động nhầm

- [x] 2.1 (1) Trong `src/App.tsx`, dựng `Inspector` trong một `motion.aside` duy nhất và để phóng to chỉ đổi class; danh sách hoặc Board luôn được dựng, trong một khung `invisible` khi đang phóng to; `expanded` tắt khi panel đóng. Kiểm tra: test mới trong `src/App.test.tsx`: đang viết comment ở tab Timeline, phóng to rồi nhấn Esc thì ô viết, chữ và tab còn nguyên; trong WebKit, vị trí cuộn của danh sách giữ nguyên và không Tab tới được danh sách khi đang phóng to.
- [x] 2.2 (1) Trong `src/features/work-items/inspector.tsx`, giữ chữ comment trong một `Map` cấp module theo URL của item, kèm một `Set` các URL đang chờ GitHub trả lời; Cancel và Esc giữ chữ, gửi xong thì xoá. Kiểm tra: test mới trong `inspector.test.tsx` cho các scenario của "Comment chưa gửi được giữ lại" và "Một comment chỉ được gửi một lần"; test nào để lại bản nháp thì gửi hoặc xoá nó trước khi kết thúc.
- [x] 2.3 (2) Trong `src/App.tsx`, cho `current` (và card của Board chưa sync) chỉ có giá trị khi item đang thấy, theo design. Kiểm tra: test mới trong `src/App.test.tsx` cho bốn scenario của "Phím và lệnh chỉ tác động lên item đang thấy".
- [x] 2.4 (2) Trong `triage()` của `src/App.tsx`, đóng panel khi archive hoặc snooze item không có dòng trong danh sách, và nêu `owner/repo #số` trong thông báo khi thao tác trên một item. Kiểm tra: test mới cho các scenario của "Archive một item ngoài danh sách thì đóng panel" và "Thông báo sau Archive và Snooze nêu tên item"; test "shows batch actions only while items are checked" vẫn thấy "Archived 2 items. …".
- [x] 2.5 (3) Trong `src/features/work-items/triage.ts`, đưa pull request chờ mình review vào Needs you, thêm lý do "Review requested" sau lý do từ sự kiện và trước "Assigned", sửa ghi chú của `groupItems`, và sửa đoạn README mô tả nhóm Needs you. Kiểm tra: trong `triage.test.ts`, đổi kỳ vọng `['new']` thành `['needs-you']` ở cuối test "groups the Pull requests view by what each pull request waits for" và thêm ca cho ba scenario của "Pull request chờ mình review nằm trong Needs you".
- [x] 2.6 (3) Nhớ id và nhóm của item lúc được chọn, truyền vào `groupItems` để item đã đọc ở lại nhóm đó; bỏ nhớ khi chọn item khác hoặc đổi view. Kiểm tra: test mới trong `src/App.test.tsx` cho ba scenario của "Đọc một item không làm dòng của nó đổi nhóm", và một ca trong `triage.test.ts` cho item trở lại chưa đọc.
- [x] 2.7 (5) Trong `src/features/work-items/list.tsx`, tính ô chọn tất cả trên các nhóm đang mở; trong `src/App.tsx`, bỏ tick những dòng không còn hiện. Kiểm tra: test mới trong `src/App.test.tsx` cho hai scenario của "Chọn tất cả chỉ gồm dòng đang thấy".

## 3. Bản xem phóng to, ô viết comment và thông báo nổi

- [x] 3.1 (6) Cho mọi lần đổi view (sidebar, `g` rồi một phím, "Show snoozed", bảng lệnh, view đã lưu, Board, Timeline) đi qua `go()`, hàm này đóng bản xem đang phóng to; thêm effect làm việc tương tự khi chữ lọc, tuỳ chọn lọc hoặc repository đổi; khung ngoài không đóng panel khi đang phóng to. Kiểm tra: test mới trong `src/App.test.tsx` cho ba scenario của "Chuyển view khi bản xem đang phóng to", thêm `j` không đóng bản xem.
- [x] 3.2 (16) Khi phóng to, đệm ngang của từng phần trong `Inspector` là `max(22px, calc(50% - 380px))`, trừ nội dung tab Code. Kiểm tra: trong WebKit ở 1440 point, đầu panel, thanh tab và ô viết comment rộng 760 point và nằm giữa; phần cuộn cùng mép trái, hẹp hơn đúng 10 px của thanh cuộn; tab Code dùng hết chiều ngang.
- [x] 3.3 (14) Thay nút tròn bằng một thanh ở đáy panel ("Write a comment", hoặc "Draft: …" khi còn chữ), bỏ khoảng đệm đáy của phần cuộn, và sửa câu README về nút tròn. Kiểm tra: test mới trong `inspector.test.tsx` cho scenario "Đóng ô viết"; trong WebKit, cuộn tới cuối thì dòng cuối hiện đủ phía trên thanh.
- [x] 3.4 (7) Hiện lỗi gửi comment cạnh nút gửi khi ô viết còn trên màn hình, nếu không thì bằng thông báo nổi; cho ô chữ co lại khi thiếu chỗ và cho khung panel cuộn được. Kiểm tra: sửa test "posts a comment with ⌘↩ and keeps the text when posting fails" (lỗi giờ là `alert` trong ô viết, không gọi `onNotice`) và thêm test cho scenario "Đã chuyển sang item khác"; trong WebKit ở 900×600, với pull request có conflict, tiêu đề ba dòng và gửi lỗi, nút Cancel và Comment hiện đủ; với tiêu đề sáu dòng, cuộn panel thì tới được nút.
- [x] 3.5 (7, 19) Vẽ thông báo nổi ngay sau khung ngoài của `App` thay vì bên trong, và nâng nó lên phía trên thanh hoặc ô viết comment bằng `peer-has-data-[comment=…]`. Kiểm tra: test mới trong `src/App.test.tsx` cho scenario "Undo trên thông báo"; trong WebKit ở 1280×800 và 900×600, khi một lỗi đang hiện thì thanh viết bấm được và thông báo không đè lên ô chữ hay nút nào của ô viết.
- [x] 3.6 (19) Cho lớp nền mờ `pointer-events-none`, và sửa đoạn README về lớp nền (panel phủ lên danh sách ở mọi độ rộng; click item khác thì mở item đó, click chỗ khác thì đóng). Kiểm tra: test "dismisses the detail overlay on a backdrop click" vẫn qua nguyên văn; trong WebKit, một click mở item khác trong cùng panel, con lăn cuộn được danh sách phía sau, click chỗ trống đóng panel.

## 4. Panel chi tiết, Board và Timeline

- [x] 4.1 (4) Trong `inspector.tsx`, vẽ nhãn Approved và menu Review theo hai điều kiện riêng, nhãn ở hàng tác giả. Kiểm tra: sửa hai test "shows Approved in place of Review when viewerDidAuthor is …" và "shows Approved after approving someone else's pull request and reloading" theo hai scenario của "Nhãn Approved không thay chỗ nút Review".
- [x] 4.2 (14) Xếp check một lần theo thứ tự lỗi, đang chạy, đã qua, bỏ qua, dùng cho cả menu check và tab Summary. Kiểm tra: đổi thứ tự trong test "lists checks with links" thành lint, e2e, test, deploy, và thêm khẳng định cùng thứ tự cho menu check.
- [x] 4.3 (15) Chia menu More actions thành ba nhóm bằng đường kẻ (GitDeck, liên kết, GitHub). Kiểm tra: test mới trong `inspector.test.tsx` cho hai scenario của "Menu More actions chia nhóm".
- [x] 4.4 (15) Truyền `login` vào `Inspector`, nêu `@login` trong ô viết và dialog Merge (hoặc "your GitHub CLI account"), và thêm dòng số check lỗi, đang chạy vào dialog Merge. Kiểm tra: test mới cho các scenario của "Thao tác ghi nêu tài khoản" và "Dialog Merge nêu check chưa qua"; các test trong nhóm `merge` vẫn qua.
- [x] 4.5 (17) Vẽ Merge, Review, số comment ("…"), dòng nhánh và hàng Reviewers ngay từ dữ liệu đã sync, ở trạng thái vô hiệu; dòng nhánh chỉ một dòng, cắt chữ và có tooltip; hàng tác giả có chiều cao tối thiểu 24 px. Kiểm tra: trong test "shows synced PR metadata before the detail request returns and replaces it with live data", Merge có mặt và bị vô hiệu trước khi chi tiết về; test mới cho scenario "Pull request của chính mình"; trong WebKit, toạ độ của tiêu đề, thanh tab, hàng Reviewers và hàng Labels không đổi trước và sau khi chi tiết về.
- [x] 4.6 (20) Thêm nút ẩn hiện panel Assignees vào thanh lọc của project trong `project-board.tsx`, nhớ bằng `localStorage`, và hiện người đang chọn trên nút khi panel ẩn; sửa hai đoạn README về panel Assignees và về chỗ chuyển Board với Timeline (ở sidebar). Kiểm tra: test mới trong `project-board.test.tsx` cho ba scenario của "Ẩn hiện panel Assignees".
- [x] 4.7 (20) Khi panel chi tiết mở, thêm khoảng đệm cuối cho Board bằng độ rộng panel và cuộn card đang mở ra khỏi phần bị che. Kiểm tra: trong WebKit ở 1280 point, click card ở cột cuối thì card hiện đủ bên trái panel; đóng panel thì không còn khoảng trống ở cuối Board.
- [x] 4.8 (21) Chỉ hiện màn hình chào mừng ở danh sách Inbox, và ẩn thanh lọc khi nó hiện. Kiểm tra: test mới trong `src/App.test.tsx` cho hai scenario của "Board và Timeline dùng được khi chưa có repository".

## 5. Sidebar, danh sách và bộ lọc

- [x] 5.1 (11) Trong `layout.tsx`, hiện tổng số item luôn, nhãn số thông báo chưa đọc riêng đứng trước nó, và dấu chấm kèm tooltip khi sidebar thu gọn; sửa đoạn README về số ở sidebar. Kiểm tra: đổi nhãn `N unread` thành `N unread notifications` trong các test Notifications của `src/App.test.tsx`; test mới cho ba scenario của "Sidebar tách tổng số item và số thông báo chưa đọc".
- [x] 5.2 (25) Thêm một hàm trả tên hiển thị của repository (tên ngắn, hoặc `owner/tên` khi trùng), dùng cho sidebar và tiêu đề ở toolbar; khi sidebar thu gọn, hiện hai chữ viết tắt bằng `initials()` có sẵn. Kiểm tra: test mới cho hai scenario của "Phân biệt được các repository ở sidebar"; test "collapses the sidebar to usable icons and keeps focus on the toggle" vẫn qua.
- [x] 5.3 (12) Thêm câu khi trống cho từng view trong `inboxViews` ("Nothing assigned to you", "Nothing opened by you", "No review requests", "No open pull requests", "No open issues") và chỉ để "Inbox zero" cùng gợi ý snooze ở view All. Kiểm tra: test mới trong `src/App.test.tsx` cho hai scenario của "Màn hình trống nói đúng view".
- [x] 5.4 (18) Thêm nút xoá chữ cho ô lọc (`SearchInput`), cho Reset xoá cả chữ lẫn tuỳ chọn mà giữ repository, và tách hai nút "Reset filters", "Show all repositories" ở danh sách trống; sửa đoạn README về thanh lọc. Kiểm tra: test mới cho các scenario của "Xoá chữ lọc và tuỳ chọn lọc" và "Danh sách trống vì đang lọc"; nhãn `Reset filter options` giữ nguyên nên các test Reset hiện có vẫn qua.
- [x] 5.5 (18) Dùng tên view đã lưu làm tiêu đề khi nó đang hiện, và trả lại bộ lọc khi chọn một view Inbox từ view đã lưu; sửa đoạn README về view đã lưu. Kiểm tra: test mới trong nhóm `Saved views` cho các scenario của "Tiêu đề nêu view đã lưu đang mở" và "Rời view đã lưu thì trả lại bộ lọc".
- [x] 5.6 (24) Chỉ hiện thông báo nổi cho lỗi của một repository khi đang ở một trang Settings khác Repositories. Kiểm tra: test mới trong `src/App.test.tsx` cho bốn scenario của "Lỗi sync của một repository không báo hai lần"; test "runs the toolbar sync after a background sync already in progress" vẫn thấy "Repositories synced.".

## 6. Settings

- [x] 6.1 (13) Thêm cờ `danger` cho `FormDialog`, vẽ nút xác nhận như nút "Remove action" đang có, dùng cho gỡ repository và gỡ tài khoản. Kiểm tra: test mới trong `src/App.test.tsx` và `github-account-menu.test.tsx` thấy hai nút có `text-destructive` và không có nền của nút chính.
- [x] 6.2 (22) Cho các công tắc trong Settings › Notifications lưu theo hàng đợi như trong design. Kiểm tra: test mới cho hai scenario của "Công tắc cài đặt không khoá lẫn nhau"; test "saves a switch in Settings and puts it back when saving fails" vẫn qua nguyên văn.
- [x] 6.3 (23) Bỏ trang Settings › T3 Code: xoá `src/features/sessions/session-dialogs.tsx`, phần nối trong `src/App.tsx` và `settings.tsx`, hai hàm trong `src/api.ts` và mock của chúng trong test; sửa câu README về phiên T3 CLI cũ và tên trang "Account settings". Kiểm tra: `rg "t3LinkPrefix|saveT3Link|T3LinkDialog" src` không còn kết quả; test mới thấy danh mục và bảng lệnh không có "T3 Code"; test "opens T3 directly when selecting …" vẫn qua; `git diff --stat` không có file nào trong `src-tauri/`.

## 7. Màu

- [x] 7.1 (26) Cho nền chip trong `src/components/ui/badge.tsx` thành màu pha không trong suốt; trong `pull-diff.tsx`, giảm nền dòng thêm và dòng xoá còn 10%, không trong suốt, và cho số dòng (cả trong `change-diff.tsx`) dùng `subtle-foreground`; cho nhãn đếm của project và chữ gợi ý của `input`, `textarea` dùng `subtle-foreground`. Kiểm tra: trong WebKit ở theme Light, chip trên dòng đang chọn có cùng màu nền như ngoài dòng, và số trên nút More filters đọc được.
- [x] 7.2 (26) Trong `src/lib/theme.ts`, thêm các cặp màu nêu trong design vào `contrastProblems` rồi đổi màu theo bảng trong design. Kiểm tra: test "finds none in the built-in theme …" qua với cả 8 theme sau khi đã đỏ với cặp mới và màu cũ; đổi kỳ vọng `token-comment` thành `subtle-foreground` ở test "derive from the status colors of a built-in theme"; test theme trắng đen vẫn không có cảnh báo.
- [x] 7.3 (26) Gộp cảnh báo của mỗi màu cú pháp thành một dòng với tỉ lệ thấp nhất, và nêu nền pha bằng chữ đọc được. Kiểm tra: test mới trong `theme.test.ts` cho ba scenario của "Cảnh báo tương phản cho theme tuỳ chỉnh".

## 8. Mười điểm nhỏ

- [x] 8.1 Tăng chiều cao dòng chữ trong chip để chân chữ không bị cắt. Kiểm tra: ảnh chụp 2x trong WebKit của chip "Assigned" và "Approved" thấy đủ chân chữ, chiều cao chip vẫn 18 px.
- [x] 8.2 Bỏ "Next week" khỏi `snoozePresets` vào Chủ nhật, và đổi cách hiện thời gian cũ trong `src/lib/format.ts` (tháng từ 60 ngày, năm từ 365 ngày, thêm năm khi khác năm hiện tại). Kiểm tra: ca mới trong `triage.test.ts` cho Chủ nhật và trong `format.test.ts` cho 59, 60, 95, 364, 365 và 412 ngày, và cho ngày của năm trước.
- [x] 8.3 Trên dòng của danh sách, tách tên repository (cắt được) khỏi số (luôn đủ), và thêm tooltip tiêu đề cho dòng và card của Board. Kiểm tra: sửa test "draws its time and repository in the foreground color" và "groups PR metadata together, and g r lists the review requests" theo hai phần tử mới; test mới cho "Số và tiêu đề của item đọc được trên dòng".
- [x] 8.4 Đổi tên cho thống nhất: "Move to inbox" thành "Unarchive", "Back to Inbox" thành "Back", "Projects" thành "Repositories" và "Add your first project" thành "Add your first repository"; sửa hai đoạn README gọi repository là project. Kiểm tra: `rg "Move to inbox|Back to Inbox|first project" src README.md` không còn kết quả; các test đang dùng tên cũ được đổi theo.
- [x] 8.5 Thêm hàm chọn danh từ theo số lượng vào `src/lib/format.ts` và dùng cho số item, số file, số comment, số thay đổi chưa commit và số commit lệch với upstream. Kiểm tra: ca mới trong `format.test.ts`, và test cho hai scenario của "Số đếm đi với danh từ đúng số".
- [x] 8.6 Thêm Notifications (`n`) và Archived (`e`) vào dòng `g` rồi một phím của trang Shortcuts và câu tương ứng trong README; cho nút "N files" cao tối thiểu 24 px và có viền focus. Kiểm tra: test mới cho "Trang Shortcuts nêu đủ phím chuyển view"; trong WebKit, Tab tới nút "N files" thấy viền focus.

## 9. Kiểm tra tích hợp

- [x] 9.1 Chạy `pnpm test --maxWorkers=6` và `pnpm build`, cả hai đều qua.
- [x] 9.2 Trong WebKit với dữ liệu giả, chạy lại các kiểm tra thao tác của bản thử, đi qua Inbox, Board, Timeline và mọi trang Settings ở 1280×800 và 900×600, chụp danh sách và panel ở cả 8 theme. Kiểm tra: không có lỗi trang nào, ảnh khớp spec, bố cục không vỡ.
- [x] 9.3 Chạy `openspec validate fix-ui-audit --strict`, không có lỗi hay cảnh báo.

## Workflow follow-up

- Làm trên một nhánh riêng, rồi squash-merge vào `master` cục bộ theo `AGENTS.md` sau khi nhóm 9 qua.
- Archive change sau khi người dùng đã xem lại.
