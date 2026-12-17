# DrMayDay · Kế hoạch hoàn thành UI

## Mục tiêu và phạm vi

Xây dựng UI web responsive để quản trị, bệnh nhân, điều dưỡng và bác sĩ thực hiện ca khám HS-01 qua các phiên độc lập, từ cấu hình cơ sở và mẫu phiếu đến hoàn tất lượt khám và xem lại kết quả. Mở rộng từ ca chính sang các ca ngoại lệ và đối chiếu đủ 100 thao tác API trong danh mục. Các thao tác nền như làm mới phiên được kiểm thử qua hành vi thực tế của UI.

- [Đặc tả màn hình, chuyển trang và ma trận API](docs/SCREEN_FLOW.md)
- [Kịch bản diễn tập HS-01 và các nhánh A1–A10](docs/WORKFLOW_WALKTHROUGH.md)
- [Đặc tả API](docs/API_SPEC.md)

**Điểm xuất phát.** Workspace hiện có backend trong `apps/api`. Luồng màn hình đã được rà theo tài liệu và handler. Các mục dưới đây là công việc còn phải thực hiện.

## Bước 1 · Dựng prototype tương tác

**Mục tiêu:** Bốn vai trò có thể bấm xuyên suốt ca HS-01 trên desktop và mobile.

- [ ] Tạo bộ dữ liệu giả gồm QT Mai, ĐD Linh, BS Minh, BS Vy và BN An. Dùng cùng mã HS-01 để nối các màn hình. Chuẩn bị các trạng thái chờ tiếp nhận, đang khám và đã hoàn tất, một tuần UAS7 thiếu ngày và một chỉ định đang chờ kết quả.
- [ ] Dựng khung đăng nhập, điều hướng theo vai trò và màn hình đích của mỗi vai trò. Chuẩn bị cách mở riêng từng phiên khi diễn tập.
- [ ] Nối luồng QT từ **Cơ sở y tế** đến **Tài khoản**, phân công nhân viên và mở mẫu phiếu đã xem trước. Chuẩn bị quy tắc sàng lọc giả lập để BN mở đúng mẫu.
- [ ] Nối luồng BN từ **Hồ sơ của tôi** qua sàng lọc, nhập phiếu, xem lại, gửi và gắn ảnh. Bảo đảm bấm **Sửa** từ trang xem lại quay đúng nhóm trường.
- [ ] Nối luồng ĐD từ hàng đợi đến tổng quan, câu trả lời và ảnh. Bàn giao qua cùng hồ sơ trong hàng đợi. Khi BS tiếp nhận, ĐD thấy trạng thái và phân công mới sau khi tải lại.
- [ ] Nối luồng BS từ hàng đợi đến tiếp nhận, xem theo dõi, kê toa, chỉ định và hoàn tất. Nối luồng BN mở thông báo để xem lại hồ sơ, toa, kết quả và hướng dẫn.
- [ ] Bổ sung đường quay lại theo điểm vào, gồm hàng đợi, lịch sử bệnh nhân, kết quả tìm kiếm và hộp thư. Thử nút **Quay lại**, Back trình duyệt, hủy biểu mẫu và mở trực tiếp màn hình chi tiết.
- [ ] Chạy ca HS-01 với bốn vai trò trên desktop và mobile. Ghi lại màn hình bị cụt, thiếu nút, thiếu dữ liệu hoặc mất ngữ cảnh. Sửa và chạy lại các bước liên quan.

**Đầu ra và tiêu chí đạt:** Prototype tương tác và biên bản một lượt chạy trên hai bố cục. Có thể hoàn thành HS-01 qua nút hiển thị. Mỗi lần quay lại đều có đích rõ ràng và phục hồi bộ lọc, trang, tab hoặc dữ liệu đang nhập theo đặc tả.

## Bước 2 · Thiết kế giao diện chi tiết

**Mục tiêu:** Chuyển prototype đã duyệt thành thiết kế đủ chi tiết để triển khai.

- [ ] Chuẩn hóa khung trang, điều hướng theo vai trò, tiêu đề, hành động chính, bảng, thẻ mobile, bộ lọc, phân trang, tab, ngăn chi tiết, hộp thoại và thông báo lỗi.
- [ ] Hoàn thiện bố cục desktop/mobile cho mười nhóm màn hình trong ma trận. Định nghĩa thông tin nào nằm trong danh sách, chi tiết hoặc ngữ cảnh được cấp quyền. Màn hình mobile phải dùng được khi bàn phím ảo mở.
- [ ] Chốt nhãn tiếng Việt, thứ tự trường, trường bắt buộc, mặc định, đơn vị, lỗi tại trường và cách hỏi xác nhận. Đặc tả rõ câu hỏi phụ thuộc, lọc năm sinh một mốc hoặc khoảng, phân công theo cây cơ sở và dòng thuốc/xét nghiệm có thể thêm bớt.
- [ ] Thiết kế các trạng thái tải, rỗng, mất mạng, bị từ chối, phiên hết hạn, thao tác đang gửi và thành công. Chuẩn bị ảnh tải được nhưng gắn lỗi, tuần UAS7 thiếu ngày, mẫu đã dùng và tiếp nhận đồng thời.
- [ ] Chốt độ tương phản, thứ tự Tab, focus khi mở/đóng lớp phủ, nhãn cho trình đọc màn hình và chỉ báo đọc được khi lỗi hoặc trạng thái thay đổi.
- [ ] So lại thiết kế với ma trận màn hình–API và các ca A1–A10. Gắn từng hành động với điều kiện vai trò, trạng thái, đích đến và kết quả sau khi lưu hoặc hủy.

**Đầu ra và tiêu chí đạt:** Bộ thiết kế và đặc tả hành vi cho hai bố cục. Mỗi thao tác trong phạm vi có điểm vào, trạng thái, nhãn và kết quả xác định. Các bước nhạy cảm có quy tắc hiển thị theo quyền.

## Bước 3 · Xây frontend và tích hợp API

**Mục tiêu:** Chạy được các luồng đã duyệt trên frontend thử nghiệm với backend và dữ liệu giả lập có kiểm soát.

### Nền tảng

- [ ] Chốt cấu trúc frontend phù hợp workspace, cách cấu hình URL dịch vụ và môi trường thử nghiệm. Thêm lệnh chạy và build frontend theo cách nhất quán với repo.
- [ ] Dựng định tuyến theo vai trò, lớp gọi API và xử lý response `code` kể cả HTTP 200. Chuẩn bị trạng thái tải, thử lại, refresh dùng chung cho các yêu cầu đồng thời và dọn phiên khi đăng xuất.
- [ ] Định nghĩa cơ chế quay lại theo điểm vào, khôi phục ngữ cảnh danh sách, kiểm tra thay đổi chưa lưu và xử lý liên kết trực tiếp. Giữ nội dung nhạy cảm khỏi URL điều hướng, log, analytics và bộ nhớ lưu lâu dài.
- [ ] Xây thành phần dùng chung cần cho ca chính. Kiểm tra bàn phím, focus, kích thước mobile và dữ liệu rỗng ngay khi tích hợp từng màn hình.

### Tích hợp theo chặng

| Chặng | Công việc | Điều kiện qua chặng |
|---|---|---|
| 3.1 · Tài khoản và thiết lập | Tích hợp đăng ký, đăng nhập, khôi phục, hồ sơ cá nhân và phiên. Hoàn thiện cơ sở, tài khoản, vai trò/quyền, phân công và mẫu phiếu. | Bốn vai trò vào đúng workspace. Phân công theo cấp cha và mẫu có thể mở lại sau khi lưu. |
| 3.2 · Phiếu khám và ảnh | Tích hợp sàng lọc, câu hỏi điều kiện, xem lại, tạo hồ sơ, tải tệp và gắn ảnh. Nối chi tiết hồ sơ và lịch sử. | BN gửi HS-01; ĐD đọc được đúng câu trả lời và ảnh. Thử lại liên kết ảnh dùng ID đã tải và đọc lại trước khi ghi. |
| 3.3 · Hàng đợi và tiếp nhận | Tích hợp lọc, phân trang, trạng thái, chi tiết, tiếp nhận, sửa câu trả lời theo quyền và hủy. Nối bộ tìm bệnh nhân theo khả năng của môi trường. | ĐD và BS thấy cùng hồ sơ. Khi hai BS cùng tiếp nhận, một người thành công và người kia thấy trạng thái mới. |
| 3.4 · Theo dõi, chỉ định và hoàn tất | Tích hợp UAS7, tổn thương, toa, xét nghiệm, thông báo và hoàn tất. Kiểm tra các thao tác ghi theo trạng thái hồ sơ. | BN và nhân viên có quyền xem đúng dữ liệu. BS được phân công gửi chỉ định và hoàn tất. BN mở lại hồ sơ từ lịch sử hoặc hộp thư. |
| 3.5 · Mở rộng A1–A10 | Hoàn thiện các ca quản trị, xóa/gỡ, OTP, phân quyền, lịch sử, lọc và thao tác ngoại lệ. Ghi kết quả cho từng dòng ma trận. | Mỗi thao tác API có bước thực thi và kết quả quan sát. Ghi riêng trạng thái tích hợp thật, mô phỏng hoặc còn chặn. |

### Phụ thuộc cần giải quyết song song

| Điểm phụ thuộc | Trong prototype hoặc môi trường thử | Điều kiện đưa vào bản phát hành có chức năng đó |
|---|---|---|
| Tìm và tạo bệnh nhân | Mô phỏng hai thao tác theo kịch bản và ID fixture ổn định. | Có handler, quyền truy cập và hợp đồng tìm kiếm bảo vệ từ khóa có thông tin định danh. |
| Đọc lại toa | Hiển thị dữ liệu giả ấn định theo hồ sơ sau bước xác nhận gửi. | Có nguồn đọc lại được cấp quyền để phiên khác tải chi tiết toa sau khi mở lại hồ sơ. |
| Kết quả xét nghiệm | Nạp kết quả fixture theo ID mục chỉ định để thử chuyển trạng thái. | Có nguồn nhập/trả kết quả đã xác minh khi luồng phát hành bao gồm việc trao đổi kết quả thật. |
| Quy tắc sàng lọc → mẫu | Nạp quy tắc fixture với mã mẫu và mã câu hỏi thực dùng trong ca thử. | Có cấu hình hoặc quy trình quản lý liên kết được duyệt và kiểm thử theo cách vận hành thật. |
| Phạm vi đọc của nhân viên | Dùng hồ sơ cùng và khác phạm vi để thử. Ghi rõ chỗ handler hiện cho phép rộng. | Server thực thi phạm vi đã duyệt trên hồ sơ, ảnh, kết quả, dữ liệu theo dõi và đích thông báo. |
| OTP và push | Dùng môi trường hoặc fixture riêng cho thử gửi, hết hạn và quyền thiết bị. | Xác minh gửi/nhận trong môi trường đích và kiểm tra nội dung thông báo chung. |
| Rà hồ sơ và theo dõi sau hoàn tất | ĐD bàn giao qua hàng đợi. BN ghi UAS7 và tổn thương khi HS-01 đang khám. | Chốt thêm trạng thái và hợp đồng chỉ khi phạm vi phát hành yêu cầu bàn giao riêng hoặc cho ghi theo dõi sau hoàn tất. |

**Đầu ra và tiêu chí đạt:** Bản frontend chạy được trên môi trường thử nghiệm và bảng trạng thái tích hợp. Ca HS-01 chạy xuyên suốt. Chức năng trong phạm vi dùng dữ liệu thật phải kết nối nguồn đã xác minh và qua kiểm tra quyền.

## Bước 4 · Kiểm thử và sửa lỗi

**Mục tiêu:** Xác minh luồng liên vai trò, quyền, độ phủ API và khả năng phục hồi.

- [ ] Chạy HS-01 trên desktop và mobile bằng các phiên QT, BN, ĐD và BS độc lập. Đối chiếu sau mỗi bàn giao ID hồ sơ, trạng thái, phân công và dữ liệu người sau đọc được.
- [ ] Thực hiện A1–A10. Với mỗi API, ghi thao tác khởi phát, vai trò, trạng thái đầu/cuối, kết quả mong đợi/thực tế, nguồn dữ liệu và bằng chứng. Đối chiếu đủ 93 thao tác chính và 7 thao tác từ test. Health và test identity thuộc bộ kiểm tra vận hành riêng.
- [ ] Thử tìm BN trùng/không khớp, OTP hết hạn, tiếp nhận tranh chấp, mất phản hồi khi lưu, tải tệp và gắn ảnh lỗi, ngày UAS7 trùng hoặc tuần thiếu, lỗi khi sửa mẫu đã dùng và từ chối xóa cơ sở có phụ thuộc.
- [ ] Thử từ phiên khác vai trò hoặc khác phạm vi. Mở trực tiếp hồ sơ, nội dung ảnh, kết quả và thông báo bằng ID giả. Kiểm tra server từ chối và UI xử lý được phản hồi lỗi.
- [ ] Kiểm tra nút Back, tải lại, liên kết sâu, mất mạng, focus, bàn phím và mức thu phóng. Kiểm tra URL, log, vùng lưu trữ trình duyệt và push preview với dữ liệu giả có dấu nhận biết.
- [ ] Ưu tiên sửa lỗi làm gián đoạn ca, lỗi quyền và mất dữ liệu. Sau mỗi sửa, chạy lại cả bước lỗi và bước bàn giao liền sau để phát hiện hồi quy.

**Đầu ra và tiêu chí đạt:** Báo cáo HS-01 theo thiết bị/vai trò, kết quả đối chiếu 100 thao tác và danh sách lỗi đã xử lý hoặc ghi nhận. Mỗi chức năng trong phạm vi phát hành có kết quả kiểm thử trên backend thử nghiệm. Kết quả mô phỏng được ghi riêng.

## Bước 5 · Nghiệm thu UI và bàn giao

**Mục tiêu:** Người dùng đại diện hoàn thành công việc thực tế trên UI của vai trò mình.

- [ ] Chuẩn bị môi trường nghiệm thu, tài khoản và fixture đặt lại được. Soạn kịch bản giao theo vai trò với mục tiêu công việc, dữ liệu đầu vào và kết quả cần thấy.
- [ ] Mời đại diện QT, BN, ĐD và BS chạy ca HS-01 và các ca ngoại lệ liên quan. Ghi nhận lỗi thao tác, điểm cần hướng dẫn, kết quả trên desktop/mobile và phản hồi về nhãn.
- [ ] Sửa các vấn đề cản trở và chạy lại các ca bị ảnh hưởng. Chốt phạm vi phát hành và quyết định xử lý chức năng còn phụ thuộc.
- [ ] Bàn giao bản build, cách chạy frontend, cấu hình môi trường cần thiết, tài liệu thao tác, bảng kết quả kiểm thử và danh sách giới hạn đã thống nhất.

**Tiêu chí hoàn thành UI:** Bốn vai trò thực hiện được ca khám và mở lại hồ sơ theo quyền. Các nhóm màn hình trong phạm vi dùng được trên desktop/mobile. Ma trận 100 thao tác có kết quả đối chiếu và bằng chứng tương ứng. Không còn lỗi chặn ca khám, mất dữ liệu hoặc lộ dữ liệu trong phạm vi phát hành. Đại diện nghiệp vụ đã nghiệm thu phiên bản bàn giao.
