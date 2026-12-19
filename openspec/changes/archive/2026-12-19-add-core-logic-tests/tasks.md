# Tasks

Lưu ý chung (không có design.md):

- Test đặt cạnh file nguồn, dùng `describe/it/expect` của Vitest như `src/lib/display.test.ts`; Rust dùng module `tests` trong file như các module khác.
- Thời gian: truyền `now` khi hàm nhận tham số; hàm đọc `Date.now()` / `new Date()` thì dùng `vi.useFakeTimers()` + `vi.setSystemTime()`. Kết quả phụ thuộc locale (`toLocaleDateString`, `toLocaleTimeString`) thì so với chính hàm đó gọi trên cùng ngày, không viết cứng chuỗi.
- Không sửa code ứng dụng. Test nào lộ bug thì dừng và báo, không tự sửa hành vi.

## 1. Inbox triage và bộ lọc

- [x] 1.1 Viết `src/features/work-items/triage.test.ts` cho `describe`: unread khi chưa xem hoặc cập nhật sau lần xem; archived chỉ khi chưa cập nhật sau lúc archive; snoozed / snoozeEnded theo `now`; assigned và mine so login không phân biệt hoa thường; login null thì không assigned, không mine. Verify: `pnpm test triage` pass.
- [x] 1.2 Cùng file, test `inView`: Snoozed chỉ có item đang snooze; Archived có item archived mà không đang snooze; các view khác loại item snoozed hoặc archived; assigned / created / pulls / issues lọc đúng; và `usesStatus` false cho snoozed, archived. Verify: `pnpm test triage` pass.
- [x] 1.3 Cùng file, test `matchesFilters`: lọc theo repository, status open / closed / all (draft tính là open), bỏ status khi `withStatus` false, label, assignee, chuỗi tìm khớp title / số / slug / author / label không phân biệt hoa thường, `#12` khớp số 12, chuỗi rỗng khớp tất cả. Kèm `activeFilterCount` của `filters.tsx` (0 với `defaultFilters`, đếm status, label, assignee). Verify: `pnpm test triage` pass.
- [x] 1.4 Cùng file, test `groupItems`: item vào nhóm đầu tiên vừa (Needs you, New activity, Yours, Everything else), nhóm rỗng bị bỏ, trong nhóm pinned trước rồi mới nhất trước; view Snoozed sắp theo lúc hết snooze sớm nhất; view Archived một nhóm. Verify: `pnpm test triage` pass.
- [x] 1.5 Cùng file, test `reasonFor` (thứ tự ưu tiên snoozed, snooze ended, assigned, Your PR / Your issue, by author, No author) và `snoozePresets` (có "This evening" trước 17h, không có từ 17h; "Next week" là thứ Hai 9h, hôm nay thứ Hai thì là thứ Hai tuần sau; "In 1 hour" đúng +1h). Verify: `pnpm test triage` pass.

## 2. Theme tự tạo

- [x] 2.1 Viết `src/lib/theme.test.ts` cho `parseThemeFile`: JSON hỏng, không phải object, thiếu hoặc sai `background` / `foreground`, `name` rỗng hoặc dài quá 40, `appearance` sai, `colors` không phải object, giá trị màu sai đều bỏ file (`skipped: true`, không có `set`); role lạ chỉ cảnh báo; `accent` nhận `#rrggbbaa`, role khác không nhận; `appearance` suy ra từ độ sáng nền; id `custom:<tên file bỏ .json>`, tên mặc định là tên file; contrast thấp sinh cảnh báo. Verify: `pnpm test theme` pass.
- [x] 2.2 Cùng file, test `readThemeFiles` (file không đọc được bị bỏ kèm lỗi; trùng tên theme có sẵn hoặc file trước đó thì bỏ file sau, không phân biệt hoa thường), `resolveColors` (màu khai báo được giữ, role không khai báo được suy ra và luôn là màu hex, `primary-foreground` là trắng hoặc đen), `pickTheme` (theme đã chọn; về theme mặc định khi id không còn hoặc sai appearance) và `loadTheme` (localStorage trống hoặc hỏng thì về mặc định, `mode` lạ bị bỏ). Verify: `pnpm test theme` pass.

## 3. Link tham chiếu, thời gian, hiển thị

- [x] 3.1 Viết `src/features/work-items/references.test.ts` cho `linkReferences`: `#12` thành link `https://github.com/<slug>/issues/12` khi có slug, `owner/repo#12` link theo repo đó kể cả khi không có slug, `#12` không slug giữ nguyên chữ, không link giữa từ / đường dẫn / URL fragment (`a#1`, `x/#2`), không đụng tới chữ đã nằm trong link, giữ phần chữ trước và sau. Verify: `pnpm test references` pass.
- [x] 3.2 Viết `src/lib/format.test.ts`: `relativeTime` và `shortTime` ở các mốc dưới 1 phút, phút, giờ, ngày, và thời điểm tương lai coi như vừa xong; `shortTime` từ 14 ngày trở lên trả ngày tháng; `untilTime` hôm nay chỉ giờ, ngày mai có "Tomorrow", trong tuần có thứ, xa hơn chỉ ngày; `errorText` với `Error` và giá trị khác. Verify: `pnpm test format` pass.
- [x] 3.3 Thêm vào `src/lib/display.test.ts`: `setDisplay` bỏ ký tự `' " \ ; { }` khỏi tên font, chặn cỡ chữ code trong 9–20 và làm tròn, snap zoom, ghi vào localStorage `gitdeck.display`; `handleZoomKey` cho `=`/`+`, `-`, `0` trả true và đổi zoom, phím khác trả false. Verify: `pnpm test display` pass.
- [x] 3.4 Sửa câu về file test trong `README.md` thành `src/**/*.test.{ts,tsx}` cho khớp `vite.config.ts`. Verify: đọc lại đoạn Tests trong README.

## 4. Token của GitHub CLI (Rust)

- [x] 4.1 Thêm test vào `src-tauri/src/gh_cli.rs` (chỉ unix): trỏ `GITDECK_GH` lần lượt tới đường dẫn không tồn tại → `Missing`, script thoát mã 1 → `SignedOut`, script in token có khoảng trắng → `Token` đã trim. Tất cả trong một test để không chạy song song với nhau. Verify: `cargo test --locked --manifest-path src-tauri/Cargo.toml gh_cli` pass.

## 5. Kiểm tra toàn bộ

- [x] 5.1 Chạy toàn bộ `pnpm test`, `pnpm build` (tsc kiểm type của file test) và `cargo test --locked --manifest-path src-tauri/Cargo.toml`. Verify: cả ba đều pass, số test tăng so với 38 frontend / 23 Rust.

## Workflow follow-up

- Archive change sau khi người dùng xem lại.
