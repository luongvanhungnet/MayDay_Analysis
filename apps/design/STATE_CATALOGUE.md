# DrMayDay · Catalogue trạng thái giao diện (Bước 2)

> **Mục đích:** Chuẩn hóa 11 trạng thái bắt buộc và bảng ánh xạ mã phản hồi API của DrMayDay để đội frontend triển khai thống nhất trên desktop và mobile.
> **Xem trực quan & tái hiện:** Mở [apps/design/index.html](index.html#states) (mục **Catalogue 11 trạng thái** trên thanh điều hướng).

---

## 1. Bảng 11 trạng thái bắt buộc

| # | Trạng thái | Tín hiệu / Mã API | Cách hiển thị chuẩn (Desktop & Mobile) | Hành vi phục hồi & Trợ năng | Cách xem / tái hiện trong `index.html` |
|---|---|---|---|---|---|
| 1 | **Đang tải (Loading)** | Request đang chạy · `aria-busy="true"` | Khung xương (`.skeleton-box` / `.skeleton-line`) giữ đúng chiều cao bảng desktop hoặc thẻ mobile, không gây giật trang. | Phát thông báo `aria-live="polite"` ("Đang tải..."). Chặn thao tác ghi phụ thuộc dữ liệu chưa tải. | Mục **Catalogue 11 trạng thái** → chọn tab **1. Đang tải**. |
| 2 | **Rỗng (Empty)** | `1000` (mảng rỗng) · `9994` | Khung viền nét đứt (`.empty-state`) nêu rõ nguyên nhân (chưa có dữ liệu hay không khớp bộ lọc) + đúng **1 nút hành động tiếp theo** (VD: **Tạo phiếu khám**, **Tạo bệnh nhân**, **Xóa bộ lọc**). | Focus không bị kẹt; giữ nguyên thanh lọc phía trên để người dùng điều chỉnh ngay. | Tab **2. Rỗng** (ví dụ Tìm bệnh nhân không khớp → **Tạo bệnh nhân**). |
| 3 | **Mất mạng (Offline / Lỗi hệ thống)** | `Network Error` · `9999` | Banner `.notice-danger` (`role="alert"`) giải thích mất kết nối; nút **Thử lại** và (với thao tác ghi) nút **Đối chiếu danh sách**. | **Giữ nguyên toàn bộ dữ liệu đang nhập trong bộ nhớ**. Bắt buộc nhắc đối chiếu trước khi lặp thao tác ghi để tránh tạo trùng hồ sơ/toa. | Tab **3. Mất mạng**. |
| 4 | **Bị từ chối (Forbidden)** | `1009` · `9995` | Ẩn hoàn toàn chi tiết tài nguyên/ảnh/kết quả; hiện `.notice-danger` (`role="alert"`) nêu rõ lý do phạm vi/quyền (VD: `HS-06` ngoài phạm vi ĐD Linh) và nút quay về trang chính theo vai trò. | Không rò rỉ dữ liệu cũ của bản ghi trước đó; cập nhật lại quyền giao diện nếu cần. | Tab **4. Bị từ chối quyền**. |
| 5 | **Phiên hết hạn (Session Expired)** | `9998` · HTTP `401` | Hệ thống tự chạy **1 lượt làm mới token dùng chung** dưới nền cho mọi request đồng thời. Chỉ khi refresh thất bại mới dọn phiên cục bộ, hiện `.notice-warning` và chuyển về **Đăng nhập**. | Nhắc người dùng đối chiếu kết quả thao tác ghi còn dang dở sau khi đăng nhập lại; xóa sạch bộ nhớ nhạy cảm và blob URL ảnh. | Tab **5. Phiên hết hạn**. |
| 6 | **Đang gửi (Submitting)** | Request ghi đang bay | Vô hiệu hóa nút chính (`disabled` + `aria-disabled="true"`), đổi nhãn sang **"Đang gửi..."**, chặn bấm gửi lần hai. | Lưu tham chiếu nút trước `await` (không đọc `e.currentTarget` sau `await`) để chắc chắn mở khóa lại khi gặp lỗi nghiệp vụ/mạng. | Tab **6. Đang gửi**. |
| 7 | **Thành công (Success)** | `1000` | Banner `.notice-success` (`role="status"`) hoặc toast kèm cập nhật dữ liệu/chuyển màn hình kết quả (VD: mở `HS-01 · Chờ tiếp nhận`). | Loại bước gửi khỏi lịch sử điều hướng để bấm Back không gửi lặp. | Tab **7. Thành công**. |
| 8 | **Ảnh tải được / gắn lỗi** | Upload `1000` + Attach lỗi / `1007` / `1008` | Hiển thị tách biệt 2 nhãn: **Đã tải lên** (giữ nguyên `attachment_id`) và **Gắn lỗi** (đỏ) so với ảnh **Đã gắn vào câu trả lời** (xanh). | Nút **Thử gắn lại phần thiếu** gọi `GET /api/answer-images/:answer_id` đối chiếu trước, rồi chỉ gắn lại ảnh thiếu bằng ID tệp cũ. Hỏi xác nhận nếu rời khi còn tệp chưa gắn. | Tab **8. Ảnh tải được nhưng gắn lỗi** và **Nhóm 7 · Tệp đính kèm**. |
| 9 | **UAS7 thiếu ngày** | `GET /api/uas7-scores/week/:patient_id` | Bảng tuần 7 ngày (lưới 7 cột desktop / 7 thẻ mobile) hiện đủ cả 7 ngày: VD **`12 điểm · 4/7 ngày đã ghi`**, 3 ngày thiếu dùng `.day-card.missing` (viền nét đứt hổ phách) gắn nhãn **Chưa ghi** + banner **Tuần chưa đủ dữ liệu**. | Tuyệt đối không hiển thị ngày thiếu như điểm `0` và không diễn giải phân mức mức độ nặng như tuần đủ 7/7 ngày. | Tab **9. Tuần UAS7 thiếu ngày** và **Nhóm 5 · UAS7**. |
| 10 | **Mẫu đã dùng (Khóa cấu trúc)** | `1010` (sửa phần/câu) · `1009`/`1010` (xóa) | Banner `.notice-warning` trên chi tiết mẫu (VD: `MAU-A`): vẫn cho sửa thông tin chung (metadata) theo handler, khóa thao tác sửa/xóa phần và câu hỏi, đặt nút hành động chính **Sao chép thành mã mới** (`MAU-A` → `MAU-B`). | Khi sao chép, thực hiện tạo mẫu → phần → câu hỏi, ánh xạ lại `parent_question_id` sang ID mới và đối chiếu bản lưu nếu lỗi giữa chừng. | Tab **10. Mẫu phiếu đã dùng** và **Nhóm 10 · Mẫu phiếu**. |
| 11 | **Tranh chấp tiếp nhận** | `POST /api/medical_records/:id/accept` → `1010` | Khi BS Vy bấm Tiếp nhận `HS-01` sau khi BS Minh đã nhận: hiện `.notice-danger` (`role="alert"`), ở lại màn hình hồ sơ, tự tải lại chi tiết & hàng đợi, cập nhật trạng thái **`Đang khám · BS Minh`** và khóa các nút Kê toa/Chỉ định/Hoàn tất. | ĐD Linh sau khi tải lại trang cũng thấy trạng thái và phân công mới nhất quán. | Tab **11. Tranh chấp tiếp nhận đồng thời**. |

---

## 2. Bảng ánh xạ mã nghiệp vụ API (`code` trong JSON kể cả HTTP 200)

Đối chiếu trực tiếp từ [docs/SCREEN_FLOW.md](../../docs/SCREEN_FLOW.md#quyền-truy-cập-riêng-tư-và-lỗi):

| Mã `code` | Ý nghĩa hợp đồng | Hành vi giao diện bắt buộc |
|---|---|---|
| `1000` | Thành công | Cập nhật UI từ `data`, tải lại danh sách/chi tiết liên quan, thông báo polite. |
| `1002` / `1003` / `1004` | Thiếu tham số / sai kiểu / sai giá trị | Giữ nguyên toàn bộ dữ liệu đang nhập, gắn `aria-invalid="true"` và hiện lỗi ngay tại trường đầu tiên liên quan, đưa focus vào trường lỗi đầu tiên. |
| `1006` / `1007` / `1008` | Tệp quá lớn (>10 MiB) / tải thất bại / vượt giới hạn số ảnh (>10) | Đánh dấu lỗi ngay trên thẻ tệp vi phạm; cho phép **Bỏ tệp này** hoặc **Thử lại** tệp lỗi mà không mất các tệp hợp lệ khác. |
| `1009` / `9995` | Không có quyền / xác thực không hợp lệ | Ẩn chi tiết tài nguyên nhạy cảm (trạng thái **4. Bị từ chối**), thông báo rõ và cung cấp lối về trang chính hợp lệ. |
| `1010` | Hành động đã được thực hiện trước đó / xung đột trạng thái | Đọc lại trạng thái mới nhất từ server trước khi cho thao tác tiếp; tùy ngữ cảnh hiện thông báo tranh chấp tiếp nhận, trùng ngày UAS7 (giữ lỗi sau reload lịch sử), đã gắn ảnh hoặc mẫu đã sử dụng. |
| `9992` / `9994` | Không tồn tại / chưa có dữ liệu | Hiển thị trạng thái không khả dụng hoặc trạng thái rỗng phù hợp ngữ cảnh; nếu do điều kiện thao tác vừa đổi, tải lại hồ sơ. |
| `9993` / `9996` | OTP sai/hết hạn/đã dùng hoặc dữ liệu trùng (SĐT, tên, mã mẫu) | Với `9993`: giữ SĐT, xóa OTP, bật **Gửi lại mã**. Với `9996`: giữ biểu mẫu, chỉ lỗi tại trường trùng và cho quay lại đối chiếu (VD: **Về kết quả tìm kiếm** khi trùng SĐT tạo BN). |
| `9998` / `9999` / Mất mạng | Token không hợp lệ / lỗi hệ thống / lỗi kết nối | `9998`: chạy 1 lượt refresh dùng chung, thất bại thì dọn phiên và về Đăng nhập. `9999`/mạng: giữ biểu mẫu, hiện **Thử lại** và nhắc đối chiếu kết quả trước khi lặp thao tác ghi. |
| Route xem tệp (`GET /api/image-attachments/view/:id`) | Trả bytes ảnh khi HTTP 200 hoặc JSON lỗi | Kiểm tra `Content-Type` là ảnh trước khi tạo blob URL; nếu server trả JSON lỗi, áp dụng đúng bảng mã trên. |
