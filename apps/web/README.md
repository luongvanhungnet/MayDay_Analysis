# DrMayDay Web (`apps/web`)

Frontend web responsive (Desktop `1440×900` và Mobile `390×844`) kết nối trực tiếp backend NestJS (`apps/api`) qua same-origin HTTP proxy (`apps/web/server.mjs`), hoàn thiện theo thiết kế WCAG 2.1 AA Bước 2 và nghiệm thu Bước 3–5 cho **môi trường kiểm thử cục bộ (dữ liệu giả)**.

## Cấu trúc thư mục

- [server.mjs](server.mjs): Máy chủ tĩnh + same-origin reverse proxy `/api/*` ghim cứng vào origin của `API_URL` (tước header kiểm thử nội bộ `x-mayday-test-key`, chặn path override `//`, `..`, `\`) + lớp fixture cô lập `/api/web-fixtures/*` (chỉ bật có chủ ý khi `WEB_FIXTURE_MODE=1`, **luôn tắt khi `NODE_ENV=production`**).
- [build.mjs](build.mjs) & [typecheck.mjs](typecheck.mjs): Kiểm tra cú pháp, đường dẫn ES module và đóng gói bản build tĩnh ra `apps/web/dist/`.
- `public/`:
  - [index.html](public/index.html), [tokens.css](public/tokens.css), [styles.css](public/styles.css)
  - [api.js](public/api.js): Chuẩn hóa mã nghiệp vụ `code` (HTTP 200), kho token thuần RAM có `sessionEpoch` (ngăn race logout-during-refresh và ngăn refresh lặp khi nhiều request gửi token cũ nhận `9998` lệch thời điểm), tải ảnh xác thực qua `blob:` URL có thu hồi khi đóng/đăng xuất, hỗ trợ header `Idempotency-Key`.
  - [router.js](public/router.js): History API router, nhớ đích deep link khi chưa đăng nhập để chuyển thẳng sau login, ngăn xếp quay lại theo điểm vào (`origin`), giữ bộ lọc/trang/cuộn trong RAM và cảnh báo rời biểu mẫu chưa lưu.
  - [app.js](public/app.js) và các màn hình `views/auth.js`, `views/admin.js`, `views/patient.js`, `views/staff.js`, `views/record.js`.
- Tài liệu nghiệm thu & bàn giao:
  - [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md): Ma trận 100 thao tác API + phân loại bằng chứng Bước 4 (`54 UI E2E thật / 44 API hợp đồng thật / 2 Mô phỏng fixture cô lập`).
  - [EVIDENCE_SUMMARY.json](EVIDENCE_SUMMARY.json): Báo cáo lưu cùng bản bàn giao. Các lần chạy mới của `test-local.mjs` ghi báo cáo vào `.data/runs/web-*/EVIDENCE_SUMMARY.json`.
  - [STEP4_TEST_REPORT.md](STEP4_TEST_REPORT.md): Báo cáo kiểm thử Bước 4 (Desktop/Mobile, 5 lỗi đã sửa, so sánh mốc `npm run test:api`).
  - [STEP5_HANDOVER.md](STEP5_HANDOVER.md): Gói bàn giao và kịch bản diễn tập mô phỏng theo 4 vai trò QT/BN/ĐD/BS (ghi rõ chưa có đại diện nghiệp vụ thật ký duyệt).
- Kiểm thử:
  - [verify.mjs](verify.mjs): 7 nhóm kiểm tra tĩnh, bảo mật proxy/fixture, race refresh `api.js`, WCAG AA contrast và UI smoke Desktop/Mobile/390×460.
  - [test-local.mjs](test-local.mjs): Bộ E2E thật trên PostgreSQL 18 tạm `mayday_test_*` + NestJS `apps/api` thật + Playwright 4 vai trò (Desktop `1440×900` & Mobile `390×844`) + quét hợp đồng 100 API.

## Biến môi trường

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `API_URL` | `http://127.0.0.1:3000` | Origin backend NestJS (`apps/api`) mà same-origin proxy ghim cứng khi chuyển tiếp `/api/*`. |
| `WEB_HOST` / `HOST` | `127.0.0.1` | Giao diện mạng lắng nghe của `apps/web/server.mjs`. |
| `WEB_PORT` / `PORT` | `4173` | Cổng lắng nghe của frontend web. |
| `WEB_SERVE_DIST` | `0` | Đặt `1` để phục vụ tài nguyên tĩnh từ `apps/web/dist/` sau khi `npm run build`. |
| `WEB_FIXTURE_MODE` | `0` (tắt mặc định) | **Tắt mặc định**; đặt `1` ở môi trường test cục bộ để bật `/api/web-fixtures/*`. Khi `NODE_ENV=production` **luôn bị tắt cứng** kể cả đặt `WEB_FIXTURE_MODE=1`. |
| `WEB_FIXTURE_ADMIN_KEY` | Ngẫu nhiên mỗi lần khởi động | Khóa xác thực `X-Web-Fixture-Admin-Key` bắt buộc cho `POST /api/web-fixtures/reset` và `POST /api/web-fixtures/sync-patients`. |
| `MAYDAY_CLINIC_BRANCH_ID` | *(trống — thiết lập trên `apps/api`)* | ID chi nhánh mặc định cho hồ sơ BN chưa phân công bác sĩ trong môi trường test đơn cơ sở (VD: `1`). |

## Lệnh build, kiểm tra và chạy (chỉ môi trường test cục bộ)

Từ thư mục gốc repo:

```bash
# 1. Build & typecheck cho cả @mayday/api và @mayday/web
npm run build
npm run typecheck

# 2. Chạy kiểm tra tĩnh, bảo mật proxy/fixture, race refresh & UI smoke (7/7)
node apps/web/verify.mjs

# 3. Chạy E2E tích hợp thật trên PostgreSQL 18 cục bộ + NestJS thật (Desktop & Mobile + 100 API)
PGUSER=postgres PGPASSWORD=... PGPORT=5432 node apps/web/test-local.mjs

# 4. Dựng trọn bộ môi trường diễn tập thủ công 1 lệnh (DB tạm + NestJS thật + Web từ apps/web/dist + tài khoản/mẫu sẵn)
PGUSER=postgres PGPASSWORD=... PGPORT=5432 node apps/web/test-local.mjs --serve

# 5. Kiểm tra nhanh mầm dữ liệu & đăng nhập của chế độ --serve rồi tự dọn DB tạm
PGUSER=postgres PGPASSWORD=... PGPORT=5432 node apps/web/test-local.mjs --serve-smoke

# 6. Chạy bộ hợp đồng API repo (mốc baseline 1659/1728 pass)
npm run test:api

# 7. (Tùy chọn) Chỉ khởi động frontend nếu backend test đã chạy sẵn tại API_URL
API_URL=http://127.0.0.1:3000 WEB_FIXTURE_MODE=1 WEB_SERVE_DIST=1 WEB_FIXTURE_ADMIN_KEY=local-test-key node apps/web/server.mjs
```

## Cơ chế phiên RAM, Reload tab, Deep link & Reset / OTP thử nghiệm

1. **Phiên RAM & Reload tab (chính sách bảo mật):**
   - `token`, `refresh_token`, nháp biểu mẫu và từ khóa tìm kiếm **chỉ nằm trong RAM** (`localStorage`, `sessionStorage`, `IndexedDB` luôn trống; URL không chứa PII/token).
   - **Hệ quả có chủ đích:** Bấm tải lại toàn trang trình duyệt (F5 / `reload`) sẽ xóa RAM và yêu cầu đăng nhập lại.
   - **Deep link:** Khi mở thẳng đường dẫn như `/records/1` lúc chưa đăng nhập (hoặc sau khi reload), router ghi nhớ đường dẫn đích; ngay sau khi đăng nhập hợp lệ sẽ tự mở lại đúng `/records/1` (nếu sai quyền/phạm vi, server trả `1009` và UI ẩn toàn bộ dữ liệu).
   - **Tải lại dữ liệu trong phiên:** Nút **Tải lại** trên Hàng đợi (`/staff/queue`), Chi tiết hồ sơ (`/records/:id`) và tab Toa & XN gọi lại API thật, giữ nguyên phiên RAM và cập nhật bàn giao tức thì.
2. **Cách dựng & đặt lại dữ liệu diễn tập thủ công (`--serve`):**
   - Chạy `npm run build` rồi `PGUSER=... PGPASSWORD=... PGPORT=... node apps/web/test-local.mjs --serve` để tự động tạo DB PostgreSQL tạm `mayday_test_serve_*`, khởi chạy NestJS thật (`MAYDAY_CLINIC_BRANCH_ID=1`) và frontend từ `apps/web/dist/` (cổng mặc định `http://127.0.0.1:4173`, tự chọn cổng rảnh nếu bận), nạp sẵn 4 vai trò (`QT Mai`, `ĐD Linh`, `BS Minh`, `BS Vy`, `Nguyễn Mẫu An`, `Bệnh Nhân Khác`, `ĐD Ngoài Phạm Vi` · cùng mật khẩu `Demo@1234`), mẫu `MAU_DA_LIEU` và quy tắc sàng lọc.
   - Đặt `MAYDAY_CLOUD_SCHEMA` để dùng bản dump cấu trúc cloud và `WEB_PORT` để chọn cổng. Có thể đổi tài khoản quản trị thử nghiệm bằng `MAYDAY_DEMO_ADMIN_PHONE` và `MAYDAY_DEMO_ADMIN_PASSWORD`. Các thiết lập này chỉ áp dụng cho database tạm của chế độ diễn tập.
   - Nhấn `Ctrl+C` (`SIGINT`/`SIGTERM`) sẽ dừng cả Web + NestJS và tự động xóa DB tạm (`dropdb --force`); chạy lại `--serve` luôn bắt đầu từ dữ liệu sạch.
   - Nếu chỉ muốn đặt lại fixture trong bộ nhớ mà không khởi động lại server, gọi `POST /api/web-fixtures/reset` kèm header `X-Web-Fixture-Admin-Key` (in ra khi khởi động `--serve`).
3. **Cách lấy mã OTP thử nghiệm cục bộ (không gọi SMS/nhà cung cấp thật):**
   - Khởi động `apps/api` với `MAYDAY_TEST_ENV=1`, `MAYDAY_TEST_DB=1`, `MAYDAY_TEST_DB_NAME=mayday_test_*`, `MAYDAY_TEST_RUN_ID=<id>` và `TEST_CONTROL_DIR=<thư mục cục bộ>`.
   - Khi người dùng gửi `POST /api/auth/forgot-password`, backend ghi mã OTP 6 số vào `<TEST_CONTROL_DIR>/otp-<so_dien_thoai>.txt` (chế độ `0600`). Nhập sai mã trả `9993` và xóa ô OTP; bấm **Gửi lại mã** phát hành mã mới và vô hiệu mã cũ.
