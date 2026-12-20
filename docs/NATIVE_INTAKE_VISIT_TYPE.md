# Loại lượt khám trong phiếu tiếp nhận gốc

Phân biệt **Khám lần đầu** và **Đã từng khám** với phân loại bệnh án
(Cấp tính/Mạn tính/Tùy chỉnh), ngày hẹn tái khám và số thứ tự của phiên trong
hồ sơ. Không suy ra lựa chọn từ lịch sử, không sửa `lan_kham_thu`.

## Cấu hình dữ liệu (không đổi schema)

Tính năng dành cho bệnh nhân, điều dưỡng và bác sĩ xuất hiện khi bộ câu hỏi
`PHAN_LOAI` đang được `fn_bo_cau_hoi_phan_loai()` trả về có đúng một câu:

- Mã câu hỏi: `LOAI_LUOT_KHAM`; nội dung: **Loại lượt khám**.
- Loại: `CHON_MOT`, không có câu cha hoặc điều kiện hiển thị.
- Hai lựa chọn: `KHAM_LAN_DAU` (**Khám lần đầu**) và `DA_TUNG_KHAM`
  (**Đã từng khám**); không thêm lựa chọn ngoài hai mã này.

Quản trị viên quản lý bộ `PHAN_LOAI` bằng **quy trình phát hành phiên bản mẫu
gốc**: tạo bản nháp mới từ phiên bản đang dùng, thêm câu hỏi và hai lựa chọn,
kiểm tra các câu hỏi/quy tắc tiếp nhận cũ còn nguyên, rồi phát hành bản mới.
Không sửa trực tiếp phiên bản đã phát hành hoặc phiếu đã điền. Giao diện
quản lý mẫu bệnh án hiện chỉ quản lý `BENH_AN`; nếu dự án không có giao diện
quản trị `PHAN_LOAI`, chủ cơ sở/DBA cần dùng quy trình quản lý mẫu gốc trên
môi trường kiểm thử trước. Không có migration DDL, script ghi dữ liệu tự
động hay thay đổi dữ liệu sản xuất kèm theo bản sửa.

Kiểm tra chỉ đọc sau phát hành (không truy cập câu trả lời của bệnh nhân):

```sql
select f.form->>'ma_mau' as template_id, question as visit_question
from (select to_jsonb(fn_bo_cau_hoi_phan_loai()) as form) f
cross join lateral jsonb_array_elements(f.form->'phan') s(section)
cross join lateral jsonb_array_elements(s.section->'cau_hoi') q(question)
where q.question->>'ma_code'='LOAI_LUOT_KHAM';
```

Khi cấu hình thiếu, các phiếu cũ vẫn gửi bình thường; hệ thống không giả vờ
lưu lựa chọn chưa có nơi lưu. Trong luồng bác sĩ **tạo và tiếp nhận ngay**,
nếu được bật, lựa chọn có thể lưu trực tiếp vào
`phienkham.loai_phien_kham` mà không cần thêm câu hỏi vào `PHAN_LOAI`.

## Hợp đồng API

- GET intake: `visit_type_configured` xác nhận bộ câu hỏi đang dùng đáp ứng
  đúng cấu hình.
- POST intake: `visit_type` nhận một trong hai mã nêu trên. Trình duyệt gửi
  lựa chọn riêng, API lưu vào câu trả lời đúng mã/version khi tạo phiếu.
  API từ chối lựa chọn không được hỗ trợ hoặc mâu thuẫn với chính câu trả
  lời đã gửi.
- Đọc hồ sơ/hàng đợi: `visit_type` lấy từ phiếu tiếp nhận của hồ sơ đang
  chờ, hoặc từ `phienkham.loai_phien_kham` khi đã tiếp nhận. Phiên đầu cũ
  chưa điền cột này có thể đọc lại câu trả lời của phiếu tiếp nhận.

## Trải nghiệm tiếp nhận

- Khi chưa cấu hình `LOAI_LUOT_KHAM`, bệnh nhân/điều dưỡng vẫn gửi được
  phiếu. Giao diện nhắc báo lần khám cho nhân viên khi tiếp nhận; không
  gửi, suy đoán hoặc giả vờ lưu một lựa chọn. Muốn bật lựa chọn ghi bền
  cho phiếu chờ, phát hành phiên bản `PHAN_LOAI` như hướng dẫn trên.
- Mẫu chuyên môn chỉ để xem tại bước tiếp nhận. Câu trả lời tiếp nhận và
  nút gửi đứng trước mục mở rộng xem trước; mở/đóng không sửa phiếu.
- Tùy chọn **MAYDAY_INTAKE_DEFAULT_TEMPLATE_CODE** ở môi trường backend cho
  phép cơ sở chỉ định mã mẫu chuyên môn mặc định. Chỉ dùng mẫu đang dùng,
  công khai và có tên phù hợp. Nếu không có, ưu tiên mẫu chuyên môn mề đay
  chuẩn của kho mã; nếu còn đúng một mẫu có tên rõ ràng thì dùng mẫu đó;
  còn lại bắt buộc chọn rõ. Mẫu có tên chỉ là mã số hoặc có dấu hiệu dữ
  liệu thử không được tự chọn; người dùng vẫn có thể chọn nhóm **Mẫu khác
  của cơ sở**. Không có thay đổi trạng thái công khai hoặc dữ liệu mẫu.
