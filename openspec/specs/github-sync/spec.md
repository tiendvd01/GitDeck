# github-sync Specification

## Purpose

GitDeck lấy issue và pull request của các repo đã kết nối từ GitHub về cơ sở dữ liệu local. Capability này quy định khi nào sync nền chạy, cách tránh tốn quota khi không có gì đổi, cách xử lý lỗi tạm thời và cách giữ quota cho thao tác của người dùng.

## Requirements

### Requirement: Sync nền theo trạng thái cửa sổ

GitDeck SHALL tự sync mọi repo khi lần sync gần nhất đã cách ít nhất 5 phút lúc cửa sổ có focus, hoặc ít nhất 20 phút lúc cửa sổ hiện nhưng không có focus. Khi cửa sổ bị ẩn (thu nhỏ hoặc không hiển thị), GitDeck SHALL không sync nền. Mốc "lần sync gần nhất" là lúc một lần sync bất kỳ (nền hoặc do người dùng) kết thúc.

#### Scenario: Cửa sổ có focus

- **WHEN** cửa sổ có focus và lần sync gần nhất kết thúc cách đây 5 phút
- **THEN** GitDeck bắt đầu sync nền trong vòng 30 giây

#### Scenario: Cửa sổ hiện nhưng không có focus

- **WHEN** cửa sổ hiện nhưng không có focus và lần sync gần nhất kết thúc cách đây 6 phút
- **THEN** GitDeck chưa sync nền
- **AND** GitDeck sync nền khi khoảng cách đạt 20 phút

#### Scenario: Cửa sổ bị ẩn

- **WHEN** cửa sổ bị thu nhỏ trong 1 giờ
- **THEN** GitDeck không sync nền trong thời gian đó

#### Scenario: Có focus lại khi đã quá hạn

- **WHEN** cửa sổ có focus lại và lần sync gần nhất đã cách ít nhất 5 phút
- **THEN** GitDeck sync nền ngay, không chờ chu kỳ kế tiếp

#### Scenario: Vừa sync bằng tay

- **WHEN** người dùng bấm Sync rồi 1 phút sau cửa sổ có focus lại
- **THEN** GitDeck không sync nền lúc đó

#### Scenario: Khởi động

- **WHEN** GitDeck mở và đã có ít nhất một repo
- **THEN** GitDeck sync nền một lần ngay khi khởi động

### Requirement: Request có điều kiện khi sync tăng dần

Khi sync tăng dần một repo (repo đã sync xong ít nhất một lần), GitDeck SHALL gửi request trang đầu của mỗi luồng (issues, pull requests) kèm ETag của lần trả lời trước cho cùng repo và luồng, nếu có. GitHub trả 304 thì GitDeck SHALL coi luồng đó không có gì mới và không đổi dữ liệu đã lưu.

#### Scenario: Không có gì đổi

- **WHEN** sync tăng dần một repo và GitHub trả 304 cho trang đầu của luồng pull requests
- **THEN** luồng pull requests kết thúc mà không đổi item nào
- **AND** lần sync được tính là thành công

#### Scenario: Có thay đổi

- **WHEN** GitHub trả 200 cho trang đầu kèm ETag mới
- **THEN** GitDeck lưu các item như hiện nay và lưu ETag mới cho repo và luồng đó

#### Scenario: Lần sync đầu tiên

- **WHEN** repo chưa sync xong lần nào
- **THEN** GitDeck không gửi ETag

#### Scenario: Trang không lưu được

- **WHEN** GitHub trả 200 kèm ETag nhưng GitDeck không lưu được trang đó
- **THEN** ETag cũ được giữ nguyên, để lần sau không nhận 304 cho dữ liệu chưa lưu

#### Scenario: Xoá repo

- **WHEN** người dùng xoá một repo khỏi GitDeck
- **THEN** ETag của repo đó cũng bị xoá

### Requirement: Mạng chậm không làm hỏng sync

GitDeck SHALL chỉ báo lỗi hết giờ khi 30 giây liền không nhận thêm dữ liệu từ GitHub, và SHALL không giới hạn tổng thời gian tải một phản hồi. Khi sync tăng dần, GitDeck SHALL đọc pull request theo trang 30 item và đọc tiếp trang sau cho tới mốc của lần sync trước. Sync lần đầu và luồng issues dùng trang 100 item.

#### Scenario: Tải chậm nhưng vẫn có dữ liệu

- **WHEN** một phản hồi mất hơn 30 giây để tải xong nhưng dữ liệu vẫn về đều
- **THEN** GitDeck đọc hết phản hồi và lần sync thành công

#### Scenario: Kết nối đứng

- **WHEN** GitHub không gửi thêm dữ liệu trong 30 giây
- **THEN** request báo lỗi và GitDeck vẫn hiện dữ liệu đã lưu

#### Scenario: Nhiều pull request đổi

- **WHEN** hơn 30 pull request đổi kể từ lần sync trước
- **THEN** GitDeck đọc tiếp các trang sau và lưu đủ các pull request đó

### Requirement: Thử lại khi GitHub lỗi tạm thời

Với request chỉ đọc (REST GET và GraphQL query), khi GitHub trả 502, 503 hoặc 504, hoặc không kết nối được, GitDeck SHALL thử lại tối đa 2 lần, lần lượt sau 250 ms và 1 giây, rồi mới báo lỗi. GitDeck SHALL không tự thử lại GraphQL mutation, và không thử lại theo cách này khi bị rate limit.

#### Scenario: Lỗi một lần rồi thành công

- **WHEN** GitHub trả 502 cho một request sync rồi trả 200 ở lần thử lại
- **THEN** sync tiếp tục bình thường và không hiện lỗi

#### Scenario: Lỗi cả ba lần

- **WHEN** GitHub trả 503 cho cả request đầu và hai lần thử lại
- **THEN** GitDeck báo lỗi như hiện nay

#### Scenario: Mutation không thử lại

- **WHEN** gửi một comment và GitHub trả 502
- **THEN** GitDeck báo lỗi ngay và không gửi lại mutation

#### Scenario: Lỗi khác không thử lại

- **WHEN** GitHub trả 401 hoặc 404
- **THEN** GitDeck báo lỗi ngay như hiện nay

### Requirement: Giữ quota cho thao tác của người dùng

Trước mỗi request của sync nền, nếu lần trả lời gần nhất của GitHub cho cùng token và cùng nhóm quota REST (core) cho thấy còn dưới 10% quota và giờ reset chưa tới, GitDeck SHALL dừng sync nền tới giờ reset. Trang đã lưu được giữ lại, repo không bị ghi lỗi, và sync do người dùng bấm vẫn chạy.

#### Scenario: Quota xuống thấp khi sync nền

- **WHEN** sync nền đang chạy và GitHub báo còn 400 trên 5000 request REST cho token đang dùng
- **THEN** sync nền dừng trước request kế tiếp
- **AND** repo không hiện lỗi sync

#### Scenario: Người dùng bấm Sync khi quota thấp

- **WHEN** quota REST còn dưới 10% và người dùng bấm Sync
- **THEN** sync vẫn chạy cho tới khi GitHub thật sự báo rate limit

#### Scenario: Qua giờ reset

- **WHEN** giờ reset đã qua
- **THEN** sync nền chạy lại bình thường ở lần đến hạn kế tiếp

#### Scenario: Chưa biết quota

- **WHEN** GitDeck chưa nhận trả lời nào từ GitHub cho token đó kể từ khi mở app
- **THEN** sync nền chạy bình thường
