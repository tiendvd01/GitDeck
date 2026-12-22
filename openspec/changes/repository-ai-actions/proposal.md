# Proposal

## Why

GitDeck hiện có thể mở PR hoặc issue trong T3 Code với URL của item. Người dùng cần chọn sẵn việc muốn làm và lưu lại những prompt thường dùng cho từng repository.

## What Changes

- Thay nút **Open in T3** trên panel chi tiết bằng menu **Action with AI** cho cả PR và issue.
- Cung cấp mẫu tóm tắt và review cho PR, cùng mẫu tóm tắt và lập kế hoạch xử lý cho issue.
- Thêm **AI actions…** trong Settings › Repositories để tạo, chỉnh sửa và xoá action của từng repository. Có thể dùng một mẫu để điền sẵn form.
- Chọn action mở bản nháp chat T3 Code với prompt và URL của item. Lựa chọn **Open in T3** trong menu và phím tắt hiện có mở bản nháp chỉ có URL.

## Capabilities

### New Capabilities

- `repository-ai-actions` mô tả menu action, mẫu prompt và cấu hình theo repository.

### Modified Capabilities

- `detail-panel` đóng menu Action with AI khi người dùng bấm Esc trong lúc menu đang mở.

## Impact

Thay đổi header của Inspector, Settings › Repositories, cầu nối Tauri mở bản nháp và dữ liệu cục bộ SQLite.
