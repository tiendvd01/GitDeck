# Tasks

## 1. Tương phản và viền focus

- [x] 1.1 Trong `src/lib/theme.ts`, tách vòng đo của `parseThemeFile` thành hàm `contrastProblems(colors)` với bảng cặp màu ở design (4.5:1 cho chữ, 3:1 cho `ring`), và cho `parseThemeFile` gọi hàm này. Kiểm tra: test "warns about low contrast" hiện có vẫn qua, thêm test theme có `primary` gần trùng nền nhận cảnh báo `ring on background (needs 3:1)`.
- [x] 1.2 Thêm test trong `src/lib/theme.test.ts`: `contrastProblems(resolveColors(theme))` rỗng với từng theme trong `builtinThemes`. Sửa đúng các role chưa đạt của theme có sẵn (ít nhất `muted-foreground` của Paper, `muted-foreground` và `subtle-foreground` của One Dark Pro) bằng giá trị nhỏ nhất qua được test. Kiểm tra: test mới qua.
- [x] 1.3 Thay mọi viền focus `ring-[3px] ring-ring/40`, `ring-2 ring-ring/40` và `ring-ring/30` của nút, ô chuyển đoạn, dòng danh sách, ô tìm kiếm và các phần tử tự viết class bằng `ring-2 ring-ring`, kể cả ô nhập dùng `controlStyles`, và thêm viền này cho các mục menu thả xuống chỉ đổi nền khi focus. Kiểm tra: `rg "ring-ring/" src` không còn kết quả.
- [x] 1.4 Trong `src/features/work-items/list.tsx`, cho giờ cập nhật, tên repository và biểu tượng ghim của dòng đang chọn dùng `text-foreground`. Rà các dòng đang chọn khác dùng `bg-selection` (sidebar, Settings, panel Assignees, nhãn dòng Timeline) và sửa tương tự nếu có chữ phụ. Kiểm tra: thêm test trong `src/App.test.tsx` rằng dòng đang chọn có class đổi màu cho hai phần chữ đó.

## 2. Vùng bấm

- [x] 2.1 Đổi cỡ `icon-sm` trong `src/components/ui/button.tsx` thành 24 px và ô của `ToggleGroupItem` trong `src/components/ui/toggle-group.tsx` thành 24 px (sửa cả ghi chú kích thước). Rà các nút tự viết class thấp hơn 24 px và nâng lên. Kiểm tra: `rg "size-\[22px\]|h-\[22px\]|h-5\b" src` không còn kết quả nào là nút bấm được, trừ thanh của Timeline (ngoại lệ trong spec).

## 3. Hoàn tác bằng `⌘Z`

- [x] 3.1 Trong `src/App.tsx`, lưu hàm hoàn tác của lần Archive hoặc Snooze gần nhất vào một ref, thêm nhánh `⌘Z` vào `handleKey` sau kiểm tra `isTyping`, và xoá ref khi hoàn tác chạy (từ phím hoặc từ nút Undo). Kiểm tra: test mới trong `src/App.test.tsx` cho ba scenario của requirement "Hoàn tác thao tác triage bằng bàn phím".
- [x] 3.2 Thêm dòng `⌘Z` vào nhóm Actions của trang Shortcuts trong `src/features/settings/settings.tsx`. Kiểm tra: trang Shortcuts hiện dòng "Undo the last archive or snooze".

## 4. Bảng lệnh

- [x] 4.1 Tạo `src/features/workspace/command-palette.tsx`: `Dialog` với ô tìm `role="combobox"`, danh sách `role="listbox"`, lọc theo mọi từ đã gõ, mũi tên và Enter, dòng "No matching commands", phím tắt bên cạnh tên lệnh. Kiểm tra: `src/features/workspace/command-palette.test.tsx` phủ ba scenario của requirement "Lọc và chạy lệnh".
- [x] 4.2 Trong `src/App.tsx`, dựng mảng lệnh theo requirement "Lệnh có trong bảng", thêm hàm `runCommand(id, nguồn)` có chống lặp 250 ms giữa phím và menu, cho các nhánh phím tương ứng trong `handleKey` gọi qua `runCommand`, và mở bảng bằng `⌘K` trước kiểm tra Settings và `isTyping`. Kiểm tra: test mới trong `src/App.test.tsx` cho "Mở từ danh sách", "Đóng bằng Esc", "Gõ rồi Enter", "Không có item đang chọn" và "Item đã archive"; các test phím tắt hiện có vẫn qua.
- [x] 4.3 Thêm dòng `⌘K` vào nhóm Navigation của trang Shortcuts và mô tả bảng lệnh, `⌘Z` trong `README.md` nếu README có mục phím tắt. Kiểm tra: trang Shortcuts hiện dòng "Command palette"; diff README khớp spec.

## 5. Thanh menu macOS

- [x] 5.1 Trong `src-tauri/src/main.rs`, dưới `#[cfg(target_os = "macos")]`, dựng menu từ `Menu::default` theo design và phát sự kiện `menu` kèm id trong `on_menu_event`. Kiểm tra: `cargo check --locked --manifest-path src-tauri/Cargo.toml` qua.
- [x] 5.2 Thêm `onMenu(handler)` vào `src/api.ts` (bọc `listen('menu')`, không làm gì khi không chạy trong Tauri) và cho `App` gọi `runCommand(id)` khi nhận sự kiện. Kiểm tra: test mới trong `src/App.test.tsx` với `onMenu` giả cho scenario "Chọn Board trên menu Go" và "Phím tắt chỉ chạy lệnh một lần" (phím và sự kiện menu tới liền nhau chỉ bật tắt sidebar một lần).

## 6. Câu lỗi mất kết nối

- [x] 6.1 Trong `send()` của `src-tauri/src/github.rs`, thay lỗi kết nối bằng lỗi mang câu "Could not reach GitHub. Check your connection, then try again." không kèm nguyên nhân, giữ nguyên vòng thử lại. Kiểm tra: thêm test Rust gọi tới một cổng đã đóng và so đúng chuỗi `format!("{error:#}")`.

## 7. Kiểm tra tích hợp

- [x] 7.1 Chạy `pnpm test`, `pnpm build` và `cargo test --locked --manifest-path src-tauri/Cargo.toml`, kiểm tra cả ba đều qua.
- [x] 7.2 Chạy `pnpm dev` với cầu nối Tauri giả và dữ liệu giả (init script ở scratchpad, không chạm GitHub), mở bằng trình duyệt: Tab qua thanh công cụ để thấy viền focus, mở bảng lệnh bằng `⌘K` và chạy một lệnh, archive rồi `⌘Z`, xem dòng đang chọn và trang Settings ở một theme sáng và một theme tối. Chụp ảnh từng trạng thái. Kiểm tra: ảnh chụp khớp spec và bố cục không vỡ.
- [x] 7.3 Chạy `openspec validate improve-ui-ux --strict`, kiểm tra không có lỗi hay cảnh báo.
