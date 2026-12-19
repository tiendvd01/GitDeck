# Design

## Context

`git_status.rs` đã đọc danh sách file thay đổi (`GitChange`: `path`, `oldPath`, `area`, `kind`) và `GitStatusPanel` hiện chúng trong Settings › Repositories. Mọi lệnh git ở đây chạy local với `GIT_OPTIONAL_LOCKS=0`. CSP của app là `default-src 'self'` với `style-src 'unsafe-inline'`: không cho biên dịch WebAssembly, cho phép style inline. `package.json` ghim phiên bản chính xác. Giao diện sáng hay tối thể hiện bằng class `dark` trên `<html>`.

## Goals / Non-Goals

**Goals:**

- Xem thay đổi của một file local trong hộp thoại, hai cột, có tô màu cú pháp.
- Không đổi CSP, không làm nặng lần tải đầu của app.

**Non-Goals:**

- Diff của pull request, diff giữa commit, stage hay sửa file.
- Tự làm mới khi file đổi lúc hộp thoại đang mở: nội dung là ảnh chụp lúc mở.
- Màu cú pháp theo từng theme tuỳ chỉnh.

## Decisions

**Backend trả hai bản đầy đủ, frontend tự tính diff.** Lệnh `git_file_diff(repoId, path, oldPath, area)` trả `{ original, modified, unavailable }`, với `unavailable` là `binary`, `too-large` hoặc null. `@codemirror/merge` tự so hai văn bản, nên không cần parse output của `git diff`. Phương án parse patch bị loại vì phải viết parser hunk và vẫn cần nội dung đầy đủ để mở phần gấp.

**Đọc blob bằng `git cat-file blob <rev>:<path>`.** `HEAD:<path>` cho bản ở HEAD, `:<path>` cho bản trong index. Lệnh thất bại (blob không có) được coi là bản rỗng, nên file mới, file đã xoá và repo chưa có commit không cần nhánh riêng. Output được đọc tối đa 1 MB + 1 byte rồi dừng git, để file lớn không vào bộ nhớ. File đang có đọc từ đĩa với cùng giới hạn; symlink đọc bằng `read_link`. Nhị phân là có byte NUL trong 8.000 byte đầu, cùng quy tắc với `untracked_lines`. `cat-file` không chạy filter (LFS, CRLF), nên không có lệnh nào chạm mạng.

**Kiểm tra đường dẫn ở backend.** `path` và `oldPath` đến từ frontend nên mọi thành phần phải là tên thường (`Component::Normal`): loại đường dẫn tuyệt đối, `..` và `.`. `area` lạ bị từ chối.

**CodeMirror `MergeView` hai cột, không dùng `unifiedMergeView`.** Ở dạng một cột, phần bị xoá là widget do `@codemirror/merge` tự vẽ và chỉ tô màu được bằng parser Lezer, không nhận decoration của Shiki. Ở dạng hai cột, mỗi bên là một editor bình thường nên Shiki tô được cả hai. Cấu hình: chỉ đọc, có số dòng, `collapseUnchanged` (lề 3 dòng, gấp từ 4 dòng).

**Shiki tô màu qua decoration, không thêm thư viện nối.** `codeToTokensBase` trả token kèm offset và màu; mỗi token có màu thành một `Decoration.mark` với style `color`. Editor tạo ngay với chữ thường, khi Shiki xong thì nạp decoration qua một `Compartment`. Xuống dòng được chuẩn hoá về `\n` trước khi đưa cho cả CodeMirror và Shiki để offset khớp nhau. Hệ quả: thay đổi chỉ khác kiểu xuống dòng (CRLF/LF) không hiện ra.

**Engine regex JavaScript của Shiki, ở chế độ `forgiving`.** Engine mặc định (Oniguruma) cần WebAssembly, bị CSP chặn. Engine JavaScript không cần đổi CSP; `forgiving` bỏ qua mẫu regex mà engine không hỗ trợ thay vì ném lỗi. Tô màu lỗi thì giữ chữ thường.

**Ngôn ngữ đoán từ tên file.** Lấy đuôi file (hoặc cả tên, cho `Dockerfile`, `Makefile`) viết thường rồi tra trong `bundledLanguages` của Shiki, vốn đã có sẵn các bí danh `ts`, `tsx`, `rs`, `py`, `md`, `yml`, `sh`… Không có thì không tô. Grammar nạp lười theo từng ngôn ngữ.

**Theme `github-light` và `github-dark`, chọn theo class `dark` lúc mở.** Nền editor dùng màu `code` của theme app, chữ thường dùng `foreground`.

**Nạp lười.** Phần CodeMirror và Shiki nằm trong một module nạp bằng `React.lazy`, nên không vào bundle đầu.

**Hộp thoại dùng `AppDialog` với cỡ rộng.** `AppDialog` đã lo tiêu đề, nút đóng, Esc và trả focus. Thêm prop `wide` để nới `max-width`. Thân hộp thoại cuộn dọc cả hai cột cùng lúc; khung diff có `tabIndex=0` để cuộn được bằng bàn phím. Trạng thái mở nằm trong `GitStatusPanel`, vì `GitStatus` đã có `repositoryId`.

## Risks / Trade-offs

- [File tới 1 MB làm chậm lúc mở] → Shiki chỉ chạy khi hai bản cộng lại không quá 200.000 ký tự; CodeMirror chỉ vẽ phần đang thấy và phần không đổi được gấp.
- [Engine JavaScript tô sai vài grammar hiếm] → chấp nhận; nội dung và diff vẫn đúng, chỉ thiếu màu.
- [Màu của `github-light`/`github-dark` trên nền của theme tuỳ chỉnh có thể kém tương phản] → chấp nhận ở bản đầu; nâng cấp bằng cách sinh theme Shiki từ các màu của theme app.
- [Nội dung cũ khi file đổi lúc hộp thoại đang mở] → đóng và mở lại để đọc lại.
- [Bundle thêm nhiều chunk grammar] → chỉ tải chunk của ngôn ngữ được mở; app chạy từ đĩa local.
