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

Quản trị viên vào **Mẫu phiếu → Sàng lọc** ở `/admin/templates`, mở bộ
**Đang dùng**, chọn **Tạo phiên bản mới để sửa** hoặc mở bản nháp nếu đã có.
Trong tab **Cấu trúc**, chọn phần muốn đặt câu hỏi và bấm **Thêm loại lượt khám**.
Nút thêm đúng một câu hỏi bắt buộc cùng hai lựa chọn chuẩn; không sửa câu hỏi
khác và không tự phát hành. Nút không xuất hiện nếu bản nháp đã có mã
`LOAI_LUOT_KHAM`. Nếu câu đó sai loại/đáp án, sửa câu hiện có trong bản nháp
theo cấu hình trên, không tạo trùng.

Xem trước và kiểm tra các câu, điều kiện và quy tắc tiếp nhận cũ trước khi bấm
**Phát hành**. Không sửa trực tiếp phiên bản đã phát hành hoặc phiếu đã điền.
Nếu chưa thấy nút tiện ích ở bản triển khai cũ, nút **Thêm câu hỏi** vẫn cho
phép nhập chính xác các mã ở phần nâng cao. Không có đổi schema hay dữ liệu
production tự động kèm thay đổi frontend/backend này.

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
  phiếu. Giao diện bệnh nhân/điều dưỡng nhắc báo lần khám cho nhân viên khi tiếp nhận; không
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


## Chi nhánh cho bệnh nhân gửi phiếu lần đầu

- Bệnh nhân từng được tiếp nhận dùng chi nhánh đã ghi nhận qua lượt khám gần
  nhất. Bệnh nhân chưa có lượt khám cần `MAYDAY_CLINIC_BRANCH_ID` trong biến
  môi trường của **backend Vercel** (đúng môi trường đang dùng, ví dụ Production).
- Chủ dự án chọn đúng chi nhánh chịu trách nhiệm nhận các phiếu mới, tra ID ở
  danh mục cơ sở y tế hoặc kiểm tra chỉ đọc
  `SELECT ma_chi_nhanh, ten_chi_nhanh, trang_thai FROM chinhanh ORDER BY ma_chi_nhanh;`,
  rồi đặt ID số dương của chi nhánh đang hoạt động và triển khai lại backend.
  Không mặc định là ID 1, không tự lấy chi nhánh đầu tiên.
- Kiểm tra bằng tài khoản bệnh nhân thử **chưa có lượt khám**: mở
  `/patient/intake`, hoặc xem phản hồi GET `/api/medical_records/intake`
  cùng phiên. `can_submit:true` xác nhận có nơi tiếp nhận. Mã
  `clinic_default_not_configured` nghĩa là biến thiếu hoặc không phải số
  nguyên dương hợp lệ; `clinic_default_unavailable` nghĩa là ID không có
  trong danh mục hoặc chi nhánh đã ngừng hoạt động.
- Môi trường nhiều cơ sở cần quy trình chọn và lưu chi nhánh cho từng phiếu
  trước khi mở nhận trực tuyến xuyên cơ sở. Không dùng một chi nhánh ngầm
  hoặc cho mọi nhân viên xem phiếu chưa rõ nơi tiếp nhận.
