# Tasks

## 1. Lưu, đọc và so khớp

- [x] 1.1 Tạo `src/features/work-items/saved-views.ts`: kiểu `SavedView` (tên, view Inbox, chữ lọc, cả object `WorkFilters`, slug repository), đọc khoan dung từ khoá localStorage `gitdeck.saved-views` (bộ lọc đã lưu gộp lên `defaultFilters`), kiểm tra tên, đổi qua lại giữa view đã lưu và trạng thái danh sách, so khớp trạng thái, và hook giữ danh sách view. Kiểm tra: `npx vitest run src/features/work-items/saved-views.test.ts` qua, phủ dữ liệu hỏng, tên trống và tên trùng, áp và so khớp, repository không còn kết nối.

## 2. Giao diện

- [x] 2.1 Trong `src/features/work-items/filters.tsx`, thêm mục "Save as view…" vào menu của nút lọc (vô hiệu khi không có gì để lưu) và dialog đặt tên dùng `FormDialog`, dùng chung cho lưu mới và đổi tên. Kiểm tra: test ở 2.3 bấm mục này và thấy nó bị vô hiệu khi chưa lọc gì.
- [x] 2.2 Trong `src/features/workspace/layout.tsx`, thêm mục "Saved" giữa Inbox và GitHub project: mỗi view một `SidebarItem` kèm số item, hai nút đổi tên và xoá hiện khi rê chuột và khi focus, và bỏ đánh dấu dòng view Inbox khi một view đã lưu đang được chọn. Kiểm tra: test ở 2.3 tìm được dòng, số item và hai nút theo tên truy cập.
- [x] 2.3 Trong `src/App.tsx`, nối view đã lưu với trạng thái danh sách: lưu và đổi tên qua dialog (từ chối tên không hợp lệ), chọn, xoá kèm thông báo Undo, và ba lệnh mới của bảng lệnh. Kiểm tra: `npx vitest run src/App.test.tsx -t "Saved views"` qua với hai test: lưu → hiện ở sidebar → chọn lại áp bộ lọc → tên trùng bị từ chối; và đổi tên, xoá, Undo, lệnh của bảng lệnh, repository không còn kết nối.
- [x] 2.4 Mô tả view đã lưu trong `README.md` (mục 2 của "Use GitDeck" và đoạn về bảng lệnh). Kiểm tra: diff README khớp spec.

## 3. Kiểm tra tích hợp

- [x] 3.1 Chạy `npx tsc --noEmit`, kiểm tra không có lỗi ở các file của change này.
- [x] 3.2 Chạy `openspec validate saved-views --strict`, kiểm tra không có lỗi hay cảnh báo.
- [ ] 3.3 Sau khi các change đang làm song song xong, chạy `pnpm test` và `pnpm build`, kiểm tra cả hai đều qua.
- [ ] 3.4 Chạy app với dữ liệu giả, rê chuột và Tab qua một dòng ở mục "Saved" ở một theme sáng và một theme tối. Kiểm tra: hai nút hiện đúng chỗ, không đè lên tên, viền focus nhìn thấy được.
