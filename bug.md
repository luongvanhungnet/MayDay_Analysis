# Lỗi và giới hạn còn mở trước bàn giao MayDay

## Cập nhật sau khi chuyển ứng dụng sang schema cloud gốc

Môi trường đích là schema cloud đã cấp với quyền đọc và ghi bản ghi. Những mục dưới đây thay thế trạng thái trong lần rà soát ban đầu.

| Mục | Trạng thái mới |
| --- | --- |
| WEB-01, WEB-05, WEB-09 | Phiếu tiếp nhận lưu câu trả lời vào `phieutraloi` và `cautraloi`. Bác sĩ có thể nhận, sửa phiếu khám thuộc phiên được phân công và hoàn tất. Website chuyển câu trả lời để bác sĩ xem. Việc tự phân loại cần bộ quy tắc đã được cơ sở duyệt. Bệnh nhân chưa có lần khám trước cần chi nhánh tiếp nhận trong cấu hình hoặc nhân viên tạo phiếu. |
| WEB-02, WEB-03, WEB-04, WEB-06 | Đã dùng sổ UAS7, đợt tổn thương, vị trí, ảnh và liên kết hồ sơ của schema gốc. UAS7 và đợt tổn thương mới dùng hồ sơ mạn tính. Schema gốc không có quan hệ ảnh–câu trả lời. Website gắn ảnh vào hồ sơ hoặc vị trí tổn thương. Tệp từ kho cũ cần đường dẫn lưu trữ mà backend có quyền đọc. |
| WEB-07, WEB-10, WEB-11 | Đã nối toa thuốc và xét nghiệm với lần khám. Mở lại hồ sơ tải toa thật và chỉ định qua API. Xét nghiệm lấy từ danh mục đang dùng, theo phạm vi loại bệnh án. |
| WEB-08 | Bác sĩ tìm và tạo bệnh nhân bằng API thật. Có thể tìm tên hoặc một phần số điện thoại trong phạm vi chi nhánh. Bệnh nhân chưa có hồ sơ chỉ xuất hiện khi tìm đầy đủ số điện thoại. |
| WEB-12 | Bác sĩ quản lý bản nháp và phát hành tại `/staff/templates`. Quản trị xem danh mục và chi tiết tại `/admin/templates`. Quyền sửa và phát hành đi theo người sở hữu mẫu trong database. |
| WEB-13, WEB-14, WEB-15 | Biểu mẫu cloud gốc đã bỏ trường vai trò cha, nút xóa mềm tài khoản và mô tả phòng. Quản trị có thể khóa tài khoản bằng trạng thái hoạt động. Các trường này không có cột phù hợp trong schema được cấp. |
| WEB-16, WEB-17, WEB-20 | Hộp thư dùng `thongbao`. API có thể đăng ký token thiết bị thật theo hàm cloud. Tính năng push của web cần nhà cung cấp. OTP dùng kho mã native khi cấu hình dịch vụ gửi SMS. Trang quên mật khẩu hiện báo rõ khi dịch vụ gửi mã chưa được cấu hình. |
| WEB-18, WEB-19 | Biểu mẫu dùng các lựa chọn giới tính và nghề nghiệp mà database có thể lưu. Người dùng có thể để trống giới tính. |
| Trang hồ sơ khám, hộp thoại Hoàn tất | Đã sửa thông báo `1004` khi phiếu khám còn thiếu câu bắt buộc. Hộp thoại nêu câu còn thiếu, mở ô trả lời và giữ lại hướng dẫn sau khám khi quay lại. |

- [Kiểm thử Edge trên schema gốc với dữ liệu giả](.data/native-cloud-acceptance-results.json) đạt **34 kiểm tra**. Bao gồm tiếp nhận, gửi/đọc ảnh, UAS7, tổn thương, tìm/tạo bệnh nhân, toa thuốc, xét nghiệm, mẫu khám, hoàn tất hồ sơ sau khi bổ sung câu bắt buộc và ca từ chối truy cập hồ sơ của bệnh nhân khác.
- [Kiểm tra browser kết nối cloud thật](.data/native-live-browser.jsonl) xác nhận chế độ gốc, schema sẵn sàng, mở được Thư viện ảnh cùng các trang quản trị. Dữ liệu nghiệp vụ được ghi thử trên bản sao.
- [Bộ hồi quy trên schema mở rộng](.data/runs/web-973c97a293a725e3/EVIDENCE_SUMMARY.json) chạy hết trên Edge desktop và mobile. [Bộ API upstream](.data/runs/989543f88f87876defac88be/summary.json) đạt **1.659/1.728** ca với cùng 69 ca lỗi lịch sử.

## Rà soát trước khi chuyển schema

Kiểm thử ngày **17/12/2026** bằng Microsoft Edge ở kích thước **1440 × 900** và **390 × 844**. Danh sách có **20 mục theo màn hình** và **9 nhóm sai khác của bộ API**. Các bước dưới đây dùng hồ sơ và dữ liệu mẫu, trừ những mục ghi **Cloud thật**.

- **Cloud thật** là bản đang chạy tại [cổng 4173](http://127.0.0.1:4173/login). Kiểm tra bằng tài khoản quản trị demo, với các thao tác đọc trong ứng dụng.
- **Schema gốc** là bản sao cấu trúc cloud trên PostgreSQL cục bộ, có tài khoản và hồ sơ giả cho từng vai trò. Các thao tác ghi chạy ở môi trường này hoặc trên bản sao đã cập nhật schema.
- **Đã cập nhật schema** là bản sao cloud đã chạy `db/cloud-to-local.sql`. Kiểm tra cả chế độ web tắt fixture như production và bộ kiểm thử tích hợp có bật fixture ở những điểm được ghi trong báo cáo.

Trong danh sách này, **P1** chặn luồng chính hoặc làm trạng thái hồ sơ dễ bị hiểu sai. **P2** ảnh hưởng một chức năng hoặc thao tác cụ thể. Khi ghi **503/schema**, API trả HTTP `503`, mã `9999`, lý do `database_schema`. Giao diện có thể hiện thông báo **“Chức năng này cần cập nhật cấu trúc hoặc quyền truy cập cơ sở dữ liệu.”** hoặc thay lỗi bằng trạng thái trống. Cần đối chiếu kết quả mạng và nội dung trên màn hình.

## Lỗi theo trang

| ID | Mức | Trang và vai trò | Cách tái hiện | Kết quả thực tế và tiêu chí sửa |
| --- | --- | --- | --- | --- |
| WEB-01 | P1 | **Hồ sơ của tôi → Tạo hồ sơ mới** `/patient/records` → `/patient/intake`. Bệnh nhân, bác sĩ, điều dưỡng. | Trên schema gốc, mở bước sàng lọc. Kiểm tra riêng gửi phân loại và tạo hồ sơ với mẫu đã có. | `GET /api/medical_records/classify-questions`, `POST /api/medical_records/classify` và `POST /api/medical_records` trả `503/schema`. Không tải, phân loại hay tạo được hồ sơ. Sau khi sửa, tải được bộ câu hỏi đã cấu hình và đi hết luồng tạo hồ sơ. |
| WEB-02 | P1 | **Theo dõi UAS7** `/patient/tracking/uas7`. Bệnh nhân. | Đăng nhập với bệnh nhân có hồ sơ đang khám. Mở lịch sử và tổng điểm tuần. Kiểm tra gửi điểm hợp lệ. | `GET /api/uas7-scores/patient/:id`, `GET /api/uas7-scores/week/:id` và `POST /api/uas7-scores` trả `503/schema` dù API kiểm tra điều kiện chấm điểm vẫn thành công. Sau khi sửa, lưu được điểm ngày và hiển thị đúng lịch sử, tổng tuần. |
| WEB-03 | P1 | **Theo dõi tổn thương** `/patient/tracking/lesions`. Bệnh nhân. | Trên schema gốc, mở màn hình theo dõi tổn thương. Kiểm tra gửi đợt mới có hồ sơ hợp lệ. | `GET /api/lesion-episodes/my`, `GET /api/image-attachments/user/:id` và `POST /api/lesion-episodes` trả `503/schema`. Sau khi sửa, tải được đợt, vị trí và ảnh liên quan, đồng thời tạo được đợt mới. |
| WEB-04 | P1 | **Thư viện ảnh** `/library`. Bệnh nhân, bác sĩ, điều dưỡng. Tái hiện cả trên **cloud thật** với quản trị. | Mở Thư viện ảnh. Với quản trị, mở trực tiếp đường dẫn sau khi đăng nhập. | `GET /api/image-attachments/user/:id` trả `503/schema`. Trang chỉ còn thông báo lỗi, cả danh sách lẫn biểu mẫu tải ảnh đều không xuất hiện. Sau khi sửa, danh sách, tải lên và xem ảnh hoạt động đúng quyền. |
| WEB-05 | P1 | **Chi tiết hồ sơ → Câu trả lời, Ảnh** `/records/:id`. Bệnh nhân sở hữu, bác sĩ và điều dưỡng cùng chi nhánh. | Mở hồ sơ đang khám trên schema gốc, chọn hai tab. | `GET /api/medical_records/:id/answers` trả `503/schema` nhưng tab hiển thị **“Chưa có câu trả lời”** hoặc trạng thái trống. Tab Ảnh phụ thuộc kết quả này. Phải hiển thị lỗi có thể thử lại và phân biệt lỗi tải với danh sách trống. |
| WEB-06 | P1 | **Chi tiết hồ sơ → Tổn thương** `/records/:id`. Bệnh nhân sở hữu và nhân viên cùng chi nhánh. | Mở tab Tổn thương của hồ sơ trên schema gốc. | `GET /api/lesion-episodes/my` hoặc `GET /api/lesion-episodes/record/:id` trả `503/schema`, nhưng tab hiển thị trạng thái chưa có dữ liệu. Phải hiển thị được tổn thương thực tế hoặc lỗi tải riêng. |
| WEB-07 | P1 | **Chi tiết hồ sơ → Toa thuốc & xét nghiệm** `/records/:id`. Bệnh nhân sở hữu và nhân viên cùng chi nhánh. | Mở tab Toa thuốc & xét nghiệm trên schema gốc. | `GET /api/lab-results/:id` trả `503/schema` nhưng tab hiển thị trạng thái chưa có dữ liệu. Phải phân biệt không có chỉ định, đang chờ, đã có kết quả và lỗi tải. |
| WEB-08 | P1 | **Tìm bệnh nhân** `/staff/patients`. Bác sĩ. | Mở từ thanh điều hướng trong chế độ tắt fixture. Lặp lại cả với schema gốc và schema đã cập nhật. | Màn hình hiện **“Đang chặn tích hợp”**. Kiểm tra trực tiếp với phiên bác sĩ cho thấy `GET` và `POST /api/doctor/patients` cùng trả `1009`. Tiêu chí sửa là tìm, tạo và mở lịch sử bệnh nhân bằng dữ liệu API thật với kiểm tra quyền. |
| WEB-09 | P1 | **Hàng đợi khám → Chi tiết hồ sơ** `/staff/queue` → `/records/:id`. Bác sĩ và quản trị. | Với hồ sơ tổng hợp đúng trạng thái, kiểm tra nhận ca chờ, sửa câu trả lời, hoàn tất và xóa mềm hồ sơ bằng tài khoản được phép. | Trên schema gốc, `POST …/:id/accept`, `PUT …/:id/answers`, `PUT …/:id` và `DELETE …/:id` trả `503/schema`. Đọc chi tiết vẫn thành công. Sau khi sửa, các thao tác ghi phải theo đúng trạng thái và phạm vi chi nhánh. |
| WEB-10 | P1 | **Chi tiết hồ sơ → Toa thuốc & xét nghiệm** `/records/:id`. Bác sĩ. | Mở hồ sơ đang khám, gửi một toa và một chỉ định hợp lệ. | `POST /api/prescriptions` và `POST /api/lab-requests` trả `503/schema` trên schema gốc. Cùng yêu cầu trên schema đã cập nhật trả `1000`. Sau khi sửa, ghi một lần và đọc lại được trên cloud. |
| WEB-11 | P1 | **Chi tiết hồ sơ → Toa thuốc & xét nghiệm** `/records/:id`. Bác sĩ và bệnh nhân. | Trên schema đã cập nhật, tắt fixture, kê toa thành công rồi mở lại tab. | Sau khi API tạo toa trả `1000`, tab vẫn hiện **“Chưa có dữ liệu toa thuốc hiển thị cho hồ sơ này.”** Luồng đọc toa chỉ dùng `/api/web-fixtures/prescriptions/:id`. Sau khi sửa, toa thật phải xuất hiện khi mở lại hồ sơ và được lọc theo quyền. |
| WEB-12 | P1 | **Mẫu phiếu** `/admin/templates` và `/admin/templates/:code`. Quản trị. | Tạo mẫu mới hoặc mở một mẫu có sẵn rồi lưu tên, thêm phần hoặc thêm câu hỏi hợp lệ. | Trên schema gốc, `POST /api/templates`, `PUT /api/templates/:code`, `POST /api/templates/:code/sections` và `POST /api/templates/sections/:id/questions` trả `503/schema`. Đã bấm **Tạo mẫu** trên Edge và thấy thông báo thiếu cấu trúc hoặc quyền ngay trong hộp thoại. Đọc mẫu vẫn được. Sau khi sửa, lưu và đọc lại được toàn bộ cây mẫu. |
| WEB-13 | P2 | **Vai trò & Quyền** `/admin/roles`. Quản trị. | Thêm một vai trò mới có vai trò cha. | `POST /api/roles` trả `503/schema` trên schema gốc khi gửi `parent_role_id`. Sau khi sửa hoặc giới hạn rõ trên biểu mẫu, vai trò cha phải được lưu và đọc lại đúng. |
| WEB-14 | P2 | **Tài khoản & Phân công nhân viên** `/admin/users`. Quản trị. | Chọn một tài khoản giả khác tài khoản đang dùng, bấm xóa và xác nhận. | `DELETE /api/admin/users/:id` trả `503/schema` trên schema gốc. Tài khoản không được xóa mềm. Sau khi sửa, tài khoản bị ẩn và phiên bị chặn theo hợp đồng, có kiểm tra bảo vệ tài khoản hiện tại. |
| WEB-15 | P2 | **Cơ sở y tế → Phòng** `/admin/facilities`. Quản trị. | Chọn khoa, tạo phòng và điền Mô tả. | `POST /api/rooms` trả `1004` trên schema gốc dù mô tả hợp lệ theo biểu mẫu. Cùng dữ liệu trên schema đã cập nhật trả `1000`. Sau khi sửa, lưu được mô tả hoặc giải thích rõ trường chưa được hỗ trợ ngay trên biểu mẫu. |
| WEB-16 | P2 | **Hộp thư thông báo → Đăng ký thông báo đẩy** `/notifications`. Người dùng đã đăng nhập. | Gửi token thiết bị `web` hợp lệ. | `POST /api/notifications/register_token` trả `503/schema` trên schema gốc. Đọc hộp thư vẫn thành công. Sau khi sửa, xác minh riêng đăng ký token và gửi/nhận push với nhà cung cấp thật. |
| WEB-17 | P1 | **Quên mật khẩu** `/forgot-password`. Người dùng có tài khoản. | Nhập số hợp lệ và yêu cầu OTP trong cấu hình chạy hiện tại. | `POST /api/auth/forgot-password` trả `9999` chung ở cả hai schema cục bộ chạy theo cấu hình production. `OTP_DELIVERY_URL` chưa được đặt trong cấu hình hiện có. Ca OTP dùng adapter kiểm thử đạt; cần cấu hình và xác minh việc nhận mã qua nhà cung cấp thật. |
| WEB-18 | P2 | **Đăng ký** `/signup`. Người dùng mới. | Điền dữ liệu hợp lệ, chọn giới tính **Khác**, gửi đăng ký. | `POST /api/auth/signup` trả `1004` trên schema gốc vì miền giá trị giới tính của database khác lựa chọn trong giao diện. Cùng thao tác chạy được trên schema đã cập nhật. |
| WEB-19 | P2 | **Hồ sơ cá nhân → Chỉnh sửa** `/profile`. Bệnh nhân. | Nhập nghề nghiệp tự do ngoài danh mục cũ và lưu. | `PUT /api/profile` trả `1004` chung trên schema gốc. Ô nhập cho phép văn bản tự do nhưng database chỉ nhận danh mục nghề nghiệp cũ. Sau khi sửa, lưu được văn bản hoặc cung cấp danh mục hợp lệ cùng lỗi đúng trường. |
| WEB-20 | P2 | **Hộp thư thông báo → Bật thông báo đẩy** `/notifications`. Người dùng đã đăng nhập. | Trên schema đã cập nhật, cấp quyền thông báo cho Edge rồi bấm bật thông báo đẩy. | UI báo đăng ký thành công sau khi lưu chuỗi `web_token_…` tự tạo tại trình duyệt. Luồng này chưa lấy token từ nhà cung cấp push. Tiêu chí sửa là lấy token thiết bị và xác minh gửi/nhận một thông báo từ nhà cung cấp thật. |

## Kết quả bộ API và lỗi kiểm thử cần xử lý riêng

Bộ API upstream ở commit `d261dbfacd58b6a9265816f2153f120687e97c20` chạy **1.728 ca**, đạt **1.659**, còn **69** ca đỏ. Các mục sau ghi chênh lệch có thể tái hiện trong test. Cần đối chiếu hợp đồng trước khi đổi hành vi ứng dụng, nhất là những ca có thiết lập dữ liệu hoặc kỳ vọng mâu thuẫn.

| ID | Trang hoặc luồng liên quan | Ca | Kết quả thực tế |
| --- | --- | --- | --- |
| API-01 | `/admin/users` · Phân trang tài khoản | `W2-GLU-02` | Test tạo sáu tài khoản dưới một vai trò nhưng hai request phân trang thiếu bộ lọc `role_id`. Kết quả có thêm ID ngoài tập sáu tài khoản. Cần lọc theo vai trò đã tạo hoặc so sánh với dữ liệu nền của danh sách toàn hệ thống. |
| API-02 | `/admin/templates/:code` · Xóa mẫu có phần và câu hỏi | `W4-TDL-04` | Bên trong ca, lệnh xóa trả `1000` và các phép thử sửa phần/câu hỏi đã xóa đòi `9992`. Hàm lại trả kết quả của lệnh xóa cho assertion ngoài vốn đòi `9992`. Cần sửa giá trị dùng cho assertion cuối. |
| API-03 | `/patient/intake` · Sàng lọc thiếu câu trả lời | `W6-CLS-03` | Ca dùng `classify(undefined)` nhưng helper thay `undefined` bằng bộ câu trả lời hợp lệ. Do đó nhận `1000` thay vì `1002`. Cần gửi body thật sự thiếu `answers`. |
| API-04 | `/records/:id` · Quyền đọc chi tiết và tóm tắt | `W6-MRG-03`, `W6-MRS-03` | Test kỳ vọng `1009` nhưng dùng tài khoản bệnh nhân B để đọc hồ sơ do chính test gán cho B. Đây là lỗi thiết lập ca kiểm thử. Cần tạo hồ sơ của A rồi dùng phiên B để kiểm tra. |
| API-05 | `/patient/tracking/lesions` · Sửa, xóa đợt và thêm, sửa, xóa vị trí | `W8-LEU-26`, `W8-LEX-10`, `W8-LOC-23`, `W8-LOU-25`, `W8-LOX-10` | API trả `1010` khi lặp thao tác. Tiêu đề các ca cũng ghi `1010`, nhưng assertion đang đòi `1000`. Cần thống nhất kỳ vọng. |
| API-06 | `/library` và `/patient/intake/attach` · Tải nhiều ảnh | `W9-ATM-05` | Gửi ảnh hợp lệ mà thiếu `user_id`. API lấy người dùng từ phiên và trả `1000`, test đòi `1002`. Cần thống nhất hợp đồng về việc `user_id` có bắt buộc hay không. |
| API-07 | `/records/:id` và bước đính kèm · Gắn ảnh theo lô | `W9-AIB-11` | Test ghi một liên kết đơn rồi mới gửi lô trùng, nhưng chụp danh sách gốc trước cả lần ghi đơn. Liên kết được ghi hợp lệ bị đếm nhầm thành phát sinh từ lô. Cần lấy danh sách gốc ngay trước request gửi lô. |
| API-08 | `/patient/tracking/uas7` · Tổng hợp tuần | `W9-U7W-01`, `W9-U7W-02` | Hai ca nạp điểm của ngày hiện tại, rồi kỳ vọng tuần có `0` điểm. Ví dụ `W9-U7W-01` nhận `1` ngày, `3` điểm. Cần thống nhất khoảng ngày và tách ca tuần có dữ liệu khỏi ca tuần trống. |
| API-09 | `/records/:id` · Toa thuốc và xét nghiệm | 55 ca `W10-PRS`, `W10-LRQ`, `W10-LRS` | Các ca lỗi `TypeError` khi đọc `patient.userId`. Fixture dùng `accounts.patientA` nhưng khởi tạo bệnh nhân chính tại `accounts.patient`. Sửa setup rồi chạy lại để xác định lỗi tính năng thực sự. |

Các ca thuộc API-09 có cùng lỗi fixture:

- Kê toa `W10-PRS` · 01–04, 06, 08–10, 12–14, 16–19, 21–27.
- Chỉ định xét nghiệm `W10-LRQ` · 01–04, 06, 08–10, 12–14, 16–18, 20–26.
- Xem kết quả xét nghiệm `W10-LRS` · 01–07, 11–15.

## Bằng chứng và điều kiện bàn giao

- [Nhật ký rà soát theo trang, vai trò và thao tác](.data/handover-audit-browser-verified.json) gồm **213 lượt mở trang hoặc tab**, **50 phép thử API từ trình duyệt** và **4 lượt gửi trực tiếp qua giao diện**. Đã kiểm quản trị, bác sĩ, điều dưỡng, bệnh nhân và kỹ thuật viên trên hai bản sao, cùng 8 lượt mở trang trên cloud thật bằng tài khoản quản trị. Các request ghi nghiệp vụ chỉ chạy trên database tạm. Bản dump lúc bàn giao có cùng SHA-256 với schema gốc dùng để thử.
- [Bộ kiểm thử web Edge desktop và mobile](.data/runs/web-7f6137a85fbb06ad/EVIDENCE_SUMMARY.json) đã hoàn tất trên schema cloud đã cập nhật. Có **54 endpoint qua giao diện với API thật**, **44 gọi trực tiếp API thật** và **2 dùng fixture**.
- [Bộ kiểm tra web bổ sung](.data/handover-web-smoke.log) đạt **7/7**. [Bộ kiểm thử API đầy đủ](.data/runs/834852a9ad82e1b70ef892cd/summary.json) và [chi tiết từng ca](.data/runs/834852a9ad82e1b70ef892cd/results.json) ghi cùng 69 ca lỗi của lần chạy trước. Các tệp trong `.data` lưu cục bộ.
- [Thiết kế](.data/handover-design.log) đạt **9/9** nhóm và [prototype mô phỏng](.data/handover-prototype.log) đạt **16/16** nhóm. Hai bộ này xác minh giao diện riêng, còn khả năng lưu dữ liệu được kiểm tra qua web và API thật.
- Ca hồi quy treo ở **“Đang đăng nhập…”** đã qua với tài khoản bệnh nhân giả dùng ID vai trò `4`, cùng cách đánh số vai trò trên cloud. Đây là mục đã xác minh, không tính là lỗi còn mở.
- Tại thời điểm rà soát ban đầu, cổng 4173 báo `schema_ready=false`. Bản cập nhật phía trên chuyển các luồng chính sang các bảng cloud gốc và kiểm tra tình trạng schema theo chế độ chạy hiện tại.
