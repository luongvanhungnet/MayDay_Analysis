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

Bộ kiểm thử trình duyệt `npm run test:web` cũng nhận `MAYDAY_CLOUD_SCHEMA`. Cả hai bộ test tạo database tạm trên PostgreSQL local. Có thể xuất cấu trúc cloud vào tệp riêng bằng `npm run db:dump -- .data/cloud-snapshot.sql`.

Để chạy một tuần, build rồi truyền đường dẫn suite cho runner.

```bash
npm run build
node scripts/run-local.mjs week1/
```

## Khởi động API

Cấu hình `DATABASE_URL` và `JWT_SECRET` trong `.env` ở thư mục gốc hoặc trong môi trường tiến trình. Các biến môi trường tiến trình được ưu tiên. Chạy `npm run dev` để phát triển hoặc `npm run build` rồi `npm run start -w @mayday/api` để chạy bản build. API lắng nghe tại `127.0.0.1:3000` mặc định. Có thể cấu hình `HOST`, `PORT` và `UPLOAD_DIR`.

Với tài khoản PostgreSQL cloud chỉ có quyền đọc và ghi bản ghi, đặt `DATABASE_URL` trỏ thẳng tới cloud. Ứng dụng nhận diện schema gốc và sử dụng các bảng, hàm sẵn có cho phiên đăng nhập, tiếp nhận, lần khám, mẫu khám, UAS7, tổn thương, ảnh, đơn thuốc, chỉ định và hộp thư. `db/cloud-to-local.sql` phục vụ kiểm thử tương thích với API mở rộng trong môi trường có quyền DDL.

Chạy `npm run start:cloud` để build, khởi động API bằng `CONNECTION_STRING` và mở web tại `http://127.0.0.1:4173/login`. Lệnh dùng `.env` ở thư mục gốc, nhận `PORT` và `WEB_PORT`, và chạy web với dữ liệu thật.

Trong schema gốc, bác sĩ xem mẫu đang chia sẻ hoặc của mình tại `/staff/templates`; chỉ được sửa bản nháp mình sở hữu. Quản trị xem toàn bộ danh mục tại `/admin/templates` và mở trình biên soạn cho mẫu bệnh án; các thao tác vẫn tuân ràng buộc tác giả của database. Mẫu phân loại chỉ được xem trước. Phiếu bệnh nhân tự gửi lưu câu trả lời để bác sĩ xem khi tiếp nhận. Yêu cầu tự gửi được đưa về chi nhánh từ lần khám trước, hoặc `MAYDAY_CLINIC_BRANCH_ID` của bản triển khai nếu chưa có lần khám. Khi chưa xác định được chi nhánh, nhân viên có thể tiếp nhận bằng số điện thoại của bệnh nhân tại cơ sở mình.

Schema gốc gắn ảnh với hồ sơ và vị trí tổn thương. `UPLOAD_DIR` cần nằm trên kho tệp riêng có thể lưu bền vững giữa các lần khởi động để mở lại ảnh đã tải từ website. Nhật ký UAS7 và tổn thương dùng hồ sơ mạn tính. Xét nghiệm chỉ được chọn từ danh mục của database theo loại hồ sơ. OTP vẫn cần cấu hình nhà cung cấp SMS. Hộp thư hoạt động qua PostgreSQL, còn thông báo đẩy trên trình duyệt cần một nhà cung cấp push.

`CONNECTION_STRING` được dùng để xuất cấu trúc cloud. Trên `/api/health`, `data.ok` xác nhận kết nối, `data.native_schema` cho biết API đang dùng schema gốc và `data.schema_ready` kiểm tra nhóm bảng cần thiết của chế độ đang chạy.

Mẫu **Phiếu khám mề đay – Chuyên môn** (`KHAM_MAY_DAY_CHUYEN_MON`) có 338 trường trong 13 mục, dựa trên tab Chuyên môn của `giao_dien_bac_si.html`. Nhập mẫu trên PostgreSQL schema gốc có sẵn mẫu `KHAM_MAY_DAY_DEMO` bằng `node --env-file=.env scripts/import-doctor-encounter-template.mjs`. Thêm `--cloud` để dùng `CONNECTION_STRING`. Lệnh có thể chạy lại mà không tạo mẫu trùng. Khi tạo hồ sơ **Tùy chỉnh**, chọn mẫu Chuyên môn. Sau khi tiếp nhận, bác sĩ nhập thông tin trong **Câu trả lời → Sửa câu trả lời**.

Phiếu khám dùng schema PostgreSQL hiện có. Backend lưu phiếu và đáp án qua `phieutraloi`, `cautraloi` và `cautraloiluachon`.

Xem [cấu hình lựa chọn Khám lần đầu / Đã từng khám](docs/NATIVE_INTAKE_VISIT_TYPE.md) cho luồng tiếp nhận trên schema gốc.

Nhà cung cấp OTP nhận HTTPS POST với `phone`, `otp` và `expires_in` qua `OTP_DELIVERY_URL`. Nếu có, `OTP_DELIVERY_TOKEN` sẽ được gửi làm Bearer token. Chế độ kiểm thử dùng adapter cục bộ. Backend lưu và quản lý nội dung thông báo, thiết bị đăng ký FCM và tệp ảnh cục bộ. Việc kết nối dịch vụ gửi push cần được kiểm thử riêng. Quy tắc phân loại bệnh án cần được bác sĩ cung cấp trước khi dùng thực tế.
