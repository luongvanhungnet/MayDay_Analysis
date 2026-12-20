# DrMayDay: giao diện theo bản sao Figma

Nguồn thiết kế: [DrMayDay · Thiết kế sản phẩm](https://www.figma.com/design/t5xXhzBvT9Gt1PZz0xCqpo/Untitled--Copy-?node-id=0-1). Thay đổi chỉ nằm ở frontend; API, cơ sở dữ liệu, dữ liệu kiểm thử và cấu hình triển khai không đổi.

| Nhóm | Phần cập nhật | Giữ nguyên / không dựng giả |
|---|---|---|
| Giao diện chung | Một thanh điều hướng ngang trong header trên mọi màn hình đã đăng nhập, popup tài khoản/thông báo, các trạng thái hộp thư và hồ sơ cá nhân | Header thu gọn trên thiết bị nhỏ, thao tác bàn phím, search công cụ, đồng bộ, đường dẫn và phân quyền đang dùng |
| Bệnh nhân | Tổng quan, Hồ sơ của tôi, UAS7, tổn thương, danh sách theo dõi | UAS7 lấy dữ liệu từ API hiện hữu, không dùng điểm minh họa. Theo dõi toa, xét nghiệm và thư viện vẫn sử dụng đường dẫn hiện tại |
| Bác sĩ và điều dưỡng | Hàng đợi, tìm bệnh nhân, xem nhanh, hồ sơ, phiếu tiếp nhận, trình điền và hộp thoại hoàn tất | Giữ lọc, tìm khi gõ, trạng thái và các quyền của API. Không thêm bộ lọc toàn hệ thống hay số liệu tổng hợp theo ngày chưa có endpoint phù hợp |
| Quản trị | Tổng quan, tài khoản, phân công, cơ sở, vai trò và quyền, mẫu phiếu | Tổng quan dùng ba số liệu đã có nguồn đọc. Không dùng số liệu minh họa về lượt tiếp nhận, việc cần xử lý hay phân công |
| Mẫu khám | Danh mục, nháp, nhóm câu hỏi, xem trước tương tác, xác nhận | Giữ luồng cập nhật và kiểm tra hiện có cho native/compat. Không thêm chức năng của khu vực đề xuất hoặc bộ chọn tài khoản prototype |

Hai trang mới là `/patient/overview` và `/admin/overview`, cùng xuất hiện trong menu của đúng vai trò. Giữ trang vào mặc định hiện tại và giữ các URL đã có để không gãy bookmark. Màn hình chưa có mẫu giữ nội dung cũ nhưng dùng cùng header. Không có sidebar trái. Trang xác thực vẫn dùng bố cục công khai và không hiện menu theo vai trò trước khi đăng nhập.

## Kiểm thử cục bộ

Chạy `npm run build -w @mayday/web` rồi `npm run verify:web`. Bộ kiểm thử giao diện nằm trong `apps/web/tests/`, gồm `figma-copy-shell-browser.mjs`, `patient-figma-copy-browser.mjs`, `copy-account-browser.mjs` và `template-workspace-browser.mjs`. Dùng Chromium/Playwright với dữ liệu giả lập, không dùng thông tin bệnh nhân thật.
