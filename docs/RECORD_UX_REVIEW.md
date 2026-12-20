# Cải tiến UX sau rà soát hồ sơ HS-237

Bản sửa giữ nguyên dữ liệu lâm sàng, phân quyền và schema. Kiểm thử với dữ liệu mô phỏng, không áp dụng bất kỳ thay đổi nào lên production.

- **Hồ sơ:** hướng dẫn sau khám và tóm tắt chuyên môn lên đầu; hồ sơ hành chính thu gọn; tách số câu tiếp nhận khỏi số câu chuyên môn; mục tùy chọn trống không còn đếm kiểu 0/1. Hồ sơ không phải mạn tính nêu rõ UAS7/tổn thương không áp dụng. Quản trị mở đủ bảy mục như các vai trò có quyền đọc, xem hồ sơ hành chính, kết quả và tiến độ; không thay người ký chuyên môn. Có thể tải ảnh cho hồ sơ còn mở. Nút “Xóa hồ sơ” nằm trong “Thao tác quản trị”, vẫn cần xác nhận. Với schema native, hồ sơ đã hoàn tất hoặc đã hủy không thể xóa; giao diện nêu rõ lý do.
- **Liên kết:** chọn một mục hồ sơ cập nhật đúng `?tab=` theo danh sách cho phép, không đưa thông tin bệnh nhân hay từ khóa vào URL. Mở lại sau đăng nhập vẫn xác thực quyền. Hàng đợi/lịch sử được nhận diện đúng trong header.
- **Phiếu tiếp nhận:** tên mẫu dễ đọc, không tự chọn mẫu thử; phần xem trước chuyên môn có thể mở sau nút gửi. [Cấu hình loại lượt khám và mẫu mặc định](NATIVE_INTAKE_VISIT_TYPE.md) dùng cơ chế hiện hữu; patch không tự sửa hay phát hành dữ liệu mẫu.
- **Bộ lọc:** hàng đợi chỉ dùng một bộ lọc trạng thái. Thêm khoảng ngày gửi phiếu cho hàng đợi và danh sách chọn hồ sơ ở trang Toa thuốc/Xét nghiệm, độc lập với ngày kê toa/chỉ định ở vùng chi tiết. Tính theo giờ Việt Nam, bao gồm cả hai ngày, không dùng ngày tạo/khám thay ngày gửi còn thiếu. API lọc trong phạm vi quyền trước khi phân trang.
- **Quản trị và điều hướng:** tìm tài khoản khi gõ, chia Vai trò & Quyền thành các tab, chọn nhanh phần trong mẫu, tìm công cụ bằng phím mũi tên/Enter/Escape và thông báo số kết quả.

**Triển khai:** áp cùng thay đổi web và API. Nếu web dùng API cũ không hỗ trợ khoảng ngày, giao diện báo chưa hỗ trợ thay vì trình bày danh sách chưa lọc như kết quả đúng. Muốn bật “Khám lần đầu / Đã từng khám” cho phiếu chờ, cần cấu hình phiên bản `PHAN_LOAI` đang hoạt động theo tài liệu liên kết ở trên.
