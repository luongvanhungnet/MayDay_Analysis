# Kiểm tra lỗi tiếp nhận phiếu khám

- `1010` với `intake_conflict: pending_intake`: đã có phiếu sàng lọc chờ tiếp nhận. UI hiển thị nút mở phiếu nếu tài khoản được phép xem phiếu đó. Đây không phải lỗi dữ liệu và không tạo thêm bản ghi.
- `1010` với `active_match`, `template_changed` hoặc `screening_changed`: lần lượt là đã có bệnh án đang khám phù hợp, phiên bản mẫu khám đổi hoặc phiên bản bộ câu hỏi tiếp nhận đổi.
- `1004` có `intake_issue`: là một lỗi khác. Dòng log `NativeIntake` ghi giai đoạn, SQLSTATE và tên ràng buộc nếu PostgreSQL cung cấp. Không ghi tham số, câu trả lời, tên người, số điện thoại hoặc nội dung lỗi gốc. Giao dịch hủy toàn bộ thao tác nếu bước mở phiên khám lỗi.

## Đối chiếu bản Vercel ngày 21/12

Với hồ sơ thử mới, bác sĩ chọn **Cấp tính** hoặc **Mạn tính**, đính kèm mẫu, và bật **Tiếp nhận và điền phần chuyên môn**: Vercel cũ trả `1004` dù chưa có phiếu chờ. Đổi mẫu hoặc bỏ trường loại lượt khám trong request thử vẫn tái hiện ở nhánh Cấp tính. Hai đối chứng đã chạy được: tạo **Cấp tính** vào hàng đợi rồi tiếp nhận riêng, và **Theo mẫu khám** với tiếp nhận ngay. Vì vậy không gộp `1004` vào lỗi trùng `1010` và không tự đổi loại bệnh án để bỏ qua lỗi.

Nếu triển khai bản vá rồi gặp lại lỗi, xem giai đoạn và tên ràng buộc ở log backend để đối chiếu với schema đang chạy. Không thay cấu trúc database từ bản vá này.
