# Biên bản kiểm thử Bước 1 · Prototype tương tác DrMayDay (HS-01)

> **Phạm vi:** Chỉ thuộc **Bước 1 · Dựng prototype tương tác** trong `TASK.md`. Toàn bộ dữ liệu tài khoản, cơ sở, mẫu phiếu, câu trả lời, ảnh, chỉ số UAS7, tổn thương, toa thuốc, chỉ định/kết quả xét nghiệm và hướng dẫn đều là **dữ liệu giả lập (fixture)** phục vụ kiểm thử giao diện và điều hướng; không phải khuyến nghị y khoa thật, không tích hợp backend/DB thật.
> **Trạng thái nghiệm thu:** Đã hoàn tất chạy thử tự động trên Chromium (desktop + mobile); **chưa đánh dấu nghiệm thu chốt** trong `TASK.md` để chủ repo duyệt cuối và Codex kiểm thử độc lập.

## 1. Vị trí các tệp đã tạo

Tất cả mã nguồn và biên bản được đặt gọn trong thư mục riêng `apps/prototype/` (không chỉnh sửa `TASK.md`, `docs/*` hay các thay đổi sẵn có trong workspace):

- `apps/prototype/server.mjs` — Máy chủ HTTP Node.js thuần (không phụ thuộc ngoài), giữ kho fixture dùng chung trong bộ nhớ cho nhiều phiên đăng nhập độc lập, phục vụ SPA History API, xác thực ảnh theo phạm vi và API giả lập.
- `apps/prototype/public/index.html` — Khung trang ngữ nghĩa (skip-link, header, sidebar/mobile drawer, modal dialog, bảng điều khiển Fixture tách biệt khỏi giao diện lâm sàng, `aria-live`).
- `apps/prototype/public/styles.css` — Bố cục responsive cho desktop (`>= 821px`) và mobile (`<= 820px`, kiểm thử tại `390×844`): thanh điều hướng bên trái / drawer mobile, bảng desktop / thẻ một cột mobile, tab desktop / select có nhãn mobile, focus ring rõ ràng.
- `apps/prototype/public/api.js` — Tầng gọi API đọc mã `code` trong JSON, chỉ lưu mã phiên mờ `proto_sid` trong `sessionStorage`, trình quản lý hộp thoại/focus trap và xác nhận rời biểu mẫu chưa lưu.
- `apps/prototype/public/router.js` — Định tuyến History API, ngăn xếp điểm vào (`originStore`), bộ nhớ phiên giao diện khôi phục bộ lọc/trang/tab/vị trí cuộn/nháp và chặn `popstate` (Back trình duyệt) khi biểu mẫu đang bẩn.
- `apps/prototype/public/views/auth.js` — Đăng nhập, Đăng ký, Quên mật khẩu (OTP mẫu `123456`, OTP hết hạn `000000` trả `9993`), Hồ sơ cá nhân, Hộp thư thông báo.
- `apps/prototype/public/views/admin.js` — Cơ sở y tế (Chi nhánh → Khoa → Phòng, chặn xóa có phụ thuộc), Tài khoản & Phân công liên cấp (đổi Chi nhánh xóa Khoa/Phòng cũ), Vai trò & Quyền (hộp thoại thu hồi nêu tên vai trò/quyền), Mẫu phiếu (xem trước đổi vai trò & nhánh ẩn/hiện, khóa `1010` trên mẫu đã dùng + Sao chép thành mã mới, bảng xác nhận quy tắc sàng lọc giả lập).
- `apps/prototype/public/views/patient.js` — Hồ sơ của tôi, Sàng lọc → Phiếu khám (câu hỏi nhánh cha/con, nháp trong bộ nhớ) → Xem lại (nút **Sửa** quay đúng nhóm) → Gửi tạo `HS-01` → Tải lên & Gắn ảnh (tách trạng thái **Đã tải lên** / **Đã gắn vào câu trả lời**, mô phỏng lỗi gắn một phần và **Thử gắn lại phần thiếu** bằng ID tệp cũ), Theo dõi UAS7 (tuần `4/7 ngày đã ghi · Tuần chưa đủ dữ liệu`, chặn ngày tương lai và trùng ngày `1010`), Theo dõi Tổn thương (Đợt → Vị trí → Dòng thời gian ảnh).
- `apps/prototype/public/views/staff.js` — Hàng đợi khám (lọc trạng thái, phân trang, bảng trượt lọc mobile), Tìm bệnh nhân mô phỏng cho BS (một mốc / khoảng năm sinh, trùng tên `Nguyễn Mẫu An` khác số che, kết quả rỗng → Tạo bệnh nhân + mô phỏng trùng số `9996`), Lịch sử bệnh nhân.
- `apps/prototype/public/views/record.js` — Màn hình chi tiết hồ sơ lâm sàng theo vai trò và trạng thái (Tiếp nhận & tranh chấp `1010`, Hoàn tất kèm hướng dẫn mẫu, Hủy, Xóa quản trị, tab Tổng quan, Câu trả lời, Ảnh + Trình xem ảnh trả focus, UAS7 chỉ đọc theo ngữ cảnh hồ sơ, Tổn thương, Toa thuốc & xét nghiệm với bước Xem lại → Quay lại chỉnh sửa → Gửi).
- `apps/prototype/public/app.js` — Khởi chạy ứng dụng, điều hướng theo vai trò, đồng bộ huy hiệu thông báo và bảng điều khiển Fixture.
- `apps/prototype/verify.mjs` — Kịch bản kiểm thử Playwright tự khởi động và dọn máy chủ, chạy đủ 5 phiên độc lập (QT Mai, BN An, ĐD Linh, BS Minh, BS Vy) trên cả Desktop (`1280×800`) và Mobile (`390×844`).
- `apps/prototype/TEST_REPORT.md` — Biên bản kiểm thử này.

## 2. Lệnh chạy và điểm vào / đặt lại dữ liệu

### Chạy prototype thủ công
```bash
node apps/prototype/server.mjs
```
- Mặc định lắng nghe tại `http://127.0.0.1:4173/` (có thể đổi cổng bằng biến môi trường `PORT`).
- **Tài khoản mẫu** (mật khẩu mặc định `demo`, có nút chọn nhanh ở trang `/login`):
  - **QT Mai** (Quản trị): `0900000001` → đích `/admin/facilities`
  - **ĐD Linh** (Điều dưỡng · Chi nhánh Mẫu → Khoa Da liễu → Phòng A): `0900000002` → đích `/staff/queue`
  - **BS Minh** (Bác sĩ · Chi nhánh Mẫu → Khoa Da liễu → Phòng A): `0900000003` → đích `/staff/queue`
  - **BS Vy** (Bác sĩ 2 · dùng thử tranh chấp tiếp nhận): `0900000004` → đích `/staff/queue`
  - **BN An** (`Nguyễn Mẫu An · 1994 · ••••0123`): `0900000123` → đích `/patient/records`
- **Phiên độc lập:** Mỗi tab trình duyệt lưu riêng `proto_sid` trong `sessionStorage` (hoặc mở nhiều cửa sổ/Incognito). Có nút **Mở phiên mới (tab riêng)** trong thanh bên và liên kết trong bảng **Fixture**.
- **Đặt lại dữ liệu & nạp fixture kết quả xét nghiệm:**
  - Trên thanh đầu trang bấm nút **Fixture** (tách biệt khỏi giao diện chuyên môn của ĐD/BS/BN):
    - **Đặt lại dữ liệu mẫu (Chạy HS-01 từ đầu)**: `POST /api/proto/reset` với `{ "preset": "default" }` (hồ sơ đầu tiên BN An nộp sẽ nhận mã `HS-01`, sẵn 3 ngày UAS7 trước ngày chạy để sau khi ghi hôm nay thành `4/7 ngày đã ghi`).
    - **Nạp sẵn HS-01 (Đang khám · 4/7 UAS7 · Chờ XN)**: `POST /api/proto/reset` với `{ "preset": "hs01_in_progress" }`.
    - **Nạp fixture kết quả XN cho HS-01**: `POST /api/proto/fixtures/lab-result` với `{ "recordId": "HS-01" }` (chuyển chỉ định `Chờ kết quả` sang `Đã có kết quả` và gửi thông báo cho BN An).

### Chạy kiểm thử tự động desktop + mobile
```bash
node apps/prototype/verify.mjs
```
- Biến môi trường tùy chọn cho máy khác:
  - `PLAYWRIGHT_MODULE`: đường dẫn module Playwright (mặc định thử đường dẫn cục bộ của máy kiểm thử rồi fallback sang `'playwright'`).
  - `CHROMIUM_EXECUTABLE_PATH`: đường dẫn Chromium headless shell (mặc định thử đường dẫn cục bộ rồi fallback sang trình duyệt mặc định của Playwright).

## 3. Kết quả kiểm thử trên Chromium (Desktop & Mobile)

Lần chạy xác minh sau cùng (vòng sửa lỗi theo phát hiện kiểm thử độc lập của Codex): **`16/16` nhóm đạt (`exit code 0`)** trên cả Desktop (`1440×900`) và Mobile (`390×844`).

| Nhóm kiểm thử | Nội dung xác minh (HS-01 & luồng bổ sung) | Desktop (`1440×900`) | Mobile (`390×844`) |
|---|---|---|---|
| **T1 · Tài khoản & 5 phiên riêng** | Đăng ký BN thử, Quên mật khẩu với OTP hết hạn `000000` (`9993` giữ số & xóa OTP), Gửi lại mã, OTP `123456`, đăng nhập đồng thời 5 phiên riêng (QT Mai, BN An, ĐD Linh, BS Minh, BS Vy) về đúng trang đích, sửa Hồ sơ cá nhân & **Quay lại** về đúng màn hình gọi. | PASS (4259ms) | PASS (4446ms) |
| **T2 · Luồng QT thiết lập** | Cơ sở y tế (chặn xóa chi nhánh có phụ thuộc `1010`), Tài khoản → lọc vai trò → đổi Chi nhánh xóa Khoa/Phòng cũ → lưu phân công, Vai trò & quyền (hộp thoại thu hồi nêu tên vai trò & quyền), Mẫu phiếu (`MAU-A` khóa `1010`), `MAU-DA-LIEU` → **Xem trước** (ẩn/hiện câu nhánh con, đổi vai trò BN/BS) → **Về chỉnh sửa** → xác nhận quy tắc sàng lọc giả lập. | PASS (4541ms) | PASS (5142ms) |
| **T3 · Luồng BN nộp HS-01, Browser Back & thử lại khi lỗi** | Hồ sơ của tôi → Tạo phiếu khám → Sàng lọc → thử **Hủy** hiện hộp thoại chưa lưu (**Tiếp tục chỉnh sửa**) → Phiếu khám `MAU-DA-LIEU` (ẩn/hiện câu nhánh cha/con, thêm 2 ảnh) → Xem lại → **Browser Back** từ Xem lại về Phiếu (giữ nháp & ảnh, không hiện hộp thoại) → **Browser Back** về Sàng lọc (giữ đáp án, không hiện hộp thoại) → **Browser Back** rời khỏi biểu mẫu hiện xác nhận giữ/bỏ → bấm **Sửa** Nhóm 2 quay đúng nhóm → mock lỗi nghiệp vụ `1010` cho `POST /api/proto/records` (không `pageerror`, lỗi hiển thị, nút mở lại, dữ liệu & ảnh còn nguyên) → gửi lại thành công tạo `HS-01 · Chờ tiếp nhận` → gắn ảnh lỗi một phần & **Thử gắn lại phần thiếu** → Mở hồ sơ → **Browser Back** sau khi gửi không mở lại bước gửi (về `/patient/records`). | PASS (1818ms) | PASS (1751ms) |
| **T4 · Luồng ĐD rà HS-01 & phạm vi** | Lọc hàng đợi **Chờ tiếp nhận** (mobile qua bảng trượt **Bộ lọc → Áp dụng**) → mở `HS-01` → xác nhận ĐD không có nút Tiếp nhận/Kê toa/Hoàn tất → xem Tổng quan, Câu trả lời, Ảnh → mở trình xem ảnh xác thực & **Đóng ảnh** trả focus về nút thumbnail → **Quay lại hàng đợi** khôi phục bộ lọc `Chờ tiếp nhận` → mở trực tiếp `/records/HS-06` ngoài phạm vi bị chặn `1009`. | PASS (986ms) | PASS (968ms) |
| **T5 · Bàn giao, Tìm BN & tranh chấp BS** | BS Minh tìm không khớp → **Tạo bệnh nhân** → trùng số `0900000123` báo `9996` & **Về kết quả tìm kiếm**; tìm `Nguyễn Mẫu An` thấy 2 người trùng tên khác số che (`••••0123`, `••••0456`); mở Lịch sử BN → thử điểm vào **Tạo phiếu khám** & **Quay lại** giữ nguyên lịch sử + đích **Quay lại kết quả** → mở `HS-01` → **Quay lại lịch sử bệnh nhân** → **Quay lại kết quả** khôi phục từ khóa. BS Minh & BS Vy cùng mở `HS-01`; BS Minh **Tiếp nhận** (`Đang khám · BS Minh`); BS Vy bấm **Tiếp nhận** gặp `1010` và khóa nút kê toa/hoàn tất. **ĐD Linh tải lại trang (`reload`)** thấy `HS-01` chuyển **Đang khám · BS Minh**. | PASS (1349ms) | PASS (1365ms) |
| **T6 · UAS7 thiếu ngày & Tổn thương** | Khi `HS-01` đang khám, BN An mở UAS7 → chặn ngày tương lai → ghi hôm nay → tab Tuần hiển thị **`4/7 ngày đã ghi · Tuần chưa đủ dữ liệu`** và 3 ngày **`Chưa ghi`**; thử ghi trùng ngày báo lỗi `1010` và **Hủy** (xác nhận bỏ thay đổi) về đúng tuần đang xem. BN An tạo **Đợt A (mẫu) → Cẳng tay trái → Ảnh mốc ban đầu**. BS Minh đọc đúng UAS7 và Tổn thương từ tab trong `HS-01`. | PASS (853ms) | PASS (5192ms) |
| **T7 · Toa, XN chờ→kết quả (kèm thử lại khi lỗi), Hoàn tất & Hộp thư** | BS Minh **Tạo toa → Xem lại → Quay lại chỉnh sửa** (giữ nguyên dòng & ghi chú) → mock lỗi nghiệp vụ `1010` khi gửi toa (không `pageerror`, hiện lỗi, nút mở lại) → gửi lại thành công; **Chỉ định xét nghiệm → Xem lại** → mock lỗi nghiệp vụ `1010` (không `pageerror`, hiện lỗi, nút mở lại) → gửi lại thành công (`Chờ kết quả`). ĐD Linh xem **`Chờ kết quả`** → nạp fixture kết quả XN ngoài UI ĐD → ĐD bấm **Tải lại** thấy **`Đã có kết quả` (`12.4 đơn vị mẫu`)**. BS Minh **Hoàn tất** kèm hướng dẫn mẫu (`Đã hoàn tất`). BN An mở **Thông báo → Đánh dấu đã đọc → Mở hồ sơ HS-01** xem hướng dẫn, toa và kết quả → **Quay lại thông báo** khôi phục hộp thư; mở lại UAS7 xác nhận nút ghi mới đã khóa. | PASS (1368ms) | PASS (4948ms) |
| **T8 · Back trình duyệt, mở trực tiếp, responsive & riêng tư** | Mở trực tiếp `/records/HS-01` cho BS Minh (nút quay lại rơi về **Quay lại hàng đợi**) và BN An (**Quay lại hồ sơ của tôi**); thử `page.goBack()` từ `HS-01` về **Hồ sơ của tôi**; kiểm tra khôi phục **Trang 2** hàng đợi khi quay lại từ chi tiết; kiểm tra không tràn ngang (`scrollWidth <= innerWidth + 2`) trên mobile và không rò số điện thoại/mật khẩu/từ khóa/dữ liệu lâm sàng ra URL, `localStorage` hay `sessionStorage`. | PASS (1502ms) | PASS (1502ms) |

## 4. Lỗi phát hiện khi test trình duyệt và đã sửa

### Vòng 1 (tự kiểm thử Bước 1)
1. **Race condition ở nút "Gửi lại mã" (Quên mật khẩu · `views/auth.js`)**
   - *Hiện tượng:* Lệnh `otpEl.value = ''` chạy **sau** `await apiRequest(...)`, khiến thao tác nhập OTP ngay sau khi bấm gửi lại có nguy cơ bị xóa trắng.
   - *Khắc phục:* Xóa `otpEl.value` ngay khi bấm, vô hiệu hóa nút trong lúc gửi và hiển thị banner trạng thái `#fp2-status` sau khi hoàn tất.
2. **Giữ nhầm `selectedDetail` cũ khi đổi bộ lọc vai trò (Tài khoản · `views/admin.js`)**
   - *Hiện tượng:* Khi QT đổi bộ lọc vai trò từ `Tất cả` sang `Điều dưỡng`, ngăn chi tiết bên phải vẫn giữ tài khoản `QT Mai` cũ thay vì chuyển sang `ĐD Linh` thuộc kết quả lọc mới.
   - *Khắc phục:* Đặt lại `selectedDetail = null` mỗi lần tải danh sách và tự chọn phần tử đầu tiên khi `cache.selectedId` không còn thuộc danh sách đã lọc.
3. **Thông báo lỗi trùng ngày UAS7 (`1010`) bị xóa ngay sau khi tải lại lịch sử (`views/patient.js`)**
   - *Hiện tượng:* Khi API trả `1010` (trùng ngày), hàm gọi `await load()` để làm mới lịch sử nhưng `render()` vẽ lại `#uas-err` ở trạng thái `hidden`, khiến người dùng không đọc được thông báo lỗi.
   - *Khắc phục:* Lưu `formError` trong trạng thái màn hình để giữ nguyên thông báo lỗi sau khi tải lại lịch sử, chỉ xóa khi người dùng lưu thành công hoặc hủy biểu mẫu.
4. **Đồng bộ DOM tab hồ sơ (`views/record.js`) & bộ chọn hiển thị mobile (`verify.mjs`)**
   - Bổ sung `data-active-tab` trên `#record-tab-content` để đánh dấu rõ tab đã nạp xong dữ liệu bất đồng bộ (`uas7`, `lesions`).
   - Cập nhật kịch bản test mobile dùng bộ chọn `:visible` khi mở thẻ hàng đợi mobile (`.mobile-cards-only`) và xác nhận hộp thoại **Bỏ thay đổi** khi hủy biểu mẫu UAS7 đang nhập dở.

### Vòng 2 (sửa 2 lỗi từ kiểm thử độc lập của Codex)
5. **`e.currentTarget` bị `null` sau `await` khi gặp lỗi nghiệp vụ ở Gửi phiếu, Gửi toa và Gửi chỉ định (`views/patient.js`, `views/record.js`)**
   - *Hiện tượng:* Khi `POST /api/proto/records` (hoặc `/prescription`, `/lab-orders`) trả lỗi nghiệp vụ, gọi `e.currentTarget.disabled = false` sau `await` ném `TypeError: Cannot set properties of null (setting 'disabled')`, làm nút bị khóa vĩnh viễn và không hiện thông báo lỗi để thử lại.
   - *Khắc phục:* Giữ tham chiếu nút (`const submitBtn = e.currentTarget;` / `const btn = e.currentTarget;`) trước `await`, bọc `try/catch` cho lỗi mạng, mở khóa lại nút và hiển thị thông báo lỗi tại chỗ (`#rev-err`, `#rx-rev-err`, `#lab-rev-err`) trong khi giữ nguyên câu trả lời/dòng thuốc/chỉ định và ảnh đã chọn để gửi lại. Đã bổ sung assertion mock lỗi & gửi lại thành công trên cả desktop (`1440×900`) và mobile (`390×844`) trong `verify.mjs`.
6. **Browser Back tại màn Xem lại bật hộp thoại "Rời khỏi biểu mẫu chưa lưu?" thay vì lùi về Phiếu (`router.js`, `app.js`, `views/patient.js`)**
   - *Hiện tượng:* Các bước `Sàng lọc → Phiếu → Xem lại` trước đó dùng chung một mục lịch sử `/patient/intake`, nên bấm Back trình duyệt tại `Xem lại` nhảy thẳng ra khỏi `/patient/intake` và kích hoạt cảnh báo chưa lưu.
   - *Khắc phục:* Tách lịch sử điều hướng theo các đường dẫn mờ `/patient/intake` (Sàng lọc) → `/patient/intake/form` (Phiếu) → `/patient/intake/review` (Xem lại) → `/patient/intake/attach` (Gắn ảnh). Truyền `targetPath` vào `isFormDirty(targetPath)` để Back giữa các bước chưa gửi không hiện hộp thoại và giữ nguyên nháp/ảnh; chỉ khi Back thực sự rời khỏi `/patient/intake*` mới hiện hộp thoại giữ/bỏ. Gắn `intakeToken` đánh dấu phiên đã gửi trong `appState.submittedIntakeTokens` để Browser Back sau khi nộp không bao giờ mở lại bước gửi/xem lại/nhập phiếu; giữ nguyên nút **Sửa** theo nhóm và điểm vào từ **Lịch sử bệnh nhân** cho luồng BS. Đã bổ sung assertion desktop (`1440×900`) và mobile (`390×844`) trong `verify.mjs`.

## 5. Giới hạn còn lại (theo đúng phạm vi Bước 1)

- Dữ liệu lưu trong bộ nhớ tiến trình `server.mjs`; khởi động lại server sẽ tự đưa dữ liệu về trạng thái mặc định ban đầu.
- Tìm/tạo bệnh nhân, đọc lại toa thuốc, nhập kết quả xét nghiệm, OTP và đăng ký push đều là mô phỏng bằng fixture theo bảng phụ thuộc trong `TASK.md`; không kết nối backend `apps/api`, DB hay dịch vụ bên ngoài.
- Chưa thực hiện Bước 2–5 (thiết kế chi tiết cuối cùng, tích hợp API thật 100 thao tác, kiểm thử backend thật, nghiệm thu chốt).

## 6. Các bước tái hiện độc lập cho Codex

1. **Chạy tự động toàn bộ ca HS-01 (desktop + mobile):**
   ```bash
   node apps/prototype/verify.mjs
   ```
   Kỳ vọng: In ra `SUMMARY: 16/16 test groups PASSED across Desktop & Mobile.` và thoát với mã `0`.
2. **Kiểm thử thủ công trên trình duyệt:**
   - Khởi động server: `node apps/prototype/server.mjs`
   - Mở 4–5 tab riêng tại `http://127.0.0.1:4173/login` và đăng nhập lần lượt QT Mai (`0900000001`), BN An (`0900000123`), ĐD Linh (`0900000002`), BS Minh (`0900000003`), BS Vy (`0900000004`) với mật khẩu `demo`.
   - Đi theo trình tự HS-01 trong `docs/WORKFLOW_WALKTHROUGH.md` (QT kiểm tra cơ sở/phân công/xem trước mẫu → BN sàng lọc, nhập phiếu, bấm **Sửa** ở trang Xem lại, gửi tạo `HS-01`, thử gắn ảnh lỗi & **Thử gắn lại** → ĐD lọc `Chờ tiếp nhận` rà `HS-01` → BS Minh & BS Vy cùng mở `HS-01` thử tranh chấp tiếp nhận → ĐD nhấn `F5` tải lại thấy `Đang khám · BS Minh` → BN ghi UAS7 thấy `4/7 ngày đã ghi · Tuần chưa đủ dữ liệu` & thêm Đợt tổn thương → BS Minh kê toa/chỉ định → bấm **Fixture → Nạp fixture kết quả XN cho HS-01** → ĐD bấm **Tải lại** thấy `Đã có kết quả` → BS Minh **Hoàn tất** → BN mở **Thông báo** xem lại toa, kết quả, hướng dẫn và bấm **Quay lại thông báo**).
   - Thử mở trực tiếp `http://127.0.0.1:4173/records/HS-01` trên tab BS Minh và BN An, thử mở `http://127.0.0.1:4173/records/HS-06` trên tab ĐD Linh (xác nhận bị chặn `1009`), thử thu nhỏ màn hình xuống `390×844` để kiểm tra mobile drawer, bộ lọc trượt và select chuyển tab.
