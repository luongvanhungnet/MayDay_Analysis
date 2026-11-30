# Hướng dẫn chạy test MayDay

Tất cả lệnh dưới đây chạy bằng PowerShell tại **thư mục gốc dự án**, nơi có `package.json`.

## 1. Chọn bộ kiểm thử

| Mục đích | Lệnh | Có cần database? |
|---|---|---|
| Kiểm tra kiểu TypeScript | `npm run typecheck` | Không |
| Unit test và kiểm thử React hiện có | `npm test` | Mặc định không; test database riêng được bỏ qua nếu chưa đặt `TEST_DATABASE_URL` |
| Kiểm tra build API và web | `npm run build` | Không cần kết nối database |
| Kiểm thử HTTP các API hiện được hỗ trợ | `npm run test:spec` | Có, runner tự tạo database tạm local từ schema nguồn |
| Bộ 1.606 case của `mayday-test` | `npm run test:api` | Có, runner tự tạo database tạm local từ schema nguồn |
| Kiểm tra adapter của bộ `mayday-test` | `npm run test:api:adapter` | Có, dùng backend thật và database tạm local |
| Kiểm tra luồng điều hướng trên trình duyệt | `npm run test:navigation` | Dùng API fixture; không ghi database |

`npm test` và `npm run test:api` là hai lệnh khác nhau. Bộ Jest 1.606 case chạy riêng, không tự chạy khi gọi `npm test` ở thư mục gốc.

## 2. Chuẩn bị môi trường

### Node.js và dependency

Dùng Node.js **22.12.0 trở lên** theo `package.json` của dự án:

```powershell
node --version
npm install
```

Để chạy bộ test tham chiếu, cài thêm dependency riêng của bộ test:

```powershell
npm run test:api:install
```

Lệnh này chạy `npm ci --ignore-scripts` trong `tests/api-contract/upstream`, dùng lockfile đã pin của repository tham chiếu.

### PostgreSQL cho các bài test HTTP thật

Máy cần có PostgreSQL local và các công cụ sau trong `PATH`:

```powershell
Get-Command pg_dump, psql, createdb, dropdb
```

Nếu chưa tìm thấy, thêm thư mục `bin` của PostgreSQL đã cài vào `PATH` của terminal hiện tại. Ví dụ, với đường dẫn thực tế tương ứng trên máy bạn:

```powershell
$env:Path = 'D:\program\postgreSQL\bin;' + $env:Path
```

Database `mayday` local phải đã được khôi phục schema từ bản backup theo [README](../README.md). Dự án không tự migration hoặc seed lại database nguồn.

Trong `.env`, `DATABASE_URL` phải trỏ đến PostgreSQL **local** và tài khoản có quyền tạo database. Ví dụ cấu trúc, thay bằng thông tin thật trên máy bạn:

```dotenv
DATABASE_URL=postgresql://postgres:YOUR_LOCAL_PASSWORD@localhost:5432/mayday?schema=public
```

Với `test:api`, có thể chỉ định nguồn schema riêng qua biến môi trường thay vì sửa `.env`:

```powershell
$env:TEST_SCHEMA_SOURCE_URL = 'postgresql://postgres:YOUR_LOCAL_PASSWORD@127.0.0.1:5432/mayday?schema=public'
```

Giá trị ví dụ không phải mật khẩu mặc định. Không commit `.env` hoặc chuỗi kết nối thật vào repository.

## 3. Test chạy trên database nào?

Chế độ tự động của `npm run test:api` hoạt động như sau:

1. Đọc **schema-only** từ database local nguồn, ví dụ `localhost:5432/mayday`.
2. Tạo database mới có tên dạng `mayday_test_contract_<timestamp>_<mã-run>`.
3. Seed role và tạo fixture riêng trong database mới; không sao chép tài khoản, mật khẩu hay bệnh án từ database nguồn.
4. Khởi động một tiến trình backend thật trên cổng loopback trống, trỏ vào database mới.
5. Adapter kiểm tra database thực tế, marker của lượt chạy và identity của backend trước khi suite gửi request.
6. Chạy Jest; sau đó dừng backend và drop đúng database vừa tạo, kể cả khi test thất bại.

**Không cần bật `npm run dev` trước khi chạy `test:api`. Không dùng URL Vercel production làm target.** Runner tự động chỉ chấp nhận nguồn schema loopback, không lấy `CONNECTION_STRING` cloud làm fallback.

`npm run test:spec` là bộ HTTP native hiện có: cũng tạo database tạm từ schema nguồn, tên dạng `mayday_test_spec_<timestamp>`, và xóa sau khi chạy. Lệnh này đọc `DATABASE_URL` từ môi trường chạy; kiểm tra giá trị đang dùng là local trước khi chạy.

`test:api:external` là chế độ riêng dành cho deployment test đã được chuẩn bị. Chế độ này không tự tạo/xóa database; xem [cấu hình external chi tiết](API_CONTRACT_TESTS.vi.md#target-test-bên-ngoài). Không cần dùng chế độ external cho các bước local trong hướng dẫn này.

## 4. Kiểm tra nhanh dự án hiện tại

```powershell
npm run typecheck
npm test
npm run build
```

Nếu không cấu hình `TEST_DATABASE_URL`, integration test cần database riêng có thể được báo `skipped`; điều này không có nghĩa các bài kiểm thử HTTP đã được chạy. Dùng `test:spec` để kiểm tra HTTP thật bằng database tạm.

## 5. Chạy bộ API native hiện tại

```powershell
npm run test:spec
```

Bộ này kiểm tra đủ 92 chức năng được đăng ký: ít nhất một request HTTP thành công cho từng **67 chức năng đã ánh xạ**, cùng phản hồi **501 cho 25 chức năng chưa hỗ trợ**, và các tình huống phân quyền, tranh nhận ca, UAS trùng ngày, upload và rollback.

Xem kết quả tại [`docs/spec-api-test-results.json`](spec-api-test-results.json). Mốc 67/67 thành công chỉ áp dụng cho chức năng đã triển khai, không có nghĩa toàn bộ 92 chức năng đã hoạt động.

## 6. Chạy bộ 1.606 case tham chiếu

Nguồn: [thanhngan283/mayday-test](https://github.com/thanhngan283/mayday-test), revision `e5e3fc3493731f20b34bec278492a656fa9c8a5d`. Bộ test gốc được giữ nguyên trong `tests/api-contract/upstream`.

### Kiểm tra nguồn và liệt kê suite

```powershell
npm run test:api:verify
npm run test:api:list
```

- `verify`: kiểm tra hash các file upstream, tránh thay đổi expected mà không phát hiện.
- `list`: liệt kê 9 suite Week 1–9; không cần database, không gửi HTTP.

### Kiểm tra adapter trước

```powershell
npm run test:api:adapter
```

Lệnh này kiểm tra identity database/backend, role, promote tài khoản fixture, đăng nhập, token hết hạn, khóa/mở tài khoản, bảo vệ dòng baseline và dọn fixture liên quan. Adapter đạt không đồng nghĩa backend đã tương thích toàn bộ workbook.

### Chạy một tuần

```powershell
npm run test:api -- --runTestsByPath tests/integration/week1/auth.integration.js
```

Đường dẫn sau `--runTestsByPath` được tính trong package upstream. Để chạy tuần khác, dùng tên file được liệt kê bởi `npm run test:api:list`.

### Chạy toàn bộ

```powershell
npm run test:api
$LASTEXITCODE
```

Exit code `0` nghĩa là đạt; khác `0` nghĩa là có lỗi test hoặc lỗi khởi tạo. Runner giữ nguyên trạng thái thất bại, không biến các case không tương thích thành pass.

## 7. Xem báo cáo và đọc kết quả

Mỗi lượt chạy tạo thư mục:

```text
.data/api-contract/<run-id>/
  schema.sql         Bản sao schema-only
  summary.json       Tổng hợp số case và nguyên nhân
  jest-results.json  Kết quả Jest chi tiết
  jest-output.log    Output gốc của Jest
```

Các file kết quả Jest được tạo khi runner đã chạy tới bước gọi Jest. Lệnh liệt kê, kiểm tra adapter hoặc lỗi preflight có thể không có các file này. Database tạm bị xóa sau test; báo cáo trong `.data` vẫn được giữ và không được Git theo dõi.

Đọc báo cáo tổng hợp gần nhất bằng PowerShell:

```powershell
$reportFile = Get-ChildItem .data/api-contract -Recurse -File -Filter summary.json |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
$report = Get-Content -LiteralPath $reportFile.FullName -Raw | ConvertFrom-Json
$report | Select-Object timestamp, total, passed, failed, pending
```

Lượt chạy đã lưu trong [`API_CONTRACT_TEST_RESULTS.json`](API_CONTRACT_TEST_RESULTS.json) báo **0/1.606 pass** vì lỗi ở `beforeAll`:

| Nhóm | Số case bị chặn | Nguyên nhân setup |
|---|---:|---|
| Week 1–5 | 873 | Upstream kỳ vọng code tạo tài khoản `1000`, backend trả `1001` khi HTTP 201 |
| Week 6–9 | 733 | Thiếu schema templates/questions/options/answers mà fixture upstream yêu cầu |

Đây là lỗi setup chung của suite, **chưa phải 1.606 lỗi độc lập của từng case**. Các khác biệt khác gồm JWT so với session token, quy tắc mật khẩu, mã lỗi, route tạo nhân viên và field upload. Chi tiết tại [API_CONTRACT_TESTS.vi.md](API_CONTRACT_TESTS.vi.md).

## 8. Kiểm thử trình duyệt

Ở terminal thứ nhất, bật web dành cho browser smoke:

```powershell
npm run dev -w @mayday/web -- --port 5186 --strictPort
```

Ở terminal thứ hai, tại thư mục gốc:

```powershell
npm run test:navigation
```

Script dùng Playwright và Edge trên Windows nếu có. Máy khác cần cài Chromium bằng `npx playwright install chromium`, hoặc đặt `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. Có thể đổi địa chỉ web bằng `NAVIGATION_BASE_URL`.

Browser smoke chặn request `/api/v1/*` và trả fixture để kiểm tra điều hướng. Kết quả/ảnh chụp nằm trong `.data/navigation-check/`. Bộ này không thay thế kiểm thử HTTP thật hoặc chứng minh mọi API đều hoạt động.

## 9. Xử lý lỗi thường gặp

| Hiện tượng | Cách kiểm tra |
|---|---|
| Không tìm thấy Jest của upstream | Chạy `npm run test:api:install` |
| Không tìm thấy `pg_dump`/`psql`/`createdb`/`dropdb` | Kiểm tra PostgreSQL `bin` trong `PATH` |
| Lỗi tạo database tạm | Tài khoản PostgreSQL local cần `CREATEDB` hoặc quyền quản trị phù hợp |
| Nguồn schema không phải loopback | Kiểm tra `TEST_SCHEMA_SOURCE_URL` và `.env`; không thay bằng cloud production |
| Không xác minh được database/backend | Kiểm tra identity, tên database, run ID và key; không bỏ qua preflight |
| `Expected: "1000"`, `Received: "1001"` | Khác hợp đồng API, không phải lỗi kết nối database |
| `UNSUPPORTED_NATIVE_SCHEMA` | Fixture yêu cầu phần schema/dịch vụ chưa tồn tại; xem báo cáo tương thích |
| Không thể drop database sau test | Runner sẽ in tên database tạm cần kiểm tra; chỉ dọn đúng database của lượt chạy đó |
| Trang browser smoke không mở được | Kiểm tra web đang chạy ở cổng 5186 hoặc đúng `NAVIGATION_BASE_URL` |

Không sửa expected hoặc trả fixture giả chỉ để làm bộ test pass. Khi thay đổi hợp đồng API, đối chiếu đặc tả và cập nhật tài liệu tương ứng trước khi đánh giá lại kết quả.
