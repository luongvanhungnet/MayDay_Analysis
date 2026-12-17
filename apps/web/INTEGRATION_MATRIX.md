# DrMayDay Web (`apps/web`) · Ma trận trạng thái & bằng chứng 100 thao tác API (Bước 3–4)

Đối chiếu đủ **100 thao tác nghiệp vụ** (93 thao tác chính + 7 thao tác bổ sung từ bộ test) khớp chính xác theo thứ tự nguồn [docs/SCREEN_FLOW.md](../../docs/SCREEN_FLOW.md) và [apps/design/API_UI_MATRIX.md](../design/API_UI_MATRIX.md). Hai nhóm điểm cuối vận hành được ghi tách riêng ở mục 11.

Nguồn bằng chứng thực chạy: [EVIDENCE_SUMMARY.json](EVIDENCE_SUMMARY.json) sinh trực tiếp từ `node apps/web/test-local.mjs` (PostgreSQL 18 cục bộ + NestJS `apps/api` thật + Playwright Desktop `1440×900` & Mobile `390×844`) và `node apps/web/verify.mjs`.

## Quy ước trạng thái & phân loại bằng chứng Bước 4

| Loại bằng chứng Bước 4 | Ý nghĩa (không dùng ánh xạ tĩnh để báo đạt UI) |
|---|---|
| **UI E2E thật** (54/100) | Thực thi trực tiếp qua giao diện `apps/web` trên Playwright (Desktop `1440×900` và/hoặc Mobile `390×844`) → proxy same-origin → NestJS `apps/api` thật → PostgreSQL 18 test cục bộ. |
| **API hợp đồng thật** (44/100) | UI đã gắn handler tương ứng; ở Bước 4 gọi kiểm thử trực tiếp trên NestJS `apps/api` thật + PostgreSQL 18 test cục bộ bằng JWT thật của đúng vai trò (kiểm tra mã `1000`/`1009`/`1010`). |
| **Mô phỏng fixture cô lập** (2/100) | Backend `apps/api` chưa có handler (`GET/POST /api/doctor/patients`). UI gọi qua `/api/web-fixtures/doctor/patients*` (chỉ bật khi `WEB_FIXTURE_MODE=1`, luôn tắt khi `NODE_ENV=production`). **Không tính là pass API thật.** |

> **Lưu ý phạm vi cơ sở (Bug 3):** Backend `apps/api` đã được bổ sung kiểm soát phạm vi chi nhánh thật trên server (`assertRecordScope`, `assertPatientScope`, `assertAttachmentScope`, lọc `listRecords`) với cấu hình đơn cơ sở thử nghiệm `MAYDAY_CLINIC_BRANCH_ID=1` và chi nhánh của bác sĩ/nhân viên tạo hồ sơ. ĐD chi nhánh 2 nhận thật `1009` trên hồ sơ, tóm tắt, câu trả lời, ảnh, kết quả XN, UAS7, tổn thương và thông báo của chi nhánh 1. Tuy nhiên hợp đồng API chưa có định tuyến cơ sở cho hồ sơ BN mới ở mô hình đa cơ sở production, nên **bàn giao này chỉ giới hạn trong phạm vi môi trường test cục bộ với dữ liệu giả**.

---

## 1. Tài khoản và phiên (10 thao tác · A1)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 1 | `POST /api/auth/signup` | A1 | `/signup` (`views/auth.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile BN signup `1000` |
| 2 | `POST /api/auth/login` | A1 | `/login` (`views/auth.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile 5 vai trò/tài khoản `1000` |
| 3 | `POST /api/auth/refresh-token` | A1 | Tự động nền (`api.js`) | Tích hợp thật | **UI E2E thật** · Single-flight thật (`1` lượt refresh) + `verify.mjs` race logout/staggered `9998` |
| 4 | `POST /api/auth/logout` | A1 | Thanh điều hướng → "Đăng xuất" (`app.js`) | Tích hợp thật | **API hợp đồng thật** · Thu hồi phiên `1000` (+ UI logout smoke `verify.mjs`) |
| 5 | `POST /api/auth/forgot-password` | A1 | `/forgot-password` (`views/auth.js`) | Tích hợp thật + Fixture OTP test | **UI E2E thật** · Desktop & Mobile cấp OTP qua `TEST_CONTROL_DIR` + gửi lại mã |
| 6 | `POST /api/auth/change-password` | A1 | `/profile` → "Đổi mật khẩu" (`views/auth.js`) | Tích hợp thật | **API hợp đồng thật** · Đổi mật khẩu `1000`, thu hồi phiên cũ, đăng nhập lại bằng mật khẩu mới |
| 7 | `POST /api/auth/create-staff` | A1 | `/admin/users` → "+ Thêm nhân viên" (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile tạo ĐD/BS1/BS2 + phân công chi nhánh/khoa/phòng |
| 8 | `GET /api/profile` | A1 | Sau đăng nhập & `/profile` (`app.js`, `views/auth.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile nạp hồ sơ người dùng sau login |
| 9 | `PUT /api/profile` | A1 | `/profile` → "Chỉnh sửa" (`views/auth.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile BN cập nhật nghề nghiệp `1000` |
| 10 | `POST /api/auth/reset-password` | A1 | `/forgot-password` bước 2 (`views/auth.js`) | Tích hợp thật + Fixture OTP test | **UI E2E thật** · Desktop & Mobile OTP sai `9993` (xóa ô OTP) → OTP đúng `1000` |

## 2. Tài khoản và quyền (15 thao tác · A3)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 11 | `GET /api/admin/users` | A3 | `/admin/users` (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile danh sách người dùng + che SĐT |
| 12 | `GET /api/admin/users/:id` | A3 | `/admin/users` chi tiết (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · QT đọc chi tiết tài khoản `1000` |
| 13 | `POST /api/admin/users` | A3 | `/admin/users` → "+ Thêm tài khoản" (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · QT tạo tài khoản `1000` |
| 14 | `PUT /api/admin/users/:id` | A3 | `/admin/users` sửa/ngừng hoạt động (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Cập nhật tên & `is_active: 0` trả `1000` |
| 15 | `DELETE /api/admin/users/:id` | A3 | `/admin/users` xóa mềm (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Xóa mềm tài khoản nháp trả `1000` |
| 16 | `PUT /api/admin/users/:id/assign` | A3 | `/admin/users` lưu phân công (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Phân công Chi nhánh → Khoa → Phòng cho BS trả `1000` |
| 17 | `POST /api/roles` | A3 | `/admin/roles` → "+ Thêm vai trò" (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Tạo vai trò `vai_tro_mau` trả `1000` |
| 18 | `GET /api/roles` | A3 | `/admin/roles` & `/admin/users` (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile nạp danh mục vai trò |
| 19 | `POST /api/permissions` | A3 | `/admin/roles` → "+ Thêm quyền" (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Tạo quyền `quyen_mau` trả `1000` |
| 20 | `GET /api/permissions` | A3 | `/admin/roles` (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Liệt kê danh mục quyền `1000` |
| 21 | `PUT /api/permissions/:id` | A3 | `/admin/roles` sửa quyền (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Cập nhật tên/mô tả quyền `1000` |
| 22 | `DELETE /api/permissions/:id` | A3 | `/admin/roles` xóa quyền (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Xóa quyền nháp `1000` |
| 23 | `POST /api/role_permissions` | A3 | `/admin/roles` cấp quyền (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Gán `{ role_id, permissions: [id] }` trả `1000` |
| 24 | `GET /api/role_permissions/role/:role_id` | A3 | `/admin/roles` chọn vai trò (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Đọc quyền đã cấp trả `1000` |
| 25 | `DELETE /api/role_permissions/role/:role_id/permission/:permission_id` | A3 | `/admin/roles` thu hồi quyền (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Thu hồi quyền khỏi vai trò nháp trả `1000` |

## 3. Cơ sở y tế (15 thao tác · A2)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 26 | `POST /api/branches` | A2 | `/admin/facilities` → "+ Thêm chi nhánh" (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop tạo Chi nhánh Mẫu 1 (`02800001001`) |
| 27 | `GET /api/branches` | A2 | `/admin/facilities` (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop nạp danh sách chi nhánh |
| 28 | `GET /api/branches/:id` | A2 | `/admin/facilities` chọn chi nhánh (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop nạp chi tiết chi nhánh |
| 29 | `PUT /api/branches/:id` | A2 | `/admin/facilities` sửa chi nhánh (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Cập nhật chi nhánh nháp trả `1000` |
| 30 | `DELETE /api/branches/:id` | A2 | `/admin/facilities` xóa chi nhánh (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Xóa chi nhánh có khoa phụ thuộc bị chặn `1009`; chi nhánh rỗng xóa `1000` |
| 31 | `POST /api/departments` | A2 | `/admin/facilities` → "+ Thêm khoa" (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop tạo Khoa Da liễu 1 |
| 32 | `GET /api/departments` | A2 | `/admin/facilities` (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop nạp khoa theo `?branch_id=` |
| 33 | `GET /api/departments/:id` | A2 | `/admin/facilities` chọn khoa (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop nạp chi tiết khoa |
| 34 | `PUT /api/departments/:id` | A2 | `/admin/facilities` sửa khoa (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Cập nhật khoa nháp trả `1000` |
| 35 | `DELETE /api/departments/:id` | A2 | `/admin/facilities` xóa khoa (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Xóa khoa nháp trả `1000` |
| 36 | `POST /api/rooms` | A2 | `/admin/facilities` → "+ Thêm phòng" (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop tạo Phòng A1 |
| 37 | `GET /api/rooms` | A2 | `/admin/facilities` (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop nạp phòng theo `?department_id=` |
| 38 | `GET /api/rooms/:id` | A2 | `/admin/facilities` chọn phòng (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop nạp chi tiết phòng |
| 39 | `PUT /api/rooms/:id` | A2 | `/admin/facilities` sửa phòng (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Cập nhật phòng nháp trả `1000` |
| 40 | `DELETE /api/rooms/:id` | A2 | `/admin/facilities` xóa phòng (`views/admin.js`) | Tích hợp thật | **API hợp đồng thật** · Xóa phòng nháp trả `1000` |

## 4. Bệnh nhân và bệnh án (15 thao tác · A5)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 41 | `GET /api/doctor/patients` | A5 | `/staff/patients` · "Tìm kiếm" (`views/staff.js`) | **Mô phỏng (chặn BE)** | **Mô phỏng fixture cô lập** · `/api/web-fixtures/doctor/patients/search` (rỗng + khớp tên + mở lịch sử thật; tắt ở prod) |
| 42 | `POST /api/doctor/patients` | A5 | `/staff/patients` → "Tạo bệnh nhân" (`views/staff.js`) | **Mô phỏng (chặn BE)** | **Mô phỏng fixture cô lập** · `/api/web-fixtures/doctor/patients` (trùng SĐT `9996`, giữ biểu mẫu; tắt ở prod) |
| 43 | `GET /api/medical_records/classify-questions` | A5 | `/patient/intake` Bước 1 (`views/patient.js`) | Tích hợp thật + Fixture quy tắc DB test | **UI E2E thật** · Desktop & Mobile nạp câu hỏi sàng lọc |
| 44 | `POST /api/medical_records/classify` | A5 | `/patient/intake` "Tiếp tục" (`views/patient.js`) | Tích hợp thật + Fixture quy tắc DB test | **UI E2E thật** · Desktop & Mobile phân loại đúng `MAU_DA_LIEU_*` |
| 45 | `POST /api/medical_records` | A5 | `/patient/intake/review` "Gửi phiếu" (`views/patient.js`) | Tích hợp thật (+ Idempotency-Key server) | **UI E2E thật** · Desktop & Mobile tạo hồ sơ + mất phản hồi sau commit → thử lại tạo đúng `1` bản ghi trong DB |
| 46 | `GET /api/medical_records/all` | A5 | `/staff/queue` (`views/staff.js`) | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · Desktop & Mobile lọc/tải lại; ĐD chi nhánh 2 không thấy hồ sơ chi nhánh 1 |
| 47 | `GET /api/medical_records/:id` | A5 | `/records/:id` (`views/record.js`) | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · BN khác (`1009`), ĐD chi nhánh 2 (`1009`), ĐD/BS chi nhánh 1 (`1000`) |
| 48 | `GET /api/medical_records/:id/summary` | A5 | `/records/:id` tab Tổng quan (`views/record.js`) | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · Nạp song song; BN khác & ĐD chi nhánh 2 bị chặn `1009` |
| 49 | `GET /api/medical_records/patients/:id` | A5 | `/patient/records` & `/staff/patients/:id` | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · BN khác & ĐD chi nhánh 2 bị chặn `1009` |
| 50 | `POST /api/medical_records/:id/accept` | A5 | `/records/:id` "Tiếp nhận" (BS) (`views/record.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile BS1=`1000`, BS2 tranh chấp=`1010` |
| 51 | `PUT /api/medical_records/:id` | A5 | `/records/:id` "Hoàn tất" (BS) (`views/record.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile hoàn tất kèm hướng dẫn sau khám `1000` |
| 52 | `GET /api/medical_records/:id/answers` | A5 | `/records/:id` tab Câu trả lời & sau gửi phiếu | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · Bao gồm retry `#btn-retry-load-answers` khi đọc lỗi sau submit + chặn `1009` ngoài phạm vi |
| 53 | `PUT /api/medical_records/:id/answers` | A5 | `/records/:id` "Sửa câu trả lời" (`views/record.js`) | Tích hợp thật | **API hợp đồng thật** · Upsert câu trả lời hồ sơ mở trả `1000` |
| 54 | `DELETE /api/medical_records/:id` | A5 | `/records/:id` "Xóa quản trị" (QT) (`views/record.js`) | Tích hợp thật | **API hợp đồng thật** · QT xóa mềm hồ sơ nháp trả `1000` |
| 55 | `PATCH /api/medical_records/:id/status` | A5 | `/records/:id` "Hủy hồ sơ" (`views/record.js`) | Tích hợp thật | **API hợp đồng thật** · BN hủy hồ sơ `pending` trả `1000` |

## 5. UAS7 (4 thao tác · A7)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 56 | `GET /api/uas7-scores/eligibility` | A7 | `/patient/tracking/uas7` (`views/patient.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile trả `eligible="true"` khi `in_progress` |
| 57 | `POST /api/uas7-scores` | A7 | `/patient/tracking/uas7` "Ghi điểm hôm nay" | Tích hợp thật | **UI E2E thật** · Desktop & Mobile chặn tương lai, ghi hôm nay `1000`, ghi trùng `1010` |
| 58 | `GET /api/uas7-scores/patient/:patient_id` | A7 | `/patient/tracking/uas7` tab Lịch sử | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · BN khác & ĐD chi nhánh 2 bị chặn `1009` |
| 59 | `GET /api/uas7-scores/week/:patient_id` | A7 | `/patient/tracking/uas7` & `/records/:id` tab UAS7 | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · Hiển thị `4/7 ngày đã ghi · Tuần chưa đủ dữ liệu`; chặn `1009` ngoài phạm vi |

## 6. Toa thuốc và xét nghiệm (3 thao tác · A9)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 60 | `POST /api/prescriptions` | A9 | `/records/:id` tab Toa & XN → "Tạo toa" (`views/record.js`) | Tích hợp thật (+ Idempotency-Key + Fixture đọc lại) | **UI E2E thật** · Desktop & Mobile kê toa thật `1000` (đọc lại ở phiên BN qua fixture cô lập gắn quyền API thật) |
| 61 | `POST /api/lab-requests` | A9 | `/records/:id` tab Toa & XN → "Chỉ định xét nghiệm" | Tích hợp thật (+ Idempotency-Key server) | **UI E2E thật** · Desktop & Mobile chỉ định `1000` + mất phản hồi sau commit → thử lại tạo đúng `1` dòng DB |
| 62 | `GET /api/lab-results/:record_id` | A9 | `/records/:id` tab Toa & XN (`views/record.js`) | Tích hợp thật + Nạp kết quả DB test | **UI E2E thật** · Chờ kết quả → nạp DB test → Tải lại thấy `12.4`; chặn `1009` ngoài phạm vi |

## 7. Tệp đính kèm và ảnh câu trả lời (9 thao tác · A6)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 63 | `POST /api/image-attachments/upload` | A6 | `/patient/intake/attach`, `/library`, `/records/:id` | Tích hợp thật | **API hợp đồng thật** · Upload 1 PNG thật trả `1000` |
| 64 | `GET /api/image-attachments/user/:user_id` | A6 | `/library` & Tổn thương (`views/patient.js`) | Tích hợp thật (phạm vi chi nhánh test) | **API hợp đồng thật** · BN đọc `1000`; BN khác & ĐD chi nhánh 2 bị chặn `1009` |
| 65 | `DELETE /api/image-attachments/:id` | A6 | `/library` "Xóa tệp ảnh" (`views/patient.js`) | Tích hợp thật | **API hợp đồng thật** · Xóa tệp chưa gắn trả `1000` |
| 66 | `POST /api/answer-images` | A6 | `/patient/intake/attach` & `/records/:id` tab Ảnh | Tích hợp thật | **UI E2E thật** · Desktop & Mobile lỗi gắn 1 phần `9999` → retry gắn phần thiếu bằng ID đã tải `1000` |
| 67 | `GET /api/answer-images/:answer_id` | A6 | `/records/:id` & đối chiếu retry | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · Desktop & Mobile đối chiếu liên kết trước khi retry |
| 68 | `DELETE /api/answer-images/:id` | A6 | `/records/:id` tab Ảnh "Gỡ ảnh" (`views/record.js`) | Tích hợp thật | **API hợp đồng thật** · Gỡ liên kết ảnh khỏi câu trả lời trả `1000` |
| 69 | `POST /api/image-attachments/upload-multiple` | A6 | `/patient/intake/attach` & `/library` (≥ 2 tệp) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile tải 2 PNG thật `1000` |
| 70 | `GET /api/image-attachments/view/:id` | A6 | Thumbnail & Trình xem ảnh (`api.js`) | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · ĐD chi nhánh 1 xem ảnh xác thực `blob:` + BN khác/ĐD chi nhánh 2 bị chặn `1009` |
| 71 | `POST /api/answer-images/bulk` | A6 | `/patient/intake/attach` "Gắn đồng loạt" | Tích hợp thật | **API hợp đồng thật** · Gắn bulk trả `1000` |

## 8. Theo dõi tổn thương (14 thao tác · A8)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 72 | `POST /api/lesion-episodes` | A8 | `/patient/tracking/lesions` "Thêm đợt" | Tích hợp thật | **UI E2E thật** · Desktop & Mobile tạo Đợt A mẫu `1000` |
| 73 | `GET /api/lesion-episodes/my` | A8 | `/patient/tracking/lesions` (BN) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile danh sách đợt của BN |
| 74 | `GET /api/lesion-episodes/:id` | A8 | `/patient/tracking/lesions` & `/records/:id` | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · Desktop & Mobile chi tiết đợt + vị trí |
| 75 | `PATCH /api/lesion-episodes/:id` | A8 | `/patient/tracking/lesions` "Sửa đợt" | Tích hợp thật | **API hợp đồng thật** · Cập nhật tên đợt trả `1000` |
| 76 | `DELETE /api/lesion-episodes/:id` | A8 | `/patient/tracking/lesions` "Xóa đợt" | Tích hợp thật | **API hợp đồng thật** · Xóa đợt nháp trả `1000` |
| 77 | `POST /api/lesion-locations` | A8 | `/patient/tracking/lesions` "Thêm vị trí" | Tích hợp thật | **UI E2E thật** · Desktop & Mobile tạo vị trí Cẳng tay trái `1000` |
| 78 | `GET /api/lesion-locations/episode/:episode_id` | A8 | `/patient/tracking/lesions` chi tiết đợt | Tích hợp thật (phạm vi chi nhánh test) | **API hợp đồng thật** · Liệt kê vị trí theo đợt trả `1000` |
| 79 | `PATCH /api/lesion-locations/:id` | A8 | `/patient/tracking/lesions` "Sửa vị trí" | Tích hợp thật | **API hợp đồng thật** · Cập nhật vùng cơ thể trả `1000` |
| 80 | `DELETE /api/lesion-locations/:id` | A8 | `/patient/tracking/lesions` "Xóa vị trí" | Tích hợp thật | **API hợp đồng thật** · Xóa vị trí nháp trả `1000` |
| 81 | `POST /api/lesion-photos` | A8 | `/patient/tracking/lesions` "Lưu vào dòng thời gian" | Tích hợp thật | **UI E2E thật** · Desktop & Mobile gắn ảnh mốc `start` trả `1000` |
| 82 | `GET /api/lesion-photos/location/:location_id` | A8 | `/patient/tracking/lesions` dòng thời gian | Tích hợp thật (phạm vi chi nhánh test) | **API hợp đồng thật** · Đọc ảnh theo vị trí trả `1000` |
| 83 | `PATCH /api/lesion-photos/:id/milestone` | A8 | `/patient/tracking/lesions` "Đổi mốc" | Tích hợp thật | **API hợp đồng thật** · Đổi mốc `peak` + `itch_score: "5"` trả `1000` |
| 84 | `DELETE /api/lesion-photos/:id` | A8 | `/patient/tracking/lesions` "Xóa mục" | Tích hợp thật | **API hợp đồng thật** · Xóa mục ảnh dòng thời gian trả `1000` |
| 85 | `GET /api/lesion-episodes/record/:record_id` | A8 | `/records/:id` tab Tổn thương (BS/ĐD) | Tích hợp thật (phạm vi chi nhánh test) | **UI E2E thật** · BS chi nhánh 1 đọc `1000`; ĐD chi nhánh 2 bị chặn `1009` |

## 9. Thông báo (4 thao tác · A10)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 86 | `POST /api/notifications/register_token` | A10 | `/notifications` "Bật thông báo" (`views/auth.js`) | Tích hợp thật + Push ngoài phạm vi | **API hợp đồng thật** · Lưu `user_fcm_tokens` (`device_type: "web"`) trả `1000` |
| 87 | `GET /api/notifications` | A10 | `/notifications` & huy hiệu đầu trang | Tích hợp thật | **UI E2E thật** · Desktop & Mobile BN mở hộp thư, mở thẳng hồ sơ từ thông báo |
| 88 | `PUT /api/notifications/:id` | A10 | `/notifications` "Đánh dấu đã đọc" | Tích hợp thật | **UI E2E thật** · BN đánh dấu đã đọc `1000`; ĐD ngoài phạm vi bị chặn `1009` |
| 89 | `DELETE /api/notifications/:id` | A10 | `/notifications` "Xóa" | Tích hợp thật | **API hợp đồng thật** · BN xóa thông báo của mình trả `1000` |

## 10. Mẫu phiếu (11 thao tác · A4)

| STT | API | Ca | Điểm vào UI (`apps/web`) | Trạng thái tích hợp | Bằng chứng Bước 4 (thực chạy) |
|---|---|---|---|---|---|
| 90 | `POST /api/templates` | A4 | `/admin/templates` tạo & sao chép (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile tạo `MAU_DA_LIEU_*` + sao chép `MAU_DA_LIEU_1_V2` |
| 91 | `GET /api/templates/all` | A4 | `/admin/templates` (`views/admin.js`) | Tích hợp thật | **UI E2E thật** · Desktop & Mobile nạp danh sách mẫu |
| 92 | `GET /api/templates/:code_template` | A4 | `/admin/templates/:code`, `/patient/intake/form`, `/records/:id` | Tích hợp thật | **UI E2E thật** · Desktop & Mobile nạp cây phần/câu hỏi/nhánh điều kiện |
| 93 | `PUT /api/templates/:code_template` | A4 | `/admin/templates/:code` "Lưu thông tin mẫu" | Tích hợp thật | **API hợp đồng thật** · Cập nhật tên mẫu trả `1000` |
| 94 | `DELETE /api/templates/:code_template` | A4 | `/admin/templates/:code` "Xóa mẫu" | Tích hợp thật | **UI E2E thật** · Mẫu đã dùng bị chặn `1010`; mẫu nháp xóa `1000` |
| 95 | `POST /api/templates/:code_template/sections` | A4 | `/admin/templates/:code` "+ Thêm phần" | Tích hợp thật | **UI E2E thật** · Desktop & Mobile thêm phần phiếu |
| 96 | `PUT /api/templates/sections/:id` | A4 | `/admin/templates/:code` "Sửa" phần | Tích hợp thật | **API hợp đồng thật** · Cập nhật phần nháp trả `1000` |
| 97 | `DELETE /api/templates/sections/:id` | A4 | `/admin/templates/:code` "Xóa" phần | Tích hợp thật | **API hợp đồng thật** · Xóa phần nháp trả `1000` |
| 98 | `POST /api/templates/sections/:section_id/questions` | A4 | `/admin/templates/:code` "+ Thêm câu hỏi" | Tích hợp thật | **UI E2E thật** · Desktop & Mobile thêm câu hỏi + nhánh điều kiện |
| 99 | `PUT /api/templates/questions/:id` | A4 | `/admin/templates/:code` "Sửa" câu hỏi | Tích hợp thật | **API hợp đồng thật** · Cập nhật câu hỏi nháp trả `1000` |
| 100 | `DELETE /api/templates/questions/:id` | A4 | `/admin/templates/:code` "Xóa" câu hỏi | Tích hợp thật | **API hợp đồng thật** · Xóa câu hỏi nháp trả `1000` |

---

## 11. Ngoài phạm vi 100 thao tác · Điểm cuối vận hành

| API | Kích hoạt | Bằng chứng Bước 4 |
|---|---|---|
| `GET /api/health` | Kiểm tra dịch vụ trước khi chạy test (`verify.mjs`, `test-local.mjs`) | **API hợp đồng thật** · `1000`, `data.ok === true` |
| `GET /api/testing/identity` và `GET /api/v1/testing/identity` | Xác thực DB test (`test-local.mjs`, `scripts/local-adapter.cjs`) | **API hợp đồng thật** · `1000`, `isTestDatabase === true` (chỉ mở khi `MAYDAY_TEST_ENV=1` + header nội bộ; proxy web tước `x-mayday-test-key`) |

## Tổng hợp độ phủ thực chạy Bước 4

- **Tổng số thao tác nghiệp vụ đã đối chiếu và có bằng chứng thực chạy:** **100 / 100** (A1: 10, A2: 15, A3: 15, A4: 11, A5: 15, A6: 9, A7: 4, A8: 14, A9: 3, A10: 4).
  - **UI E2E thật (Playwright + NestJS + PostgreSQL 18):** **54 / 100**.
  - **API hợp đồng thật (JWT thật + NestJS + PostgreSQL 18):** **44 / 100**.
  - **Mô phỏng fixture cô lập (chặn do thiếu handler BE):** **2 / 100** (`GET /api/doctor/patients`, `POST /api/doctor/patients`).
- **Điểm cuối vận hành ngoài bảng 100:** **2 / 2** đạt trên API thật.
