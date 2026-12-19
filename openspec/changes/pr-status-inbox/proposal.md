# Proposal

## Why

Sync hiện chỉ lưu tác giả, assignee, label và trạng thái của mỗi item, nên inbox chỉ chia được theo đã đọc / chưa đọc và "của tôi". Với pull request, điều người dùng cần biết trước tiên là: PR nào đang chờ mình review, PR nào của mình bị trả lại, PR nào đã được duyệt, và CI đỏ hay xanh. Hiện phải mở từng PR mới thấy.

## What Changes

- Sync lưu thêm cho pull request: danh sách người được mời review (đọc từ danh sách pulls của REST, không tốn thêm request; query bên dưới ghi lại cho các PR đang mở đã lưu từ trước), kết quả review (`APPROVED`, `CHANGES_REQUESTED`, `REVIEW_REQUIRED`) và kết quả CI gộp của commit cuối (`success`, `failure`, `pending`).
- Kết quả review và CI đọc bằng một GraphQL query cho mỗi repo trong mỗi lần sync (tối đa 100 PR đang mở, mới cập nhật trước), chạy cả khi REST trả 304 vì CI đổi không làm đổi `updated_at` của PR. Query này cần token; không có token thì bỏ qua. Query lỗi không làm hỏng lần sync và không ghi lỗi lên repo. Sync nền vẫn giữ quota như cũ trước khi gọi.
- Kết quả review và CI không làm đổi `updated_at`, nên không làm item thành chưa đọc.
- View **Pull requests** chia PR đang mở thành các nhóm: **Needs your review**, **Returned to you**, **Approved**, **Waiting for review**, **Drafts**, **Other pull requests**. Các view khác giữ nhóm hiện có.
- Thêm view **Review requests** ở sidebar (PR đang mở mà mình được mời review), có số đếm, lệnh trong command palette và phím `g r`. View này cần login của GitHub CLI như **Assigned to me**.
- Mỗi dòng PR đang mở trong danh sách hiện biểu tượng kết quả CI và kết quả review, có nhãn cho trình đọc màn hình. Không biết giá trị thì không hiện gì.

## Capabilities

### New Capabilities

- `pr-status`: GitDeck biết gì về trạng thái của pull request đang mở (người được mời review, kết quả review, kết quả CI), lấy và lưu như thế nào, và inbox dùng chúng ra sao (nhóm trong view Pull requests, view Review requests, biểu tượng trên dòng).

### Modified Capabilities

Không có. Các requirement của `github-sync` (lịch sync nền, ETag, thử lại, giữ quota) giữ nguyên; query trạng thái PR là hành vi mới, nằm trong `pr-status`.

## Impact

- `src-tauri/src/github.rs`: `GitHubItem` / `RemoteItem` thêm `requested_reviewers`; trait `SourceProvider` thêm `pull_statuses` (mặc định không làm gì), `GitHub` cài bằng `GitHub::graphql`.
- `src-tauri/src/db.rs`: `upsert_items` ghi `requested_reviewers`; `sync_repository` gọi `pull_statuses` sau khi các trang đã lưu và ghi kết quả bằng UPDATE riêng theo repo và số PR.
- `src-tauri/migrations/0008_pull_status.sql`: thêm ba cột vào `work_items`.
- `src-tauri/src/model.rs`, `src/api.ts`: `WorkItem` thêm `requestedReviewers`, `reviewDecision`, `checks`; các chỗ test dựng `WorkItem` cập nhật theo.
- `src/features/work-items/triage.ts`, `list.tsx`, `work-item-meta.tsx`: view mới, nhóm của view Pull requests, biểu tượng trên dòng.
- `src/App.tsx`, `src/features/workspace/layout.tsx`, `src/features/settings/settings.tsx`: phím `g r`, xử lý khi chưa có login, danh sách phím tắt.
- README: mô tả view và nhóm mới.
- Không thêm dependency. Test chỉ dùng dữ liệu giả (server HTTP local, fake provider, SQLite tạm, mock API).
