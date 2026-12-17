# Biên bản đối chiếu Bước 2 · Thiết kế giao diện chi tiết DrMayDay

> **Phạm vi:** Chỉ thực hiện **Bước 2 · Thiết kế giao diện chi tiết** trong `TASK.md`. Toàn bộ tệp được ghi gọn trong thư mục `apps/design/`; giữ nguyên `TASK.md`, các tài liệu hiện có trong `docs/*` và `apps/prototype/*` ở trạng thái đọc. Không bắt đầu Bước 3–5, không dùng dữ liệu thật, `.env`, dịch vụ DB/cloud hay khuyến nghị y khoa thật.
> **Trạng thái duyệt:** Đã hoàn tất bộ thiết kế trực quan, đặc tả triển khai, catalogue 11 trạng thái, ma trận 100 thao tác và kiểm thử tự động trên Chromium; **chưa đánh dấu nghiệm thu chốt** — chờ Codex kiểm thử độc lập và chủ repo chốt các lựa chọn thiết kế.

---

## 1. Danh mục đầu ra trong `apps/design/`

| Tệp | Vai trò |
|---|---|
| `apps/design/index.html` | Trang duyệt bộ thiết kế trực quan (mở thẳng bằng `file://` hoặc qua `server.mjs`), chứa ví dụ luồng **HS-01** cho 4 vai trò, Token & Thành phần, Catalogue 11 trạng thái, Ma trận 100 API và đủ 10 nhóm màn hình ma trận. |
| `apps/design/tokens.css` | Design tokens chuẩn hóa (màu ngữ nghĩa WCAG 2.1 AA, kiểu chữ, khoảng cách 4px, bo góc, bóng đổ, z-index, reduced-motion). |
| `apps/design/styles.css` | Bộ định kiểu responsive cho Desktop (`1440×900`), Tablet (`821–1023px`), Mobile (`390×844`) và viewport thu ngắn mô phỏng bàn phím ảo (`height <= 520px`). |
| `apps/design/data/matrix-data.js` | Dữ liệu chuẩn hóa cho đủ **100 thao tác nghiệp vụ** thuộc 10 nhóm (A1–A10), tách riêng endpoint vận hành, dữ liệu luồng HS-01 cho 4 vai trò, 11 trạng thái và 14 cặp tương phản màu. |
| `apps/design/data/screens-data.js` | Bố cục trực quan độ chi tiết triển khai cho đủ 10 nhóm ma trận (danh sách/chi tiết/lớp phủ + chú giải ngắn) và mẫu tái hiện 11 trạng thái. |
| `apps/design/app.js` | Điều hướng hash tương thích `file://` và HTTP, quản lý focus trap / Escape / trả focus lớp phủ, điều hướng phím tablist và các mô phỏng tương tác (cây cơ sở, lọc năm sinh đơn/khoảng, câu hỏi phụ thuộc, dòng thuốc/xét nghiệm động). |
| `apps/design/server.mjs` | Máy chủ HTTP Node.js thuần cục bộ (mặc định `http://127.0.0.1:4174/`, không phụ thuộc ngoài). |
| `apps/design/DESIGN_SPEC.md` | Đặc tả triển khai chi tiết cho đội frontend: token, breakpoint, chuẩn 12 thành phần, bảng trường (thứ tự/nhãn/bắt buộc/mặc định/đơn vị/lỗi/xác nhận), phân cấp hiển thị theo vai trò, quy tắc điểm vào/Back/hủy/focus và 5 hành vi chuyên biệt. |
| `apps/design/STATE_CATALOGUE.md` | Catalogue đầy đủ 11 trạng thái bắt buộc và bảng ánh xạ mã lỗi JSON (`1000`, `1002–1004`, `1006–1008`, `1009/9995`, `1010`, `9992/9994`, `9993/9996`, `9998/9999/mạng`). |
| `apps/design/API_UI_MATRIX.md` | Ma trận đối chiếu đủ **100 thao tác nghiệp vụ** của 10 nhóm (A1–A10) theo `docs/SCREEN_FLOW.md`, đánh dấu rõ dữ liệu mock và phụ thuộc chưa có trong repo, loại riêng 2 nhóm endpoint vận hành. |
| `apps/design/verify.mjs` | Kịch bản kiểm thử tự động: đối chiếu 100/100 thao tác với `docs/SCREEN_FLOW.md`, tự khởi chạy server, chạy Playwright Chromium kiểm tra Desktop `1440×900`, Mobile `390×844`, Mobile thu ngắn `390×460` và mở trực tiếp `file://`. |
| `apps/design/DESIGN_REVIEW_REPORT.md` | Biên bản đối chiếu 6 mục Bước 2, giới hạn và hướng dẫn mở/kiểm thử (tệp này). |

---

## 2. Biên bản đối chiếu 6 mục Bước 2 (`TASK.md`)

| Mục Bước 2 trong `TASK.md` | Đối chiếu sản phẩm đầu ra | Trạng thái kiểm tra kỹ thuật |
|---|---|---|
| **Mục 1:** Chuẩn hóa khung trang, điều hướng theo vai trò, tiêu đề, hành động chính, bảng, thẻ mobile, bộ lọc, phân trang, tab, ngăn chi tiết, hộp thoại và thông báo lỗi. | [tokens.css](tokens.css), [styles.css](styles.css), [DESIGN_SPEC.md](DESIGN_SPEC.md#2-breakpoint-khung-trang-và-chuẩn-thành-phần), mục **Token & Thành phần** trong [index.html](index.html#tokens). | Đã dựng thành phần thực tế, kiểm tra trên Chromium `1440×900` và `390×844`. |
| **Mục 2:** Hoàn thiện bố cục desktop/mobile cho 10 nhóm màn hình trong ma trận; định nghĩa thông tin ở danh sách, chi tiết hoặc ngữ cảnh được cấp quyền; mobile dùng được khi bàn phím ảo mở. | Đủ 10 nhóm (`group-1` đến `group-10`) + ví dụ luồng **HS-01** cho 4 vai trò trong [index.html](index.html) & [screens-data.js](data/screens-data.js); phân cấp hiển thị tại [DESIGN_SPEC.md](DESIGN_SPEC.md#4-phân-cấp-hiển-thị-theo-vai-trò-và-phạm-vi-truy-cập). | Đạt 0 tràn ngang trên toàn bộ 14 màn hình ở `1440×900`, `390×844` và `390×460` (ô nhập và nút hành động không bị che). |
| **Mục 3:** Chốt nhãn tiếng Việt, thứ tự trường, bắt buộc, mặc định, đơn vị, lỗi tại trường, xác nhận; đặc tả rõ câu hỏi phụ thuộc, lọc năm sinh đơn/khoảng, cây cơ sở và dòng thuốc/xét nghiệm động. | [DESIGN_SPEC.md](DESIGN_SPEC.md#3-đặc-tả-chi-tiết-trường-dữ-liệu-theo-nhóm-màn-hình) và [Mục 6 · 5 hành vi chuyên biệt](DESIGN_SPEC.md#6-đặc-tả-5-hành-vi-tương-tác-chuyên-biệt); có mẫu tương tác trực tiếp trong Nhóm 2, Nhóm 4 và Nhóm 6. | Đã kiểm chứng tự động tương tác đổi chi nhánh xóa khoa/phòng, lọc năm sinh `min > max`, ẩn/hiện câu hỏi con và thêm dòng thuốc/XN. |
| **Mục 4:** Thiết kế trạng thái tải, rỗng, mất mạng, bị từ chối, phiên hết hạn, đang gửi, thành công; ảnh tải được nhưng gắn lỗi, tuần UAS7 thiếu ngày, mẫu đã dùng và tiếp nhận đồng thời. | [STATE_CATALOGUE.md](STATE_CATALOGUE.md) và mục **Catalogue 11 trạng thái** ([index.html#states](index.html#states)) có thể xem tổng thể và chuyển đổi tái hiện từng trạng thái. | Đủ 11/11 trạng thái hiển thị sạch trên desktop và mobile. |
| **Mục 5:** Chốt độ tương phản, thứ tự Tab, focus khi mở/đóng lớp phủ, nhãn cho trình đọc màn hình và chỉ báo đọc được khi lỗi/trạng thái thay đổi. | [tokens.css](tokens.css) (nâng chuẩn viền `#64748b` và cảnh báo `#92400e`), [DESIGN_SPEC.md](DESIGN_SPEC.md#52-thứ-tự-tab-focus-và-trình-đọc-màn-hình-wcag-21-aa), `aria-live` & focus trap trong [app.js](app.js). | 14/14 cặp token đạt WCAG 2.1 AA (thấp nhất `4.76:1`), 100% điều khiển hiển thị có accessible name, focus trap & Escape trả focus đúng nút mở. |
| **Mục 6:** So lại thiết kế với ma trận màn hình–API và các ca A1–A10; gắn từng hành động với vai trò, trạng thái, đích đến và kết quả sau khi lưu/hủy hoặc đọc. | [API_UI_MATRIX.md](API_UI_MATRIX.md) và [matrix-data.js](data/matrix-data.js) (xem lọc tại [index.html#matrix](index.html#matrix)). | Đối chiếu tự động khớp 100/100 thao tác với `docs/SCREEN_FLOW.md`, đúng 10 nhóm (`10,15,15,15,4,3,9,14,4,11`) và A1–A10, tách riêng endpoint vận hành. |

---

## 3. Cách mở cục bộ và lệnh chạy kiểm thử

- **Cách 1 · Mở trực tiếp tệp HTML (không cần chạy server):**
  Mở đường dẫn cục bộ `apps/design/index.html` trực tiếp trong trình duyệt (đã kiểm chứng mở qua `file://` không lỗi CORS/JS).
- **Cách 2 · Mở qua một URL cục bộ:**
  ```bash
  node apps/design/server.mjs
  ```
  Sau đó truy cập `http://127.0.0.1:4174/` (có thể đổi cổng qua biến môi trường `PORT`).
- **Chạy bộ kiểm thử tự động (tự khởi chạy server, đối chiếu ma trận 100 dòng và chạy Chromium):**
  ```bash
  node apps/design/verify.mjs
  ```
  Hỗ trợ biến môi trường tùy chọn `PLAYWRIGHT_MODULE` và `CHROMIUM_EXECUTABLE_PATH` (mặc định tự nhận đường dẫn máy hiện tại rồi fallback về gói `playwright`).

---

## 4. Kết quả thực chạy trên Chromium (sau vòng sửa lỗi theo kiểm thử độc lập của Codex)

Lần chạy xác minh sau cùng bằng `node apps/design/verify.mjs`: **`9/9` nhóm kiểm tra ĐẠT (`exit code 0`)**.

| Hạng mục kiểm tra | Phạm vi xác minh | Kết quả thực chạy |
|---|---|---|
| 1. Đối chiếu artefact & `API_UI_MATRIX.md` | Khớp từng dòng trong 100 thao tác với `docs/SCREEN_FLOW.md`; xác nhận `/api/health` và `/api/testing/identity` tách riêng khỏi 100 dòng. | **PASS** |
| 2. Mở trực tiếp `file://` | Mở `apps/design/index.html` trực tiếp không qua server, tải đủ 100 dòng ma trận, 0 `pageerror`. | **PASS** |
| 3. Kiểm tra runtime `matrix-data.js` | Đủ 100 dòng, 10 nhóm (`10,15,15,15,4,3,9,14,4,11`), 10 ca A1–A10 (`10,15,15,11,15,9,4,14,3,4`), 11 trạng thái, 2 nhóm endpoint vận hành tách riêng. | **PASS** |
| 4. Độ tương phản WCAG 2.1 AA | Tính toán tỷ lệ tương phản trên 14 cặp token màu chính lấy từ `:root` trong Chromium (ngưỡng ≥ `4.5:1` chữ, ≥ `3.0:1` viền & vòng focus). | **PASS** (thấp nhất `4.76:1`) |
| 5. Desktop `1440×900` | Duyệt đủ 14 màn hình (10 nhóm + HS-01 + Token + 11 trạng thái + Ma trận 100 dòng), kiểm tra bounding-box header, 0 tràn ngang, 0 lỗi JS, 100% điều khiển hiển thị có tên accessible. | **PASS** |
| 6. Bàn phím, Focus & State Catalogue Desktop | Skip-link (`Tab` → `Enter`), mở hộp thoại bằng `Enter`, focus trap + `Escape` trả focus; State Catalogue giữ focus khi bấm `Enter`, hỗ trợ `ArrowRight`/`ArrowLeft` vòng kín qua 11 tab, gắn đúng `aria-controls` và `tabpanel` (`aria-labelledby`). | **PASS** |
| 7. Hành vi chuyên biệt & hồi quy tìm kiếm/escaping | Cascade Chi nhánh → Khoa → Phòng xóa mục con cũ; lọc năm sinh chặn `min > max`; thêm dòng thuốc/XN; tìm kiếm ma trận giữ nguyên `Tiếp nhận "HS-01"`, giữ vị trí con trỏ khi sửa giữa chuỗi, hỗ trợ IME (`compositionstart`/`compositionend`) và không đưa từ khóa lên URL; câu hỏi phụ thuộc hiển thị nguyên văn `<img ...> & "ngứa <3>"` bằng text node (không parse HTML). | **PASS** |
| 8. Mobile `390×844` (header, drawer & state select) | Đo bounding box thực tế của header (Menu, tên hiệu, nhãn & dropdown vai trò nằm trọn trong `390px`, không đè/cắt, vùng chạm ≥ `44×44px`); drawer đóng được gắn `inert` + `aria-hidden` + `visibility: hidden` (Tab không lọt vào), drawer mở có `role="dialog"` + `aria-modal="true"` + nền ngoài `inert` + vòng `Tab`/`Shift+Tab`, `Escape`/nút đóng trả focus về `Menu`, chọn mục chuyển focus tới `h1`, resize lên `1440×900` khôi phục thanh bên desktop; mobile `<select>` của State Catalogue giữ focus khi đổi; 0 tràn ngang trên 14 màn hình. | **PASS** |
| 9. Mobile thu ngắn `390×460` & gọn `320×568` | Kiểm tra bounding-box header không đè/cắt và vùng chạm ≥ `44px` ở cả `390×460` và `320×568`; trên `390×460` (mô phỏng bàn phím ảo), header bỏ `sticky` (`position: static`), 0 tràn ngang, ô nhập focus nằm trọn trong `460px` và nút hành động chính cuộn tới rõ ràng (≥ `44px`). | **PASS** |

### Các lỗi từ kiểm thử độc lập của Codex đã khắc phục trong vòng này
1. **Header mobile bị đè/cắt ở `390×844` (`index.html`, `styles.css`):** Chuyển header mobile sang bố cục 2 hàng gọn (`☰ Menu` + tên hiệu có `min-width: 0; text-overflow: ellipsis` ở hàng 1; nhãn `Vai trò:` + bộ chọn rộng 100% cao ≥ `44px` ở hàng 2), bỏ inline style chiều cao `36px` và xác minh bằng bounding-box thực ở `390×844`, `390×460` và `320×568`.
2. **Mobile drawer khi đóng vẫn nhận Tab và thiếu focus trap khi mở (`app.js`, `styles.css`, `index.html`):** Đồng bộ qua `matchMedia('(max-width: 820px)')` + `resize`: khi đóng trên mobile đặt `inert = true`, `aria-hidden="true"` và `visibility: hidden`; khi mở gắn `role="dialog"`, `aria-modal="true"`, `aria-labelledby="sidebar-drawer-title"`, đặt nền ngoài (`skip-link`, `header`, `main`) ở trạng thái `inert`, giữ vòng `Tab`/`Shift+Tab` trong drawer, flush style trước khi focus `#btn-close-mobile-menu`, trả focus về `#btn-mobile-menu` khi đóng (`Escape`/nút đóng), chuyển focus tới `h1` khi chọn mục và tự khôi phục sidebar khi resize lên desktop.
3. **Mất focus khi đổi mục ở State Catalogue (`app.js`):** Cập nhật tiêu đề, badge, bảng `tabpanel` và trạng thái tab tại chỗ thay vì vẽ lại toàn bộ DOM; giữ focus trên tab desktop khi bấm `Enter`/`Click` và trên `#mobile-state-select` khi đổi lựa chọn; bổ sung điều hướng phím `ArrowLeft`/`ArrowRight`/`Home`/`End` vòng kín, roving `tabindex` và liên kết `aria-controls` ↔ `aria-labelledby`.
4. **Cắt chuỗi có dấu ngoặc kép / mất con trỏ ở tìm kiếm ma trận và nội suy `innerHTML` ở câu hỏi phụ thuộc (`app.js`):** Gán `mxSearch.value` qua thuộc tính DOM, chỉ cập nhật vùng `#matrix-results-region`, tôn trọng sự kiện IME (`compositionstart`/`compositionend`), giữ nguyên từ khóa trong bộ nhớ không đưa lên URL; thay `innerHTML` ở bản xem trước câu hỏi phụ thuộc bằng DOM text node thuần để giữ nguyên mọi ký tự `< > " &`.

---

## 5. Phân biệt kiểm thử mô phỏng và kiểm thử thiết bị thật · Giới hạn

### Phân biệt mô phỏng (Chromium Headless) với thiết bị thật
- **Đã xác minh bằng mô phỏng trong Bước 2:** Đáp ứng bố cục và bounding-box thực tế tại `1440×900`, `390×844`, `390×460` và `320×568`; kiểm soát CSS `overflow-x`, `position: static` khi chiều cao thấp, kích thước chữ input `16px` và vùng chạm `44px`; độ tương phản màu toán học WCAG 2.1 AA; cây DOM focus trap, `inert`, `Escape`, `ArrowLeft`/`ArrowRight`, IME events và thuộc tính accessible name.
- **Chưa thể thay thế kiểm thử trên thiết bị thật (cần thực hiện ở Bước 4–5):** Hành vi `visualViewport` thực tế khi bàn phím hệ điều hành iOS Safari / Android Chrome bật lên kèm bộ gõ tiếng Việt thật (Telex/VNI); thao tác chạm bằng một tay, cuộn quán tính và cử chỉ vuốt hệ thống; đọc thực tế bằng trình đọc màn hình (VoiceOver iOS/macOS, TalkBack Android, NVDA/JAWS Windows); chọn ảnh thật từ camera/thư viện thiết bị và hiển thị thông báo đẩy FCM trên màn hình khóa thật.

### Giới hạn & Phụ thuộc chưa có trong repo
- Toàn bộ giao diện Bước 2 dùng dữ liệu giả lập (fixture tĩnh) phục vụ duyệt thiết kế; chưa kết nối backend `apps/api`.
- **6 điểm phụ thuộc tiếp tục kế thừa từ `TASK.md` (phạm vi 4 vai trò: QT, BN, ĐD, BS) và được đánh dấu trong `API_UI_MATRIX.md`:**
  1. `GET /api/doctor/patients` và `POST /api/doctor/patients` chưa có handler (đang mô phỏng cho luồng BS; cần chốt hợp đồng tìm kiếm bảo vệ từ khóa có thông tin định danh thay vì đưa vào query HTTP GET).
  2. Danh mục API chưa có `GET` đọc lại chi tiết toa thuốc ở phiên khác (hiện dùng fixture khi BN/nhân viên mở lại hồ sơ).
  3. Chưa có API nhập/trả kết quả xét nghiệm (hiện dùng fixture chuyển `Chờ kết quả` → `Đã có kết quả`).
  4. Chưa có API quản trị quy tắc sàng lọc → mẫu phiếu (cần fixture ánh xạ tới `code_template` hoạt động).
  5. Phạm vi đọc dữ liệu lâm sàng của nhân viên (ĐD/BS) theo cơ sở/phân công cần được backend thực thi chặt trên các handler đang cho đọc rộng (`medical_records`, `uas7-scores`, `image-attachments`, `lesion-episodes`, `lab-results`).
  6. Dịch vụ gửi OTP và Firebase Cloud Messaging (Push) cần cấu hình môi trường đích.

---

## 6. Các điểm còn chờ chủ repo duyệt chốt trước khi sang Bước 3 (trong phạm vi 4 vai trò: QT, BN, ĐD, BS)

1. **Hệ thống màu và tương phản đề xuất:** Chốt việc nâng viền ô nhập liệu từ `#94a3b8` (Bước 1) lên `#64748b` và màu chữ cảnh báo lên `#92400e` để đạt chuẩn WCAG 2.1 AA ở tất cả 14 cặp màu.
2. **Mật độ bảng desktop & thẻ mobile:** Chốt số cột tối thiểu trong Hàng đợi khám (ĐD/BS) và Danh sách tài khoản (QT), che SĐT `••••0123` ở danh sách và chỉ hiện đầy đủ ở ngăn chi tiết có quyền.
3. **Bộ tìm bệnh nhân cho BS (`GET/POST /api/doctor/patients`):** Chốt phương án giữ từ khóa nhạy cảm khỏi query URL (chuyển qua body hoặc lớp trung gian server) và phạm vi sử dụng fixture trong khi chờ handler.
4. **Quy tắc bàn giao ĐD → BS và theo dõi của BN sau hoàn tất:** Xác nhận tiếp tục giữ mô hình ĐD bàn giao qua hàng đợi chung (không thêm trạng thái mới) và chỉ cho BN ghi UAS7/tổn thương khi hồ sơ `Đang khám`, hay mở rộng hợp đồng ở giai đoạn sau.
5. **Nguồn đọc lại toa thuốc & trả kết quả xét nghiệm:** Quyết định giữa giữ fixture thử nghiệm cho luồng BN/ĐD/BS hay bổ sung hợp đồng API tương ứng trước bản phát hành.
