# Design

## Context

- Sync chạy trong lệnh Tauri `sync_repositories` (`src-tauri/src/main.rs`). Lệnh này giữ mutex `state.sync` và với từng repo gọi `db::sync_repository`, thử lần lượt các token (gh CLI trước, token đã lưu sau) qua `with_fallback`.
- `db::sync_repository` đi qua từng trang của hai luồng, issues và pull requests (`SourceProvider::page`), và lưu mỗi trang trong một transaction (`save_sync_page`). Rate limit ghi `retry_at` vào `repository_sync_progress`.
- `GitHub::page` (`src-tauri/src/github.rs`):
  - Lần đầu: sort `created asc`.
  - Sync tăng dần: sort `updated desc`, issues có thêm `since = last_synced_at − 2 phút`, pull requests dừng khi gặp item cũ hơn mốc đó.
- `GitHub::get` (REST) và `GitHub::graphql` dùng chung một `reqwest::Client` và gọi thẳng `https://api.github.com`. `graphql` vừa chạy query vừa chạy mutation (`details.rs`: comment, labels, reviewers, ready for review).
- Frontend (`src/App.tsx`): `setInterval` 5 phút gọi `sync(null, true)` khi `!document.hidden`, cộng một lần sync lúc khởi động. Cờ `quiet` cũng được dùng cho sync sau khi thêm repo, nên không thể coi `quiet` là sync nền.
- Test Rust không được gọi GitHub. Trait `SourceProvider` có fake trong `db.rs`.

## Goals / Non-Goals

**Goals:**

- Mỗi hành vi trong spec `github-sync` có test bằng dữ liệu giả.
- Không đổi cấu trúc lớp hiện có: provider, db, command, UI.

**Non-Goals:**

- ETag cho GraphQL: GitHub không hỗ trợ.
- ETag cho trang thứ 2 trở đi, hoặc cho lần sync đầu tiên.
- Cache nội dung trả lời: chỉ lưu ETag, vì 304 nghĩa là trang đã được lưu.
- Gọi `GET /rate_limit`, bộ ngắt quota cho GraphQL hay search, poll theo item, tự `git fetch`.
- Cài đặt cho chu kỳ sync.

## Decisions

### 1. 304 nghĩa là "không có gì mới", không cần lưu body

ETag chỉ được gửi cho trang 1 của sync tăng dần và chỉ được ghi sau khi trang đó đã lưu xong. Vì vậy 304 bảo đảm body hiện tại giống hệt body đã lưu, và provider trả về trang rỗng với `has_next = false`.

Khi bỏ qua sẽ có hành vi sau. Với issues, `since` đổi mỗi lần nên URL khác nhau. GitHub so ETag với body mới: chỉ trùng khi body giống hệt (thường là `[]`), và khi đó thì không có gì mới thật. Kết quả vẫn đúng.

- Phương án khác: lưu body kèm ETag như Orca. Phương án này bị loại vì tốn bộ nhớ và không cần thiết, vì dữ liệu đã nằm trong SQLite.

### 2. ETag đi qua trait `SourceProvider`

- `page(...)` nhận thêm `etag: Option<&str>`.
- `RemotePage` có thêm `etag: Option<String>`.
- `sync_repository` đọc ETag từ bảng `repository_etags (repository_id, stream, etag)` (khoá chính `(repository_id, stream)`, `ON DELETE CASCADE`). Nó ghi ETag mới trong cùng transaction với `save_sync_page`, chỉ khi `page == 1` và repo không phải sync lần đầu.
- Fake provider trong test cập nhật theo.
- Phương án khác: để `GitHub` tự giữ ETag trong bộ nhớ. Phương án này bị loại vì mất khi khởi động lại, và không gắn được với việc trang đã lưu hay chưa.

### 3. Retry nằm trong `GitHub`, áp dụng cho cả `get` và `graphql`

- Gồm một vòng lặp gửi request và hai lần chờ cố định: 250 ms, 1 s.
- Retry khi:
  - status là 502, 503 hoặc 504;
  - hoặc `reqwest::Error::is_connect()`, tức request chưa tới GitHub.
- Không retry khi timeout đọc, vì request có thể đã chạy, và một lần chờ 30 s ×3 thì quá lâu.
- `graphql` chỉ retry khi văn bản query không bắt đầu bằng `mutation`. Đây là một shortcut và sẽ được ghi comment theo dạng `shortcut:`. Nếu sau này có mutation khai báo kiểu khác thì phải đổi sang cờ tường minh.
- Phương án khác: thêm tham số `idempotent` cho `graphql`. Phương án này bị loại vì mọi caller đều đã viết `mutation ...` ở đầu.

### 4. Quota được ghi lại trong `GitHub`, lấy từ header

- Mỗi trả lời REST, kể cả 304 và lỗi, đều có các header `x-ratelimit-limit`, `-remaining`, `-reset`, `-resource`. `GitHub` lưu chúng vào `Mutex<HashMap<String, Quota>>`, với key là token (chuỗi rỗng khi không có token) và chỉ cho resource `core`.
- `SourceProvider` có thêm một method mặc định `quota_reserve_until(token) -> Option<DateTime<Utc>>`. Method này trả về giờ reset khi `remaining < limit / 10` và giờ reset còn ở tương lai. Fake mặc định trả về `None`.
- `sync_repository` nhận thêm `background: bool`. Trước mỗi request trang, nếu chạy nền mà quota chạm mức giữ thì trả lỗi `QuotaReserved { until }`, không ghi `retry_at` và không xoá tiến độ.
- `sync_repositories` nhận `background: Option<bool>` (mặc định `false`). Gặp `QuotaReserved` thì không ghi `sync_error`, bỏ qua repo đó và đi tiếp. Các repo dùng token khác vẫn sync.
- `with_fallback` hiện chỉ dừng ở `RateLimited`. Nó cũng phải dừng ở `QuotaReserved`: chuyển sang token khác ở đây là sai, vì sẽ đẩy sync nền sang tiêu quota của token kia.
- Phương án khác: gọi `GET /rate_limit`. Phương án này bị loại vì tốn thêm request, trong khi header đã có sẵn.

### 5. Lịch sync nền ở frontend: một bộ kiểm tra 30 giây

- Hàm thuần `syncDue({ lastSyncAt, now, focused, hidden })`, đặt trong `src/lib/sync-schedule.ts` và có test:
  - `hidden` → false;
  - `focused` → cách lần trước ít nhất 5 phút;
  - ngược lại → ít nhất 20 phút.
- `App.tsx`:
  - Thay `setInterval` 5 phút bằng một interval 30 giây, cộng các listener `focus` và `visibilitychange`. Mỗi lần kích hoạt, nếu `syncDue(...)` đúng thì chạy sync nền.
  - `lastSyncAt` là một ref, được cập nhật khi bất kỳ lần sync nào kết thúc (trong `finally` của `sync`).
  - Khi khởi động, sync nền ngay một lần như hiện nay.
- `sync(repoId, quiet, background = false)` truyền `background` xuống `api.sync`.
- `focused` lấy từ `document.hasFocus()`.
- Phương án khác: tự đặt lại `setTimeout` theo thời gian còn lại, kiểu GitLens. Phương án này bị loại: phức tạp hơn mà sai lệch tối đa chỉ 30 giây.

### 6. Server giả cho test Rust

- `GitHub` có thêm `api_base` (mặc định `https://api.github.com`) và một constructor `#[cfg(test)]` trỏ vào server local.
- Test dựng server HTTP tối giản bằng `tokio::net::TcpListener`. Server trả các response viết sẵn theo thứ tự và ghi lại header nhận được.
- Dev-dependency `tokio` bật thêm `net` và `rt-multi-thread`. Không thêm crate mới.
- Để test retry không phải chờ thật, thời gian chờ đọc từ một hằng số mà `cfg(test)` đặt bằng 0.

## Risks / Trade-offs

- [GitHub đổi ETag dù body không đổi] → Chỉ mất lợi ích (trả 200 như cũ). Không sai dữ liệu.
- [Quota lưu trong bộ nhớ, theo token] → Sau khi khởi động lại thì chưa biết quota, nên request đầu tiên luôn chạy. Spec chấp nhận điều này (scenario "Chưa biết quota").
- [Nhận diện mutation bằng tiền tố văn bản] → Ghi comment `shortcut:`. Test mutation không retry bảo vệ hành vi này.
- [`document.hasFocus()` trong webview Tauri có thể khác trình duyệt] → Thử bằng tay trên macOS. Nếu sai thì sync chỉ rơi về chu kỳ 20 phút, không mất dữ liệu.
- [Sync nền dừng vì quota mà người dùng không thấy] → Đây là chủ đích. ⌘R vẫn chạy và sẽ báo rate limit thật nếu có.

## Migration Plan

- Thêm migration `0006_sync_etags.sql` với bảng mới. Không đổi bảng cũ.
- Rollback: bỏ qua bảng mới. Code cũ không đọc bảng này.
