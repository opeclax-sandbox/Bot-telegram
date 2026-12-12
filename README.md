# Thiết kế hệ thống quản lý bot Telegram: gửi tin hàng loạt và API media

Tài liệu thiết kế cho hệ thống gồm nhiều bot Telegram, một backend và một dashboard quản trị trung tâm, bổ sung hai tính năng: gửi tin nhắn hàng loạt tới người dùng và lưu trữ media kèm API cung cấp ra bên ngoài.

## 1. Công nghệ đề xuất

| Thành phần | Lựa chọn | Lý do |
| --- | --- | --- |
| Bot | Python + aiogram 3 | Bất đồng bộ, quản lý nhiều bot dễ |
| Backend/API | FastAPI | Nhanh, tự sinh tài liệu API (Swagger) |
| Hàng đợi gửi tin | Redis + worker (ARQ hoặc Celery) | Kiểm soát tốc độ, thử lại, tạm dừng |
| CSDL | PostgreSQL | Lưu người dùng, chiến dịch, nhật ký gửi |
| Lưu media | MinIO (tương thích S3) trên chính VPS | Tự host, sau này chuyển S3/R2 dễ |
| Dashboard | React/Next.js (hoặc giao diện đơn giản trước) | Quản trị bot, chiến dịch, media |
| Triển khai | Docker Compose + Nginx/Caddy + HTTPS | Như SOP triển khai |

## 2. Tính năng gửi tin hàng loạt

### Luồng chiến dịch

1. Tạo chiến dịch: chọn bot, soạn nội dung (văn bản, ảnh/video/file từ thư viện media, nút bấm), chọn nhóm người nhận (tất cả, theo thẻ, ngôn ngữ, hoạt động gần đây).
2. Gửi thử cho tài khoản quản trị để xem trước.
3. Đặt lịch hoặc gửi ngay. Hệ thống chụp danh sách người nhận tại thời điểm đó.
4. Worker gửi qua hàng đợi, dashboard hiển thị tiến độ theo thời gian thực (đã gửi, lỗi, bị chặn).
5. Cho phép tạm dừng, tiếp tục, hủy; xuất báo cáo kết quả.

### Điểm kỹ thuật bắt buộc

- **Giới hạn tốc độ của Telegram:** tối đa khoảng 30 tin/giây cho mỗi bot, 1 tin/giây cho mỗi cuộc chat riêng. Đặt trần an toàn khoảng 20-25 tin/giây mỗi bot, dùng token bucket.
- **Lỗi 429:** đọc `retry_after`, chờ rồi gửi lại, không bỏ qua.
- **Lỗi 403 (người dùng chặn bot):** đánh dấu `blocked` và loại khỏi các lần gửi sau.
- **Idempotent:** mỗi bản ghi gửi (chiến dịch, người dùng) chỉ gửi một lần, khởi động lại worker không gửi trùng.
- **Dùng lại `file_id`:** upload media lên Telegram một lần cho mỗi bot, lấy `file_id` lưu lại, các lần sau gửi bằng `file_id` cho nhanh và nhẹ.

### Lưu ý chính sách

Bot chỉ nhắn được cho người đã bấm Start. Nên có lệnh `/stop` để hủy nhận tin và tôn trọng nó. Gửi tin rác hoặc quảng cáo ép buộc dễ khiến bot bị báo cáo và bị Telegram giới hạn hoặc khóa.

## 3. Tính năng lưu media và API ra bên ngoài

### Các endpoint đề xuất

| Method | Đường dẫn | Chức năng |
| --- | --- | --- |
| POST | `/v1/media` | Upload (multipart), trả về `id`, URL, hash |
| GET | `/v1/media` | Danh sách, lọc theo thẻ/loại/bot, phân trang |
| GET | `/v1/media/{id}` | Metadata (tên, loại, dung lượng, ngày tạo) |
| GET | `/v1/media/{id}/download` | Tải file hoặc chuyển hướng tới URL ký sẵn có hạn |
| DELETE | `/v1/media/{id}` | Xóa (có kiểm tra file đang dùng trong chiến dịch) |

### Bảo mật API

- **API key** theo từng đối tác/ứng dụng, chỉ lưu bản băm, có phạm vi quyền (chỉ đọc, đọc-ghi), thu hồi được.
- **URL ký có hạn** (presigned) cho tải xuống, không để bucket công khai.
- **Kiểm tra file:** giới hạn dung lượng và định dạng, xác thực loại file bằng nội dung thật (không tin đuôi file), đặt tên lưu ngẫu nhiên, tùy chọn quét virus (ClamAV).
- **Rate limit** theo API key, ghi log mọi lệnh gọi.
- **Chống trùng:** tính SHA-256 để không lưu file giống nhau hai lần.

## 4. Bảng dữ liệu chính

| Bảng | Nội dung chính |
| --- | --- |
| `admins` | Tài khoản quản trị, vai trò, 2FA |
| `bots` | Danh sách bot, token (mã hóa), trạng thái |
| `bot_users` | bot\_id, telegram\_id, trạng thái active/blocked/unsubscribed, thẻ |
| `campaigns` | Nội dung, nhóm nhận, lịch gửi, trạng thái |
| `campaign_deliveries` | Trạng thái từng lượt gửi, mã lỗi, thời điểm gửi |
| `media` | Khóa lưu trữ, mime, dung lượng, hash, `telegram_file_id` theo từng bot |
| `api_keys` | Bản băm khóa, phạm vi quyền, ngày thu hồi |
| `audit_logs` | Nhật ký mọi thao tác quản trị |

## 5. Lộ trình triển khai

1. **Nền tảng:** Docker Compose, DB, đăng nhập dashboard, thêm/quản lý nhiều bot.
2. **Người dùng bot:** thu thập người dùng khi Start, trạng thái, `/stop`.
3. **Media:** upload, thư viện, API công khai có key.
4. **Chiến dịch gửi hàng loạt:** hàng đợi, giới hạn tốc độ, tiến độ, tạm dừng/hủy.
5. **Hoàn thiện:** báo cáo, lịch gửi, audit log, giám sát, sao lưu.

## 6. Câu hỏi cần chốt

- Host trên VPS nào (hệ điều hành, RAM)?
- Dashboard làm giao diện web đầy đủ ngay hay bản đơn giản trước?
- Quy mô dự kiến: số bot và số người dùng?
