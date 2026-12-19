# Tasks

## 1. Thư viện

- [x] 1.1 Thêm `@codemirror/state`, `@codemirror/view`, `@codemirror/merge` và `shiki` vào `dependencies` với phiên bản ghim chính xác. Kiểm tra: `pnpm install` xong và `pnpm test` vẫn qua.

## 2. Backend: đọc hai bản của một file

- [x] 2.1 Trong `git_status.rs`, thêm `FileDiff { original, modified, unavailable }` và `file_diff(checkout, path, old_path, area)`: chọn hai bản theo vùng, đọc blob bằng `git cat-file blob` với giới hạn 1 MB (blob thiếu là rỗng), đọc file đang có từ đĩa (symlink đọc đích, thiếu là rỗng), báo `binary` và `too-large`, từ chối đường dẫn tuyệt đối hoặc có `..` và `area` lạ. Kiểm tra bằng test trên checkout tạm: file vừa staged vừa sửa tiếp cho đúng hai cặp nội dung; untracked, đã xoá và đổi tên cho đúng bản rỗng và đường dẫn cũ; file có byte NUL cho `binary`; file hơn 1 MB cho `too-large`; `../x` và `/etc/hosts` bị từ chối; symlink cho ra đường dẫn đích.
- [x] 2.2 Thêm lệnh Tauri `git_file_diff` trong `main.rs` (báo lỗi khi repo chưa liên kết checkout) và đăng ký vào `invoke_handler`. Kiểm tra: `cargo test --locked` và `cargo clippy --locked` qua.

## 3. Frontend: tô màu bằng Shiki

- [x] 3.1 Thêm `src/features/repositories/highlight.ts`: `languageOf(path)` tra đuôi file hoặc tên file trong `bundledLanguages`, và `highlight(text, path, dark)` trả các khoảng `{ from, to, color }` bằng engine regex JavaScript với theme `github-light`/`github-dark`; trả mảng rỗng khi ngôn ngữ không nhận ra. Kiểm tra bằng test Vitest: `a.tsx`, `lib.rs`, `Dockerfile` ra đúng ngôn ngữ, `notes.xyz` ra không có; một đoạn TypeScript cho ra khoảng có màu phủ đúng từ khoá `const`, và hai theme cho màu khác nhau.

## 4. Frontend: hộp thoại xem thay đổi

- [x] 4.1 Thêm kiểu `FileDiff` và `api.gitFileDiff(repoId, change)` vào `src/api.ts`. Kiểm tra: `tsc --noEmit` qua.
- [x] 4.2 Thêm prop `wide` cho `AppDialog` (nới `max-width`). Kiểm tra: các hộp thoại hiện có giữ nguyên cỡ, test hiện có vẫn qua.
- [x] 4.3 Thêm `src/features/repositories/change-diff.tsx` (nạp lười): `MergeView` hai cột chỉ đọc, có số dòng, gấp phần không đổi, chuẩn hoá xuống dòng, nạp decoration của Shiki sau khi tô xong, bỏ tô khi hai bản cộng lại hơn 200.000 ký tự, huỷ view khi unmount. Kiểu của khung diff (font code, nền `code`) đặt trong theme của CodeMirror. Kiểm tra: smoke test Vitest thấy hai bản, dòng thay đổi, màu và phần gấp; `npm run build` qua và module nằm ở chunk riêng.
- [x] 4.4 Thêm `src/features/repositories/change-dialog.tsx`: gọi `api.gitFileDiff` khi mở, hiện trạng thái đang đọc, lỗi, "Binary file…", "larger than 1 MB…", "No differences." hoặc khung diff. Trong `git-status.tsx`, mỗi dòng file thành nút mở hộp thoại này. Kiểm tra bằng test Vitest với API mock và khung diff mock: bấm file gọi `gitFileDiff` với đúng repo và thay đổi và hiện tiêu đề là đường dẫn; mỗi trạng thái (nhị phân, quá lớn, giống nhau, lỗi) hiện đúng câu; Esc đóng hộp thoại.
- [x] 4.5 Cập nhật README (đoạn Git status): bấm vào file để xem thay đổi, hai bản nào được so, giới hạn 1 MB và file nhị phân. Kiểm tra: README nói đúng bốn vùng và giới hạn.

## 5. Kiểm tra tổng

- [x] 5.1 Chạy `pnpm test`, `npm run build`, `cargo test --locked`, `cargo clippy --locked -- -D warnings` và `openspec validate view-changes-in-app --strict`. Kiểm tra: tất cả qua.

## Workflow follow-up

- Archive change ngay sau khi kiểm tra tổng qua.
- Merge nhánh vào `master` bằng squash merge.
