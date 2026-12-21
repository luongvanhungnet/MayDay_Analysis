# MayDay · Điều hướng và thao tác tại chỗ

Bản sửa này dựa trên `origin/main` ở `d1a7703019fd81387eb812ed8484375456321126` và bao gồm đợt tối ưu hồ sơ, hàng đợi và bộ lọc đã bàn giao trước đó. Áp dụng bản patch tổng hợp **một lần**, không chồng lên patch cũ.

| Màn hình | Nghiệm thu |
| --- | --- |
| Header | Menu ngang cùng hàng avatar; kính lúp mở tìm công cụ, phím `/` mở, `Esc` đóng và trả focus; không còn nút đồng bộ/cài đặt giao diện. |
| Danh sách hồ sơ bệnh nhân | Ô số trang hiện tại nằm giữa **Trang trước** và **Trang sau**. Sửa số trang rồi nhấn **Enter** để chuyển. Số trang ngoài phạm vi được báo ngay tại ô nhập. |
| Tổng quan bệnh nhân / UAS7 | Đọc dữ liệu thực tế, không thay ngày chưa ghi bằng điểm 0; mở form ghi UAS7 hôm nay bằng popup. |
| Tổn thương | Giữ một trang khi đổi đợt, mở chi tiết và thao tác bằng popup; danh sách ảnh dạng lưới, tối đa sáu ảnh mỗi trang; dùng các vùng cơ thể có sẵn. |
| Theo dõi toa thuốc / xét nghiệm | Bộ lọc chỉ hiện khi mở popup; giữ phân biệt ngày gửi phiếu, ngày kê toa hoặc ngày chỉ định. |
| Danh sách bệnh nhân | Mở sẵn danh sách phân trang trong phạm vi API cho phép; gõ để lọc và xóa lọc để xem lại. |
| Quản trị hồ sơ | Xem đủ nhóm dữ liệu; ghi nghiệp vụ và ký vẫn thuộc người phụ trách. **Xóa hồ sơ** vẫn tuân thủ giới hạn trạng thái của API. |
| Hộp thư bác sĩ | Chuông và hộp thư chỉ đọc thông báo của tài khoản đang đăng nhập. Không suy ra hộp thư trống từ việc ứng dụng hiện gửi thông báo toa thuốc/xét nghiệm cho bệnh nhân. |

**Triển khai:** đồng bộ bản frontend và backend. Không cần migration hay DDL. Việc bỏ dòng cảnh báo cấu hình không thay đổi khả năng lưu loại lượt khám; nếu cơ sở muốn lưu lựa chọn khi tiếp nhận, xem `NATIVE_INTAKE_VISIT_TYPE.md`. Chỉ kiểm thử dữ liệu giả lập/cô lập; không áp dụng vào dữ liệu production.

## Rà soát thao tác sau khi dùng thử

Bản UX tiếp theo áp dụng trên `origin/main` `e55834c2227c1a52361b2bc7e1bed643ff6f390d`, đã có bản sửa điều hướng ở trên.

- **Phản hồi rõ ngay cạnh thao tác.** Sau khi cấp/thu hồi quyền, ma trận phản ánh kết quả đã đọc lại; khi chưa biết trạng thái, không mặc định là “Chưa cấp”. Phản hồi về mẫu khám hoặc hồ sơ không được thay nội dung của trang mới nếu người dùng đã đi nơi khác.
- **Nhận biết thay vì phải nhớ.** Hai bảng theo dõi chỉ hiện trạng thái lọc khi có tiêu chí, gọi tên loại tiêu chí (không hiện lại từ khóa hoặc mã bệnh nhân), và có thao tác bỏ lọc tại chỗ. Nút điều hướng đang chọn có gạch chỉ báo ngoài màu nền.
- **Ngày hiển thị đúng với dữ liệu.** Tổng quan UAS7 lấy ngày hiện tại của phòng khám (Asia/Ho_Chi_Minh) và sáu ngày liền trước. Giữ ngày chưa ghi riêng với ngày đã ghi 0 điểm; không đổi lịch tuần trong trang Nhật ký.
- **Chỉ mở phần chi tiết khi cần.** Giữ các biểu mẫu trong popup; làm rõ nút liên quan, cho phép đóng bằng Esc và trả focus về nút mở. Không giấu thao tác phân trang ở cuối danh sách dài.

Tham chiếu: [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/), [W3C Modal Dialog Pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [Nielsen Norman Group: 10 usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/). Đây là định hướng và kiểm tra các thao tác đại diện, không phải chứng nhận tuân thủ toàn trang.

## Tìm kiếm thu gọn và phạm vi hai danh sách theo dõi

- Các bộ tìm/lọc danh sách mở từ nút kính lúp cạnh tiêu đề: hồ sơ, lịch sử UAS7, đợt/vị trí/ảnh tổn thương, hàng đợi, danh sách và lịch sử bệnh nhân, quản trị và hộp thư. Nhấn × hoặc Esc chỉ thu gọn bảng lọc, không xóa tiêu chí đã dùng. Ô chọn dữ liệu bắt buộc khi lập hồ sơ (ví dụ: chọn xét nghiệm từ danh mục) và ô chọn tuần biểu đồ không phải bộ lọc danh sách.
- **Theo dõi toa thuốc và xét nghiệm** hiển thị từng toa/chỉ định cùng chi tiết ngay khi vào trang, không còn cột chọn hồ sơ hay ô tìm hồ sơ. Chỉ định đang chờ vẫn xuất hiện với nhãn “Chờ kết quả”. Tìm theo nội dung/mã, chọn khoảng ngày và sắp xếp trước khi phân trang; mọi hàng vẫn giới hạn theo quyền hồ sơ.
- Hai trang gọi `GET /api/medical_records/care-orders?kind=prescriptions|labs`; frontend mới cần backend cùng bản để hiện danh sách. Các đường dẫn chi tiết từng hồ sơ và thông báo không đổi.

## Hướng dẫn và thao tác còn lại

- Logo/tên **DrMayDay** mở Tổng quan cho bệnh nhân và quản trị; bác sĩ/điều dưỡng về Hàng đợi khám. Nút **?** chỉ hiện cho bệnh nhân, kèm bảy chủ đề có minh họa cục bộ và đường dẫn thao tác.
- **Ghi nhận tổn thương** gộp đợt, vị trí ban đầu và ảnh tùy chọn vào một lần bấm lưu. Việc ghi nhiều tài nguyên vẫn dùng API hiện có. Nếu server đã xác nhận một bước rồi bước sau lỗi, thử lại chỉ tiếp tục, không tạo lại bước đã lưu.
- **Hộp thư** phân biệt đã/chưa đọc cả trong danh sách và popup chuông, không làm mờ cả khối chữ. Khi bệnh nhân lưu một mục UAS7 mới cho hồ sơ đang khám, thông báo gửi bác sĩ được phân công; bấm mở đúng mục UAS7. Native cần một loại UAS7 hoặc thông báo hệ thống đã đăng ký; thiếu loại thì lưu nhật ký vẫn thành công. Luồng hiện có không sửa lại điểm đã lưu.
- **Tiến độ bệnh án** không hiện danh sách câu hỏi chưa áp dụng hoặc quan hệ phụ thuộc; quy tắc hiện câu và mẫu số vẫn giữ nguyên.
- **Xem ảnh** mở trình xem phủ toàn vùng trang, hỗ trợ thu phóng 25–800% so với mức vừa khung, nút ±, thanh trượt, cuộn chuột/chụm ngón tay và kéo khi ảnh phóng lớn. Esc đóng và trả focus; ảnh tiếp tục tải qua cùng đường dẫn có xác thực.
- **Bệnh nhân** mở danh sách ngay, mặc định theo tài khoản mới đăng ký trước. Tìm theo từng từ có thể gõ không dấu hoặc đảo thứ tự (ví dụ `test nhân`), vẫn giữ giới hạn dữ liệu theo quyền hiện có. **Xem hồ sơ** mở đúng danh sách hồ sơ của bệnh nhân đó.
