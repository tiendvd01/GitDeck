# Design

## Context

- Bản xem trong panel đọc live qua `details::item` (`src-tauri/src/details.rs`), giữ trong hook `useItemDetails` của `Inspector` (`src/features/work-items/inspector.tsx`). `App.tsx` không có dữ liệu này.
- Các thao tác ghi có sẵn (`mark_ready`, `set_label`, …) đi theo một đường: mutation GraphQL trong `details.rs`, lệnh Tauri mỏng trong `main.rs`, hàm trong `api`, rồi `act()` của `Inspector` gọi, báo `onNotice` và tải lại bản xem.
- Bảng lệnh nằm ở `App.tsx` (mảng `commands`). Lệnh Snooze mở một thứ bên trong `Inspector` qua state `snoozeOpen` của `App` truyền xuống.
- `GitHub::graphql` không thử lại query bắt đầu bằng `mutation`.
- Dialog của app (`DialogContent`) là modal: phần ngoài dialog không nhận chuột, kể cả thông báo nổi ở góc.

## Goals / Non-Goals

**Goals:**

- Mỗi thao tác mới đi đúng đường của các thao tác ghi có sẵn.
- `App.tsx` chỉ thêm vài dòng: ba agent khác cùng sửa file này.

**Non-Goals:**

- Đọc luật bảo vệ nhánh (review bắt buộc, check bắt buộc) để tắt Merge trước. GitHub từ chối thì lỗi hiện trong dialog.
- Sửa commit message khi merge, auto-merge, merge queue, xoá nhánh sau merge.
- Nội dung kèm theo khi Approve; lý do khi đóng issue (completed / not planned).
- Review comment theo dòng code.
- Gắn merge vào đúng commit đang xem (`expectedHeadOid`).

## Decisions

### 1. Rust trả sẵn điều UI cần, không trả nguyên quyền

`PullDetails` thêm `mergeable` (nguyên giá trị của GitHub), `mergeMethods` (các phương thức repo cho phép, theo thứ tự MERGE, SQUASH, REBASE), `canMerge` (`viewerPermission` là ADMIN, MAINTAIN hoặc WRITE) và `viewerDidAuthor`.

- Phương án khác: trả `viewerPermission` và ba cờ `…Allowed` rồi để frontend tính. Bị loại vì frontend chỉ cần hai câu trả lời (merge được không, bằng cách nào), và quy tắc quyền nằm một chỗ có test Rust.
- `viewerCanUpdate` không dùng: nó đúng với tác giả pull request dù người đó không có quyền ghi, nên không nói được ai merge được.

### 2. Ba hàm ghi, ba lệnh

`merge(id, method)`, `review(id, event, body)`, `set_open(id, kind, open)`. `set_open` chọn một trong bốn mutation theo `kind` (`issue` / `pull_request`) và `open`, giống `set_label(…, on)` chọn add hoặc remove.

- Phương án khác: bốn lệnh close/reopen riêng. Bị loại vì chỉ khác nhau tên mutation.

### 3. Dialog cho Merge và Request changes, lỗi hiện trong dialog

Cả hai dùng `FormDialog` có sẵn. Lỗi từ GitHub đưa vào prop `error` của dialog thay vì `onNotice`, vì thông báo nổi nằm ngoài modal nên không bấm tắt được, và dialog ở lại để người dùng thử lại mà không mất nội dung đã viết. `FormDialog` thêm prop `busyLabel` (mặc định "Saving…") để nút ghi "Merging…" / "Sending…".

Approve, Close, Reopen chạy ngay, không dialog: Approve không có nội dung, Close hoàn tác được bằng Reopen.

### 4. Vị trí control trong panel

- Merge: nút ở hàng thao tác của header, cùng chỗ với "Ready for review" (hai nút không bao giờ cùng hiện: draft thì Ready, open thì Merge).
- Approve / Request changes: menu "Review" ở cùng hàng, theo mẫu menu "Check out".
- Close / Reopen: mục trong menu More actions.
- Hàng thao tác được phép xuống dòng, vì ở độ rộng nhỏ nhất của panel (360 point) các nút không còn vừa một hàng.
- Lý do Merge bị tắt là một dòng chữ ngay dưới hàng thao tác. `title` trên nút bị tắt không hiện được vì nút bị tắt không nhận chuột.

### 5. Bảng lệnh: panel báo danh sách lệnh lên

`Inspector` nhận prop `onCommands` và báo lên mảng `Command` (id, tên, hàm chạy) của các thao tác đang dùng được, mỗi khi bản xem hoặc trạng thái bận đổi; `App` giữ mảng đó trong một state và nối vào `commands`. Hàm chạy là closure trong `Inspector` nên Merge từ bảng lệnh mở đúng dialog của nút Merge. Giống `snoozeOpen`, chi tiết của item không rời `Inspector`; khác ở chiều: Snooze thì `App` đã biết lệnh có dùng được không, còn ở đây chỉ `Inspector` biết.

- Phương án khác: thêm state "lệnh đang chờ" ở `App` truyền xuống như `snoozeOpen`. Vẫn cần một prop báo lên để biết lệnh nào dùng được, nên tốn ba prop thay vì một.
- Khi `Inspector` rời DOM, nó xoá danh sách của mình, nhưng chỉ khi danh sách hiện tại vẫn là của nó: lúc cửa sổ đổi giữa bố cục rộng và hẹp, panel cũ còn chạy animation thoát trong khi panel mới đã báo danh sách.

### 6. Dòng trong list: sync repo của item

Sau merge, review, close, reopen, `Inspector` gọi `onChanged`; `App` gọi `sync(repositoryId, true)` có sẵn khi item là item đã sync. Một lần sync tăng dần cho một repo tốn 2 request REST.

- Các thao tác ghi cũ (label, assignee, comment) giữ nguyên, không sync: đổi hành vi của chúng nằm ngoài thay đổi này.

## Risks / Trade-offs

- [REST của GitHub có thể trễ vài giây so với mutation GraphQL, lần sync ngay sau đó chưa thấy trạng thái mới] → Dòng trong list đúng lại ở lần sync nền kế tiếp (tối đa 5 phút). README nói rõ.
- [Đang có một lần sync khác chạy thì lần sync sau thao tác bị bỏ qua] → Như trên.
- [Người dùng merge khi có commit mới vừa đẩy lên mà bản xem chưa tải lại] → Chấp nhận, như nút Merge trên một trang GitHub mở sẵn. Nâng cấp khi cần: gửi kèm `expectedHeadOid`.
- [GitHub từ chối vì luật bảo vệ nhánh] → Lỗi của GitHub hiện nguyên văn trong dialog, kèm tiền tố "GitHub:".
- [Tài khoản có quyền triage đóng được issue, người không có quyền thì không] → Close / Reopen không lọc theo quyền; GitHub từ chối thì thông báo lỗi, giống label và assignee hiện nay.
