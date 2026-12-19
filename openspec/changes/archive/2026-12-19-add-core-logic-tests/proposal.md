# Proposal

## Why

GitDeck đã có test cho panel chi tiết, board và phần lớn backend Rust, nhưng các quy tắc mà người dùng nhìn thấy mỗi ngày lại chưa có test nào: xếp item vào nhóm và view của inbox, lọc, lý do hiện item, preset snooze, đọc file theme tự tạo, tự link `#123`, định dạng thời gian, và việc làm sạch tên font trước khi đưa vào CSS. Sửa nhầm một nhánh ở đây (ví dụ item archived hiện lại trong All, hay theme lỗi làm app trắng màu) sẽ không bị test nào bắt. Thêm unit test cho các phần này để khoá hành vi hiện tại trước khi sửa tiếp.

## What Changes

- Thêm unit test Vitest cho logic thuần ở frontend:
  - `triage.ts`: `describe`, `inView`, `matchesFilters`, `groupItems`, `reasonFor`, `snoozePresets`; kèm `activeFilterCount` của `filters.tsx`.
  - `theme.ts`: `parseThemeFile`, `readThemeFiles`, `resolveColors`, `pickTheme`, `loadTheme`.
  - `references.ts`: `linkReferences`.
  - `format.ts`: `relativeTime`, `shortTime`, `untilTime`, `errorText`.
  - `display.ts`: bổ sung test cho `setDisplay` (làm sạch tên font, chặn cỡ chữ code, snap zoom) và `handleZoomKey`.
- Thêm một test Rust cho `gh_cli::token`: phân biệt CLI không chạy được, CLI chưa đăng nhập, và CLI trả token, dùng script `gh` giả qua `GITDECK_GH`.
- Không đổi code ứng dụng, không thêm dependency. Test chỉ dùng dữ liệu bịa, không gọi GitHub.

## Capabilities

### New Capabilities

Không có. Change này chỉ thêm test cho hành vi đang có, không đổi hành vi nào, nên đặt `skip_specs: true`.

### Modified Capabilities

Không có.

## Impact

- File test mới, đặt cạnh file nguồn theo cách `src/lib/display.test.ts` đang làm: `src/features/work-items/triage.test.ts`, `src/features/work-items/references.test.ts`, `src/lib/theme.test.ts`, `src/lib/format.test.ts`.
- Sửa `src/lib/display.test.ts` (thêm case) và module `tests` trong `src-tauri/src/gh_cli.rs`.
- `pnpm test` và `cargo test` chạy thêm các test này. Không ảnh hưởng build, API hay dữ liệu.
- Ngoài phạm vi: CI workflow, đo coverage, test UI cho Settings và Repositories, test `credentials.rs` (phụ thuộc keychain của hệ điều hành).
