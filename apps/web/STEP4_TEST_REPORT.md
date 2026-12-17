# Báo cáo kiểm thử tích hợp Bước 4 · DrMayDay Web (`apps/web`)

- **Ngày kiểm thử:** 2026-12-17
- **Phạm vi môi trường:** PostgreSQL 18 test cục bộ (`mayday_test_web_*`), backend NestJS thật (`apps/api`), frontend + proxy thật (`apps/web/server.mjs`), trình duyệt Playwright Chromium headless (Desktop `1440×900`, Mobile `390×844`, bàn phím ảo `390×460`, phóng to 200% `720×450`).
- **Tuyên bố phạm vi dữ liệu:** 100% dữ liệu giả lập cục bộ; không dùng `.env`, không kết nối DB cloud hay dịch vụ OTP/push bên ngoài.

---

## 1. Kết quả sửa & xác minh 5 lỗi tái hiện từ Codex

| # | Vấn đề | Sửa đổi đã thực hiện | Bằng chứng xác minh | Kết quả |
|---|---|---|---|---|
| 1 | `api.js`: Logout khi refresh đang chạy vẫn bị khôi phục phiên; 2 request gửi token cũ nhận `9998` lệch thời điểm kích hoạt 2 lần refresh. | Bổ sung `sessionEpoch`, `expiredNotifiedEpoch`, so sánh `sentToken !== tokenVault.accessToken` để retry 1 lần không refresh lại trên cả JSON, non-JSON và ảnh `blob:` ([public/api.js](public/api.js)). | `node apps/web/verify.mjs` mục `3b`: (a) `clearAuthTokens()` giữa refresh trả `1000` → `hasActiveTokens() === false`, không gửi `Authorization`; (b) 2 JSON request nhận `9998` lệch pha → `refreshCalls === 1`; (c) JSON + ảnh `fetchAuthorizedImageBlobUrl` lệch pha → `refreshCalls === 1`. | **PASS** |
| 2 | Mất phản hồi `POST /api/medical_records` hoặc `POST /api/lab-requests` sau khi server đã commit → bấm Gửi lại tạo 2 bản ghi; lỗi `GET /answers` ngay sau submit làm mất bước gắn ảnh. | Bổ sung bảng `api_idempotency_keys` ([db/migration.sql](../../db/migration.sql)) + helper `withIdempotency` theo `(actor_id, operation, idempotency_key)` + `SHA-256(canonicalJson(body))` + `pg_advisory_xact_lock` trong transaction ([apps/api/src/core.ts](../../apps/api/src/core.ts), `main.ts`, `clinical.ts`, `late.ts`). Frontend tạo khóa ổn định theo lần gửi (reset khi sửa biểu mẫu) và bổ sung nút `#btn-retry-load-answers` ([public/views/patient.js](public/views/patient.js), [public/views/record.js](public/views/record.js)). | `node apps/web/test-local.mjs` mục `Bug 2a` & `Bug 2b`: dùng `route.fetch()` (commit thật vào PostgreSQL) rồi `route.abort('failed')`; bấm gửi lại → DB có đúng **1** `hosobenhan` và đúng **1** `lab_requests`, giữ nguyên nháp & 2 ảnh; `GET /answers` lỗi → chuyển `/patient/intake/attach`, bấm `#btn-retry-load-answers` tải lại câu trả lời mà không gửi lại hồ sơ. | **PASS** |
| 3 | Phạm vi nhân viên: ĐD ở chi nhánh khác nhận `1000` khi đọc hồ sơ chi nhánh chính; và **lộ dữ liệu tổng hợp** khi 1 BN có hồ sơ ở cả Chi nhánh A và B (`GET /api/uas7-scores/patient\|week/:id` trả lẫn điểm của B vào tổng tuần, `GET /api/image-attachments/user/:id` trả lẫn metadata tệp của B). | Bổ sung kiểm soát chi nhánh thật trên server `assertRecordScope`, `assertPatientScope`, `assertAttachmentScope`, lọc SQL trong `GET /api/medical_records/all` & `/patients/:id`, và **lọc theo từng bản ghi/tệp** (`isRecordIdInStaffScope`, `isAttachmentInScope`) trong `GET /api/uas7-scores/patient\|week/:id` (tính lại `week_score`/`completed_days`/`severity_label`) và `GET /api/image-attachments/user/:id`; ẩn bảo thủ tệp/điểm không chứng minh được phạm vi khi có cấu hình chi nhánh ([apps/api/src/core.ts](../../apps/api/src/core.ts), `clinical.ts`, `late.ts`). Giữ nguyên hành vi BN tự xem, Admin và tương thích bộ test cũ. | `node apps/web/test-local.mjs`: (a) ĐD Chi nhánh 2 nhận `1009` trên toàn bộ 11 tài nguyên của Chi nhánh 1; (b) **Ca 1 BN có hồ sơ A (CN1) & B (CN2)**: ĐD CN1 chỉ thấy hồ sơ A, UAS7 tuần tính lại đúng `1 ngày / 3 điểm` (không lộ B `6 điểm`), thư viện ảnh chỉ trả tệp A (ẩn tệp B & tệp chưa gắn, view trả `1009`); ĐD CN2 chỉ thấy B (`1 ngày / 6 điểm`, tệp B); BN tự xem và QT vẫn thấy đủ `2 ngày / 9 điểm` và cả 3 tệp. | **PASS (phạm vi test)** |
| 4 | Bảo vệ proxy & cô lập fixture: ghim cứng origin API, tước header nội bộ, tắt fixture ở production, bảo vệ `/reset` & `/sync-patients`. | Ghim proxy bằng `{ protocol, hostname, port, path }` từ `API_URL`, chặn `//`, `..`, `\`, chỉ allowlist 5 header (tước `x-mayday-test-key`); `WEB_FIXTURE_MODE` opt-in mặc định tắt và **tắt cứng khi `NODE_ENV=production`**; yêu cầu `X-Web-Fixture-Admin-Key` (`timingSafeEqual`) trên `/reset` và `/sync-patients` ([server.mjs](server.mjs)). | `node apps/web/verify.mjs` mục `6`: `/api//evil.example/steal` → `400`; `x-mayday-test-key` không tới upstream; `/reset` và `/sync-patients` thiếu key → `403`; có key → `200`; `fixtureMode: false` → `404` và `config.fixtureMode === false`. | **PASS** |
| 5 | Phiên RAM xóa khi reload tab; deep link phải mở lại sau login; kiểm tra cross-patient không làm mất phiên. | Giữ phiên thuần RAM để bảo đảm không lưu token/PII lâu dài; router nhớ đích deep link để chuyển tiếp sau login; nút Tải lại hồ sơ/hàng đợi giữ phiên. Sửa test cross-patient bằng 2 lớp: deep-link `/records/:id` → đăng nhập `BN2` → assert UI `1009`, đồng thời kiểm tra HTTP `1009` bằng JWT thật của `BN2`. | `node apps/web/test-local.mjs`: deep-link + login cho `BN2` → UI hiện `1009` không rò dữ liệu + 9 endpoint HTTP trả `1009`; deep-link + login cho `ĐD Linh` → mở thẳng `HS-01`; `reload()` xóa RAM về `/login`; `#btn-queue-reload` / `#btn-record-reload` giữ phiên. | **PASS** |

---

## 2. Kết quả kiểm thử HS-01 & A1–A10 trên Desktop và Mobile

Chạy đầy đủ bằng `node apps/web/test-local.mjs` trên cùng một tiến trình NestJS + PostgreSQL 18 thật:

- **Desktop `1440×900`:** **PASS** toàn bộ 3.1 → 3.5 + Bug 2a/2b + Bug 3 + Bug 5 + zoom 200% (`720×450`, không tràn ngang) + offline recovery + privacy hygiene (`localStorage = 0`, `sessionStorage = 0`, không PII trên URL).
- **Mobile `390×844` + bàn phím ảo `390×460`:** **PASS** toàn bộ 3.1 → 3.5 + drawer `inert`/`aria-hidden`/Escape trả focus + header `position: static` tại `390×460` + thẻ đơn cột không tràn ngang + privacy hygiene.
- **Các tình huống biên đã kiểm chứng thật:**
  - OTP sai `9993` (xóa ô OTP, giữ SĐT) + gửi lại mã + đặt lại mật khẩu thành công.
  - Tìm BN rỗng, tạo BN trùng SĐT `9996` (fixture cô lập), tìm khớp tên → mở lịch sử thật.
  - Tranh chấp tiếp nhận `BS Minh` (`1000`) vs `BS Vy` (`1010`), khóa nút hoàn tất/kê toa ở BS thua tranh chấp.
  - Mất phản hồi sau commit trên `POST /api/medical_records` & `POST /api/lab-requests` + retry đọc `saved answers`.
  - Lỗi gắn ảnh 1 phần (`9999`) → đối chiếu `GET /api/answer-images/:id` → gắn lại phần thiếu bằng ID đã tải lên.
  - UAS7 ngày tương lai bị chặn, trùng ngày trả `1010`, tuần thiếu hiện `4/7 ngày đã ghi · Tuần chưa đủ dữ liệu`.
  - Mẫu đã dùng chặn xóa `1010` + sao chép thành `MAU_DA_LIEU_1_V2`.
  - Xóa chi nhánh có khoa phụ thuộc bị chặn `1009`.
  - Mất mạng (`internetdisconnected`) hiển thị thông báo lỗi gọn, không treo/crash.

---

## 3. Phân loại bằng chứng 100 thao tác API (không gộp tĩnh)

Chi tiết từng dòng xem tại [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md) và [EVIDENCE_SUMMARY.json](EVIDENCE_SUMMARY.json):

| Loại bằng chứng | Số lượng | Ghi chú |
|---|---:|---|
| **UI E2E thật** (Playwright → Proxy → NestJS → PG18) | **54 / 100** | Đã chạy thực tế trên cả Desktop `1440×900` và Mobile `390×844` |
| **API hợp đồng thật** (JWT thật → NestJS → PG18) | **44 / 100** | Đã chạy thực tế trong phần quét hợp đồng của `test-local.mjs` |
| **Mô phỏng fixture cô lập** (chặn do thiếu handler BE) | **2 / 100** | `GET /api/doctor/patients`, `POST /api/doctor/patients` (tắt mặc định ở production) |
| **Tổng nghiệp vụ** | **100 / 100** | + 2/2 điểm cuối vận hành (`GET /api/health`, `GET /api/testing/identity`) đạt thật |

---

## 4. So sánh bộ kiểm thử hợp đồng backend kho repo (`npm run test:api`)

- **Mốc trước khi sửa backend/frontend (Codex ghi nhận tại `/tmp/mayday-integrated-qa.SaXMyD/api-baseline.log`):** `1659 passed / 69 failed / 1728 total` (6/10 suite có lỗi cũ ngoài phạm vi, nhiều ca W10 lỗi fixture trước khi gọi API).
- **Sau khi bổ sung `api_idempotency_keys`, `withIdempotency` và kiểm soát phạm vi chi nhánh (`apps/api/src/core.ts`, `main.ts`, `clinical.ts`, `late.ts`, `db/migration.sql`):**
  - Kết quả chạy `npm run test:api`: **`1659 passed / 69 failed / 1728 total`** (`4 passed, 6 failed` suites).
  - **Nhận định:** **0 lỗi phát sinh mới (zero regressions)** từ các sửa đổi backend Bước 4. Các lỗi cũ nằm ngoài phạm vi sửa đổi theo yêu cầu (không sửa pin upstream).

---

## 5. Giới hạn còn lại (ghi rõ, không che giấu)

1. **Đa cơ sở chưa có trong hợp đồng API:** Hồ sơ do BN tự tạo chưa có trường `branch_id` nên kiểm soát phạm vi nhân viên hiện dùng `MAYDAY_CLINIC_BRANCH_ID` cho cấu hình đơn cơ sở test cục bộ và suy theo chi nhánh của BS/NV phụ trách. **Không đủ điều kiện phát hành đa cơ sở / dữ liệu bệnh nhân thật.**
2. **Thiếu 2 handler tìm/tạo BN (`GET/POST /api/doctor/patients`)** và **chưa có API đọc lại toa thuốc (`GET /api/prescriptions/...`)**, **API nhập kết quả xét nghiệm**, **API quản trị `classification_rules`**, **dịch vụ OTP/push production**. Các phần này đang cô lập trong môi trường test cục bộ và tắt khi `NODE_ENV=production`.
3. **Reload toàn trang trình duyệt yêu cầu đăng nhập lại** do chính sách giữ token thuần RAM để bảo đảm không ghi thông tin xác thực xuống bộ nhớ bền vững.
