# Diễn tập nghiệp vụ DrMayDay với bốn vai trò

Ca chính theo bệnh nhân giả lập **Nguyễn Mẫu An** tại **Chi nhánh Mẫu → Khoa Da liễu → Phòng A**. **QT Mai** chuẩn bị cơ sở và mẫu, **ĐD Linh** rà soát lượt khám, **BS Minh** tiếp nhận và xử lý, **BN An** gửi phiếu và theo dõi. **BS Vy** là tài khoản bác sĩ thứ hai chỉ dùng để thử tranh chấp tiếp nhận. Dùng phiên riêng cho từng người và chỉ trao đổi bằng mã hồ sơ giả lập **HS-01** trong kịch bản.

Đây là kết quả diễn tập trên đặc tả màn hình và đối chiếu handler. Workspace hiện có dịch vụ API, nên thao tác bấm, chuyển trang và Back được rà bằng tài liệu. Bảng dưới ghi điều kiện đầu vào, thứ tự thao tác và điểm cần đáp ứng ở prototype.

## Ca khám chính

| Bước | Vai trò và đường đi | Bàn giao hoặc tiêu chí kiểm tra |
|---|---|---|
| [A1](#a1--tài-khoản-và-phiên) | **QT, ĐD, BS, BN** vào **Đăng nhập**; BN tự đăng ký trước. Mở **Hồ sơ cá nhân**, chỉnh sửa rồi **Quay lại**. | Mỗi phiên về đúng workspace. ĐD và BS lấy tài khoản do QT tạo tại bước A3. Khôi phục và đổi mật khẩu dùng phiên/tài khoản giả riêng để không ngắt ca. |
| [A2](#a2--cơ-sở) | **QT** mở **Cơ sở y tế**, tạo chi nhánh → khoa → phòng, mở chi tiết và xác minh thông tin. | Chuỗi đơn vị xuất hiện trong bộ chọn phân công. Đổi chi nhánh ở bộ chọn xóa khoa/phòng cũ. |
| [A3](#a3--tài-khoản-và-quyền) | **QT** mở **Tài khoản → Thêm nhân viên**, tạo Linh, Minh và Vy, gán vai trò và cơ sở. Mở lại chi tiết bằng bộ lọc vai trò, lưu **Phân công** nếu cần cập nhật. | ĐD thấy hàng đợi, BS thấy hàng đợi và điểm vào bộ tìm BN, QT thấy mục quản trị. Trong diễn tập, cơ sở và phạm vi chăm sóc được cấu hình trên fixture tương ứng; xác minh server riêng trước khi dùng hồ sơ thật. |
| [A4](#a4--mẫu-phiếu) | **QT** mở **Mẫu phiếu**, tạo mẫu, phần và câu hỏi; xem trước theo vai trò, mở lại mẫu từ danh sách. | Chuẩn bị fixture quy tắc sàng lọc trỏ đến mẫu đang hoạt động có loại hồ sơ hợp lệ. BN và BS nhập được phần phù hợp. Danh mục API chưa có thao tác quản trị quy tắc phân loại. |
| [A5](#a5--bệnh-án-và-tiếp-nhận) | **BN** mở **Hồ sơ của tôi → Tạo phiếu khám → Sàng lọc → Phiếu khám → Xem lại → Gửi**. Thử **Sửa** ở trang xem lại và quay về đúng nhóm câu hỏi trước khi gửi. | Tạo **HS-01 · Chờ tiếp nhận**. Mở hồ sơ vừa tạo hoặc chuyển qua **Gắn ảnh** nếu đã chọn ảnh. ĐD tải hàng đợi lọc **Chờ tiếp nhận** để thấy cùng mã. |
| [A6](#a6--tệp-và-ảnh-câu-trả-lời) | **BN** chọn ảnh, xem trước, tải lên, lưu ID tệp và gắn vào câu trả lời đã lưu của HS-01. **ĐD** mở **Hàng đợi → HS-01 → Câu trả lời → Ảnh**, rồi đóng viewer và quay về hàng đợi. | Cả hai phiên thấy cùng ảnh qua truy cập xác thực. Mất phản hồi khi gắn thì đọc lại, thử lại phần thiếu. Quay về giữ trang và bộ lọc, tránh gửi lại phiếu. |
| [A5](#a5--bệnh-án-và-tiếp-nhận) · bàn giao khám | **ĐD** rà tổng quan, đáp án, ảnh và trở về hàng đợi. **BS Minh** ⟶ **Hàng đợi → HS-01 → Tiếp nhận**. **BS Vy** gửi tiếp nhận từ màn hình đã mở cùng lúc. | Bàn giao qua cùng hàng đợi và mã hồ sơ. Minh thấy **Đang khám** và tên mình; Vy nhận lỗi cạnh tranh, tải lại và thấy nút kê toa/chỉ định bị khóa. ĐD thấy trạng thái mới khi tải lại. |
| [A7](#a7--uas7) và [A8](#a8--tổn-thương) | Trong lúc hồ sơ đang khám, **BN** mở **Theo dõi → UAS7**, ghi điểm, mở lịch sử và đổi tuần. **BN** mở **Tổn thương → Đợt → Vị trí → Ảnh**. **BS/ĐD** mở HS-01 và xem dữ liệu theo hồ sơ; tab UAS7 lấy bệnh nhân từ ngữ cảnh HS-01. | Hai vai trò lâm sàng có thể đối chiếu dữ liệu cùng bệnh nhân trong phạm vi được phép. Tuần 4/7 ngày hiển thị dữ liệu thiếu. Các thao tác ghi hoàn tất trước khi đóng hồ sơ. |
| [A9](#a9--toa-thuốc-và-xét-nghiệm) | **BS Minh** mở **Toa thuốc & xét nghiệm**, tạo toa và chỉ định qua **Xem lại → Gửi**. **ĐD** mở tab xét nghiệm để kiểm tra chỉ định đang chờ. | Hiện xác nhận tạo toa; test đọc lại toa sau khi tải lại còn chặn. Hàng xét nghiệm có trạng thái **Chờ kết quả**; nạp fixture kết quả để đi tiếp nhánh đọc. |
| [A10](#a10--thông-báo) | **BN** mở **Thông báo → Chỉ định xét nghiệm → Đánh dấu đã đọc → Mở hồ sơ → Xét nghiệm → Quay lại thông báo**. | Hộp thư giữ trang và trạng thái đọc. Dữ liệu lâm sàng chỉ xuất hiện trong HS-01 sau khi kiểm tra quyền. |
| [A5](#a5--bệnh-án-và-tiếp-nhận) · kết thúc | **BS Minh** mở **Tổng quan → Hoàn tất**, nhập hướng dẫn và xác nhận. **ĐD** tải hàng đợi theo **Đã hoàn tất**. **BN** mở **Hồ sơ của tôi → HS-01** xem hướng dẫn và kết quả fixture. | Ba phiên thấy trạng thái nhất quán. Các nút ghi bị giới hạn theo trạng thái. **QT** kiểm tra quyền và lưu dấu vết diễn tập từ màn hình quản trị, không cần mở dữ liệu lâm sàng của BN. |

## Các nhánh để phủ đủ thao tác

Chạy các bước cập nhật, xóa và thu hồi trên đối tượng giả lập riêng. Giữ HS-01 và cấu hình đang dùng để có thể kiểm tra lại ca chính. Cột **Ca diễn tập** trong ma trận trỏ đến nhóm bên dưới cho từng thao tác; các nhánh có API còn thiếu dùng fixture hoặc mô phỏng có ghi rõ.

### A1 · Tài khoản và phiên

**10 thao tác.** BN đăng ký, đăng nhập và mở hồ sơ cá nhân, lưu một thay đổi. Đăng nhập lại sau khi đặt lại mật khẩu với OTP hợp lệ; thử thêm OTP hết hạn và OTP đã dùng. Trong phiên đã xác thực, đổi mật khẩu qua trang cá nhân. Mô phỏng access token hết hạn để quan sát refresh nền, sau đó đăng xuất. QT mở **Tài khoản → Thêm nhân viên** để kích hoạt route tạo nhân viên. Kiểm tra **Về đăng nhập** từ hai luồng đăng ký và khôi phục. Gửi OTP cần dịch vụ cấu hình hoặc fixture.

### A2 · Cơ sở

**15 thao tác.** Với từng cấp chi nhánh, khoa, phòng, đi qua **Danh sách → Thêm → Chi tiết → Sửa → Lưu**. Đổi bộ lọc cấp cha, kiểm tra Back khôi phục nhánh cây. Dùng một nhánh phụ để thử **Xóa** theo thứ tự phòng → khoa → chi nhánh. Thử chặn xóa đối tượng còn phụ thuộc và kiểm tra danh sách sau khi tải lại.

### A3 · Tài khoản và quyền

**15 thao tác.** Mở danh sách, lọc vai trò, mở chi tiết, tạo một tài khoản giả qua **Thêm tài khoản**, sửa và phân công cho hồ sơ nhân viên phù hợp. Thử ngừng hoạt động rồi xóa mềm tài khoản phụ. Mở **Vai trò & quyền**, tạo và mở lại một vai trò thử, tạo quyền thử, mở danh sách quyền, đổi mô tả, cấp quyền, đọc danh sách quyền của vai trò rồi thu hồi có xác nhận. Xóa quyền sau khi thu hồi. Đối chiếu cả quyền UI và server bằng việc đăng nhập với vai trò đích; danh mục quyền quản trị không tự chứng minh rằng từng handler lâm sàng thực thi quyền đó.

### A4 · Mẫu phiếu

**11 thao tác.** Tạo mẫu, mở danh sách và chi tiết bằng mã, sửa metadata. Tạo, sửa và xóa một phần phụ; tạo, sửa và xóa một câu hỏi phụ. Xem trước ca có cha/con hiện ẩn theo đáp án. Xóa một mẫu thử chưa dùng. Khi HS-01 đã dùng mẫu chính, thử xóa/sửa cấu trúc và kiểm tra mã `1010`. **Sao chép thành mã mới** dùng lại các route tạo, mở chi tiết bản sao và kiểm tra thứ tự, mã câu hỏi mới và tham chiếu cha.

### A5 · Bệnh án và tiếp nhận

**15 thao tác.** Ca chính dùng sàng lọc, tạo hồ sơ, hàng đợi, chi tiết, tóm tắt, lịch sử, tiếp nhận, đọc/sửa câu trả lời và hoàn tất. BN sửa đáp án của HS-01 khi được phép trong trạng thái mở, đọc lại để xác nhận lưu, rồi BS đọc cùng phiên bản. Ca phụ đi từ **Tìm bệnh nhân** tới kết quả trùng tên, không có kết quả, **Tạo bệnh nhân** và kiểm tra trùng điện thoại bằng fixture; hai route tìm/tạo chưa có handler. Mở một hồ sơ phụ đang chờ để BN **Hủy** qua route trạng thái; QT dùng hồ sơ phụ khác để thử xóa mềm. Dùng thêm fixture tiếp nhận đồng thời và truy cập trực tiếp ngoài phạm vi.

### A6 · Tệp và ảnh câu trả lời

**9 thao tác.** Tải một ảnh và một nhóm ảnh, mở thư viện theo chủ tệp, xem nội dung ảnh xác thực. Gắn một ảnh và một nhóm ảnh vào đáp án đã lưu; đọc lại liên kết. Thử gỡ một liên kết, mở thư viện để xác nhận tệp còn đó, rồi xóa tệp phụ chưa liên kết. Kiểm tra xóa tệp đang gắn bị chặn. Mô phỏng mất phản hồi sau khi gắn và đọc lại trước khi thử phần thiếu.

### A7 · UAS7

**4 thao tác.** BN kiểm tra đủ điều kiện trước và sau tiếp nhận, ghi hai điểm thành phần trong ngày, mở lịch sử, chọn tuần theo ngày bắt đầu. Nạp dữ liệu giả 4/7 ngày; kiểm tra ngày thiếu và thử ghi trùng ngày. BS và ĐD đọc lịch sử/tuần từ ngữ cảnh HS-01 và thử truy cập trái phạm vi bằng hồ sơ phụ.

### A8 · Tổn thương

**14 thao tác.** BN tạo đợt liên kết HS-01, mở danh sách cá nhân, mở chi tiết và sửa đợt. Tạo vị trí, mở danh sách vị trí theo đợt, sửa một vị trí. Tạo ảnh từ tệp đã tải, mở timeline theo vị trí và đổi mốc. BS/ĐD mở danh sách đợt từ tab **Tổn thương** của HS-01. Dùng đợt phụ để thử xóa mục ảnh → vị trí → đợt và xác nhận sau mỗi bước. Mở trực tiếp ID ngoài phạm vi để kiểm tra quyền.

### A9 · Toa thuốc và xét nghiệm

**3 thao tác.** BS được phân công gửi toa và chỉ định ở hồ sơ đang khám; đọc danh sách kết quả với vai trò được phép. Dùng mục chưa có kết quả và mục đã có kết quả từ fixture. Thử kê toa lần hai và thử gửi chỉ định với phiên ĐD hoặc BS khác. Mọi tên thuốc, xét nghiệm và giá trị trong diễn tập đều là dữ liệu kiểm thử giao diện.

### A10 · Thông báo

**4 thao tác.** BN chủ động **Bật thông báo** và cấp quyền thiết bị, mở hộp thư, đánh dấu đã đọc, xóa một thông báo thử. Từ một mục có đích, mở HS-01 và quay lại hộp thư. Kiểm tra phiên khác không đọc, đánh dấu hoặc xóa được mục đó. Tắt quyền truy cập hồ sơ trong fixture để kiểm tra hộp thư vẫn hiện nội dung chung và đích bị từ chối.

## Kết quả rà hành trình

| Điểm đi qua | Kết luận |
|---|---|
| **HS-01 qua bốn vai trò** | Luồng thiết kế nối được từ thiết lập cơ sở/mẫu sang BN nộp phiếu, ĐD rà hàng đợi, BS tiếp nhận và trả hướng dẫn về BN. ĐD hiện bàn giao qua hàng đợi. Danh mục API chưa có thao tác đánh dấu đã rà hoặc bàn giao riêng. |
| **Theo dõi lâm sàng** | Ca chính đặt UAS7 và ghi tổn thương trước khi hoàn tất vì handler khóa ghi theo trạng thái. Một hành trình ghi tiếp sau hoàn tất cần chốt quy tắc đủ điều kiện và API tương ứng. |
| **Bộ tìm bệnh nhân, đọc toa và nhập kết quả** | Tìm/tạo BN cần mock. Tạo toa có xác nhận nhưng chưa có API đọc lại toa để hiển thị qua phiên khác. Đọc kết quả xét nghiệm có API; bước nhập/trả kết quả của đơn vị xét nghiệm dùng fixture trong cuộc diễn tập. |
| **Quản trị mẫu → sàng lọc** | Mẫu mới chỉ xuất hiện trong phân loại khi có quy tắc liên kết và mẫu hoạt động. Chuẩn bị fixture quy tắc trước khi chạy, vì editor hiện chưa có hành động ghi quy tắc phân loại. |
| **Quay lại và quyền truy cập** | Hợp đồng chuyển màn hình đã bổ sung đích về từ hồ sơ mở qua lịch sử BN và điểm vào UAS7 cho nhân viên. Phạm vi đọc giữa cơ sở và hồ sơ, Back, focus, route trực tiếp và lưu trạng thái vẫn cần nghiệm thu trên prototype. |

**Đối chiếu độ phủ.** A1–A10 lần lượt gồm 10 + 15 + 15 + 11 + 15 + 9 + 4 + 14 + 3 + 4 = **100 thao tác**. Hai điểm cuối vận hành thuộc kiểm tra dịch vụ riêng. [Ma trận màn hình–API](SCREEN_FLOW.md#ma-trận-màn-hình-và-api)

## Luồng bổ sung để chạy trọn ca giả lập

```mermaid
sequenceDiagram
    participant QT as Quản trị
    participant BN as Bệnh nhân
    participant DD as Điều dưỡng
    participant BS as Bác sĩ
    QT->>QT: Tạo cơ sở, phân công, xem trước mẫu
    QT->>QT: Nạp quy tắc sàng lọc giả lập và xác nhận mở mẫu
    BN->>BN: Sàng lọc, nhập phiếu, xem lại và gửi
    BN->>BN: Đọc câu trả lời đã lưu và gắn ảnh
    DD->>DD: Hàng đợi → HS-01 → rà thông tin và ảnh
    DD-->>BS: Hàng đợi chung: HS-01 · Chờ tiếp nhận
    BS->>BS: Tiếp nhận → Đang khám
    BN->>BN: Ghi UAS7, thêm đợt và ảnh tổn thương
    BS->>BS: Đọc theo dõi, gửi toa và chỉ định
    DD->>DD: Xem chỉ định chờ và kiểm tra kết quả sau khi nạp fixture
    BN->>BN: Hộp thư → HS-01 → đọc kết quả và toa giả lập
    BS->>BS: Hoàn tất kèm hướng dẫn
    BN->>BN: Lịch sử → HS-01 → xem hướng dẫn và lịch sử theo dõi
```

### Chuẩn bị và chuyển tiếp ở các điểm còn thiếu

| Điểm chuyển | Đường bấm và trạng thái để chạy ca | Nguồn dữ liệu và điều kiện đạt |
|---|---|---|
| **QT mở mẫu để BN sàng lọc** | **Mẫu phiếu → Chi tiết → Xem trước**. Thử một đáp án có nhánh con và một đáp án làm ẩn nhánh. **Về chỉnh sửa → Lưu** mẫu có mã, trạng thái hoạt động và loại hồ sơ hợp lệ. Đăng nhập phiên BN mới rồi vào **Hồ sơ của tôi → Tạo phiếu khám → Sàng lọc**. | Nạp fixture quy tắc sau khi tạo mẫu và trước khi BN mở sàng lọc. Quy tắc tham chiếu mã mẫu và mã câu hỏi đã lưu. Đạt khi sàng lọc trả về đúng mã và **Tiếp tục** mở đúng mẫu. Khi dùng bản sao, cập nhật fixture sang mã và mã câu hỏi mới. |
| **BS tìm BN trước khi mở HS-01** | **Hàng đợi → Tìm bệnh nhân → Tìm kiếm → Chọn An → Lịch sử bệnh nhân → HS-01**. **Quay lại lịch sử bệnh nhân → Quay lại kết quả** giữ trang/lọc. Nhánh phụ dùng truy vấn rỗng để mở **Tạo bệnh nhân**, lưu rồi mở lịch sử của tài khoản mới. | Giả lập hai API tìm/tạo. Kết quả tìm An phải trả cùng ID tài khoản BN đã dùng khi tạo HS-01. Tài khoản mới trong nhánh phụ phải được nạp sẵn hoặc ánh xạ sang fixture trước khi gọi API lịch sử. Dùng hàng đợi làm đường vào HS-01 nếu chỉ chạy với backend hiện hữu. |
| **ĐD rà phiếu và chuyển cho BS** | **Hàng đợi → Chờ tiếp nhận → HS-01 → Tổng quan → Câu trả lời → Ảnh → Quay lại hàng đợi**. BS mở cùng mã từ hàng đợi và bấm **Tiếp nhận**. ĐD tải lại và đổi lọc sang **Đang khám** để thấy phân công. | Bàn giao theo mã hồ sơ và hàng đợi hiện có. Rà soát không đổi trạng thái. Đạt khi trước lúc BS bấm hồ sơ vẫn **Chờ tiếp nhận**, sau đó cả hai phiên thấy **Đang khám** với đúng BS. |
| **BN ghi theo dõi trong lúc khám** | **Theo dõi → UAS7 → Ghi điểm hôm nay → Lưu → Tuần**. Sau đó **Theo dõi → Tổn thương → Thêm đợt → Thêm vị trí → Thêm ảnh → Lưu**. BS/ĐD mở hai mục tương ứng từ HS-01. | Dữ liệu chính gọi API trong trạng thái **Đang khám**. Nạp ba ngày UAS7 trước ngày chạy để sau khi BN lưu có 4/7 ngày. Chọn tuần chứa cả bốn ngày. Sau hoàn tất, tải lại: lịch sử còn đọc được, hành động thêm điểm hoặc sửa tổn thương bị khóa trong ngữ cảnh HS-01. |
| **BN đọc lại toa ở phiên khác** | BS **Toa thuốc & xét nghiệm → Tạo toa → Xem lại → Gửi**. BN mở **Thông báo → Toa thuốc → Mở hồ sơ → Toa thuốc & xét nghiệm → Xem toa**, sau đó quay lại thông báo. | API gửi toa dùng hồ sơ thật của ca giả lập. Ở prototype, lưu fixture đọc theo ID HS-01 và ID toa trả về, với các dòng giả lập đã gửi. Cho phép đọc fixture ở phiên BN sở hữu hồ sơ và nhân viên có quyền. Nếu fixture vắng, hiện trạng thái chưa thể tải chi tiết toa. |
| **Chuyển xét nghiệm từ chờ sang có kết quả** | BS gửi chỉ định. ĐD mở **HS-01 → Toa thuốc & xét nghiệm**, xác nhận mục **Chờ kết quả**. Nạp fixture kết quả, ĐD bấm **Tải lại**. BN mở cùng tab qua thông báo chỉ định hoặc lịch sử hồ sơ. | Gắn fixture kết quả vào ID mục xét nghiệm đã tạo. Nếu chạy tích hợp DB thử nghiệm, nạp bằng bộ chuẩn bị dữ liệu; nếu chạy prototype, stub phản hồi theo record ID. Kết quả hiện ở đúng dòng cũ và chỉ người có quyền đọc được. Bước nạp fixture không gán cho vai trò ĐD trong giao diện. |
| **Kết thúc và quay lại sau ngày khám** | BS **Tổng quan → Hoàn tất → Xác nhận**. ĐD mở hàng đợi lọc **Đã hoàn tất**. BN mở lại **Hồ sơ của tôi → HS-01 → Tổng quan**, đọc hướng dẫn rồi quay lại lịch sử. | Cả ba phiên thấy **Đã hoàn tất** sau khi tải lại. Mở thử hành động ghi bằng liên kết cũ phải bị từ chối hoặc chuyển sang xem. Kiểm tra Back không mở lại biểu mẫu hoàn tất đã gửi. |

### Chốt kết quả một lượt chạy

Dùng bốn phiên độc lập trên desktop và mobile. Ghi cho mỗi điểm chuyển mã hồ sơ, vai trò, màn hình trước/sau, hành động quay lại, trạng thái server hoặc fixture và kết quả quan sát. Chỉ đánh dấu đạt khi người sau mở được đúng dữ liệu của người trước và một phiên ngoài phạm vi không đọc hoặc ghi được. Các nhánh A1–A10 lấy kết quả từ [ma trận 100 thao tác](SCREEN_FLOW.md#ma-trận-màn-hình-và-api); ghi riêng thao tác mô phỏng và thao tác gọi backend. Hai điểm cuối vận hành không tham gia ca khám.
