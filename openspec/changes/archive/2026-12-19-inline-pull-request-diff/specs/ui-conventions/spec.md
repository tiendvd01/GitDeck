# Spec Delta

## ADDED Requirements

### Requirement: Màu code trong theme

Mỗi theme SHALL có các màu dùng để tô cú pháp code: `token-keyword`, `token-string`, `token-string-expression`, `token-comment`, `token-constant`, `token-function`, `token-parameter`, `token-punctuation` và `token-link`; chữ thường trong code dùng màu chữ chính. File theme tuỳ chỉnh SHALL đặt được từng màu này trong `colors`. Màu không được đặt SHALL suy ra từ các màu khác của theme đó.

#### Scenario: Theme có sẵn

- **WHEN** app dùng theme One Dark Pro
- **THEN** từ khoá trong code có màu `violet` của theme đó và chuỗi có màu `success` của theme đó

#### Scenario: Theme tuỳ chỉnh đặt màu từ khoá

- **WHEN** một file theme có `"colors": { "token-keyword": "#ff00ff" }`
- **THEN** theme được nạp không có cảnh báo về vai trò lạ, và từ khoá trong code có màu `#ff00ff`
