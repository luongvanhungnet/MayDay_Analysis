# DrMayDay · Đặc tả thiết kế giao diện chi tiết (Bước 2)

> **Phạm vi:** Bước 2 · Thiết kế giao diện chi tiết trong `TASK.md`. Kế thừa prototype Bước 1 (`apps/prototype/`) và lấy [SCREEN_FLOW.md](../../docs/SCREEN_FLOW.md), [WORKFLOW_WALKTHROUGH.md](../../docs/WORKFLOW_WALKTHROUGH.md) và [API_SPEC.md](../../docs/API_SPEC.md) làm nguồn sự thật. Không tự suy ra endpoint mới hay hợp đồng production.
> **Trạng thái duyệt:** Các lựa chọn thiết kế dưới đây chờ chủ repo nghiệm thu chốt trước khi bắt đầu Bước 3.
> **Liên kết nhanh:** [Bộ thiết kế trực quan (`index.html`)](index.html) · [Catalogue 11 trạng thái](STATE_CATALOGUE.md) · [Ma trận 100 thao tác API](API_UI_MATRIX.md) · [Biên bản đối chiếu 6 mục Bước 2](DESIGN_REVIEW_REPORT.md).

---

## 1. Hệ thống Design Token (`tokens.css`)

### 1.1. Bảng màu ngữ nghĩa và độ tương phản (WCAG 2.1 AA)

Tất cả các cặp màu văn bản chính/phụ đạt tỷ lệ tương phản **≥ 4.5:1**; viền ô nhập liệu và vòng focus đạt **≥ 3.0:1** (WCAG 1.4.11). So với prototype Bước 1, hai điểm đã được nâng chuẩn tương phản: viền ô nhập nâng từ `#94a3b8` lên `#64748b` (4.73:1 trên `#ffffff`) và chữ cảnh báo nâng từ `#b45309` lên `#92400e` (6.42:1 trên `#fef3c7`).

| Nhóm | Token | Giá trị | Vai trò sử dụng | Tương phản mục tiêu |
|---|---|---|---|---|
| Nền & bề mặt | `--color-bg` / `--color-surface` / `--color-surface-alt` | `#f4f7fb` / `#ffffff` / `#f8fafc` | Nền trang, thẻ nội dung, khu phụ | — |
| Viền | `--color-border` / `--color-border-strong` | `#cbd5e1` / `#64748b` | Phân tách thẻ/bảng; viền input/button | `border-strong` trên `#fff` ≥ 4.7:1 |
| Chữ | `--color-text` / `--color-text-secondary` / `--color-text-muted` | `#0f172a` / `#334155` / `#475569` | Tiêu đề/nội dung, nhãn phụ, mô tả | ≥ 7.0:1 trên `#fff` và `#f4f7fb` |
| Chính (Teal y tế) | `--color-primary` / `--color-primary-hover` | `#0f766e` / `#115e59` | Nút hành động chính (1 mỗi màn hình), tab đang chọn | Trắng trên primary ≥ 5.4:1 |
| Chính mềm | `--color-primary-ink` / `--color-primary-soft` | `#115e59` / `#ccfbf1` | Mục menu đang chọn, hàng bảng đang chọn | ≥ 6.7:1 |
| Thông tin / Đang khám | `--color-info-ink` / `--color-info-soft` | `#1e40af` / `#dbeafe` | Trạng thái **Đang khám**, thông báo hướng dẫn | ≥ 6.9:1 |
| Thành công / Hoàn tất | `--color-success-ink` / `--color-success-soft` | `#166534` / `#dcfce7` | Trạng thái **Đã hoàn tất**, lưu thành công | ≥ 6.3:1 |
| Cảnh báo / Chờ nhận | `--color-warning-ink` / `--color-warning-soft` | `#92400e` / `#fef3c7` | **Chờ tiếp nhận**, UAS7 thiếu ngày, mẫu đã dùng | ≥ 6.4:1 |
| Nguy hiểm / Lỗi | `--color-danger` / `--color-danger-ink` / `--color-danger-soft` | `#b91c1c` / `#991b1b` / `#fee2e2` | Hành động phá hủy, lỗi trường, bị từ chối `1009` | Trắng/đỏ ≥ 6.4:1; ink/soft ≥ 6.7:1 |
| Trung tính / Đã hủy | `--color-neutral-ink` / `--color-neutral-soft` | `#334155` / `#e2e8f0` | **Đã hủy**, **Bản nháp**, bộ đếm menu | ≥ 8.1:1 |
| Vòng Focus | `--color-focus-ring` | `#1d4ed8` (`3px solid`, `offset 2px`) | Trạng thái `:focus-visible` toàn hệ thống | ≥ 6.7:1 trên `#fff` |

### 1.2. Kiểu chữ, Khoảng cách, Bo góc, Bóng đổ và Tầng hiển thị

- **Font chữ:** System stack ưu tiên tiếng Việt sắc nét (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif`); mã hồ sơ (`HS-01`), mã mẫu (`MAU-DA-LIEU`), SĐT che (`••••0123`) và đường dẫn API dùng `--font-mono`.
- **Thang chữ:** `--text-xs` (`12px` nhãn cột/chú thích), `--text-sm` (`13px` nhãn trường/phân trang), `--text-base` (`14px` mật độ lâm sàng desktop), `--text-md` (`16px` bắt buộc cho input mobile tránh auto-zoom iOS), `--text-lg` (`18px`), `--text-xl` (`22px` tiêu đề trang desktop; `19px` trên mobile).
- **Khoảng cách (bội số 4px):** `4 / 8 / 12 / 16 / 20 / 24 / 32 / 40px`.
- **Bo góc:** `--radius-xs` (`6px`), `--radius-sm` (`8px` nút/ô nhập/thẻ danh sách), `--radius-md` (`12px` thẻ chính/hộp thoại), `--radius-lg` (`16px` bottom-sheet mobile), `--radius-pill` (`999px` huy hiệu trạng thái).
- **Z-index:** Header `50` → Backdrop `100` → Drawer mobile `120` → Modal/Sheet `150` → Toast `200` → Skip-link `1000`.
- **Giảm chuyển động:** Tôn trọng `@media (prefers-reduced-motion: reduce)`.

---

## 2. Breakpoint, Khung trang và Chuẩn thành phần

| Breakpoint | Màn hình tham chiếu | Khung trang & Điều hướng | Danh sách & Chi tiết | Tab & Bộ lọc |
|---|---|---|---|---|
| **Desktop** (`>= 1024px`) | `1440×900` | Header cố định (`58px`), thanh điều hướng trái (`268px`) theo vai trò, nội dung tối đa `1280px`. | Bảng mật độ phù hợp bên trái + ngăn chi tiết bên phải (`1.35fr / 1fr`). | Bộ lọc ngang trên danh sách; tab ngang `role="tablist"`. |
| **Tablet** (`821px–1023px`) | `900×1024` | Thanh điều hướng trái giữ gọn hoặc thu gọn; bố cục chia đôi chuyển xếp dọc 1 cột. | Bảng cuộn ngang cục bộ (`.table-wrap`), chi tiết xếp dưới hoặc mở toàn khung. | Bộ lọc tự xuống dòng (`flex-wrap`). |
| **Mobile** (`<= 820px`) | `390×844` | Header gồm **☰ Menu** (mở Drawer trái) và **Thông báo** (kèm huy hiệu chưa đọc). | Thẻ 1 cột (`.mobile-cards-only`) thay bảng rộng; chi tiết toàn màn hình có thanh **← Quay lại**. | Bộ lọc mở dạng **bảng trượt đáy (bottom-sheet)** có **Áp dụng** & **Xóa bộ lọc**; tab chuyển sang `<select>` có `<label>`. |
| **Mobile thu ngắn / Bàn phím ảo** (`height <= 520px`) | `390×460` (mô phỏng) | Bỏ `position: sticky` ở header để nhường chiều cao hiển thị trường đang gõ. | Hành động chính đặt ở cuối biểu mẫu trong dòng cuộn, tuyệt đối không ghim thanh cố định che ô nhập. | Ô nhập dùng `scroll-margin-bottom: 64px` và chạm tối thiểu `44×44px`. |

### Chuẩn 12 nhóm thành phần cốt lõi
1. **Khung trang (Page Shell):** Skip-link đầu DOM → `<header>` → `<aside>` / `<nav>` theo vai trò → `<main id="main-content" tabindex="-1">`.
2. **Điều hướng theo vai trò:**
   - **QT:** Cơ sở y tế (mặc định), Tài khoản, Vai trò & quyền, Mẫu phiếu, Thông báo, Hồ sơ cá nhân, Đăng xuất.
   - **BN:** Hồ sơ của tôi (mặc định), Tạo phiếu khám, Theo dõi (UAS7, Tổn thương), Thông báo, Hồ sơ cá nhân, Đăng xuất.
   - **ĐD:** Hàng đợi khám (mặc định), Thông báo, Hồ sơ cá nhân, Đăng xuất.
   - **BS:** Hàng đợi khám (mặc định), Tìm bệnh nhân (mô phỏng đến khi có handler), Thông báo, Hồ sơ cá nhân, Đăng xuất.
3. **Tiêu đề & Hành động chính:** Mỗi màn hình tối đa **1 nút chính** (`.btn-primary`) ở góc phải tiêu đề (danh sách) hoặc cuối biểu mẫu (form).
4. **Bảng desktop & Thẻ mobile:** Không ẩn thông tin quan trọng trên mobile; thẻ 1 cột hiển thị đủ mã/tên tối thiểu, trạng thái (badge), thời điểm, phân công.
5. **Bộ lọc & Phân trang:** Nút **Tìm kiếm** / **Áp dụng** mới gửi truy vấn và đưa về trang `1`. Nếu lọc chữ trên dữ liệu một trang đã tải, gắn nhãn **Chỉ lọc trang này**.
6. **Tab & Mục chọn mobile:** Đồng bộ hai chiều giữa `role="tablist"` (desktop) và `<select>` có nhãn (mobile). Hỗ trợ phím `ArrowLeft`/`ArrowRight`.
7. **Ngăn chi tiết:** Khi đổi bộ lọc danh sách làm bản ghi đang chọn không còn trong kết quả, phải reset ngăn chi tiết (tránh giữ nhầm bản ghi cũ — rút kinh nghiệm từ lỗi Bước 1).
8. **Hộp thoại xác nhận phá hủy:** Luôn nêu rõ **tên đối tượng đích** và **hậu quả cụ thể** (VD: gỡ ảnh giữ tệp vs xóa tệp; thu hồi quyền nêu tên vai trò + quyền + tác động lên người dùng).
9. **Trình xem ảnh xác thực:** Nạp ảnh qua `fetch` có Bearer token → blob URL tạm; kiểm tra `Content-Type` ảnh; `URL.revokeObjectURL()` khi đóng hoặc đăng xuất.
10. **Thông báo tại trường & Live Region:** Lỗi gắn cạnh trường qua `aria-describedby` + `aria-invalid="true"`; trạng thái tải/lưu/lỗi phát qua `#live-announcer` (`aria-live="polite"` hoặc `role="alert"`).
11. **Huy hiệu trạng thái hồ sơ:** **Bản nháp** (neutral), **Chờ tiếp nhận** (warning), **Đang khám** (info), **Đã hoàn tất** (success), **Đã hủy** (neutral).
12. **Bước xem lại lâm sàng:** Áp dụng bắt buộc trước khi gửi **Phiếu khám**, **Toa thuốc** và **Chỉ định xét nghiệm**, cho phép quay lại chỉnh sửa đúng nhóm/dòng mà không mất dữ liệu.

---

## 3. Đặc tả chi tiết trường dữ liệu theo nhóm màn hình

Quy ước: `(*)` = Bắt buộc; lỗi hiển thị ngay dưới trường liên kết bằng `aria-describedby`. Mọi tên, số điện thoại, thuốc, xét nghiệm, hướng dẫn trong bảng đều là ví dụ giả lập.

### 3.1. Tài khoản, Đăng nhập, Khôi phục & Hồ sơ cá nhân (Nhóm 1 · A1)

| Biểu mẫu | Thứ tự & Nhãn tiếng Việt | Bắt buộc | Mặc định / Định dạng / Đơn vị | Lỗi tại trường & Xác nhận |
|---|---|---|---|---|
| **Đăng nhập** | 1. Số điện thoại · 2. Mật khẩu (nút Hiện/Ẩn) | SĐT `(*)`, Mật khẩu `(*)` | `tel`, 10 chữ số · ẩn ký tự | Thiếu (`1002`), sai định dạng SĐT (`1004`), sai mật khẩu (`9995`), chưa đăng ký (`9992`). |
| **Đăng ký (BN)** | 1. Họ và tên · 2. Số điện thoại · 3. Giới tính · 4. Năm sinh (tùy chọn theo API) · 5. Mật khẩu · 6. Xác nhận mật khẩu | Họ tên, SĐT, Giới tính, Mật khẩu, Xác nhận `(*)` | Giới tính: chọn từ danh sách chuẩn API | Trùng SĐT (`9996`), mật khẩu xác nhận không khớp (client). Thành công chuyển Đăng nhập kèm xác nhận. |
| **Quên mật khẩu · Bước 1** | 1. Số điện thoại | SĐT `(*)` | `inputmode="tel"` | SĐT không tồn tại (`9992`). |
| **Quên mật khẩu · Bước 2** | 1. Mã xác thực OTP · 2. Mật khẩu mới · 3. Xác nhận mật khẩu mới | Cả 3 `(*)` | OTP 6 chữ số (`inputmode="numeric"`, `maxlength="6"`) | OTP sai/hết hạn/đã dùng (`9993`): **giữ SĐT**, xóa trắng ô OTP ngay khi bấm **Gửi lại mã**, chặn race condition. |
| **Hồ sơ cá nhân (Sửa)** | 1. Họ và tên · 2. Số điện thoại · 3. Giới tính · 4. Năm sinh / các trường cá nhân được phép | Họ tên, SĐT `(*)` | Nạp từ `GET /api/profile` | Sai kiểu (`1003`), thiếu trường (`1002`). Rời khi chưa lưu hỏi **Tiếp tục chỉnh sửa** / **Bỏ thay đổi**. |
| **Đổi mật khẩu** | 1. Mật khẩu cũ · 2. Mật khẩu mới · 3. Xác nhận mật khẩu mới | Cả 3 `(*)` | Ẩn mật khẩu, có nút Hiện/Ẩn | Sai mật khẩu cũ (`9995`), xác nhận không khớp (`1004`). |

### 3.2. Tài khoản, Vai trò & Quyền, Cơ sở y tế (Nhóm 2 & 3 · A2, A3)

| Biểu mẫu | Thứ tự & Nhãn tiếng Việt | Bắt buộc | Mặc định / Ràng buộc | Lỗi tại trường & Xác nhận |
|---|---|---|---|---|
| **Thêm nhân viên** (`/auth/create-staff`) | 1. Họ tên · 2. Số điện thoại · 3. Giới tính · 4. Mật khẩu · 5. Vai trò · 6. Chi nhánh · 7. Khoa · 8. Phòng (tùy chọn) | 1–7 `(*)` · 8 tùy chọn | Phòng lọc theo Khoa; Khoa lọc theo Chi nhánh | Trùng SĐT (`9996`), phòng sai khoa (`1004`), phòng không tồn tại (`9992`). |
| **Thêm / Sửa tài khoản** (`/admin/users`) | 1. Họ tên · 2. SĐT · 3. Mật khẩu (khi tạo) · 4. Giới tính · 5. Vai trò (ngoài QT khi tạo) · 6. Trạng thái hoạt động | 1–5 `(*)` | Hoạt động = Đang hoạt động | Đổi vai trò hoặc **Ngừng hoạt động** mở hộp thoại nêu rõ **tên + vai trò đích**. Không tự tắt/đổi vai trò của chính QT đang đăng nhập. |
| **Phân công nhân viên** | 1. Chi nhánh · 2. Khoa · 3. Phòng (tùy chọn) | Chi nhánh, Khoa `(*)` | Giá trị phân công hiện tại | Đổi Chi nhánh xóa Khoa/Phòng cũ; đổi Khoa xóa Phòng cũ. Phòng không thuộc Khoa (`1004`). |
| **Vai trò / Quyền** | Vai trò: 1. Tên · 2. Mô tả · 3. Vai trò cha (tùy chọn). Quyền: 1. Tên định danh · 2. Mô tả | Tên `(*)` | — | Trùng tên (`9996`). **Thu hồi quyền** / **Xóa quyền** mở hộp thoại nêu rõ vai trò, quyền và tác động. |
| **Chi nhánh / Khoa / Phòng** | Chi nhánh: 1. Tên · 2. Điện thoại · 3. Địa chỉ. Khoa: 1. Chi nhánh cha · 2. Tên khoa · 3. Mô tả. Phòng: 1. Khoa cha · 2. Tên phòng · 3. Mô tả | Tên, cấp cha (Khoa/Phòng), SĐT & Địa chỉ (Chi nhánh) `(*)` | Cấp cha tự điền từ nhánh đang chọn | Trùng tên (`9996`), thiếu trường (`1002`), xóa có phụ thuộc (`1009`/`1010`) giữ nguyên mục và hiện lý do. |

### 3.3. Tìm bệnh nhân, Phiếu khám, Bệnh án (Nhóm 4 · A5)

| Biểu mẫu | Thứ tự & Nhãn tiếng Việt | Bắt buộc | Mặc định / Định dạng | Lỗi tại trường & Xác nhận |
|---|---|---|---|---|
| **Tìm bệnh nhân (BS · Mô phỏng)** | 1. Họ tên hoặc số điện thoại · 2. Giới tính · 3. Năm sinh đơn (`min_year`) HOẶC bật **Khoảng năm sinh** (`Từ năm` – `Đến năm`) | Không bắt buộc hết (ít nhất bấm **Tìm kiếm**) | Năm sinh: chế độ đơn; Giới tính: Tất cả; `page=1` | `min_year > max_year` chặn ngay tại client, focus về ô `Từ năm`. Không ghi từ khóa lên URL điều hướng. |
| **Tạo bệnh nhân (BS · Mô phỏng)** | 1. Họ tên · 2. Số điện thoại · 3. Giới tính · 4. Năm sinh | Họ tên, SĐT `(*)` | `is_active = 1` | Trùng SĐT (`9996`): giữ nguyên biểu mẫu, hiện nút **Về kết quả tìm kiếm** khôi phục truy vấn cũ. |
| **Sàng lọc → Phiếu khám** | Nhóm câu hỏi & thứ tự theo `GET /api/templates/:code_template`; tôn trọng `filled_by` | Theo `is_required` của câu hỏi **đang hiển thị** | Giữ nháp trong bộ nhớ phiên | Bỏ qua kiểm tra & xóa lỗi của câu hỏi đã ẩn khi đáp án cha thay đổi. Nút **Sửa** từ Xem lại đưa về đúng nhóm. |
| **Hoàn tất / Hủy hồ sơ** | Hoàn tất: 1. Hướng dẫn sau khám. Hủy: 1. Lý do hủy | Hướng dẫn/Lý do `(*)` | Mở trong hộp thoại xác nhận nêu mã hồ sơ (`HS-01`) | Sau khi lưu thành công khóa mọi nút ghi; nút Back không mở lại biểu mẫu đã gửi. |

### 3.4. Theo dõi UAS7, Toa thuốc, Xét nghiệm, Ảnh, Tổn thương, Thông báo & Mẫu phiếu (Nhóm 5–10)

| Biểu mẫu | Thứ tự & Nhãn tiếng Việt | Bắt buộc | Mặc định / Đơn vị / Giới hạn | Lỗi tại trường & Xác nhận |
|---|---|---|---|---|
| **UAS7 · Ghi điểm ngày** | 1. Ngày chấm điểm · 2. Điểm ngứa (HSS7) · 3. Điểm sẩn phù (ISS7) · 4. Ghi chú | 1–3 `(*)` | Ngày mặc định = hôm nay (`max = today`, `YYYY-MM-DD`); đơn vị `điểm` (`0–3`, gửi chuỗi `"0"`–`"3"`) | Chặn ngày tương lai; trùng ngày (`1010`) tải lại lịch sử nhưng **giữ nguyên banner lỗi**. Hủy về đúng tuần đang xem. |
| **Toa thuốc (BS phân công)** | Danh sách dòng động (1–30): 1. Tên thuốc · 2. Liều dùng · 3. Tần suất · 4. Thời gian dùng · 5. Hướng dẫn · Cuối biểu mẫu: Ghi chú chung | Tên thuốc, Liều dùng `(*)` mỗi dòng; tối thiểu 1 dòng | Mặc định 1 dòng; giới hạn tối đa **30 dòng**; tối đa **1 toa/hồ sơ** | Thiếu trường/mảng rỗng (`1002`), sai BS (`1009`), đã có toa (`1010`). Bắt buộc qua **Xem lại** trước khi gửi. |
| **Chỉ định xét nghiệm (BS phân công)** | Danh sách dòng động (1–20): 1. Tên xét nghiệm · 2. Mô tả · Cuối biểu mẫu: Ghi chú chung | Tên xét nghiệm `(*)`; tối thiểu 1 dòng | Mặc định 1 dòng; giới hạn tối đa **20 dòng** | Thiếu tên (`1002`), sai BS (`1009`). Bắt buộc qua **Xem lại** trước khi gửi. |
| **Tải & Gắn ảnh** | 1. Chọn tệp ảnh · 2. Mô tả tùy chọn · 3. Lựa chọn liên quan (`option_value`, nếu có) | Tệp ảnh `(*)` | JPEG/PNG/WebP, **≤ 10 MiB/tệp**, tối đa **10 tệp/lượt** và **10 ảnh/câu trả lời** | Quá dung lượng (`1006`), sai định dạng (`1003`), quá số lượng (`1008`). Rời màn hình khi còn tệp chưa gắn phải hỏi xác nhận. |
| **Tổn thương (Đợt / Vị trí / Ảnh)** | Đợt: 1. Hồ sơ liên quan · 2. Tên đợt · 3. Thời điểm · 4. Mô tả/Bối cảnh. Vị trí: 1. Vùng cơ thể · 2. Mô tả. Ảnh: 1. Tệp đã tải · 2. Mốc (`Khởi phát`/`Đỉnh điểm`/`Hồi phục`) · 3. Thời điểm · 4. Điểm ngứa/đau/rát (`0–10`) | Tên đợt, Vùng cơ thể, Tệp + Mốc `(*)` | Ánh xạ mốc: `start`→Khởi phát, `peak`→Đỉnh điểm, `normal`→Hồi phục; điểm đơn vị `/10` | Điểm ngoài `0–10` hoặc mốc sai (`1004`), hồ sơ đóng (`1010`). Xóa đợt/vị trí nêu rõ mục ảnh sẽ bị gỡ. |
| **Mẫu phiếu (QT)** | Mẫu: 1. Mã mẫu (`code_template`, chỉ nhập khi tạo) · 2. Tên · 3. Mô tả · 4. Phiên bản · 5. Loại hồ sơ · 6. Hoạt động. Phần: 1. Tiêu đề · 2. Thứ tự · 3. Bắt buộc · 4. Vai trò nhập (`filled_by`). Câu hỏi: 1. Mã · 2. Nội dung · 3. Kiểu · 4. Thứ tự · 5. Bắt buộc · 6. Cho phép ảnh · 7. Lựa chọn · 8. Câu cha & điều kiện hiển thị | Mã, Tên/Tiêu đề/Nội dung, Kiểu, Thứ tự `(*)` | Hoạt động = Bật; `filled_by` mặc định `patient` | Trùng mã (`9996`), vòng lặp cha–con (chặn tại client trước lưu), mẫu đã dùng (`1010`) khóa cấu trúc & gợi ý **Sao chép thành mã mới**. |

---

## 4. Phân cấp hiển thị theo vai trò và phạm vi truy cập

Nguyên tắc cốt lõi: **ẩn/hiện trên UI chỉ là lớp trải nghiệm; server bắt buộc xác minh phiên, vai trò, quyền tài nguyên, quan hệ chủ sở hữu/phân công và trạng thái trên từng request.**

| Tầng dữ liệu | Bệnh nhân (BN) | Điều dưỡng (ĐD) | Bác sĩ chưa phân công (VD: BS Vy) | Bác sĩ được phân công (VD: BS Minh) | Quản trị (QT) |
|---|---|---|---|---|---|
| **Danh sách (Hàng đợi / Tìm kiếm / Tài khoản)** | Chỉ xem **Hồ sơ của tôi** (mã, ngày, trạng thái). | Hàng đợi trong phạm vi (mã, tên tối thiểu, thời điểm, trạng thái, phân công). Không thấy nút Tạo BN/Tiếp nhận. | Hàng đợi + Tìm bệnh nhân (chỉ hiện `Tên · Năm sinh · ••••0123`). | Như BS chưa phân công. | Danh sách Tài khoản che SĐT (`••••0123`), Cơ sở, Vai trò/Quyền, Mẫu phiếu. |
| **Chi tiết đã cấp quyền** | Toàn bộ chi tiết HS của mình, ảnh, UAS7, tổn thương, kết quả XN, toa (fixture) và hướng dẫn. | Tổng quan, Câu trả lời, Ảnh xác thực, UAS7 (chỉ đọc), Tổn thương (chỉ đọc), Xét nghiệm (chỉ đọc). **Không** thấy nút Tiếp nhận, Kê toa, Chỉ định, Hoàn tất. | Xem hồ sơ trong phạm vi; thấy nút **Tiếp nhận** khi `Chờ tiếp nhận`. Khi hồ sơ đã giao BS khác: **khóa** Kê toa, Chỉ định, Hoàn tất. | Đầy đủ xem + **Tiếp nhận**, sửa câu trả lời khi mở, **Tạo toa**, **Chỉ định xét nghiệm**, **Hoàn tất**, **Hủy hồ sơ**. | Chi tiết đầy đủ liên hệ tài khoản, phân công, RBAC, mẫu phiếu, hành động **Xóa quản trị** hồ sơ riêng biệt; không cần mở dữ liệu lâm sàng trong ca chính. |
| **Ngoài phạm vi / Bị chặn** | Ẩn toàn bộ dữ liệu hồ sơ/tệp/thông báo người khác (`1009`). | Mở trực tiếp `HS-06` ngoài phạm vi trả `1009`, ẩn chi tiết. | Không gửi được toa/hoàn tất cho hồ sơ không phải `assigned_doctor_id` (`1009`). | — | Tự bảo vệ vai trò và trạng thái hoạt động của chính mình. |

**Vệ sinh riêng tư bề mặt trình duyệt:** URL chỉ dùng mã định danh mờ (VD: `/records/HS-01`, không dùng `?keyword=0900000123`). Không lưu token, mật khẩu, OTP, từ khóa tìm kiếm, đáp án lâm sàng, kết quả xét nghiệm hay thumbnail ảnh trong `localStorage`, URL, log, analytics hoặc cache công khai/service worker.

---

## 5. Quy tắc Điểm vào, Quay lại (Back), Hủy, Focus và Trợ năng

### 5.1. Điểm vào và phục hồi ngữ cảnh
- **Ngăn xếp điểm vào (`origin`):** Ghi nhận màn hình nguồn khi đi vào Chi tiết hồ sơ: `Hàng đợi khám`, `Lịch sử bệnh nhân`, `Hồ sơ của tôi`, `Thông báo`. Nút trong giao diện hiển thị nhãn cụ thể (**Quay lại hàng đợi**, **Quay lại lịch sử bệnh nhân**, **Quay lại thông báo**, **Quay lại hồ sơ của tôi**).
- **Mở trực tiếp / Tải lại mất ngữ cảnh:** Rơi an toàn về danh sách cha theo vai trò (BS/ĐD → **Hàng đợi khám**, BN → **Hồ sơ của tôi**, QT → **Cơ sở y tế**).
- **Khôi phục ngữ cảnh trong bộ nhớ phiên giao diện:** Quay lại từ chi tiết khôi phục bộ lọc, trang (VD: Trang 2), tab đang chọn và vị trí cuộn mà không đưa từ khóa nhạy cảm lên URL.
- **Bảo vệ biểu mẫu chưa lưu & ngoại lệ luồng Phiếu khám:**
  - Khi bấm **Quay lại**, **Hủy** hoặc **Back trình duyệt** rời khỏi biểu mẫu có thay đổi chưa lưu, mở hộp thoại hỏi **Tiếp tục chỉnh sửa** / **Bỏ thay đổi**.
  - **Ngoại lệ 3 bước Phiếu khám:** `Sàng lọc` → `Phiếu khám` → `Xem lại` dùng các bước lịch sử riêng; bấm Back giữa 3 bước này **không** bật cảnh báo và giữ nguyên nháp + ảnh đã chọn. Chỉ khi Back thực sự rời khỏi luồng phiếu mới hiện cảnh báo.
  - **Sau khi gửi thành công:** Thay thế/loại bỏ bước gửi khỏi lịch sử điều hướng để Back trình duyệt không bao giờ mở lại bước gửi hoặc gửi trùng dữ liệu.

### 5.2. Thứ tự Tab, Focus và Trình đọc màn hình (WCAG 2.1 AA)
- **Skip-link:** Liên kết đầu tiên `Chuyển đến nội dung chính` đưa focus thẳng vào `<main id="main-content">`.
- **Chuyển màn hình / Lỗi kiểm tra:** Chuyển màn hình đưa focus tới `<h1>` tiêu đề trang (`tabindex="-1"`). Khi biểu mẫu có lỗi kiểm tra, đưa focus tới **trường lỗi đầu tiên** và phát thông báo qua `role="alert"` / `#live-announcer`.
- **Quản lý Focus lớp phủ (Modal, Filter Sheet, Image Viewer, Mobile Drawer):**
  1. Lưu tham chiếu phần tử mở (`openerEl`).
  2. Khi mở: gắn `role="dialog" aria-modal="true" aria-labelledby="..."`, chuyển focus vào điều khiển tương tác đầu tiên bên trong lớp phủ.
  3. Khi mở: giữ vòng `Tab` / `Shift+Tab` (focus trap) bên trong lớp phủ; phím `Escape` đóng lớp phủ.
  4. Khi đóng (bằng nút Đóng, Hủy, nền tối hoặc `Escape`): trả focus về đúng `openerEl`.

---

## 6. Đặc tả 5 hành vi tương tác chuyên biệt

1. **Câu hỏi phụ thuộc (Conditional Branching):**
   - Đánh giá điều kiện `parent_question_id` + `show_if_answer` ngay khi đáp án cha đổi.
   - Khi câu con chuyển sang ẩn: (a) ẩn khỏi DOM (`hidden`), (b) xóa toàn bộ lỗi kiểm tra của câu con và hậu duệ của nó, (c) giữ giá trị tạm trong bộ nhớ đề phòng người dùng chọn nhầm rồi đổi lại trước khi gửi, nhưng **loại hoàn toàn** khỏi bước **Xem lại** và payload `POST /api/medical_records`.
   - Khi sửa câu trả lời (`PUT /api/medical_records/:id/answers`): ghi chú rõ chính sách xử lý nhánh cũ do handler backend hiện dùng cơ chế upsert.
   - Trong trình quản trị Mẫu phiếu (Preview): kiểm tra phát hiện tham chiếu không tồn tại hoặc vòng lặp cha–con trước khi cho lưu.
2. **Lọc năm sinh đơn / khoảng (`GET /api/doctor/patients` · mô phỏng):**
   - Mặc định hiển thị 1 ô nhập **Năm sinh** (`type="number"`, `inputmode="numeric"`), gửi duy nhất `min_year` (backend hiểu tìm đúng năm sinh đó theo `API_SPEC.md` S5.6).
   - Bật hộp kiểm **Khoảng năm sinh** chuyển sang 2 ô **Từ năm** (`min_year`) và **Đến năm** (`max_year`). Kiểm tra client `min_year <= max_year` trước khi gửi; nếu sai, gắn `aria-invalid="true"`, hiện lỗi và focus ô **Từ năm**.
   - Chỉ gửi truy vấn khi bấm **Tìm kiếm**, đồng thời đặt `page = 1`.
3. **Cây cơ sở 3 cấp (Chi nhánh → Khoa → Phòng):**
   - Áp dụng đồng nhất ở **Cơ sở y tế** (A2), **Thêm nhân viên** (A1) và **Phân công** (A3).
   - Đổi **Chi nhánh** lập tức nạp danh sách Khoa mới và **xóa trắng** giá trị Khoa và Phòng cũ (không gửi ID mồ côi).
   - Đổi **Khoa** lập tức nạp danh sách Phòng mới và **xóa trắng** Phòng cũ.
4. **Dòng thuốc (≤ 30) và Xét nghiệm (≤ 20) động:**
   - Bắt đầu với 1 dòng mặc định; nút xóa của dòng duy nhất bị vô hiệu hóa để tránh gửi mảng rỗng (`1002`).
   - Bấm **+ Thêm dòng thuốc** / **+ Thêm xét nghiệm** chèn dòng mới, đánh số thứ tự tự động (`#1`, `#2`, ...), cập nhật bộ đếm (`n / 30` hoặc `n / 20`), khóa nút thêm khi chạm trần và chuyển focus vào ô tên của dòng mới.
   - Luôn đi qua bước **Xem lại**; nút **Quay lại chỉnh sửa** giữ đủ dòng & ghi chú; khi API trả lỗi nghiệp vụ/mạng phải mở lại nút gửi bằng tham chiếu đã lưu trước `await`.
5. **Bàn phím ảo và trải nghiệm Mobile (`390×844` & viewport thu ngắn):**
   - Mọi ô nhập trên mobile dùng cỡ chữ `16px` (`1rem`), chiều cao chạm tối thiểu `44px`, khai báo đúng `type`/`inputmode`/`autocomplete` (`tel` cho SĐT, `numeric` cho OTP & năm sinh, `date` cho ngày UAS7).
   - Thanh hành động biểu mẫu đặt ở cuối luồng cuộn (không dùng `position: fixed; bottom: 0` che ô đang nhập); khi chiều cao viewport thu ngắn (≤ `520px`, mô phỏng bàn phím ảo mở), header chuyển `position: static` để mở rộng tối đa vùng nhìn và mọi ô nhập có `scroll-margin-bottom` để nằm trọn trong vùng hiển thị phía trên bàn phím.
