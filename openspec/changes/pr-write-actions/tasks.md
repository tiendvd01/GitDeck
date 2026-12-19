# Tasks

## 1. Backend: đọc thêm và ghi

- [x] 1.1 `details.rs`: query chi tiết đọc thêm `mergeable`, `viewerDidAuthor` của pull request và `viewerPermission`, `mergeCommitAllowed`, `squashMergeAllowed`, `rebaseMergeAllowed` của repo; `PullDetails` thêm `mergeable`, `merge_methods`, `can_merge`, `viewer_did_author`. Thêm các trường đó vào `fixtures/fake_pull.json`. Kiểm tra: test `a_pull_request_reads_into_the_preview_shape` khẳng định bốn trường mới, gồm cả việc phương thức repo không cho phép bị loại; test `merging_needs_write_access` khẳng định `can_merge` theo từng mức quyền.
- [x] 1.2 `details.rs`: thêm `merge`, `review`, `set_open` kèm kiểm tra đầu vào (id, phương thức merge, loại review, nội dung request changes, loại item). Kiểm tra: test `merge_review_close_and_reopen_send_the_right_mutations_and_reject_bad_input` (đặt cạnh test của các thao tác ghi cũ, cùng fake transport) khẳng định tên và biến của sáu mutation mới, và mỗi đầu vào sai bị từ chối mà fake transport không nhận thêm lời gọi nào.
- [x] 1.3 `main.rs`: lệnh `merge_pull`, `review_pull`, `set_open`, đăng ký trong `generate_handler!`. Kiểm tra: `cargo check` không báo lỗi ở các lệnh mới.

## 2. Frontend: panel chi tiết

- [x] 2.1 `api.ts`: `api.mergePull`, `api.reviewPull`, `api.setOpen`, kiểu `MergeMethod`, bốn trường mới của `PullDetails`; thêm các trường đó vào `src/test/fixtures.ts`. Kiểm tra: `npx tsc --noEmit` không báo lỗi ở các file của thay đổi này.
- [x] 2.2 `form-dialog.tsx`: prop `busyLabel` (mặc định "Saving…"). Kiểm tra: test merge thấy nút gửi có tên "Merge".
- [x] 2.3 `inspector.tsx`: nút Merge, dòng lý do khi bị tắt, dialog xác nhận có chọn phương thức. Kiểm tra bằng test trong `inspector.test.tsx`: Cancel thì `api.mergePull` không được gọi; xác nhận squash thì gọi đúng id và `SQUASH`, bản xem tải lại; conflict và thiếu quyền ghi thì nút tắt kèm dòng lý do; draft thì không có nút.
- [x] 2.4 `inspector.tsx`: menu Review (Approve, Request changes…) và dialog nội dung. Kiểm tra bằng test: pull request của chính mình không có menu; Approve gọi `api.reviewPull(id, 'APPROVE')`; request changes rỗng không gọi gì và hiện lỗi, có nội dung thì gọi kèm nội dung.
- [x] 2.5 `inspector.tsx`: Close / Reopen trong menu More actions. Kiểm tra bằng test: issue mở có Close, pull request đóng có Reopen, pull request đã merge không có cả hai; Close gọi `api.setOpen(id, kind, false)`.
- [x] 2.6 `inspector.tsx`: sau thao tác thành công gọi `onChanged`; lỗi của dialog ở lại trong dialog. Kiểm tra bằng test: `onChanged` được gọi sau merge; GitHub từ chối thì dialog còn mở và hiện lỗi.

## 3. Bảng lệnh và sync

- [x] 3.1 `inspector.tsx` báo danh sách lệnh qua `onCommands`; `App.tsx` giữ và nối vào `commands`, truyền `onChanged` gọi `sync(repositoryId, true)`. Kiểm tra bằng test: `inspector.test.tsx` khẳng định danh sách lệnh theo trạng thái và lệnh merge mở dialog; `App.test.tsx` khẳng định bảng lệnh có "Close issue" khi panel hiện một issue mở và không có khi panel đóng.

## 4. Tài liệu và kiểm tra tổng

- [x] 4.1 README mục 3 của "Use GitDeck": mô tả Merge, Review, Close / Reopen, xác nhận merge, sync sau thao tác và các lệnh trong bảng lệnh. Kiểm tra: đoạn văn khớp với tên nút trong panel.
- [x] 4.2 Chạy `npx vitest run src/features/work-items/inspector.test.tsx`, `cargo test --manifest-path src-tauri/Cargo.toml details` và `openspec validate pr-write-actions`. Kiểm tra: cả ba qua.

## Workflow follow-up

- Chạy toàn bộ `pnpm test` và `cargo test` một lần sau khi các agent khác xong.
- Archive thay đổi sau khi được duyệt.
