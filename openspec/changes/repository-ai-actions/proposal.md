# Proposal

## Why

GitDeck hiện có thể mở PR hoặc issue trong T3 Code với URL của item. Người dùng cần chọn sẵn việc muốn làm và lưu lại những prompt thường dùng cho từng repository.

## What Changes

- Dùng menu **Action with AI** trên panel chi tiết của PR và issue để hiển thị action theo provider ADE. Nhóm **T3 Code** có mẫu tóm tắt và review cho PR, cùng mẫu tóm tắt và lập kế hoạch xử lý cho issue.
- Bố trí danh sách project bên cạnh phần cài đặt repository đang chọn, gồm kết nối, checkout, trạng thái Git và **AI actions**.
- Thêm **Settings › AI actions** để chỉnh prompt mẫu dùng chung cho mọi repository. Cài đặt từng project quản lý action tuỳ chỉnh và có thể dùng mẫu chung để điền sẵn form.
- Chọn action để mở thẳng bản nháp chat T3 Code. GitDeck chèn URL của item vào vị trí `{{pr_link}}` hoặc `{{issue_link}}` trong prompt.
- Gỡ lệnh mở T3 chỉ với URL và phím tắt của lệnh này.

## Capabilities

### New Capabilities

- `repository-ai-actions` mô tả menu action, mẫu prompt và cấu hình theo repository.

### Modified Capabilities

- `detail-panel` ưu tiên đóng menu Action with AI khi người dùng bấm Esc.

## Impact

Thay đổi header của Inspector, Settings › Repositories, cầu nối Tauri mở bản nháp và dữ liệu cục bộ SQLite.
