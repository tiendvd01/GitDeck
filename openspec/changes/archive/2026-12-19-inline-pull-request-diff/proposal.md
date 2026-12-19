# Proposal

## Why

Trong tab Code, bấm vào một file đang mở hộp thoại diff hai cột. Người review phải mở từng file một và đóng lại, không lướt được cả pull request như trang Files changed của GitHub. Màu cú pháp cũng không theo theme của app: code luôn dùng `github-light`/`github-dark`, lệch với theme đang chọn và theme tuỳ chỉnh. Khung diff còn gạch chân phần chữ thay đổi, làm rối khi đọc code.

## What Changes

- **BREAKING (hành vi UI):** tab Code hiện diff ngay dưới từng file ở dạng một cột (inline): dòng không đổi, dòng xoá (`-`, nền đỏ nhạt), dòng thêm (`+`, nền xanh nhạt), có số dòng cũ và mới, mỗi đoạn bắt đầu bằng dòng `@@`. Không còn hộp thoại cho file của pull request.
- Bấm tên file để thu gọn hoặc mở lại diff của file đó. File có hơn 500 dòng diff bắt đầu ở trạng thái thu gọn.
- Thay đổi của cả pull request được đọc khi mở tab Code. Lỗi hiện một lần ở đầu tab, kèm nút **Try again**.
- Màu cú pháp lấy từ theme của app: bộ theme có thêm các vai trò màu cho code (`token-keyword`, `token-string`, `token-comment`, `token-constant`, `token-function`, `token-parameter`, `token-punctuation`, `token-string-expression`, `token-link`). Theme có sẵn dùng các màu suy ra từ màu trạng thái của theme đó; file theme tuỳ chỉnh đặt được từng màu. Đổi theme thì màu code đổi theo ngay. Áp dụng cho cả diff của pull request lẫn hộp thoại thay đổi local.
- Bỏ gạch chân phần chữ thay đổi trong hộp thoại thay đổi local; dòng thay đổi vẫn có nền riêng.
- Ngoài phạm vi: đổi hộp thoại thay đổi local sang dạng một cột, kiểm tra tương phản của màu code trong theme tuỳ chỉnh.

## Capabilities

### New Capabilities

Không có.

### Modified Capabilities

- `pull-request-diff`: diff hiện dưới từng file ở dạng một cột, thu gọn được, đọc khi mở tab Code, lỗi có nút thử lại.
- `local-changes`: bỏ tô riêng phần chữ thay đổi trong dòng; màu cú pháp theo theme của app.
- `ui-conventions`: theme có các vai trò màu cho code, đặt được trong file theme tuỳ chỉnh.

## Impact

- `src/lib/theme.ts`, `src/styles.css`: thêm các vai trò `token-*`.
- `src/features/repositories/highlight.ts`: dùng theme biến CSS của Shiki thay cho `github-light`/`github-dark`, bỏ tham số giao diện; thêm hàm trả token theo từng dòng.
- `src/features/repositories/change-diff.tsx`: tắt tô phần chữ thay đổi, bỏ số dòng tuỳ chọn (chỉ diff của pull request cần).
- `src/features/repositories/change-dialog.tsx`: bỏ trường `lines`.
- `src/features/work-items/patch.ts`: tách patch thành các dòng một cột.
- `src/features/work-items/pull-diff.tsx`: thay hộp thoại bằng phần đọc patch và khung diff một cột.
- `src/features/work-items/inspector.tsx`: tab Code hiện diff dưới từng file, thu gọn được.
- README: tab Code và vai trò màu code trong theme tuỳ chỉnh.
- Không thêm thư viện, không đổi backend.
