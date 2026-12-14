# DrMayDay · Các phần còn thiếu và xung đột

[Đối chiếu 100 thao tác với PostgreSQL cloud](API_DATABASE_CLOUD.md)

> Báo cáo lưu kết quả so sánh với slide và CSV **trước khi hiệu chỉnh**. Khi triển khai, dùng [đặc tả đã đồng bộ theo test](API_SPEC.md). Các khác biệt dưới đây mô tả tài liệu gốc.

[Xem chi tiết các điểm test khác đặc tả](TEST_SPEC_DIFF.md)

Đối chiếu ngày 14/12/2026 với [đặc tả mới](API_SPEC.md). **Ba quyết định cần chốt trước khi viết API** là phiên bản đường dẫn, quy tắc phiên đăng nhập và cách lưu phiếu khám động. Nếu chỉ đổi tiền tố URL, bộ test vẫn có thể yêu cầu hành vi trái slide.

## Phạm vi và bằng chứng

- Đọc metadata PostgreSQL cloud qua `CONNECTION_STRING` trong giao dịch chỉ đọc. `DATABASE_URL` trỏ về máy cục bộ. Schema `public` hiển thị 48 quan hệ, 543 cột, 72 khóa ngoại và 123 chỉ mục. Không đọc hồ sơ người dùng. “Chưa thấy” chỉ áp dụng với metadata hiển thị, có thể có dịch vụ lưu trữ khác.
- Clone [mayday-test tại d261dbfacd](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/README.md). README ghi 1.728 ca trong 10 tuần. So sánh tĩnh tệp integration, gồm cả hàm ghép URL. Chưa chạy Jest. Workspace hiện thiếu `apps/api` và chưa có backend kiểm thử kèm adapter và DB riêng. Không chạy test ghi dữ liệu trên cloud.
- Ma trận cuối báo cáo so sánh từng thao tác sau khi bỏ `/v1`. Tương ứng về đường dẫn không xác nhận quyền, nội dung trả về, mã lỗi hay độ phủ từng trường.

## P0 · Đăng nhập và định danh

| Điểm | Bằng chứng | Việc cần chốt |
|---|---|---|
| URL | S2.10 dùng `/api/v1/auth/login`. CSV, ảnh S2.9 và W1 dòng 271 dùng `/api/auth/login`. Bộ test dùng `/api` cho các nhóm khác. | Chọn đường dẫn chuẩn. Nếu phải hỗ trợ cả hai, dùng chung xử lý và kiểm tra hai đầu vào trả cùng hợp đồng. |
| Kết quả | [W1 dòng 679–690](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L679-L690) kiểm tra JWT tại `data.token`, họ tên, điện thoại, ID và vai trò. S2.10 dùng từ `access_token` và `user`. | Giữ tên trường CSV khi kiểm tra login. Thêm kiểm tra kiểu chuỗi cho ID, `expired` và `refresh_token`. W1 ép ID về số nên không phân biệt số với chuỗi. Chốt đơn vị hết hạn và có trả `display_name` hay không. |
| Một thiết bị | S2.10–15 thu hồi phiên cũ khi đổi thiết bị. [W1 LGN15](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L762-L768) yêu cầu cả hai token truy cập profile thành công sau hai lần đăng nhập, không phân biệt thiết bị. | Định nghĩa cách nhận diện thiết bị. Tách ca đăng nhập lại cùng thiết bị và đổi thiết bị. Kiểm tra cả access token lẫn refresh token cũ sau logout và đổi thiết bị. |
| ID | `taikhoan.ma_tai_khoan` và `nguoi.ma_nguoi` khác miền. `benhnhan.ma_benh_nhan` và `nhanvien.ma_nhan_vien` tham chiếu người. W9 dòng 1308–1314 dùng userId ở đường dẫn bệnh nhân. | CSV gọi user_id là ID tài khoản. Quy định phép tra cứu sang ID người. Thêm dữ liệu test có hai ID khác nhau. |

### Ánh xạ login đề xuất

| Trường | Cột hoặc nguồn | Điều còn thiếu |
|---|---|---|
| phone | `nguoi.so_dien_thoai` qua `taikhoan.ma_nguoi` | Không thấy unique trên điện thoại. Unique hiện nằm trên `lower(ten_dang_nhap)`. Xác nhận quy ước tên đăng nhập và cách chuẩn hóa số. |
| password | `taikhoan.mat_khau_ma_hoa` | Đối chiếu khi đăng nhập, không trả lại. Kiểm tra `trang_thai_hoat_dong`. |
| user_info | `taikhoan.ma_tai_khoan`, `nguoi.ho_ten`, `nguoi.so_dien_thoai`, `taikhoan.ma_vai_tro` | Hai ID là bigint, cần xuất chuỗi theo CSV. |
| token, expired | Do ứng dụng cấp. `phiendangnhap` có thời điểm hết hạn và thu hồi. | Hạn JWT và hạn phiên cần định nghĩa riêng. Không thấy unique giới hạn một phiên hoạt động mỗi tài khoản. |
| refresh_token | `refreshtoken.token_hash`, `ma_token_truoc`, `thoi_diem_da_su_dung` | Unique có điều kiện chỉ cho một token chưa dùng mỗi phiên. Không tự bảo đảm thu hồi phiên khác. Cần test hết hạn, tái sử dụng, đổi thiết bị và đăng xuất. |

## P0–P1 · Khác biệt về lưu trữ

| Nhóm | Có trên cloud | Thiếu hoặc cần quyết định |
|---|---|---|
| P0 · Phiếu động, S11 và S5 | Bệnh án chuyên biệt `benhanmaydaycap`, `benhanmaydayman` và các bảng lâm sàng | Chưa thấy mô hình mẫu, phần, câu hỏi, lựa chọn, câu trả lời và ảnh theo câu trả lời. Cần quyết định lưu phiên bản mẫu, quan hệ câu hỏi cha và khóa duy nhất theo hồ sơ + câu hỏi. Ảnh hưởng phân loại, tạo và sửa bệnh án, W4–7 và W9. |
| P0 · Vòng đời bệnh án, S5.21–52 | `hosobenhan.trang_thai`, `phienkham.ma_bac_si`, `ma_phong_kham` | Chốt record_id là hồ sơ hay lần khám. Thiếu ánh xạ trực tiếp template_id, created_by và assigned_doctor_id ở hồ sơ. S5.51 yêu cầu giữ tệp khi xóa hồ sơ. FK `tepdinhkem.ma_ho_so` dùng RESTRICT, chỉ FK tới tài khoản dùng SET NULL. Cần test xóa hồ sơ có tệp. |
| P1 · Tài khoản và quyền, S2–3 | `vaitro`, `quyenhan`, `vaitroquyenhan` có cascade cho vai trò và quyền | Chưa thấy reset_token hoặc kho OTP trong schema. Xác nhận nơi lưu và hạn dùng. W1 còn gọi reset-password. Không đồng nhất xóa tài khoản với xóa người có bệnh án. |
| P1 · Phân công, S3.19, S4 | `nhanvien.ma_chi_nhanh`, `khoaphong.ma_chi_nhanh`, `phongkham.ma_chi_nhanh` | Không thấy khoa và phòng trên nhân viên hoặc khóa khoa trên phòng. Cần quan hệ phân công và quy tắc kiểm tra phòng thuộc khoa, khoa thuộc chi nhánh. |
| P1 · UAS7, S6.10 | `chukytheodoiuas7`, `nhatkyuashangngay` có unique bệnh nhân + ngày | Slide gắn sẩn với ISS7 và ngứa với HSS7. Cột cloud là `diem_san_phu_hss` và `diem_ngua_iss`. Chốt ánh xạ với chủ nghiệp vụ. Test hai điểm khác nhau và kiểm tra từng trường khi đọc lại, không chỉ tổng. |
| P1 · Đơn thuốc và xét nghiệm, S7 | `donthuoc`, `chitietdonthuoc`, `thuoc`, `ketquacanlamsang.ma_phien_kham` | Chưa thấy phiếu chỉ định và từng mục chỉ định như S1.29. Phân biệt yêu cầu đang chờ với kết quả đã có. Xác định cách gom kết quả theo record_id qua lần khám. |
| P1 · Tệp và tổn thương, S8–9 | `tepdinhkem`, `dottonthuongda`, `vitritonthuong`, `anhchuptonthuong` | FK ảnh tới tệp, vị trí và đợt đều RESTRICT. Chốt thứ tự xóa và cách giữ nhất quán với kho tệp. Chưa thấy liên kết answer_images. S9.42 nói ảnh theo vị trí, S9.43 lặp nội dung vị trí theo đợt. |
| P1 · Thông báo, S10 | Phiên có nền tảng và tên thiết bị | Chưa thấy nơi lưu FCM token, nội dung thông báo, người nhận và trạng thái đã đọc. S10.6 cho phép nhiều thiết bị. Phải chốt có gửi tới thiết bị đã thu hồi phiên hay không. |

## Kiểm thử cần bổ sung hoặc đối chiếu lại

- **Bộ test có thêm nghiệp vụ.** Xác nhận phạm vi reset-password (W1), PATCH trạng thái bệnh án (W7), đợt theo hồ sơ (W8), tải nhiều tệp, xem tệp, liên kết ảnh hàng loạt và điểm theo tuần (W9). Các thao tác này chưa có mục riêng trong 93 thao tác.
- **Các điểm dễ hiểu sai.** S2.12 lặp bảng login, S4.25–26 cần đối chiếu lại bảng chi tiết và cập nhật phòng. W5 dòng 206 và 256 dùng mã mẫu trong URL. S11 dùng tên tham số id hoặc template_id. Cần chốt kiểu và miền giá trị trước khi tạo fixture.
- **Kiểm tra ngoài hợp đồng HTTP.** S1.18–22 đặt mục tiêu uptime 99,9% và thời gian phân tích ảnh 3–5 giây. Cần số liệu giám sát và kiểm thử hiệu năng riêng. Slide giao phần AI cho nhóm khác.
- **Thứ tự thực hiện.** Chốt P0, lập bảng ánh xạ ID và phiên bản mẫu, cập nhật hợp đồng cùng test, sau đó chạy W1–10 trên backend và DB test tách biệt. Ghi kết quả thực chạy riêng với đánh giá tĩnh này.

## Ma trận 93 thao tác

Liên kết W dẫn tới tệp kiểm thử của tuần tương ứng. Với dòng chưa thấy, W chỉ nhóm gần nhất để bổ sung. Dấu † giữ nguyên ý nghĩa suy diễn từ danh mục.


| Slide | Thao tác sau tiền tố | Test | Đối chiếu |
|---|---|---|---|
| [S2.5](API_SPEC.md#s2-5) | `POST auth/signup` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | Có thao tác tương ứng |
| [S2.9](API_SPEC.md#s2-9) | `POST auth/login` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | Có thao tác tương ứng |
| [S2.12](API_SPEC.md#s2-12) | `POST auth/refresh-token` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | Chưa thấy refresh-token |
| [S2.16](API_SPEC.md#s2-16) | `POST auth/logout` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | Có thao tác tương ứng |
| [S2.20](API_SPEC.md#s2-20) | `POST auth/forgot-password` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | Có thao tác tương ứng |
| [S2.23](API_SPEC.md#s2-23) | `PUT auth/change-password` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | W1 dùng POST, slide dùng PUT |
| [S2.27](API_SPEC.md#s2-27) | `POST auth/admin/create-staff` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | W1 dùng auth/create-staff, thiếu admin/ |
| [S2.31](API_SPEC.md#s2-31) | `GET profile` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | Có thao tác tương ứng |
| [S2.34](API_SPEC.md#s2-34) | `PUT profile` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js) | Có thao tác tương ứng |
| [S3.5](API_SPEC.md#s3-5) | `GET admin/users` | [W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js) | Có thao tác tương ứng |
| [S3.8](API_SPEC.md#s3-8) | `GET admin/users/:id` | [W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js) | Có thao tác tương ứng |
| [S3.12](API_SPEC.md#s3-12) | `POST admin/users` † | [W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js) | Có thao tác tương ứng |
| [S3.13](API_SPEC.md#s3-13) | `PUT admin/users/:id` † | [W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js) | Có thao tác tương ứng |
| [S3.14](API_SPEC.md#s3-14) | `DELETE admin/users/:id` | [W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js) | Có thao tác tương ứng |
| [S3.18](API_SPEC.md#s3-18) | `PUT admin/users/:id/assign` | [W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js) | Chưa thấy /assign |
| [S3.22](API_SPEC.md#s3-22) | `POST roles` | [W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js) | Có thao tác tương ứng |
| [S3.23](API_SPEC.md#s3-23) | `GET roles` | [W2](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week2/users.integration.js) | Có thao tác tương ứng |
| [S3.27](API_SPEC.md#s3-27) | `POST permissions` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S3.28](API_SPEC.md#s3-28) | `GET permissions` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S3.29](API_SPEC.md#s3-29) | `PUT permissions/:id` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S3.30](API_SPEC.md#s3-30) | `DELETE permissions/:id` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S3.34](API_SPEC.md#s3-34) | `POST role_permissions` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S3.35](API_SPEC.md#s3-35) | `GET role_permissions/role/:role_id` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S3.36](API_SPEC.md#s3-36) | `DELETE role_permissions/role/:role_id/permission/:permission_id` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S4.5](API_SPEC.md#s4-5) | `POST branches` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S4.6](API_SPEC.md#s4-6) | `GET branches` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S4.7](API_SPEC.md#s4-7) | `GET branches/:id` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S4.8](API_SPEC.md#s4-8) | `PUT branches/:id` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S4.9](API_SPEC.md#s4-9) | `DELETE branches/:id` † | [W3](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js) | Có thao tác tương ứng |
| [S4.14](API_SPEC.md#s4-14) | `POST departments` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.15](API_SPEC.md#s4-15) | `GET departments` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.16](API_SPEC.md#s4-16) | `GET departments/:id` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.17](API_SPEC.md#s4-17) | `PUT departments/:id` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.18](API_SPEC.md#s4-18) | `DELETE departments/:id` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.23](API_SPEC.md#s4-23) | `POST rooms` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.24](API_SPEC.md#s4-24) | `GET rooms` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.25](API_SPEC.md#s4-25) | `GET rooms/:id` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.26](API_SPEC.md#s4-26) | `PUT rooms/:id` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S4.27](API_SPEC.md#s4-27) | `DELETE rooms/:id` † | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S5.5](API_SPEC.md#s5-5) | `GET doctor/patients` † | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Chưa thấy tìm bệnh nhân theo bác sĩ |
| [S5.8](API_SPEC.md#s5-8) | `POST doctor/patients` | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Chưa thấy tạo bệnh nhân theo bác sĩ |
| [S5.13](API_SPEC.md#s5-13) | `GET medical_records/classify-questions` | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Có thao tác tương ứng |
| [S5.16](API_SPEC.md#s5-16) | `POST medical_records/classify` | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Có thao tác tương ứng |
| [S5.19](API_SPEC.md#s5-19) | `POST medical_records` | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Có thao tác tương ứng |
| [S5.24](API_SPEC.md#s5-24) | `GET medical_records/all` | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Có thao tác tương ứng |
| [S5.27](API_SPEC.md#s5-27) | `GET medical_records/:id` | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Có thao tác tương ứng |
| [S5.30](API_SPEC.md#s5-30) | `GET medical_records/:id/summary` | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Có thao tác tương ứng |
| [S5.33](API_SPEC.md#s5-33) | `GET medical_records/patients/:id/history` | [W7](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week7/medical-records-answers-status-history.integration.js) | W7 bỏ /history, dòng 289–291 |
| [S5.37](API_SPEC.md#s5-37) | `POST medical_records/:id/accept` | [W6](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week6/medical-records-create-read.integration.js) | Có thao tác tương ứng |
| [S5.40](API_SPEC.md#s5-40) | `PUT medical_records/:id` | [W7](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week7/medical-records-answers-status-history.integration.js) | Có thao tác tương ứng |
| [S5.44](API_SPEC.md#s5-44) | `GET medical_records/:id/answers` | [W7](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week7/medical-records-answers-status-history.integration.js) | Có thao tác tương ứng |
| [S5.47](API_SPEC.md#s5-47) | `PUT medical_records/:id/answers` | [W7](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week7/medical-records-answers-status-history.integration.js) | Có thao tác tương ứng |
| [S5.50](API_SPEC.md#s5-50) | `DELETE medical_records/:id` | [W7](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week7/medical-records-answers-status-history.integration.js) | Có thao tác tương ứng |
| [S6.5](API_SPEC.md#s6-5) | `GET uas7-scores/eligibility` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S6.9](API_SPEC.md#s6-9) | `POST uas7-scores` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S6.14](API_SPEC.md#s6-14) | `GET uas7-scores/patient/:patient_id` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S7.5](API_SPEC.md#s7-5) | `POST prescriptions` | [W10](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js) | Có thao tác tương ứng |
| [S7.10](API_SPEC.md#s7-10) | `POST lab-requests` | [W10](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js) | Có thao tác tương ứng |
| [S7.14](API_SPEC.md#s7-14) | `GET lab-results/:record_id` | [W10](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js) | Có thao tác tương ứng |
| [S8.5](API_SPEC.md#s8-5) | `POST image-attachments/upload` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S8.10](API_SPEC.md#s8-10) | `GET image-attachments/user/:user_id` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S8.14](API_SPEC.md#s8-14) | `DELETE image-attachments/:id` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S8.18](API_SPEC.md#s8-18) | `POST answer-images` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S8.23](API_SPEC.md#s8-23) | `GET answer-images/:answer_id` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S8.27](API_SPEC.md#s8-27) | `DELETE answer-images/:id` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S9.5](API_SPEC.md#s9-5) | `POST lesion-episodes` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.9](API_SPEC.md#s9-9) | `GET lesion-episodes/my` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.12](API_SPEC.md#s9-12) | `GET lesion-episodes/:id` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.15](API_SPEC.md#s9-15) | `PATCH lesion-episodes/:id` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.19](API_SPEC.md#s9-19) | `DELETE lesion-episodes/:id` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.23](API_SPEC.md#s9-23) | `POST lesion-locations` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.27](API_SPEC.md#s9-27) | `GET lesion-locations/episode/:episode_id` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.30](API_SPEC.md#s9-30) | `PATCH lesion-locations/:id` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.34](API_SPEC.md#s9-34) | `DELETE lesion-locations/:id` | [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js) | Có thao tác tương ứng |
| [S9.38](API_SPEC.md#s9-38) | `POST lesion-photos` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S9.42](API_SPEC.md#s9-42) | `GET lesion-photos/location/:location_id` † | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | W9 theo vị trí như S9.42, khác S9.43 |
| [S9.45](API_SPEC.md#s9-45) | `PATCH lesion-photos/:id/milestone` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S9.49](API_SPEC.md#s9-49) | `DELETE lesion-photos/:id` | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js) | Có thao tác tương ứng |
| [S10.5](API_SPEC.md#s10-5) | `POST notifications` | [W10](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js) | W10 thêm /register_token, dòng 410 |
| [S10.9](API_SPEC.md#s10-9) | `GET notifications` | [W10](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js) | Có thao tác tương ứng |
| [S10.13](API_SPEC.md#s10-13) | `PUT notifications/:id/read` | [W10](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js) | W10 bỏ /read, dòng 544 |
| [S10.17](API_SPEC.md#s10-17) | `DELETE notifications/:id` | [W10](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js) | Có thao tác tương ứng |
| [S11.5](API_SPEC.md#s11-5) | `POST templates` | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S11.8](API_SPEC.md#s11-8) | `GET templates/all` | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Có thao tác tương ứng |
| [S11.11](API_SPEC.md#s11-11) | `GET templates/:id` | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Kiểm tra mã mẫu so với ID |
| [S11.14](API_SPEC.md#s11-14) | `PUT templates/:id` | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Kiểm tra mã mẫu so với ID |
| [S11.17](API_SPEC.md#s11-17) | `DELETE templates/:id` | [W4](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week4/organization-templates.integration.js) | Kiểm tra mã mẫu so với ID |
| [S11.21](API_SPEC.md#s11-21) | `POST templates/:template_id/sections` | [W5](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week5/template-sections-questions.integration.js) | Kiểm tra mã mẫu so với ID |
| [S11.24](API_SPEC.md#s11-24) | `PUT templates/sections/:id` | [W5](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week5/template-sections-questions.integration.js) | Có thao tác tương ứng |
| [S11.27](API_SPEC.md#s11-27) | `DELETE templates/sections/:id` | [W5](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week5/template-sections-questions.integration.js) | Có thao tác tương ứng |
| [S11.31](API_SPEC.md#s11-31) | `POST templates/sections/:section_id/questions` | [W5](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week5/template-sections-questions.integration.js) | Có thao tác tương ứng |
| [S11.35](API_SPEC.md#s11-35) | `PUT templates/questions/:id` | [W5](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week5/template-sections-questions.integration.js) | Có thao tác tương ứng |
| [S11.39](API_SPEC.md#s11-39) | `DELETE templates/questions/:id` | [W5](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week5/template-sections-questions.integration.js) | Có thao tác tương ứng |
