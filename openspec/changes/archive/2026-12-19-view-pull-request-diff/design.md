# Design

## Context

`view-changes-in-app` đã có `ChangeDialog` (hộp thoại rộng, các trạng thái đọc/lỗi) và `ChangeDiff` (CodeMirror `MergeView` hai cột, Shiki), nhận hai văn bản. Chi tiết pull request đọc qua GraphQL; `PullRequestChangedFile` của GraphQL không có patch. `GitHub::get` là lệnh REST dùng chung (retry, quota, thông báo lỗi). Tab Code liệt kê tối đa 100 file (`files(first: 100)`).

## Goals / Non-Goals

**Goals:**

- Dùng lại khung diff có sẵn, không thêm thư viện.
- Ít request: một request cho cả pull request.

**Non-Goals:**

- Nội dung đầy đủ của file và mở rộng ngoài hunk.
- File thứ 101 trở đi.

## Decisions

**Lấy patch từ REST `GET /repos/{slug}/pulls/{number}/files?per_page=100`.** Mỗi phần tử có `filename` và `patch` (thiếu khi nhị phân, quá lớn hoặc chỉ đổi tên). Patch do GitHub tính so với merge base, đúng với trang Files changed. Phương án đọc hai blob đầy đủ qua GraphQL bị loại: GraphQL không cho merge base và đường dẫn cũ của file đổi tên, nên cần thêm request so sánh, tổng cộng ba request cho mỗi file. Backend chỉ trả `{ path, patch }`.

**Tách patch thành hai văn bản ở frontend.** Hàm thuần `patchSides(patch)` đọc từng dòng: `@@ -a,b +c,d @@` đặt lại số dòng hai bên; dòng ` ` vào cả hai bên; `-` vào bên trái; `+` vào bên phải; dòng `\ No newline…` bỏ qua. Giữa hai hunk chèn một dòng rỗng vào cả hai bên, với số dòng `null`. Dòng rỗng được chọn thay cho chính dòng `@@` để không làm lệch tô màu cú pháp. Hàm trả hai văn bản và mảng số dòng cho từng bên.

**`ChangeDiff` nhận số dòng tuỳ chọn.** Khi có `lines`, gutter dùng `formatNumber` tra mảng: số thật, `⋯` cho dòng ngăn. Lần gọi đo bề rộng gutter (số dòng vượt quá văn bản) trả số lớn nhất để gutter không co giãn khi cuộn. Thay đổi local không truyền `lines` nên giữ nguyên.

**`ChangeDialog` nhận `title` và `read`.** `read` trả `{ original, modified, message?, lines? }`; `message` thay cho nội dung. `GitStatusPanel` truyền `read` gọi `api.gitFileDiff` và đổi `unavailable` thành câu chữ. Hộp thoại đọc một lần khi mount.

**Bộ nhớ đệm một phần tử ở mức module.** Khoá là `url` và `updatedAt` của pull request, giá trị là promise của danh sách patch. Promise bị loại khi lỗi. Một phần tử là đủ vì mỗi lúc chỉ xem một pull request.

**Sửa `inspector.tsx` tối thiểu.** Logic nằm trong file mới `pull-diff.tsx`; `Files` chỉ thêm state file đang mở và đổi `onClick`.

## Risks / Trade-offs

- [Tô màu sai khi hunk bắt đầu giữa một chuỗi hay chú thích nhiều dòng] → chấp nhận; chỉ ảnh hưởng màu.
- [Thứ tự 100 file đầu của REST khác GraphQL ở pull request hơn 100 file] → file không tìm thấy hiện dòng hướng dẫn mở GitHub.
- [Request REST tốn quota core] → một request cho mỗi pull request mỗi lần nó được cập nhật.
