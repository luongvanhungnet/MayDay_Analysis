# Kiểm tra lỗi tiếp nhận phiếu khám

- `1010` với `intake_conflict: pending_intake`: đã có phiếu sàng lọc chờ tiếp nhận. UI hiển thị nút mở phiếu nếu tài khoản được phép xem phiếu đó. Đây không phải lỗi dữ liệu và không tạo thêm bản ghi.
- `1010` với `active_match`, `template_changed` hoặc `screening_changed`: lần lượt là đã có bệnh án đang khám phù hợp, phiên bản mẫu khám đổi hoặc phiên bản bộ câu hỏi tiếp nhận đổi.
- `1004` có `intake_issue`: là một lỗi khác. Dòng log `NativeIntake` ghi giai đoạn, SQLSTATE và tên ràng buộc nếu PostgreSQL cung cấp. Không ghi tham số, câu trả lời, tên người, số điện thoại hoặc nội dung lỗi gốc. Giao dịch hủy toàn bộ thao tác nếu bước mở phiên khám lỗi.

## Đối chiếu bản Vercel ngày 21/12

Với hồ sơ thử mới, bác sĩ chọn **Cấp tính** hoặc **Mạn tính**, đính kèm mẫu và bật **Tiếp nhận và điền phần chuyên môn**: Vercel trả `1004` dù chưa có phiếu chờ. Hai đối chứng đã chạy được: tạo **Cấp tính** vào hàng đợi rồi tiếp nhận riêng, và **Theo mẫu khám** với tiếp nhận ngay. Log Vercel đã xác nhận `stage=record_insert sqlstate=23514 constraint=ck_hoso_mau_ban_dau` lúc 09:34 (giờ Việt Nam), ngày 21/12/2026.

Mã cũ ghi ID mẫu vào `hosobenhan.ma_mau_ban_dau` ngay cả ở hồ sơ **CAP/MAN**. Bản sửa chỉ ghi cột đó cho hồ sơ **TUY_CHINH**. Khi tiếp nhận ngay, giữ mẫu đã chọn ở `phienkham.ma_mau`. Các màn xem hồ sơ ưu tiên mẫu của phiên khám và dùng mẫu ban đầu nếu phiên chưa có mẫu. Khi chuyển sang loại CAP/MAN, chỉ chuyển liên kết mẫu nếu không phải bỏ một mẫu khác; không đổi ID hay câu trả lời.

Kiểm thử hồi quy tái tạo điều kiện của ràng buộc trên dữ liệu cô lập. Nếu triển khai bản vá rồi gặp lại lỗi, xem giai đoạn và tên ràng buộc trong log backend. Không đổi cấu trúc database.
