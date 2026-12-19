# Tasks

## 1. Lưu trạng thái pull request

- [x] 1.1 Thêm `src-tauri/migrations/0008_pull_status.sql`: cột `requested_reviewers` (JSON, mặc định `[]`), `review_decision`, `checks` trên `work_items`. Thêm ba field vào `WorkItem` (`src-tauri/src/model.rs`) và vào chỗ test dựng `WorkItem` trong `integrations.rs`. Kiểm tra: test `db::tests` mở cơ sở dữ liệu mới và đọc `dashboard` thành công.
- [x] 1.2 `GitHubItem` / `RemoteItem` thêm `requested_reviewers`; `upsert_items` ghi cột này và không đụng `review_decision`, `checks`. Kiểm tra bằng test: item đọc từ JSON giả của REST có đúng hai login; upsert lại một PR giữ nguyên kết quả review và CI đã lưu.

## 2. Đọc kết quả review và CI

- [x] 2.1 Thêm `PullStatus` và `SourceProvider::pull_statuses` (mặc định trả rỗng); `GitHub` cài bằng một query GraphQL cho 100 PR đang mở mới cập nhật nhất, quy đổi `statusCheckRollup.state` sang `success` / `failure` / `pending`. Kiểm tra bằng test với server giả (`github::tests::pull_statuses_read_reviewers_the_review_decision_and_the_ci_rollup`): `ERROR` → `failure`, `EXPECTED` → `pending`, không có rollup → không có giá trị, team bị bỏ qua, request tới `/graphql`.
- [x] 2.2 `db::sync_repository` gọi `pull_statuses` sau khi ghi `last_synced_at`, chỉ khi có token và sync nền không đang giữ quota; kết quả ghi bằng `save_pull_statuses` (UPDATE theo repo và số PR, không đổi `updated_at`); lỗi của query bị bỏ qua. Kiểm tra bằng test với fake provider (`db::tests::pull_statuses_are_saved_on_every_sync_without_touching_updated_at`): không token thì không gọi; trang rỗng vẫn gọi và `updated_at` không đổi; issue cùng số không bị ghi; sync nền quota thấp không gọi còn sync của người dùng thì gọi; query lỗi thì sync vẫn `Ok`, `sync_error` là NULL và giá trị cũ được giữ.

## 3. Inbox

- [x] 3.1 `WorkItem` trong `src/api.ts` thêm `requestedReviewers`, `reviewDecision`, `checks`; cập nhật `item()` trong `src/App.test.tsx` và `src/features/work-items/triage.test.ts`. Kiểm tra: `npx tsc --noEmit` không báo lỗi.
- [x] 3.2 `triage.ts`: view `reviews` (**Review requests**) trong `inboxViews`, `ItemInfo.reviewRequested`, nhánh `inView`, và sáu nhóm của view `pulls` trong `groupItems`. Kiểm tra bằng test trong `triage.test.ts`: view chỉ nhận PR đang mở có login (không phân biệt hoa thường), không nhận khi không có login hoặc đang snooze; chín PR mẫu rơi đúng sáu nhóm theo thứ tự, pin đứng trước; view khác giữ nhóm cũ.
- [x] 3.3 `PullSignals` trong `work-item-meta.tsx` và dùng nó trên dòng trong `list.tsx`: biểu tượng CI và review có `aria-label`, chỉ cho PR đang mở, màu chữ chính trên dòng đang chọn. `App.tsx` thêm `g r` và trạng thái "Sign in to the GitHub CLI" cho view mới; `layout.tsx` thêm gợi ý đăng nhập; `settings.tsx` thêm phím vào danh sách phím tắt. Kiểm tra bằng test trong `src/App.test.tsx` ("Pull request status"): dòng PR có ảnh mang nhãn "Checks failed" và "Review required", dòng issue không có, và `g` `r` chỉ còn PR được mời review.
- [x] 3.4 Cập nhật README (mục "Use GitDeck", ý 2 và đoạn phím tắt): view **Review requests**, các nhóm của view **Pull requests**, biểu tượng trên dòng, request GraphQL mỗi lần sync, phím `g r`. Kiểm tra: README nêu đủ sáu tên nhóm và phím `r`.

## 4. Kiểm tra tổng

- [x] 4.1 Chạy `cargo test --manifest-path src-tauri/Cargo.toml db::tests`, `… github::tests`, `npx vitest run src/features/work-items/triage.test.ts`, `npx vitest run src/App.test.tsx -t "Pull request status"` và `npx tsc --noEmit`; tất cả qua.
- [x] 4.2 Chạy `openspec validate pr-status-inbox`; qua.

## Workflow follow-up

- Chạy toàn bộ `pnpm test`, `npm run build` và `cargo test` một lần sau khi các change đang làm song song xong.
- Người dùng thử bằng tay trên app thật với tài khoản của họ, nhất là giá trị `reviewDecision` ở repo không bắt buộc review; agent không gọi GitHub thật.
- Archive change sau khi đã merge và người dùng đồng ý.
