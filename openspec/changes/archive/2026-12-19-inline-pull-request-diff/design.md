# Design

## Context

Diff của pull request hiện qua `PullFileDialog`, dùng `ChangeDiff` (CodeMirror `MergeView`) với số dòng tuỳ chọn. Màu cú pháp đến từ `highlight()` với theme `github-light`/`github-dark` chọn lúc mở. Theme của app là các vai trò màu trong `roles` (`src/lib/theme.ts`); `applyTheme` đặt mỗi vai trò thành biến CSS `--<vai trò>` trên `<html>`, và file theme tuỳ chỉnh chỉ chấp nhận vai trò có trong `roles`.

## Goals / Non-Goals

**Goals:**

- Diff một cột dưới từng file, nhẹ đủ để hiện 100 file cùng lúc.
- Màu code theo theme, kể cả theme tuỳ chỉnh, và đổi theo khi đổi theme.

**Non-Goals:**

- Dạng một cột cho hộp thoại thay đổi local.
- Kiểm tra tương phản của màu code.

## Decisions

**Diff của pull request vẽ bằng bảng HTML, không dùng CodeMirror.** Patch đã là dạng một cột, nên chỉ cần vẽ từng dòng. Dạng một cột của `@codemirror/merge` (`unifiedMergeView`) vẽ dòng xoá bằng widget riêng, không nhận màu của Shiki, và một editor cho mỗi file là nặng khi có 100 file. Bảng gồm cột số cũ, cột số mới, và cột code có dấu `+`/`-`; số dòng và dấu có `select-none` để copy chỉ lấy code. Mỗi file cuộn ngang riêng, không xuống dòng.

**`patchRows(patch)` thay cho `patchSides`.** Trả mảng dòng `{ kind: hunk | context | add | del, text, old, new }`. Dòng `\ No newline…` bị bỏ, `\r` cuối dòng bị cắt.

**Tô màu bằng theme biến CSS của Shiki với tiền tố `--`.** `createCssVariablesTheme({ variablePrefix: '--' })` cho màu dạng `var(--token-keyword)`, và chữ thường là `var(--foreground)`, chính là biến của app. Thêm 9 vai trò `token-*` vào `roles`, mặc định suy ra bằng `same(...)`: keyword từ `violet`, string và string-expression từ `success`, comment từ `muted-foreground`, constant từ `warning`, function và link từ `primary`, parameter từ `foreground`, punctuation từ `subtle-foreground`. Vì màu là biến CSS nên đổi theme đổi màu ngay, không cần tô lại, và `highlight()` không còn cần biết giao diện sáng hay tối. Theme biến CSS có cả các biến ANSI và diff (`token-inserted`…), nhưng chúng chỉ dùng cho ngôn ngữ `ansi`/`diff`; khi chưa đặt, chữ lấy màu kế thừa.

**`tokenLines(text, path)` cho bảng diff.** Trả token theo từng dòng (`codeToTokensBase` vốn trả theo dòng). Cột code của dòng `@@` được tô như một dòng rỗng để không làm lệch trạng thái của grammar. Bỏ tô khi văn bản quá 200.000 ký tự, như khung diff local.

**Bỏ gạch chân bằng `highlightChanges: false` của `MergeView`.** Đó là tuỳ chọn có sẵn, tắt việc tô phần chữ thay đổi (vẽ bằng gradient 2 px ở chân chữ). Nền của dòng thay đổi vẫn giữ.

**Trạng thái thu gọn nằm trong `Files`.** Một `Record<path, boolean>` chỉ ghi các file người dùng đã bấm; còn lại mở trừ khi patch hơn 500 dòng. Thay đổi đọc qua hook `usePullPatches(details)` dùng lại bộ nhớ đệm theo `url` + `updatedAt`.

**Xoá phần không còn dùng.** `PullFileDialog`, `patchSides`, `lines` của `ChangeDiff`/`DiffContent`.

## Risks / Trade-offs

- [100 file, mỗi file hàng trăm dòng, làm tab Code chậm] → file hơn 500 dòng diff bắt đầu thu gọn; mỗi file tự tô màu khi nó được hiện.
- [Tô màu một cột trộn dòng cũ và dòng mới nên grammar có thể lệch ở chuỗi hay chú thích nhiều dòng] → chấp nhận; chỉ ảnh hưởng màu.
- [Màu code suy ra có thể kém tương phản trên nền `code` ở theme tuỳ chỉnh] → chủ theme đặt lại `token-*`; kiểm tra tương phản để lần sau.
