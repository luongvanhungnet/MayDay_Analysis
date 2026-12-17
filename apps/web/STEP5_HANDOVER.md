# Gói bàn giao & Diễn tập mô phỏng theo vai trò (Bước 5) · DrMayDay Web (`apps/web`)

> **TUYÊN BỐ PHẠM VI & XÁC NHẬN NGHIỆP VỤ (QUAN TRỌNG):**
> 1. **Phạm vi bàn giao:** Bản build sử dụng trên **môi trường kiểm thử cục bộ (local test) với dữ liệu giả lập** (`mayday_test_*`), **KHÔNG phải bản phát hành production** cho dữ liệu bệnh nhân thật.
> 2. **Diễn tập theo vai trò:** Các phiên diễn tập bên dưới được thực hiện bởi **phiên kiểm thử tự động độc lập mô phỏng theo từng vai trò (QT / BN / ĐD / BS)** — **KHÔNG phải đại diện nghiệp vụ thật**. Không có danh sách đại diện nghiệp vụ thật để mời và **hạng mục ký duyệt nghiệm thu từ đại diện nghiệp vụ thật hiện CHƯA ĐƯỢC KIỂM CHỨNG**.

---

## 1. Hướng dẫn build, khởi chạy diễn tập thủ công 1 lệnh & tập lại từ dữ liệu sạch

Xem chi tiết biến môi trường tại [README.md](README.md). Để mở môi trường diễn tập thủ công trọn gói (tự tạo DB PostgreSQL tạm, khởi chạy NestJS thật + frontend từ bản build `apps/web/dist/`, nạp sẵn tài khoản mẫu và mẫu phiếu + quy tắc sàng lọc, chỉ chạy loopback và không gọi dịch vụ ngoài):

```bash
# 1. Build & typecheck
npm run build
npm run typecheck

# 2. Dựng môi trường diễn tập thủ công trọn bộ (in URL loopback & danh sách tài khoản)
PGUSER=postgres PGPASSWORD=<pass> PGPORT=5432 node apps/web/test-local.mjs --serve

# 3. Kiểm tra nhanh mầm dữ liệu & đăng nhập của --serve (tự dọn DB tạm sau khi chạy)
PGUSER=postgres PGPASSWORD=<pass> PGPORT=5432 node apps/web/test-local.mjs --serve-smoke

# 4. Chạy lại toàn bộ kiểm tra tĩnh, bảo mật & E2E tự động (Desktop 1440×900 & Mobile 390×844)
node apps/web/verify.mjs
PGUSER=postgres PGPASSWORD=<pass> PGPORT=5432 node apps/web/test-local.mjs
```

### Danh sách tài khoản mẫu nạp sẵn khi chạy `--serve` (cùng mật khẩu `Demo@1234`)

| Vai trò | Họ tên mẫu | Số điện thoại | Chi nhánh / Mục đích diễn tập |
|---|---|---|---|
| Quản trị (QT) | `QT Mai` | `0900000001` | Thiết lập cơ sở, phân công nhân sự, quản trị/sao chép mẫu phiếu |
| Điều dưỡng (ĐD) | `ĐD Linh` | `0900000002` | Chi nhánh Mẫu (CN1) · Rà soát hàng đợi, xem ảnh xác thực |
| Bác sĩ 1 (BS) | `BS Minh` | `0900000003` | Chi nhánh Mẫu (CN1) · Tiếp nhận hồ sơ, kê toa, chỉ định XN, hoàn tất |
| Bác sĩ 2 (BS) | `BS Vy` | `0900000004` | Chi nhánh Mẫu (CN1) · Diễn tập tranh chấp tiếp nhận (`1010`) với BS Minh |
| Bệnh nhân (BN) | `Nguyễn Mẫu An` | `0900000123` | Sàng lọc (`Ngoài da` → `MAU_DA_LIEU`), gửi phiếu/ảnh, UAS7, tổn thương, hộp thư |
| Bệnh nhân khác | `Bệnh Nhân Khác` | `0900000129` | Kiểm chứng cô lập chéo giữa các bệnh nhân (`1009`) |
| ĐD Ngoài Phạm Vi | `ĐD Ngoài Phạm Vi` | `0900000099` | Chi nhánh Phụ (CN2) · Kiểm chứng phạm vi chi nhánh (`1009`) |

- **Mở nhiều phiên vai trò song song:** Vì phiên đăng nhập chỉ giữ trong RAM của từng tab (`localStorage`/`sessionStorage` luôn trống), có thể mở trực tiếp 4–5 tab (hoặc cửa sổ ẩn danh) trỏ về `http://127.0.0.1:4173/login` để diễn tập đồng thời QT / BN / ĐD / BS Minh / BS Vy.
- **Tập lại từ dữ liệu sạch:** Nhấn `Ctrl+C` (`SIGINT`/`SIGTERM`) trong terminal chạy `--serve` để dừng gọn cả Web + NestJS và tự xóa DB tạm `mayday_test_serve_*`, sau đó chạy lại đúng lệnh `--serve` để có bộ dữ liệu sạch hoàn toàn.
- **Chế độ production an toàn:** Khi `NODE_ENV=production` (hoặc không bật `WEB_FIXTURE_MODE=1`), toàn bộ `/api/web-fixtures/*` tắt cứng (`404`) và proxy ghim đúng origin `API_URL`.
- **OTP thử nghiệm cục bộ:** Đường dẫn thư mục OTP (`<runDir>/control/otp-<phone>.txt`) được in trực tiếp ngay khi `--serve` khởi động (không gọi SMS ngoài).
- **Phiên RAM & Reload:** Tải lại toàn tab trình duyệt xóa phiên RAM và về `/login` (nhớ deep link để mở lại ngay sau đăng nhập). Dùng nút **Tải lại** trong giao diện để cập nhật dữ liệu mà vẫn giữ phiên.

---

## 2. Kịch bản diễn tập mô phỏng theo 4 vai trò & Kết quả thực tế quan sát được

Tất cả 4 vai trò được chạy trong các phiên trình duyệt độc lập (cookie/RAM tách rời) trên cùng backend NestJS + PostgreSQL 18 thật ở cả **Desktop `1440×900`** và **Mobile `390×844`** qua `node apps/web/test-local.mjs`.

### Vai trò 1: Quản trị (QT — mô phỏng kiểm thử)
- **Tài khoản mẫu:** `0900000001` (`QT Mai`).
- **Kịch bản thực hiện:**
  1. Đăng nhập → vào `/admin/facilities` tạo cây `Chi nhánh Mẫu 1` (`02800001001`) → `Khoa Da liễu 1` → `Phòng A1`; thử xóa chi nhánh đang có khoa phụ thuộc.
  2. Sang `/admin/users` tạo `ĐD Linh`, `BS Minh`, `BS Vy` gắn vào Chi nhánh 1 (và `ĐD Ngoài Phạm Vi` gắn Chi nhánh 2 qua API); kiểm tra danh mục vai trò/quyền.
  3. Sang `/admin/templates` tạo mẫu `MAU_DA_LIEU_1` (`MAN`), tạo 2 phần, 4 câu hỏi có nhánh điều kiện (`Có đợt bùng phát? = yes` mới hiện `Mô tả đợt bùng phát` có cho phép ảnh); kiểm tra **Xem trước** đổi `yes`/`no`.
  4. Sau khi hồ sơ HS-01 đã dùng mẫu, thử bấm **Xóa mẫu** và bấm **Sao chép thành mã mới**.
- **Kết quả quan sát được:**
  - Tạo cây cơ sở và phân công nhân viên thành công (`1000`); xóa chi nhánh có phụ thuộc bị chặn đúng mã **`1009`**.
  - Preview ẩn/hiện câu hỏi con chính xác theo giá trị câu cha.
  - Xóa mẫu đã sử dụng bị chặn đúng mã **`1010`** kèm gợi ý sao chép; sao chép tạo thành công `MAU_DA_LIEU_1_V2` (`1000`).

### Vai trò 2: Bệnh nhân (BN — mô phỏng kiểm thử)
- **Tài khoản mẫu:** `0900000123` (`Nguyễn Mẫu An`) và `0900000129` (`Bệnh Nhân Khác` kiểm tra cô lập).
- **Kịch bản thực hiện:**
  1. Đăng ký `/signup` → Quên mật khẩu `/forgot-password` → nhập sai OTP (`000000`) → bấm gửi lại mã → nhập OTP test thật → đăng nhập bằng mật khẩu mới → sửa nghề nghiệp ở `/profile`.
  2. Bấm **Tạo phiếu khám** → Sàng lọc (`Ngoài da`) → điền phiếu nhánh điều kiện, chọn 2 ảnh PNG thật → Xem lại → bấm **Sửa** quay đúng phần 2 → Gửi phiếu (kiểm thử cả ca **mất phản hồi sau commit** và **lỗi đọc saved answers**).
  3. Tải lên & gắn ảnh (giả lập lỗi gắn ảnh thứ 2 mã `9999` → bấm **Thử gắn lại phần thiếu**) → mở hồ sơ `HS-01` → bấm Back trình duyệt.
  4. Sau khi BS tiếp nhận: ghi điểm UAS7 (thử ngày tương lai bị chặn, ghi hôm nay đạt `4/7 ngày đã ghi · Tuần chưa đủ dữ liệu`, ghi trùng ngày nhận `1010`), tạo Đợt tổn thương → Vị trí → Ảnh dòng thời gian.
  5. Sau khi BS kê toa, chỉ định XN (có kết quả `12.4`) và hoàn tất: mở Hộp thư thông báo → Đánh dấu đã đọc → mở thẳng `HS-01` đọc kết quả, toa (fixture đọc lại) và hướng dẫn sau khám.
  6. Phiên `BN khác` mở deep link `/records/1` → đăng nhập `0900000129`.
- **Kết quả quan sát được:**
  - OTP sai báo `9993` và xóa ô OTP; OTP mới đặt lại mật khẩu thành công.
  - Mất phản hồi sau commit → bấm Gửi lại trả về đúng **1** hồ sơ duy nhất trong DB; lỗi đọc `answers` mở nút **Tải lại câu trả lời** và không tạo hồ sơ thứ hai; retry gắn ảnh tái dùng ID tệp đã tải thành công.
  - Bấm Back sau khi gửi phiếu không mở lại bước gửi mà về `/patient/records`.
  - BN đọc đủ kết quả XN `12.4`, hướng dẫn sau khám và trạng thái `Đã hoàn tất`.
  - `BN khác` sau khi login qua deep link thấy lỗi **`1009`**, không rò dữ liệu lâm sàng; 9 API trực tiếp đều trả `1009`.

### Vai trò 3: Điều dưỡng (ĐD — mô phỏng kiểm thử)
- **Tài khoản mẫu:** `0900000002` (`ĐD Linh` · Chi nhánh 1) và `0900000099` (`ĐD Ngoài Phạm Vi` · Chi nhánh 2).
- **Kịch bản thực hiện:**
  1. `ĐD Linh` mở deep link `/records/1` khi chưa đăng nhập → đăng nhập → kiểm tra quyền hiển thị nút, mở tab Ảnh xem ảnh xác thực `blob:` và đóng bằng `Escape` → quay về Hàng đợi lọc `Chờ tiếp nhận` và bấm **Tải lại**.
  2. `ĐD Ngoài Phạm Vi` (Chi nhánh 2) đăng nhập xem Hàng đợi và thử mở deep link `/records/1` + gọi trực tiếp 11 endpoint lâm sàng của Chi nhánh 1.
- **Kết quả quan sát được:**
  - `ĐD Linh` đăng nhập xong vào thẳng `HS-01`, **không thấy** nút Tiếp nhận / Hoàn tất, xem được ảnh xác thực thật, đóng bằng `Escape` trả focus đúng nút ảnh, lọc & tải lại hàng đợi giữ phiên bình thường.
  - `ĐD Ngoài Phạm Vi` không thấy `HS-01` trên hàng đợi, UI deep link báo **`1009`**, và toàn bộ 11 endpoint lâm sàng (hồ sơ, tóm tắt, câu trả lời, lịch sử BN, ảnh, kết quả XN, UAS7, tổn thương, thông báo của BN) đều bị server từ chối **`1009`**.

### Vai trò 4: Bác sĩ (BS — mô phỏng kiểm thử)
- **Tài khoản mẫu:** `0900000003` (`BS Minh` · Chi nhánh 1) và `0900000004` (`BS Vy` · Chi nhánh 1).
- **Kịch bản thực hiện:**
  1. Cả `BS Minh` và `BS Vy` cùng mở `HS-01` đang `Chờ tiếp nhận` → `BS Minh` bấm **Tiếp nhận** trước → `BS Vy` bấm **Tiếp nhận** sau.
  2. Trên `BS Minh`, kiểm thử xoay vòng refresh token dùng chung khi 2 request nhận `9998` đồng thời, mở tab Tổn thương xem đợt BN đã tạo.
  3. Sang tab Toa thuốc & xét nghiệm: tạo toa thuốc (`Sản phẩm mẫu 1`), tạo chỉ định xét nghiệm (`Xét nghiệm mẫu XN-01`, kiểm thử ca **mất phản hồi sau commit** trên `POST /api/lab-requests`), kiểm tra trạng thái `Chờ kết quả` → sau khi nạp bảng `lab_results` bấm **Tải lại** thấy `12.4`.
  4. Bấm **Hoàn tất** kèm hướng dẫn sau khám; sang **Tìm bệnh nhân** (fixture cô lập) kiểm tra kết quả rỗng, trùng SĐT `9996`, và tìm khớp tên mở lịch sử thật của BN.
  5. Trên `BS Vy`, kiểm thử mất mạng (`internetdisconnected`) khi tải lại hồ sơ và tải lại tab trình duyệt (`reload`).
- **Kết quả quan sát được:**
  - `BS Minh` tiếp nhận thành công (`Đang khám`), `BS Vy` nhận **`1010`** và không thấy nút kê toa/hoàn tất.
  - Refresh token thật trên NestJS chỉ gọi đúng **1** lần `/api/auth/refresh-token` cho 2 request song song.
  - Mất phản hồi sau commit `POST /api/lab-requests` → bấm Gửi lại vẫn giữ đúng **1** bản ghi chỉ định trong DB.
  - Hoàn tất chuyển trạng thái sang `Đã hoàn tất` và gửi thông báo tới BN.

---

## 3. Hạn chế, căn cứ kỹ thuật & Điều kiện chặn trước khi đưa lên Production

Các mục sau **chặn phát hành production / dữ liệu thật** và cần chủ dự án/backend xử lý ở giai đoạn kế tiếp:

1. **Chưa có nghiệm thu từ đại diện nghiệp vụ thật:** Mới hoàn thành diễn tập mô phỏng theo vai trò bằng bộ test tự động.
2. **Thiếu định tuyến cơ sở đa chi nhánh trên hợp đồng API:** Hồ sơ BN tự tạo chưa mang `branch_id`; hiện dùng cấu hình đơn chi nhánh test `MAYDAY_CLINIC_BRANCH_ID=1`. Cần chốt hợp đồng gắn cơ sở cho hồ sơ mới trước khi mở rộng nhiều phòng khám.
3. **Thiếu 2 handler backend cho quản lý bệnh nhân của BS/Lễ tân:** `GET /api/doctor/patients` và `POST /api/doctor/patients` đang chạy qua fixture cô lập (tắt mặc định ở production).
4. **Thiếu API đọc lại toa thuốc (`GET`), nhập kết quả XN từ phòng XN, và quản trị `classification_rules`:** Đang dùng fixture cô lập hoặc nạp trực tiếp DB test.
5. **Chưa tích hợp dịch vụ OTP SMS và Push Notification (FCM/WebPush) thực tế:** Môi trường test chỉ xác minh qua `TEST_CONTROL_DIR` và lưu bảng `user_fcm_tokens`.
6. **Bộ `npm run test:api` kho repo còn 69/1728 ca lỗi tồn đọng từ trước** (chủ yếu lỗi fixture W10 trước khi gọi API; đã xác minh 0 lỗi phát sinh mới sau thay đổi Bước 4).

---

## 4. Danh mục tệp bàn giao trong `apps/web`

- Ứng dụng & build: `apps/web/package.json`, `apps/web/server.mjs`, `apps/web/build.mjs`, `apps/web/typecheck.mjs`, `apps/web/public/*`, `apps/web/dist/*`
- Kiểm thử: `apps/web/verify.mjs`, `apps/web/test-local.mjs`, `apps/web/EVIDENCE_SUMMARY.json`
- Tài liệu: `apps/web/README.md`, `apps/web/INTEGRATION_MATRIX.md`, `apps/web/STEP4_TEST_REPORT.md`, `apps/web/STEP5_HANDOVER.md`
- Thay đổi backend tối thiểu hỗ trợ Bước 4: `db/migration.sql` (`api_idempotency_keys`), `apps/api/src/core.ts`, `apps/api/src/main.ts`, `apps/api/src/clinical.ts`, `apps/api/src/late.ts` (idempotency + kiểm soát phạm vi chi nhánh thật).
