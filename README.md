# MayDay API

Backend NestJS 11 kết nối PostgreSQL qua `pg`. Các endpoint dùng tiền tố `/api` theo [đặc tả hiện hành](docs/API_SPEC.md). [Báo cáo đối chiếu PostgreSQL cloud](docs/API_DATABASE_CLOUD.md) ghi lại cấu trúc và các phần còn thiếu trước khi triển khai.

## Bản dump và migration

- `db/cloud-schema.sql` chứa cấu trúc schema `public` từ PostgreSQL cloud 17.10. Có thể cập nhật bản dump bằng `npm run db:dump` với `CONNECTION_STRING` trong `.env` và `pg_dump` phiên bản 17 trở lên.
- `db/migration.sql` bổ sung lưu vết hủy hồ sơ, OTP với hạn dùng và số lần thử, phiếu khám và câu trả lời, quy tắc phân loại do bác sĩ cung cấp, quan hệ tổ chức, chỉ định xét nghiệm và thông báo.
- `db/cloud-to-local.sql` cập nhật một bản sao schema cloud đã có các bảng phiếu tiếng Việt. Mẫu, phần, câu hỏi, lựa chọn và câu trả lời của API lưu trong các bảng đó. Các view giữ giao diện SQL của backend. Mẫu do API quản lý dùng loại `PHIEU_KHAM_API`. Migration giữ `taikhoan.deleted_at` và tạo bảng nối ảnh với `cautraloi`. Mẫu và phiếu cloud có sẵn chưa được chuyển sang quy trình API.
- `db/check.sql` tạo dữ liệu mẫu trên bản sao cục bộ để xác nhận ràng buộc OTP, tính duy nhất của câu trả lời và việc giữ hồ sơ lẫn tệp sau khi hủy. Dữ liệu mẫu được rollback.

## Kiểm thử cục bộ

Cần Node.js 22.12 trở lên, PostgreSQL 17 hoặc 18 trên cổng cục bộ và các lệnh `psql`, `createdb`, `dropdb`. Cấu hình `PGUSER`, `PGPASSWORD` và `PGPORT` cho tài khoản PostgreSQL cục bộ có quyền tạo database.

```bash
npm ci
npm run test:sql
npm run test:api
```

Runner tạo database tại `127.0.0.1`, khôi phục cấu trúc, áp dụng migration hai lần và chạy kiểm tra SQL. Kiểm thử API tiếp tục seed dữ liệu tối thiểu, khởi động NestJS và chạy Jest của `mayday-test` ở commit `d261dbfacd58b6a9265816f2153f120687e97c20`. Runner kiểm tra commit và trạng thái mã nguồn trước và sau khi chạy. Biến `MAYDAY_SUITE` chọn một bản clone đã có. Kết quả và log ở `.data/runs/`. Mỗi database kiểm thử được xóa khi lần chạy kết thúc.

Để chạy cùng bộ test trên schema cloud, dùng dump chỉ chứa schema `public` từ phiên bản cloud cần kiểm tra. Runner dùng `db/cloud-to-local.sql` khi có đường dẫn này.

```bash
MAYDAY_CLOUD_SCHEMA=/path/to/cloud-snapshot.sql npm run test:api
```

Để chạy một tuần, build rồi truyền đường dẫn suite cho runner.

```bash
npm run build
node scripts/run-local.mjs week1/
```

## Khởi động API

Cấu hình `DATABASE_URL` tới database đã áp dụng migration và `JWT_SECRET` trong môi trường tiến trình. Chạy `npm run build` rồi `npm run start -w @mayday/api`. API lắng nghe tại `127.0.0.1:3000` mặc định. Có thể cấu hình `HOST`, `PORT` và `UPLOAD_DIR`.

Nhà cung cấp OTP nhận HTTPS POST với `phone`, `otp` và `expires_in` qua `OTP_DELIVERY_URL`. Nếu có, `OTP_DELIVERY_TOKEN` sẽ được gửi làm Bearer token. Chế độ kiểm thử dùng adapter cục bộ. Backend lưu và quản lý nội dung thông báo, thiết bị đăng ký FCM và tệp ảnh cục bộ. Việc kết nối dịch vụ gửi push cần được kiểm thử riêng. Quy tắc phân loại bệnh án cần được bác sĩ cung cấp trước khi dùng thực tế.
