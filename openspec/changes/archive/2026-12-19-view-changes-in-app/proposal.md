# Proposal

## Why

Settings › Repositories đã liệt kê các file thay đổi của từng checkout (staged, changed, untracked, conflict) nhưng chỉ có tên file. Muốn biết file đổi gì, người dùng phải rời GitDeck sang terminal hoặc editor. Xem được nội dung thay đổi ngay trong app giúp kiểm tra nhanh một checkout trước khi commit hay giao cho T3.

## What Changes

- Mỗi file trong danh sách thay đổi của Git status trở thành một nút. Bấm vào mở hộp thoại rộng hiện nội dung thay đổi của file đó: bản cũ bên trái, bản mới bên phải, dòng và đoạn chữ thay đổi được tô, phần không đổi được gấp lại.
- Hai bản được chọn theo vùng của thay đổi: staged so HEAD với index, changed so index với file đang có, untracked so rỗng với file đang có, conflict so HEAD với file đang có.
- Code được tô màu cú pháp theo đuôi file, bằng bảng màu sáng hoặc tối theo giao diện đang dùng.
- File nhị phân và file lớn hơn 1 MB không hiện nội dung, chỉ hiện một dòng giải thích.
- Chỉ đọc: không stage, không sửa, không hoàn tác thay đổi nào.
- Ngoài phạm vi: diff của pull request trên GitHub (tab Code của panel chi tiết), diff giữa hai commit, xem ở dạng một cột.

## Capabilities

### New Capabilities

- `local-changes`: xem nội dung thay đổi chưa commit của một file trong checkout đã liên kết: so hai bản nào, hiển thị ra sao, giới hạn nào và lúc nào không hiện nội dung.

### Modified Capabilities

Không có.

## Impact

- `src-tauri/src/git_status.rs`: thêm hàm đọc hai bản của một file (blob từ HEAD hoặc index bằng `git cat-file`, file đang có từ đĩa), có giới hạn kích thước và kiểm tra đường dẫn.
- `src-tauri/src/main.rs`: lệnh Tauri mới `git_file_diff`.
- `src/api.ts`: kiểu `FileDiff` và `api.gitFileDiff`.
- `src/features/repositories/git-status.tsx`: dòng file thành nút, mở hộp thoại.
- `src/features/repositories/`: thêm hộp thoại diff, phần hiển thị bằng CodeMirror (nạp khi cần) và phần tô màu bằng Shiki.
- `src/components/shared/app-dialog.tsx`: thêm cỡ rộng.
- Thư viện mới: `@codemirror/state`, `@codemirror/view`, `@codemirror/merge`, `shiki`.
- README: mô tả cách xem thay đổi.
- Test chỉ dùng dữ liệu giả: checkout tạm trong thư mục temp (Rust) và API mock (Vitest).
