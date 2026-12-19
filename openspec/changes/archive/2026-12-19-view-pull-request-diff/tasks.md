# Tasks

## 1. Backend: patch của các file trong pull request

- [x] 1.1 Thêm `GitHub::pull_files(slug, number, token)` trong `github.rs`: REST `repos/{slug}/pulls/{number}/files` với `per_page=100`, trả `PullFile { path, patch }` (đọc `filename`, `patch` có thể thiếu). Kiểm tra bằng test với server giả: đúng đường dẫn, `per_page=100` và header token; file có patch và file không có patch đều đọc được.
- [x] 1.2 Thêm lệnh Tauri `pull_files(url)` trong `main.rs` (dùng `parse_item_url` và token GitHub CLI) và đăng ký vào `invoke_handler`. Kiểm tra: `cargo test --locked` và `cargo clippy --locked -- -D warnings` qua.

## 2. Frontend: tách patch và khung diff

- [x] 2.1 Thêm `src/features/work-items/patch.ts` với `patchSides(patch)`. Kiểm tra bằng test Vitest: một hunk sửa một dòng cho đúng hai văn bản và số dòng; hai hunk có dòng ngăn với số dòng `null`; file mới thêm cho bên trái rỗng; dòng `\ No newline at end of file` bị bỏ qua.
- [x] 2.2 `ChangeDiff` nhận `lines` tuỳ chọn cho gutter (số thật, `⋯` cho dòng ngăn). Kiểm tra bằng smoke test: gutter hiện số dòng truyền vào thay vì 1, 2, 3.
- [x] 2.3 `ChangeDialog` nhận `title` và `read`; `GitStatusPanel` truyền `read` cho Git local. Kiểm tra: test hiện có của `git-status` vẫn qua không đổi.

## 3. Frontend: mở từ tab Code

- [x] 3.1 Thêm `api.pullFiles(url)` và `src/features/work-items/pull-diff.tsx`: bộ nhớ đệm theo `url` + `updatedAt`, hộp thoại diff của một file, câu giải thích khi không có patch. Trong `inspector.tsx`, bấm file mở hộp thoại này thay vì mở GitHub. Kiểm tra bằng test Vitest với API mock: bấm file hiện hộp thoại có tiêu đề là đường dẫn và không gọi `onOpenLink`; mở hai file chỉ gọi `pullFiles` một lần; file không có patch hiện câu giải thích; lỗi hiện thông báo và lần mở sau gọi lại; Esc trả focus về file.
- [x] 3.2 Cập nhật README (đoạn panel chi tiết): bấm file trong tab Code để xem thay đổi trong app. Kiểm tra: README nói đúng hành vi và giới hạn 100 file.

## 4. Kiểm tra tổng

- [x] 4.1 Chạy `pnpm test`, `npm run build`, `cargo test --locked`, `cargo clippy --locked -- -D warnings` và `openspec validate view-pull-request-diff --strict`. Kiểm tra: tất cả qua.

## Workflow follow-up

- Archive change ngay sau khi kiểm tra tổng qua.
- Squash merge vào `master`.
