# Proposal

## Why

Inbox chỉ có các view cố định ở sidebar. Bộ lọc người dùng tự đặt (chữ ở ô lọc, status, label, assignee, repository chọn ở sidebar) mất khi khởi động lại app, nên một bộ lọc hay dùng phải đặt lại từng lần.

## What Changes

- Menu của nút lọc có mục "Save as view…": lưu view Inbox đang mở, chữ ở ô lọc, các bộ lọc trong menu và repository đang chọn dưới một cái tên. Mục này bấm được khi đang có chữ lọc, một bộ lọc trong menu hoặc một repository.
- Tên để trống hoặc trùng tên đã có (không phân biệt hoa thường) bị từ chối, kèm câu nói người dùng cần làm gì.
- Sidebar có mục "Saved" giữa Inbox và mục GitHub project, chỉ hiện khi có ít nhất một view đã lưu. Mỗi view một dòng, kèm số item mà view đó liệt kê.
- Chọn một view đã lưu sẽ chuyển sang danh sách và đặt lại view, chữ lọc, bộ lọc và repository của nó. Dòng đó được đánh dấu đang chọn cho tới khi người dùng đổi một trong các thứ đó.
- Mỗi view đã lưu đổi tên và xoá được bằng hai nút trên dòng, hiện khi rê chuột hoặc khi focus bằng bàn phím. Xoá có thông báo kèm nút Undo.
- View đã lưu nằm trên máy này (localStorage), repository được nhớ theo slug. View có repository không còn kết nối vẫn áp các bộ lọc còn lại.
- Bảng lệnh có thêm: "Go to <tên>" cho từng view đã lưu, "Save current filters as view…" khi lưu được, "Delete saved view <tên>" cho view đang chọn.
- README mô tả view đã lưu.

Không làm trong change này: đồng bộ view đã lưu giữa các máy, sắp xếp lại thứ tự, cập nhật bộ lọc của một view đã lưu (xoá rồi lưu lại), phím tắt riêng cho view đã lưu.

## Capabilities

### New Capabilities

- `saved-views`: lưu bộ lọc đang dùng của Inbox thành view có tên, liệt kê ở sidebar, chọn lại, đổi tên, xoá, và cách dữ liệu đã lưu được đọc lại.

### Modified Capabilities

- `app-commands`: requirement "Lệnh có trong bảng" thêm ba lệnh của view đã lưu.

## Impact

- Frontend: file mới `src/features/work-items/saved-views.ts` (lưu, đọc, so khớp) và test của nó; `src/features/work-items/filters.tsx` (mục "Save as view…", dialog đặt tên); `src/features/workspace/layout.tsx` (mục "Saved" ở sidebar); `src/App.tsx` (nối trạng thái, lệnh của bảng lệnh); `src/App.test.tsx`; `README.md`.
- Dữ liệu: một khoá localStorage mới `gitdeck.saved-views`. Không đổi SQLite.
- Không đổi backend, không thêm lệnh Tauri, không thêm thư viện, không gọi thêm API GitHub.
