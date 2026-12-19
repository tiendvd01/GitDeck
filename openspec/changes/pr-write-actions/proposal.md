# Proposal

## Why

Panel chi tiết đã sửa được label, assignee, reviewer và viết comment, nhưng ba việc kết thúc một lượt xử lý (merge, review, đóng) vẫn phải mở GitHub. Người dùng đọc xong một pull request trong GitDeck rồi lại phải sang trình duyệt để approve hay merge nó.

## What Changes

- Pull request đang mở, không phải draft, có nút **Merge**. Phương thức merge chọn trong số repo cho phép (merge commit, squash, rebase). Merge luôn hỏi xác nhận trong một dialog nêu pull request, nhánh base và phương thức; chưa xác nhận thì không gửi gì.
- Merge bị tắt kèm lý do đọc được khi pull request có conflict hoặc tài khoản không có quyền ghi vào repo.
- Pull request của người khác có **Approve** và **Request changes** (bắt buộc có nội dung). Pull request của chính mình không có hai nút này vì GitHub từ chối.
- Issue và pull request có **Close** khi đang mở và **Reopen** khi đã đóng. Pull request đã merge không có cả hai.
- Sau khi thao tác thành công, bản xem tải lại, và repo của item (nếu đã sync) được sync để dòng trong list theo kịp.
- Bảng lệnh (⌘K) liệt kê các thao tác đang dùng được trên item có bản xem đã tải. Merge từ bảng lệnh đi qua cùng dialog xác nhận.
- Đầu vào được kiểm tra ở backend trước khi gửi: id rỗng hoặc sai dạng, phương thức merge lạ, Request changes không có nội dung.

## Capabilities

### New Capabilities

- `item-actions`: Các thao tác từ panel chi tiết làm thay đổi trạng thái của issue hoặc pull request trên GitHub: merge, review (approve, request changes), close và reopen; khi nào mỗi thao tác hiện ra, khi nào bị tắt, và điều gì xảy ra sau khi thao tác xong.

### Modified Capabilities

- `app-commands`: requirement "Lệnh có trong bảng" nhắc thêm các thao tác GitHub của item; requirement mới "Thao tác GitHub của item trong bảng lệnh" quy định các lệnh merge, approve, request changes, close và reopen cho item có bản xem đã tải.

## Impact

- `src-tauri/src/details.rs`: query chi tiết đọc thêm `mergeable`, `viewerDidAuthor`, `viewerPermission` và ba cờ phương thức merge của repo; thêm các mutation `mergePullRequest`, `addPullRequestReview`, `closeIssue`, `reopenIssue`, `closePullRequest`, `reopenPullRequest`. Mutation không được thử lại (quy tắc có sẵn trong `GitHub::graphql`).
- `src-tauri/src/main.rs`: ba lệnh Tauri mới `merge_pull`, `review_pull`, `set_open`.
- `src/api.ts`: `api.mergePull`, `api.reviewPull`, `api.setOpen`; `PullDetails` thêm `mergeable`, `mergeMethods`, `canMerge`, `viewerDidAuthor`.
- `src/features/work-items/inspector.tsx`: nút Merge, menu Review, mục Close/Reopen trong menu More actions, hai dialog (xác nhận merge, nội dung request changes), báo danh sách lệnh lên cho bảng lệnh.
- `src/App.tsx`: nhận danh sách lệnh từ panel và sync repo sau thao tác.
- `src/components/shared/form-dialog.tsx`: thêm `busyLabel` để nút gửi ghi đúng việc đang làm ("Merging…").
- README mục 3 của "Use GitDeck".
- Test chỉ dùng dữ liệu giả: fake transport GraphQL ở Rust, mock `@/api` ở frontend. Không gọi GitHub thật.
- Không thêm dependency.
