# DrMayDay · Đặc tả API theo bộ kiểm thử W1–W10

[Đối chiếu 100 thao tác với PostgreSQL cloud](API_DATABASE_CLOUD.md)

Bản ngày 14/12/2026 dùng [mayday-test d261dbf](https://github.com/thanhngan283/mayday-test/tree/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration) làm chuẩn cho các điểm đã đối chiếu. Danh mục gồm 93 thao tác từ 11 bộ slide và [7 thao tác bổ sung từ test](#extra). [Báo cáo đối chiếu](TEST_SPEC_DIFF.md) ghi lại khác biệt của nguồn ban đầu.

## Cách đọc

- S2.10 là slide 10 của SLIDE2. Mỗi liên kết trong danh mục dẫn tới bảng trường gốc, quy tắc nghiệp vụ và tình huống kiểm thử. Các ảnh giữ nguyên kiểu dữ liệu và ký hiệu bắt buộc của nguồn.
- Đường dẫn trong danh mục dùng tiền tố `/api`. Khi bảng ảnh gốc khác phần văn bản đã hiệu chỉnh, áp dụng văn bản. Các mục ghi “Chưa có test trực tiếp” giữ yêu cầu của slide để tham khảo.
- API cần xác thực dùng `Authorization: Bearer <token>`. Mã nghiệp vụ `code` khác mã HTTP. Các tình huống mô tả kết quả mong đợi, chưa phải kết quả chạy test.
- Xem [yêu cầu chung và mô hình dữ liệu](#overview) về phạm vi AI, ứng dụng di động, hiệu năng, độ sẵn sàng và ràng buộc dữ liệu.

## Đăng nhập theo CSV

Dùng `POST /api/auth/login`. Bảng sau giữ kiểu dữ liệu của CSV. W1 kiểm tra giá trị hai ID sau khi chuyển sang số và mã phản hồi sau khi chuyển sang chuỗi.

| Chiều | Trường | Kiểu | Ý nghĩa |
|---|---|---|---|
| Vào | `Content-Type` | string | (Header) Mặc định là application/json |
| Vào | `phone` | string | Số điện thoại đăng nhập |
| Vào | `password` | string | Mật khẩu tài khoản |
| Ra | `code` | string | Mã phản hồi (1000: Thành công) |
| Ra | `message` | string | Thông báo kết quả |
| Ra | `data` | object | Chứa thông tin đăng nhập và token |
| Ra | `data.token` | string | JWT Token dùng để xác thực các request sau này |
| Ra | `data.expired` | string | Thời hạn hiệu lực của token (số giây còn hiệu lực, VD: "3600", hoặc mốc thời gian hết hạn theo quy ước BE) |
| Ra | `data.refresh_token` | string | Refresh Token dùng để xin cấp lại token mới khi hết hạn |
| Ra | `data.user_info` | object | Gồm bốn trường bên dưới. Không trả mật khẩu. |
| Ra | `data.user_info.user_id` | string | ID định danh tài khoản |
| Ra | `data.user_info.full_name` | string | Họ và tên |
| Ra | `data.user_info.phone` | string | Số điện thoại |
| Ra | `data.user_info.role_id` | string | ID định danh vai trò phân quyền |

**LGN01 và LGN04.** `data.token` là JWT có ba phần, `exp` lớn hơn thời điểm hiện tại theo giây. Trả nguyên họ tên tại `data.user_info.full_name`. CSV yêu cầu thêm `data.expired` và `data.refresh_token`. W1 chưa kiểm tra trực tiếp hai trường này.

**LGN15 và LGO04.** Hai lần đăng nhập liên tiếp cùng tài khoản phải tạo hai phiên độc lập. Cả hai token đều đọc được hồ sơ. Đăng xuất một phiên chỉ vô hiệu hóa token của phiên đó. W1 không gửi mã thiết bị nên chưa quy định riêng trường hợp đổi thiết bị.

## Danh mục thao tác

| Nguồn | Nhóm | Phương thức và đường dẫn | Tên trên slide |
|---|---|---|---|
| [S2.5](#s2-5) | Tài khoản và phiên | `POST /api/auth/signup` | signup |
| [S2.9](#s2-9) | Tài khoản và phiên | `POST /api/auth/login` | login  |
| [S2.12](#s2-12) | Tài khoản và phiên | `POST /api/auth/refresh-token` | refresh_token · Chưa có test trực tiếp |
| [S2.16](#s2-16) | Tài khoản và phiên | `POST /api/auth/logout` | logout |
| [S2.20](#s2-20) | Tài khoản và phiên | `POST /api/auth/forgot-password` | forgot-password |
| [S2.23](#s2-23) | Tài khoản và phiên | `POST /api/auth/change-password` | change-password |
| [S2.27](#s2-27) | Tài khoản và phiên | `POST /api/auth/create-staff` | create-staff  |
| [S2.31](#s2-31) | Tài khoản và phiên | `GET /api/profile` | GET profile Bản chỉnh sửa 17/10 sửa lỗi typo |
| [S2.34](#s2-34) | Tài khoản và phiên | `PUT /api/profile` | PUT profile  |
| [S3.5](#s3-5) | Quản trị và phân quyền | `GET /api/admin/users` | get_list_users  |
| [S3.8](#s3-8) | Quản trị và phân quyền | `GET /api/admin/users/:id` | get_user_details  |
| [S3.12](#s3-12) | Quản trị và phân quyền | `POST /api/admin/users` | create_user  |
| [S3.13](#s3-13) | Quản trị và phân quyền | `PUT /api/admin/users/:id` | edit_user  |
| [S3.14](#s3-14) | Quản trị và phân quyền | `DELETE /api/admin/users/:id` | delete_user  |
| [S3.18](#s3-18) | Quản trị và phân quyền | `PUT /api/admin/users/:id/assign` | assign_user · Chưa có test trực tiếp |
| [S3.22](#s3-22) | Quản trị và phân quyền | `POST /api/roles` | set_role  |
| [S3.23](#s3-23) | Quản trị và phân quyền | `GET /api/roles` | get_role  |
| [S3.27](#s3-27) | Quản trị và phân quyền | `POST /api/permissions` | set_permission  |
| [S3.28](#s3-28) | Quản trị và phân quyền | `GET /api/permissions` | get_list_permissions  |
| [S3.29](#s3-29) | Quản trị và phân quyền | `PUT /api/permissions/:id` | edit_permission  |
| [S3.30](#s3-30) | Quản trị và phân quyền | `DELETE /api/permissions/:id` | delete_permission  |
| [S3.34](#s3-34) | Quản trị và phân quyền | `POST /api/role_permissions` | set_role_permissions  |
| [S3.35](#s3-35) | Quản trị và phân quyền | `GET /api/role_permissions/role/:role_id` | get_role_permissions  |
| [S3.36](#s3-36) | Quản trị và phân quyền | `DELETE /api/role_permissions/role/:role_id/permission/:permission_id` | delete_role_permissions  |
| [S4.5](#s4-5) | Cơ sở y tế | `POST /api/branches` | set_branch  |
| [S4.6](#s4-6) | Cơ sở y tế | `GET /api/branches` | get_list_branches  |
| [S4.7](#s4-7) | Cơ sở y tế | `GET /api/branches/:id` | get_branch_detail  |
| [S4.8](#s4-8) | Cơ sở y tế | `PUT /api/branches/:id` | edit_branch  |
| [S4.9](#s4-9) | Cơ sở y tế | `DELETE /api/branches/:id` | delete_branch  |
| [S4.14](#s4-14) | Cơ sở y tế | `POST /api/departments` | set_department  |
| [S4.15](#s4-15) | Cơ sở y tế | `GET /api/departments` | get_list_departments  |
| [S4.16](#s4-16) | Cơ sở y tế | `GET /api/departments/:id` | get_department_detail  |
| [S4.17](#s4-17) | Cơ sở y tế | `PUT /api/departments/:id` | edit_department  |
| [S4.18](#s4-18) | Cơ sở y tế | `DELETE /api/departments/:id` | delete_department  |
| [S4.23](#s4-23) | Cơ sở y tế | `POST /api/rooms` | set_room  |
| [S4.24](#s4-24) | Cơ sở y tế | `GET /api/rooms` | get_list_rooms  |
| [S4.25](#s4-25) | Cơ sở y tế | `GET /api/rooms/:id` | get_room_detail  |
| [S4.26](#s4-26) | Cơ sở y tế | `PUT /api/rooms/:id` | edit_room  |
| [S4.27](#s4-27) | Cơ sở y tế | `DELETE /api/rooms/:id` | delete_room  |
| [S5.5](#s5-5) | Bệnh nhân và bệnh án | `GET /api/doctor/patients` | search_patients · Chưa có test trực tiếp |
| [S5.8](#s5-8) | Bệnh nhân và bệnh án | `POST /api/doctor/patients` | create_patient · Chưa có test trực tiếp |
| [S5.13](#s5-13) | Bệnh nhân và bệnh án | `GET /api/medical_records/classify-questions` | get_medicalrecords_classifyquestions  |
| [S5.16](#s5-16) | Bệnh nhân và bệnh án | `POST /api/medical_records/classify` | set_medicalrecords_classify  |
| [S5.19](#s5-19) | Bệnh nhân và bệnh án | `POST /api/medical_records` | set_medicalrecords_create  |
| [S5.24](#s5-24) | Bệnh nhân và bệnh án | `GET /api/medical_records/all` | get_medicalrecords_all  |
| [S5.27](#s5-27) | Bệnh nhân và bệnh án | `GET /api/medical_records/:id` | get_medicalrecords_id  |
| [S5.30](#s5-30) | Bệnh nhân và bệnh án | `GET /api/medical_records/:id/summary` | get_medicalrecords_summary  |
| [S5.33](#s5-33) | Bệnh nhân và bệnh án | `GET /api/medical_records/patients/:id` | get_history_medicalrecords  |
| [S5.37](#s5-37) | Bệnh nhân và bệnh án | `POST /api/medical_records/:id/accept` | set_accept_medicalrecords  |
| [S5.40](#s5-40) | Bệnh nhân và bệnh án | `PUT /api/medical_records/:id` | credit_medicalrecords  |
| [S5.44](#s5-44) | Bệnh nhân và bệnh án | `GET /api/medical_records/:id/answers` | get_medicalrecords_answers  |
| [S5.47](#s5-47) | Bệnh nhân và bệnh án | `PUT /api/medical_records/:id/answers` | update_medicalrecords_answers  |
| [S5.50](#s5-50) | Bệnh nhân và bệnh án | `DELETE /api/medical_records/:id` | delete_medicalrecords  |
| [S6.5](#s6-5) | UAS7 | `GET /api/uas7-scores/eligibility` | get_uas7scores_eligibility  |
| [S6.9](#s6-9) | UAS7 | `POST /api/uas7-scores` | create_uas7scores  |
| [S6.14](#s6-14) | UAS7 | `GET /api/uas7-scores/patient/:patient_id` | get_uas7scores_patient  |
| [S7.5](#s7-5) | Đơn thuốc và xét nghiệm | `POST /api/prescriptions` | create_prescription  |
| [S7.10](#s7-10) | Đơn thuốc và xét nghiệm | `POST /api/lab-requests` | create_lab_request  |
| [S7.14](#s7-14) | Đơn thuốc và xét nghiệm | `GET /api/lab-results/:record_id` | get_lab_results  |
| [S8.5](#s8-5) | Ảnh và câu trả lời | `POST /api/image-attachments/upload` | upload_image_attachment  |
| [S8.10](#s8-10) | Ảnh và câu trả lời | `GET /api/image-attachments/user/:user_id` | get_image_attachments_user  |
| [S8.14](#s8-14) | Ảnh và câu trả lời | `DELETE /api/image-attachments/:id` | delete_image_attachment  |
| [S8.18](#s8-18) | Ảnh và câu trả lời | `POST /api/answer-images` | set_answer_image  |
| [S8.23](#s8-23) | Ảnh và câu trả lời | `GET /api/answer-images/:answer_id` | get_answer_images  |
| [S8.27](#s8-27) | Ảnh và câu trả lời | `DELETE /api/answer-images/:id` | delete_answer_image  |
| [S9.5](#s9-5) | Theo dõi tổn thương | `POST /api/lesion-episodes` | create_lesion_episode  |
| [S9.9](#s9-9) | Theo dõi tổn thương | `GET /api/lesion-episodes/my` | get_my_lesion_episodes  |
| [S9.12](#s9-12) | Theo dõi tổn thương | `GET /api/lesion-episodes/:id` | get_lesion_episode  |
| [S9.15](#s9-15) | Theo dõi tổn thương | `PATCH /api/lesion-episodes/:id` | edit_lesion_episode  |
| [S9.19](#s9-19) | Theo dõi tổn thương | `DELETE /api/lesion-episodes/:id` | delete_lesion_episode  |
| [S9.23](#s9-23) | Theo dõi tổn thương | `POST /api/lesion-locations` | create_lesion_location  |
| [S9.27](#s9-27) | Theo dõi tổn thương | `GET /api/lesion-locations/episode/:episode_id` | get_lesion_locations_by_episode  |
| [S9.30](#s9-30) | Theo dõi tổn thương | `PATCH /api/lesion-locations/:id` | edit_lesion_location  |
| [S9.34](#s9-34) | Theo dõi tổn thương | `DELETE /api/lesion-locations/:id` | delete_lesion_location  |
| [S9.38](#s9-38) | Theo dõi tổn thương | `POST /api/lesion-photos` | set_lesion_photos  |
| [S9.42](#s9-42) | Theo dõi tổn thương | `GET /api/lesion-photos/location/:location_id` | get_lesion_photos_by_location  |
| [S9.45](#s9-45) | Theo dõi tổn thương | `PATCH /api/lesion-photos/:id/milestone` | edit_lesion_photo_milestone  |
| [S9.49](#s9-49) | Theo dõi tổn thương | `DELETE /api/lesion-photos/:id` | delete_lesion_photo  |
| [S10.5](#s10-5) | Thông báo | `POST /api/notifications/register_token` | set_devtoken  |
| [S10.9](#s10-9) | Thông báo | `GET /api/notifications` | get_notification  |
| [S10.13](#s10-13) | Thông báo | `PUT /api/notifications/:id` | set_read_notification  |
| [S10.17](#s10-17) | Thông báo | `DELETE /api/notifications/:id` | delete_notification  |
| [S11.5](#s11-5) | Mẫu phiếu khám | `POST /api/templates` | set_template  |
| [S11.8](#s11-8) | Mẫu phiếu khám | `GET /api/templates/all` | get_list_templates  |
| [S11.11](#s11-11) | Mẫu phiếu khám | `GET /api/templates/:code_template` | get_template_detail  |
| [S11.14](#s11-14) | Mẫu phiếu khám | `PUT /api/templates/:code_template` | edit_template  |
| [S11.17](#s11-17) | Mẫu phiếu khám | `DELETE /api/templates/:code_template` | delete_template  |
| [S11.21](#s11-21) | Mẫu phiếu khám | `POST /api/templates/:code_template/sections` | set_template_section  |
| [S11.24](#s11-24) | Mẫu phiếu khám | `PUT /api/templates/sections/:id` | edit_template_section  |
| [S11.27](#s11-27) | Mẫu phiếu khám | `DELETE /api/templates/sections/:id` | delete_template_section  |
| [S11.31](#s11-31) | Mẫu phiếu khám | `POST /api/templates/sections/:section_id/questions` | set_template_question  |
| [S11.35](#s11-35) | Mẫu phiếu khám | `PUT /api/templates/questions/:id` | edit_template_question  |
| [S11.39](#s11-39) | Mẫu phiếu khám | `DELETE /api/templates/questions/:id` | delete_template_question  |

<a id="extra"></a>

## Thao tác bổ sung từ bộ test

| Nguồn | Phương thức và đường dẫn | Yêu cầu chính |
|---|---|---|
| W1 RPW | `POST /api/auth/reset-password` | Gửi `phone`, `otp`, `new_password`. OTP đúng trả `1000`, OTP sai, hết hạn hoặc đã dùng trả `9993`. |
| W7 | `PATCH /api/medical_records/:id/status` | Gửi `status`. Ví dụ hủy bệnh án hợp lệ bằng `"cancelled"`. |
| W8 | `GET /api/lesion-episodes/record/:record_id` | Lấy danh sách đợt tổn thương theo hồ sơ. Hồ sơ hợp lệ chưa có đợt trả danh sách rỗng. |
| W9 | `POST /api/image-attachments/upload-multiple` | Gửi nhiều ảnh bằng multipart/form-data, lặp trường `images[]`. |
| W9 ATV | `GET /api/image-attachments/view/:id` | Trả nội dung tệp với HTTP 200 khi được phép xem. |
| W9 AIB | `POST /api/answer-images/bulk` | Gửi `answer_id` và mảng `attachments` gồm các phần tử có `attachment_id`. Mảng rỗng trả `1004`. |
| W9 | `GET /api/uas7-scores/week/:patient_id` | Lấy điểm tuần của bệnh nhân. Tham số truy vấn `start_date` dùng dạng `YYYY-MM-DD`. |

<a id="overview"></a>

## Yêu cầu chung và mô hình dữ liệu

**S1.4 · Yêu cầu tổng quan của đề tài**

- Phát triển hệ thống bao gồm Client (chỉ dành cho lớp IT4788: ứng dụng đa nền tảng), hệ thống Database server, AI server (option) và Service server để xây dựng ứng dụng quản lý khám chữa bệnh chuyên sâu.
- Ứng dụng giải quyết bài toán theo dõi bệnh mề đay/da liễu mạn tính, giúp bệnh nhân tự ghi nhận tình trạng tổn thương da, chấm điểm UAS7 hằng ngày, và hỗ trợ bác sĩ tùy biến mẫu phiếu khám bệnh linh hoạt.


**S1.5 · Yêu cầu tổng quan của đề tài**

- Hệ thống gồm:
- Database: Lưu trữ hồ sơ bệnh án, thông tin người dùng, biểu mẫu động, và dữ liệu cấu trúc tổ chức (Khoa/phòng).
- AI & Service server: Cung cấp API xử lý nghiệp vụ lâm sàng và tích hợp mô hình AI phân tích/nhận diện tổn thương da qua hình ảnh.
- Client (Mobile/Web App): Hiển thị giao diện cho bệnh nhân tự theo dõi bệnh lý và giao diện quản trị cho nhân viên y tế/Admin. Mobile app cho cả bệnh nhân và bác sĩ (dành cho lớp IT4788)
- Web app: chỉ cho bác sĩ dùng
- Push notification: Thực hiện bằng Firebase (FCM) để thông báo nhắc lịch khám, thông báo có kết quả xét nghiệm, đơn thuốc mới.


**S1.6 · Yêu cầu tổng quan của đề tài**

- Phần 1: Người dùng, Phân quyền & Cơ sở vật chất
- Quản lý tài khoản, phân quyền RBAC và tổ chức chi nhánh → khoa → phòng khám.
- Phần 2: Bộ tạo mẫu phiếu khám động (Dynamic Form Builder)
- Cho phép Admin/Bác sĩ thiết kế các bảng câu hỏi linh hoạt theo 4 tầng: Template → Section → Question → Option.
- Phần 3: Hồ sơ bệnh án & Tệp đính kèm
- Quản lý lượt khám, câu trả lời phiếu khám và kho lưu trữ hình ảnh minh họa (Media).


**S1.7 · Yêu cầu tổng quan của đề tài**

- Phần 4: Theo dõi tổn thương da & Thang điểm UAS7
- Ghi nhận các 'đợt tổn thương', chụp ảnh theo mốc tiến triển và đánh giá điểm UAS7 hằng ngày.
- Phần 5: Xét nghiệm & Đơn thuốc
- Quản lý quy trình chỉ định xét nghiệm, trả kết quả và kê đơn thuốc chi tiết.
- Phần 6: AI & Thông báo
- Tích hợp xử lý ảnh AI Predict và hệ thống gửi Push Notification tới thiết bị người dùng. (TUỲ CHỌN). PHẦN CÀI ĐẶT AI PREDICT CÓ BÊN KHÁC LÀM, NHÓM CHỈ VIỆC CALL TÍCH HỢP VÀO


**S1.9 · 2. Yêu cầu chức năng và phi chức năng**

- 2.1. Yêu cầu chức năng
- 2.2. Yêu cầu phi chức năng


**S1.10 · 2. Yêu cầu chức năng và phi chức năng**

- 2.1. Yêu cầu chức năng
- 2.2. Yêu cầu phi chức năng


**S1.11 · 2.1. Yêu cầu chức năng**

- A. Phân hệ Bệnh nhân
- 1. Xác thực và Quản lý tài khoản:
- Đăng ký, đăng nhập bằng số điện thoại/email, hỗ trợ khôi phục mật khẩu (OTP).
- Cập nhật hồ sơ thông tin cá nhân (BHYT, địa chỉ, người thân) và thiết lập cấu hình nhận thông báo (Push Notification/Âm thanh).
- 2. Khai báo Y tế & Quản lý bệnh án cá nhân:
- Tự khởi tạo hồ sơ bệnh án mới dựa trên các mẫu phiếu khám động (Templates) được hệ thống cung cấp.
- Trả lời bảng câu hỏi (Text, Trắc nghiệm, Tải ảnh đính kèm) với logic hiển thị rẽ nhánh thông minh.
- Tra cứu lịch sử bệnh án, xem chi tiết kết quả xét nghiệm và đơn thuốc điện tử (liều dùng, tần suất, hướng dẫn).


**S1.12 · 2.1. Yêu cầu chức năng**

- A. Phân hệ Bệnh nhân
- 3. Theo dõi tổn thương da chuyên sâu (Lesion Tracking):
- Bệnh nhân chủ động ghi nhận các đợt bùng phát tổn thương da (Lesion Episodes) kèm bối cảnh (sau ăn, vận động) và thuốc đã dùng.
- Đánh dấu cụ thể các vị trí tổn thương trên cơ thể (Mặt, Tay, Đùi...).
- Chụp ảnh theo dõi tiến triển 3 giai đoạn: Khởi phát (Start) - Đỉnh điểm (Peak) - Hồi phục (Normal).
- Đánh giá và lưu trữ các điểm số lâm sàng: Mức độ ngứa, mức độ đau, mức độ rát và đếm số lượng sẩn phù.
- 4. Đánh giá thang điểm UAS7:
- Chấm điểm UAS7 (Urticaria Activity Score) hằng ngày bao gồm: Điểm mức độ ngứa (HSS7) và Điểm số mảng sẩn (ISS7) để theo dõi mức độ hoạt động của bệnh mề đay.


**S1.13 · 2.1. Yêu cầu chức năng**

- B. Phân hệ Web/App Bác sĩ & Nhân viên y tế
- 1. Khám và Điều trị (Clinical Tasks):
- Tìm kiếm bệnh nhân, xem lịch sử khám và tiếp nhận xử lý hồ sơ bệnh án (đang chờ - pending).
- Đánh giá các câu trả lời, xem hình ảnh tổn thương da của bệnh nhân tải lên và ghi chú chỉ dẫn y tế.
- 2. Chỉ định Xét nghiệm & Kê đơn thuốc:
- Tạo yêu cầu xét nghiệm (Lab Requests) gồm nhiều hạng mục (IgE, Công thức máu...) và nhập kết quả xét nghiệm trả về.
- Kê đơn thuốc chi tiết (Prescriptions): Thêm danh sách thuốc, liều dùng, tần suất và thời gian điều trị.


**S1.14 · 2.1. Yêu cầu chức năng**

- C. Phân hệ Web Admin - Quản trị hệ thống
- 1. Bộ tạo mẫu phiếu khám động (Dynamic Form Builder):
- Cung cấp công cụ xây dựng các biểu mẫu y tế linh hoạt theo mô hình 4 tầng: Template (Mẫu) → Section (Phần) → Question (Câu hỏi) → Option (Lựa chọn).
- Hỗ trợ nhiều định dạng: Text, Number, Radio, Checkbox, Image Upload, v.v..
- Thiết lập logic rẽ nhánh điều kiện: Hiển thị câu hỏi con dựa vào câu trả lời của câu hỏi cha.
- 2. Quản trị Cơ sở hạ tầng (Facilities):
- Tạo và quản lý sơ đồ tổ chức đa cấp: Chi nhánh (Branches) → Khoa/Phòng ban (Departments) → Phòng khám chức năng (Rooms).


**S1.15 · 2.1. Yêu cầu chức năng**

- C. Phân hệ Web Admin - Quản trị hệ thống
- 3. Quản trị Người dùng & Phân quyền (RBAC):
- Quản lý danh sách toàn bộ tài khoản (Bệnh nhân, Bác sĩ, Nhân viên) và gán vị trí công tác (Khoa/Phòng).
- Phân quyền linh hoạt nhiều cấp (Giám đốc, Trưởng khoa, Bác sĩ, Điều dưỡng...).
- Cấu hình quyền truy cập (Permissions) tới tận từng API Endpoints riêng biệt.


**S1.16 · 2.1. Yêu cầu chức năng**

- D. Phân hệ Lõi Phân tích (AI Engine):
- CHỨC NĂNG NÀY DO BÊN KHÁC LÀM
- Tích hợp AI dự đoán (AI Predict): Tự động phân tích hình ảnh vùng da tổn thương do bệnh nhân tải lên.
- Trích xuất dữ liệu tự động: Đếm số lượng nốt sẩn/mảng mề đay (hives count) và tính toán chỉ số AUAS cục bộ để hỗ trợ bác sĩ chẩn đoán.


**S1.17 · 2. Yêu cầu chức năng và phi chức năng**

- 2.1. Yêu cầu chức năng
- 2.2. Yêu cầu phi chức năng


**S1.18 · 2.2. Yêu cầu phi chức năng**

- 1. Yêu cầu về Hiệu năng (Performance & Responsiveness)
- CHỨC NĂNG VỀ AI SẼ ĐƯỢC BÊN KHÁC LÀM
- Tốc độ xử lý lõi AI (AI Engine): Luồng phân tích hình ảnh tổn thương da (đếm nốt sẩn, tính chỉ số AUAS cục bộ) phải được tối ưu hóa. Thời gian từ lúc người dùng tải ảnh lên đến khi trả về kết quả AI phân tích không được vượt quá 3 - 5 giây để đảm bảo trải nghiệm khai báo bệnh án mượt mà.
- Độ trễ API (API Latency): Các truy vấn tải cấu trúc biểu mẫu động (Dynamic Forms đa tầng) và lưu trữ câu trả lời (Answers) phải phản hồi cực nhanh dưới 500ms.
- Xử lý đa phương tiện (Media Storage): Cấu trúc backend phải hỗ trợ cơ chế upload mẻ (batch upload tối đa 10 ảnh cùng lúc) lên kho lưu trữ MinIO, xử lý đồng thời luồng dữ liệu hình ảnh độ phân giải cao một cách ổn định.


**S1.19 · 2.2. Yêu cầu phi chức năng**

- 2. Yêu cầu về Tính sẵn sàng và Độ tin cậy (Availability & Reliability)
- Hoạt động 24/7: Hệ thống phải đảm bảo thời gian hoạt động (Uptime) tối thiểu 99.9%. Bệnh nhân cần truy cập liên tục hằng ngày để chấm điểm UAS7 và nhận thông báo nhắc nhở (nhắc lịch khám, uống thuốc) qua FCM.
- Toàn vẹn dữ liệu lâm sàng: Mọi giao dịch ghi nhận điểm số hằng ngày phải có ràng buộc toàn vẹn tuyệt đối (Ví dụ: UNIQUE key patient_id và score_date trong bảng uas7_scores để chặn lỗi người dùng submit nhiều lần trong một ngày).
- Lưu trữ cache: Ứng dụng client cần có khả năng lưu tạm (cache) các bảng câu hỏi nội bộ (Templates) để đề phòng trường hợp rớt mạng, bệnh nhân vẫn có thể xem lại lịch sử trả lời.


**S1.20 · 2.2. Yêu cầu phi chức năng**

- 3. Yêu cầu về Tính bảo mật (Security)
- Xác thực & Vô hiệu hóa Token: Tuân thủ chuẩn bảo mật JWT (Bearer Token). Đặc biệt, hệ thống trang bị cơ chế token_blacklist - lập tức đưa Access Token vào danh sách đen ngay khi người dùng đăng xuất hoặc đổi mật khẩu để vô hiệu hóa hoàn toàn truy cập trái phép.
- Bảo mật phân quyền động (Dynamic RBAC): Hệ thống không hard-code phân quyền. Bảng permissions_endpoints sẽ kiểm soát chặt chẽ vai trò (Role) nào được phép gọi API (Endpoint) nào. Tự động từ chối (403 Forbidden) nếu truy cập sai thẩm quyền.
- Quyền riêng tư Y tế (Medical Privacy): Hình ảnh vùng da tổn thương và hồ sơ bệnh án là dữ liệu nhạy cảm. Hệ thống đảm bảo bác sĩ chỉ xem được hồ sơ khi được gán quyền (assigned_doctor_id), và người dùng tuyệt đối không truy cập chéo dữ liệu của nhau. Mọi dữ liệu giao tiếp phải mã hóa qua HTTPS (TLS/SSL).


**S1.21 · 2.2. Yêu cầu phi chức năng**

- 4. Yêu cầu về Trải nghiệm Người dùng (Usability / UI-UX)
- PHẦN MOBILE DO LỚP IT4788 LÀM
- Giao diện thân thiện theo dõi bệnh lý mạn tính: Người mắc bệnh mề đay cần thao tác chụp ảnh và chấm điểm hằng ngày. Giao diện (Mobile App) phải tập trung thiết kế nút bấm lớn, flow rõ ràng, hiển thị cảnh báo lỗi (validate) ngay tại client trước khi đẩy lên server để tiết kiệm thời gian.
- Tương tác động mượt mà: Bộ tạo form (Dynamic Forms) phải xử lý mượt mà logic rẽ nhánh. Khi bệnh nhân chọn một Option cụ thể, câu hỏi phụ (child question) hoặc module "Tải ảnh lên" phải lập tức hiển thị mà không cần tải lại trang.
- Nhắc nhở qua Push Notification: Bệnh nhân phải nhận được thông báo đẩy (Firebase Cloud Messaging) trực tiếp và ngay lập tức khi bác sĩ cập nhật đơn thuốc hay có kết quả xét nghiệm mới.


**S1.22 · 2.2. Yêu cầu phi chức năng**

- 5. Yêu cầu về Kiến trúc và Khả năng Mở rộng (Maintainability & Scalability)
- Tách biệt hệ thống (Decoupling): Lõi xử lý trí tuệ nhân tạo (AI Predict Engine) phải được triển khai như một Service độc lập (Standalone Service) tách rời khỏi API Backend lõi. Tránh việc server bị sập khi có lượng lớn người dùng cùng xử lý ảnh trong khung giờ cao điểm.
- Kiến trúc Đa chi nhánh (Multi-branch Topology): Sơ đồ tổ chức cơ sở vật lý (Branches → Departments → Rooms) được chuẩn hóa 1-N. Cho phép triển khai mở rộng cho chuỗi phòng khám mà không phá vỡ cấu trúc code.
- Mở rộng chuyên khoa linh hoạt: Khối dữ liệu Bộ tạo biểu mẫu (Template → Section → Question → Option) được thiết kế trừu tượng hoàn toàn. Bệnh viện có thể mở rộng ứng dụng khám cho chuyên khoa khác (Hô hấp, Tiêu hóa...) chỉ bằng cách thiết lập cấu hình trên Admin Dashboard, không cần lập trình lại App.


**S1.24 · 3. Cơ sở dữ liệu**

- Tổng quan hệ thống (link)
- Quy mô hệ thống: Cơ sở dữ liệu được thiết kế với tổng cộng 29 bảng, chia thành 7 nhóm chức năng chuyên biệt, phục vụ bài toán quản lý y tế và da liễu mạn tính.
- Đặc trưng thiết kế: Không sử dụng các quan hệ 1-1 cứng nhắc mà tối ưu hoàn toàn bằng quan hệ 1-N và giải quyết các quan hệ Nhiều - Nhiều (N-N) thông qua các bảng trung gian.
- 3 Mô hình Cây phân cấp cốt lõi:
- Tổ chức: Chi nhánh → Khoa/Phòng ban → Phòng khám → Người dùng.
- Biểu mẫu: Mẫu phiếu (Template) → Phần (Section) → Câu hỏi (Question) → Lựa chọn (Option).
- Tổn thương da: Bệnh án → Đợt bùng phát → Vị trí → Ảnh chụp tiến triển.


**S1.25 · 3. Cơ sở dữ liệu**

- 3.1 Nhóm Người dùng, Phân quyền & Hạ tầng cơ sở
- Tài khoản & Hồ sơ (Subtype Design): Thiết kế phân rã với bảng trung tâm users (lưu định danh, mật khẩu). Từ đây chia thành 2 bảng subtype:
- staffs: Dành cho nhân viên/bác sĩ, lưu thông tin công tác, liên kết trực tiếp tới role_id, branch_id, department_id, room_id.
- patients: Dành cho người bệnh, lưu thông tin nhân khẩu học chuyên sâu (Năm sinh, dân tộc, địa chỉ 3 cấp), thông tin BHYT và ngày điều trị ngoại trú.
- Hạ tầng y tế (Topology): Quan hệ 1-N chặt chẽ: branches (Chi nhánh) chứa departments (Khoa), Khoa chứa rooms (Phòng khám).
- Bảo mật & Phân quyền động (RBAC):
- Cấu trúc quyền hạn đa tầng qua roles, permissions và role_permissions.
- Kiểm soát bảo mật tới tận API qua bảng bổ sung api_endpoints và bảng nối permissions_endpoints.
- Quản lý phiên làm việc qua token_blacklist và user_fcm_tokens.


**S1.26 · 3. Cơ sở dữ liệu**

- 3.2 Nhóm Bộ tạo mẫu phiếu khám động (Form Builder)
- Thiết kế dữ liệu lưu trữ biểu mẫu linh hoạt,
- Mô hình 4 tầng (1-N liên tiếp): Bảng templates là gốc, chứa nhiều template_sections. Mỗi phần chứa nhiều questions. Các câu trắc nghiệm sẽ tham chiếu tới question_options.
- Xử lý logic rẽ nhánh (Conditional Logic):
- Bảng questions có cơ chế tự tham chiếu (Self-referencing) qua parent_question_id để tạo cây câu hỏi cha-con.
- Điều kiện hiển thị được lưu trữ linh hoạt dưới định dạng JSON trong cột show_if_answer và condition_rules.
- Linh hoạt loại câu hỏi: Cột type_question (enum) hỗ trợ Text, Number, Date, Radio, Image Upload....


**S1.27 · 3. Cơ sở dữ liệu**

- 3.3 Nhóm Hồ sơ bệnh án & Kho Media trung tâm
- Hồ sơ bệnh án (medical_records): Là bảng giao diện trung tâm của nghiệp vụ lâm sàng, tham chiếu tới bệnh nhân (patient_id), bác sĩ phụ trách (assigned_doctor_id) và mẫu phiếu khám (template_id).
- Dữ liệu lâm sàng (answers):
- Lưu câu trả lời tương ứng với question_id.
- Có ràng buộc UNIQUE(medical_record_id, question_id) để đảm bảo mỗi câu hỏi chỉ có 1 câu trả lời duy nhất cho 1 hồ sơ.
- Tối ưu lưu trữ Media (media_attachments): Thiết kế thành kho lưu trữ tập trung (chứa URL, định dạng). Liên kết N-N với câu trả lời thông qua bảng trung gian answer_images để tái sử dụng ảnh, tránh phình to CSDL.


**S1.28 · 3. Cơ sở dữ liệu**

- 3.4 Nhóm Theo dõi tổn thương da & UAS7 (Nghiệp vụ cốt lõi)
- Tracking tổn thương 3 cấp (Lesion Tracking):
- Cấp 1: lesion_episodes lưu đợt bùng phát (thời điểm, thẻ bối cảnh dạng JSON, thuốc đã dùng).
- Cấp 2: lesion_locations chỉ định chi tiết các vị trí trên cơ thể (Mặt, Tay...).
- Cấp 3: lesion_photos lưu ảnh chụp tại 3 mốc (khởi phát/đỉnh điểm/hồi phục). Chứa các cột điểm lâm sàng: itch_score, pain_score, hives_count và local_auas.
- Ghi nhận điểm UAS7 (uas7_scores): Lưu điểm số sẩn (ISS7) và điểm ngứa (HSS7) hằng ngày. Ràng buộc UNIQUE(patient_id, score_date) đảm bảo không bị ghi trùng lặp trong 1 ngày.


**S1.29 · 3. Cơ sở dữ liệu**

- 3.5 Nhóm Cận lâm sàng, Kê đơn & Thông báo
- Quy trình Xét nghiệm (3 tầng): Bảng lab_requests (Yêu cầu chung) → lab_request_items (Mục xét nghiệm chi tiết) → lab_results (Kết quả trả về).
- Đơn thuốc (2 tầng): Bảng prescriptions (Lưu thông tin bác sĩ, ghi chú) là cha của prescription_items (Lưu tên thuốc, liều dùng, tần suất, thời gian).
- Hệ thống Thông báo: Bảng notifications lưu lịch sử push notification, kết hợp với bảng user_notification_settings (Bật/tắt thông báo lịch hẹn, xét nghiệm, âm thanh riêng) để cá nhân hóa trải nghiệm.


**S1.30 · 3. Cơ sở dữ liệu**

- 3.6 Các Quy tắc Ràng buộc & Toàn vẹn Dữ liệu
- Xử lý xóa dữ liệu (ON DELETE CASCADE): Được áp dụng cho các dữ liệu phụ thuộc hoàn toàn. Ví dụ: Xóa một mẫu phiếu khám (templates) sẽ tự động xóa sạch các section và câu hỏi bên trong. Xóa tài khoản sẽ xóa token bị blacklist.
- Lưu vết lịch sử (ON DELETE SET NULL): Áp dụng cho các dữ liệu cần lưu hồ sơ vĩnh viễn. Ví dụ: Nếu một bác sĩ nghỉ việc (bị xóa khỏi bảng users/staffs), ID người tạo trong bảng medical_records sẽ chuyển thành NULL, đảm bảo bệnh án của bệnh nhân không bị mất.
- Bảo vệ dữ liệu (RESTRICT): Hệ thống chặn việc xóa một chi nhánh/phòng ban nếu vẫn còn nhân viên (staffs) đang được phân công tại đó.


## Tài khoản và phiên

<a id="s2-5"></a>

### POST /api/auth/signup

**S2.5 · signup**

**SGN01.** Khi tạo thành công, trả `code` bằng `"1000"`. [Bảng trường gốc](api-tables/S2-5.png) chỉ dùng để tra cứu các trường còn lại.

- (Bản cập nhật 17/10 chỉnh sửa lỗi typo)


**S2.6 · Mô tả signup**

- API thực hiện việc tạo mới tài khoản bệnh nhân vào hệ thống DrMayDay. Dữ liệu được lưu vào bảng users và thông tin chuyên sâu lưu vào bảng con patients.
- Request dạng POST (/api/auth/signup).
- Tham số (Input): full_name, phone, password, year_of_birth, gender.
- Kết quả đầu ra: Nếu đăng ký thành công thì nhận thông báo thành công và trả về thông tin dữ liệu người dùng. Sẽ báo lỗi nếu thiếu tham số hoặc trùng lặp số điện thoại.


**S2.7 · Các test case cho signup(Update 10/11/2026)**

- Người dùng nhập đầy đủ thông tin hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK, ứng dụng chuyển sang màn hình Đăng nhập.
- Người dùng bỏ trống các trường bắt buộc (full_name, phone, password).
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.
- Người dùng đăng ký bằng số điện thoại đã tồn tại.
- Kết quả mong đợi: Mã lỗi 9996 | User existed.


<a id="s2-9"></a>

### POST /api/auth/login

**S2.9 · login (bản edit 06/12/2026)**

![Bảng S2.9 · login (bản edit 06/12/2026)](api-tables/S2-9.png)



**S2.10 · Mô tả login(Bản update 06/12 thêm mô tả về refresh_token)**

- API thực hiện kiểm tra trạng thái tài khoản, xác thực mật khẩu và khởi tạo phiên làm việc mới.
- Request dạng POST (/api/auth/login).
- Tham số (Input): phone, password.
- Trả `data.token` và `data.user_info` theo bảng đăng nhập đầu tài liệu.
- LGN15 yêu cầu cả hai lần gọi `GET /api/profile` bằng hai token liên tiếp đều trả `1000`.


**S2.11 · Các test case cho login(Update 10/11/2026)**

- Người dùng truyền đúng số điện thoại và mật khẩu.
- Kết quả mong đợi: Mã 1000 | OK. Trả về `data.token` và `data.user_info`.
- Người dùng nhập sai định dạng số điện thoại (Ví dụ: chứa chữ cái).
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid.
- Người dùng nhập sai mật khẩu.
- Kết quả mong đợi: Mã lỗi 9995 | User is not validated.
- Số điện thoại chưa được đăng ký trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s2-12"></a>

### POST /api/auth/refresh-token

> Chưa có test trực tiếp trong W1–W10. Nội dung dưới đây theo slide.

**S2.12 · refresh_token (bản thêm mới 06/12/2026)**

Bảng ảnh S2.12 lặp lại đăng nhập. Dùng mô tả S2.13–15 cho yêu cầu làm mới.



**S2.13 · Mô tả refresh_token (Bản thêm mới 06/12)**

- API cho phép Client xin cấp lại access_token mới khi access_token cũ hết hạn mà người dùng không cần đăng nhập lại.
- Request dạng POST (/api/auth/refresh-token).
- Tham số (Input): refresh_token.
- Kiểm tra hạn dùng và trạng thái thu hồi của phiên gắn với refresh_token. Phiên khác đăng nhập không làm mất hiệu lực phiên này.


**S2.14 · Các test case cho refresh_token (Bản thêm mới 06/12)**

- Client gửi refresh_token hợp lệ và đang còn hạn.
- Kết quả mong đợi: Mã 1000 | OK. Trả về access_token mới kèm thời hạn expired.
- Client gửi request nhưng bỏ trống trường refresh_token.
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.
- refresh_token sai định dạng, bị giả mạo hoặc đã hết hạn.


**S2.15 · Các test case cho refresh_token (Bản thêm mới 06/12)**

- Kết quả mong đợi: Mã lỗi 9998 | Token is invalid. Client xóa phiên cục bộ và chuyển về màn hình Đăng nhập.
- refresh_token đã bị thu hồi khi đăng xuất phiên tương ứng.
- Kết quả mong đợi: Mã lỗi 9998 | Token is invalid. Client yêu cầu đăng nhập lại cho phiên đã bị thu hồi.


<a id="s2-16"></a>

### POST /api/auth/logout

**S2.16 · logout**

![Bảng S2.16 · logout](api-tables/S2-16.png)



**S2.17 · Mô tả logout (Bản edit 06/12 thêm cơ chế thu hồi/xóa refresh_token)**

- API thực hiện việc kết thúc phiên làm việc của người dùng trên thiết bị hiện tại.
- Request dạng POST (/api/auth/logout).
- Tham số (Input): Access Token gửi qua Header.
- Kết quả đầu ra: Nhận thông báo "OK". Hệ thống sẽ xóa liên kết thiết bị nhận thông báo đẩy (bảng user_fcm_tokens). Phía Client tự động xóa cache chứa JWT token và chuyển về màn hình đăng nhập.
- Hệ thống đồng thời thu hồi/xóa refresh_token hiện tại trong DB và xóa liên kết thiết bị nhận thông báo đẩy, đảm bảo không thể dùng token cũ để xin cấp lại access_token.


- LGO01–04 yêu cầu logout thành công trả `data: {}`. Token đã đăng xuất gọi profile hoặc logout lần nữa nhận `9998`. Token của phiên còn lại vẫn đọc được profile với mã `1000`.

**S2.18 · Các test case cho logout**

- (Update 10/11/2026)
- Người dùng nhấn đăng xuất khi đang có phiên đăng nhập hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK.
- Người dùng gửi yêu cầu nhưng token bị giả mạo hoặc đã hết hạn.
- Kết quả mong đợi: Mã lỗi 9998 | Token is invalid. Ứng dụng client vẫn tự động dọn sạch dữ liệu phiên cục bộ.


<a id="s2-20"></a>

### POST /api/auth/forgot-password

**S2.20 · forgot-password**

![Bảng S2.20 · forgot-password](api-tables/S2-20.png)



**S2.21 · Mô tả forgot-password**

- API thực hiện việc yêu cầu cấp mã khôi phục tài khoản khi người dùng quên mật khẩu. Hệ thống sẽ tạo mã xác thực và lưu vào cột reset_token (bảng users).
- Request dạng POST (/api/auth/forgot-password).
- Tham số (Input): phone.
- Kết quả đầu ra: Hệ thống báo gửi mã thành công để người dùng tiến hành bước tiếp theo.


**S2.22 · Các test case cho forgot-password(Update 10/11/2026)**

- Yêu cầu khôi phục cho số điện thoại hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK.
- Yêu cầu khôi phục cho số điện thoại không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s2-23"></a>

### POST /api/auth/change-password

**S2.23 · change-password**

![Bảng S2.23 · change-password](api-tables/S2-23.png)



**S2.24 · Mô tả change-password**

- API thực hiện việc cập nhật chuỗi mã hóa mật khẩu mới (password_hash) vào bảng users khi người dùng đang trong phiên đăng nhập hợp lệ.
- Request dạng POST (/api/auth/change-password).
- Tham số (Input): old_password, new_password, confirm_password (Header cần có Authorization Bearer Token).
- Kết quả đầu ra: Nhận thông báo "OK" và hệ thống ghi nhận mật khẩu mới.


**S2.25 · Các test case cho change-password(Update 10/11/2026)**

- Thay đổi mật khẩu với các thông tin hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK.
- Người dùng nhập mật khẩu cũ không chính xác.
- Kết quả mong đợi: Mã lỗi 9995 | User is not validated.
- Người dùng nhập mật khẩu xác nhận không khớp với mật khẩu mới.
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid.


<a id="s2-27"></a>

### POST /api/auth/create-staff

**S2.27 · create-staff (Bản chỉnh sửa 17/10 sửa lỗi typo)**

**CST01.** Khi tạo thành công, trả `code` bằng `"1000"`. [Bảng trường gốc](api-tables/S2-27.png) chỉ dùng để tra cứu các trường còn lại.



**S2.28 · Mô tả create-staff**

- API nội bộ dành cho Admin để tạo tài khoản bác sĩ/nhân viên y tế. Dữ liệu được lưu đồng thời vào bảng users và bảng con staffs (gắn chặt với sơ đồ chi nhánh/khoa/phòng).
- Request dạng POST (/api/auth/create-staff).
- Tham số (Input): full_name, phone, password, role_id, branch_id, department_id, room_id.


**S2.29 · Các test case cho create-staff**

- (Update 10/11/2026)
- Tạo tài khoản nhân viên hợp lệ với quyền Admin.
- Kết quả mong đợi: Mã 1000 | OK.
- Người thực hiện API không có quyền truy cập (Không phải Admin).
- Kết quả mong đợi: Mã lỗi 1009 | Not access.
- CST20. Nếu ID phòng hợp lệ về định dạng nhưng không tồn tại, trả `9992`.
- CST16 và CST22. ID không dương hoặc phòng không thuộc khoa đã chọn.
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid.
- Truyền thiếu trường thông tin (VD: thiếu branch_id).
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.


<a id="s2-31"></a>

### GET /api/profile

**S2.31 · GET profile Bản chỉnh sửa 17/10 sửa lỗi typo**

![Bảng S2.31 · GET profile Bản chỉnh sửa 17/10 sửa lỗi typo](api-tables/S2-31.png)



**S2.32 · Mô tả GET profile**

- API thực hiện việc truy xuất thông tin hồ sơ chi tiết của bệnh nhân đang đăng nhập. Dữ liệu được kết hợp (JOIN) từ bảng gốc users và bảng chi tiết patients.
- Request dạng GET (/api/profile).
- Tham số (Input): Access Token gửi qua Header.
- Kết quả đầu ra: Trả về toàn bộ dữ liệu hồ sơ cá nhân của bệnh nhân (Bao gồm thông tin liên hệ, nhân khẩu học và bảo hiểm y tế).


**S2.33 · Các test case cho GET profile**

- (Update 10/11/2026)
- Bệnh nhân truyền JWT Token hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Toàn bộ hồ sơ cá nhân được render lên màn hình.
- Người dùng không gửi token hoặc token đã bị giả mạo/hết hạn.
- Kết quả mong đợi: Mã lỗi 9998 | Token is invalid.


<a id="s2-34"></a>

### PUT /api/profile

**S2.34 · PUT profile (input) (Bản chỉnh sửa 17/10 sửa lỗi typo)**

![Bảng S2.34 · PUT profile (input) (Bản chỉnh sửa 17/10 sửa lỗi typo)](api-tables/S2-34.png)



**S2.35 · PUT profile (output) Bản chỉnh sửa 17/10 sửa lỗi typo**

![Bảng S2.35 · PUT profile (output) Bản chỉnh sửa 17/10 sửa lỗi typo](api-tables/S2-35.png)



**S2.36 · Mô tả PUT profile**

- API cho phép bệnh nhân chủ động cập nhật các thông tin nhân khẩu học (Năm sinh, Giới tính, Nghề nghiệp, Dân tộc), địa chỉ liên hệ và thông tin Bảo hiểm y tế.
- Request dạng PUT (/api/profile).
- Tham số (Input): Dữ liệu cá nhân (Chỉ nhận các trường hợp lệ thuộc bảng users và patients).
- Kết quả đầu ra: Trả về object Profile của bệnh nhân với thông tin vừa được cập nhật mới nhất.


**S2.37 · Các test case cho PUT profile(Update 10/11/2026)**

- Bệnh nhân chỉnh sửa các trường thông tin và nhấn lưu hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Database cập nhật thành công và giao diện tải lại dữ liệu.
- Bệnh nhân gửi thiếu các parameter bắt buộc.
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.
- Bệnh nhân nhập sai định dạng kiểu dữ liệu (VD: string vào trường int).
- Kết quả mong đợi: Mã lỗi 1003 | Parameter type is invalid.


## Quản trị và phân quyền

<a id="s3-5"></a>

### GET /api/admin/users

**S3.5 · get_list_users (admin02)**

![Bảng S3.5 · get_list_users (admin02)](api-tables/S3-5.png)

- (Bản chỉnh sửa 17/10 sửa lỗi typo)


**S3.6 · Mô tả get_list_users**

- Bộ API dùng cho Admin truy xuất danh sách toàn bộ người dùng trong hệ thống (bệnh nhân, bác sĩ, nhân viên) và xem chi tiết một hồ sơ cụ thể.
- Request dạng GET (/api/admin/users và /api/admin/users/:id). Với danh sách, có thể dùng `page`, `limit`, `role_id` và `keyword` (tối đa 100 ký tự). Từ khóa khớp một phần tên (có hoặc không dấu) hoặc một phần số điện thoại; số lượng và phân trang tính sau khi áp dụng bộ lọc trên danh sách được phép xem.
- Kết quả đầu ra: Trả về mảng dữ liệu người dùng (dành cho list) hoặc object chi tiết (dành cho detail). Dữ liệu được kết hợp từ bảng users, patients và staffs.


**S3.7 · Các test case cho get_list_users(Bản cập nhật 12/11)**

- Admin gọi API với token hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về danh sách/chi tiết người dùng kèm metadata phân trang.
- Admin truy vấn một user :id không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.
- Tài khoản gọi API không có quyền Quản trị (Admin).
- Kết quả mong đợi: Mã lỗi 1009 | Not access. Ứng dụng client hiển thị popup từ chối truy cập.


<a id="s3-8"></a>

### GET /api/admin/users/:id

**S3.8 · get_user_details (admin03)**

![Bảng S3.8 · get_user_details (admin03)](api-tables/S3-8.png)

- (Bản chỉnh sửa 17/10 sửa lỗi typo)


**S3.9 · Mô tả get_user_details**

- Bộ API dùng cho Admin truy xuất danh sách toàn bộ người dùng trong hệ thống (bệnh nhân, bác sĩ, nhân viên) và xem chi tiết một hồ sơ cụ thể.
- Request dạng GET (/api/admin/users và /api/admin/users/:id).
- Kết quả đầu ra: Trả về mảng dữ liệu người dùng (dành cho list) hoặc object chi tiết (dành cho detail). Dữ liệu được kết hợp từ bảng users, patients và staffs.


**S3.10 · Các test case cho get_user_details(Bản cập nhật 12/11)**

- Admin gọi API với token hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về chi tiết hồ sơ người dùng.
- Admin truy vấn một user :id không tồn tại trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.
- Tài khoản gọi API không có quyền Quản trị (Admin).
- Kết quả mong đợi: Mã lỗi 1009 | Not access.


<a id="s3-12"></a>

### POST /api/admin/users

**S3.12 · create_user (admin01)**

![Bảng S3.12 · create_user (admin01)](api-tables/S3-12.png)

- (Bản chỉnh sửa 17/10 sửa lỗi typo)


<a id="s3-13"></a>

### PUT /api/admin/users/:id

**S3.13 · edit_user (admin04)**

![Bảng S3.13 · edit_user (admin04)](api-tables/S3-13.png)

- (Bản chỉnh sửa 17/10 sửa lỗi typo)


<a id="s3-14"></a>

### DELETE /api/admin/users/:id

**S3.14 · delete_user (admin05)**

![Bảng S3.14 · delete_user (admin05)](api-tables/S3-14.png)



**S3.15 · Mô tả create_user, edit_user, delete_user**

- Nhóm API thực hiện các thao tác Thêm (POST), Sửa (PUT), Xóa (DELETE) người dùng trực tiếp từ Dashboard Admin.
- Thao tác Xóa (DELETE /api/admin/users/:id): Theo thiết kế CSDL, việc xóa user sẽ trigger ON DELETE CASCADE xóa luôn các mã thiết bị FCM (user_fcm_tokens). Tuy nhiên, đối với lịch sử bệnh án (medical_records), cột created_by sẽ được SET NULL để giữ nguyên dữ liệu y tế.


**S3.16 · Các test case cho create_user, edit_user, delete_user (Bản cập nhật 12/11)**

- Admin xóa một bác sĩ đang có lịch sử kê đơn hoặc tạo bệnh án.
- Kết quả mong đợi: Mã 1000 | OK. Bác sĩ bị xóa khỏi bảng users, nhưng hồ sơ bệnh án vẫn được giữ lại với created_by = NULL (Đúng chuẩn thiết kế DB).
- Admin tạo mới một user nhưng bị trùng số điện thoại.
- Kết quả mong đợi: Mã lỗi 9996 | User existed.
- Admin gửi request sửa thông tin nhưng truyền sai định dạng dữ liệu (VD: truyền chuỗi chữ cái vào trường năm sinh).
- Kết quả mong đợi: Mã lỗi 1003 | Parameter type is invalid.


<a id="s3-18"></a>

### PUT /api/admin/users/:id/assign

> Chưa có test trực tiếp trong W1–W10. Nội dung dưới đây theo slide.

**S3.18 · assign_user (admin06)**

![Bảng S3.18 · assign_user (admin06)](api-tables/S3-18.png)



**S3.19 · Mô tả assign_user**

- API thực hiện việc điều chuyển, phân công công tác cho nhân viên y tế vào hệ thống hạ tầng của bệnh viện.
- Request dạng PUT (/api/admin/users/:id/assign).
- Tham số (Input): branch_id, department_id, room_id. Các ID này được cập nhật trực tiếp vào bảng staffs.
- Kết quả đầu ra: Trả về thông tin nhân viên cùng vị trí công tác mới nhất.


**S3.20 · Các test case cho assign_user (Bản cập nhật 12/11)**

- Admin phân công bác sĩ vào một phòng khám hợp lệ thuộc một khoa.
- Kết quả mong đợi: Mã 1000 | OK. Bảng staffs được cập nhật thành công.
- Admin gán room_id không trực thuộc department_id đó hoặc ID không tồn tại.
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid.


<a id="s3-22"></a>

### POST /api/roles

**S3.22 · set_role (role01)**

![Bảng S3.22 · set_role (role01)](api-tables/S3-22.png)



<a id="s3-23"></a>

### GET /api/roles

**S3.23 · get_role (role02)**

![Bảng S3.23 · get_role (role02)](api-tables/S3-23.png)



**S3.24 · Mô tả set_role, get_role**

- Bộ API định nghĩa các Vai trò trong hệ thống (như Giám đốc, Bác sĩ, Điều dưỡng...). Bảng roles hỗ trợ cấu trúc cây phân cấp thông qua cột tự tham chiếu parent_role_id.
- Request dạng POST và GET tại endpoint /api/roles.
- Kết quả đầu ra: Cho phép Admin xem cấu trúc cây tổ chức và tạo thêm vai trò mới một cách linh hoạt mà không cần sửa code.


**S3.25 · Các test case cho set_role, get_role(Bản cập nhật 12/11)**

- Admin tạo một vai trò mới (Ví dụ: Thực tập sinh) và gán parent_role_id là Bác sĩ.
- Kết quả mong đợi: Mã 1000 | OK. Role mới được lưu vào hệ thống.
- Admin tạo một vai trò mới nhưng bị trùng tên (name) với vai trò đã có.
- Kết quả mong đợi: Mã lỗi 9996 | User existed.


<a id="s3-27"></a>

### POST /api/permissions

**S3.27 · set_permission (perm01)**

![Bảng S3.27 · set_permission (perm01)](api-tables/S3-27.png)



<a id="s3-28"></a>

### GET /api/permissions

**S3.28 · get_list_permissions (perm02)**

![Bảng S3.28 · get_list_permissions (perm02)](api-tables/S3-28.png)



<a id="s3-29"></a>

### PUT /api/permissions/:id

**S3.29 · edit_permission (perm03)**

![Bảng S3.29 · edit_permission (perm03)](api-tables/S3-29.png)



<a id="s3-30"></a>

### DELETE /api/permissions/:id

**S3.30 · delete_permission (perm04)**

![Bảng S3.30 · delete_permission (perm04)](api-tables/S3-30.png)



**S3.31 · Mô tả perm01, perm02, perm03, perm04**

- Bộ 4 APIs hỗ trợ Create (POST), Read (GET), Update (PUT), Delete (DELETE) cho bảng permissions. Lưu trữ danh sách các quyền thao tác cụ thể (Ví dụ: manage_users, view_medical_records).
- Endpoint gốc: /api/permissions.


**S3.32 · Các test case cho perm01 - perm04 (Bản cập nhật 12/11)**

- Admin xóa một quyền (DELETE).
- Kết quả mong đợi: Mã 1000 | OK. Do thiết lập ON DELETE CASCADE ở bảng role_permissions, mọi vai trò đang sở hữu quyền này cũng tự động bị tước quyền tương ứng.
- Admin tạo một quyền mới nhưng bị trùng tên định danh (name).
- Kết quả mong đợi: Mã lỗi 9996 | User existed.
- Sửa hoặc xóa một quyền hạn có ID không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s3-34"></a>

### POST /api/role_permissions

**S3.34 · set_role_permissions (roleperm01)**

![Bảng S3.34 · set_role_permissions (roleperm01)](api-tables/S3-34.png)



<a id="s3-35"></a>

### GET /api/role_permissions/role/:role_id

**S3.35 · get_role_permissions (roleperm02)**

![Bảng S3.35 · get_role_permissions (roleperm02)](api-tables/S3-35.png)



<a id="s3-36"></a>

### DELETE /api/role_permissions/role/:role_id/permission/:permission_id

**S3.36 · delete_role_permissions (roleperm03)**

![Bảng S3.36 · delete_role_permissions (roleperm03)](api-tables/S3-36.png)



**S3.37 · Mô tả roleperm01, roleperm02, roleperm03**

- Nhóm API thực hiện cơ chế RBAC (Role-Based Access Control) bằng cách map các quyền vào vai trò thông qua bảng trung gian N-N role_permissions.
- Request hỗ trợ POST (Cấp quyền), GET (Lấy danh sách quyền của 1 role), và DELETE (Tước quyền).
- Endpoint: /api/role_permissions....


**S3.38 · Các test case cho roleperm01, roleperm02, roleperm03(Bản cập nhật 12/11)**

- Admin cấp một mảng các permission_id hợp lệ cho một role_id.
- Kết quả mong đợi: Mã 1000 | OK. DB ghi nhận các dòng mới vào bảng role_permissions.
- Admin cấp một quyền đã tồn tại sẵn trong vai trò đó.
- W3 ca 13. Trả `1000` và giữ một liên kết duy nhất khi cấp lại cùng quyền cho cùng vai trò.


## Cơ sở y tế

<a id="s4-5"></a>

### POST /api/branches

**S4.5 · set_branch (branch01)**

![Bảng S4.5 · set_branch (branch01)](api-tables/S4-5.png)



<a id="s4-6"></a>

### GET /api/branches

**S4.6 · get_list_branches (branch02)**

![Bảng S4.6 · get_list_branches (branch02)](api-tables/S4-6.png)



<a id="s4-7"></a>

### GET /api/branches/:id

**S4.7 · get_branch_detail (branch03)**

![Bảng S4.7 · get_branch_detail (branch03)](api-tables/S4-7.png)



<a id="s4-8"></a>

### PUT /api/branches/:id

**S4.8 · edit_branch (branch04)**

![Bảng S4.8 · edit_branch (branch04)](api-tables/S4-8.png)



<a id="s4-9"></a>

### DELETE /api/branches/:id

**S4.9 · delete_branch (branch05)**

![Bảng S4.9 · delete_branch (branch05)](api-tables/S4-9.png)



**S4.10 · Mô tả branch01, branch02, branch03, branch04, branch05**

- Nhóm 5 API (set, get_list, get_detail, edit, delete) dùng để quản lý cấp cao nhất của sơ đồ tổ chức: Chi nhánh/Cơ sở y tế thuộc hệ thống bệnh viện đa chi nhánh.
- Endpoints: /api/branches... hỗ trợ các method POST, GET, PUT, DELETE tương ứng.
- Dữ liệu được lưu trữ trực tiếp vào bảng branches.


**S4.11 · Các test case cho branch01, branch02, branch03, branch04, branch05(Bản cập nhật 13/11)**

- [Tạo mới/Sửa] Admin tạo mới hoặc cập nhật chi nhánh với đầy đủ thông tin hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Dữ liệu lưu thành công.
- [Tạo mới/Sửa] Admin truyền thiếu các trường bắt buộc (VD: Không truyền name hoặc address).
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.
- [Tạo mới/Sửa] Admin tạo chi nhánh nhưng tên chi nhánh (name) đã tồn tại trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9996 | User existed (Lỗi gộp cho trùng lặp dữ liệu).


**S4.12 · Các test case cho branch01, branch02, branch03, branch04, branch05(Bản cập nhật 13/11)**

- [Đọc/Sửa/Xóa] Admin truy vấn, cập nhật hoặc xóa một :id chi nhánh không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.
- [Xóa] Admin thực hiện xóa (DELETE) một chi nhánh ĐANG CÓ khoa/phòng ban trực thuộc hoặc đang có nhân viên làm việc (users.branch_id).
- Kết quả mong đợi: Mã lỗi 1009 | Not access. Database chặn lệnh xóa thông qua cơ chế khóa ngoại RESTRICT (Không thể xóa do tồn tại dữ liệu con).


<a id="s4-14"></a>

### POST /api/departments

**S4.14 · set_department (dept01)**

![Bảng S4.14 · set_department (dept01)](api-tables/S4-14.png)



<a id="s4-15"></a>

### GET /api/departments

**S4.15 · get_list_departments (dept02)**

![Bảng S4.15 · get_list_departments (dept02)](api-tables/S4-15.png)



<a id="s4-16"></a>

### GET /api/departments/:id

**S4.16 · get_department_detail (dept03)**

![Bảng S4.16 · get_department_detail (dept03)](api-tables/S4-16.png)



<a id="s4-17"></a>

### PUT /api/departments/:id

**S4.17 · edit_department (dept04)**

![Bảng S4.17 · edit_department (dept04)](api-tables/S4-17.png)



<a id="s4-18"></a>

### DELETE /api/departments/:id

**S4.18 · delete_department (dept05)**

![Bảng S4.18 · delete_department (dept05)](api-tables/S4-18.png)



**S4.19 · Mô tả dept01, dept02, dept03, dept04, dept05**

- Nhóm 5 API thực hiện quản lý các Khoa chuyên môn (Ví dụ: Khoa Da liễu, Khoa Xét nghiệm). Đây là tầng thứ 2 trong cây phân cấp, bắt buộc phải trực thuộc một Chi nhánh (branch_id).
- Endpoints: /api/departments....
- Tính toàn vẹn: Khi một Khoa bị xóa (DELETE), theo thiết kế DB, các Phòng khám trực thuộc Khoa đó (rooms.department_id) sẽ được tự động cập nhật về NULL (ON DELETE SET NULL) thay vì bị xóa mất.


**S4.20 · Các test case cho dept01, dept02, dept03, dept04, dept05(Bản cập nhật 13/11)**

- [Tạo mới/Sửa] Admin tạo/sửa Khoa với thông tin hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK.
- [Tạo mới/Sửa] Admin gán Khoa vào một branch_id (Chi nhánh) không tồn tại hoặc sai định dạng.
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid (Lỗi khóa ngoại).
- [Tạo mới/Sửa] Tên khoa bị trùng lặp trong cùng một chi nhánh.
- Kết quả mong đợi: Mã lỗi 9996 | User existed.


**S4.21 · Các test case cho dept01, dept02, dept03, dept04, dept05(Bản cập nhật 13/11)**

- [Đọc/Sửa/Xóa] Admin thao tác trên một :id Khoa không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.
- [Xóa] Admin xóa thành công một Khoa đang có nhiều Phòng khám trực thuộc.
- Kết quả mong đợi: Mã 1000 | OK. Các Phòng khám con vẫn tồn tại trong DB nhưng department_id chuyển thành NULL.


<a id="s4-23"></a>

### POST /api/rooms

**S4.23 · set_room (room01)**

![Bảng S4.23 · set_room (room01)](api-tables/S4-23.png)



<a id="s4-24"></a>

### GET /api/rooms

**S4.24 · get_list_rooms (room02)**

![Bảng S4.24 · get_list_rooms (room02)](api-tables/S4-24.png)



<a id="s4-25"></a>

### GET /api/rooms/:id

**S4.25 · get_room_detail (room03)**

![Bảng S4.25 · get_room_detail (room03)](api-tables/S4-25.png)



<a id="s4-26"></a>

### PUT /api/rooms/:id

**S4.26 · edit_room (room04)**

![Bảng S4.26 · edit_room (room04)](api-tables/S4-26.png)



<a id="s4-27"></a>

### DELETE /api/rooms/:id

**S4.27 · delete_room (room05)**

![Bảng S4.27 · delete_room (room05)](api-tables/S4-27.png)



**S4.28 · Mô tả room01, room02, room03, room04, room05**

- Nhóm 5 API quản lý các phòng khám, phòng chức năng cụ thể. Đây là đơn vị nhỏ nhất trong sơ đồ tổ chức vật lý, dùng để bố trí nhân sự (staffs) làm việc.
- Endpoints: /api/rooms....
- Tính toàn vẹn: Dữ liệu được quản lý chặt chẽ trong bảng rooms. Việc xóa phòng khám chịu sự kiểm soát RESTRICT nếu đang có nhân sự thuộc phòng đó.


**S4.29 · Các test case cho room01, room02, room03, room04, room05(Bản cập nhật 13/11)**

- [Tạo mới/Sửa] Admin gán một Phòng khám mới trực thuộc một Khoa hợp lệ (department_id).
- Kết quả mong đợi: Mã 1000 | OK.
- [Tạo mới/Sửa] Admin truyền thiếu tên phòng khám (name).
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.
- [Đọc/Sửa/Xóa] Admin thao tác trên một ID phòng khám không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


**S4.30 · Các test case cho room01, room02, room03, room04, room05(Bản cập nhật 13/11)**

- [Toàn bộ API] Người gọi API không có quyền Admin (VD: Bệnh nhân).
- Kết quả mong đợi: Mã lỗi 1009 | Not access.
- [Xóa] Admin cố gắng xóa một Phòng khám vẫn đang có bác sĩ/nhân viên y tế được phân công làm việc (users.room_id).
- Kết quả mong đợi: Mã lỗi 1009 | Not access. Khóa ngoại RESTRICT chặn việc xóa phòng đang hoạt động.


## Bệnh nhân và bệnh án

<a id="s5-5"></a>

### GET /api/doctor/patients

> Chưa có test trực tiếp trong W1–W10. Đường dẫn tìm bệnh nhân là đề xuất vì slide chỉ mô tả nghiệp vụ.

**S5.5 · search_patients (docpat01) (Bản cập nhật 11/10/2026 thêm phân trang và keyword)**

![Bảng S5.5 · search_patients (docpat01) (Bản cập nhật 11/10/2026 thêm phân trang và keyword)](api-tables/S5-5.png)



**S5.6 · Mô tả docpat01(Bản cập nhật 11/10)**

- API dành cho Bác sĩ để tìm kiếm hồ sơ bệnh nhân theo tên hoặc số điện thoại trước khi tạo bệnh án.
- Tìm kiếm linh hoạt: Sử dụng keyword để tìm theo một phần số điện thoại hoặc một phần tên bệnh nhân.
- Bộ lọc nâng cao: Hỗ trợ lọc theo giới tính (gender) và khoảng năm sinh (min_year đến max_year). Nếu nhập min_year trùng max_year hoặc chỉ truyền 1 trong 2 giá trị, Backend sẽ tự động hiểu là tìm chính xác bệnh nhân sinh vào năm đó.
- Tính năng Phân trang: Áp dụng page (số trang hiện tại) và limit (số lượng bản ghi/trang) để tối ưu danh sách hiển thị, đầu ra cung cấp thêm total_records để Frontend xử lý nút bấm phân trang.


**S5.7 · Các test case cho docpat01**

- (Bản cập nhật 11/10)
- Bác sĩ tìm kiếm bằng keyword hợp lệ kết hợp tham số page và limit.
- Kết quả mong đợi: Mã 1000 | Thành công. Trả về mảng danh sách bệnh nhân (gồm user_id, full_name, phone, gender, year_of_birth) và tổng số bản ghi (total_records).
- Bác sĩ tìm kiếm chính xác năm sinh bằng cách chỉ truyền min_year = 1990 (bỏ trống max_year).
- Kết quả mong đợi: Mã 1000 | Thành công. Trả về danh sách các bệnh nhân sinh đúng vào năm 1990.
- Truyền request nhưng thiếu Bearer Token xác thực trong Header.
- Kết quả mong đợi: Mã lỗi từ chối truy cập do thiếu quyền xác thực của Bác sĩ.


<a id="s5-8"></a>

### POST /api/doctor/patients

> Chưa có test trực tiếp trong W1–W10. Nội dung dưới đây theo slide.

**S5.8 · create_patient (docpat02)**

![Bảng S5.8 · create_patient (docpat02)](api-tables/S5-8.png)

- (input) (Bản cập nhật 11/10/2026)


**S5.9 · create_patient (docpat02)**

![Bảng S5.9 · create_patient (docpat02)](api-tables/S5-9.png)

- (output) (Bản cập nhật 11/10/2026)


**S5.10 · Mô tả docpat02**

- API cho phép Bác sĩ/Lễ tân chủ động tạo tài khoản cho bệnh nhân mới đến khám trực tiếp tại viện.
- Request dạng POST (/api/doctor/patients).
- Backend chú ý: Lưu dữ liệu vào bảng users (với role_id là patient) và bảng con patients. Trạng thái is_active mặc định = 1.


**S5.11 · Các test case cho docpat02(Bản cập nhật 13/11)**

- Bác sĩ tạo bệnh nhân với thông tin đầy đủ và hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK.
- Số điện thoại bệnh nhân đã có sẵn trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9996 | User existed (Lỗi trùng lặp dữ liệu).
- Bác sĩ truyền thiếu các thông tin bắt buộc (VD: Không có họ tên full_name).
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.


<a id="s5-13"></a>

### GET /api/medical_records/classify-questions

**S5.13 · get_medicalrecords_classifyquestions (medrec01)**

![Bảng S5.13 · get_medicalrecords_classifyquestions (medrec01)](api-tables/S5-13.png)



**S5.14 · Mô tả medrec01**

- API lấy danh sách các câu hỏi sơ bộ (có từng khám chưa, có mắc bệnh mãn tính không...) để hệ thống quyết định dùng Mẫu phiếu khám (Template) nào.
- Request dạng GET (/api/medical_records/classify-questions).
- Kết quả đầu ra: Trả về mảng các câu hỏi phân loại.


**S5.15 · Các test case cho medrec01**

- Gọi API thành công.
- Kết quả mong đợi: Mã 1000 | OK. Trả về danh sách câu hỏi phân loại.


<a id="s5-16"></a>

### POST /api/medical_records/classify

**S5.16 · set_medicalrecords_classify (medrec02)**

![Bảng S5.16 · set_medicalrecords_classify (medrec02)](api-tables/S5-16.png)



**S5.17 · Mô tả medrec02**

- API tiếp nhận câu trả lời phân loại và mapping với logic nội bộ để trả về template_id chính xác nhất cho bệnh án chuẩn bị khởi tạo.
- Request dạng POST (/api/medical_records/classify).
- Kết quả đầu ra: Trả về template_id (Ví dụ: TMPL_URT_CHRONIC) và cấu trúc của template đó.


**S5.18 · Các test case cho medrec02(Bản cập nhật 13/11)**

- Trả lời đầy đủ các câu hỏi phân loại hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK kèm thông tin template_id.
- Truyền thiếu mảng câu trả lời phân loại hoặc danh sách rỗng.
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.
- Truyền ID câu hỏi (question_id) không tồn tại trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s5-19"></a>

### POST /api/medical_records

**S5.19 · set_medicalrecords_create (medrec03)**

![Bảng S5.19 · set_medicalrecords_create (medrec03)](api-tables/S5-19.png)

- (input)


**S5.20 · set_medicalrecords_create (medrec03)**

![Bảng S5.20 · set_medicalrecords_create (medrec03)](api-tables/S5-20.png)

- (output)


**S5.21 · Mô tả medrec03**

- API Khởi tạo một hồ sơ bệnh án mới.
- Request dạng POST (/api/medical_records).
- Backend chú ý: Khởi tạo record trong bảng medical_records. Set patient_id = ID người dùng, template_id = template được chọn. Trạng thái status khởi tạo là pending (đang chờ bác sĩ nhận). Nếu người tạo là bác sĩ thì created_by = ID bác sĩ.


**S5.22 · Các test case cho medrec03(Bản cập nhật 13/11)**

- Khởi tạo bệnh án với template hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về medical_record_id với trạng thái pending.
- Truyền một template_id không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.
- Bác sĩ tạo bệnh án nhưng quên truyền patient_id.
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.


<a id="s5-24"></a>

### GET /api/medical_records/all

**S5.24 · get_medicalrecords_all (medrec04)**

![Bảng S5.24 · get_medicalrecords_all (medrec04)](api-tables/S5-24.png)



**S5.25 · Mô tả medrec04**

- API dành cho Bác sĩ/Lễ tân lấy danh sách toàn bộ hồ sơ bệnh án trong viện để điều phối.
- Request dạng GET (/api/medical_records/all).
- Backend chú ý: Cần hỗ trợ query param status (pending, in_progress, completed) để UI lọc danh sách.


**S5.26 · Các test case cho medrec04**

- Gọi API với quyền Bác sĩ và filter status = pending.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng các bệnh án đang chờ tiếp nhận.


<a id="s5-27"></a>

### GET /api/medical_records/:id

**S5.27 · get_medicalrecords_id (medrec05)**

![Bảng S5.27 · get_medicalrecords_id (medrec05)](api-tables/S5-27.png)



**S5.28 · Mô tả medrec05**

- API xem chi tiết tổng quan của 1 bệnh án cụ thể.
- Request dạng GET (/api/medical_records/:id).
- Backend chú ý: Lấy thông tin từ bảng medical_records, kèm thông tin patient_id, assigned_doctor_id và created_by.


**S5.29 · Các test case cho medrec05(Bản cập nhật 13/11)**

- Truyền ID bệnh án tồn tại.
- Kết quả mong đợi: Mã 1000 | OK.
- Truyền ID bệnh án không có trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s5-30"></a>

### GET /api/medical_records/:id/summary

**S5.30 · get_medicalrecords_summary (medrec06)**

![Bảng S5.30 · get_medicalrecords_summary (medrec06)](api-tables/S5-30.png)



**S5.31 · Mô tả medrec06**

- API cung cấp một bản tóm tắt nhanh (Summary) của bệnh án, dùng để hiển thị trên UI dạng thẻ (Card) hoặc header.
- Request dạng GET (/api/medical_records/:id/summary)


**S5.32 · Các test case cho medrec06**

- Gọi API xem tóm tắt.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin tóm gọn (Status, ngày tạo, tên bệnh nhân).


<a id="s5-33"></a>

### GET /api/medical_records/patients/:id

**S5.33 · get_history_medicalrecords (medrec13)**

![Bảng S5.33 · get_history_medicalrecords (medrec13)](api-tables/S5-33.png)



**S5.34 · Mô tả medrec13**

- API truy xuất toàn bộ lịch sử khám bệnh (các bệnh án cũ) của một bệnh nhân cụ thể.
- Request dạng GET (/api/medical_records/patients/:id).
- Backend chú ý: Query bảng medical_records where patient_id = :id, sort theo created_at DESC.


**S5.35 · Các test case cho medrec13**

- (Bản cập nhật 13/11)
- Bác sĩ hoặc chính bệnh nhân đó gọi API.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng lịch sử.
- Bệnh nhân A cố tình truyền ID của Bệnh nhân B để xem trộm lịch sử khám.
- Kết quả mong đợi: Mã lỗi 1009 | Not access (RBAC chặn - Lỗi phân quyền xem dữ liệu người khác).


<a id="s5-37"></a>

### POST /api/medical_records/:id/accept

**S5.37 · set_accept_medicalrecords (medrec07)**

![Bảng S5.37 · set_accept_medicalrecords (medrec07)](api-tables/S5-37.png)



**S5.38 · Mô tả medrec07**

- API để Bác sĩ "nhận ca" khám.
- Request dạng POST (/api/medical_records/:id/accept).
- Backend chú ý: Cập nhật cột assigned_doctor_id = ID của bác sĩ gọi API. Đổi status từ pending sang in_progress.


**S5.39 · Các test case cho medrec07**

- (Bản cập nhật 13/11)
- Bác sĩ tiếp nhận bệnh án đang ở trạng thái pending.
- Kết quả mong đợi: Mã 1000 | OK.
- Bác sĩ tiếp nhận một bệnh án đã có bác sĩ khác nhận (status = in_progress).
- Kết quả mong đợi: Mã lỗi 1010 | Action has been done previously (Hành động đã được thực hiện trước đó).
- Bệnh án đang ở trạng thái completed hoặc cancelled (không phải pending).
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid (Trạng thái không hợp lệ để tiếp nhận).


<a id="s5-40"></a>

### PUT /api/medical_records/:id

**S5.40 · credit_medicalrecords (medrec11)**

![Bảng S5.40 · credit_medicalrecords (medrec11)](api-tables/S5-40.png)



**S5.41 · Mô tả medrec11**

- API thực hiện việc "Chốt bệnh án".
- Request dạng PUT (/api/medical_records/:id).
- Backend chú ý: API này cập nhật text instructions (chỉ dẫn của bác sĩ) vào bảng medical_records. Đồng thời chuyển trạng thái status thành completed và ghi nhận timestamp vào cột completed_at.


**S5.42 · Các test case cho medrec11(Bản cập nhật 13/11)**

- Bác sĩ phụ trách gọi API chốt hồ sơ thành completed.
- Kết quả mong đợi: Mã 1000 | OK. Hồ sơ khóa thành công.
- Một bác sĩ khác (không phải người được phân công assigned_doctor_id) gọi API chốt hồ sơ.
- Kết quả mong đợi: Mã lỗi 1009 | Not access (Lỗi phân quyền).


<a id="s5-44"></a>

### GET /api/medical_records/:id/answers

**S5.44 · get_medicalrecords_answers (medrec08)**

![Bảng S5.44 · get_medicalrecords_answers (medrec08)](api-tables/S5-44.png)



**S5.45 · Mô tả medrec08**

- API truy xuất toàn bộ câu trả lời chi tiết trong biểu mẫu khám của bệnh án.
- Request dạng GET (/api/medical_records/:id/answers).
- Backend chú ý: JOIN bảng answers dựa trên medical_record_id. Trả về danh sách mapping question_id và answer_value / answer_text.


**S5.46 · Các test case cho medrec08**

- Gọi API với bệnh án hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng câu trả lời.


<a id="s5-47"></a>

### PUT /api/medical_records/:id/answers

**S5.47 · update_medicalrecords_answers (medrec10)**

![Bảng S5.47 · update_medicalrecords_answers (medrec10)](api-tables/S5-47.png)



**S5.48 · Mô tả medrec10**

- API cho phép Bệnh nhân (trước khi khám) hoặc Bác sĩ (đang khám) cập nhật lại câu trả lời trong phiếu.
- Request dạng PUT (/api/medical_records/:id/answers).
- Backend chú ý: Xử lý theo luật UNIQUE(medical_record_id, question_id). Nếu sửa thì update bản ghi hiện tại trong bảng answers.


**S5.49 · Các test case cho medrec10**

- (Bản cập nhật 13/11)
- Cập nhật câu trả lời khi bệnh án đang in_progress.
- Kết quả mong đợi: Mã 1000 | OK.
- Cố tình cập nhật câu trả lời khi bệnh án đã đóng (status = completed).
- Kết quả mong đợi: Mã lỗi 1010 | Action has been done previously (Bệnh án đã đóng).


<a id="s5-50"></a>

### DELETE /api/medical_records/:id

**S5.50 · delete_medicalrecords (medrec14)**

![Bảng S5.50 · delete_medicalrecords (medrec14)](api-tables/S5-50.png)



**S5.51 · Mô tả medrec14**

- API thực hiện xóa toàn bộ hồ sơ bệnh án (Dành riêng cho Admin).
- Request dạng DELETE (/api/medical_records/:id).
- Backend chú ý: Khi xóa record trong medical_records, các bản ghi con trong bảng answers phải bị xóa tự động (do ràng buộc ON DELETE CASCADE). Nhưng tệp đính kèm trong media_attachments thì vẫn giữ lại, chỉ SET NULL.


**S5.52 · Các test case cho medrec14**

- (Bản cập nhật 13/11)
- Admin thực hiện xóa bệnh án hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Bệnh án và câu trả lời bị dọn sạch.
- Bác sĩ hoặc Lễ tân cố gắng gọi API xóa bệnh án.
- Kết quả mong đợi: Mã lỗi 1009 | Not access (Lỗi quyền Admin).


## UAS7

<a id="s6-5"></a>

### GET /api/uas7-scores/eligibility

**S6.5 · get_uas7scores_eligibility (uas701)**

![Bảng S6.5 · get_uas7scores_eligibility (uas701)](api-tables/S6-5.png)



**S6.6 · Mô tả uas701**

- API thực hiện việc kiểm tra xem bệnh nhân hiện tại có đang sở hữu hồ sơ bệnh án nào hợp lệ (đang active) để được phép thực hiện chấm điểm UAS7 hay không.
- Request dạng GET (/api/uas7-scores/eligibility).
- Backend chú ý: Dù giá trị trả về mang tính logic đúng/sai, nhưng toàn bộ kiểu dữ liệu response trả về phải được format thành dạng string (VD: "true", "false", "5") theo yêu cầu hệ thống hiện tại.


**S6.7 · Các test case cho uas701**

- Bệnh nhân có bệnh án đang trong quá trình điều trị.
- Kết quả mong đợi: Mã 1000 | OK. Trả về eligible: "true" kèm theo medical_record_id dạng chuỗi.
- Bệnh nhân không có bệnh án hoặc bệnh án đã đóng (completed).
- Kết quả mong đợi: Mã 1000 | OK. Trả về eligible: "false".


<a id="s6-9"></a>

### POST /api/uas7-scores

**S6.9 · create_uas7scores (uas702)**

![Bảng S6.9 · create_uas7scores (uas702)](api-tables/S6-9.png)



**S6.10 · Mô tả uas702**

- API cho phép bệnh nhân ghi nhận điểm số mề đay UAS7 hằng ngày (bao gồm điểm sẩn - ISS7 và điểm ngứa - HSS7).
- Request dạng POST (/api/uas7-scores).
- Backend chú ý: Dữ liệu lưu vào bảng uas7_scores. BE cần tự động parse các trường iss7, hss7 từ string sang int để tính toán daily_score (tổng điểm trong ngày) trước khi lưu DB. Phải validate ràng buộc UNIQUE(patient_id, score_date) để tránh bệnh nhân ghi trùng điểm trong cùng 1 ngày.


**Thông báo cho bác sĩ phụ trách:** Khi bệnh nhân lưu thành công một mục UAS7 mới, chỉ tài khoản bác sĩ đang được phân công trên hồ sơ đang khám và có quyền đọc hồ sơ nhận thông báo trong hộp thư. Gửi trùng hoặc ghi không thành công không sinh thông báo. Nội dung không chứa điểm, tên bệnh nhân hay ghi chú; metadata riêng trong hộp thư chỉ có mã hồ sơ, ngày chọn tuần, `event=uas7_updated` và `tab=uas7`. Cơ sở dùng lược đồ native phải có hộp thư và loại thông báo UAS7 hoặc hệ thống đã đăng ký; nếu chưa có, lần ghi UAS7 vẫn thành công, nhưng không gửi thông báo. Không đổi lược đồ. API hiện chưa có đường dẫn chỉnh sửa điểm đã lưu.

**S6.11 · Các test case cho uas702(Bản cập nhật 14/11)**

- Bệnh nhân gửi điểm số hợp lệ cho ngày hôm nay.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin bản ghi vừa tạo.
- Bệnh nhân đã submit điểm cho ngày hôm nay rồi nhưng cố tình gọi API gửi lại.
- Kết quả mong đợi: Mã lỗi 1010 | Action has been done previously (Do bị chặn bởi ràng buộc UNIQUE trong CSDL).


**S6.12 · Các test case cho uas702(Bản cập nhật 14/11)**

- Bệnh nhân truyền giá trị iss7 hoặc hss7 nằm ngoài khoảng cho phép (từ "0" đến "3").
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid.
- Bệnh nhân không truyền ngày chấm điểm score_date.
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.


<a id="s6-14"></a>

### GET /api/uas7-scores/patient/:patient_id

**S6.14 · get_uas7scores_patient (uas704)**

![Bảng S6.14 · get_uas7scores_patient (uas704)](api-tables/S6-14.png)



**S6.15 · Mô tả uas704**

- API dành cho Bác sĩ hoặc Bệnh nhân truy xuất toàn bộ lịch sử ghi nhận điểm UAS7 từ trước đến nay của một bệnh nhân cụ thể.
- Request dạng GET (/api/uas7-scores/patient/:patient_id).
- Backend chú ý: Truy vấn bảng uas7_scores theo patient_id (cần tự convert từ chuỗi sang số nguyên ở phía BE để map với DB), sắp xếp theo score_date giảm dần để đưa ra dữ liệu mới nhất trước.


**S6.16 · Các test case cho uas704(Bản cập nhật 14/11)**

- Gọi API với patient_id hợp lệ và có lịch sử chấm điểm.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng danh sách lịch sử điểm số hằng ngày.
- Gọi API với patient_id không tồn tại hoặc chưa từng chấm điểm.
- Kết quả mong đợi: Trả về mảng rỗng hoặc mã lỗi 9992 | Post is not existed tùy theo logic validation đầu vào.


## Đơn thuốc và xét nghiệm

<a id="s7-5"></a>

### POST /api/prescriptions

**S7.5 · create_prescription (rx01)**

![Bảng S7.5 · create_prescription (rx01)](api-tables/S7-5.png)



**S7.6 · Mô tả rx01**

- API thực hiện việc kê đơn thuốc của bác sĩ cho một hồ sơ bệnh án cụ thể.
- Request dạng POST (/api/prescriptions).
- Backend chú ý: Dữ liệu cần được lưu theo mô hình 2 tầng (Header - Items). BE parse các thông tin chung lưu vào bảng prescriptions và lặp mảng medicines để lưu từng loại thuốc vào bảng prescription_items.


**S7.7 · Các test case cho rx01(Bản cập nhật 14/11)**

- Bác sĩ phụ trách kê một đơn thuốc với mảng danh sách thuốc hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin chi tiết đơn thuốc vừa tạo kèm danh sách thuốc.
- Bác sĩ gửi mảng danh sách thuốc rỗng hoặc thiếu thông tin bắt buộc (ví dụ: thiếu medicine_name).
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough (Lỗi gộp cho thiếu tham số/danh sách rỗng).


**S7.8 · Các test case cho rx01(Bản cập nhật 14/11)**

- Một bác sĩ khác (không được phân công assigned_doctor_id cho bệnh án này) cố tình gọi API kê đơn.
- Kết quả mong đợi: Mã lỗi 1009 | Not access (Lỗi phân quyền).
- Gửi request kê đơn cho một ID bệnh án (medical_record_id) không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s7-10"></a>

### POST /api/lab-requests

**S7.10 · create_lab_request (lab01)**

![Bảng S7.10 · create_lab_request (lab01)](api-tables/S7-10.png)



**S7.11 · Mô tả lab01**

- API thực hiện việc chỉ định các xét nghiệm cận lâm sàng (Ví dụ: Xét nghiệm máu, IgE...) cho bệnh án.
- Request dạng POST (/api/lab-requests).
- Backend chú ý: Tương tự đơn thuốc, nghiệp vụ này dùng mô hình 2 tầng. Lưu thông tin chung vào lab_requests và lưu từng mục chỉ định chi tiết vào bảng lab_request_items.


**S7.12 · Các test case cho lab01(Bản cập nhật 14/11)**

- Bác sĩ chỉ định danh sách xét nghiệm hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin phiếu yêu cầu xét nghiệm.
- Gửi mảng xét nghiệm (items) rỗng hoặc thiếu tên xét nghiệm (test_name).
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.
- Gọi API với một medical_record_id không tồn tại trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s7-14"></a>

### GET /api/lab-results/:record_id

**S7.14 · get_lab_results (lab02)**

![Bảng S7.14 · get_lab_results (lab02)](api-tables/S7-14.png)



**S7.15 · Mô tả lab02**

- API truy xuất danh sách toàn bộ các kết quả xét nghiệm đã được trả về tương ứng với một hồ sơ bệnh án.
- Request dạng GET (/api/lab-results/:record_id).
- Backend chú ý: Thực hiện truy vấn kết hợp (JOIN) 3 bảng: lab_requests (để lấy thông tin phiếu), lab_request_items (lấy tên mục xét nghiệm) và lab_results (lấy giá trị kết quả thực tế).


**S7.16 · Các test case cho lab02(Bản cập nhật 14/11)**

- Người dùng (Bác sĩ hoặc Bệnh nhân sở hữu bệnh án) gọi API xem kết quả với record_id hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng dữ liệu các kết quả xét nghiệm.
- Bệnh nhân A cố tình truy cập vào ID bệnh án (record_id) của Bệnh nhân B.
- Kết quả mong đợi: Mã lỗi 1009 | Not access (Do cơ chế RBAC chặn lại vì xem dữ liệu của người khác).


**S7.17 · Các test case cho lab02(Bản cập nhật 14/11)**

- Truy vấn kết quả của một record_id không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


## Ảnh và câu trả lời

<a id="s8-5"></a>

### POST /api/image-attachments/upload

**S8.5 · upload_image_attachment (img01)**

![Bảng S8.5 · upload_image_attachment (img01)](api-tables/S8-5.png)



**S8.6 · Mô tả img01**

- API thực hiện việc tải một tệp ảnh từ client lên hệ thống lưu trữ (MinIO/S3).
- Request dạng POST (/api/image-attachments/upload).
- Backend chú ý: Sau khi lưu file vật lý thành công, cần ghi nhận metadata của ảnh vào bảng trung tâm media_attachments để dùng chung cho mọi nghiệp vụ khác.


**S8.7 · Các test case cho img01**

- (Bản cập nhật 14/11)
- Tải lên tệp ảnh hợp lệ với kích thước và định dạng cho phép.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin chi tiết tệp và đường dẫn URL để client hiển thị.
- Gửi request nhưng không đính kèm tệp tin (file) trong form-data.
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.


**S8.8 · Các test case cho img01**

- (Bản cập nhật 14/11)
- Kích thước tệp ảnh vượt quá giới hạn hệ thống cho phép (Ví dụ: > 10MB).
- Kết quả mong đợi: Mã lỗi 1006 | File size is too big.
- Gửi tệp không phải định dạng ảnh (ví dụ: tải lên file .pdf hoặc .doc).
- Kết quả mong đợi: Mã lỗi 1003 | Parameter type is invalid.


<a id="s8-10"></a>

### GET /api/image-attachments/user/:user_id

**S8.10 · get_image_attachments_user (img03)**

![Bảng S8.10 · get_image_attachments_user (img03)](api-tables/S8-10.png)



**S8.11 · Mô tả img03**

- API truy xuất danh sách toàn bộ các ảnh/tệp đính kèm mà một người dùng cụ thể đã từng tải lên hệ thống.
- Request dạng GET (/api/image-attachments/user/:user_id).
- Backend chú ý: Query trực tiếp vào bảng media_attachments lọc theo cột user_id.


**S8.12 · Các test case cho img03**

- (Bản cập nhật 14/11)
- Gọi API với user_id hợp lệ và user đó đã từng tải ảnh lên hệ thống.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng danh sách các ảnh của user.
- Truyền user_id của một người dùng không tồn tại trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s8-14"></a>

### DELETE /api/image-attachments/:id

**S8.14 · delete_image_attachment (img05)**

![Bảng S8.14 · delete_image_attachment (img05)](api-tables/S8-14.png)



**S8.15 · Mô tả img05**

- API thực hiện xóa vĩnh viễn một tệp ảnh khỏi hệ thống.
- Request dạng DELETE (/api/image-attachments/:id).
- Backend chú ý: Cần xóa bản ghi trong bảng media_attachments, đồng thời gọi hàm xóa file vật lý trên server lưu trữ (MinIO). Theo CSDL, các bản ghi con ở bảng answer_images hay lesion_photos cũng sẽ bị xóa tự động theo cơ chế ON DELETE CASCADE (hoặc RESTRICT tùy config).


**S8.16 · Các test case cho img05**

- (Bản cập nhật 14/11)
- Yêu cầu xóa một ID ảnh hợp lệ thuộc sở hữu của user.
- Kết quả mong đợi: Mã 1000 | OK.
- Yêu cầu xóa một ID ảnh (id) không tồn tại trong hệ thống.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.
- Người dùng A cố gắng xóa ID ảnh thuộc sở hữu của người dùng B.
- Kết quả mong đợi: Mã lỗi 1009 | Not access (Lỗi phân quyền).


<a id="s8-18"></a>

### POST /api/answer-images

**S8.18 · set_answer_image (ansimg01)**

![Bảng S8.18 · set_answer_image (ansimg01)](api-tables/S8-18.png)



**S8.19 · Mô tả ansimg01**

- API thực hiện việc liên kết một bức ảnh (đã được tải lên kho media) vào một câu trả lời cụ thể trong hồ sơ bệnh án.
- Request dạng POST (/api/answer-images).
- Backend chú ý: Lưu dữ liệu vào bảng trung gian answer_images. Dùng cột option_value để đánh dấu ảnh này thuộc về option nào (trong trường hợp câu hỏi có nhiều lựa chọn cần đính kèm ảnh).


**S8.20 · Các test case cho ansimg01**

- (Bản cập nhật 14/11)
- Liên kết một ID ảnh hợp lệ vào một ID câu trả lời thành công.
- Kết quả mong đợi: Mã 1000 | OK.
- Ảnh (attachment_id) này đã được liên kết với câu trả lời (answer_id) này từ trước.
- Kết quả mong đợi: Mã lỗi 1010 | Action has been done previously.


**S8.21 · Các test case cho ansimg01**

- (Bản cập nhật 14/11)
- Thực hiện gán ảnh vào một bệnh án đã đóng (status = completed).
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid (Trạng thái bệnh án không hợp lệ để chỉnh sửa).
- Thực hiện gán số lượng ảnh vượt quá giới hạn cho phép của một câu trả lời.
- Kết quả mong đợi: Mã lỗi 1008 | Maximum number of images.


<a id="s8-23"></a>

### GET /api/answer-images/:answer_id

**S8.23 · get_answer_images (ansimg03)**

![Bảng S8.23 · get_answer_images (ansimg03)](api-tables/S8-23.png)



**S8.24 · Mô tả ansimg03**

- API truy xuất danh sách các hình ảnh đang được đính kèm vào một câu trả lời cụ thể.
- Request dạng GET (/api/answer-images/:answer_id).
- Backend chú ý: Thực hiện truy vấn JOIN từ bảng answer_images sang bảng gốc media_attachments để trả về đầy đủ URL ảnh và option_value tương ứng.


**S8.25 · Các test case cho ansimg03**

- (Bản cập nhật 14/11)
- Truyền ID câu trả lời (answer_id) hợp lệ và có chứa ảnh.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng mapping chứa chi tiết các tệp đính kèm.
- Truyền một ID câu trả lời không tồn tại trong CSDL.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s8-27"></a>

### DELETE /api/answer-images/:id

**S8.27 · delete_answer_image (ansimg04)**

![Bảng S8.27 · delete_answer_image (ansimg04)](api-tables/S8-27.png)



**S8.28 · Mô tả ansimg04**

- API thực hiện việc gỡ bỏ liên kết giữa một hình ảnh và một câu trả lời.
- Request dạng DELETE (/api/answer-images/:id).
- Backend chú ý: Chỉ thực hiện xóa bản ghi trong bảng trung gian answer_images để ngắt liên kết. TUYỆT ĐỐI KHÔNG XÓA tệp ảnh vật lý hay bản ghi gốc trong bảng media_attachments vì ảnh đó có thể đang dùng cho nghiệp vụ khác.


**S8.29 · Các test case cho ansimg04**

- (Bản cập nhật 14/11)
- Xóa bản ghi liên kết ảnh (id) thành công.
- Kết quả mong đợi: Mã 1000 | OK. Link ảnh bị gỡ khỏi câu trả lời.
- Truyền ID của bản ghi liên kết không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


## Theo dõi tổn thương

<a id="s9-5"></a>

### POST /api/lesion-episodes

**S9.5 · create_lesion_episode (lesion02)**

![Bảng S9.5 · create_lesion_episode (lesion02)](api-tables/S9-5.png)

- (input)


**S9.6 · create_lesion_episode (lesion02)**

![Bảng S9.6 · create_lesion_episode (lesion02)](api-tables/S9-6.png)

- (output)


**S9.7 · Mô tả lesion02**

- API thực hiện việc khởi tạo một "Đợt bùng phát tổn thương" mới gắn với một hồ sơ bệnh án.
- Request dạng POST (/api/lesion-episodes).
- Backend chú ý: Lưu dữ liệu vào bảng lesion_episodes. Cần tự động lấy ID của bệnh nhân đang đăng nhập gán vào cột patient_id.


**S9.8 · Các test case cho lesion02**

- (Bản cập nhật 14/11)
- Người dùng truyền thông tin đợt tổn thương hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin đợt tổn thương vừa tạo kèm episode_id dạng chuỗi.
- Tên đợt tổn thương (name) bị bỏ trống.
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.


<a id="s9-9"></a>

### GET /api/lesion-episodes/my

**S9.9 · get_my_lesion_episodes (lesion01)**

![Bảng S9.9 · get_my_lesion_episodes (lesion01)](api-tables/S9-9.png)



**S9.10 · Mô tả lesion01**

- API dùng cho Bệnh nhân lấy danh sách toàn bộ các đợt tổn thương do chính mình tạo ra.
- Request dạng GET (/api/lesion-episodes/my).
- Backend chú ý: Truy vấn bảng lesion_episodes lọc theo patient_id lấy từ Token. Nếu bệnh án không tồn tại hoặc đã đóng, cần kiểm tra logic nghiệp vụ để trả về lỗi 4002 nếu cần.


**S9.11 · Các test case cho lesion01**

- (Bản cập nhật 14/11)
- Bệnh nhân có dữ liệu đợt tổn thương gọi API.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng danh sách đợt tổn thương của user đó.
- Người dùng chưa có bệnh án active.
- Kết quả mong đợi: Mã lỗi 9994 | No Data or end of list data (Lỗi gộp cho chưa đủ điều kiện/không có dữ liệu).


<a id="s9-12"></a>

### GET /api/lesion-episodes/:id

**S9.12 · get_lesion_episode (lesion06)**

![Bảng S9.12 · get_lesion_episode (lesion06)](api-tables/S9-12.png)



**S9.13 · Mô tả lesion06**

- API truy xuất chi tiết một Đợt tổn thương cụ thể bằng ID.
- Request dạng GET (/api/lesion-episodes/:id).
- Backend chú ý: Lấy 1 bản ghi duy nhất từ bảng lesion_episodes.


**S9.14 · Các test case cho lesion06**

- (Bản cập nhật 14/11)
- Truyền một episode_id tồn tại trong hệ thống.
- Kết quả mong đợi: Mã 1000 | OK. Trả về object chi tiết.
- Truyền một episode_id không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s9-15"></a>

### PATCH /api/lesion-episodes/:id

**S9.15 · edit_lesion_episode (lesion03)(input)**

![Bảng S9.15 · edit_lesion_episode (lesion03)(input)](api-tables/S9-15.png)



**S9.16 · edit_lesion_episode (lesion03)(output)**

![Bảng S9.16 · edit_lesion_episode (lesion03)(output)](api-tables/S9-16.png)



**S9.17 · Mô tả lesion03**

- API cho phép cập nhật thông tin của một Đợt tổn thương đã tạo.
- Request dạng PATCH (/api/lesion-episodes/:id).
- Backend chú ý: Cập nhật bản ghi trong bảng lesion_episodes dựa vào episode_id. Không được phép sửa khi bệnh án đã chuyển trạng thái completed.


**S9.18 · Các test case cho lesion03**

- (Bản cập nhật 14/11)
- Cập nhật thông tin thành công.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin đợt tổn thương mới.
- Cập nhật khi bệnh án đã đóng.
- Kết quả mong đợi: Mã lỗi 1010 | Action has been done previously (Bệnh án đã đóng).


<a id="s9-19"></a>

### DELETE /api/lesion-episodes/:id

**S9.19 · delete_lesion_episode (lesion04)**

![Bảng S9.19 · delete_lesion_episode (lesion04)](api-tables/S9-19.png)



**S9.20 · Mô tả lesion04**

- API xóa bỏ hoàn toàn một Đợt tổn thương.
- Request dạng DELETE (/api/lesion-episodes/:id).
- Backend chú ý: Việc xóa bản ghi cha lesion_episodes sẽ kích hoạt xóa dây chuyền xuống bảng con lesion_locations và lesion_photos do cài đặt CASCADE (hoặc bị chặn bởi RESTRICT) tại DB.


**S9.21 · Các test case cho lesion04**

- (Bản cập nhật 14/11)
- Thực hiện xóa một đợt tổn thương hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Đợt tổn thương bị xóa khỏi hệ thống.
- Xóa một đợt tổn thương không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s9-23"></a>

### POST /api/lesion-locations

**S9.23 · create_lesion_location (loc01)**

![Bảng S9.23 · create_lesion_location (loc01)](api-tables/S9-23.png)

- (input)


**S9.24 · create_lesion_location (loc01)**

![Bảng S9.24 · create_lesion_location (loc01)](api-tables/S9-24.png)

- (output)


**S9.25 · Mô tả loc01**

- API ghi nhận một vị trí cụ thể (VD: Cánh tay phải, Đùi trái) xuất hiện mảng mề đay, trực thuộc một đợt tổn thương.
- Request dạng POST (/api/lesion-locations).
- Backend chú ý: Dữ liệu insert vào bảng lesion_locations.


**S9.26 · Các test case cho loc01**

- (Bản cập nhật 14/11)
- Truyền ID đợt tổn thương có chứa các vị trí.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng danh sách vị trí.
- Truyền một ID đợt tổn thương không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s9-27"></a>

### GET /api/lesion-locations/episode/:episode_id

**S9.27 · get_lesion_locations_by_episode (loc03)**

![Bảng S9.27 · get_lesion_locations_by_episode (loc03)](api-tables/S9-27.png)



**S9.28 · Mô tả loc03**

- API truy xuất danh sách các vị trí tổn thương thuộc một đợt tổn thương cụ thể.
- Request dạng GET (/api/lesion-locations/episode/:episode_id).
- Backend chú ý: Query bảng lesion_locations lọc theo episode_id.


**S9.29 · Các test case cho lesion01**

- Truyền ID đợt tổn thương có chứa các vị trí.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng danh sách vị trí.


<a id="s9-30"></a>

### PATCH /api/lesion-locations/:id

**S9.30 · edit_lesion_location (loc04)**

![Bảng S9.30 · edit_lesion_location (loc04)](api-tables/S9-30.png)

- (input)


**S9.31 · edit_lesion_location (loc04)**

![Bảng S9.31 · edit_lesion_location (loc04)](api-tables/S9-31.png)

- (output)


**S9.32 · Mô tả loc04**

- API cập nhật thông tin chi tiết của một vị trí tổn thương đã lưu.
- Request dạng PATCH (/api/lesion-locations/:id).
- Backend chú ý: Update bản ghi trong bảng lesion_locations.


**S9.33 · Các test case cho loc04**

- Gửi yêu cầu cập nhật hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về object vị trí đã cập nhật.


<a id="s9-34"></a>

### DELETE /api/lesion-locations/:id

**S9.34 · delete_lesion_location (loc05)**

![Bảng S9.34 · delete_lesion_location (loc05)](api-tables/S9-34.png)



**S9.35 · Mô tả loc05**

- API xóa một vị trí tổn thương khỏi đợt bùng phát.
- Request dạng DELETE (/api/lesion-locations/:id).


**S9.36 · Các test case cho loc05**

- Gửi yêu cầu xóa.
- Kết quả mong đợi: Mã 1000 | OK.


<a id="s9-38"></a>

### POST /api/lesion-photos

**S9.38 · set_lesion_photos (lphoto01)**

![Bảng S9.38 · set_lesion_photos (lphoto01)](api-tables/S9-38.png)

- (input)


**S9.39 · set_lesion_photos (lphoto01)**

![Bảng S9.39 · set_lesion_photos (lphoto01)](api-tables/S9-39.png)

- (output)


**S9.40 · Mô tả lphoto01**

- API cực kỳ quan trọng dùng để lưu trữ ảnh chụp tổn thương theo từng mốc tiến triển, kèm theo điểm số lâm sàng.
- Request dạng POST (/api/lesion-photos).
- Backend chú ý: Lưu dữ liệu vào bảng lesion_photos. Ảnh phải được tải lên kho media_attachments trước để lấy attachment_id.


**S9.41 · Các test case cho lphoto01**

- (Bản cập nhật 14/11)
- Tạo bản ghi ảnh với các điểm số trong giới hạn (0-10) và milestone hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK.
- Điểm triệu chứng (itch/pain/burn) nằm ngoài thang điểm cho phép 0-10.
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid.
- Truyền sai định dạng milestone (Không phải start/peak/normal).
- Kết quả mong đợi: Mã lỗi 1004 | Parameter value is invalid.


<a id="s9-42"></a>

### GET /api/lesion-photos/location/:location_id

**S9.42 · get_lesion_photos_by_location (lphoto02)**

![Bảng S9.42 · get_lesion_photos_by_location (lphoto02)](api-tables/S9-42.png)



**S9.43 · Danh sách ảnh theo vị trí**

- Gọi `GET /api/lesion-photos/location/:location_id` để lấy ảnh của vị trí đã chọn. Tra cứu vị trí theo đợt là thao tác riêng tại S9.28.

**S9.44 · Các test case cho lphoto02**

- Truyền ID vị trí hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về danh sách ảnh.


<a id="s9-45"></a>

### PATCH /api/lesion-photos/:id/milestone

**S9.45 · edit_lesion_photo_milestone (lphoto03)**

![Bảng S9.45 · edit_lesion_photo_milestone (lphoto03)](api-tables/S9-45.png)

- (input)


**S9.46 · edit_lesion_photo_milestone (lphoto03)**

![Bảng S9.46 · edit_lesion_photo_milestone (lphoto03)](api-tables/S9-46.png)

- (output)


**S9.47 · Mô tả lphoto03**

- API chuyên biệt dùng để cập nhật lại nhãn/mốc thời gian tiến triển của một bức ảnh (ví dụ đổi từ start thành peak).
- Request dạng PATCH (/api/lesion-photos/:id/milestone).


**S9.48 · Các test case cho lphoto03**

- Cập nhật milestone thành công.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin ảnh đã update.


<a id="s9-49"></a>

### DELETE /api/lesion-photos/:id

**S9.49 · delete_lesion_photo (lphoto04)**

![Bảng S9.49 · delete_lesion_photo (lphoto04)](api-tables/S9-49.png)



**S9.50 · Mô tả lphoto04**

- API xóa một bản ghi ảnh khỏi quá trình theo dõi tổn thương.
- Request dạng DELETE (/api/lesion-photos/:id).
- Backend chú ý: Xóa bản ghi trong lesion_photos.


**S9.51 · Các test case cho loc05**

- Xóa bản ghi ảnh thành công.
- Kết quả mong đợi: Mã 1000 | OK.


## Thông báo

<a id="s10-5"></a>

### POST /api/notifications/register_token

**S10.5 · set_devtoken (token01)**

**NTR01.** Khi tạo thành công, trả `code` bằng `"1000"`. [Bảng trường gốc](api-tables/S10-5.png) chỉ dùng để tra cứu các trường còn lại.



**S10.6 · Mô tả token01**

- API thực hiện việc ghi nhận mã định danh thiết bị (Firebase Cloud Messaging Token) của người dùng để hệ thống có thể bắn Push Notification (nhắc lịch khám, báo kết quả).
- Request dạng POST (/api/notifications/register_token).
- Backend chú ý: Lưu dữ liệu vào bảng user_fcm_tokens. Một người dùng (user_id) có thể đăng nhập trên nhiều thiết bị nên sẽ có quan hệ 1-N.


**S10.7 · Các test case cho token01**

- (Bản cập nhật 14/11)
- Người dùng đăng nhập và ứng dụng gửi mã FCM hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin bản ghi vừa tạo.
- Gửi request nhưng thiếu trường fcm_token.
- Kết quả mong đợi: Mã lỗi 1002 | Parameter is not enough.


<a id="s10-9"></a>

### GET /api/notifications

**S10.9 · get_notification (notif01)**

![Bảng S10.9 · get_notification (notif01)](api-tables/S10-9.png)



**S10.10 · Mô tả notif01**

- API dùng để lấy danh sách toàn bộ các thông báo đã được gửi đến người dùng hiện tại (lấy theo token đăng nhập).
- Request dạng GET (/api/notifications).
- Backend chú ý: Truy vấn trực tiếp từ bảng notifications lọc theo user_id, sắp xếp theo created_at giảm dần (mới nhất xếp trên).


**S10.11 · Các test case cho notif01**

- Gọi API với JWT Token hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng danh sách các thông báo.


<a id="s10-13"></a>

### PUT /api/notifications/:id

**S10.13 · set_read_notification (notif02)**

![Bảng S10.13 · set_read_notification (notif02)](api-tables/S10-13.png)



**S10.14 · Mô tả notif02**

- API cập nhật trạng thái của một thông báo cụ thể từ "chưa đọc" thành "đã đọc" khi người dùng click vào thông báo đó.
- Request dạng PUT (/api/notifications/:id).
- NTU01 trả `data.is_read` là chuỗi `"1"`. Danh sách trả `"0"` cho thông báo chưa đọc. NTU02 yêu cầu đánh dấu lại vẫn thành công với mã `1000`.


**S10.15 · Các test case cho notif02**

- (Bản cập nhật 14/11)
- Click vào thông báo và gọi API với ID hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trạng thái thông báo được cập nhật thành đã đọc.
- Truyền một ID thông báo không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.
- Người dùng A cố tình truyền ID thông báo thuộc về người dùng B.
- Kết quả mong đợi: Mã lỗi 1009 | Not access (Lỗi phân quyền dữ liệu).


<a id="s10-17"></a>

### DELETE /api/notifications/:id

**S10.17 · delete_notification (notif04)**

![Bảng S10.17 · delete_notification (notif04)](api-tables/S10-17.png)



**S10.18 · Mô tả notif04**

- API cho phép người dùng chủ động xóa một thông báo khỏi danh sách lịch sử thông báo của mình.
- Request dạng DELETE (/api/notifications/:id).
- Backend chú ý: Xóa cứng bản ghi khỏi bảng notifications dựa trên id và user_id.


**S10.19 · Các test case cho notif04**

- Người dùng vuốt/xóa một thông báo hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Thông báo biến mất khỏi hệ thống.


## Mẫu phiếu khám

W4–W5 dùng giá trị `code_template` trên URL khi đọc, sửa, xóa mẫu và tạo phần. Các URL thao tác trên phần hoặc câu hỏi vẫn dùng ID tương ứng.

<a id="s11-5"></a>

### POST /api/templates

**S11.5 · set_template (tmpl01)**

![Bảng S11.5 · set_template (tmpl01)](api-tables/S11-5.png)



**S11.6 · Mô tả tmpl01**

- API thực hiện việc khởi tạo một mẫu phiếu khám bệnh mới (Ví dụ: Mẫu khám mề đay, Mẫu tái khám). Đây là gốc của cây biểu mẫu động.
- Request dạng POST (/api/templates).
- Backend chú ý: Lưu dữ liệu vào bảng templates. Mã định danh code_template (Ví dụ: "TMPL_URT") là duy nhất. API này yêu cầu quyền Admin hoặc Bác sĩ được phân quyền thiết kế form.


**S11.7 · Các test case cho tmpl01**

- (Bản cập nhật 17/11)
- Admin tạo mẫu phiếu với thông tin hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về thông tin bản ghi vừa tạo.
- Tạo mẫu với code_template đã tồn tại.
- Kết quả mong đợi: Mã lỗi 9996 | User existed (Trùng mã template).


<a id="s11-8"></a>

### GET /api/templates/all

**S11.8 · get_list_templates (tmpl02)**

![Bảng S11.8 · get_list_templates (tmpl02)](api-tables/S11-8.png)



**S11.9 · Mô tả tmpl02**

- API truy xuất danh sách toàn bộ các mẫu phiếu khám đang có trong hệ thống.
- Request dạng GET (/api/templates/all).
- Backend chú ý: Lấy từ bảng templates, có thể bổ sung filter theo is_active để chỉ lấy các mẫu đang được sử dụng.


**S11.10 · Các test case cho tmpl02**

- Gọi API lấy danh sách.
- Kết quả mong đợi: Mã 1000 | OK. Trả về mảng dữ liệu kèm metadata phân trang.


<a id="s11-11"></a>

### GET /api/templates/:code_template

**S11.11 · get_template_detail (tmpl03)**

![Bảng S11.11 · get_template_detail (tmpl03)](api-tables/S11-11.png)



**S11.12 · Mô tả tmpl03**

- API quan trọng nhất của phân hệ, dùng để tải toàn bộ cấu trúc cây của một mẫu phiếu khám (Bao gồm Template -> Sections -> Questions -> Options) để client render UI.
- Request dạng GET (/api/templates/:code_template).
- Backend chú ý: Thực hiện truy vấn lồng (Nested JSON) từ 4 bảng tương ứng. Các trường logic như show_if_answer phải được parse ra đúng cấu trúc.


**S11.13 · Các test case cho tmpl03**

- Truyền mã mẫu phiếu hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK. Trả về object JSON với cấu trúc đa tầng.
- Truyền mã mẫu phiếu không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s11-14"></a>

### PUT /api/templates/:code_template

**S11.14 · edit_template (tmpl04)**

![Bảng S11.14 · edit_template (tmpl04)](api-tables/S11-14.png)



**S11.15 · Mô tả tmpl04**

- API cho phép cập nhật các thông tin chung của mẫu phiếu khám (Tên, mô tả, phiên bản hoặc bật/tắt kích hoạt).
- Request dạng PUT (/api/templates/:code_template).


**S11.16 · Các test case cho tmpl04**

- Admin cập nhật trạng thái is_active thành "0" (Ngừng dùng).
- Kết quả mong đợi: Mã 1000 | OK. Mẫu phiếu sẽ không còn hiển thị cho bác sĩ tạo bệnh án mới.


<a id="s11-17"></a>

### DELETE /api/templates/:code_template

**S11.17 · delete_template (tmpl05)**

![Bảng S11.17 · delete_template (tmpl05)](api-tables/S11-17.png)



**S11.18 · Mô tả tmpl05**

- API xóa bỏ hoàn toàn một mẫu phiếu khám.
- Request dạng DELETE (/api/templates/:code_template).
- Backend chú ý: Thiết kế DB quy định nếu xóa template, toàn bộ dữ liệu ở bảng con (template_sections, questions, question_options) sẽ bị xóa sạch theo cơ chế ON DELETE CASCADE. Tuy nhiên, nếu template này đã được dùng để tạo hồ sơ bệnh án (medical_records), lệnh xóa sẽ bị chặn để bảo vệ dữ liệu y tế.


**S11.19 · Các test case cho tmpl05**

- Xóa mẫu phiếu chưa từng được sử dụng.
- Kết quả mong đợi: Mã 1000 | OK. Template và các section con bị dọn sạch.
- Xóa mẫu phiếu đang được liên kết với một bệnh án.
- Kết quả mong đợi: Mã lỗi 1009 | Not access (Không xóa được do còn phụ thuộc dữ liệu).


<a id="s11-21"></a>

### POST /api/templates/:code_template/sections

**S11.21 · set_template_section (sec01)**

![Bảng S11.21 · set_template_section (sec01)](api-tables/S11-21.png)



**S11.22 · Mô tả sec01**

- API tạo mới một Phần (Section) nằm bên trong mẫu phiếu (Ví dụ: Phần "Tiền sử bệnh", Phần "Triệu chứng").
- Request dạng POST (/api/templates/:code_template/sections).
- Backend chú ý: Lưu vào bảng template_sections. Cột filled_by quy định section này do patient, doctor hay cả hai điền.


**S11.23 · Các test case cho sec01**

- Tạo section thành công.
- Kết quả mong đợi: Mã 1000 | Created successfully. Trả về thông tin section.


<a id="s11-24"></a>

### PUT /api/templates/sections/:id

**S11.24 · edit_template_section (sec02)**

![Bảng S11.24 · edit_template_section (sec02)](api-tables/S11-24.png)



**S11.25 · Mô tả sec02**

- API cập nhật thông tin của một Section, thường dùng để đổi tên phần hoặc thay đổi thứ tự (order) hiển thị trên UI.
- Request dạng PUT (/api/templates/sections/:id).


**S11.26 · Các test case cho sec02**

- Gửi request update hợp lệ.
- Kết quả mong đợi: Mã 1000 | OK.
- Gửi ID section không tồn tại.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s11-27"></a>

### DELETE /api/templates/sections/:id

**S11.27 · delete_template_section (sec03)**

![Bảng S11.27 · delete_template_section (sec03)](api-tables/S11-27.png)



**S11.28 · Mô tả sec03**

- API xóa một Section khỏi mẫu phiếu khám.
- Request dạng DELETE (/api/templates/sections/:id).
- Backend chú ý: Tương tự như template, việc xóa section sẽ CASCADE xóa sạch các câu hỏi (questions) bên trong nó.


**S11.29 · Các test case cho sec03**

- Xóa section thành công.
- Kết quả mong đợi: Mã 1000 | OK.


<a id="s11-31"></a>

### POST /api/templates/sections/:section_id/questions

**S11.31 · set_template_question (ques01)**

![Bảng S11.31 · set_template_question (ques01)](api-tables/S11-31.png)

- (input)


**S11.32 · set_template_question (ques01)**

![Bảng S11.32 · set_template_question (ques01)](api-tables/S11-32.png)

- (output)


**S11.33 · Mô tả ques01**

- API phức tạp nhất trong bộ form, dùng để định nghĩa một câu hỏi. Hỗ trợ phân nhánh logic thông qua trường parent_question_id (chỉ hiển thị nếu câu hỏi cha có đáp án khớp với show_if_answer).
- Request dạng POST (/api/templates/sections/:section_id/questions).
- Backend chú ý: Lưu vào bảng questions. Nếu câu hỏi loại Trắc nghiệm (Radio/Checkbox), client sẽ gửi kèm mảng options để BE lưu tiếp vào bảng question_options.


**S11.34 · Các test case cho sec01**

- Thêm câu hỏi với type "text" và thứ tự hợp lệ.
- Kết quả mong đợi: Mã 1000 | Created successfully.


<a id="s11-35"></a>

### PUT /api/templates/questions/:id

**S11.35 · edit_template_question (ques02)**

![Bảng S11.35 · edit_template_question (ques02)](api-tables/S11-35.png)

- (input)


**S11.36 · edit_template_question (ques02)**

![Bảng S11.36 · edit_template_question (ques02)](api-tables/S11-36.png)

- (output)


**S11.37 · Mô tả ques02**

- API cập nhật nội dung văn bản của câu hỏi, loại câu hỏi hoặc thay đổi logic rẽ nhánh.
- Request dạng PUT (/api/templates/questions/:id).
- Backend chú ý: Cập nhật trực tiếp trên bảng questions dựa vào id.


**S11.38 · Các test case cho ques02**

- Chỉnh sửa câu hỏi thành công.
- Kết quả mong đợi: Mã 1000 | OK.
- Câu hỏi truyền lên sai ID.
- Kết quả mong đợi: Mã lỗi 9992 | Post is not existed.


<a id="s11-39"></a>

### DELETE /api/templates/questions/:id

**S11.39 · delete_template_question (ques03)**

![Bảng S11.39 · delete_template_question (ques03)](api-tables/S11-39.png)



**S11.40 · Mô tả ques02**

- API xóa một câu hỏi khỏi Form.
- Request dạng DELETE (/api/templates/questions/:id).
- Backend chú ý: Cần lưu ý nếu xóa một câu hỏi đang đóng vai trò là "câu hỏi cha" (parent_question_id), các câu hỏi con phụ thuộc vào nó sẽ cần được xử lý (xóa theo hoặc báo lỗi) dựa trên logic nghiệp vụ của BE.


**S11.41 · Các test case cho ques02**

- Xóa câu hỏi độc lập thành công.
- Kết quả mong đợi: Mã 1000 | OK.


