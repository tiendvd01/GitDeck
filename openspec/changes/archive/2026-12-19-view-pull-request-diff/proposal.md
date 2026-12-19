# Proposal

## Why

Tab **Code** của pull request trong panel chi tiết chỉ liệt kê tên file và số dòng; bấm vào file thì mở trang GitHub trong trình duyệt. Người review phải rời GitDeck mới thấy được code đổi gì. Change `view-changes-in-app` đã có khung diff (CodeMirror và Shiki) nhưng mới gắn cho thay đổi local ở Settings › Repositories; đây mới là chỗ người dùng cần xem.

## What Changes

- Bấm vào một file trong tab Code mở hộp thoại rộng hiện thay đổi của file đó trong pull request: bản cũ bên trái, bản mới bên phải, tô màu cú pháp, cùng khung diff với thay đổi local. Trước đây bấm vào file mở trang GitHub.
- Nội dung là các đoạn thay đổi (hunk) mà GitHub trả cho pull request, kèm vài dòng xung quanh, với số dòng thật của file. Giữa hai đoạn có một dòng ngăn.
- Thay đổi của mọi file trong pull request được đọc một lần khi mở file đầu tiên, và dùng lại cho các file sau cho tới khi pull request được cập nhật.
- File không có diff dạng chữ từ GitHub (nhị phân, quá lớn, chỉ đổi tên) hiện một dòng giải thích.
- Chỉ đọc: không comment theo dòng, không đánh dấu đã xem.
- Ngoài phạm vi: file thứ 101 trở đi của pull request (tab Code vốn chỉ liệt kê 100 file đầu), mở rộng phần code ngoài các đoạn thay đổi, diff theo từng commit.

## Capabilities

### New Capabilities

- `pull-request-diff`: xem thay đổi của một file trong pull request ngay trong app: mở từ đâu, hiện gì, đọc từ GitHub thế nào và khi nào không có nội dung.

### Modified Capabilities

Không có. `local-changes` giữ nguyên hành vi.

## Impact

- `src-tauri/src/github.rs`: thêm `GitHub::pull_files` (REST `pulls/{number}/files`).
- `src-tauri/src/main.rs`: lệnh Tauri mới `pull_files`.
- `src/api.ts`: kiểu `PullFilePatch` và `api.pullFiles`.
- `src/features/work-items/`: thêm phần tách patch thành hai bản và hộp thoại diff của pull request; `inspector.tsx` mở hộp thoại khi bấm file.
- `src/features/repositories/change-dialog.tsx`, `change-diff.tsx`, `git-status.tsx`: hộp thoại nhận tiêu đề và hàm đọc thay vì chỉ đọc Git local; khung diff nhận số dòng cho từng bên.
- README: mô tả tab Code.
- Không thêm thư viện. Test chỉ dùng dữ liệu giả (server HTTP local, API mock).
