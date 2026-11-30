# API Auto-Test theo mayday-test

Đã tích hợp nguyên bản [thanhngan283/mayday-test](https://github.com/thanhngan283/mayday-test) tại commit `e5e3fc3493731f20b34bec278492a656fa9c8a5d`: 9 suite Jest + Supertest, 1.606 case Week 1–9. Test script chỉ gọi HTTP thật, không import backend hoặc thay bằng app giả lập. Không sửa expected, response hoặc test case của upstream.

## Cài đặt và chạy

Chạy từ thư mục gốc dự án:

```powershell
npm install
npm run test:api:install
npm run test:api:verify
npm run test:api:list
npm run test:api:adapter
npm run test:api
```

- `test:api:install`: `npm ci --ignore-scripts` trong package upstream riêng, sử dụng lockfile gốc. Không thêm Jest vào runner Vitest hiện có.
- `test:api:verify`: kiểm tra SHA-256 của các file upstream đã pin, chuẩn hóa LF để chạy được trên Windows/Linux.
- `test:api:list`: dùng chính `npm test -- --listTests` của upstream; chỉ liệt kê 9 suite, không gửi HTTP hoặc kết nối database.
- `test:api:adapter`: kiểm tra adapter bằng backend HTTP và database tạm thật, độc lập với expected của workbook.
- `test:api`: build backend, tạo database tạm từ bản sao **schema-only**, seed role trong database mới, chạy backend thật, xác minh identity rồi gọi **`npm test` nguyên bản**. Sau cùng dừng backend và xóa database tạm, kể cả khi Jest thất bại. Giữ nguyên exit code khác 0 khi test không đạt.

Chạy một suite theo hướng dẫn upstream:

```powershell
npm run test:api -- --runTestsByPath tests/integration/week1/auth.integration.js
```

Yêu cầu: Node theo dự án, PostgreSQL CLI (`pg_dump`, `psql`, `createdb`, `dropdb`) có trong PATH, PostgreSQL local có schema MayDay và tài khoản có quyền tạo database. Runner lấy schema nguồn từ `TEST_SCHEMA_SOURCE_URL`, hoặc `DATABASE_URL` trong `.env`; chế độ tự tạo chỉ chấp nhận hostname loopback. Mật khẩu PostgreSQL truyền qua environment của tiến trình con, không in URL/secret ra console. Source database chỉ được đọc schema, không copy tài khoản hay hồ sơ.

Kết quả nằm ở `.data/api-contract/<run-id>/summary.json`; raw Jest JSON/log giữ trong cùng thư mục bị Git ignore. Runner dùng `--forceExit` cho Jest vì upstream không có lifecycle đóng Prisma adapter; backend và toàn bộ database tạm vẫn được runner dọn riêng.

## Kết quả xác minh

- Kiểm tra integrity: đủ 9 suite, đúng revision đã pin.
- Adapter thật: đã qua identity database/backend, role lookup, tạo fixture cơ sở, promote bác sĩ, xác thực, token hết hạn, khóa/mở tài khoản, từ chối xóa role baseline, xóa dữ liệu bệnh án liên quan và cleanup idempotent.
- Lượt chạy nguyên bản đầy đủ: **0/1.606 pass**. Jest đánh dấu 1.606 case failed do lỗi `beforeAll`; không có nghĩa đã thực thi và phát hiện 1.606 lỗi độc lập trong từng case.
- Week 1–5 (873 case): setup đăng ký tài khoản kỳ vọng code `1000`, backend thực tế trả `1001` khi HTTP 201.
- Week 6–9 (733 case): setup phụ thuộc templates/questions/options/answers không có trong 44 bảng native. Adapter trả lỗi `UNSUPPORTED_NATIVE_SCHEMA` rõ ràng, không trả fixture giả.

Xem [báo cáo tóm tắt](API_CONTRACT_TEST_RESULTS.json). Việc tích hợp runner đã hoàn tất; đạt toàn bộ workbook cần thay đổi hợp đồng/backend theo các khác biệt dưới đây, không chỉ cấu hình bộ test.

## Khác biệt hợp đồng đã biết

| Chủ đề | Workbook/upstream | Backend hiện tại |
|---|---|---|
| Tạo mới | Code `1000` | HTTP 201, code `1001` |
| Xác thực | JWT có `exp` | Opaque session token, TTL 2 giờ |
| Mật khẩu | Chấp nhận 6 ký tự | Tối thiểu 10 ký tự, tối đa 72 byte |
| Mã lỗi | `1002`, `1003`, `9992`… | Hợp đồng lỗi `2003`, `3003`, `3008`, `4004`… |
| Tạo nhân viên | `/api/auth/create-staff` | `/api/v1/auth/admin/create-staff` |
| Nhân viên | Phân công chi nhánh/khoa/phòng | Nhân viên chỉ có FK chi nhánh |
| Role | Có technician và ID quy định workbook | Chính sách ứng dụng hỗ trợ admin, bác sĩ, điều dưỡng, bệnh nhân |
| Biểu mẫu/OTP | Template, question, answer, OTP/reset | Không có kho lưu trữ tương ứng; nhiều API trả 501 |
| Upload | `file`, MinIO failure hook | `image`, private local storage |
| Xóa bệnh án | Có ca kỳ vọng cascade | Giữ hồ sơ theo chính sách backend hiện tại |

Fixture role technician và ID role workbook chỉ được seed trong database test mới để role lookup có dữ liệu thật. Điều này không bổ sung quyền technician vào ứng dụng và không sửa role của database nguồn. Xem [đối chiếu backend](API_SPEC_MAPPING.md).

## Adapter và bảo vệ database

Adapter nằm tại [`tests/api-contract/adapter.cjs`](../tests/api-contract/adapter.cjs). Mọi hook yêu cầu đúng tên database bắt đầu `mayday_test_`, hai cờ test, run ID và marker quyền sở hữu của run trong comment database. Adapter không lấy `DATABASE_URL`/`CONNECTION_STRING` làm fallback cho `TEST_DATABASE_URL`.

Trước request của suite, adapter kiểm tra cả kết nối DB của chính nó và `GET /api/v1/testing/identity` trên backend. Endpoint chỉ trả identity khi có đúng test flags, shared test key, database thật và marker run trùng nhau; mặc định trả 404 và không xuất hiện trong Swagger. Endpoint không thực hiện promote, xóa dữ liệu hoặc chạy SQL do client truyền vào.

Cleanup chỉ dùng PK/phone/token fixture cụ thể. Adapter chụp danh sách PK baseline trước suite và từ chối thay đổi/xóa các dòng baseline. Dữ liệu con được thu thập qua FK, kiểm tra ownership trước rồi xóa trong transaction; không TRUNCATE, không reset database nguồn. Hook chưa thể ánh xạ sang schema native trả lỗi rõ ràng. `softDeleteUser` được ánh xạ thành khóa tài khoản; khác biệt với soft-delete của workbook vẫn được giữ trong kết quả.

## Target test bên ngoài

Chỉ dùng một deployment **test riêng**, tuyệt đối không dùng hai domain production hiện tại. Backend test cần bản code có identity controller. Không đặt các cờ/key dưới đây vào project production.

Trên database test mới, do bạn sở hữu riêng cho run, đặt marker bằng quyền quản trị:

```sql
COMMENT ON DATABASE mayday_test_team_a IS
'{"owner":"mayday-upstream-contract","runId":"your-unique-run-id"}';
```

Backend test và máy chạy adapter phải dùng cùng database, run ID và key. Chuẩn bị các role và schema đúng với fixture đã nêu. Đặt trên backend test:

```dotenv
DATABASE_URL=postgresql://.../mayday_test_team_a
MAYDAY_TEST_ENV=1
MAYDAY_TEST_DB=1
MAYDAY_TEST_DB_NAME=mayday_test_team_a
MAYDAY_TEST_RUN_ID=your-unique-run-id
MAYDAY_TEST_BACKEND_KEY=your-random-secret-for-this-test-run
```

Máy chạy test, từ PowerShell tại thư mục gốc:

```powershell
$env:TEST_DATABASE_URL = 'postgresql://.../mayday_test_team_a'
$env:MAYDAY_TEST_BASE_URL = 'https://your-dedicated-test-backend.example'
$env:MAYDAY_TEST_CONFIRM_HOST = 'your-dedicated-test-backend.example'
$env:MAYDAY_TEST_TARGET_NAME = 'team-a-test'
$env:MAYDAY_TEST_ENV = '1'
$env:MAYDAY_TEST_DB = '1'
$env:MAYDAY_TEST_DB_NAME = 'mayday_test_team_a'
$env:MAYDAY_TEST_RUN_ID = 'your-unique-run-id'
$env:MAYDAY_TEST_BACKEND_KEY = 'your-random-secret-for-this-test-run'
npm run test:api:external
```

Runner tự đặt đường dẫn tuyệt đối `MAYDAY_TEST_ADAPTER`. External mode không tự tạo hoặc drop database. Hook expired-token hiện hỗ trợ file session nằm trong run directory local; remote Redis/session hook và các hook OTP/clock/MinIO không được giả lập để làm pass workbook.

Các lệnh kiểm thử hiện có (`npm test`, `npm run test:spec`, `npm run test:navigation`) vẫn giữ phạm vi cũ. Suite upstream chạy riêng qua `test:api`, không làm `npm test` thường lệ tự kết nối database hoặc target deploy.
