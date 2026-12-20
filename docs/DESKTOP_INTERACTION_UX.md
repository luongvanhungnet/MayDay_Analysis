# MayDay · Điều hướng và thao tác tại chỗ

Bản sửa này dựa trên `origin/main` ở `d1a7703019fd81387eb812ed8484375456321126` và bao gồm đợt tối ưu hồ sơ, hàng đợi và bộ lọc đã bàn giao trước đó. Áp dụng bản patch tổng hợp **một lần**, không chồng lên patch cũ.

| Màn hình | Nghiệm thu |
| --- | --- |
| Header | Menu ngang cùng hàng avatar; kính lúp mở tìm công cụ, phím `/` mở, `Esc` đóng và trả focus; không còn nút đồng bộ/cài đặt giao diện. |
| Danh sách hồ sơ bệnh nhân | Điền số trang vào ô, bấm **Đi**; xử lý không tìm được hoặc ngoài giới hạn trang theo phân trang hiện có. |
| Tổng quan bệnh nhân / UAS7 | Đọc dữ liệu thực tế, không thay ngày chưa ghi bằng điểm 0; mở form ghi UAS7 hôm nay bằng popup. |
| Tổn thương | Giữ một trang khi đổi đợt, mở chi tiết và thao tác bằng popup; danh sách ảnh dạng lưới, tối đa sáu ảnh mỗi trang; dùng các vùng cơ thể có sẵn. |
| Theo dõi toa thuốc / xét nghiệm | Bộ lọc chỉ hiện khi mở popup; giữ phân biệt ngày gửi phiếu, ngày kê toa hoặc ngày chỉ định. |
| Danh sách bệnh nhân | Mở sẵn danh sách phân trang trong phạm vi API cho phép; gõ để lọc và xóa lọc để xem lại. |
| Quản trị hồ sơ | Xem đủ nhóm dữ liệu; ghi nghiệp vụ và ký vẫn thuộc người phụ trách. **Xóa hồ sơ** vẫn tuân thủ giới hạn trạng thái của API. |
| Hộp thư bác sĩ | Chuông và hộp thư chỉ đọc thông báo của tài khoản đang đăng nhập. Không suy ra hộp thư trống từ việc ứng dụng hiện gửi thông báo toa thuốc/xét nghiệm cho bệnh nhân. |

**Triển khai:** đồng bộ bản frontend và backend. Không cần migration hay DDL. Việc bỏ dòng cảnh báo cấu hình không thay đổi khả năng lưu loại lượt khám; nếu cơ sở muốn lưu lựa chọn khi tiếp nhận, xem `NATIVE_INTAKE_VISIT_TYPE.md`. Chỉ kiểm thử dữ liệu giả lập/cô lập; không áp dụng vào dữ liệu production.
