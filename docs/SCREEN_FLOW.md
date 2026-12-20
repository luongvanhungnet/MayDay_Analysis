# DrMayDay · Luồng màn hình và đặc tả UX

Tài liệu bàn giao thiết kế cho web responsive. Tất cả tên, dữ liệu và tình huống minh họa bên dưới đều là giả lập. Hợp đồng tham chiếu là [Đặc tả API](API_SPEC.md), [chênh lệch bộ test](TEST_SPEC_DIFF.md) và route trong [dịch vụ NestJS](../apps/api/src/main.ts).

## Điều hướng và bố cục

```mermaid
flowchart LR
    A["Đăng nhập"] --> R{"Vai trò"}
    A --> B["Đăng ký"]
    A --> C["Quên mật khẩu → OTP → Mật khẩu mới"]
    R --> P["Bệnh nhân · Hồ sơ của tôi"]
    P --> I["Sàng lọc → Phiếu khám → Xem lại → Gửi"]
    P --> F["Theo dõi · UAS7, tổn thương, xét nghiệm"]
    R --> S["Nhân viên y tế · Hàng đợi khám"]
    S --> H["Hồ sơ · Tổng quan, câu trả lời, ảnh"]
    S --> D["Bác sĩ · Tìm hoặc tạo bệnh nhân"]
    D --> H
    H --> T["Bác sĩ được phân công · Toa thuốc, xét nghiệm, hoàn tất"]
    R --> M["Quản trị"]
    M --> U["Tài khoản → Vai trò, quyền, phân công"]
    M --> V["Chi nhánh → Khoa → Phòng"]
    M --> W["Mẫu phiếu → Phần → Câu hỏi → Xem trước"]
    R --> N["Thông báo · Hồ sơ cá nhân · Đăng xuất"]
```

```mermaid
flowchart TD
    A["Phiếu khám"] --> B["Xem lại các câu đang hiển thị"]
    B --> C["Gửi phiếu và lấy ID câu trả lời"]
    C --> D["Tải ảnh đã xem trước"]
    D --> E["Gắn ảnh vào câu trả lời"]
    E -->|Thành công| F["Mở hồ sơ"]
    E -->|Lỗi hoặc mất kết nối| G["Đọc lại ảnh đã gắn"]
    G -->|Còn ảnh chưa gắn| E
    G -->|Đã gắn đủ| F
```

- **Desktop.** Thanh điều hướng theo vai trò bên trái, tiêu đề và hành động chính trên cùng. Danh sách có bộ lọc phía trên, phân trang phía dưới và ngăn chi tiết bên phải. Trong hồ sơ, đặt trạng thái và bác sĩ phụ trách ở đầu, rồi đến các tab **Tổng quan**, **Câu trả lời**, **Ảnh**, **Tổn thương** và **Toa thuốc & xét nghiệm** theo quyền.
- **Mobile.** Điều hướng thu gọn trong **Menu**, giữ **Thông báo** ở đầu trang. Dùng thẻ một cột cho hàng đợi và kết quả tìm kiếm. Bộ lọc mở thành bảng trượt có **Áp dụng** và **Xóa bộ lọc**. Chi tiết chiếm toàn màn hình, nút quay lại khôi phục bộ lọc, trang và vị trí cuộn. Tab hồ sơ chuyển thành mục chọn có nhãn. Hành động chính ở cuối biểu mẫu, giữ trong tầm tay khi cuộn và tránh che trường đang nhập.
- Dùng nhãn luôn hiển thị, nhóm trường theo chủ đề, một hành động chính mỗi màn hình, lỗi ngay cạnh trường và bước xem lại trước khi gửi dữ liệu lâm sàng. Hỗ trợ bàn phím, focus rõ ràng, đưa focus tới lỗi đầu tiên hoặc tiêu đề khi chuyển màn hình, giữ focus trong hộp thoại và trả focus về nút mở khi đóng. Thông báo trạng thái tải/lưu cho trình đọc màn hình. Giữ dữ liệu nhập trong bộ nhớ qua lỗi có thể phục hồi và hỏi trước khi rời chỉnh sửa chưa lưu.
- Mỗi danh sách có trạng thái đang tải, rỗng, bị từ chối và lỗi có **Thử lại**. Hộp thoại phá hủy nêu đối tượng và hậu quả, chẳng hạn **Gỡ ảnh khỏi câu trả lời** giữ tệp trong thư viện, còn **Xóa tệp ảnh** loại bỏ tệp nếu đủ điều kiện.

## Màn hình và hành vi

### Tài khoản và phiên

**Đăng nhập** dùng **Số điện thoại** và **Mật khẩu**, có nút hiện mật khẩu, liên kết **Đăng ký** và **Quên mật khẩu**. Đăng ký hiển thị họ tên, điện thoại, giới tính và mật khẩu. Khôi phục gồm nhập điện thoại, gửi mã rồi nhập OTP, mật khẩu mới và xác nhận. OTP hết hạn giữ số điện thoại trên màn hình, xóa mã cũ và cho gửi lại. Hồ sơ cá nhân mở dạng xem, chuyển sang **Chỉnh sửa** hoặc **Đổi mật khẩu**. Làm mới phiên chạy nền, dùng chung một lần làm mới cho các yêu cầu đồng thời. Phiên hết hạn đưa về đăng nhập, và thao tác ghi có kết quả chưa rõ cần đối chiếu trước khi gửi lại. Đăng xuất dọn dữ liệu phiên và dữ liệu nhạy cảm trong bộ nhớ.

### Tài khoản, quyền và cơ sở

**Tài khoản** dùng vai trò và phân trang từ API. Chọn hàng mở ngăn chi tiết. **Thêm nhân viên** khởi động từ danh sách, còn tạo tài khoản quản trị chung đi qua biểu mẫu tương ứng. Đổi vai trò hoặc ngừng hoạt động phải hiển thị tên và vai trò đích trước khi xác nhận. **Phân công** chọn **Chi nhánh → Khoa → Phòng**. Khi đổi chi nhánh, xóa khoa và phòng không còn hợp lệ. Khi đổi khoa, xóa phòng không còn hợp lệ.

**Vai trò & quyền** hiển thị danh mục và các quyền đã cấp cho vai trò được chọn. Hộp thoại **Thu hồi quyền** nêu rõ tên vai trò, quyền và tác động tới người dùng thuộc vai trò. **Cơ sở y tế** có cùng thứ bậc, lọc khoa theo chi nhánh và phòng theo khoa. Chi tiết từng cấp có hành động thêm, sửa, xóa theo quyền. Khi bị chặn do phụ thuộc, giữ mục hiện tại và hiển thị lý do. Lọc chữ tại chỗ chỉ dùng cho danh mục tham chiếu đã tải đủ. Nếu lọc trên một trang, ghi **Chỉ lọc trang này**. Tìm chữ toàn danh mục cần API riêng khi danh sách chưa tải đủ.

### Tìm bệnh nhân, hàng đợi và phiếu khám

- **Tìm bệnh nhân** là biểu mẫu riêng cho bác sĩ. Nhập **Họ tên hoặc số điện thoại**, tùy chọn **Giới tính**, mặc định một ô **Năm sinh** gửi `min_year`. Mở **Khoảng năm sinh** để nhập hai mốc, kiểm tra thứ tự trước khi gửi. Bấm **Tìm kiếm** mới gửi `keyword`, bộ lọc và phân trang. Tìm mới về trang đầu. Khi quay lại từ hồ sơ giữ bộ lọc, trang và vị trí bằng bộ nhớ phiên giao diện. Hàng kết quả chỉ hiện ví dụ **Nguyễn Mẫu An · 1994 · ••••0123**. Trùng tên yêu cầu chọn rõ người; trùng số khi tạo giữ biểu mẫu và cho quay lại đối chiếu. Kết quả rỗng có **Tạo bệnh nhân**. Cả hai route tìm/tạo đang chặn tích hợp trực tiếp, dùng dữ liệu giả lập để duyệt thiết kế.
- **Hàng đợi khám** dùng **Trạng thái**, **Bệnh nhân đã chọn** (`patient_id`) và `page/limit`. Chọn bệnh nhân từ ngữ cảnh đã được xác thực hoặc bộ tìm bệnh nhân khi tích hợp xong. Hàng có mã hồ sơ, tên tối thiểu, thời điểm, trạng thái và phân công. Trạng thái gồm **Bản nháp**, **Chờ tiếp nhận**, **Đang khám**, **Đã hoàn tất**, **Đã hủy**. Hàng đợi mặc định theo API loại mục đã hủy. Bệnh nhân vào **Hồ sơ của tôi** qua lịch sử của mình.
- **Phiếu khám** tải câu hỏi sàng lọc, gửi đáp án để nhận phân loại, rồi mở mẫu tương ứng. Hiển thị chỉ dẫn theo kết quả API. Dùng kiểu câu hỏi, thứ tự, lựa chọn, vai trò nhập và điều kiện cha từ mẫu. Khi đổi đáp án cha, đánh giá lại nhánh, bỏ lỗi trên trường đã ẩn và loại đáp án ẩn khỏi bước xem lại và payload. Giữ nháp trong bộ nhớ. Bệnh nhân, bác sĩ hoặc điều dưỡng tạo phiếu theo quyền. Hồ sơ do bác sĩ tạo được phân công cho bác sĩ đó và chuyển **Đang khám**, các vai trò còn lại tạo **Chờ tiếp nhận**.
- **Hồ sơ** đọc chi tiết, tóm tắt và câu trả lời theo tab. Bác sĩ tiếp nhận mục đang chờ. Nếu đã có người nhận hoặc trạng thái cũ, tải lại chi tiết và hàng đợi, hiển thị trạng thái và phân công mới rồi cập nhật các nút. Bác sĩ được phân công hoàn tất với hướng dẫn hoặc hủy khi đang khám. Bệnh nhân có thể hủy hồ sơ của mình đang chờ. Quản trị có thể hủy hồ sơ mở hoặc xóa mềm qua hành động quản trị riêng. Điều dưỡng xem theo phạm vi đã duyệt và không có nút tiếp nhận, đặt chỉ định hoặc hoàn tất.

### Theo dõi và chỉ định

- **UAS7** kiểm tra đủ điều kiện khi mở tab. Nếu đủ, hiển thị ngày, **Điểm ngứa** và **Điểm sẩn phù** từ 0–3, ghi chú tùy chọn. Chặn ngày tương lai, tải lại lịch sử khi báo trùng ngày. BS và ĐD mở **UAS7** từ hồ sơ đang xem, với bệnh nhân được lấy từ hồ sơ và chỉ có chế độ đọc. Tab **Tuần** chọn ngày đầu tuần, hiển thị khoảng bảy ngày, điểm do API trả và **Số ngày đã ghi**. Ví dụ **12 điểm · 4/7 ngày đã ghi**, đánh dấu ba ngày **Chưa ghi**, ghi rõ **Tuần chưa đủ dữ liệu** và tránh diễn giải phân mức như tuần hoàn chỉnh.
- **Toa thuốc & xét nghiệm** có dòng thêm/bỏ, ghi chú và bước **Xem lại** trước khi gửi. Toa gồm tên thuốc, liều, tần suất, thời gian dùng và hướng dẫn; chỉ định gồm tên xét nghiệm và mô tả. Bác sĩ được phân công thao tác khi hồ sơ đang khám. Một hồ sơ chỉ tạo một toa theo handler hiện tại. Kết quả xét nghiệm hiển thị cùng danh sách chỉ định, phân biệt **Chờ kết quả** với giá trị đã có, đơn vị, khoảng tham chiếu và ghi chú. Bảng chỉ định cho phép tối đa 20 dòng, toa tối đa 30.
- **Ảnh** hiển thị bản xem trước và trạng thái từng tệp. Tải một ảnh hoặc nhiều ảnh, lưu ID tệp đã tải, sau đó gắn vào ID câu trả lời đã lưu. Hiển thị riêng **Đã tải lên** và **Đã gắn vào câu trả lời**. Khi lỗi gắn một phần qua các yêu cầu riêng, hoặc phản hồi bulk không rõ, đọc lại liên kết rồi thử lại phần thiếu với ID tệp cũ. Handler bulk dùng giao dịch. Tải ảnh qua yêu cầu xác thực và thu hồi URL blob khi đóng. Danh sách tệp chỉ mở trong ngữ cảnh được cấp quyền.
- **Tổn thương** đi từ **Đợt tổn thương → Vị trí cơ thể → Dòng thời gian ảnh**, có bộ chọn bệnh án liên quan. Ví dụ **Đợt A → Cẳng tay trái → Ảnh mốc ban đầu**. Phiếu đợt/vị trí có tên, mô tả, thời điểm và thông tin bối cảnh tùy chọn. Thêm ảnh từ tệp đã tải, chọn vị trí, thời điểm và mốc; dùng nhãn thân thiện ánh xạ giá trị API. Xóa đợt/vị trí phải báo ảnh và vị trí liên quan sẽ bị gỡ khỏi dòng thời gian. Hồ sơ nhân viên có tab đợt theo bệnh án.
- **Thông báo** là hộp thư của người dùng, hiển thị loại chung, thời điểm và trạng thái đã đọc. Có **Đánh dấu đã đọc**, **Xóa**, **Mở hồ sơ** nếu đích qua kiểm tra quyền. **Bật thông báo** mới xin quyền trình duyệt, sau khi được cấp mới đăng ký token. Khi bị từ chối, vẫn dùng hộp thư. Bản xem trước push chỉ hiện nội dung chung như **Bạn có thông báo mới**.

### Mẫu phiếu

Danh sách mẫu có phân trang. Chi tiết desktop dùng cây **Mẫu → Phần → Câu hỏi**, biểu mẫu chỉnh sửa và nút **Xem trước**. Mobile mở từng cấp, có đường dẫn quay lại và nút lưu. Chỉnh tên, mã khi tạo, trạng thái, loại hồ sơ, tiêu đề phần, vai trò nhập, thứ tự, kiểu câu hỏi, đáp án và quy tắc hiển thị theo câu cha. Preview chuyển vai trò, thử các giá trị đáp án và kiểm tra nhánh ẩn, thứ tự, tham chiếu và vòng lặp trước khi lưu. Với mẫu đã dùng, hướng người quản trị sang **Sao chép thành mã mới** khi cần đổi cấu trúc. Dùng các lệnh tạo mẫu, phần, câu hỏi, ánh xạ câu cha sang ID mới và đối chiếu bản lưu trước khi tiếp tục nếu lỗi giữa chừng. Kiểm tra quyền và giới hạn sửa từng thao tác của API.

## Chuyển màn hình và quay lại

Các nút dưới đây dùng cùng nhãn trên desktop và mobile. Desktop có thể mở chi tiết trong ngăn bên hoặc trong tab hồ sơ. Mobile mở màn hình riêng, với nút **Quay lại** ở đầu. Mỗi bước ghi rõ hành động tiếp theo và điểm quay về.

| Màn hình hiện tại | Bấm gì và đi đâu | Quay lại hoặc hủy |
|---|---|---|
| **Đăng nhập** | **Đăng nhập** → trang chính theo vai trò. **Đăng ký** → biểu mẫu đăng ký. **Quên mật khẩu** → nhập số điện thoại. | **Về đăng nhập** hiện ở màn hình đăng ký và khôi phục. Đăng ký thành công hiển thị xác nhận trên trang đăng nhập. |
| **Khôi phục mật khẩu** | **Gửi mã** → nhập OTP và mật khẩu mới. **Đặt lại mật khẩu** → đăng nhập khi thành công. **Gửi lại mã** giữ nguyên màn hình và làm mới bước nhập OTP. | **Đổi số điện thoại** → bước nhập số, giữ số đã nhập và xóa OTP cũ khỏi biểu mẫu. **Về đăng nhập** kết thúc luồng. |
| **Hồ sơ cá nhân** | **Chỉnh sửa** hoặc **Đổi mật khẩu** → biểu mẫu tương ứng. **Lưu** thành công → chi tiết hồ sơ cá nhân. | **Hủy** → chi tiết. **Quay lại** từ chi tiết → màn hình đã mở hồ sơ cá nhân. |
| **Hồ sơ của tôi** | **Tạo phiếu khám** → sàng lọc. Bấm hàng hồ sơ → **Tổng quan**. **Theo dõi** → chọn **UAS7**, **Tổn thương** hoặc hồ sơ để mở **Xét nghiệm**. | **Quay lại hồ sơ của tôi** từ chi tiết hoặc theo dõi, khôi phục vị trí danh sách. |
| **Sàng lọc → Phiếu khám → Xem lại** | **Tiếp tục** mở bước sau khi hợp lệ. **Xem lại** mở trang rà soát. **Sửa** bên từng nhóm đưa về đúng nhóm. **Gửi phiếu** thành công mở hồ sơ vừa tạo; nếu đã chọn ảnh thì mở bước gắn ảnh trước, có nút **Mở hồ sơ** khi đã ghi nhận kết quả. | **Quay lại** trở về bước trước và giữ dữ liệu nhập. Nếu sàng lọc lại đổi mẫu, yêu cầu xác nhận trước khi bỏ câu trả lời của mẫu cũ. Sau khi gửi, **Quay lại danh sách** rời hồ sơ; lịch sử điều hướng không mở lại bước gửi. |
| **Hàng đợi khám / Tìm bệnh nhân** | **Tìm bệnh nhân** mở bộ tìm cho BS khi khả dụng. **Tìm kiếm** cập nhật kết quả tại chỗ. Bấm người → **Lịch sử bệnh nhân**; bấm hồ sơ → **Tổng quan**. Kết quả rỗng có **Tạo bệnh nhân**. Lưu thành công mở lịch sử của người vừa tạo, tại đó **Tạo phiếu khám** vào sàng lọc với người đã chọn. | **Quay lại kết quả** khôi phục bộ lọc, trang và vị trí cuộn. Nếu tạo báo trùng số, **Về kết quả tìm kiếm** khôi phục truy vấn để đối chiếu. Hồ sơ mở từ lịch sử có **Quay lại lịch sử bệnh nhân**. Hồ sơ mở qua hàng đợi có **Quay lại hàng đợi**. |
| **Hồ sơ lâm sàng** | **Tiếp nhận** cập nhật trạng thái và mở lại **Tổng quan**. Từ tab **Toa thuốc & xét nghiệm**, **Tạo toa** hoặc **Chỉ định xét nghiệm** → biểu mẫu → **Xem lại** → **Gửi** → tab nguồn. **Hoàn tất** hoặc **Hủy hồ sơ** mở bước xác nhận và cập nhật tại chỗ khi thành công. | **Quay lại chỉnh sửa** từ bước xem lại giữ các dòng đã nhập. **Hủy** từ biểu mẫu về tab nguồn. Từ tổng quan, quay về hàng đợi, lịch sử bệnh nhân hoặc hộp thư theo điểm vào. Nếu tiếp nhận thất bại do cạnh tranh, ở lại hồ sơ và hiển thị phân công mới. |
| **Câu trả lời / Ảnh** | **Thêm ảnh** → chọn và xem trước → **Tải lên** → **Gắn vào câu trả lời**. **Thử gắn lại** dùng các tệp đã tải. Bấm thumbnail → trình xem ảnh. | **Đóng ảnh** về đúng câu trả lời. **Về câu trả lời** giữ trạng thái gắn trong hồ sơ; nếu còn tệp chưa gắn, hiện số lượng và lựa chọn tiếp tục gắn trước khi rời. |
| **UAS7 / Tổn thương** | **Ghi điểm hôm nay** → biểu mẫu đủ điều kiện → **Lưu** → lịch sử / tuần. Bấm đợt → vị trí → dòng thời gian; **Thêm ảnh** → chọn tệp và mốc → **Lưu** → dòng thời gian. | Từ dòng thời gian về vị trí trong đợt, rồi về danh sách đợt của hồ sơ hoặc mục theo dõi ban đầu. **Hủy** biểu mẫu UAS7 về đúng tuần đang xem. |
| **Thông báo** | Bấm thông báo → chi tiết tại hộp thư. **Mở hồ sơ** → **Tổng quan** nếu được phép. Khi đích không khả dụng, giữ người dùng ở hộp thư và báo trạng thái. | **Quay lại thông báo** từ hồ sơ khôi phục trang hộp thư và mục đang chọn. |
| **Tài khoản / Vai trò & quyền / Cơ sở y tế** | Bấm hàng → chi tiết; **Thêm**, **Sửa**, **Phân công** → biểu mẫu; **Lưu** → chi tiết vừa cập nhật. Bấm chi nhánh → danh sách khoa của chi nhánh; bấm khoa → danh sách phòng của khoa. Bấm vai trò → quyền đang cấp. | **Đóng chi tiết** khôi phục trang danh sách. **Về khoa** hoặc **Về chi nhánh** giữ mục cha đang chọn. Sau khi xác nhận xóa, về danh sách cha và tải lại. |
| **Mẫu phiếu** | Bấm mẫu → phần → câu hỏi. **Xem trước** mở preview của mẫu đang chọn. **Sao chép thành mã mới** mở biểu mẫu mã mới rồi trình chỉnh sửa bản sao khi tạo xong. | **Về chỉnh sửa** từ preview giữ phần/câu hỏi và vai trò preview đã chọn. **Về phần**, **Về mẫu** và **Về danh sách mẫu** quay về từng cấp. |

Các điểm chuyển liên vai trò, gồm mở mẫu sàng lọc, bàn giao qua hàng đợi, hiển thị toa và chuyển xét nghiệm từ chờ sang có kết quả, có đường bấm và điều kiện dữ liệu tại [luồng bổ sung cho ca khám giả lập](WORKFLOW_WALKTHROUGH.md#luồng-bổ-sung-để-chạy-trọn-ca-giả-lập).

### Quy tắc quay lại và phục hồi

- Nút quay lại trong giao diện ưu tiên màn hình nguồn đã ghi nhận. Khi mở trực tiếp hoặc tải lại và mất ngữ cảnh nguồn, quay về danh sách cha được phép theo vai trò. Ví dụ BS mở liên kết hồ sơ trực tiếp quay về **Hàng đợi khám**, còn BN quay về **Hồ sơ của tôi**.
- Nút Back của trình duyệt theo cùng các điểm chuyển trang. Các lớp như trình xem ảnh, ngăn lọc và hộp xác nhận có nút **Đóng** hoặc **Hủy**, trả focus về điều khiển đã mở. Back từ chi tiết khôi phục bộ lọc, trang, tab và vị trí cuộn khi còn ngữ cảnh trong bộ nhớ.
- Khi rời biểu mẫu có thay đổi chưa lưu bằng nút **Quay lại**, **Hủy** hoặc Back, hỏi **Tiếp tục chỉnh sửa** hay **Bỏ thay đổi**. Lỗi kiểm tra hoặc lỗi lưu giữ nguyên màn hình và dữ liệu đã nhập. Trong lúc lưu, chặn bấm gửi lần hai. Sau khi ghi thành công, chuyển sang màn hình kết quả hoặc cập nhật tại chỗ để Back không gửi lại.
- Khi nghiệm thu prototype trên desktop và mobile, đi hết mỗi hàng bằng nút hiển thị, thử Back trên trình duyệt, tải lại một trang chi tiết và mở trực tiếp trang đó. Kiểm tra đích về, trạng thái được khôi phục, focus và thông báo mất dữ liệu. Dùng mô phỏng cho hai route tìm/tạo bệnh nhân đến khi có handler.

## Quyền truy cập, riêng tư và lỗi

Quyền điều hướng theo vai trò là lớp giao diện. Server phải xác minh phiên, vai trò, quyền tài nguyên, quan hệ chủ sở hữu/phân công và trạng thái trên từng yêu cầu. Phạm vi đọc của nhân viên theo cơ sở và quan hệ chăm sóc cần được phê duyệt trước khi nối dữ liệu thật. Một số handler hiện cho phép đọc rộng theo vai trò. Áp dụng yêu cầu này cho hồ sơ, câu trả lời, ảnh, UAS7, đợt tổn thương và kết quả xét nghiệm. Thông báo chỉ thuộc người nhận và đích mở phải qua kiểm tra riêng.

Chỉ dùng mã định danh mờ trong URL định tuyến. Giữ từ khóa tên/điện thoại, thông tin liên hệ đầy đủ, xác thực và nội dung lâm sàng khỏi URL điều hướng, log, analytics và storage frontend lâu dài. Route tìm bệnh nhân GET có thể đưa từ khóa nhạy cảm vào query HTTP; chốt hợp đồng tìm kiếm qua body hoặc trung gian server không ghi query trước tích hợp thật. Chỉ hiện liên hệ đầy đủ trong chi tiết đã được cấp quyền. Không cache tài nguyên lâm sàng trong service worker hoặc lưu thumbnail công khai.

| Kết quả API | Trạng thái giao diện |
|---|---|
| `1000` | Cập nhật giao diện từ kết quả, tải lại danh sách hoặc chi tiết có liên quan. |
| `1002` / `1003` / `1004` | Chỉ trường thiếu, sai kiểu hoặc sai giá trị. Giữ dữ liệu đã nhập. |
| `1006` / `1007` / `1008` | Báo tệp quá lớn, tải thất bại hoặc vượt giới hạn. Cho bỏ tệp hoặc thử lại tệp lỗi. |
| `1009` / `9995` | Báo từ chối/phiên tài khoản chưa hợp lệ, ẩn chi tiết tài nguyên và cập nhật quyền khi cần. |
| `1010` | Đọc lại trạng thái trước khi cho thao tác tiếp. Giải thích đã tiếp nhận, đã ghi, đã gắn hoặc mẫu đã sử dụng tùy ngữ cảnh. |
| `9992` / `9994` | Báo mục không còn khả dụng hoặc chưa có dữ liệu tùy ngữ cảnh; nếu do điều kiện thao tác thay đổi, tải lại hồ sơ. |
| `9993` / `9996` | OTP không hợp lệ hoặc dữ liệu trùng theo ngữ cảnh. Cho xin mã mới hoặc đối chiếu mục trùng. |
| `9998` / `9999` / lỗi mạng | Làm mới phiên hoặc đăng nhập lại với lỗi token. Với lỗi hệ thống/mạng, giữ biểu mẫu và đối chiếu kết quả trước khi lặp thao tác ghi. |

Đọc `code` trong JSON kể cả HTTP 200. Route xem tệp thành công trả bytes; xác minh kiểu nội dung trước khi hiển thị và xử lý lỗi JSON theo cùng bảng.

## Ma trận màn hình và API

93 thao tác chính và 7 thao tác bổ sung từ test. Mỗi liên kết dẫn đến nguồn hợp đồng. Quyền mô tả vai trò và trạng thái sử dụng. **BN** là bệnh nhân, **BS** là bác sĩ, **ĐD** là điều dưỡng, **QT** là quản trị, **NV** gồm BS/ĐD/QT, **ĐN** là đã đăng nhập. **Mở** là chưa hoàn tất/hủy. **Có quyền** áp dụng quy tắc phạm vi và quyền trực tiếp ở trên. Dấu **—** biểu thị chưa xác định khoảng trống riêng ngoài các điều kiện tích hợp chung.

### Tài khoản và phiên

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`POST /api/auth/signup`](API_SPEC.md#s2-5) | Đăng ký · Gửi | Khách | Họ tên, điện thoại, giới tính, mật khẩu | Tạo tài khoản BN, về đăng nhập | Kiểm tra ánh xạ giới tính và mã trùng | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`POST /api/auth/login`](API_SPEC.md#s2-9) | Đăng nhập · Vào hệ thống | Khách | Điện thoại, mật khẩu | Mở workspace theo vai trò | Dùng hợp đồng phone/password của handler | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`POST /api/auth/refresh-token`](API_SPEC.md#s2-12) | Phiên · Làm mới nền | Phiên có refresh token hợp lệ | Không có trường hiển thị | Thay cặp token trong bộ nhớ | Kiểm tra quay vòng và phiên hết hạn | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`POST /api/auth/logout`](API_SPEC.md#s2-16) | Menu · Đăng xuất | ĐN | Tài khoản đang dùng | Thu hồi phiên, về đăng nhập | — | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`POST /api/auth/forgot-password`](API_SPEC.md#s2-20) | Quên mật khẩu · Gửi mã | Khách | Điện thoại | Mở màn hình OTP | Kiểm tra dịch vụ gửi OTP | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`POST /api/auth/change-password`](API_SPEC.md#s2-23) | Hồ sơ cá nhân · Đổi mật khẩu | ĐN | Mật khẩu cũ, mới, xác nhận | Báo đã đổi mật khẩu | Xác minh chính sách thu hồi phiên khi đổi | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`POST /api/auth/create-staff`](API_SPEC.md#s2-27) | Tài khoản · Thêm nhân viên | QT | Họ tên, điện thoại, giới tính, mật khẩu, vai trò, chi nhánh, khoa, phòng tùy chọn | Tạo nhân viên và hiển thị phân công | — | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`GET /api/profile`](API_SPEC.md#s2-31) | Hồ sơ cá nhân · Mở | ĐN · bản thân | Họ tên, điện thoại, giới tính, vai trò | Hiện hồ sơ cá nhân | — | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`PUT /api/profile`](API_SPEC.md#s2-34) | Hồ sơ cá nhân · Lưu | ĐN · bản thân | Họ tên, điện thoại, giới tính, trường cá nhân được phép | Cập nhật chi tiết | Kiểm tra ánh xạ giới tính | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |
| [`POST /api/auth/reset-password`](API_SPEC.md#extra) | Quên mật khẩu · Đặt lại | Khách · OTP còn hạn, chưa sử dụng | Điện thoại, OTP sáu số, mật khẩu mới, xác nhận tại UI | Về đăng nhập với xác nhận đặt lại | OTP sai/hết hạn/đã dùng trả 9993 | [A1](WORKFLOW_WALKTHROUGH.md#a1--tài-khoản-và-phiên) |

### Tài khoản và quyền

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`GET /api/admin/users`](API_SPEC.md#s3-5) | Tài khoản · Danh sách | QT | Vai trò, trang, tên, trạng thái, liên hệ che | Hiện trang và tổng số | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`GET /api/admin/users/:id`](API_SPEC.md#s3-8) | Tài khoản · Mở ngăn chi tiết | QT | Tên, liên hệ, vai trò, hoạt động, phân công | Hiện tài khoản được chọn | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`POST /api/admin/users`](API_SPEC.md#s3-12) | Tài khoản · Thêm tài khoản | QT · vai trò đích ngoài QT | Họ tên, điện thoại, mật khẩu, giới tính, vai trò, hoạt động | Hiện tài khoản mới | Tạo nhân viên kèm phân công dùng route riêng | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`PUT /api/admin/users/:id`](API_SPEC.md#s3-13) | Tài khoản · Sửa hoặc ngừng hoạt động | QT · bảo vệ vai trò/trạng thái của chính mình | Họ tên, liên hệ, giới tính, vai trò, hoạt động | Cập nhật chi tiết và danh sách | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`DELETE /api/admin/users/:id`](API_SPEC.md#s3-14) | Tài khoản · Xóa tài khoản | QT · tài khoản khác | Tên, vai trò, hậu quả ngừng truy cập | Xóa mềm và bỏ hàng khỏi danh sách | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`PUT /api/admin/users/:id/assign`](API_SPEC.md#s3-18) | Tài khoản · Lưu phân công | QT · nhân viên hiện hữu | Chi nhánh, khoa, phòng tùy chọn | Hiện phân công mới | Kiểm tra hợp đồng phân công và quan hệ cha–con | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`POST /api/roles`](API_SPEC.md#s3-22) | Vai trò · Tạo | QT | Tên, mô tả, vai trò cha tùy chọn | Thêm vai trò | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`GET /api/roles`](API_SPEC.md#s3-23) | Vai trò · Mở danh mục | QT | Tên, mô tả, vai trò cha | Hiện danh sách và bộ chọn | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`POST /api/permissions`](API_SPEC.md#s3-27) | Quyền · Tạo | QT | Tên, mô tả | Thêm quyền | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`GET /api/permissions`](API_SPEC.md#s3-28) | Quyền · Mở danh mục | QT | Tên, mô tả | Hiện danh sách quyền | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`PUT /api/permissions/:id`](API_SPEC.md#s3-29) | Quyền · Sửa | QT | Tên, mô tả | Cập nhật hàng quyền | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`DELETE /api/permissions/:id`](API_SPEC.md#s3-30) | Quyền · Xóa | QT | Tên quyền và ảnh hưởng cấp quyền | Làm mới danh mục và quyền của vai trò | Kiểm tra phụ thuộc trước khi xác nhận | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`POST /api/role_permissions`](API_SPEC.md#s3-34) | Vai trò · Cấp quyền | QT | Vai trò và quyền | Thêm quyền vào vai trò | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`GET /api/role_permissions/role/:role_id`](API_SPEC.md#s3-35) | Vai trò · Xem quyền đã cấp | QT | Vai trò, tên quyền, thời điểm cấp | Hiện quyền của vai trò đang chọn | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |
| [`DELETE /api/role_permissions/role/:role_id/permission/:permission_id`](API_SPEC.md#s3-36) | Vai trò · Thu hồi quyền | QT | Vai trò, tên quyền, ảnh hưởng | Bỏ quyền khỏi vai trò và tải lại | — | [A3](WORKFLOW_WALKTHROUGH.md#a3--tài-khoản-và-quyền) |

### Cơ sở y tế

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`POST /api/branches`](API_SPEC.md#s4-5) | Chi nhánh · Thêm | QT | Tên, điện thoại, địa chỉ | Thêm chi nhánh | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`GET /api/branches`](API_SPEC.md#s4-6) | Chi nhánh · Danh sách/bộ chọn | ĐN | Tên, địa chỉ | Hiện chi nhánh khả dụng | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`GET /api/branches/:id`](API_SPEC.md#s4-7) | Chi nhánh · Chi tiết | ĐN | Tên, điện thoại, địa chỉ | Hiện chi nhánh được chọn | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`PUT /api/branches/:id`](API_SPEC.md#s4-8) | Chi nhánh · Sửa | QT | Tên, điện thoại, địa chỉ | Cập nhật chi tiết | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`DELETE /api/branches/:id`](API_SPEC.md#s4-9) | Chi nhánh · Xóa | QT | Tên chi nhánh và mục phụ thuộc | Làm mới cây cơ sở | Xác minh lỗi ràng buộc phụ thuộc | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`POST /api/departments`](API_SPEC.md#s4-14) | Khoa · Thêm | QT | Tên, chi nhánh, mô tả | Thêm khoa dưới chi nhánh | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`GET /api/departments`](API_SPEC.md#s4-15) | Khoa · Danh sách/bộ chọn | ĐN | Chi nhánh, tên khoa | Tải khoa theo chi nhánh | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`GET /api/departments/:id`](API_SPEC.md#s4-16) | Khoa · Chi tiết | ĐN | Tên, chi nhánh, mô tả | Hiện khoa được chọn | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`PUT /api/departments/:id`](API_SPEC.md#s4-17) | Khoa · Sửa | QT | Tên, chi nhánh, mô tả | Cập nhật và làm mới cây cơ sở | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`DELETE /api/departments/:id`](API_SPEC.md#s4-18) | Khoa · Xóa | QT | Tên khoa, chi nhánh và mục phụ thuộc | Làm mới danh sách khoa/phòng | Xác minh lỗi ràng buộc phụ thuộc | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`POST /api/rooms`](API_SPEC.md#s4-23) | Phòng · Thêm | QT | Tên, khoa, mô tả | Thêm phòng dưới khoa | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`GET /api/rooms`](API_SPEC.md#s4-24) | Phòng · Danh sách/bộ chọn | ĐN | Khoa, tên phòng | Tải phòng theo khoa | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`GET /api/rooms/:id`](API_SPEC.md#s4-25) | Phòng · Chi tiết | ĐN | Tên, khoa, mô tả | Hiện phòng được chọn | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`PUT /api/rooms/:id`](API_SPEC.md#s4-26) | Phòng · Sửa | QT | Tên, khoa, mô tả | Cập nhật chi tiết và bộ chọn | — | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |
| [`DELETE /api/rooms/:id`](API_SPEC.md#s4-27) | Phòng · Xóa | QT | Tên phòng, khoa và phân công liên quan | Làm mới danh sách phòng | Xác minh lỗi ràng buộc phụ thuộc | [A2](WORKFLOW_WALKTHROUGH.md#a2--cơ-sở) |

### Bệnh nhân và bệnh án

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`GET /api/doctor/patients`](API_SPEC.md#s5-5) | Tìm bệnh nhân · Tìm kiếm | BS | Tên/điện thoại, giới tính, năm sinh, trang; kết quả tên, năm sinh, điện thoại che | Chọn người hoặc đề nghị tạo mới | Chặn tích hợp: thiếu handler; xử lý keyword nhạy cảm | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`POST /api/doctor/patients`](API_SPEC.md#s5-8) | Tìm bệnh nhân · Tạo bệnh nhân | BS theo luồng thiết kế; vai trò lễ tân cần chốt | Họ tên, điện thoại, thông tin định danh theo hợp đồng | Hiện bệnh nhân mới để mở lịch sử | Chặn tích hợp: thiếu handler; chốt trường và vai trò | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`GET /api/medical_records/classify-questions`](API_SPEC.md#s5-13) | Sàng lọc · Mở | BN hoặc NV có quyền | Câu hỏi và lựa chọn | Hiện nhóm câu hỏi theo thứ tự | — | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`POST /api/medical_records/classify`](API_SPEC.md#s5-16) | Sàng lọc · Tiếp tục | BN hoặc NV có quyền | Đáp án lựa chọn, tên mẫu trả về | Mở mẫu tương ứng | Kiểm tra quy tắc và trạng thái không có kết quả | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`POST /api/medical_records`](API_SPEC.md#s5-19) | Phiếu khám · Gửi | BN cho mình, BS/ĐD cho BN được phép · mẫu hoạt động | Mẫu, BN, đáp án đã xem lại | Tạo hồ sơ chờ hoặc đang khám, mở chi tiết | Đọc câu trả lời để lấy ID gắn ảnh | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`GET /api/medical_records/all`](API_SPEC.md#s5-24) | Hàng đợi · Mở/đổi lọc | NV có quyền | Trạng thái, BN, trang, mã hồ sơ, phân công | Hiện trang và tổng số | Giới hạn phạm vi đọc theo quy tắc phát hành | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`GET /api/medical_records/:id`](API_SPEC.md#s5-27) | Hồ sơ · Mở | BN của mình hoặc NV có quyền · hồ sơ còn tồn tại | Mã, trạng thái, mẫu, phân công, hướng dẫn | Mở hồ sơ với hành động hợp lệ | Kiểm tra truy cập trực tiếp | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`GET /api/medical_records/:id/summary`](API_SPEC.md#s5-30) | Hồ sơ · Tổng quan | BN của mình hoặc NV có quyền · hồ sơ còn tồn tại | Mã, BN, trạng thái, thời điểm, phân công | Hiện tóm tắt | — | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`GET /api/medical_records/patients/:id`](API_SPEC.md#s5-33) | Hồ sơ của tôi / Lịch sử bệnh nhân | BN của mình hoặc NV có quyền | Mã hồ sơ, ngày, trạng thái | Hiện lịch sử theo BN | Handler loại hồ sơ đã hủy | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`POST /api/medical_records/:id/accept`](API_SPEC.md#s5-37) | Hồ sơ · Tiếp nhận | BS có quyền · chờ tiếp nhận | Mã hồ sơ, trạng thái, phân công | Chuyển đang khám và gán BS | Tải lại khi có người khác nhận | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`PUT /api/medical_records/:id`](API_SPEC.md#s5-40) | Hồ sơ · Hoàn tất hoặc hủy | BS được phân công · đang khám | Trạng thái đích, hướng dẫn hoặc lý do | Hiện trạng thái mới và khóa sửa | — | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`GET /api/medical_records/:id/answers`](API_SPEC.md#s5-44) | Hồ sơ · Câu trả lời | BN của mình hoặc NV có quyền · hồ sơ còn tồn tại | Câu hỏi, đáp án, ảnh gắn | Hiện câu trả lời; tra ID để gắn ảnh | Ảnh lấy qua route riêng | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`PUT /api/medical_records/:id/answers`](API_SPEC.md#s5-47) | Hồ sơ · Lưu sửa câu trả lời | BN của mình hoặc BS có quyền · mở; nếu đã phân công thì đúng BS | Câu hỏi, đáp án theo kiểu, lỗi tại trường | Lưu các câu đã gửi, tải lại chi tiết | Xác minh chính sách sửa và xử lý giá trị nhánh cũ vì handler upsert | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`DELETE /api/medical_records/:id`](API_SPEC.md#s5-50) | Hồ sơ · Xóa hồ sơ | QT có quyền · hồ sơ còn tồn tại | Mã hồ sơ, lý do, hậu quả xóa mềm | Ẩn hồ sơ và cập nhật hàng đợi | — | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |
| [`PATCH /api/medical_records/:id/status`](API_SPEC.md#extra) | Hồ sơ · Hủy qua hành động trạng thái | BN của mình đang chờ, BS được phân công đang khám hoặc QT có quyền trên hồ sơ mở | Mã hồ sơ, lý do, trạng thái hủy | Cập nhật chi tiết và hàng đợi | Xác minh chuyển trạng thái theo vai trò | [A5](WORKFLOW_WALKTHROUGH.md#a5--bệnh-án-và-tiếp-nhận) |

### UAS7

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`GET /api/uas7-scores/eligibility`](API_SPEC.md#s6-5) | UAS7 · Kiểm tra đủ điều kiện | BN · kiểm tra hồ sơ đang khám của mình | Thông báo đủ/chưa đủ điều kiện | Mở biểu mẫu hoặc chỉ hiển thị lịch sử | — | [A7](WORKFLOW_WALKTHROUGH.md#a7--uas7) |
| [`POST /api/uas7-scores`](API_SPEC.md#s6-9) | UAS7 · Lưu điểm ngày | BN · hồ sơ của mình đang khám | Ngày, ISS và HSS 0–3, ghi chú | Thêm ngày vào lịch sử và tải lại tuần | Điểm gửi dạng chuỗi; xử lý ngày trùng | [A7](WORKFLOW_WALKTHROUGH.md#a7--uas7) |
| [`GET /api/uas7-scores/patient/:patient_id`](API_SPEC.md#s6-14) | UAS7 · Lịch sử | BN của mình hoặc NV có quyền | Ngày và hai điểm thành phần, tổng ngày | Hiện lịch sử ghi điểm | Giới hạn phạm vi đọc | [A7](WORKFLOW_WALKTHROUGH.md#a7--uas7) |
| [`GET /api/uas7-scores/week/:patient_id`](API_SPEC.md#extra) | UAS7 · Chọn tuần | BN của mình hoặc NV có quyền | Ngày đầu tuần, các ngày đã ghi, điểm tuần | Hiện điểm và số ngày trên 7 | start_date dạng YYYY-MM-DD; xử lý tuần thiếu ngày | [A7](WORKFLOW_WALKTHROUGH.md#a7--uas7) |

### Toa thuốc và xét nghiệm

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`POST /api/prescriptions`](API_SPEC.md#s7-5) | Toa thuốc · Gửi | BS được phân công · đang khám, chưa có toa | Tên thuốc, liều, tần suất, thời gian, hướng dẫn, ghi chú | Hiện xác nhận tạo toa | Xác nhận nguồn đọc lại toa; danh mục chưa có API GET toa | [A9](WORKFLOW_WALKTHROUGH.md#a9--toa-thuốc-và-xét-nghiệm) |
| [`POST /api/lab-requests`](API_SPEC.md#s7-10) | Xét nghiệm · Gửi chỉ định | BS được phân công · đang khám | Tên xét nghiệm, mô tả, ghi chú | Hiện mục chờ kết quả | — | [A9](WORKFLOW_WALKTHROUGH.md#a9--toa-thuốc-và-xét-nghiệm) |
| [`GET /api/lab-results/:record_id`](API_SPEC.md#s7-14) | Xét nghiệm · Mở tab kết quả | BN của mình hoặc NV có quyền · hồ sơ còn tồn tại | Tên xét nghiệm, trạng thái, giá trị, đơn vị, khoảng tham chiếu, ghi chú | Hiện mục chờ và mục có kết quả | Xác minh luồng nhập/trả kết quả và quyền tải trực tiếp | [A9](WORKFLOW_WALKTHROUGH.md#a9--toa-thuốc-và-xét-nghiệm) |

### Tệp đính kèm và ảnh câu trả lời

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`POST /api/image-attachments/upload`](API_SPEC.md#s8-5) | Ảnh · Tải một tệp | ĐN · nếu gắn ngữ cảnh thì có quyền hồ sơ | Xem trước, tên tệp, mô tả | Nhận ID tệp và đánh dấu đã tải | Multipart file; JPEG/PNG/WebP, tối đa 10 MiB mỗi tệp | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |
| [`GET /api/image-attachments/user/:user_id`](API_SPEC.md#s8-10) | Ảnh · Mở thư viện | Chủ tệp hoặc NV có quyền | Ảnh thu nhỏ, tên, ngày tải | Hiện tệp trong phạm vi được phép | Handler đọc rộng theo vai trò | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |
| [`DELETE /api/image-attachments/:id`](API_SPEC.md#s8-14) | Ảnh · Xóa tệp | Chủ tệp hoặc QT có quyền · tệp chưa có liên kết chặn xóa | Tệp đích, ảnh hưởng đến thư viện | Xóa tệp và làm mới thư viện | — | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |
| [`POST /api/answer-images`](API_SPEC.md#s8-18) | Câu trả lời · Gắn một ảnh | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở, tệp hợp lệ | Câu trả lời, ảnh, lựa chọn liên quan | Hiện ảnh đã gắn | Kiểm tra quyền trên cả tệp và câu trả lời | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |
| [`GET /api/answer-images/:answer_id`](API_SPEC.md#s8-23) | Câu trả lời · Xem ảnh liên kết | BN của mình hoặc NV có quyền | Ảnh, chú thích lựa chọn | Hiện ảnh trong câu trả lời | Tải bytes qua route xem xác thực | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |
| [`DELETE /api/answer-images/:id`](API_SPEC.md#s8-27) | Câu trả lời · Gỡ ảnh | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Ảnh đích, thông báo tệp vẫn còn | Bỏ liên kết và tải lại | — | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |
| [`POST /api/image-attachments/upload-multiple`](API_SPEC.md#extra) | Ảnh · Tải nhiều tệp | ĐN · user_id của mình; có quyền nếu gắn hồ sơ | Xem trước từng tệp, mô tả | Nhận các ID tệp đã tải | Multipart images[] tối đa 10 tệp, 10 MiB mỗi tệp | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |
| [`GET /api/image-attachments/view/:id`](API_SPEC.md#extra) | Ảnh · Tải nội dung xác thực | Chủ tệp hoặc NV có quyền | Khung ảnh và trạng thái tải | Hiện bytes ảnh trong viewer | Chặn truy cập chéo và cache công khai | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |
| [`POST /api/answer-images/bulk`](API_SPEC.md#extra) | Câu trả lời · Gắn nhiều ảnh | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở, tệp hợp lệ | Câu trả lời và danh sách ảnh đã tải | Hiện các ảnh đã gắn | Tối đa 10 ảnh mỗi câu; đọc lại liên kết trước khi thử lại | [A6](WORKFLOW_WALKTHROUGH.md#a6--tệp-và-ảnh-câu-trả-lời) |

### Theo dõi tổn thương

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`POST /api/lesion-episodes`](API_SPEC.md#s9-5) | Tổn thương · Thêm đợt | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Tên đợt, hồ sơ, mô tả, thời điểm, bối cảnh | Mở đợt mới | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`GET /api/lesion-episodes/my`](API_SPEC.md#s9-9) | Tổn thương · Đợt của tôi | BN · của mình | Hồ sơ tùy chọn, tên đợt, thời điểm | Hiện danh sách hoặc trạng thái rỗng | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`GET /api/lesion-episodes/:id`](API_SPEC.md#s9-12) | Tổn thương · Chi tiết đợt | BN của mình hoặc NV có quyền | Tên đợt, bối cảnh, vị trí và ảnh | Mở vị trí liên quan | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`PATCH /api/lesion-episodes/:id`](API_SPEC.md#s9-15) | Tổn thương · Sửa đợt | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Tên, mô tả, thời điểm, bối cảnh | Cập nhật chi tiết | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`DELETE /api/lesion-episodes/:id`](API_SPEC.md#s9-19) | Tổn thương · Xóa đợt | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Đợt đích, vị trí và mục ảnh bị gỡ | Trở về danh sách đợt | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`POST /api/lesion-locations`](API_SPEC.md#s9-23) | Tổn thương · Thêm vị trí | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Đợt, vùng cơ thể, mô tả | Thêm vị trí vào đợt | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`GET /api/lesion-locations/episode/:episode_id`](API_SPEC.md#s9-27) | Tổn thương · Vị trí trong đợt | BN của mình hoặc NV có quyền | Tên vị trí, mô tả, ảnh | Hiện vị trí để mở dòng thời gian | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`PATCH /api/lesion-locations/:id`](API_SPEC.md#s9-30) | Tổn thương · Sửa vị trí | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Vùng cơ thể, mô tả, bối cảnh | Cập nhật vị trí | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`DELETE /api/lesion-locations/:id`](API_SPEC.md#s9-34) | Tổn thương · Xóa vị trí | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Vị trí đích và ảnh bị gỡ | Làm mới chi tiết đợt | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`POST /api/lesion-photos`](API_SPEC.md#s9-38) | Tổn thương · Thêm ảnh | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở, tệp của mình | Đợt, vị trí, ảnh, mốc, thời điểm, điểm triệu chứng tùy chọn | Thêm ảnh vào dòng thời gian | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`GET /api/lesion-photos/location/:location_id`](API_SPEC.md#s9-42) | Tổn thương · Dòng thời gian | BN của mình hoặc NV có quyền | Ảnh, mốc, ngày chụp | Hiện ảnh theo vị trí, mới trước | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`PATCH /api/lesion-photos/:id/milestone`](API_SPEC.md#s9-45) | Tổn thương · Sửa mốc ảnh | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Mốc, điểm triệu chứng, ảnh chú thích nếu có | Cập nhật thẻ ảnh | Yêu cầu ảnh chú thích qua nguồn xác thực được duyệt | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`DELETE /api/lesion-photos/:id`](API_SPEC.md#s9-49) | Tổn thương · Xóa mục ảnh | BN của mình hoặc BS/ĐD có quyền · hồ sơ mở | Ảnh đích, thời điểm | Gỡ mục khỏi dòng thời gian | — | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |
| [`GET /api/lesion-episodes/record/:record_id`](API_SPEC.md#extra) | Hồ sơ · Tab Tổn thương | NV có quyền · hồ sơ còn tồn tại | Tên đợt, mốc thời gian | Hiện đợt theo hồ sơ, chấp nhận danh sách rỗng | Kiểm tra phạm vi theo hồ sơ | [A8](WORKFLOW_WALKTHROUGH.md#a8--tổn-thương) |

### Thông báo

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`POST /api/notifications/register_token`](API_SPEC.md#s10-5) | Thông báo · Bật push | ĐN · thiết bị đã cấp quyền | Nút bật, trạng thái cấp quyền | Đăng ký token web gắn với phiên | Xác minh cấu hình gửi push và nội dung chung | [A10](WORKFLOW_WALKTHROUGH.md#a10--thông-báo) |
| [`GET /api/notifications`](API_SPEC.md#s10-9) | Thông báo · Hộp thư | ĐN · người nhận | Loại, ngày, đã đọc, trang | Hiện thông báo được phép | — | [A10](WORKFLOW_WALKTHROUGH.md#a10--thông-báo) |
| [`PUT /api/notifications/:id`](API_SPEC.md#s10-13) | Thông báo · Đánh dấu đã đọc | ĐN · người nhận | Mục được chọn | Cập nhật trạng thái và chỉ báo chưa đọc | — | [A10](WORKFLOW_WALKTHROUGH.md#a10--thông-báo) |
| [`DELETE /api/notifications/:id`](API_SPEC.md#s10-17) | Thông báo · Xóa | ĐN · người nhận | Loại, thời điểm, mục đích xóa | Bỏ mục khỏi hộp thư | — | [A10](WORKFLOW_WALKTHROUGH.md#a10--thông-báo) |

### Mẫu phiếu

| API | Màn hình hoặc kích hoạt | Vai trò và trạng thái | Trường hiển thị | Kết quả thành công | Điểm tích hợp | Ca diễn tập |
|---|---|---|---|---|---|---|
| [`POST /api/templates`](API_SPEC.md#s11-5) | Mẫu phiếu · Tạo / sao chép bước đầu | QT | Mã, tên, mô tả, phiên bản, loại hồ sơ, hoạt động | Tạo mẫu mới | Sao chép cần các lệnh con riêng | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`GET /api/templates/all`](API_SPEC.md#s11-8) | Mẫu phiếu · Danh sách | ĐN; màn hình quản trị dành cho QT | Tên, mã, hoạt động, trang | Hiện danh sách để chọn | — | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`GET /api/templates/:code_template`](API_SPEC.md#s11-11) | Mẫu phiếu · Chi tiết / nạp phiếu đang nhập | ĐN có quyền theo ngữ cảnh | Tên, loại hồ sơ, phần, câu hỏi, lựa chọn | Mở editor, preview hoặc phiếu nhập | Chốt phạm vi đọc và dùng đúng code_template | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`PUT /api/templates/:code_template`](API_SPEC.md#s11-14) | Mẫu phiếu · Lưu thông tin mẫu | QT · mẫu hiện hữu | Tên, mô tả, phiên bản, hoạt động; loại hồ sơ theo chính sách | Cập nhật metadata | Handler cho sửa metadata mẫu đã dùng; đổi cấu trúc qua sao chép | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`DELETE /api/templates/:code_template`](API_SPEC.md#s11-17) | Mẫu phiếu · Xóa | QT · mẫu chưa dùng | Mã, tên và cấu trúc bị xóa | Bỏ mẫu khỏi danh sách | Mẫu đã dùng trả 1010 | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`POST /api/templates/:code_template/sections`](API_SPEC.md#s11-21) | Mẫu phiếu · Thêm phần | QT · mẫu chưa dùng | Tiêu đề, thứ tự, bắt buộc, vai trò nhập | Thêm phần vào cây | — | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`PUT /api/templates/sections/:id`](API_SPEC.md#s11-24) | Mẫu phiếu · Sửa phần | QT · mẫu chưa dùng | Tiêu đề, thứ tự, bắt buộc, vai trò nhập | Cập nhật cây và preview | — | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`DELETE /api/templates/sections/:id`](API_SPEC.md#s11-27) | Mẫu phiếu · Xóa phần | QT · mẫu chưa dùng | Tên phần, câu hỏi bị ảnh hưởng | Làm mới cây và preview | — | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`POST /api/templates/sections/:section_id/questions`](API_SPEC.md#s11-31) | Mẫu phiếu · Thêm câu hỏi | QT · mẫu chưa dùng | Mã, nội dung, kiểu, thứ tự, bắt buộc, ảnh, lựa chọn, điều kiện | Thêm câu hỏi vào phần | Sao chép cần mã câu hỏi mới và ánh xạ cha | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`PUT /api/templates/questions/:id`](API_SPEC.md#s11-35) | Mẫu phiếu · Sửa câu hỏi | QT · mẫu chưa dùng | Nội dung, thứ tự, bắt buộc, trợ giúp, ảnh, lựa chọn, điều kiện | Cập nhật preview | Đổi kiểu qua câu hỏi mới; kiểm tra vòng lặp và tham chiếu | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |
| [`DELETE /api/templates/questions/:id`](API_SPEC.md#s11-39) | Mẫu phiếu · Xóa câu hỏi | QT · mẫu chưa dùng | Nội dung, lựa chọn, câu phụ thuộc | Làm mới cây và preview | Xác minh tác động lên câu phụ thuộc | [A4](WORKFLOW_WALKTHROUGH.md#a4--mẫu-phiếu) |

## Điểm cuối vận hành ngoài điều hướng

| API | Kích hoạt | Điều kiện và kết quả |
|---|---|---|
| `GET /api/health` | Kiểm tra tình trạng dịch vụ | Không cần phiên. `data.ok` xác nhận kết nối PostgreSQL và `data.schema_ready` cho biết các đối tượng API chính đã có. |
| `GET /api/testing/identity` và `GET /api/v1/testing/identity` | Bộ kiểm thử xác thực backend trước khi chạy | Chỉ môi trường test, yêu cầu header `x-mayday-test-key` và DB khớp cấu hình/marker của lần chạy. Trả cờ định danh test, tên DB và mã lần chạy. Token kiểm thử nằm trong cấu hình bộ test. |

Các điểm cuối vận hành nằm ngoài 100 thao tác được đối chiếu ở trên. Nguồn route và điều kiện kiểm tra nằm trong [controller API](../apps/api/src/main.ts).

## Duyệt thiết kế với dữ liệu giả lập

Bảng này ghi kết quả mong đợi khi đi qua từng luồng trên hai bố cục. Dùng lại các kịch bản khi có prototype và API tích hợp.

| Vai trò | Desktop | Mobile | Dữ liệu giả lập và kết quả mong đợi |
|---|---|---|---|
| Bệnh nhân · đăng nhập và gửi phiếu | Khôi phục trong khung đăng nhập, mở phiếu từng nhóm và xem lại trước khi gửi; mở hồ sơ từ danh sách | Đi lần lượt qua màn hình OTP, sàng lọc, phần câu hỏi, xem lại rồi hồ sơ; dùng bàn phím ảo cho OTP | OTP hết hạn trả `9993`, có thể xin mã mới với cùng điện thoại. Đổi đáp án cha làm nhánh con biến mất khỏi bản xem lại. Phiếu gửi xong ở **Chờ tiếp nhận**. |
| Bệnh nhân · ảnh và UAS7 | Thấy hàng xem trước và hai trạng thái tải/gắn; bảng tuần hiện đủ bảy ngày | Ảnh có trạng thái trên từng thẻ, tuần dùng danh sách bảy ngày | Hai ảnh giả đã tải, một liên kết thành công và một yêu cầu gắn riêng thất bại. Khi thử lại, đọc lại và chỉ gắn ảnh thiếu. Tuần có 4/7 ngày hiển thị ba ngày **Chưa ghi**, không coi đó là điểm 0. |
| Bác sĩ · tìm và tiếp nhận | Tìm bằng biểu mẫu, mở chi tiết cạnh danh sách rồi quay lại kết quả; mở hai phiên BS để thử tiếp nhận | Bộ lọc mở trong bảng trượt, hồ sơ toàn màn hình, quay lại đúng trang và bộ lọc | Từ khóa không khớp hiện **Tạo bệnh nhân**. Hai người **Nguyễn Mẫu An**, cùng năm sinh, có số che khác nhau phải được chọn rõ ràng. Số trùng khi tạo mô phỏng `9996`. Hai BS tiếp nhận cùng hồ sơ, người đến sau thấy phân công mới và không thể gửi toa. BS đã nhận thêm dòng toa/chỉ định, xem lại và hoàn tất. |
| Điều dưỡng · hàng đợi và hồ sơ | Lọc hàng đợi theo trạng thái, mở chi tiết, xem ảnh và kết quả | Chọn bộ lọc, mở một thẻ, chuyển mục trong hồ sơ và quay lại | Hồ sơ A được cấp quyền hiển thị ảnh và mục xét nghiệm **Chờ kết quả**. Hồ sơ B ngoài phạm vi hiển thị từ chối. Điều dưỡng không thấy nút tiếp nhận, chỉ định hoặc hoàn tất. |
| Quản trị · tổ chức, quyền và mẫu | Đổi chi nhánh trong ngăn chi tiết, mở màn hình quyền rồi thử chỉnh mẫu đã dùng | Chọn chi nhánh/khoa/phòng tuần tự, hộp thoại thu hồi và editor đi theo từng cấp | Đổi chi nhánh A sang B xóa khoa/phòng cũ. Thu hồi quyền hiện đúng tên vai trò và quyền. Mẫu giả `MAU-A` đã dùng chặn sửa phần/xóa qua `1010`, tạo bản `MAU-B`, xem trước các vai trò và nhánh trước khi dùng. |

### Nghiệm thu tích hợp

- Chạy truy cập trực tiếp bằng phiên hợp lệ, phiên hết hạn và tài khoản có cùng vai trò nhưng khác phạm vi. Với bản ghi giả có thể truy cập, thử mở hồ sơ, tóm tắt, câu trả lời, byte ảnh, kết quả xét nghiệm và thông báo. Đổi ID sang hồ sơ/tệp của BN khác, hồ sơ ngoài phạm vi nhân viên và thông báo của người khác. Kiểm tra server chặn truy cập chéo ngay cả khi gửi yêu cầu ngoài UI, gồm cả truy cập tệp từ liên kết ảnh và tải kết quả trực tiếp.
- Đăng nhập với người nhận thông báo nhưng bỏ quyền đối với hồ sơ đích. Hộp thư vẫn hiển thị nội dung chung và thao tác mở đích bị chặn. Kiểm tra push trên màn hình khóa, danh sách tài khoản và kết quả tìm kiếm để xác nhận che liên hệ và chỉ hiện các trường tối thiểu.
- Tải lại trang đã đăng nhập qua HTTPS: giữ đường dẫn, dùng cookie phiên HttpOnly/Secure/SameSite=Strict giới hạn cho /api/auth; không lưu token vào Web Storage. Sau khi triển khai cả frontend và backend, phiên cũ cần đăng nhập lại một lần. Kiểm thử cả hai tab tải lại cùng lúc, phiên bị thu hồi và đăng xuất.
- Với dữ liệu giả có dấu nhận biết, kiểm tra thanh địa chỉ, lịch sử điều hướng, log ứng dụng và proxy, analytics, local/session storage, IndexedDB và cache. Xác nhận không lưu mật khẩu, OTP, token, tên/số điện thoại tìm kiếm, câu trả lời, nội dung xét nghiệm hoặc ảnh trên các bề mặt đó. Kiểm tra quay lại hoặc mở lại liên kết ảnh sau khi đăng xuất.
- Kiểm tra bàn phím, thứ tự focus, lỗi đọc được và nội dung co giãn trên desktop/mobile. Mô phỏng HTTP 200 với mã lỗi JSON và lỗi mạng giữa các bước ghi. Xác nhận biểu mẫu giữ giá trị hợp lệ, hàng đợi khôi phục bộ lọc và quyền/trạng thái được tải lại khi có thao tác đồng thời.
