# Tasks

## 1. Màu code trong theme

- [x] 1.1 Thêm 9 vai trò `token-*` vào `roles` trong `src/lib/theme.ts` (mặc định như design) và vào khối `@theme` trong `src/styles.css`. Kiểm tra bằng test Vitest: theme One Dark Pro có `token-keyword` bằng `violet` và `token-string` bằng `success`; file theme có `"token-keyword": "#ff00ff"` được nạp không có cảnh báo và giữ màu đó; test tương phản của theme có sẵn vẫn qua.
- [x] 1.2 `highlight.ts` dùng `createCssVariablesTheme({ variablePrefix: '--' })`, bỏ tham số giao diện, thêm `tokenLines(text, path)`. Cập nhật `change-diff.tsx` theo. Kiểm tra bằng test Vitest: từ khoá `const` có màu `var(--token-keyword)`; chữ thường không có màu riêng; `tokenLines` trả đúng số dòng; ngôn ngữ lạ trả rỗng.

## 2. Bỏ gạch chân ở hộp thoại thay đổi local

- [x] 2.1 `ChangeDiff` truyền `highlightChanges: false` cho `MergeView`, bỏ prop `lines`; `DiffContent` bỏ `lines`. Kiểm tra bằng smoke test: dòng thay đổi vẫn có `.cm-changedLine` và không có phần tử `.cm-changedText`; bỏ test số dòng tuỳ chọn.

## 3. Diff một cột dưới từng file của pull request

- [x] 3.1 Thay `patchSides` bằng `patchRows` trong `src/features/work-items/patch.ts`. Kiểm tra bằng test Vitest: một đoạn sửa một dòng cho đúng thứ tự và số dòng; hai đoạn, mỗi đoạn có dòng `@@`; file mới thêm; `\ No newline…` bị bỏ và `\r` bị cắt.
- [x] 3.2 Viết lại `src/features/work-items/pull-diff.tsx`: hook `usePullPatches` (bộ nhớ đệm, thử lại) và `PatchView` (bảng một cột, tô màu bằng `tokenLines`, câu giải thích khi không có patch). Trong `inspector.tsx`, `Files` hiện `PatchView` dưới từng file, tên file là nút thu gọn/mở có `aria-expanded`, file hơn 500 dòng bắt đầu thu gọn, lỗi hiện một lần với nút **Try again**. Kiểm tra bằng test Vitest với API mock: mở tab Code hiện diff dưới các file và không gọi `onOpenLink`; bấm tên file ẩn rồi hiện lại diff; file 800 dòng bắt đầu thu gọn; chuyển tab rồi quay lại chỉ gọi `pullFiles` một lần; file không có patch hiện câu giải thích; lỗi hiện thông báo và **Try again** gọi lại; token có màu được vẽ với màu đó.
- [x] 3.3 Cập nhật README: tab Code hiện diff một cột dưới từng file; file theme tuỳ chỉnh đặt được các màu `token-*`. Kiểm tra: README nói đúng ngưỡng 500 dòng và tên các vai trò.

## 4. Kiểm tra tổng

- [x] 4.1 Chạy `pnpm test`, `npm run build`, `cargo test --locked`, `cargo clippy --locked -- -D warnings` và `openspec validate inline-pull-request-diff --strict`. Kiểm tra: tất cả qua.

## Workflow follow-up

- Archive change ngay sau khi kiểm tra tổng qua.
- Squash merge vào `master`.
