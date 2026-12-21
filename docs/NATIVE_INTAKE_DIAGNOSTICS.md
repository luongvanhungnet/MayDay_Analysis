# Kiểm tra lỗi tiếp nhận phiếu khám

- `1010` với `intake_conflict: pending_intake`: đã có phiếu sàng lọc chờ tiếp nhận. UI hiển thị nút mở phiếu nếu tài khoản được phép xem phiếu đó. Đây không phải lỗi dữ liệu và không tạo thêm bản ghi.
- `1010` với `active_match`, `template_changed` hoặc `screening_changed`: lần lượt là đã có bệnh án đang khám phù hợp, phiên bản mẫu khám đổi hoặc phiên bản bộ câu hỏi tiếp nhận đổi.
- `1004` với `classified_quick_template_unsupported`: yêu cầu cũ muốn mở ngay một phiên CAP/MAN có mẫu. API từ chối trước khi ghi; không đổi loại bệnh án, không bỏ mẫu, không tự đưa vào hàng đợi.
- `1004` có `intake_issue`: là một lỗi khác. Dòng log `NativeIntake` ghi giai đoạn, SQLSTATE và tên ràng buộc nếu PostgreSQL cung cấp. Không ghi tham số, câu trả lời, tên người, số điện thoại hoặc nội dung lỗi gốc. Giao dịch hủy toàn bộ thao tác nếu bước mở phiên khám lỗi.

## Đối chiếu bản Vercel ngày 21/12

Với hồ sơ thử mới, bác sĩ chọn **Cấp tính** hoặc **Mạn tính**, đính kèm mẫu và bật **Tiếp nhận và điền phần chuyên môn**: Vercel trả `1004` dù chưa có phiếu chờ. Hai đối chứng đã chạy được: tạo **Cấp tính** vào hàng đợi rồi tiếp nhận riêng, và **Theo mẫu khám** với tiếp nhận ngay. Log Vercel đã xác nhận `stage=record_insert sqlstate=23514 constraint=ck_hoso_mau_ban_dau` lúc 09:34 (giờ Việt Nam), ngày 21/12/2026.

Mã cũ ghi ID mẫu vào `hosobenhan.ma_mau_ban_dau` ngay cả ở hồ sơ **CAP/MAN**. Bản sửa chỉ ghi cột đó cho hồ sơ **TUY_CHINH**. Sau bản sửa, kiểm thử Vercel vẫn tái hiện lỗi CAP/MAN + mẫu + tiếp nhận ngay ở giai đoạn mới `encounter_start_rejected`, trong khi CAP/MAN gửi vào hàng đợi rồi tiếp nhận riêng và **Theo mẫu khám** tiếp nhận ngay đều chạy. Chưa có dữ liệu để xác định câu lệnh con hay ràng buộc DB cụ thể trong giai đoạn mở phiên.

Giao diện không gửi tổ hợp chưa hỗ trợ. Bác sĩ chọn rõ **Giữ loại bệnh án, gửi vào hàng đợi** (không gắn mẫu) hoặc **Giữ mẫu, chuyển sang Theo mẫu khám** (giữ đúng mẫu đã chọn và cho phép tiếp nhận ngay). Chọn một hướng chỉ đổi nội dung đang điền, không tạo hồ sơ; phải nhấn gửi riêng. Câu trả lời tiếp nhận và số điện thoại đã điền được giữ nguyên. Không mở lại tổ hợp CAP/MAN + mẫu + tiếp nhận ngay khi chưa kiểm chứng ràng buộc đang chạy và đường lưu mẫu hợp lệ.

Khi mở phiên bị từ chối, log nội bộ phân biệt `encounter_actor`, `encounter_insert`, `encounter_subtype` và `encounter_activate`; phản hồi chỉ hiển thị lý do an toàn, không lộ SQLSTATE hay tên ràng buộc. Không đổi cấu trúc database.
