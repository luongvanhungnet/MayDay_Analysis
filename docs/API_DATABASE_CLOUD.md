# Đối chiếu đặc tả API với PostgreSQL cloud

Ngày 14/12/2026 · [Đặc tả đã chỉnh theo W1–W10](API_SPEC.md) · 93 thao tác từ slide và 7 thao tác bổ sung

**Kết luận.** Có thể dùng lại tài khoản, phiên đăng nhập, phân quyền và phần lớn dữ liệu lâm sàng. Trở ngại lớn nhất là phiếu khám động. Cơ sở dữ liệu hiện lưu thông tin lâm sàng theo các cột chuyên biệt, trong khi API cần tạo mẫu, thay đổi câu hỏi và đọc lại câu trả lời theo mẫu. Chỉ đổi tên cột sẽ không giải quyết được khác biệt này.

| Phân loại | Số thao tác | Cách hiểu |
|---|---:|---|
| Có | 22 | Có cấu trúc lưu dữ liệu chính. |
| Ghép | 34 | Cần ghép bảng, chuyển đổi giá trị hoặc quy định cách xử lý liên kết. |
| Vướng | 9 | Có ít nhất một đầu vào hoặc thao tác theo đặc tả bị ràng buộc hiện tại chặn nếu ánh xạ trực tiếp. |
| Thiếu | 35 | Chưa thấy nơi lưu một thành phần chính trong schema public. |

Mỗi thao tác được xếp một lần theo vấn đề chính. Các con số phản ánh khả năng lưu trữ, không phải tỷ lệ test đạt. [Ma trận 100 thao tác](#matrix) có liên kết về từng mục đặc tả.

[Xem 10 nhóm dữ liệu còn thiếu và cách kiểm tra](#missing)

[Xem triển khai thử và kết quả W1–W10](#implementation)

## Những điểm cần giải quyết trước

### 1. Phiếu khám, phân loại và bệnh án

- **Có sẵn.** `hosobenhan.trang_thai` cho phép `draft`, `pending`, `in_progress`, `completed`, `cancelled`. Loại bệnh án chỉ nhận `CAP` và `MAN`. Có các bảng `benhanmaydaycap` và `benhanmaydayman`.
- **Còn thiếu.** Chưa thấy mô hình tương đương mẫu có mã và phiên bản, phần, câu hỏi, lựa chọn, điều kiện hiển thị, câu trả lời và liên kết ảnh. Điều này ảnh hưởng cả W4–W5 tạo mẫu, W6 phân loại, W7 sửa câu trả lời và W9 gắn ảnh.
- **Đề xuất.** Dùng `hosobenhan.ma_ho_so` làm ứng viên cho `medical_record_id`, giữ `phienkham.ma_phien_kham` cho từng lần khám. Lưu phiên bản mẫu cùng hồ sơ. Mỗi cặp hồ sơ và câu hỏi cần một câu trả lời có thể cập nhật. Kiểm tra việc sửa mẫu không làm thay đổi bản ghi cũ.
- **Nhận và chốt hồ sơ.** `phienkham` bắt buộc bác sĩ, ngày và số thứ tự lần khám. Hồ sơ pending chưa có bác sĩ không thể được biểu diễn chỉ bằng một lần khám. Cần xác định nơi lưu người tạo, bác sĩ nhận và thời điểm hoàn tất. Kiểm thử hai bác sĩ cùng nhận, chỉ một người thành công.

### 2. Bốn ràng buộc có thể chặn yêu cầu hợp lệ

| Tình huống | Bằng chứng cloud | Hướng xử lý đề xuất |
|---|---|---|
| [Signup](API_SPEC.md#s2-5) chấp nhận `other` theo W1 SGN03 | CHECK trên `nguoi.gioi_tinh` chỉ nhận `Nam` và `Nu` khi có giá trị. | Bổ sung giá trị biểu diễn riêng và kiểm tra đọc lại. Không tự đổi `other` thành NULL. |
| [Tải ảnh](API_SPEC.md#s8-5) không gửi hồ sơ, W9 ATU07 | `tepdinhkem.ma_ho_so` bắt buộc. W9 tải bằng bốn vai trò với phần trường bổ sung rỗng. | Cho phép tệp có chủ sở hữu trước khi liên kết hồ sơ. Kiểm tra cả tải một và nhiều ảnh. |
| [Xóa hồ sơ](API_SPEC.md#s5-50) phải giữ tệp | FK từ tệp tới hồ sơ dùng RESTRICT và cột bắt buộc. SET NULL hiện áp dụng cho `ma_tai_khoan`. | Tách liên kết hồ sơ hoặc cho phép khóa hồ sơ rỗng với chính sách giữ tệp. Kiểm tra cả liên kết ảnh tổn thương trước khi xóa. |
| [Kê đơn](API_SPEC.md#s7-5) chỉ có tên thuốc, W10 PRS01 | `chitietdonthuoc.lieu_dung` và `thoi_gian_dung` bắt buộc, không được rỗng. `donthuoc` cần cả hồ sơ và lần khám. | Xác định cách lưu mục chưa đủ thông tin và chọn đúng lần khám. Không tự tạo liều hoặc thời gian dùng. |

### 3. Tài khoản, phân quyền và tổ chức

- **Định danh.** `taikhoan.ma_tai_khoan` khác miền với `nguoi.ma_nguoi`. Cả `benhnhan.ma_benh_nhan` và `nhanvien.ma_nhan_vien` tham chiếu người. Dùng dữ liệu kiểm thử có ID khác nhau để kiểm tra lịch sử bệnh án, quyền xem ảnh và UAS7.
- **Điện thoại.** Không thấy chỉ mục duy nhất trên `nguoi.so_dien_thoai`. Chỉ mục duy nhất trên `lower(ten_dang_nhap)` có thể đáp ứng nếu tên đăng nhập luôn là số đã chuẩn hóa. Kiểm tra đăng ký đồng thời cùng số trước khi thêm chỉ mục mới.
- **Phiên.** Nhiều dòng `phiendangnhap` có thể cùng tham chiếu một tài khoản. Chỉ mục `uq_refresh_token_chua_su_dung` giới hạn token chưa dùng theo phiên. Phù hợp với LGN15 và LGO04 về mặt cấu trúc. Kiểm tra thực tế việc đăng xuất riêng từng phiên và thu hồi khi đổi mật khẩu. Chưa thấy kho OTP, có thể nằm ở dịch vụ ngoài PostgreSQL.
- **Quyền.** Khóa chính kép của `vaitroquyenhan` ngăn ghi trùng. Khi cấp lại quyền đã có, xử lý để trả mã `1000`. Hai FK tới vai trò và quyền dùng CASCADE.
- **Tổ chức.** `nhanvien`, `phongkham` và `khoaphong` đều gắn chi nhánh. Không có FK từ phòng tới khoa hoặc từ nhân viên tới khoa và phòng. Không thể chỉ dựa vào chi nhánh để xác định phòng thuộc khoa nào. Cần hỗ trợ kiểm tra CST20, CST22 và giữ phòng khi xóa khoa theo S4.19.

### 4. Dữ liệu lâm sàng và thông báo

- **UAS7.** Đã có unique theo bệnh nhân và ngày, CHECK mỗi điểm từ 0 đến 3. S6.10 mô tả sẩn là ISS7 và ngứa là HSS7, trong khi cột là `diem_san_phu_hss` và `diem_ngua_iss`. Cần xác nhận ý nghĩa trước khi ánh xạ. Dùng hai giá trị khác nhau, đối chiếu từng thành phần sau khi đọc lại. Tổng điểm không phát hiện việc đảo hai trường.
- **Tổn thương.** Có đợt, vị trí và ảnh. `dottonthuongda.ma_ho_so_man` tham chiếu bệnh án mạn. Xác nhận quy tắc đối với bệnh án cấp. FK ảnh tới vị trí, đợt và tệp dùng RESTRICT.
- **Xét nghiệm.** `ketquacanlamsang` lưu kết quả theo lần khám. Chưa thấy phiếu chỉ định và từng mục yêu cầu. Cần phân biệt chưa chỉ định, đang chờ và đã có kết quả.
- **Thông báo.** Chưa thấy kho FCM token, nội dung, người nhận hoặc cờ đã đọc. Tên thiết bị và nền tảng trong phiên không đủ để gửi FCM. Xác nhận dịch vụ lưu trữ ngoài trước khi thiết kế bảng mới.

## Phương pháp và giới hạn

Đọc metadata qua `CONNECTION_STRING` trong giao dịch PostgreSQL REPEATABLE READ, READ ONLY. Schema hiển thị gồm 46 bảng và 2 view trong `public`, 543 cột, 123 chỉ mục, 72 khóa ngoại và 210 ràng buộc CHECK. Số chỉ mục bao gồm các chỉ mục phục vụ khóa. Không truy vấn bản ghi nghiệp vụ, chạy test ghi dữ liệu hay sửa schema.

Đánh giá dựa trên tên, kiểu, khả năng nhận NULL, giá trị mặc định, khóa và điều kiện kiểm tra. Chưa xác minh dữ liệu đang có, logic ứng dụng, dịch vụ ngoài hoặc mọi nhánh của 1.728 ca. Bốn thao tác chưa có test trực tiếp vẫn được đối chiếu theo slide. Các đề xuất thay đổi cần được thử trên DB kiểm thử riêng.

<a id="matrix"></a>

## Ma trận 100 thao tác

| STT | API | Mức | Bảng liên quan | Điểm đối chiếu |
|---:|---|---|---|---|
| 1 | [`POST /api/auth/signup`](API_SPEC.md#s2-5) | Vướng | `nguoi`, `taikhoan` | Giới tính other không có giá trị tương ứng. Kiểm tra trùng số điện thoại. |
| 2 | [`POST /api/auth/login`](API_SPEC.md#s2-9) | Có | `taikhoan`, `nguoi`, `phiendangnhap` | Hỗ trợ nhiều phiên. Cần kiểm tra trạng thái từng phiên khi dùng JWT. |
| 3 | [`POST /api/auth/refresh-token`](API_SPEC.md#s2-12) | Có | `phiendangnhap`, `refreshtoken` | Có hạn dùng, hash và liên kết token trước. |
| 4 | [`POST /api/auth/logout`](API_SPEC.md#s2-16) | Có | `taikhoan`, `nguoi`, `phiendangnhap` | Hỗ trợ nhiều phiên. Cần kiểm tra trạng thái từng phiên khi dùng JWT. |
| 5 | [`POST /api/auth/forgot-password`](API_SPEC.md#s2-20) | Thiếu | — | Chưa thấy kho OTP, hạn dùng và số lần thử. Kiểm tra dịch vụ ngoài DB. |
| 6 | [`POST /api/auth/change-password`](API_SPEC.md#s2-23) | Có | `taikhoan`, `phiendangnhap` | Có mật khẩu mã hóa và lý do thu hồi phiên khi đổi mật khẩu. |
| 7 | [`POST /api/auth/create-staff`](API_SPEC.md#s2-27) | Thiếu | `nhanvien` | Chỉ gắn chi nhánh. Thiếu phân công theo khoa và phòng. |
| 8 | [`GET /api/profile`](API_SPEC.md#s2-31) | Ghép | `nguoi`, `taikhoan`, `benhnhan` | Phân biệt ID tài khoản, người và bệnh nhân. Ghép địa chỉ và vai trò khi cần. |
| 9 | [`PUT /api/profile`](API_SPEC.md#s2-34) | Vướng | `nguoi`, `taikhoan` | Giới tính other không có giá trị tương ứng. Kiểm tra trùng số điện thoại. |
| 10 | [`GET /api/admin/users`](API_SPEC.md#s3-5) | Ghép | `nguoi`, `taikhoan`, `benhnhan` | Phân biệt ID tài khoản, người và bệnh nhân. Ghép địa chỉ và vai trò khi cần. |
| 11 | [`GET /api/admin/users/:id`](API_SPEC.md#s3-8) | Ghép | `nguoi`, `taikhoan`, `benhnhan` | Phân biệt ID tài khoản, người và bệnh nhân. Ghép địa chỉ và vai trò khi cần. |
| 12 | [`POST /api/admin/users`](API_SPEC.md#s3-12) | Vướng | `nguoi`, `taikhoan` | Giới tính other không có giá trị tương ứng. Kiểm tra trùng số điện thoại. |
| 13 | [`PUT /api/admin/users/:id`](API_SPEC.md#s3-13) | Vướng | `nguoi`, `taikhoan` | Giới tính other không có giá trị tương ứng. Kiểm tra trùng số điện thoại. |
| 14 | [`DELETE /api/admin/users/:id`](API_SPEC.md#s3-14) | Ghép | `taikhoan`, `nguoi`, `phiendangnhap` | Phân biệt khóa tài khoản và xóa vật lý. Phiên tham chiếu tài khoản bằng RESTRICT. |
| 15 | [`PUT /api/admin/users/:id/assign`](API_SPEC.md#s3-18) | Thiếu | `nhanvien` | Chỉ gắn chi nhánh. Thiếu phân công theo khoa và phòng. |
| 16 | [`POST /api/roles`](API_SPEC.md#s3-22) | Ghép | `vaitro` | Phải có cả ten_vai_tro và ten_hien_thi. |
| 17 | [`GET /api/roles`](API_SPEC.md#s3-23) | Có | `vaitro`, `quyenhan` | Tên có unique riêng. Kiểm tra chuẩn hóa hoa thường ở ứng dụng. |
| 18 | [`POST /api/permissions`](API_SPEC.md#s3-27) | Có | `vaitro`, `quyenhan` | Tên có unique riêng. Kiểm tra chuẩn hóa hoa thường ở ứng dụng. |
| 19 | [`GET /api/permissions`](API_SPEC.md#s3-28) | Có | `vaitro`, `quyenhan` | Tên có unique riêng. Kiểm tra chuẩn hóa hoa thường ở ứng dụng. |
| 20 | [`PUT /api/permissions/:id`](API_SPEC.md#s3-29) | Có | `vaitro`, `quyenhan` | Tên có unique riêng. Kiểm tra chuẩn hóa hoa thường ở ứng dụng. |
| 21 | [`DELETE /api/permissions/:id`](API_SPEC.md#s3-30) | Có | `vaitro`, `quyenhan` | Tên có unique riêng. Kiểm tra chuẩn hóa hoa thường ở ứng dụng. |
| 22 | [`POST /api/role_permissions`](API_SPEC.md#s3-34) | Có | `vaitroquyenhan` | Khóa chính kép. Cấp lại cùng quyền cần xử lý để trả 1000. |
| 23 | [`GET /api/role_permissions/role/:role_id`](API_SPEC.md#s3-35) | Có | `vaitroquyenhan` | Khóa chính kép. Cấp lại cùng quyền cần xử lý để trả 1000. |
| 24 | [`DELETE /api/role_permissions/role/:role_id/permission/:permission_id`](API_SPEC.md#s3-36) | Có | `vaitroquyenhan` | Khóa chính kép. Cấp lại cùng quyền cần xử lý để trả 1000. |
| 25 | [`POST /api/branches`](API_SPEC.md#s4-5) | Ghép | `chinhanh` | Địa chỉ bắt buộc. Chưa thấy unique trên tên chi nhánh. |
| 26 | [`GET /api/branches`](API_SPEC.md#s4-6) | Có | `chinhanh` | Có tên, địa chỉ, số điện thoại và trạng thái. |
| 27 | [`GET /api/branches/:id`](API_SPEC.md#s4-7) | Có | `chinhanh` | Có tên, địa chỉ, số điện thoại và trạng thái. |
| 28 | [`PUT /api/branches/:id`](API_SPEC.md#s4-8) | Ghép | `chinhanh` | Địa chỉ bắt buộc. Chưa thấy unique trên tên chi nhánh. |
| 29 | [`DELETE /api/branches/:id`](API_SPEC.md#s4-9) | Ghép | `chinhanh`, `khoaphong`, `phongkham`, `nhanvien` | FK từ khoa, phòng và nhân viên chặn xóa chi nhánh còn liên kết. |
| 30 | [`POST /api/departments`](API_SPEC.md#s4-14) | Ghép | `khoaphong` | Cần loai_khoa khi tạo. Unique theo chi nhánh và tên. |
| 31 | [`GET /api/departments`](API_SPEC.md#s4-15) | Có | `khoaphong` | Có chi nhánh, tên, loại khoa và mô tả. |
| 32 | [`GET /api/departments/:id`](API_SPEC.md#s4-16) | Có | `khoaphong` | Có chi nhánh, tên, loại khoa và mô tả. |
| 33 | [`PUT /api/departments/:id`](API_SPEC.md#s4-17) | Ghép | `khoaphong` | Cần loai_khoa khi tạo. Unique theo chi nhánh và tên. |
| 34 | [`DELETE /api/departments/:id`](API_SPEC.md#s4-18) | Thiếu | `khoaphong`, `phongkham` | Thiếu khóa khoa trên phòng để SET NULL khi xóa khoa. |
| 35 | [`POST /api/rooms`](API_SPEC.md#s4-23) | Thiếu | `phongkham` | Phòng chỉ có chi nhánh. Không xác định được khoa trực thuộc. |
| 36 | [`GET /api/rooms`](API_SPEC.md#s4-24) | Thiếu | `phongkham` | Phòng chỉ có chi nhánh. Không xác định được khoa trực thuộc. |
| 37 | [`GET /api/rooms/:id`](API_SPEC.md#s4-25) | Thiếu | `phongkham` | Phòng chỉ có chi nhánh. Không xác định được khoa trực thuộc. |
| 38 | [`PUT /api/rooms/:id`](API_SPEC.md#s4-26) | Thiếu | `phongkham` | Phòng chỉ có chi nhánh. Không xác định được khoa trực thuộc. |
| 39 | [`DELETE /api/rooms/:id`](API_SPEC.md#s4-27) | Ghép | `phongkham`, `phienkham` | Lần khám có thể chặn xóa phòng qua RESTRICT. |
| 40 | [`GET /api/doctor/patients`](API_SPEC.md#s5-5) | Ghép | `nguoi`, `taikhoan`, `benhnhan` | Phân biệt ID tài khoản, người và bệnh nhân. Ghép địa chỉ và vai trò khi cần. |
| 41 | [`POST /api/doctor/patients`](API_SPEC.md#s5-8) | Vướng | `nguoi`, `taikhoan` | Giới tính other không có giá trị tương ứng. Kiểm tra trùng số điện thoại. |
| 42 | [`GET /api/medical_records/classify-questions`](API_SPEC.md#s5-13) | Thiếu | — | Thiếu câu hỏi sàng lọc động, lựa chọn và quan hệ với mẫu. |
| 43 | [`POST /api/medical_records/classify`](API_SPEC.md#s5-16) | Thiếu | — | Thiếu câu hỏi sàng lọc động, lựa chọn và quan hệ với mẫu. |
| 44 | [`POST /api/medical_records`](API_SPEC.md#s5-19) | Thiếu | `hosobenhan` | Có pending nhưng thiếu mã mẫu, người tạo và nơi lưu câu trả lời. |
| 45 | [`GET /api/medical_records/all`](API_SPEC.md#s5-24) | Ghép | `hosobenhan`, `phienkham`, `benhnhan` | Có hồ sơ và các lần khám. Cần phân biệt từng lần khám và mẫu động. |
| 46 | [`GET /api/medical_records/:id`](API_SPEC.md#s5-27) | Ghép | `hosobenhan`, `phienkham`, `benhnhan` | Có hồ sơ và các lần khám. Cần phân biệt từng lần khám và mẫu động. |
| 47 | [`GET /api/medical_records/:id/summary`](API_SPEC.md#s5-30) | Ghép | `hosobenhan`, `phienkham`, `benhnhan` | Có hồ sơ và các lần khám. Cần phân biệt từng lần khám và mẫu động. |
| 48 | [`GET /api/medical_records/patients/:id`](API_SPEC.md#s5-33) | Ghép | `hosobenhan`, `phienkham`, `benhnhan` | Có hồ sơ và các lần khám. Cần phân biệt từng lần khám và mẫu động. |
| 49 | [`POST /api/medical_records/:id/accept`](API_SPEC.md#s5-37) | Thiếu | `hosobenhan`, `phienkham` | Bác sĩ nằm ở lần khám. Chưa thấy trường nhận phụ trách trực tiếp trên hồ sơ. |
| 50 | [`PUT /api/medical_records/:id`](API_SPEC.md#s5-40) | Ghép | `hosobenhan`, `phienkham` | Có trạng thái và dặn dò. Thiếu thời điểm hoàn tất riêng ở hồ sơ. |
| 51 | [`GET /api/medical_records/:id/answers`](API_SPEC.md#s5-44) | Thiếu | — | Thiếu câu trả lời theo cặp hồ sơ và câu hỏi. |
| 52 | [`PUT /api/medical_records/:id/answers`](API_SPEC.md#s5-47) | Thiếu | — | Thiếu câu trả lời theo cặp hồ sơ và câu hỏi. |
| 53 | [`DELETE /api/medical_records/:id`](API_SPEC.md#s5-50) | Vướng | `hosobenhan`, `tepdinhkem` | RESTRICT và NOT NULL chặn giữ tệp khi xóa hồ sơ. |
| 54 | [`GET /api/uas7-scores/eligibility`](API_SPEC.md#s6-5) | Ghép | `nhatkyuashangngay`, `chukytheodoiuas7` | Đã có unique theo bệnh nhân và ngày. Cần thống nhất ISS và HSS trước khi ghi. |
| 55 | [`POST /api/uas7-scores`](API_SPEC.md#s6-9) | Ghép | `nhatkyuashangngay`, `chukytheodoiuas7` | Đã có unique theo bệnh nhân và ngày. Cần thống nhất ISS và HSS trước khi ghi. |
| 56 | [`GET /api/uas7-scores/patient/:patient_id`](API_SPEC.md#s6-14) | Ghép | `nhatkyuashangngay`, `chukytheodoiuas7` | Đã có unique theo bệnh nhân và ngày. Cần thống nhất ISS và HSS trước khi ghi. |
| 57 | [`POST /api/prescriptions`](API_SPEC.md#s7-5) | Vướng | `donthuoc`, `chitietdonthuoc` | Đơn cần lần khám. Chi tiết bắt buộc liều và thời gian dù W10 cho phép chỉ tên. |
| 58 | [`POST /api/lab-requests`](API_SPEC.md#s7-10) | Thiếu | — | Chưa thấy chỉ định xét nghiệm và danh sách mục yêu cầu. |
| 59 | [`GET /api/lab-results/:record_id`](API_SPEC.md#s7-14) | Ghép | `ketquacanlamsang`, `phienkham` | Tra theo hồ sơ qua lần khám. Cần quy tắc ghép kết quả với từng chỉ định. |
| 60 | [`POST /api/image-attachments/upload`](API_SPEC.md#s8-5) | Vướng | `tepdinhkem` | Bắt buộc mã hồ sơ ngay cả khi tải ảnh độc lập. |
| 61 | [`GET /api/image-attachments/user/:user_id`](API_SPEC.md#s8-10) | Có | `tepdinhkem` | Có chủ tệp, URL và đường dẫn. Nội dung tệp và quyền xem cần kiểm tra riêng. |
| 62 | [`DELETE /api/image-attachments/:id`](API_SPEC.md#s8-14) | Ghép | `tepdinhkem`, `anhchuptonthuong` | Ảnh đang tham chiếu tệp chặn xóa. Cần phối hợp với kho tệp. |
| 63 | [`POST /api/answer-images`](API_SPEC.md#s8-18) | Thiếu | `tepdinhkem` | Thiếu quan hệ giữa câu trả lời và tệp. |
| 64 | [`GET /api/answer-images/:answer_id`](API_SPEC.md#s8-23) | Thiếu | `tepdinhkem` | Thiếu quan hệ giữa câu trả lời và tệp. |
| 65 | [`DELETE /api/answer-images/:id`](API_SPEC.md#s8-27) | Thiếu | `tepdinhkem` | Thiếu quan hệ giữa câu trả lời và tệp. |
| 66 | [`POST /api/lesion-episodes`](API_SPEC.md#s9-5) | Ghép | `dottonthuongda` | FK hồ sơ chỉ tới bệnh án mạn. Xác định phạm vi hồ sơ được phép. |
| 67 | [`GET /api/lesion-episodes/my`](API_SPEC.md#s9-9) | Ghép | `dottonthuongda` | FK hồ sơ chỉ tới bệnh án mạn. Xác định phạm vi hồ sơ được phép. |
| 68 | [`GET /api/lesion-episodes/:id`](API_SPEC.md#s9-12) | Ghép | `dottonthuongda` | FK hồ sơ chỉ tới bệnh án mạn. Xác định phạm vi hồ sơ được phép. |
| 69 | [`PATCH /api/lesion-episodes/:id`](API_SPEC.md#s9-15) | Ghép | `dottonthuongda` | FK hồ sơ chỉ tới bệnh án mạn. Xác định phạm vi hồ sơ được phép. |
| 70 | [`DELETE /api/lesion-episodes/:id`](API_SPEC.md#s9-19) | Ghép | `dottonthuongda`, `vitritonthuong`, `anhchuptonthuong` | RESTRICT khi còn bản ghi con. Cần quy tắc xử lý trước khi xóa. |
| 71 | [`POST /api/lesion-locations`](API_SPEC.md#s9-23) | Có | `vitritonthuong` | Có vị trí cơ thể, đợt, thời điểm và hoàn cảnh xuất hiện. |
| 72 | [`GET /api/lesion-locations/episode/:episode_id`](API_SPEC.md#s9-27) | Có | `vitritonthuong` | Có vị trí cơ thể, đợt, thời điểm và hoàn cảnh xuất hiện. |
| 73 | [`PATCH /api/lesion-locations/:id`](API_SPEC.md#s9-30) | Có | `vitritonthuong` | Có vị trí cơ thể, đợt, thời điểm và hoàn cảnh xuất hiện. |
| 74 | [`DELETE /api/lesion-locations/:id`](API_SPEC.md#s9-34) | Ghép | `dottonthuongda`, `vitritonthuong`, `anhchuptonthuong` | RESTRICT khi còn bản ghi con. Cần quy tắc xử lý trước khi xóa. |
| 75 | [`POST /api/lesion-photos`](API_SPEC.md#s9-38) | Ghép | `anhchuptonthuong`, `tepdinhkem` | Có mốc, điểm và vị trí. Kiểm tra liên kết tệp, hồ sơ và đợt. |
| 76 | [`GET /api/lesion-photos/location/:location_id`](API_SPEC.md#s9-42) | Ghép | `anhchuptonthuong`, `tepdinhkem` | Có mốc, điểm và vị trí. Kiểm tra liên kết tệp, hồ sơ và đợt. |
| 77 | [`PATCH /api/lesion-photos/:id/milestone`](API_SPEC.md#s9-45) | Ghép | `anhchuptonthuong`, `tepdinhkem` | Có mốc, điểm và vị trí. Kiểm tra liên kết tệp, hồ sơ và đợt. |
| 78 | [`DELETE /api/lesion-photos/:id`](API_SPEC.md#s9-49) | Ghép | `anhchuptonthuong`, `tepdinhkem` | Có mốc, điểm và vị trí. Kiểm tra liên kết tệp, hồ sơ và đợt. |
| 79 | [`POST /api/notifications/register_token`](API_SPEC.md#s10-5) | Thiếu | — | Thiếu FCM token theo tài khoản và thiết bị. |
| 80 | [`GET /api/notifications`](API_SPEC.md#s10-9) | Thiếu | — | Thiếu thông báo, người nhận và trạng thái đã đọc. |
| 81 | [`PUT /api/notifications/:id`](API_SPEC.md#s10-13) | Thiếu | — | Thiếu thông báo, người nhận và trạng thái đã đọc. |
| 82 | [`DELETE /api/notifications/:id`](API_SPEC.md#s10-17) | Thiếu | — | Thiếu thông báo, người nhận và trạng thái đã đọc. |
| 83 | [`POST /api/templates`](API_SPEC.md#s11-5) | Thiếu | — | Thiếu mẫu động có code_template, phiên bản và trạng thái. |
| 84 | [`GET /api/templates/all`](API_SPEC.md#s11-8) | Thiếu | — | Thiếu mẫu động có code_template, phiên bản và trạng thái. |
| 85 | [`GET /api/templates/:code_template`](API_SPEC.md#s11-11) | Thiếu | — | Thiếu mẫu động có code_template, phiên bản và trạng thái. |
| 86 | [`PUT /api/templates/:code_template`](API_SPEC.md#s11-14) | Thiếu | — | Thiếu mẫu động có code_template, phiên bản và trạng thái. |
| 87 | [`DELETE /api/templates/:code_template`](API_SPEC.md#s11-17) | Thiếu | — | Thiếu mẫu động có code_template, phiên bản và trạng thái. |
| 88 | [`POST /api/templates/:code_template/sections`](API_SPEC.md#s11-21) | Thiếu | — | Thiếu phần của mẫu, thứ tự và người nhập. |
| 89 | [`PUT /api/templates/sections/:id`](API_SPEC.md#s11-24) | Thiếu | — | Thiếu phần của mẫu, thứ tự và người nhập. |
| 90 | [`DELETE /api/templates/sections/:id`](API_SPEC.md#s11-27) | Thiếu | — | Thiếu phần của mẫu, thứ tự và người nhập. |
| 91 | [`POST /api/templates/sections/:section_id/questions`](API_SPEC.md#s11-31) | Thiếu | — | Thiếu câu hỏi, lựa chọn và điều kiện hiển thị. |
| 92 | [`PUT /api/templates/questions/:id`](API_SPEC.md#s11-35) | Thiếu | — | Thiếu câu hỏi, lựa chọn và điều kiện hiển thị. |
| 93 | [`DELETE /api/templates/questions/:id`](API_SPEC.md#s11-39) | Thiếu | — | Thiếu câu hỏi, lựa chọn và điều kiện hiển thị. |
| 94 | [`POST /api/auth/reset-password`](API_SPEC.md#extra) | Thiếu | — | Chưa thấy kho OTP, hạn dùng và số lần thử. Kiểm tra dịch vụ ngoài DB. |
| 95 | [`PATCH /api/medical_records/:id/status`](API_SPEC.md#extra) | Có | `hosobenhan` | Có trạng thái cancelled. Kiểm tra chuyển trạng thái tại ứng dụng. |
| 96 | [`GET /api/lesion-episodes/record/:record_id`](API_SPEC.md#extra) | Ghép | `dottonthuongda` | FK hồ sơ chỉ tới bệnh án mạn. Xác định phạm vi hồ sơ được phép. |
| 97 | [`POST /api/image-attachments/upload-multiple`](API_SPEC.md#extra) | Vướng | `tepdinhkem` | Bắt buộc mã hồ sơ ngay cả khi tải ảnh độc lập. |
| 98 | [`GET /api/image-attachments/view/:id`](API_SPEC.md#extra) | Có | `tepdinhkem` | Có chủ tệp, URL và đường dẫn. Nội dung tệp và quyền xem cần kiểm tra riêng. |
| 99 | [`POST /api/answer-images/bulk`](API_SPEC.md#extra) | Thiếu | `tepdinhkem` | Thiếu quan hệ giữa câu trả lời và tệp. |
| 100 | [`GET /api/uas7-scores/week/:patient_id`](API_SPEC.md#extra) | Ghép | `nhatkyuashangngay`, `chukytheodoiuas7` | Đã có unique theo bệnh nhân và ngày. Cần thống nhất ISS và HSS trước khi ghi. |

<a id="missing"></a>

## Phần bổ sung · Database còn thiếu gì so với đặc tả?

**35 thao tác trong ma trận cùng phụ thuộc vào 10 nhóm dữ liệu còn thiếu.** Trong đó, 21 thao tác liên quan đến mẫu phiếu, phân loại, bệnh án, câu trả lời và ảnh. Nên xử lý các nhóm này cùng nhau để mỗi bệnh án lưu được đúng phiên bản câu hỏi mà bệnh nhân đã trả lời.

Bảng sau gộp các yêu cầu theo dữ liệu cần lưu. Cột STT dẫn về [ma trận 100 thao tác](#matrix). Mỗi thao tác thuộc nhóm “Thiếu” được tính một lần, kể cả khi cần nhiều quan hệ. Tên tiếng Anh là tên logic theo đặc tả. Số bảng vật lý cần tạo phụ thuộc vào cách mở rộng các bảng hiện có và dịch vụ lưu trữ bên ngoài.

| Nhóm | STT trong ma trận | Số API | Phần còn thiếu | Hướng xử lý |
|---|---|---:|---|---|
| 1. Mẫu phiếu động | 83–93 | 11 | Mẫu, phần, câu hỏi, lựa chọn, điều kiện hiển thị | Bổ sung mô hình phiếu có phiên bản |
| 2. Phân loại | 42–43 | 2 | Câu hỏi sàng lọc và cách chọn mẫu từ câu trả lời | Tái sử dụng nhóm 1, xác định nơi lưu quy tắc |
| 3. Hồ sơ và bác sĩ phụ trách | 44, 49 | 2 | Phiên bản mẫu, người tạo và bác sĩ nhận hồ sơ | Mở rộng `hosobenhan` hoặc thêm quan hệ với hồ sơ |
| 4. Câu trả lời | 51–52 | 2 | Giá trị trả lời của từng câu hỏi trên từng hồ sơ | Bổ sung `answers` |
| 5. Ảnh câu trả lời | 63–65, 99 | 4 | Liên kết câu trả lời với tệp và lựa chọn | Bổ sung `answer_images`, dùng lại `tepdinhkem` |
| 6. Phòng thuộc khoa | 34–38 | 5 | Khóa khoa của từng phòng | Mở rộng `phongkham` |
| 7. Phân công nhân viên | 7, 15 | 2 | Khoa và phòng làm việc của nhân viên | Mở rộng `nhanvien` hoặc lưu phân công riêng |
| 8. Chỉ định xét nghiệm | 58 | 1 | Phiếu chỉ định, các mục và liên kết tới kết quả | Bổ sung hai cấp chỉ định, dùng lại kết quả hiện có nếu phù hợp |
| 9. Thông báo | 79–82 | 4 | Token nhận thông báo và hộp thư của từng người | Xác minh dịch vụ FCM và nơi lưu thông báo |
| 10. Khôi phục mật khẩu | 5, 94 | 2 | Mã xác thực, thời hạn, số lần thử và trạng thái sử dụng | Kiểm tra kho OTP ngoài PostgreSQL trước khi bổ sung |
| **Tổng** | | **35** | | |

### A. Mẫu phiếu và hồ sơ cần liên kết như thế nào?

Một hồ sơ có thể chứa nhiều câu trả lời. Để đọc lại hồ sơ cũ, hệ thống phải biết câu hỏi nào đã được hiển thị, người dùng chọn phương án nào và ảnh nào thuộc phương án đó. Các bảng `benhanmaydaycap` và `benhanmaydayman` hiện lưu chỉ số lâm sàng theo cột cố định. Chúng không cung cấp cấu trúc câu hỏi do quản trị viên tạo qua API.

| Thành phần cần lưu | Trường và quan hệ tối thiểu đề xuất | Điều kiện cần kiểm tra |
|---|---|---|
| [Mẫu phiếu](API_SPEC.md#s11-5) | `code_template`, tên, mô tả, phiên bản, trạng thái kích hoạt | Tra cứu được theo mã. Không xóa mẫu đang được hồ sơ sử dụng. Phiếu cũ giữ được nội dung khi mẫu thay đổi. |
| [Phần của mẫu](API_SPEC.md#s11-21) | Mã phiên bản mẫu, tiêu đề, thứ tự, `filled_by` | Xác định phần do bệnh nhân, bác sĩ hoặc cả hai điền. |
| [Câu hỏi](API_SPEC.md#s11-31) | Mã phần, định danh câu hỏi, nội dung, loại, thứ tự, bắt buộc, `parent_question_id`, `show_if_answer` | Câu hỏi cha thuộc cùng mẫu. Đọc lại được điều kiện hiển thị và thứ tự câu hỏi. |
| Lựa chọn | Mã câu hỏi, giá trị, nhãn hiển thị, thứ tự | Không trùng giá trị trong cùng câu hỏi. Bảo toàn ý nghĩa của lựa chọn đã được trả lời. |
| [Sàng lọc](API_SPEC.md#s5-13) | Nhận diện bộ câu hỏi phân loại và liên hệ kết quả với mã mẫu đích | Nếu quy tắc cố định, backend có thể chọn mẫu. Chỉ cần lưu quy tắc riêng khi phải cấu hình bằng dữ liệu. |
| [Hồ sơ](API_SPEC.md#s5-19) | Liên kết tới phiên bản mẫu, `created_by`, `assigned_doctor_id` | Cho phép tạo hồ sơ `pending` chưa có bác sĩ. Hai bác sĩ cùng nhận thì chỉ một người được ghi nhận. |
| [Câu trả lời](API_SPEC.md#s5-47) | ID câu trả lời, ID hồ sơ, ID câu hỏi, `answer_value`, `answer_text` | Duy nhất theo cặp hồ sơ và câu hỏi. Sửa câu trả lời cập nhật bản ghi hiện có. Câu hỏi phải thuộc mẫu của hồ sơ. |
| [Ảnh của câu trả lời](API_SPEC.md#s8-18) | ID liên kết, ID câu trả lời, `tepdinhkem.ma_tep_dinh_kem`, `option_value` nếu cần | Không liên kết trùng cặp câu trả lời và tệp. Gỡ liên kết giữ nguyên tệp gốc. |

**Điểm cần bổ sung ngay cả khi đã có bảng hồ sơ.** `phienkham.ma_bac_si` cho biết bác sĩ của một lần khám. Hồ sơ có thể có nhiều lần khám nên trường này chưa xác định duy nhất người đã nhận hồ sơ. Với [API chốt hồ sơ](API_SPEC.md#s5-40) ở dòng 50, cần xác định nơi lưu `instructions` và `completed_at`. Chỉ dùng `phienkham.dan_do` khi có quy tắc xác định lần khám kết thúc hồ sơ. Dòng 50 thuộc nhóm “Ghép” và không cộng vào 35 thao tác trên.

### B. Cơ cấu tổ chức thiếu hai quan hệ độc lập

1. **[Phòng thuộc khoa](API_SPEC.md#s4-23).** `phongkham.ma_chi_nhanh` chỉ cho biết chi nhánh. Đề xuất thêm `phongkham.ma_khoa_phong` tham chiếu `khoaphong.ma_khoa_phong`. Cho phép để trống sau khi xóa khoa theo S4.19. Phòng và khoa phải cùng chi nhánh. Không tự gán khoa cho phòng cũ chỉ vì trùng chi nhánh.
2. **[Nhân viên thuộc khoa và phòng](API_SPEC.md#s3-18).** `nhanvien` chỉ có mã nhân viên và chi nhánh. Nếu chỉ cần vị trí hiện tại, có thể thêm khóa khoa và khóa phòng tùy chọn. Nếu cần giữ lịch sử điều chuyển, dùng bảng phân công có thời điểm bắt đầu và kết thúc. Lịch sử là lựa chọn thiết kế, chưa phải yêu cầu bắt buộc.

**Kiểm tra sau khi bổ sung.** Nhân viên có thể được tạo khi chưa có phòng. Phòng không tồn tại phải trả `9992`, phòng có thật nhưng thuộc khoa khác phải trả `1004`. Không được xóa phòng chỉ vì khoa bị xóa.

### C. Xét nghiệm thiếu luồng từ chỉ định tới kết quả

`ketquacanlamsang.ma_phien_kham` xác định lần khám. Nếu bác sĩ yêu cầu cùng loại xét nghiệm hai lần trong một buổi, chỉ dựa vào mã lần khám sẽ không xác định chắc chắn kết quả thuộc yêu cầu nào.

- [Phiếu chỉ định](API_SPEC.md#s7-10) cần ID phiếu, liên kết hồ sơ hoặc lần khám, người chỉ định, thời điểm và ghi chú.
- Mỗi mục chỉ định cần ID riêng, ID phiếu và tên xét nghiệm. Một phiếu có thể có nhiều mục.
- [Kết quả](API_SPEC.md#s7-14) cần liên kết về đúng mục. Kiểm tra khả năng dùng lại `ketquacanlamsang` trước khi tạo bảng kết quả mới. Nếu một bản ghi chứa nhiều chỉ số, cần xác định chỉ số nào ứng với từng mục.

Dòng 58 là tạo chỉ định. Dòng 59 được xếp “Ghép” vì đã có dữ liệu kết quả, nhưng vẫn phụ thuộc vào quan hệ nêu trên để trả đủ cấu trúc theo đặc tả.

### D. Thông báo và OTP cần kiểm tra cả dịch vụ ngoài

| Nhu cầu | Dữ liệu tối thiểu cần tìm hoặc bổ sung | Cách xác nhận |
|---|---|---|
| [Đăng ký thiết bị](API_SPEC.md#s10-5) | Tài khoản, `fcm_token`, loại thiết bị, thời điểm tạo và cập nhật, liên hệ với thiết bị hoặc phiên | Một tài khoản nhận thông báo trên nhiều thiết bị. Đăng xuất một thiết bị phải xác định đúng liên kết cần gỡ. |
| [Hộp thư](API_SPEC.md#s10-9) | ID thông báo, người nhận, loại, nội dung, thời điểm tạo, trạng thái đã đọc | Truy vấn theo người nhận, mới nhất trước. Đọc hoặc xóa chỉ tác động tới thông báo của người đó. Đăng ký FCM thành công chưa chứng minh đã có hộp thư. |
| [Quên mật khẩu](API_SPEC.md#s2-20) và [đặt lại mật khẩu](API_SPEC.md#extra) | Liên kết tài khoản, giá trị kiểm tra OTP, hạn dùng, số lần thử và trạng thái đã dùng hoặc bị thay thế | Kiểm tra nơi lưu hiện tại. OTP mới vô hiệu hóa mã cũ, mã đã dùng không dùng lại được. `refreshtoken` phục vụ phiên đăng nhập và không thể hiện luồng OTP này. |

### E. Thứ tự xử lý đề xuất

1. Chốt cách định danh hồ sơ, phiên bản mẫu và bác sĩ phụ trách. Sau đó triển khai cùng nhau các nhóm 1–5 và kiểm tra từ tạo mẫu đến đọc lại bệnh án có ảnh.
2. Bổ sung quan hệ phòng–khoa trước khi ràng buộc phân công nhân viên. Đối soát các phòng hiện có mà chưa xác định được khoa.
3. Xác định cách nối mục xét nghiệm với kết quả cũ. Kiểm tra bằng một phiếu nhiều mục và hai phiếu cùng loại xét nghiệm.
4. Xác minh kho OTP, thiết bị và thông báo hiện có ngoài PostgreSQL. Chỉ bổ sung cấu trúc lưu trữ cho những phần chưa được dịch vụ nào đảm nhiệm.

**Phạm vi riêng.** Chín thao tác “Vướng” liên quan đến giới tính, tệp và đơn thuốc đã có bảng lưu dữ liệu. Chúng cần rà soát ràng buộc hiện hữu, không tính thêm vào danh sách thiếu ở trên.

<a id="implementation"></a>

## Triển khai thử trên bản sao PostgreSQL

Bản thử nghiệm dùng [dump cấu trúc cloud](../db/cloud-schema.sql) từ PostgreSQL 17.10. Runner khôi phục bản dump trên PostgreSQL 18.7 tại máy cục bộ và áp dụng [migration](../db/migration.sql) hai lần trên cùng database. [Kiểm tra SQL](../db/check.sql) xác nhận giới hạn OTP, tính duy nhất của câu trả lời, ghi vết hủy hồ sơ, giữ lại tệp và ẩn điểm UAS7 của hồ sơ đã xóa mềm. Dữ liệu kiểm tra là dữ liệu giả lập.

| Hạng mục | Triển khai thử |
|---|---|
| Xóa bệnh án | API DELETE chuyển hồ sơ sang `cancelled`, lưu người hủy, thời điểm, lý do và đánh dấu xóa mềm. Giữ hồ sơ, tệp và câu trả lời. Danh sách mặc định ẩn hồ sơ đã hủy. |
| OTP | Dùng chung `refreshtoken` với liên kết tài khoản dành riêng cho OTP, tách khỏi liên kết phiên đăng nhập. Lưu HMAC có nonce, hạn 10 phút, tối đa 5 lần thử và trạng thái sử dụng. Lần chạy cục bộ dùng adapter. Nhà cung cấp thực tế cần được cấu hình và kiểm thử. |
| Phiếu khám và câu trả lời | Thêm mẫu, phần, câu hỏi, lựa chọn, câu trả lời và liên kết ảnh. Hồ sơ lưu bản sao nội dung mẫu lúc khởi tạo. |
| Phân loại CAP/MAN | Backend đọc quy tắc được cấu hình để chọn mẫu có loại bệnh án tương ứng. Dữ liệu test dùng quy tắc giả. Quy tắc chuyên môn và nội dung thật cần do bác sĩ cung cấp. |
| Các phần còn lại | Thêm quan hệ khoa/phòng và phân công nhân viên, chỉ định/kết quả xét nghiệm, đăng ký thiết bị và hộp thư thông báo. API ảnh dùng kho tệp cục bộ trong lần thử. |

### Kết quả kiểm thử

Lần chạy `00bd7be6671801848ac254e0` đã thực thi **1,728 ca**, đạt **1,659**, chưa đạt **69**. Build TypeScript và kiểm tra SQL đều đạt.

| Tuần | Đạt | Chưa đạt |
|---|---:|---:|
| W1 | 144 | 0 |
| W2 | 175 | 1 |
| W3 | 187 | 0 |
| W4 | 240 | 1 |
| W5 | 125 | 0 |
| W6 | 107 | 3 |
| W7 | 115 | 0 |
| W8 | 201 | 5 |
| W9 | 298 | 4 |
| W10 | 67 | 55 |

### Phạm vi các ca chưa đạt

Bộ test `mayday-test` chạy nguyên mã nguồn tại commit `d261dbfacd58b6a9265816f2153f120687e97c20`. Các điểm sau cần thống nhất với người quản lý bộ test.

- **W10, 55 ca**. Hàm `recordFixture` lấy mặc định `accounts.patientA`, trong khi phần chuẩn bị tạo tài khoản dưới khóa `accounts.patient`. Các ca đi qua nhánh này lỗi khi đọc `patient.userId`. [Hàm tạo hồ sơ](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js#L133) và [khởi tạo tài khoản](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js#L703).
- **W6, 3 ca**. `CLS-03` truyền `undefined` vào hàm có mặc định là bộ câu trả lời hợp lệ. `MRG-03` và `MRS-03` tạo hồ sơ cho bệnh nhân B, dùng token của B rồi chờ mã từ chối truy cập chéo. [Mặc định của payload](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js#L339) và [chọn bệnh nhân](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js#L950).
- **W8, 5 ca**. Phần chuẩn bị tạo đợt hoặc vị trí sau khi hồ sơ đã đóng, rồi yêu cầu lần tạo đó thành công. Cùng suite kiểm tra việc tạo đợt trên hồ sơ đóng phải trả `1010`. Backend giữ kiểm tra trạng thái nhất quán. [Ca tạo trên hồ sơ đã đóng](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js#L724) và [chuẩn bị chỉnh sửa](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js#L1192).
- **W9, 4 ca**. `ATM-05` truyền `undefined` làm ID người dùng nhưng hàm tự điền ID hợp lệ. `AIB-11` chụp danh sách trước khi test tự thêm liên kết rồi tính liên kết do chính bước chuẩn bị đó tạo vào lần gọi bulk thất bại. `U7W-01/02` tạo điểm hôm nay rồi yêu cầu tổng tuần bằng 0. [Tải nhiều ảnh](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js#L206), [chuẩn bị ca bulk](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js#L1130) và [tạo điểm tuần](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js#L1358).
- **W2 và W4, mỗi tuần 1 ca**. `GLU-02` gọi danh sách không lọc nhưng chỉ chấp nhận sáu tài khoản vừa tạo, trong khi admin dùng để gọi API cũng tồn tại. `TDL-04` yêu cầu DELETE trả `1000` trong thân ca nhưng bộ kiểm tra kết quả cuối mong `9992`. [Phân trang W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js#L957) và [xóa mẫu W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js#L1362).

Database cloud được dùng để đọc cấu trúc. Mọi thay đổi và ca kiểm thử có ghi dữ liệu chạy trên database cục bộ. [Hướng dẫn chạy lại](../README.md).
