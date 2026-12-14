# Báo Cáo Chi Tiết Toàn Bộ API Hệ Thống MayDay

Tài liệu này mô tả chi tiết toàn bộ các API hiện có trong backend (`apps/api/src`), bao gồm phương thức, đường dẫn, yêu cầu xác thực, tham số đầu vào/đầu ra và nghiệp vụ xử lý.

---

## 1. Nhóm API Kiểm Tra Hệ Thống (`HealthController`)
Nguồn: [health.controller.ts](file:///D:/Documents/2026.1/WEB/code/MayDay/apps/api/src/health.controller.ts)

### 1.1. `GET /health`
- **Xác thực:** Công khai (`@Public()`), không yêu cầu token.
- **Đầu vào:** Không có.
- **Đầu ra:** Trạng thái hoạt động của API server và kết nối cơ sở dữ liệu PostgreSQL.
- **Nghiệp vụ:** Dùng cho Docker healthcheck, load balancer hoặc hệ thống giám sát kiểm tra xem backend API và database có đang hoạt động bình thường hay không.

---

## 2. Nhóm API Xác Thực & Tài Khoản (`NativeController`)
Nguồn: [native.controller.ts](file:///D:/Documents/2026.1/WEB/code/MayDay/apps/api/src/native/native.controller.ts)

### 2.1. `GET /auth/me`
- **Xác thực:** Yêu cầu Bearer Token (JWT / Supabase / Session).
- **Đầu vào:** Header `Authorization: Bearer <token>`.
- **Đầu ra:** Thông tin định danh phiên đăng nhập (`ma_tai_khoan`, `ten_dang_nhap`, `vai_tro`, danh sách quyền hạn).
- **Nghiệp vụ:** Frontend gọi ngay khi khởi tạo ứng dụng hoặc sau khi đăng nhập để xác định người dùng hiện tại là ai, thuộc vai trò nào (Admin, Bác sĩ, Điều dưỡng, Bệnh nhân...) và có những quyền gì để hiển thị giao diện phù hợp.

### 2.2. `GET /auth/profile`
- **Xác thực:** Yêu cầu Bearer Token.
- **Đầu vào:** Header `Authorization: Bearer <token>`.
- **Đầu ra:** Thông tin hồ sơ chi tiết của người dùng (họ tên, ngày sinh, giới tính, số điện thoại, địa chỉ, thông tin nhân viên/bệnh nhân tương ứng).
- **Nghiệp vụ:** Hiển thị trang thông tin cá nhân (Profile) của người dùng đang đăng nhập.

### 2.3. `POST /auth/change-password`
- **Xác thực:** Yêu cầu Bearer Token.
- **Đầu vào (Body):** Mật khẩu hiện tại và mật khẩu mới.
- **Đầu ra:** Kết quả cập nhật mật khẩu (thành công / lỗi xác thực mật khẩu cũ).
- **Nghiệp vụ:** Cho phép người dùng tự đổi mật khẩu tài khoản của mình một cách an toàn.

---

## 3. Nhóm API Dữ Liệu Nghiệp Vụ (`NativeController`)
Nguồn: [native.controller.ts](file:///D:/Documents/2026.1/WEB/code/MayDay/apps/api/src/native/native.controller.ts)

Nhóm API này cung cấp giao diện CRUD thống nhất cho toàn bộ các bảng dữ liệu trong hệ thống (như `benhnhan`, `hosobenhan`, `phienkham`, `benhanmaydaycap`, `benhanmaydayman`, `donthuoc`, `chitietdonthuoc`, `ketquacanlamsang`, `anhchuptonthuong`, `tepdinhkem`, `nhatkyuashangngay`, `nhatkyaashangngay`, `chinhanh`, `khoaphong`, `phongkham`, `vaitro`, `taikhoan`, v.v.).

### 3.1. `GET /data/schema`
- **Xác thực:** Yêu cầu Bearer Token.
- **Đầu vào:** Không có.
- **Đầu ra:** Danh sách các bảng, cột, kiểu dữ liệu, khóa chính, khóa ngoại và quyền thao tác tương ứng với vai trò người dùng.
- **Nghiệp vụ:** Giúp frontend tự động render bảng dữ liệu, form nhập liệu, bộ lọc và kiểm tra hợp lệ phía client theo đúng cấu trúc database hiện tại.

### 3.2. `POST /data/patients`
- **Xác thực:** Yêu cầu Bearer Token (thường dành cho Bác sĩ / Nhân viên y tế / Admin).
- **Đầu vào (Body):** Thông tin cá nhân (`nguoi`: họ tên, ngày sinh, giới tính, SĐT, địa chỉ...) và thông tin bệnh nhân (`benhnhan`).
- **Đầu ra:** Bản ghi bệnh nhân vừa được tạo kèm mã bệnh nhân.
- **Nghiệp vụ:** Tiếp nhận và tạo mới hồ sơ bệnh nhân vào hệ thống theo một giao dịch (transaction) đồng bộ giữa bảng `nguoi` và `benhnhan`.

### 3.3. `GET /data/:table`
- **Xác thực:** Yêu cầu Bearer Token.
- **Đầu vào:**
  - Path param `:table`: Tên bảng dữ liệu (ví dụ `benhnhan`, `phienkham`, `donthuoc`...).
  - Query params: Tham số phân trang (`page`, `limit`), tìm kiếm, lọc theo cột, sắp xếp.
- **Đầu ra:** Danh sách các bản ghi thuộc bảng `:table` (đã được lọc theo phạm vi quyền hạn của người dùng, ví dụ bệnh nhân chỉ xem được dữ liệu của chính mình) kèm tổng số bản ghi.
- **Nghiệp vụ:** Hiển thị danh sách bệnh nhân, danh sách phiên khám, lịch sử đơn thuốc, nhật ký theo dõi UAS7/AAS, danh mục thuốc, chi nhánh, khoa phòng...

### 3.4. `GET /data/:table/:key`
- **Xác thực:** Yêu cầu Bearer Token.
- **Đầu vào:**
  - `:table`: Tên bảng.
  - `:key`: Giá trị khóa chính của bản ghi.
- **Đầu ra:** Chi tiết đầy đủ của một bản ghi.
- **Nghiệp vụ:** Xem chi tiết một hồ sơ bệnh án, một phiên khám, một đơn thuốc, hoặc một kết quả cận lâm sàng cụ thể.

### 3.5. `POST /data/:table`
- **Xác thực:** Yêu cầu Bearer Token + Quyền tạo mới trên bảng `:table`.
- **Đầu vào:** Path param `:table` và JSON Body chứa dữ liệu cần tạo.
- **Đầu ra:** Bản ghi vừa được tạo thành công.
- **Nghiệp vụ:** Tạo mới dữ liệu nghiệp vụ (tạo phiên khám mới, kê đơn thuốc, nhập kết quả cận lâm sàng, ghi nhật ký UAS7 hàng ngày, thêm chi nhánh/khoa phòng...).

### 3.6. `PATCH /data/:table/:key`
- **Xác thực:** Yêu cầu Bearer Token + Quyền cập nhật trên bảng `:table`.
- **Đầu vào:** `:table`, `:key` và JSON Body chứa các trường cần cập nhật.
- **Đầu ra:** Bản ghi sau khi cập nhật.
- **Nghiệp vụ:** Cập nhật thông tin hồ sơ bệnh án, chỉnh sửa đơn thuốc, cập nhật trạng thái phiên khám, sửa thông tin danh mục.

### 3.7. `DELETE /data/:table/:key`
- **Xác thực:** Yêu cầu Bearer Token + Quyền xóa trên bảng `:table`.
- **Đầu vào:** `:table`, `:key`.
- **Đầu ra:** Xác nhận đã xóa bản ghi.
- **Nghiệp vụ:** Xóa bản ghi dữ liệu (chỉ áp dụng cho các bảng/trường hợp được phép xóa theo ràng buộc khóa ngoại và phân quyền).

---

## 4. Nhóm API Hình Ảnh & Tệp Đính Kèm (`MediaContentController`)
Nguồn: [controller.ts](file:///D:/Documents/2026.1/WEB/code/MayDay/apps/api/src/spec/controller.ts)

### 4.1. `GET /image-attachments/:id/content`
- **Xác thực:** Yêu cầu Bearer Token (`@ApiBearerAuth()`).
- **Đầu vào:** Path param `:id` (mã tệp đính kèm `ma_tep_dinh_kem`).
- **Đầu ra:** Dữ liệu nhị phân (binary stream/buffer) của ảnh hoặc tệp đính kèm với đúng `Content-Type` (JPEG, PNG, WebP...) và `Content-Disposition`.
- **Nghiệp vụ:** Cho phép bác sĩ hoặc bệnh nhân có quyền truy cập xem trực tiếp hoặc tải xuống ảnh chụp tổn thương da (lưu trên Supabase S3 Storage hoặc local `.data/uploads`).

---

## 5. Nhóm API Phân Tích Ảnh AI (`AiController`)
Nguồn: [ai.controller.ts](file:///D:/Documents/2026.1/WEB/code/MayDay/apps/api/src/ai/ai.controller.ts)

### 5.1. `POST /ai/analyze`
- **Xác thực:** Yêu cầu Bearer Token.
- **Đầu vào:** `multipart/form-data` chứa file ảnh tổn thương da.
- **Đầu ra:** Kết quả phân tích từ mô hình AI (dự đoán mức độ/đặc điểm tổn thương, độ tin cậy...).
- **Nghiệp vụ:** Chuyển tiếp ảnh từ giao diện web đến dịch vụ AI (`AI_SERVICE_URL`) để hỗ trợ bác sĩ sàng lọc và đánh giá hình ảnh tổn thương mề đay.

---

## 6. Nhóm API Phục Vụ Kiểm Thử (`TestIdentityController`)
Nguồn: [test-identity.controller.ts](file:///D:/Documents/2026.1/WEB/code/MayDay/apps/api/src/testing/test-identity.controller.ts)

### 6.1. `GET /testing/identity`
- **Xác thực:** Yêu cầu header `x-mayday-test-key` hợp lệ.
- **Đầu vào:** Header `x-mayday-test-key`.
- **Đầu ra:** Thông tin tài khoản/danh tính phục vụ kiểm thử tự động.
- **Nghiệp vụ:** Dùng riêng cho các kịch bản kiểm thử tích hợp (E2E/integration tests), không sử dụng cho người dùng cuối.

---

## 7. Chi Tiết Quy Trình Nghiệp Vụ & Luồng Dữ Liệu Qua API

### 7.1. Nghiệp vụ Tiếp nhận & Quản lý Bệnh nhân
1. **Kiểm tra phân quyền:** Frontend gọi `GET /auth/me` để xác định vai trò (`Admin`, `Bác sĩ`, `Điều dưỡng`, `Bệnh nhân`).
2. **Tạo mới bệnh nhân:** Nhân viên y tế gọi `POST /data/patients` để tạo đồng bộ bản ghi trong bảng `nguoi` (thông tin hành chính) và `benhnhan` (mã bệnh nhân, thông tin y tế cơ bản).
3. **Tra cứu & cập nhật:** Dùng `GET /data/benhnhan` (lọc/tìm kiếm) và `PATCH /data/benhnhan/:key` để cập nhật thông tin. Bệnh nhân khi đăng nhập chỉ được phép xem dữ liệu gắn với `ma_benh_nhan` của chính mình.

### 7.2. Nghiệp vụ Khám Bệnh & Bệnh Án Mề Đay (Cấp tính / Mạn tính)
1. **Mở hồ sơ bệnh án:** Tạo bản ghi ở `hosobenhan` qua `POST /data/hosobenhan`, sau đó phân loại bệnh án:
   - **Mề đay cấp tính:** Lưu chi tiết tại `benhanmaydaycap` và các phiên khám `phienkham` → `phienkhamcap`.
   - **Mề đay mạn tính (CSU/CIndU):** Lưu chi tiết tại `benhanmaydayman` và các phiên khám `phienkham` → `phienkhamman`.
2. **Sàng lọc báo động đỏ & Dấu hiệu sinh tồn:** Mỗi phiên khám ghi nhận dữ liệu vào `sanglocbaodongdo`, `dauhieusinhton`, `tiensubanthan`, `hoancanhkhoiphatdiung`, `tinhtrangnhiemtrung`.
3. **Đánh giá tổn thương da:** Ghi nhận theo đợt (`dottonthuongda`), vị trí (`vitritonthuong`), chi tiết tổn thương cấp (`chitiettonthuongcaptinh`) và sẩn phù (`chitiettonthuongsanphu`).

### 7.3. Nghiệp vụ Cận Lâm Sàng & Nghiệm Pháp Kích Thích
1. **Chỉ định & Kết quả xét nghiệm:** Bác sĩ tạo bản ghi trong `ketquacanlamsang` (liên kết `ketquacanlamsangcap` hoặc `ketquacanlamsangman`) qua `POST /data/ketquacanlamsang`.
2. **Nghiệm pháp kích thích (CIndU):** Ghi nhận phiên nghiệm pháp (`phiennghiemphapkichthich`), loại nghiệm pháp (`loainghiemphap`) và chi tiết kết quả (`chitietketquanghiemphap`).

### 7.4. Nghiệp vụ Kê Đơn Thuốc & Chỉ Dẫn Ngưng Thuốc
1. **Kê đơn:** Tạo đơn thuốc (`donthuoc`, gắn với `ma_phien_kham`) và danh sách thuốc chi tiết (`chitietdonthuoc`, tham chiếu danh mục `thuoc`) qua `POST /data/donthuoc` và `POST /data/chitietdonthuoc`.
2. **Chỉ dẫn ngưng thuốc:** Trước khi làm test huyết thanh tự thân hoặc test kích thích, bác sĩ ghi nhận các thuốc cần ngưng vào bảng `chidanngungthuoc`.

### 7.5. Nghiệp vụ Theo Dõi Hàng Ngày (UAS7, AAS, PROMs)
- Bệnh nhân hoặc bác sĩ nhập điểm ngứa, số lượng nốt sẩn hàng ngày vào `nhatkyuashangngay` (theo `chukytheodoiuas7`), `nhatkyaashangngay`, và bộ câu hỏi đánh giá chất lượng cuộc sống `ketquaproms` qua `POST /data/:table`.
- Hệ thống tổng hợp điểm hoạt động bệnh vào bảng `danhgiamucdohoatdongbenh`.

### 7.6. Nghiệp vụ Lưu Trữ Ảnh Tổn Thương & Phân Tích AI
1. **Lưu trữ & Xem ảnh:** Ảnh chụp tổn thương được lưu thông tin tệp tại `tepdinhkem` (`duong_dan_luu_tru`, `duong_dan_url`) và liên kết với `anhchuptonthuong` (`url_anh`, điểm NRS, chỉ số aUAS cục bộ). Khi xem trên web, frontend gọi `GET /image-attachments/:id/content` để tải binary ảnh (từ Supabase S3 hoặc local).
2. **Phân tích AI:** Từ màn hình xem ảnh, bác sĩ nhấn **Phân tích ảnh AI** để gửi file ảnh qua `POST /ai/analyze` tới dịch vụ AI (`AI_SERVICE_URL`) và nhận kết quả hỗ trợ chẩn đoán.

### 7.7. Nghiệp vụ Quản Trị Hệ Thống & Danh Mục
- `Admin` sử dụng các API `/data/:table` trên các bảng `chinhanh`, `khoaphong`, `phongkham`, `vaitro`, `quyenhan`, `vaitroquyenhan`, `nhanvien`, `taikhoan` để quản lý cơ cấu phòng khám, tài khoản nhân sự và phân quyền truy cập.

