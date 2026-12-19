# Spec Delta

## MODIFIED Requirements

### Requirement: Giới hạn độ rộng panel

Độ rộng panel SHALL nằm trong khoảng 360 đến 1200 point, mặc định 440 point. Ở bố cục rộng, panel SHALL chừa ít nhất 320 point cho list hoặc board bên cạnh. Ở bố cục hẹp, panel SHALL không rộng hơn workspace. Khi panel đang hiện hẹp hơn độ rộng đã nhớ vì cửa sổ không đủ chỗ, một lần resize SHALL bắt đầu từ độ rộng đang hiện.

#### Scenario: Kéo quá giới hạn

- **WHEN** người dùng kéo mép quá 1200 point hoặc dưới 360 point
- **THEN** panel dừng ở 1200 point hoặc 360 point

#### Scenario: Cửa sổ nhỏ

- **WHEN** bố cục rộng còn ít chỗ hơn độ rộng panel cộng 320 point
- **THEN** panel hẹp lại để list hoặc board còn giữ 320 point

#### Scenario: Resize khi panel đang bị ép hẹp

- **WHEN** độ rộng đã nhớ là 1200 point, panel đang hiện 800 point vì cửa sổ nhỏ, và người dùng kéo mép sang phải 100 point
- **THEN** panel rộng 700 point
