# Kiểm tra độ trễ và N+1 — 16/11/2026

## Kết luận

`GET /api/v1/medical_records/all` không có N+1 theo số lần gọi database. Trong code hiện tại, xác thực đọc Redis rồi chạy một SELECT tài khoản. Phần danh sách chạy hai SELECT cố định (dữ liệu và tổng số), nằm trong một transaction. Số query không tăng theo số hồ sơ trả về.

Có một luồng dạng N+1 HTTP ở tab Điều trị: tải danh sách đơn thuốc, sau đó mỗi `PrescriptionItems` tự tải chi tiết của một đơn. Luồng này cần tối ưu riêng; không được gọi từ API danh sách hồ sơ.

## Đo thực tế trên API Vercel

Đăng nhập bằng tài khoản bác sĩ kiểm thử đã được tạo trong phiên làm việc; chỉ đọc dữ liệu, không ghi bệnh án. Token kiểm tra đã được đăng xuất. Báo cáo chỉ lưu thời gian, trạng thái và số dòng, không lưu token/nội dung bệnh án.

| Request | Số dòng | Thời gian nhận đủ phản hồi |
|---|---:|---:|
| `/data/schema` | 39 bảng metadata | 1.636 s; 1.942 s |
| `/medical_records/all?page=1&limit=1` | 1 | 2.394 s; 2.207 s |
| `/medical_records/all?page=1&limit=10` | 5 | 2.125 s |
| `/medical_records/all?page=1&limit=25` | 5 | 1.819 s; 5.390 s |

Đây là mẫu đo nhỏ từ máy kiểm tra, không phải p95/p99 hay thời gian SQL thuần. Mẫu hiện tại chỉ có 5 hồ sơ nên không thay cho kiểm tra tải lớn. Header các phản hồi ghi `hkg1::iad1`; Vercel giải thích `x-vercel-id` chứa vùng đi qua và vùng thực thi function: https://vercel.com/docs/headers/request-headers. `iad1` là Washington, D.C.: https://vercel.com/docs/regions.

## Theo dõi query database

Đo bằng Prisma query events trên cloud database cấu hình qua `CONNECTION_STRING` trong workspace, gọi trực tiếp cùng `NativeService.list`. Đây không phải profiler chạy bên trong instance Vercel. Không in SQL parameters hoặc dữ liệu bệnh nhân.

| Limit | Dòng trả về | SELECT phần danh sách | Thứ tự SQL | Tổng thời gian từ máy kiểm tra |
|---:|---:|---:|---|---:|
| 1 | 1 | 2 | BEGIN → SELECT → SELECT COUNT → COMMIT | 1.137 s |
| 10 | 5 | 2 | BEGIN → SELECT → SELECT COUNT → COMMIT | 0.810 s |
| 25 | 5 | 2 | BEGIN → SELECT → SELECT COUNT → COMMIT | 0.908 s |

`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` trên chính câu SELECT danh sách do Prisma phát ra ghi nhận planning 2.301 ms và execution **0.798 ms**, với 5 hồ sơ. Có correlated subquery lấy nhãn người bệnh: subplan lặp 5 lần bên trong cùng câu SQL; không có 5 lượt request database riêng. Với lượng dữ liệu hiện tại, chưa có bằng chứng cần thêm index hoặc thay schema.

Chênh lệch lớn giữa thời gian thực thi SQL và thời gian quan sát qua Prisma cho thấy cần ưu tiên đo network, pool và các lượt trao đổi transaction. Không thể từ phép đo này tách chính xác bao nhiêu ms thuộc Redis, pool, mạng hoặc cold start của Vercel. URL cloud database hiện không cho suy ra chắc chắn region, nên chưa có cơ sở chọn sẵn region thay thế `iad1`.

## Các điểm cần tối ưu, theo ưu tiên

1. Đo server timing riêng cho Redis, truy vấn tài khoản, list/count và bootstrap; không ghi token hoặc query parameters. So sánh request warm với cold trước khi kết luận cold start là nguyên nhân chính.
2. Kiểm tra region thực tế của PostgreSQL và Redis, đặt API gần hai dịch vụ này. Không chọn region chỉ dựa vào vị trí người dùng. Hướng dẫn: https://vercel.com/docs/functions/configuring-functions/region.
3. Giảm lượt trao đổi list/count: hiện phần này có BEGIN/COMMIT ngoài hai SELECT. Có thể dùng một câu SQL trả dữ liệu và tổng, nhưng cần giữ đúng phân quyền, lọc, bigint và tổng số khi trang yêu cầu không có dòng; không bỏ transaction tùy tiện nếu cần giữ hành vi nhất quán.
4. `RecordsPage` đã tải chi tiết hồ sơ; `RecordDetail` lại tải cùng endpoint. Ngoài ra, summary, kết quả xét nghiệm và lịch sử đều tải ngay cả khi người dùng chưa mở tab. Truyền dữ liệu đã có và chỉ tải tab cần thiết sẽ giảm request và các lần xác thực/Redis đi kèm.
5. `PrescriptionHistory` render N `PrescriptionItems`; mỗi component gọi `/data/chitietdonthuoc` riêng ngay khi mount, kể cả `<details>` chưa mở. Nên tải gộp có kiểm tra quyền hoặc chỉ tải chi tiết khi mở từng đơn. Đây là N+1 HTTP được xác nhận từ code.

Các vị trí mã nguồn:

- [`NativeService.authenticate/list/rowLabel`](../apps/api/src/native/native.service.ts).
- [`SpecService.list`](../apps/api/src/spec/service.ts): chỉ ánh xạ kết quả, không gọi query trong `.map`.
- [`RecordsPage`, `RecordDetail`, `PrescriptionHistory`, `PrescriptionItems`](../apps/web/src/care-clinical.tsx).

Lượt kiểm tra này không thay đổi logic ứng dụng, cấu hình region, tài khoản hoặc bệnh án. Dữ liệu đo chi tiết nằm trong `.data/record-latency-results.json` trên máy kiểm tra.
