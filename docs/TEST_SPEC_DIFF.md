# Báo cáo đối chiếu bộ kiểm thử API DrMayDay với đặc tả mới

> Báo cáo lưu kết quả so sánh với slide và CSV **trước khi hiệu chỉnh**. Khi triển khai, dùng [đặc tả đã đồng bộ theo test](API_SPEC.md). Các khác biệt dưới đây mô tả tài liệu gốc.

Đối chiếu ngày 14/12/2026 giữa [đặc tả 93 thao tác](API_SPEC.md), CSV đăng nhập và [mayday-test phiên bản d261dbf](https://github.com/thanhngan283/mayday-test/tree/d261dbfacd58b6a9265816f2153f120687e97c20). Đây là kết quả đọc mã W1–W10, chưa chạy Jest. S2.24 nghĩa là tệp SLIDE2, trang 24. Các liên kết W trỏ tới dòng mã tại phiên bản đã đối chiếu.

## Tóm tắt kết quả

**Ưu tiên xác nhận đường dẫn và phiên đăng nhập.** Có 5 khác biệt về cách gọi sau khi chuẩn hóa tiền tố, 4 thao tác chưa thấy test trực tiếp và một số chỗ các nguồn đặc tả tự mâu thuẫn. Không suy ra số test thất bại từ các con số này.

## 1. Khác biệt có thể khiến API đúng theo mô tả vẫn không nhận được request

**Tiền tố chung.** Phần mô tả thường ghi `/api/v1`, bộ test gọi `/api`. Riêng [bảng signup](api-tables/S2-5.png), [bảng login](api-tables/S2-9.png) và CSV cũng dùng `/api`. Ví dụ [W1 đăng nhập](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L271) khớp CSV nhưng khác S2.10. Không tính đây là 93 lỗi riêng lẻ.

Bảng dưới bỏ tiền tố và dấu gạch cuối ở cả hai phía. Giữ nguyên phương thức, thành phần đường dẫn và ý nghĩa tham số.

| Nghiệp vụ | Mô tả trong slide | Mã test thực sự gọi | Khác biệt |
|---|---|---|---|
| [Đổi mật khẩu S2.24](API_SPEC.md#s2-23) | `PUT /auth/change-password` | [W1 CPW01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L1043-L1050) dùng `POST /auth/change-password` | Đổi phương thức |
| [Tạo nhân viên S2.28](API_SPEC.md#s2-27) | `POST /auth/admin/create-staff` | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L298-L300) dùng `POST /auth/create-staff` | Thiếu đoạn `admin` |
| [Lịch sử bệnh án S5.34](API_SPEC.md#s5-33) | `GET /medical_records/patients/:id/history` | [W7](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week7/medical-records-answers-status-history.integration.js#L289-L291) gọi [GET](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week7/medical-records-answers-status-history.integration.js#L956) tới `/medical_records/patients/:id` | Thiếu `/history` |
| [Đăng ký FCM S10.6](API_SPEC.md#s10-5) | `POST /notifications` | [W10 NTR01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js#L413) dùng `POST /notifications/register_token` | Thêm `/register_token` |
| [Đánh dấu đã đọc S10.14](API_SPEC.md#s10-13) | `PUT /notifications/:id/read` | [W10 NTU01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js#L542-L546) dùng `PUT /notifications/:id` | Thiếu `/read` |

## 2. Test yêu cầu hành vi cụ thể hơn đặc tả

| Tình huống | Đặc tả | Test | Ảnh hưởng |
|---|---|---|---|
| Hai lần đăng nhập | [S2.10](API_SPEC.md#s2-9) thu hồi phiên cũ khi đăng nhập trên **thiết bị mới** | [LGN15](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L762-L768) yêu cầu cả hai token đọc được profile. [LGO04](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L829-L834) yêu cầu logout bằng token đầu vẫn thành công và token sau còn hoạt động. | Nếu mỗi lần login đều thu hồi phiên trước, cả hai ca có thể thất bại. [Hàm login](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L270-L275) không truyền ID thiết bị nên hai ca này chưa chứng minh rằng test yêu cầu cho phép hai thiết bị khác nhau. |
| Trạng thái đã đọc | [S10.14](API_SPEC.md#s10-13) cho phép chuỗi `"1"` hoặc `"true"` | [NTU01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js#L545) chỉ nhận `"1"`. [Danh sách](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js#L492) kiểm tra `"0"` cho chưa đọc. | Trả `"true"` đúng mô tả nhưng trượt NTU01. |
| Cấp lại quyền đã có | [S3.38](API_SPEC.md#s3-34) cho phép bỏ qua hoặc báo `1010` | [W3 ca 13](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week3/permissions-branches.integration.js#L89-L91) yêu cầu `1000`. | Nếu chọn `1010` thì không khớp test. |
| Phòng không hợp lệ | [S2.29](API_SPEC.md#s2-27) gộp phòng sai giá trị và sai khoa vào `1004` | [CST20 và CST22](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L141-L143) phân biệt [ID không tồn tại và phòng sai khoa](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L1281-L1300) thành `9992` và `1004`. | Cần làm rõ “sai giá trị” có bao gồm ID không tồn tại hay không. |

## 3. Nguồn đặc tả chưa thống nhất

| Nội dung | Các cách mô tả | Test đang theo cách nào |
|---|---|---|
| Tên trường mật khẩu | [Bảng S2.23](api-tables/S2-23.png) ghi `old_password`, `new_password`. S2.24 ghi `oldPassword`, `newPassword`. | [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L1043-L1047) theo bảng, cùng dùng `confirm_password`. |
| Mã tạo thành công | [S2.5](api-tables/S2-5.png), [S2.27](api-tables/S2-27.png), [S10.5](api-tables/S10-5.png) ghi `1001`. S2.7, S2.29, S10.7 ghi `1000`. | [SGN01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L14), [CST01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L122), [NTR01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week10/prescriptions-lab-results-notifications.integration.js#L14) đều theo ca kiểm thử trên slide, dùng `1000`. |
| Dữ liệu login | S2.10 dùng từ `access_token` và `user`. [CSV](API_SPEC.md#s2-9) ghi `data.token`, `data.user_info`. Phần mô tả CSV nhắc `display_name`, danh sách trường ghi `full_name`. | [LGN01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L679-L690) theo danh sách trường CSV, kiểm tra họ tên đầy đủ. |
| Danh sách ảnh tổn thương | [S9.42](API_SPEC.md#s9-42) yêu cầu ảnh theo vị trí. S9.43 lại mô tả vị trí theo đợt, trùng S9.28. | [W9](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js#L748) dùng `GET /lesion-photos/location/:locationId`, phù hợp tiêu đề S9.42. Không tính thêm một lỗi đường dẫn. |

### Đối chiếu riêng mã phản hồi đăng ký

**Cả ba tình huống ở SLIDE2 trang 7 đều khớp về mã phản hồi với bộ test W1.** Điểm chưa thống nhất nằm giữa hai trang của cùng tài liệu. Tại [trang 5](api-tables/S2-5.png), dòng đầu phần Output mô tả trường `code` là “Mã phản hồi hệ thống (1001: Thành công)”. [Trang 7, cập nhật 10/11/2026](API_SPEC.md#s2-5) ghi `1000`.

| Tình huống | Trang 7 | [Bộ test W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L14-L40) | Kết luận |
|---|---|---|---|
| Đăng ký hợp lệ | `1000` | SGN01 · `1000` | Khớp |
| Thiếu hoặc bỏ trống trường bắt buộc | `1002` | SGN08, SGN10 · `1002` | Khớp |
| Trùng số điện thoại bệnh nhân | `9996` | SGN27 · `9996` | Khớp |

Đề xuất giữ `1000` cho đăng ký thành công và cập nhật mô tả trường `code` ở trang 5. Việc chuyển sang màn hình đăng nhập thuộc phạm vi kiểm thử giao diện.

## 4. Đặc tả có nhưng chưa thấy test tương ứng

| Thao tác | Phạm vi cần kiểm tra |
|---|---|
| [Refresh token S2.13–15](API_SPEC.md#s2-12) | Cấp lại thành công, thiếu trường, hết hạn, thu hồi sau logout hoặc đổi thiết bị. [S2.17](API_SPEC.md#s2-16) còn yêu cầu gỡ liên kết FCM. Kiểm tra access token cũ không đủ để chứng minh các bước này. |
| [Phân công nhân viên S3.19](API_SPEC.md#s3-18) | `PUT /admin/users/:id/assign`. Test tạo nhân viên không chứng minh việc điều chuyển nhân viên có sẵn. |
| [Tìm bệnh nhân S5.6](API_SPEC.md#s5-5) | Tìm theo tên, điện thoại, giới tính, khoảng năm sinh và phân trang. Slide chưa chốt đường dẫn, nên kết luận theo nghiệp vụ. |
| [Tạo bệnh nhân S5.10](API_SPEC.md#s5-8) | `POST /doctor/patients`. Đăng ký tài khoản bệnh nhân không thay thế thao tác của bác sĩ hoặc lễ tân. |

**Các kiểm tra còn lỏng ở login.** [LGN01](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L679-L690) ép hai ID qua `Number()`, [hàm so mã](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L218-L219) ép `code` qua `String()`. Vì vậy test có thể chấp nhận số trong khi CSV yêu cầu chuỗi. [LGN04](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L711) kiểm tra `exp` bên trong JWT, chưa xác nhận `data.expired` và `data.refresh_token` có mặt đúng kiểu. Không nên coi thiếu kiểm tra là yêu cầu bỏ trường.

## 5. Test có thêm thao tác chưa được đặc tả thành mục riêng

- [W1](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week1/auth.integration.js#L316) đặt lại mật khẩu bằng OTP qua `POST /auth/reset-password`.
- [W7](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week7/medical-records-answers-status-history.integration.js#L285-L287) và [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js#L261) cập nhật trạng thái qua `PATCH /medical_records/:id/status`.
- [W8](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week8/lesion-episodes-locations.integration.js#L199) lấy đợt tổn thương theo hồ sơ qua `/lesion-episodes/record/:id`.
- W9 có [tải nhiều tệp](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js#L209), [xem tệp](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js#L481), [gắn ảnh hàng loạt](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js#L1144) và [điểm theo tuần](https://github.com/thanhngan283/mayday-test/blob/d261dbfacd58b6a9265816f2153f120687e97c20/tests/integration/week9/image-attachments-lesion-photos-uas7.integration.js#L1308-L1315).

Các thao tác này cần xác nhận phạm vi trước khi loại khỏi test. [Ma trận đầy đủ](API_GAPS.md) cho biết nhóm test gần nhất của từng thao tác. Đối chiếu trên chưa bao phủ mọi trường trong 104 ảnh bảng và mọi nhánh của 1.728 ca.


## 6. Kết luận và kiến nghị

| Ưu tiên | Việc cần làm | Tiêu chí hoàn tất |
|---|---|---|
| 1 | Thống nhất tiền tố và 5 cách gọi ở mục 1 | Mỗi thao tác có phương thức và URL được xác nhận trong cả tài liệu và test. |
| 2 | Làm rõ quy tắc phiên | Có ca riêng cho đăng nhập lại cùng thiết bị, đổi thiết bị và dùng lại token sau đăng xuất. |
| 3 | Đồng bộ bảng trường với các tình huống trên slide | Mỗi tình huống có kiểu dữ liệu và mã phản hồi rõ ràng. Giữ các ca signup đã khớp trang 7. |
| 4 | Rà soát phạm vi ở mục 4 và 5 | Mỗi thao tác được xác nhận có ca kiểm thử tương ứng hoặc lý do loại khỏi phạm vi. |
