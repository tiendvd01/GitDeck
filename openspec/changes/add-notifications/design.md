# Design

## Context

- Sync chạy theo lệnh từ frontend (`src/App.tsx` gọi `sync_repositories`), nên khi cửa sổ ẩn thì không có gì chạy. Thông báo cần một vòng lặp ở phía Rust, sống độc lập với cửa sổ.
- GitHub có endpoint REST `GET /notifications?participating=true`:
  - Mặc định chỉ trả thread chưa đọc trên GitHub.
  - Mỗi thread có `id`, `reason`, `updated_at`, `subject { title, url, latest_comment_url, type }`, `repository { full_name }`.
  - Trả lời có `Last-Modified` và `X-Poll-Interval` (giây). Gửi `If-Modified-Since` thì nhận 304 không có body, không tính quota.
  - `reason` gắn với thread và không đổi theo từng comment, nên "comment mới" phải nhận ra bằng `latest_comment_url` đổi.
  - Token fine-grained lưu theo repo không đọc được endpoint này; chỉ token của GitHub CLI đọc được.
- `GitHub::get` (`src-tauri/src/github.rs`) đã có sẵn retry, đọc quota và đổi mã lỗi thành câu báo lỗi, nhưng chỉ biết `If-None-Match`/ETag.
- Trạng thái đã đọc của item nằm ở `item_triage.seen_at` (bằng `updated_at` của item lúc mở). Timestamp lưu dạng text so sánh được (`db::timestamp`).
- `tauri-plugin-notification` 2.8.1 (bản cài được): từ 2.6.0, bấm thông báo trên desktop được báo về `Notification::on_action` phía Rust với `actionId = tap` kèm dữ liệu `extra` của thông báo. Trên desktop, `request_permission` luôn trả `Granted` và không hiện hộp hỏi.

## Goals / Non-Goals

**Goals:**

- Mọi quy tắc trong spec `notifications` nằm trong hàm thuần hoặc hàm chỉ đụng SQLite, test được bằng dữ liệu giả.
- Vòng hỏi không bao giờ làm hiện lỗi cho người dùng.
- Không thêm gói npm: gửi thông báo và nhận cú bấm đều ở Rust.

**Non-Goals:**

- Đánh dấu thread đã đọc trên GitHub.
- Thread của repo chưa kết nối, thread không phải issue hay pull request.
- Đọc quá trang đầu (50 thread) của danh sách thông báo.
- Dọn các thread cũ trong bảng.
- Tự mở app khi đăng nhập máy.

## Decisions

### 1. Vòng hỏi là một task tokio khởi động trong `setup`

- Mỗi vòng: đọc cài đặt, lấy token GitHub CLI, gọi GitHub, xử lý, rồi ngủ `max(60 s, X-Poll-Interval)`.
- Công tắc chung tắt hoặc không có token thì bỏ qua vòng đó và ngủ 60 s.
- Mọi lỗi (mạng, rate limit, 401, SQLite) bị nuốt ở vòng lặp; vòng sau thử lại. Riêng rate limit thì ngủ tới giờ GitHub cho phép gọi lại.
- Phương án khác: để frontend gọi một lệnh theo `setInterval`. Bị loại vì webview của cửa sổ ẩn bị hãm timer, và spec yêu cầu chạy bất kể trạng thái cửa sổ.

### 2. Đọc thông báo dùng chung đường với `get`

- Tách phần thân của `GitHub::get` thành một hàm trong nhận điều kiện dạng `(tên header, giá trị)` và trả về body cùng toàn bộ header. `get` gọi hàm đó với `If-None-Match` và trả đúng bộ ba như cũ, nên các chỗ gọi cũ không đổi.
- `GitHub::notifications(token, since)` gọi hàm đó với `If-Modified-Since`, đọc `last-modified` và `x-poll-interval` (thiếu thì coi là 60).
- 304 cho `threads = None`.
- Chỉ đọc trang đầu, `per_page=50`: danh sách xếp theo thời gian cập nhật giảm dần, nên thread mới luôn ở trang đầu. Ghi comment `shortcut:`.
- Phương án khác: viết một hàm gửi request riêng. Bị loại vì lặp lại retry, quota và câu báo lỗi.

### 3. Quy tắc sự kiện là hàm thuần trong `notifications.rs`

- Đầu vào: trang thread, các thread đã biết (lý do và `latest_comment_url` đã lưu), các repo đã kết nối, cài đặt, và cờ "lần đầu".
- Với thread mới: lý do `mention`/`team_mention` → `mention`; `assign` → `assign`; `review_requested` → `review_requested`; lý do khác → `comment`.
- Với thread đã biết: lý do đổi sang một trong ba loại trên → loại đó; nếu không, `latest_comment_url` khác lần trước → `comment`; nếu không thì không có sự kiện.
- Loại bị tắt trong cài đặt, hoặc lần hỏi đầu tiên: thread vẫn được lưu nhưng không có sự kiện.
- Số của item lấy từ đoạn cuối của `subject.url`; loại lấy từ `subject.type`.

### 4. Hai bảng trong `0007_notifications.sql`

- `notification_threads`: `thread_id` (khoá chính), `repo` (slug chữ thường), `kind`, `number`, `title`, `reason`, `updated_at`, `latest_comment_url`, `event` (loại sự kiện gần nhất, NULL khi chưa có), `raised_at`. `updated_at` chỉ đổi khi có sự kiện mới, nên nó luôn là giờ GitHub của sự kiện đang hiện; thread đổi mà không sinh sự kiện (ví dụ issue bị đóng) không làm nó nhảy.
- `notification_settings`: đúng một dòng (`id = 1`), giữ các công tắc và trạng thái của vòng hỏi (`last_modified`, `polled_at`). "Lần đầu" là khi `polled_at` còn NULL. Bật lại công tắc chung thì xoá hai mốc này, để các thay đổi trong lúc tắt không đổ ra thành một loạt thông báo cũ.
- Lưu thread, sự kiện và mốc mới trong cùng một transaction. Nếu lưu hỏng thì mốc cũ còn nguyên và lần sau GitHub trả lại cùng trang.
- Phương án khác: thêm cột vào `integration_settings`. Bị loại vì bảng đó có khoá là id của integration và một cột bắt buộc dành cho T3.

### 5. `Dashboard` mang danh sách thread đã báo, khớp với item bằng URL

- Mỗi phần tử có `url`, `repo`, `number`, `title`, `event`, `updatedAt`, xếp theo `raised_at` giảm dần.
- `url` ghép từ `web_url` của repo đã kết nối (đúng chữ hoa thường của GitHub) với `/issues/N` hoặc `/pull/N`, nên trùng với `url` của item đã sync. Thread của repo đã gỡ khỏi GitDeck tự rơi khỏi danh sách nhờ phép join.
- Frontend chỉ coi sự kiện là còn hiệu lực khi item chưa đọc và `updatedAt` của thread lớn hơn `seenAt`. Nhờ vậy sau khi đã đọc, một thay đổi không liên quan (thêm label, push commit) không làm "Mentioned" hiện lại.
- Phương án khác: xoá sự kiện khi item được đánh dấu đã đọc. Bị loại vì phải sửa `update_triage`, nơi archive cũng đánh dấu đã đọc.

### 6. Sau khi có sự kiện: báo, sync, rồi phát event

- Gửi thông báo trước, vì nhanh và không phụ thuộc sync.
- Tách thân của lệnh `sync_repositories` thành hàm nhận `&AppState`; vòng hỏi gọi hàm đó cho từng repo có sự kiện với `background = true`, nên vẫn tuân theo quy định giữ quota.
- Phát event Tauri `notified` (không có payload). Frontend nghe và nạp lại dashboard.

### 7. Bấm thông báo: đường `on_action` của plugin

- Thông báo của một sự kiện mang `extra.url` là URL html của item. Thông báo gộp không mang URL.
- `on_action` đăng ký trong `setup`, trước khi vòng hỏi chạy (plugin chỉ báo cú bấm của thông báo hiện ra sau khi đã có handler).
- Handler hiện cửa sổ, bỏ thu nhỏ, đưa focus về, rồi phát event `open-item` với payload là URL. Frontend giữ URL đó tối đa 30 giây và mở item ngay khi nó có trong dashboard.
- Không cần phương án dự phòng "mở item vừa báo khi cửa sổ có focus lại", vì bản plugin cài được có báo cú bấm trên desktop.

### 8. Số trên biểu tượng app đặt từ frontend

- Frontend đã có đủ dữ liệu để đếm (item, trạng thái đọc, sự kiện), nên nó gọi lệnh `set_badge` mỗi khi số đổi. Lệnh gọi `set_badge_count` trên cửa sổ chính; 0 thì xoá.
- Chỉ đếm item đang mở, giống số chưa đọc ở sidebar: bộ lọc mặc định của danh sách ẩn item đã đóng, nên đếm cả chúng sẽ để lại một con số mà người dùng không tìm thấy item tương ứng.
- Phương án khác: đếm ở Rust. Bị loại vì phải chép lại quy tắc chưa đọc, snooze và archive đang nằm ở `triage.ts`.

## Risks / Trade-offs

- [Không thử được với trung tâm thông báo thật và GitHub thật trong test] → Quy tắc nằm trong hàm thuần và test bằng server giả cùng SQLite tạm. Người dùng thử bằng tay trên app thật.
- [macOS ở chế độ dev gửi thông báo dưới tên Terminal, bấm vào không về GitDeck] → Chỉ ảnh hưởng `tauri dev`; bản đóng gói dùng identifier của app.
- [Windows chỉ báo cú bấm khi toast còn trên màn hình] → Bấm trong Action Center chỉ mở app; item vẫn nằm trong nhóm Needs you.
- [Thread mới có lý do khác ba loại chính (ví dụ `state_change`) được gọi là "New comment"] → Chấp nhận: đây vẫn là hoạt động mới trên việc người dùng có tham gia.
- [Hơn 50 thread chưa đọc] → Thread quá trang đầu không được ghi nhận cho tới khi nó có hoạt động mới và nổi lên đầu.
- [`updated_at` của thread trễ hơn `updated_at` của item vài giây] → Sau khi đã đọc, một thay đổi không liên quan có thể làm lý do sự kiện hiện lại một lần. Không mất dữ liệu.
- [Bảng thread lớn dần] → Mỗi thread một dòng nhỏ, chỉ gồm thread người dùng có tham gia trong repo đã kết nối.

## Migration Plan

- Thêm migration `0007_notifications.sql` với hai bảng mới. Không đổi bảng cũ.
- Rollback: bỏ qua hai bảng mới. Code cũ không đọc chúng.
