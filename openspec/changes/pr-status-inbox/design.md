# Design

## Context

- `db::sync_repository` đi qua các trang của hai luồng (issues, pull requests) bằng `SourceProvider::page` rồi ghi `last_synced_at`. Trang pull requests đọc từ REST `GET /repos/{slug}/pulls`, vốn đã trả `requested_reviewers` nhưng không trả kết quả review và kết quả CI.
- Sync tăng dần chỉ nhận PR đã đổi kể từ lần trước, và trang đầu trả 304 khi không có gì đổi. Kết quả CI đổi mà không làm đổi `updated_at` của PR.
- `upsert_items` ghi đè mọi cột nó liệt kê, có điều kiện `excluded.updated_at >= work_items.updated_at`. "Chưa đọc" được tính từ `updated_at` so với `seen_at`.
- `GitHub::graphql` cần token; GraphQL không có truy cập ẩn danh. Quota GraphQL tách khỏi quota REST (`core`) mà `quota_reserve_until` theo dõi.
- `info.mine` ở frontend so tác giả với login của GitHub CLI.

## Goals / Non-Goals

**Goals:**

- Một request GraphQL cho mỗi repo trong mỗi lần sync, không request theo từng PR.
- Trait `SourceProvider` chỉ thêm một method có cài đặt mặc định, để các fake hiện có không phải đổi.

**Non-Goals:**

- Trạng thái của PR đã đóng hoặc đã merge, và của PR đang mở nằm ngoài 100 PR mới cập nhật nhất.
- Team được mời review.
- Danh sách từng check trên dòng (đã có trong detail panel).
- Bỏ qua request khi repo không có PR đang mở, hoặc cài đặt bật tắt.

## Decisions

### 1. Method `pull_statuses` trên `SourceProvider`, gọi sau khi sync đã ghi xong

`pull_statuses(repo, token) -> Vec<PullStatus>` có cài đặt mặc định trả danh sách rỗng. `sync_repository` gọi nó sau transaction ghi `last_synced_at`, nên lỗi của nó không ảnh hưởng tiến độ sync: kết quả `Err` bị bỏ qua, lần sync vẫn trả `Ok`.

- Điều kiện gọi: có token, và nếu là sync nền thì `quota_reserve_until(token)` phải là `None`. Khi đang giữ quota, GitDeck bỏ qua request thay vì trả `QuotaReserved`, vì các trang đã lưu xong và lần sync đã thành công.
- Phương án khác: gộp vào `page` của luồng pull requests. Bị loại vì trang 304 không có item nào để gắn trạng thái, và lỗi của GraphQL sẽ thành lỗi của trang.

### 2. Ghi bằng UPDATE riêng, không qua `upsert_items`

`save_pull_statuses` chạy `UPDATE work_items SET review_decision, checks, requested_reviewers WHERE repository_id AND kind = 'pull_request' AND number`. Nó không đụng `updated_at`, nên không làm item thành chưa đọc và không đưa item đã archive trở lại. `upsert_items` không liệt kê `review_decision` và `checks`, nên một trang REST về sau không xoá chúng.

### 3. Người được mời review có hai nguồn

`upsert_items` ghi `requested_reviewers` từ trang REST (đúng yêu cầu ban đầu, và dùng được cả khi không có token). Query GraphQL cũng đọc `reviewRequests` và ghi lại cột này cho PR đang mở.

- Lý do: sync tăng dần không đọc lại PR chưa đổi, nên các PR đã lưu trước migration sẽ có danh sách rỗng cho tới khi chúng đổi. Đó lại chính là các PR đang chờ review lâu nhất. Đọc thêm `reviewRequests` trong cùng query lấp chỗ trống này ngay lần sync đầu sau khi nâng cấp, không tốn thêm request.
- Phương án khác: migration đặt `last_synced_at = NULL` để sync lại từ đầu. Bị loại vì tải lại toàn bộ lịch sử của mọi repo.

### 4. Quy đổi kết quả CI

`statusCheckRollup.state` của commit cuối: `SUCCESS` → `success`; `FAILURE`, `ERROR` → `failure`; `PENDING`, `EXPECTED` → `pending`; không có → NULL. Ba giá trị này trùng với `Check.state` mà detail panel đang dùng.

### 5. Nhóm của view Pull requests là một nhánh riêng trong `groupItems`

`groupItems` trả sớm cho view `pulls` với sáu nhóm; các view khác đi tiếp đoạn mã cũ. `ItemInfo` chỉ thêm `reviewRequested` (đang mở và login nằm trong `requestedReviewers`); view **Review requests** và nhóm **Needs your review** dùng chung field này.

### 6. Biểu tượng trên dòng

`PullSignals` trong `work-item-meta.tsx` vẽ tối đa hai biểu tượng lucide cho PR đang mở: CI (`CircleCheck`, `CircleX`, `Clock`, giống detail panel) và review (`ThumbsUp`, `FileDiff`, `Eye`), màu `text-success`, `text-destructive`, `text-warning`. Trên dòng đang chọn chúng vẽ bằng màu chữ chính theo `ui-conventions`; hình dạng vẫn phân biệt được trạng thái.

## Risks / Trade-offs

- [GitHub có thể trả `reviewDecision` là null ở repo không bắt buộc review] → PR của mình khi đó nằm ở **Waiting for review** dù đã có người approve, và dòng không có biểu tượng review. Chưa kiểm được với GitHub thật; nếu đúng, cần suy ra từ `latestReviews`.
- [Mỗi lần sync tốn thêm một request GraphQL cho mỗi repo, kể cả repo không có gì đổi] → khoảng 2 điểm quota GraphQL mỗi request; 20 repo sync 5 phút một lần dùng chưa tới 10% của 5000 điểm mỗi giờ. Quota này tách khỏi quota REST.
- [Repo có hơn 100 PR đang mở] → các PR cũ hơn giữ giá trị đã lưu (hoặc chưa biết). Có ghi chú `shortcut:` trong mã.
- [Lỗi của query bị bỏ qua, người dùng không thấy] → trạng thái chỉ cũ đi tới lần sync sau; lỗi mạng hay token thật sự đã hiện qua lỗi của các trang REST.
- [PR đã đóng giữ giá trị cuối cùng] → giao diện chỉ dùng các giá trị này cho PR đang mở.

## Migration Plan

`0008_pull_status.sql` thêm ba cột có giá trị mặc định, không đổi dữ liệu cũ. Sau khi nâng cấp, lần sync đầu tiên có token điền trạng thái cho các PR đang mở. Quay lại bản cũ: các cột thừa không ảnh hưởng mã cũ, nhưng sqlx sẽ báo migration lạ khi mở cơ sở dữ liệu, như mọi migration khác của dự án.
