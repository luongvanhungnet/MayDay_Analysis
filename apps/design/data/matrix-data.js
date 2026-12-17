/* ==========================================================================
   DrMayDay · 100-Operation API-UI Matrix, HS-01 Role Journey & State Catalogue
   Nguồn sự thật: docs/SCREEN_FLOW.md, docs/WORKFLOW_WALKTHROUGH.md, docs/API_SPEC.md
   Dữ liệu giả lập phục vụ duyệt thiết kế Bước 2 (không phải dữ liệu/khuyến nghị y khoa thật).
   ========================================================================== */
(function (global) {
  'use strict';

  const GROUPS = [
    { id: 'group-1', number: 1, name: 'Tài khoản và phiên', scenario: 'A1', count: 10, roles: ['Khách', 'ĐN', 'QT'] },
    { id: 'group-2', number: 2, name: 'Tài khoản và quyền', scenario: 'A3', count: 15, roles: ['QT'] },
    { id: 'group-3', number: 3, name: 'Cơ sở y tế', scenario: 'A2', count: 15, roles: ['QT', 'ĐN'] },
    { id: 'group-4', number: 4, name: 'Bệnh nhân và bệnh án', scenario: 'A5', count: 15, roles: ['BN', 'ĐD', 'BS', 'QT'] },
    { id: 'group-5', number: 5, name: 'UAS7', scenario: 'A7', count: 4, roles: ['BN', 'ĐD', 'BS'] },
    { id: 'group-6', number: 6, name: 'Toa thuốc và xét nghiệm', scenario: 'A9', count: 3, roles: ['BS', 'ĐD', 'BN'] },
    { id: 'group-7', number: 7, name: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6', count: 9, roles: ['BN', 'ĐD', 'BS', 'QT'] },
    { id: 'group-8', number: 8, name: 'Theo dõi tổn thương', scenario: 'A8', count: 14, roles: ['BN', 'ĐD', 'BS'] },
    { id: 'group-9', number: 9, name: 'Thông báo', scenario: 'A10', count: 4, roles: ['ĐN'] },
    { id: 'group-10', number: 10, name: 'Mẫu phiếu', scenario: 'A4', count: 11, roles: ['QT', 'ĐN'] }
  ];

  // Đủ đúng 100 dòng nghiệp vụ (93 thao tác chính + 7 thao tác bổ sung từ test) khớp docs/SCREEN_FLOW.md
  const MATRIX_ROWS = [
    // === NHÓM 1: Tài khoản và phiên (10 · A1) ===
    {
      stt: 1, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'POST', path: '/api/auth/signup', specAnchor: 's2-5', kind: 'Ghi',
      entry: 'Đăng nhập → Đăng ký → nút "Đăng ký"',
      roleScope: 'Khách (chưa đăng nhập)',
      condition: 'Họ tên, SĐT chưa tồn tại, giới tính, mật khẩu hợp lệ',
      destination: 'Màn hình Đăng nhập kèm thông báo xác nhận tạo tài khoản',
      outcome: 'Lưu (1000): Tạo tài khoản BN, chuyển về Đăng nhập. Lỗi (1002/9996): Giữ dữ liệu đã nhập, chỉ lỗi tại trường. Hủy ("Về đăng nhập"): Hỏi bỏ thay đổi nếu đang nhập dở, về Đăng nhập.',
      dependencyTag: 'Sẵn có · Kiểm tra ánh xạ giới tính',
      isMockOrDep: false
    },
    {
      stt: 2, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'POST', path: '/api/auth/login', specAnchor: 's2-9', kind: 'Ghi',
      entry: 'Đăng nhập → nút "Đăng nhập"',
      roleScope: 'Khách',
      condition: 'SĐT đúng định dạng và mật khẩu hợp lệ',
      destination: 'Trang chính theo vai trò (QT→Cơ sở y tế, ĐD/BS→Hàng đợi khám, BN→Hồ sơ của tôi)',
      outcome: 'Lưu (1000): Lưu token trong bộ nhớ phiên, mở workspace theo vai trò. Lỗi (1004/9995/9992): Giữ SĐT, báo lỗi tại biểu mẫu.',
      dependencyTag: 'Sẵn có · Dùng hợp đồng phone/password',
      isMockOrDep: false
    },
    {
      stt: 3, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'POST', path: '/api/auth/refresh-token', specAnchor: 's2-12', kind: 'Ghi (nền)',
      entry: 'Tự động chạy nền khi access token hết hạn (401 / mã 9998)',
      roleScope: 'Phiên có refresh token hợp lệ',
      condition: 'Access token hết hạn nhưng refresh token còn hạn, chưa thu hồi; dùng chung 1 lượt làm mới cho các yêu cầu đồng thời',
      destination: 'Giữ nguyên màn hình hiện tại (thành công) hoặc về Đăng nhập (thất bại)',
      outcome: 'Thành công (1000): Thay cặp token trong bộ nhớ, chạy lại request đang chờ. Hết hạn (9998): Dọn phiên cục bộ, về Đăng nhập và nhắc đối chiếu nếu đang ghi dở.',
      dependencyTag: 'Chưa có test trực tiếp · Cần kiểm tra quay vòng token',
      isMockOrDep: true
    },
    {
      stt: 4, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'POST', path: '/api/auth/logout', specAnchor: 's2-16', kind: 'Ghi',
      entry: 'Thanh điều hướng / Menu → nút "Đăng xuất"',
      roleScope: 'ĐN (mọi vai trò đang có phiên)',
      condition: 'Người dùng xác nhận rời phiên hiện tại (nếu biểu mẫu đang bẩn, hỏi bỏ thay đổi trước)',
      destination: 'Màn hình Đăng nhập',
      outcome: 'Lưu (1000 hoặc 9998): Thu hồi token phiên hiện tại, dọn sạch bộ nhớ phiên/dữ liệu nhạy cảm/blob URL, chuyển Đăng nhập. Hủy: Ở lại màn hình hiện tại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 5, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'POST', path: '/api/auth/forgot-password', specAnchor: 's2-20', kind: 'Ghi',
      entry: 'Đăng nhập → "Quên mật khẩu" → nút "Gửi mã" / "Gửi lại mã"',
      roleScope: 'Khách',
      condition: 'Số điện thoại đã đăng ký trong hệ thống',
      destination: 'Bước nhập OTP 6 số và mật khẩu mới',
      outcome: 'Lưu (1000): Chuyển sang bước nhập OTP (hoặc làm mới OTP tại chỗ khi bấm "Gửi lại mã"). Lỗi (9992): Giữ SĐT, báo lỗi tại trường. Hủy ("Về đăng nhập"): Về Đăng nhập.',
      dependencyTag: 'Phụ thuộc dịch vụ gửi OTP · Dùng fixture trong thử nghiệm',
      isMockOrDep: true
    },
    {
      stt: 6, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'POST', path: '/api/auth/change-password', specAnchor: 's2-23', kind: 'Ghi',
      entry: 'Hồ sơ cá nhân → nút "Đổi mật khẩu" → nút "Lưu"',
      roleScope: 'ĐN · bản thân',
      condition: 'Mật khẩu cũ đúng, mật khẩu mới hợp lệ và khớp xác nhận mật khẩu',
      destination: 'Chi tiết Hồ sơ cá nhân (hoặc Đăng nhập nếu chính sách thu hồi phiên)',
      outcome: 'Lưu (1000): Báo đổi mật khẩu thành công, quay về chi tiết Hồ sơ cá nhân. Lỗi (9995/1004): Báo lỗi tại trường tương ứng. Hủy: Về chi tiết Hồ sơ cá nhân.',
      dependencyTag: 'Sẵn có · Xác minh chính sách thu hồi phiên khi đổi',
      isMockOrDep: false
    },
    {
      stt: 7, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'POST', path: '/api/auth/create-staff', specAnchor: 's2-27', kind: 'Ghi',
      entry: 'Tài khoản → nút "Thêm nhân viên" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Họ tên, SĐT chưa trùng, mật khẩu, vai trò nhân viên, Chi nhánh → Khoa hợp lệ (Phòng tùy chọn thuộc Khoa)',
      destination: 'Ngăn/màn hình chi tiết tài khoản nhân viên vừa tạo',
      outcome: 'Lưu (1000): Tạo nhân viên kèm phân công, tải lại danh sách, mở chi tiết. Lỗi (1002/1004/9992/9996): Giữ biểu mẫu, báo lỗi tại trường. Hủy: Về danh sách Tài khoản.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 8, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'GET', path: '/api/profile', specAnchor: 's2-31', kind: 'Đọc',
      entry: 'Đầu trang / Menu → "Hồ sơ cá nhân"',
      roleScope: 'ĐN · bản thân',
      condition: 'Phiên đăng nhập còn hiệu lực',
      destination: 'Màn hình Hồ sơ cá nhân (chế độ xem)',
      outcome: 'Đọc (1000): Hiển thị họ tên, điện thoại, giới tính, vai trò và thông tin cá nhân được phép. Lỗi (9998): Thử làm mới phiên/về Đăng nhập. Nút "Quay lại" về màn hình nguồn.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 9, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'PUT', path: '/api/profile', specAnchor: 's2-34', kind: 'Ghi',
      entry: 'Hồ sơ cá nhân → "Chỉnh sửa" → nút "Lưu"',
      roleScope: 'ĐN · bản thân',
      condition: 'Các trường cá nhân được phép sửa hợp lệ về định dạng',
      destination: 'Chi tiết Hồ sơ cá nhân (chế độ xem)',
      outcome: 'Lưu (1000): Cập nhật chi tiết và tải lại hồ sơ cá nhân. Lỗi (1002/1003): Giữ dữ liệu, báo tại trường. Hủy: Hỏi bỏ thay đổi nếu bẩn, về chế độ xem.',
      dependencyTag: 'Sẵn có · Kiểm tra ánh xạ giới tính',
      isMockOrDep: false
    },
    {
      stt: 10, groupId: 'group-1', groupName: 'Tài khoản và phiên', scenario: 'A1',
      method: 'POST', path: '/api/auth/reset-password', specAnchor: 'extra', kind: 'Ghi',
      entry: 'Khôi phục mật khẩu (bước OTP) → nút "Đặt lại mật khẩu"',
      roleScope: 'Khách · OTP còn hạn, chưa sử dụng',
      condition: 'SĐT, mã OTP 6 chữ số hợp lệ, mật khẩu mới và xác nhận tại UI khớp nhau',
      destination: 'Màn hình Đăng nhập kèm thông báo xác nhận đặt lại thành công',
      outcome: 'Lưu (1000): Chuyển về Đăng nhập. Lỗi (9993 OTP sai/hết hạn/đã dùng): Giữ nguyên SĐT, xóa ô OTP, hiện nút "Gửi lại mã". "Đổi số điện thoại": Quay bước 1 giữ SĐT, xóa OTP.',
      dependencyTag: 'Bổ sung từ test (W1 RPW) · Phụ thuộc dịch vụ OTP',
      isMockOrDep: true
    },

    // === NHÓM 2: Tài khoản và quyền (15 · A3) ===
    {
      stt: 11, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'GET', path: '/api/admin/users', specAnchor: 's3-5', kind: 'Đọc',
      entry: 'Điều hướng QT → "Tài khoản" / đổi lọc vai trò hoặc phân trang',
      roleScope: 'QT',
      condition: 'Tài khoản có quyền quản trị tài khoản',
      destination: 'Danh sách Tài khoản (bảng desktop / thẻ mobile) kèm phân trang',
      outcome: 'Đọc (1000): Hiển thị trang hiện tại, tổng số, tên, vai trò, trạng thái, liên hệ đã che (••••0123); đặt lại chi tiết chọn nếu ngoài tập lọc. Rỗng/Lỗi: Hiện trạng thái rỗng hoặc "Thử lại".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 12, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'GET', path: '/api/admin/users/:id', specAnchor: 's3-8', kind: 'Đọc',
      entry: 'Tài khoản → bấm một hàng/thẻ tài khoản',
      roleScope: 'QT',
      condition: 'ID tài khoản tồn tại',
      destination: 'Ngăn chi tiết bên phải (desktop) / Màn hình chi tiết toàn phần (mobile)',
      outcome: 'Đọc (1000): Hiển thị đầy đủ liên hệ (theo quyền QT), vai trò, trạng thái hoạt động, phân công cơ sở. Lỗi (9992/1009): Báo không tồn tại hoặc bị từ chối. "Đóng chi tiết": Khôi phục trang danh sách.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 13, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'POST', path: '/api/admin/users', specAnchor: 's3-12', kind: 'Ghi',
      entry: 'Tài khoản → nút "Thêm tài khoản" → nút "Lưu"',
      roleScope: 'QT · vai trò đích ngoài QT',
      condition: 'Họ tên, SĐT chưa trùng, mật khẩu, giới tính, vai trò, trạng thái hoạt động hợp lệ',
      destination: 'Chi tiết tài khoản mới tạo và cập nhật danh sách',
      outcome: 'Lưu (1000): Tải lại danh sách, hiển thị tài khoản mới. Lỗi (1002/9996): Giữ biểu mẫu, báo lỗi tại trường. Hủy: Hỏi bỏ thay đổi nếu bẩn, đóng biểu mẫu.',
      dependencyTag: 'Sẵn có · Tạo nhân viên kèm phân công dùng /auth/create-staff',
      isMockOrDep: false
    },
    {
      stt: 14, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'PUT', path: '/api/admin/users/:id', specAnchor: 's3-13', kind: 'Ghi',
      entry: 'Chi tiết tài khoản → nút "Sửa" hoặc "Ngừng hoạt động" → xác nhận / "Lưu"',
      roleScope: 'QT · bảo vệ vai trò và trạng thái của chính mình',
      condition: 'Dữ liệu hợp lệ; khi đổi vai trò/ngừng hoạt động phải mở hộp thoại xác nhận nêu tên và vai trò đích',
      destination: 'Chi tiết tài khoản vừa cập nhật và đồng bộ hàng trong danh sách',
      outcome: 'Lưu (1000): Cập nhật chi tiết và danh sách. Lỗi (1003/1004/9992): Giữ biểu mẫu, báo lỗi. Hủy: Giữ trạng thái cũ.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 15, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'DELETE', path: '/api/admin/users/:id', specAnchor: 's3-14', kind: 'Xóa',
      entry: 'Chi tiết tài khoản → nút "Xóa tài khoản" → hộp thoại xác nhận',
      roleScope: 'QT · tài khoản khác (không tự xóa mình)',
      condition: 'Hộp thoại xác nhận nêu rõ tên, vai trò và hậu quả ngừng truy cập (hồ sơ y tế liên quan được giữ với created_by = NULL)',
      destination: 'Danh sách Tài khoản (bỏ hàng đã xóa, tải lại trang)',
      outcome: 'Lưu (1000): Xóa mềm/bỏ tài khoản khỏi danh sách, đóng ngăn chi tiết. Hủy: Đóng hộp thoại, trả focus về nút "Xóa tài khoản".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 16, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'PUT', path: '/api/admin/users/:id/assign', specAnchor: 's3-18', kind: 'Ghi',
      entry: 'Chi tiết tài khoản nhân viên → "Phân công" → nút "Lưu phân công"',
      roleScope: 'QT · nhân viên hiện hữu',
      condition: 'Chi nhánh và Khoa bắt buộc; Phòng tùy chọn phải thuộc Khoa; đổi Chi nhánh xóa Khoa/Phòng cũ, đổi Khoa xóa Phòng cũ',
      destination: 'Chi tiết tài khoản với phân công mới',
      outcome: 'Lưu (1000): Hiện chuỗi Chi nhánh → Khoa → Phòng mới. Lỗi (1004/9992): Giữ lựa chọn để sửa. Hủy: Khôi phục phân công trước đó.',
      dependencyTag: 'Chưa có test trực tiếp · Kiểm tra hợp đồng phân công cha–con',
      isMockOrDep: true
    },
    {
      stt: 17, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'POST', path: '/api/roles', specAnchor: 's3-22', kind: 'Ghi',
      entry: 'Vai trò & quyền → nút "Thêm vai trò" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Tên vai trò không trùng, mô tả và vai trò cha tùy chọn',
      destination: 'Danh mục Vai trò (chọn vai trò vừa tạo)',
      outcome: 'Lưu (1000): Thêm vai trò mới, tải lại danh sách và bộ chọn vai trò. Lỗi (9996/1002): Giữ biểu mẫu, báo trùng tên/thiếu trường. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 18, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'GET', path: '/api/roles', specAnchor: 's3-23', kind: 'Đọc',
      entry: 'Điều hướng QT → "Vai trò & quyền" (và nạp bộ chọn vai trò tại Tài khoản)',
      roleScope: 'QT',
      condition: 'Tài khoản có quyền quản trị vai trò',
      destination: 'Danh mục Vai trò & bộ chọn vai trò',
      outcome: 'Đọc (1000): Hiển thị tên, mô tả, vai trò cha. Lỗi: Hiện thông báo và nút "Thử lại".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 19, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'POST', path: '/api/permissions', specAnchor: 's3-27', kind: 'Ghi',
      entry: 'Vai trò & quyền → tab/khu Quyền → nút "Thêm quyền" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Tên định danh quyền không trùng, mô tả hợp lệ',
      destination: 'Danh mục Quyền',
      outcome: 'Lưu (1000): Thêm quyền vào danh mục và bộ chọn cấp quyền. Lỗi (9996/1002): Giữ biểu mẫu, báo lỗi tại trường. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 20, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'GET', path: '/api/permissions', specAnchor: 's3-28', kind: 'Đọc',
      entry: 'Vai trò & quyền → mở danh mục Quyền',
      roleScope: 'QT',
      condition: 'Tài khoản có quyền quản trị phân quyền',
      destination: 'Bảng/thẻ Danh mục quyền',
      outcome: 'Đọc (1000): Hiển thị tên quyền, mô tả. Rỗng/Lỗi: Hiện trạng thái tương ứng và "Thử lại".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 21, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'PUT', path: '/api/permissions/:id', specAnchor: 's3-29', kind: 'Ghi',
      entry: 'Danh mục Quyền → nút "Sửa" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Quyền tồn tại, tên/mô tả hợp lệ',
      destination: 'Danh mục Quyền (cập nhật dòng tại chỗ)',
      outcome: 'Lưu (1000): Cập nhật hàng quyền. Lỗi (9992/9996): Báo lỗi tại hộp thoại. Hủy: Đóng hộp thoại, trả focus về nút mở.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 22, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'DELETE', path: '/api/permissions/:id', specAnchor: 's3-30', kind: 'Xóa',
      entry: 'Danh mục Quyền → nút "Xóa" → hộp thoại xác nhận',
      roleScope: 'QT',
      condition: 'Hộp thoại xác nhận nêu rõ tên quyền và ảnh hưởng tước quyền khỏi các vai trò đang được cấp',
      destination: 'Danh mục Quyền và danh sách quyền của vai trò đang chọn (tải lại)',
      outcome: 'Lưu (1000): Xóa quyền, làm mới cả danh mục và bảng quyền vai trò. Lỗi (9992/1009): Báo lý do, giữ nguyên mục. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có · Kiểm tra phụ thuộc trước khi xác nhận',
      isMockOrDep: false
    },
    {
      stt: 23, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'POST', path: '/api/role_permissions', specAnchor: 's3-34', kind: 'Ghi',
      entry: 'Vai trò & quyền → chọn vai trò → "Cấp quyền" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Vai trò và quyền đích hợp lệ (cấp lại quyền đã có giữ 1 liên kết duy nhất, trả 1000)',
      destination: 'Ngăn quyền đã cấp của vai trò đang chọn',
      outcome: 'Lưu (1000): Thêm quyền vào vai trò và tải lại danh sách quyền của vai trò. Lỗi (1002/9992): Giữ chọn, báo lỗi. Hủy: Đóng chọn quyền.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 24, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'GET', path: '/api/role_permissions/role/:role_id', specAnchor: 's3-35', kind: 'Đọc',
      entry: 'Vai trò & quyền → bấm chọn một vai trò',
      roleScope: 'QT',
      condition: 'ID vai trò hợp lệ',
      destination: 'Ngăn chi tiết quyền đã cấp cho vai trò đang chọn',
      outcome: 'Đọc (1000): Hiện danh sách tên quyền, thời điểm cấp và nút "Thu hồi quyền". Rỗng: Hiện "Vai trò chưa được cấp quyền".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 25, groupId: 'group-2', groupName: 'Tài khoản và quyền', scenario: 'A3',
      method: 'DELETE', path: '/api/role_permissions/role/:role_id/permission/:permission_id', specAnchor: 's3-36', kind: 'Xóa',
      entry: 'Quyền của vai trò → nút "Thu hồi quyền" → hộp thoại xác nhận',
      roleScope: 'QT',
      condition: 'Hộp thoại nêu rõ tên vai trò, tên quyền và tác động tới người dùng thuộc vai trò',
      destination: 'Danh sách quyền của vai trò đang chọn (tải lại)',
      outcome: 'Lưu (1000): Gỡ quyền khỏi vai trò và tải lại danh sách. Lỗi: Giữ mục, hiện thông báo. Hủy: Đóng hộp thoại, trả focus về nút "Thu hồi quyền".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },

    // === NHÓM 3: Cơ sở y tế (15 · A2) ===
    {
      stt: 26, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'POST', path: '/api/branches', specAnchor: 's4-5', kind: 'Ghi',
      entry: 'Cơ sở y tế → nút "Thêm chi nhánh" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Tên chi nhánh (không trùng), điện thoại và địa chỉ hợp lệ',
      destination: 'Danh sách Chi nhánh và mở chi tiết chi nhánh mới',
      outcome: 'Lưu (1000): Thêm chi nhánh vào cây cơ sở và bộ chọn phân công. Lỗi (1002/9996): Giữ biểu mẫu, báo tại trường. Hủy: Đóng biểu mẫu.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 27, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'GET', path: '/api/branches', specAnchor: 's4-6', kind: 'Đọc',
      entry: 'Điều hướng QT → "Cơ sở y tế" hoặc nạp bộ chọn Chi nhánh khi phân công',
      roleScope: 'ĐN (đọc danh mục); quản trị thêm/sửa/xóa chỉ QT',
      condition: 'Phiên hợp lệ',
      destination: 'Cột/danh sách Chi nhánh và dropdown Chi nhánh',
      outcome: 'Đọc (1000): Hiển thị tên, địa chỉ các chi nhánh khả dụng. Rỗng/Lỗi: Hiện trạng thái tương ứng và "Thử lại".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 28, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'GET', path: '/api/branches/:id', specAnchor: 's4-7', kind: 'Đọc',
      entry: 'Cơ sở y tế → chọn một Chi nhánh',
      roleScope: 'ĐN',
      condition: 'ID chi nhánh tồn tại',
      destination: 'Ngăn chi tiết Chi nhánh + tải danh sách Khoa con',
      outcome: 'Đọc (1000): Hiện tên, điện thoại, địa chỉ và nút Sửa/Xóa (nếu QT). Lỗi (9992): Báo không tồn tại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 29, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'PUT', path: '/api/branches/:id', specAnchor: 's4-8', kind: 'Ghi',
      entry: 'Chi tiết Chi nhánh → nút "Sửa" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Tên không trùng, địa chỉ và điện thoại hợp lệ',
      destination: 'Chi tiết Chi nhánh đã cập nhật',
      outcome: 'Lưu (1000): Cập nhật chi tiết và đồng bộ tên trên cây cơ sở. Lỗi (1002/9996/9992): Báo tại trường. Hủy: Về chế độ xem.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 30, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'DELETE', path: '/api/branches/:id', specAnchor: 's4-9', kind: 'Xóa',
      entry: 'Chi tiết Chi nhánh → nút "Xóa" → hộp thoại xác nhận',
      roleScope: 'QT',
      condition: 'Chi nhánh không còn Khoa trực thuộc hoặc nhân sự phân công (ràng buộc RESTRICT)',
      destination: 'Danh sách Chi nhánh (tải lại cây cơ sở)',
      outcome: 'Lưu (1000): Xóa chi nhánh, tải lại danh sách. Lỗi ràng buộc (1009/1010): Giữ nguyên chi nhánh và hiển thị rõ lý do còn phụ thuộc. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có · Xác minh lỗi ràng buộc phụ thuộc',
      isMockOrDep: false
    },
    {
      stt: 31, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'POST', path: '/api/departments', specAnchor: 's4-14', kind: 'Ghi',
      entry: 'Cơ sở y tế (đã chọn Chi nhánh) → nút "Thêm khoa" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Thuộc Chi nhánh hợp lệ, tên khoa không trùng trong cùng Chi nhánh',
      destination: 'Danh sách Khoa thuộc Chi nhánh đang chọn',
      outcome: 'Lưu (1000): Thêm khoa dưới chi nhánh, mở chi tiết khoa. Lỗi (1002/1004/9996): Báo tại trường. Hủy: Về danh sách Khoa.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 32, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'GET', path: '/api/departments', specAnchor: 's4-15', kind: 'Đọc',
      entry: 'Cơ sở y tế → chọn Chi nhánh (hoặc đổi Chi nhánh tại bộ chọn phân công)',
      roleScope: 'ĐN',
      condition: 'Có branch_id được chọn để lọc khoa theo chi nhánh',
      destination: 'Danh sách Khoa theo Chi nhánh / dropdown Khoa',
      outcome: 'Đọc (1000): Tải các khoa thuộc chi nhánh; xóa lựa chọn phòng cũ nếu không còn hợp lệ. Rỗng: Hiện "Chưa có khoa trong chi nhánh này".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 33, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'GET', path: '/api/departments/:id', specAnchor: 's4-16', kind: 'Đọc',
      entry: 'Cơ sở y tế → bấm một Khoa',
      roleScope: 'ĐN',
      condition: 'ID khoa tồn tại',
      destination: 'Chi tiết Khoa + danh sách Phòng thuộc Khoa',
      outcome: 'Đọc (1000): Hiện tên khoa, chi nhánh cha, mô tả. "Về chi nhánh" trên mobile giữ chi nhánh cha đang chọn.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 34, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'PUT', path: '/api/departments/:id', specAnchor: 's4-17', kind: 'Ghi',
      entry: 'Chi tiết Khoa → nút "Sửa" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Tên khoa hợp lệ, chi nhánh cha hợp lệ',
      destination: 'Chi tiết Khoa và làm mới cây cơ sở',
      outcome: 'Lưu (1000): Cập nhật chi tiết và tải lại cây. Lỗi (1004/9996/9992): Giữ biểu mẫu, báo lỗi. Hủy: Về chi tiết Khoa.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 35, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'DELETE', path: '/api/departments/:id', specAnchor: 's4-18', kind: 'Xóa',
      entry: 'Chi tiết Khoa → nút "Xóa" → hộp thoại xác nhận',
      roleScope: 'QT',
      condition: 'Hộp thoại nêu rõ tên khoa, chi nhánh và ảnh hưởng lên phòng trực thuộc/phân công',
      destination: 'Danh sách Khoa thuộc Chi nhánh cha (tải lại)',
      outcome: 'Lưu (1000): Xóa khoa, làm mới danh sách khoa/phòng. Lỗi phụ thuộc: Giữ mục, báo lý do. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có · Xác minh lỗi ràng buộc phụ thuộc',
      isMockOrDep: false
    },
    {
      stt: 36, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'POST', path: '/api/rooms', specAnchor: 's4-23', kind: 'Ghi',
      entry: 'Cơ sở y tế (đã chọn Khoa) → nút "Thêm phòng" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Tên phòng bắt buộc, thuộc Khoa hợp lệ',
      destination: 'Danh sách Phòng thuộc Khoa đang chọn',
      outcome: 'Lưu (1000): Thêm phòng dưới khoa và đồng bộ bộ chọn phân công. Lỗi (1002/1004): Báo tại trường. Hủy: Về danh sách Phòng.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 37, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'GET', path: '/api/rooms', specAnchor: 's4-24', kind: 'Đọc',
      entry: 'Cơ sở y tế → chọn Khoa (hoặc đổi Khoa tại bộ chọn phân công)',
      roleScope: 'ĐN',
      condition: 'Có department_id được chọn',
      destination: 'Danh sách Phòng theo Khoa / dropdown Phòng',
      outcome: 'Đọc (1000): Hiện danh sách phòng thuộc khoa. Rỗng: Hiện trạng thái rỗng kèm nút "Thêm phòng" (nếu QT).',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 38, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'GET', path: '/api/rooms/:id', specAnchor: 's4-25', kind: 'Đọc',
      entry: 'Cơ sở y tế → bấm một Phòng',
      roleScope: 'ĐN',
      condition: 'ID phòng tồn tại',
      destination: 'Chi tiết Phòng',
      outcome: 'Đọc (1000): Hiện tên phòng, khoa cha, mô tả. "Về khoa" trên mobile giữ khoa cha đang chọn.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 39, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'PUT', path: '/api/rooms/:id', specAnchor: 's4-26', kind: 'Ghi',
      entry: 'Chi tiết Phòng → nút "Sửa" → nút "Lưu"',
      roleScope: 'QT',
      condition: 'Tên phòng và khoa cha hợp lệ',
      destination: 'Chi tiết Phòng và đồng bộ bộ chọn',
      outcome: 'Lưu (1000): Cập nhật chi tiết phòng. Lỗi (1002/9992): Báo lỗi tại biểu mẫu. Hủy: Về chế độ xem.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 40, groupId: 'group-3', groupName: 'Cơ sở y tế', scenario: 'A2',
      method: 'DELETE', path: '/api/rooms/:id', specAnchor: 's4-27', kind: 'Xóa',
      entry: 'Chi tiết Phòng → nút "Xóa" → hộp thoại xác nhận',
      roleScope: 'QT',
      condition: 'Phòng không còn nhân sự đang phân công (ràng buộc RESTRICT)',
      destination: 'Danh sách Phòng thuộc Khoa cha (tải lại)',
      outcome: 'Lưu (1000): Xóa phòng, tải lại danh sách phòng. Lỗi phụ thuộc (1009/1010): Giữ nguyên phòng và báo lý do. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có · Xác minh lỗi ràng buộc phụ thuộc',
      isMockOrDep: false
    },

    // === NHÓM 4: Bệnh nhân và bệnh án (15 · A5) ===
    {
      stt: 41, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'GET', path: '/api/doctor/patients', specAnchor: 's5-5', kind: 'Đọc',
      entry: 'Hàng đợi khám → "Tìm bệnh nhân" → nút "Tìm kiếm" / phân trang',
      roleScope: 'BS',
      condition: 'Nhập từ khóa tên/SĐT, giới tính tùy chọn, năm sinh đơn (min_year) hoặc khoảng (min_year <= max_year); không gửi từ khóa lên URL điều hướng',
      destination: 'Kết quả tìm bệnh nhân (hiện tối thiểu: Nguyễn Mẫu An · 1994 · ••••0123)',
      outcome: 'Đọc (1000): Hiện danh sách kết quả (tìm mới về trang 1); trùng tên yêu cầu chọn rõ; kết quả rỗng hiện nút "Tạo bệnh nhân". Quay lại từ Lịch sử khôi phục lọc/trang/cuộn.',
      dependencyTag: 'MOCK · Chưa có handler trong repo; cần chốt bảo vệ từ khóa nhạy cảm',
      isMockOrDep: true
    },
    {
      stt: 42, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'POST', path: '/api/doctor/patients', specAnchor: 's5-8', kind: 'Ghi',
      entry: 'Tìm bệnh nhân (kết quả rỗng / thanh hành động) → nút "Tạo bệnh nhân" → nút "Lưu"',
      roleScope: 'BS (vai trò lễ tân cần chốt)',
      condition: 'Họ tên, số điện thoại chưa trùng, năm sinh/giới tính theo hợp đồng',
      destination: 'Lịch sử bệnh nhân của người vừa tạo (có nút "Tạo phiếu khám")',
      outcome: 'Lưu (1000): Tạo bệnh nhân, mở Lịch sử bệnh nhân. Trùng SĐT (9996): Giữ nguyên biểu mẫu, hiện nút "Về kết quả tìm kiếm" khôi phục truy vấn đối chiếu. Hủy: Về kết quả tìm kiếm.',
      dependencyTag: 'MOCK · Chưa có handler trong repo; cần chốt trường & vai trò lễ tân',
      isMockOrDep: true
    },
    {
      stt: 43, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'GET', path: '/api/medical_records/classify-questions', specAnchor: 's5-13', kind: 'Đọc',
      entry: 'Hồ sơ của tôi / Lịch sử bệnh nhân → nút "Tạo phiếu khám"',
      roleScope: 'BN hoặc NV có quyền (BS/ĐD)',
      condition: 'Người dùng mở luồng khởi tạo phiếu khám',
      destination: 'Màn hình Sàng lọc (bước 1)',
      outcome: 'Đọc (1000): Hiển thị nhóm câu hỏi sàng lọc theo thứ tự. Lỗi/Rỗng: Hiện thông báo lỗi kèm "Thử lại" hoặc quay lại danh sách.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 44, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'POST', path: '/api/medical_records/classify', specAnchor: 's5-16', kind: 'Ghi (phân loại)',
      entry: 'Sàng lọc → nút "Tiếp tục"',
      roleScope: 'BN hoặc NV có quyền',
      condition: 'Đã chọn đủ câu trả lời sàng lọc; nếu sàng lọc lại đổi mẫu thì xác nhận trước khi bỏ đáp án mẫu cũ',
      destination: 'Màn hình Phiếu khám theo mã mẫu trả về (VD: MAU-DA-LIEU)',
      outcome: 'Lưu (1000): Nhận template_id/code_template, hiển thị chỉ dẫn và mở biểu mẫu phiếu. Không khớp/Lỗi (1002/9992): Giữ đáp án sàng lọc, báo trạng thái. Hủy ("Quay lại"): Hỏi bỏ thay đổi nếu bẩn.',
      dependencyTag: 'Phụ thuộc fixture quy tắc sàng lọc → mẫu (chưa có API quản trị quy tắc)',
      isMockOrDep: true
    },
    {
      stt: 45, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'POST', path: '/api/medical_records', specAnchor: 's5-19', kind: 'Ghi',
      entry: 'Phiếu khám → "Xem lại" → nút "Gửi phiếu"',
      roleScope: 'BN cho mình; BS/ĐD cho BN được phép · mẫu hoạt động',
      condition: 'Hợp lệ mọi câu bắt buộc đang hiển thị (loại đáp án câu ẩn khỏi Xem lại & payload); chặn double-submit khi đang gửi',
      destination: 'Bước Gắn ảnh (nếu đã chọn ảnh) hoặc Chi tiết hồ sơ vừa tạo (VD: HS-01)',
      outcome: 'Lưu (1000): BN/ĐD tạo trạng thái Chờ tiếp nhận; BS tạo Đang khám và gán BS; xóa bước gửi khỏi Back. Lỗi (1002/1010/mạng): Giữ nguyên đáp án & ảnh để thử lại. Hủy/Sửa nhóm: Quay đúng nhóm trường.',
      dependencyTag: 'Sẵn có · Đọc lại câu trả lời để lấy answer_id gắn ảnh',
      isMockOrDep: false
    },
    {
      stt: 46, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'GET', path: '/api/medical_records/all', specAnchor: 's5-24', kind: 'Đọc',
      entry: 'Điều hướng ĐD/BS/QT → "Hàng đợi khám" / đổi bộ lọc trạng thái, BN hoặc phân trang',
      roleScope: 'NV có quyền (ĐD/BS/QT)',
      condition: 'Mặc định theo API loại hồ sơ đã hủy; mobile áp dụng lọc qua bảng trượt "Bộ lọc → Áp dụng"',
      destination: 'Danh sách Hàng đợi khám (bảng desktop / thẻ một cột mobile)',
      outcome: 'Đọc (1000): Hiện mã hồ sơ, tên tối thiểu, thời điểm, trạng thái, phân công và tổng số trang. Quay lại từ hồ sơ khôi phục bộ lọc, trang và vị trí cuộn.',
      dependencyTag: 'Phụ thuộc phạm vi đọc NV theo cơ sở cần server thực thi trước phát hành',
      isMockOrDep: true
    },
    {
      stt: 47, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'GET', path: '/api/medical_records/:id', specAnchor: 's5-27', kind: 'Đọc',
      entry: 'Hàng đợi / Lịch sử BN / Hồ sơ của tôi / Thông báo → bấm hồ sơ (hoặc mở liên kết trực tiếp)',
      roleScope: 'BN của mình hoặc NV có quyền · hồ sơ còn tồn tại',
      condition: 'Kiểm tra phiên và phạm vi truy cập trên server',
      destination: 'Màn hình Chi tiết hồ sơ lâm sàng (mặc định tab Tổng quan)',
      outcome: 'Đọc (1000): Hiện mã, trạng thái, mẫu, phân công, hướng dẫn và các nút hợp lệ theo vai trò/trạng thái. Lỗi (1009/9992): Ẩn dữ liệu, hiện màn hình từ chối/không khả dụng. "Quay lại" ưu tiên điểm vào hoặc rơi về danh sách cha theo vai trò.',
      dependencyTag: 'Phụ thuộc phạm vi đọc NV cần xác minh server trước phát hành',
      isMockOrDep: true
    },
    {
      stt: 48, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'GET', path: '/api/medical_records/:id/summary', specAnchor: 's5-30', kind: 'Đọc',
      entry: 'Chi tiết hồ sơ → tab "Tổng quan"',
      roleScope: 'BN của mình hoặc NV có quyền · hồ sơ còn tồn tại',
      condition: 'Hồ sơ thuộc phạm vi đọc',
      destination: 'Khối tóm tắt đầu hồ sơ & nội dung tab Tổng quan',
      outcome: 'Đọc (1000): Hiện mã hồ sơ, bệnh nhân, trạng thái, thời điểm tạo/hoàn tất, bác sĩ phụ trách. Lỗi (1009/9992): Hiện lỗi kèm nút "Thử lại" hoặc quay lại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 49, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'GET', path: '/api/medical_records/patients/:id', specAnchor: 's5-33', kind: 'Đọc',
      entry: 'Điều hướng BN → "Hồ sơ của tôi" HOẶC BS chọn người → "Lịch sử bệnh nhân"',
      roleScope: 'BN của mình hoặc NV có quyền',
      condition: 'Handler loại hồ sơ đã hủy khỏi danh sách lịch sử',
      destination: 'Danh sách Hồ sơ của tôi / Màn hình Lịch sử bệnh nhân',
      outcome: 'Đọc (1000): Hiện lịch sử theo mã hồ sơ, ngày, trạng thái (mới nhất trước). Rỗng: Hiện trạng thái rỗng kèm nút "Tạo phiếu khám". Lỗi (1009): Báo bị từ chối.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 50, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'POST', path: '/api/medical_records/:id/accept', specAnchor: 's5-37', kind: 'Ghi',
      entry: 'Chi tiết hồ sơ (Chờ tiếp nhận) → nút "Tiếp nhận"',
      roleScope: 'BS có quyền (ĐD không có nút này)',
      condition: 'Hồ sơ đang ở trạng thái Chờ tiếp nhận (pending)',
      destination: 'Chi tiết hồ sơ · tab Tổng quan (cập nhật tại chỗ)',
      outcome: 'Lưu (1000): Chuyển Đang khám, gán BS hiện tại, mở khóa nút kê toa/chỉ định/hoàn tất. Tranh chấp (1010): Ở lại hồ sơ, tải lại chi tiết & hàng đợi, hiện BS đã nhận và khóa nút ghi.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 51, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'PUT', path: '/api/medical_records/:id', specAnchor: 's5-40', kind: 'Ghi',
      entry: 'Chi tiết hồ sơ (Đang khám) → nút "Hoàn tất" (hoặc "Hủy hồ sơ") → nhập hướng dẫn/lý do → xác nhận',
      roleScope: 'BS được phân công · đang khám',
      condition: 'Hồ sơ Đang khám và thuộc đúng assigned_doctor_id',
      destination: 'Chi tiết hồ sơ · tab Tổng quan (đã khóa sửa)',
      outcome: 'Lưu (1000): Cập nhật trạng thái Đã hoàn tất/Đã hủy, hiện hướng dẫn mẫu, khóa các nút ghi; Back không mở lại biểu mẫu hoàn tất. Lỗi (1009/1010): Giữ biểu mẫu/tải lại trạng thái. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 52, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'GET', path: '/api/medical_records/:id/answers', specAnchor: 's5-44', kind: 'Đọc',
      entry: 'Chi tiết hồ sơ → tab "Câu trả lời" (và gọi sau khi tạo hồ sơ để lấy answer_id gắn ảnh)',
      roleScope: 'BN của mình hoặc NV có quyền · hồ sơ còn tồn tại',
      condition: 'Hồ sơ thuộc phạm vi đọc',
      destination: 'Tab Câu trả lời (nhóm theo phần, kèm liên kết ảnh)',
      outcome: 'Đọc (1000): Hiện danh sách câu hỏi, đáp án và ảnh gắn (ảnh tải qua route xem riêng). Rỗng/Lỗi: Hiện thông báo và "Thử lại".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 53, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'PUT', path: '/api/medical_records/:id/answers', specAnchor: 's5-47', kind: 'Ghi',
      entry: 'Tab Câu trả lời → nút "Chỉnh sửa câu trả lời" → nút "Lưu"',
      roleScope: 'BN của mình hoặc BS có quyền · hồ sơ mở (nếu đã phân công thì đúng BS)',
      condition: 'Hồ sơ chưa hoàn tất/hủy; kiểm tra nhánh cha–con (ẩn lỗi trường ẩn)',
      destination: 'Tab Câu trả lời (tải lại chi tiết)',
      outcome: 'Lưu (1000): Upsert các câu đã gửi và tải lại chi tiết. Lỗi (1002/1004/1010 hồ sơ đã đóng): Giữ dữ liệu/báo lỗi tại trường. Hủy: Hỏi bỏ thay đổi nếu bẩn.',
      dependencyTag: 'Sẵn có · Xác minh chính sách xử lý đáp án nhánh cũ (handler upsert)',
      isMockOrDep: false
    },
    {
      stt: 54, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'DELETE', path: '/api/medical_records/:id', specAnchor: 's5-50', kind: 'Xóa',
      entry: 'Chi tiết hồ sơ (góc nhìn QT) → nút "Xóa hồ sơ (Quản trị)" → hộp thoại xác nhận',
      roleScope: 'QT có quyền · hồ sơ còn tồn tại',
      condition: 'Hộp thoại nêu rõ mã hồ sơ, lý do và hậu quả xóa mềm/ẩn khỏi hàng đợi (tệp ảnh giữ ở thư viện)',
      destination: 'Hàng đợi khám (ẩn hồ sơ và tải lại trang)',
      outcome: 'Lưu (1000): Xóa mềm/ẩn hồ sơ, quay về Hàng đợi khám và tải lại. Lỗi (1009/9992): Báo lỗi. Hủy: Đóng hộp thoại, trả focus.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 55, groupId: 'group-4', groupName: 'Bệnh nhân và bệnh án', scenario: 'A5',
      method: 'PATCH', path: '/api/medical_records/:id/status', specAnchor: 'extra', kind: 'Ghi',
      entry: 'Chi tiết hồ sơ → nút "Hủy hồ sơ" → hộp thoại xác nhận lý do hủy',
      roleScope: 'BN của mình đang chờ; BS được phân công đang khám; QT có quyền trên hồ sơ mở',
      condition: 'Hồ sơ ở trạng thái mở hợp lệ theo vai trò',
      destination: 'Chi tiết hồ sơ (trạng thái Đã hủy) và cập nhật hàng đợi',
      outcome: 'Lưu (1000): Chuyển trạng thái Đã hủy, khóa mọi hành động ghi. Lỗi (1009/1010): Tải lại trạng thái hiện tại. Hủy: Đóng hộp thoại, giữ trạng thái cũ.',
      dependencyTag: 'Bổ sung từ test (W7) · Xác minh chuyển trạng thái theo vai trò',
      isMockOrDep: false
    },

    // === NHÓM 5: UAS7 (4 · A7) ===
    {
      stt: 56, groupId: 'group-5', groupName: 'UAS7', scenario: 'A7',
      method: 'GET', path: '/api/uas7-scores/eligibility', specAnchor: 's6-5', kind: 'Đọc',
      entry: 'BN mở "Theo dõi → UAS7" (kiểm tra tự động khi vào màn hình)',
      roleScope: 'BN · bản thân',
      condition: 'Kiểm tra BN có hồ sơ đang khám hợp lệ để ghi điểm hay không',
      destination: 'Màn hình UAS7 (bật hoặc khóa nút "Ghi điểm hôm nay")',
      outcome: 'Đọc (1000): eligible="true" mở nút ghi điểm hôm nay; eligible="false" chỉ cho xem lịch sử/tuần kèm thông báo lý do. Lỗi: Hiện thông báo và "Thử lại".',
      dependencyTag: 'Sẵn có · Lưu ý API trả boolean dạng chuỗi',
      isMockOrDep: false
    },
    {
      stt: 57, groupId: 'group-5', groupName: 'UAS7', scenario: 'A7',
      method: 'POST', path: '/api/uas7-scores', specAnchor: 's6-9', kind: 'Ghi',
      entry: 'UAS7 → nút "Ghi điểm hôm nay" → nút "Lưu"',
      roleScope: 'BN · hồ sơ của mình đang khám',
      condition: 'Ngày chấm điểm không ở tương lai; Điểm ngứa (HSS7) 0–3 và Điểm sẩn phù (ISS7) 0–3 (gửi chuỗi "0"–"3"); ghi chú tùy chọn',
      destination: 'Lịch sử UAS7 và tab Tuần (tải lại tuần đang xem)',
      outcome: 'Lưu (1000): Thêm ngày vào lịch sử, cập nhật điểm tuần. Trùng ngày (1010): Tải lại lịch sử và giữ nguyên thông báo lỗi trùng ngày. Hủy: Hỏi bỏ thay đổi nếu bẩn, về đúng tuần đang xem.',
      dependencyTag: 'Sẵn có · Quy tắc ghi sau hoàn tất chưa chốt (chỉ ghi khi đang khám)',
      isMockOrDep: false
    },
    {
      stt: 58, groupId: 'group-5', groupName: 'UAS7', scenario: 'A7',
      method: 'GET', path: '/api/uas7-scores/patient/:patient_id', specAnchor: 's6-14', kind: 'Đọc',
      entry: 'BN mở "UAS7 → Lịch sử" HOẶC BS/ĐD mở tab "UAS7" trong Chi tiết hồ sơ (chỉ đọc)',
      roleScope: 'BN của mình hoặc NV có quyền (patient_id lấy từ ngữ cảnh hồ sơ)',
      condition: 'Phạm vi truy cập hợp lệ',
      destination: 'Tab Lịch sử UAS7 (danh sách ngày, ISS, HSS, tổng ngày)',
      outcome: 'Đọc (1000): Hiện danh sách mới nhất trước. Rỗng: Hiện "Chưa có ngày ghi điểm". Lỗi (1009): Báo bị từ chối.',
      dependencyTag: 'Phụ thuộc phạm vi đọc NV cần server thực thi trước phát hành',
      isMockOrDep: true
    },
    {
      stt: 59, groupId: 'group-5', groupName: 'UAS7', scenario: 'A7',
      method: 'GET', path: '/api/uas7-scores/week/:patient_id', specAnchor: 'extra', kind: 'Đọc',
      entry: 'UAS7 → tab "Tuần" → chọn ngày đầu tuần (YYYY-MM-DD)',
      roleScope: 'BN của mình hoặc NV có quyền (BS/ĐD chỉ đọc từ hồ sơ)',
      condition: 'start_date đúng định dạng YYYY-MM-DD',
      destination: 'Lưới 7 ngày (desktop) / Danh sách 7 ngày (mobile) với tổng điểm và số ngày đã ghi',
      outcome: 'Đọc (1000): Hiện đủ 7 ngày (VD: "12 điểm · 4/7 ngày đã ghi"); ngày thiếu ghi "Chưa ghi" (không coi là 0) kèm cảnh báo "Tuần chưa đủ dữ liệu".',
      dependencyTag: 'Bổ sung từ test (W9) · Phụ thuộc phạm vi đọc NV',
      isMockOrDep: true
    },

    // === NHÓM 6: Toa thuốc và xét nghiệm (3 · A9) ===
    {
      stt: 60, groupId: 'group-6', groupName: 'Toa thuốc và xét nghiệm', scenario: 'A9',
      method: 'POST', path: '/api/prescriptions', specAnchor: 's7-5', kind: 'Ghi',
      entry: 'Hồ sơ → tab "Toa thuốc & xét nghiệm" → "Tạo toa" → "Xem lại" → nút "Gửi"',
      roleScope: 'BS được phân công · đang khám, hồ sơ chưa có toa',
      condition: '1–30 dòng thuốc (tên thuốc, liều, tần suất, thời gian dùng, hướng dẫn) và ghi chú chung; mỗi hồ sơ chỉ tạo 1 toa theo handler hiện tại',
      destination: 'Tab "Toa thuốc & xét nghiệm" kèm xác nhận đã tạo toa',
      outcome: 'Lưu (1000): Hiện xác nhận tạo toa và chi tiết dòng đã gửi; nút "Tạo toa" khóa lại. Lỗi (1002/1009/1010/mạng): Giữ nguyên dòng thuốc, mở lại nút gửi. "Quay lại chỉnh sửa": Giữ các dòng đã nhập; "Hủy": Về tab nguồn.',
      dependencyTag: 'PHỤ THUỘC ĐỌC LẠI TOA · Danh mục API chưa có GET toa (dùng fixture khi đọc lại ở phiên khác)',
      isMockOrDep: true
    },
    {
      stt: 61, groupId: 'group-6', groupName: 'Toa thuốc và xét nghiệm', scenario: 'A9',
      method: 'POST', path: '/api/lab-requests', specAnchor: 's7-10', kind: 'Ghi',
      entry: 'Hồ sơ → tab "Toa thuốc & xét nghiệm" → "Chỉ định xét nghiệm" → "Xem lại" → nút "Gửi"',
      roleScope: 'BS được phân công · đang khám',
      condition: '1–20 dòng chỉ định (tên xét nghiệm bắt buộc, mô tả tùy chọn) và ghi chú',
      destination: 'Tab "Toa thuốc & xét nghiệm" (tải lại danh sách xét nghiệm)',
      outcome: 'Lưu (1000): Thêm các mục trạng thái "Chờ kết quả". Lỗi (1002/1009/mạng): Giữ nguyên dòng, mở lại nút gửi. "Quay lại chỉnh sửa"/"Hủy": Giữ dòng hoặc về tab nguồn.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 62, groupId: 'group-6', groupName: 'Toa thuốc và xét nghiệm', scenario: 'A9',
      method: 'GET', path: '/api/lab-results/:record_id', specAnchor: 's7-14', kind: 'Đọc',
      entry: 'Hồ sơ → tab "Toa thuốc & xét nghiệm" (và bấm "Tải lại" sau khi có kết quả)',
      roleScope: 'BN của mình hoặc NV có quyền · hồ sơ còn tồn tại',
      condition: 'Phạm vi hồ sơ hợp lệ',
      destination: 'Bảng/thẻ danh sách chỉ định và kết quả xét nghiệm',
      outcome: 'Đọc (1000): Phân biệt rõ "Chờ kết quả" với mục đã có giá trị, đơn vị, khoảng tham chiếu và ghi chú. Rỗng: Hiện "Chưa có chỉ định xét nghiệm". Lỗi (1009/9992): Báo bị từ chối/không tồn tại.',
      dependencyTag: 'PHỤ THUỘC NGUỒN NHẬP/TRẢ KẾT QUẢ · Dùng fixture chuyển Chờ → Có kết quả; xác minh phạm vi',
      isMockOrDep: true
    },

    // === NHÓM 7: Tệp đính kèm và ảnh câu trả lời (9 · A6) ===
    {
      stt: 63, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'POST', path: '/api/image-attachments/upload', specAnchor: 's8-5', kind: 'Ghi',
      entry: 'Câu trả lời / Thư viện ảnh / Tổn thương → "Thêm ảnh" → chọn 1 tệp → "Tải lên"',
      roleScope: 'ĐN (có quyền hồ sơ nếu gắn ngữ cảnh)',
      condition: 'Multipart file; định dạng JPEG/PNG/WebP, kích thước <= 10 MiB',
      destination: 'Danh sách xem trước ảnh (trạng thái "Đã tải lên" kèm attachment_id)',
      outcome: 'Lưu (1000): Lưu ID tệp đã tải, chuyển nhãn "Đã tải lên" (tách biệt với "Đã gắn vào câu trả lời"). Lỗi (1003/1006/1007): Báo lỗi trên đúng thẻ tệp, cho bỏ tệp hoặc thử lại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 64, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'GET', path: '/api/image-attachments/user/:user_id', specAnchor: 's8-10', kind: 'Đọc',
      entry: 'Thư viện ảnh của tôi / chọn tệp đã tải trong ngữ cảnh được cấp quyền',
      roleScope: 'Chủ tệp hoặc NV có quyền',
      condition: 'Chỉ mở thư viện trong ngữ cảnh được cấp quyền',
      destination: 'Lưới ảnh thu nhỏ (tên tệp, ngày tải, trạng thái liên kết)',
      outcome: 'Đọc (1000): Hiển thị các tệp trong phạm vi cho phép. Rỗng/Lỗi (1009): Hiện trạng thái rỗng hoặc bị từ chối.',
      dependencyTag: 'Phụ thuộc phạm vi đọc NV (handler hiện đọc rộng theo vai trò)',
      isMockOrDep: true
    },
    {
      stt: 65, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'DELETE', path: '/api/image-attachments/:id', specAnchor: 's8-14', kind: 'Xóa',
      entry: 'Thư viện ảnh → nút "Xóa tệp ảnh" → hộp thoại xác nhận',
      roleScope: 'Chủ tệp hoặc QT có quyền · tệp chưa có liên kết chặn xóa',
      condition: 'Hộp thoại phân biệt rõ "Xóa tệp ảnh" (loại bỏ tệp vĩnh viễn khỏi thư viện) với "Gỡ ảnh khỏi câu trả lời"',
      destination: 'Thư viện ảnh (tải lại)',
      outcome: 'Lưu (1000): Xóa tệp khỏi thư viện và làm mới lưới. Lỗi (1009/1010 đang gắn): Giữ tệp, báo lý do bị chặn. Hủy: Đóng hộp thoại, trả focus.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 66, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'POST', path: '/api/answer-images', specAnchor: 's8-18', kind: 'Ghi',
      entry: 'Bước Gắn ảnh / Tab Câu trả lời → nút "Gắn vào câu trả lời" (hoặc "Thử gắn lại phần thiếu")',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Đã có answer_id và attachment_id hợp lệ, không vượt tối đa 10 ảnh/câu',
      destination: 'Danh sách ảnh gắn của câu trả lời',
      outcome: 'Lưu (1000): Đổi trạng thái thẻ sang "Đã gắn vào câu trả lời". Lỗi (1008/1010/mạng): Giữ attachment_id đã tải, đọc lại liên kết trước khi thử gắn lại phần thiếu. Rời khi còn ảnh chưa gắn phải hỏi xác nhận.',
      dependencyTag: 'Sẵn có · Kiểm tra quyền trên cả tệp và câu trả lời',
      isMockOrDep: false
    },
    {
      stt: 67, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'GET', path: '/api/answer-images/:answer_id', specAnchor: 's8-23', kind: 'Đọc',
      entry: 'Tab Câu trả lời / Tab Ảnh → mở câu trả lời hoặc đối chiếu trước khi "Thử gắn lại"',
      roleScope: 'BN của mình hoặc NV có quyền',
      condition: 'answer_id tồn tại và thuộc phạm vi hồ sơ',
      destination: 'Danh sách ảnh gắn trong câu trả lời',
      outcome: 'Đọc (1000): Hiện danh sách ảnh gắn và chú thích option_value (nếu có); dùng để xác định ảnh thiếu khi retry. Lỗi (9992/1009): Báo lỗi/từ chối.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 68, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'DELETE', path: '/api/answer-images/:id', specAnchor: 's8-27', kind: 'Xóa (gỡ liên kết)',
      entry: 'Tab Câu trả lời / Ảnh → nút "Gỡ ảnh khỏi câu trả lời" → hộp thoại xác nhận',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Hộp thoại ghi rõ tệp ảnh gốc vẫn được giữ trong thư viện, chỉ gỡ khỏi câu trả lời',
      destination: 'Danh sách ảnh của câu trả lời (tải lại)',
      outcome: 'Lưu (1000): Gỡ liên kết và tải lại danh sách ảnh câu trả lời. Lỗi (9992/1009): Báo lỗi. Hủy: Đóng hộp thoại, trả focus.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 69, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'POST', path: '/api/image-attachments/upload-multiple', specAnchor: 'extra', kind: 'Ghi',
      entry: 'Phiếu khám / Gắn ảnh → chọn nhiều ảnh (tối đa 10 tệp) → nút "Tải lên"',
      roleScope: 'ĐN · user_id của mình (có quyền nếu gắn hồ sơ)',
      condition: 'Multipart images[], tối đa 10 tệp, mỗi tệp JPEG/PNG/WebP <= 10 MiB',
      destination: 'Danh sách xem trước với trạng thái "Đã tải lên" cho từng tệp',
      outcome: 'Lưu (1000): Nhận danh sách attachment_id đã tải để chuẩn bị gắn. Lỗi (1006/1007/1008): Đánh dấu tệp lỗi, cho bỏ tệp sai và thử lại.',
      dependencyTag: 'Bổ sung từ test (W9)',
      isMockOrDep: false
    },
    {
      stt: 70, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'GET', path: '/api/image-attachments/view/:id', specAnchor: 'extra', kind: 'Đọc (nhị phân)',
      entry: 'Thumbnail ảnh trong Câu trả lời / Thư viện / Tổn thương → bấm mở Trình xem ảnh',
      roleScope: 'Chủ tệp hoặc NV có quyền',
      condition: 'Gọi bằng Bearer token (không để URL ảnh công khai); xác minh Content-Type ảnh trước khi hiển thị',
      destination: 'Trình xem ảnh (modal) / ảnh thu nhỏ an toàn',
      outcome: 'Đọc (HTTP 200 bytes): Tạo blob URL tạm hiển thị ảnh; thu hồi blob URL khi đóng/đăng xuất; nút "Đóng ảnh" trả focus về thumbnail. Lỗi JSON (1009/9992): Hiện khung lỗi quyền/không tải được.',
      dependencyTag: 'Bổ sung từ test (W9 ATV) · Phụ thuộc phạm vi đọc NV & chặn cache công khai',
      isMockOrDep: true
    },
    {
      stt: 71, groupId: 'group-7', groupName: 'Tệp đính kèm và ảnh câu trả lời', scenario: 'A6',
      method: 'POST', path: '/api/answer-images/bulk', specAnchor: 'extra', kind: 'Ghi',
      entry: 'Bước Gắn ảnh → nút "Gắn tất cả vào câu trả lời"',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'answer_id hợp lệ, mảng attachments không rỗng (1–10 ảnh đã tải); handler dùng giao dịch',
      destination: 'Bước Gắn ảnh (trạng thái hoàn tất + nút "Mở hồ sơ") hoặc Tab Ảnh',
      outcome: 'Lưu (1000): Gắn đồng loạt các ảnh, đổi trạng thái sang "Đã gắn vào câu trả lời". Lỗi hoặc phản hồi không rõ: Đọc lại GET /api/answer-images/:answer_id rồi chỉ thử lại ảnh chưa gắn.',
      dependencyTag: 'Bổ sung từ test (W9 AIB)',
      isMockOrDep: false
    },

    // === NHÓM 8: Theo dõi tổn thương (14 · A8) ===
    {
      stt: 72, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'POST', path: '/api/lesion-episodes', specAnchor: 's9-5', kind: 'Ghi',
      entry: 'Theo dõi → Tổn thương → nút "Thêm đợt" → nút "Lưu"',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Tên đợt bắt buộc, chọn bệnh án mở liên quan (VD: HS-01), thời điểm, mô tả và bối cảnh tùy chọn',
      destination: 'Chi tiết Đợt tổn thương mới tạo',
      outcome: 'Lưu (1000): Mở chi tiết đợt mới (sẵn nút "Thêm vị trí"). Lỗi (1002/1010): Giữ biểu mẫu, báo tại trường. Hủy: Hỏi bỏ thay đổi nếu bẩn, về danh sách đợt.',
      dependencyTag: 'Sẵn có · Quy tắc ghi sau hoàn tất chưa chốt',
      isMockOrDep: false
    },
    {
      stt: 73, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'GET', path: '/api/lesion-episodes/my', specAnchor: 's9-9', kind: 'Đọc',
      entry: 'Điều hướng BN → "Theo dõi → Tổn thương"',
      roleScope: 'BN · bản thân',
      condition: 'Có thể lọc theo hồ sơ liên quan',
      destination: 'Danh sách Đợt tổn thương của tôi',
      outcome: 'Đọc (1000): Hiện danh sách đợt (tên, hồ sơ, thời điểm). Rỗng / 9994: Hiện trạng thái rỗng kèm nút "Thêm đợt" (nếu có hồ sơ mở).',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 74, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'GET', path: '/api/lesion-episodes/:id', specAnchor: 's9-12', kind: 'Đọc',
      entry: 'Danh sách đợt tổn thương → bấm một Đợt (VD: Đợt A)',
      roleScope: 'BN của mình hoặc NV có quyền',
      condition: 'ID đợt tồn tại và thuộc phạm vi đọc',
      destination: 'Chi tiết Đợt tổn thương (kèm danh sách Vị trí cơ thể)',
      outcome: 'Đọc (1000): Hiện tên đợt, bối cảnh, hồ sơ liên quan, các vị trí. Lỗi (1009/9992): Báo bị từ chối/không tồn tại. "Quay lại" về danh sách đợt.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 75, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'PATCH', path: '/api/lesion-episodes/:id', specAnchor: 's9-15', kind: 'Ghi',
      entry: 'Chi tiết Đợt → nút "Sửa đợt" → nút "Lưu"',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Hồ sơ liên quan chưa đóng; tên đợt không trống',
      destination: 'Chi tiết Đợt tổn thương (cập nhật tại chỗ)',
      outcome: 'Lưu (1000): Cập nhật thông tin đợt. Lỗi (1010 hồ sơ đã đóng): Khóa sửa, tải lại chi tiết. Hủy: Về chế độ xem.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 76, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'DELETE', path: '/api/lesion-episodes/:id', specAnchor: 's9-19', kind: 'Xóa',
      entry: 'Chi tiết Đợt → nút "Xóa đợt" → hộp thoại xác nhận',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Hộp thoại báo rõ các vị trí và mục ảnh trong dòng thời gian của đợt sẽ bị gỡ',
      destination: 'Danh sách Đợt tổn thương (tải lại)',
      outcome: 'Lưu (1000): Xóa đợt, quay về danh sách đợt. Lỗi (9992/1009): Báo lỗi. Hủy: Đóng hộp thoại, trả focus.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 77, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'POST', path: '/api/lesion-locations', specAnchor: 's9-23', kind: 'Ghi',
      entry: 'Chi tiết Đợt → nút "Thêm vị trí" → nút "Lưu"',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Chọn vùng cơ thể bắt buộc (VD: Cẳng tay trái), mô tả tùy chọn',
      destination: 'Chi tiết Đợt (cập nhật danh sách vị trí)',
      outcome: 'Lưu (1000): Thêm vị trí vào đợt. Lỗi (1002/9992): Giữ biểu mẫu, báo tại trường. Hủy: Đóng biểu mẫu.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 78, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'GET', path: '/api/lesion-locations/episode/:episode_id', specAnchor: 's9-27', kind: 'Đọc',
      entry: 'Mở Chi tiết Đợt tổn thương',
      roleScope: 'BN của mình hoặc NV có quyền',
      condition: 'episode_id hợp lệ',
      destination: 'Danh sách Vị trí trong Đợt',
      outcome: 'Đọc (1000): Hiện tên vị trí, mô tả, số ảnh để bấm mở dòng thời gian. Rỗng: Hiện "Chưa có vị trí trong đợt này".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 79, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'PATCH', path: '/api/lesion-locations/:id', specAnchor: 's9-30', kind: 'Ghi',
      entry: 'Vị trí trong Đợt → nút "Sửa vị trí" → nút "Lưu"',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Vùng cơ thể hợp lệ, hồ sơ mở',
      destination: 'Chi tiết Vị trí / Đợt tổn thương',
      outcome: 'Lưu (1000): Cập nhật vị trí. Lỗi (1002/1010): Giữ biểu mẫu, báo lỗi. Hủy: Đóng biểu mẫu.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 80, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'DELETE', path: '/api/lesion-locations/:id', specAnchor: 's9-34', kind: 'Xóa',
      entry: 'Chi tiết Vị trí → nút "Xóa vị trí" → hộp thoại xác nhận',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Hộp thoại báo rõ các mục ảnh gắn với vị trí sẽ bị gỡ khỏi dòng thời gian',
      destination: 'Chi tiết Đợt tổn thương (tải lại danh sách vị trí)',
      outcome: 'Lưu (1000): Xóa vị trí và làm mới chi tiết đợt. Hủy: Đóng hộp thoại, trả focus.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 81, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'POST', path: '/api/lesion-photos', specAnchor: 's9-38', kind: 'Ghi',
      entry: 'Dòng thời gian vị trí → nút "Thêm ảnh" → chọn tệp đã tải & mốc → nút "Lưu"',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở, tệp của mình',
      condition: 'attachment_id đã tải, mốc hợp lệ (start: Khởi phát / peak: Đỉnh điểm / normal: Hồi phục), điểm ngứa/đau/rát tùy chọn 0–10',
      destination: 'Dòng thời gian ảnh theo vị trí',
      outcome: 'Lưu (1000): Thêm ảnh vào dòng thời gian (mới trước). Lỗi (1004 điểm ngoài 0–10 hoặc mốc sai): Giữ biểu mẫu, báo lỗi tại trường. Hủy: Về dòng thời gian.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 82, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'GET', path: '/api/lesion-photos/location/:location_id', specAnchor: 's9-42', kind: 'Đọc',
      entry: 'Chi tiết Đợt → bấm một Vị trí (VD: Cẳng tay trái)',
      roleScope: 'BN của mình hoặc NV có quyền',
      condition: 'location_id tồn tại và thuộc phạm vi',
      destination: 'Dòng thời gian ảnh tổn thương (mới trước)',
      outcome: 'Đọc (1000): Hiện thẻ ảnh (tải bytes xác thực), nhãn mốc thân thiện, ngày chụp, điểm triệu chứng. "Về vị trí / đợt" quay ngược cấp cha.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 83, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'PATCH', path: '/api/lesion-photos/:id/milestone', specAnchor: 's9-45', kind: 'Ghi',
      entry: 'Thẻ ảnh trong Dòng thời gian → nút "Đổi mốc" → nút "Lưu"',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Mốc hợp lệ (start/peak/normal), điểm triệu chứng 0–10, ảnh chú thích (nếu có) qua nguồn xác thực',
      destination: 'Thẻ ảnh trong Dòng thời gian (cập nhật tại chỗ)',
      outcome: 'Lưu (1000): Cập nhật nhãn mốc trên thẻ ảnh. Lỗi (1004/1010): Giữ biểu mẫu, báo lỗi. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có · Ảnh chú thích (nếu có) cần qua nguồn xác thực',
      isMockOrDep: false
    },
    {
      stt: 84, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'DELETE', path: '/api/lesion-photos/:id', specAnchor: 's9-49', kind: 'Xóa',
      entry: 'Thẻ ảnh trong Dòng thời gian → nút "Xóa mục ảnh" → hộp thoại xác nhận',
      roleScope: 'BN của mình hoặc BS/ĐD có quyền · hồ sơ mở',
      condition: 'Hộp thoại nêu rõ ảnh đích và thời điểm chụp bị gỡ khỏi dòng thời gian',
      destination: 'Dòng thời gian vị trí (tải lại)',
      outcome: 'Lưu (1000): Gỡ mục ảnh khỏi dòng thời gian. Hủy: Đóng hộp thoại, trả focus.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 85, groupId: 'group-8', groupName: 'Theo dõi tổn thương', scenario: 'A8',
      method: 'GET', path: '/api/lesion-episodes/record/:record_id', specAnchor: 'extra', kind: 'Đọc',
      entry: 'Chi tiết hồ sơ (góc nhìn BS/ĐD) → tab "Tổn thương"',
      roleScope: 'NV có quyền · hồ sơ còn tồn tại',
      condition: 'Phạm vi truy cập hồ sơ hợp lệ',
      destination: 'Tab Tổn thương trong Chi tiết hồ sơ',
      outcome: 'Đọc (1000): Hiện danh sách đợt theo hồ sơ (chấp nhận mảng rỗng là trạng thái rỗng). Lỗi (1009): Báo bị từ chối.',
      dependencyTag: 'Bổ sung từ test (W8) · Phụ thuộc phạm vi đọc NV theo hồ sơ',
      isMockOrDep: true
    },

    // === NHÓM 9: Thông báo (4 · A10) ===
    {
      stt: 86, groupId: 'group-9', groupName: 'Thông báo', scenario: 'A10',
      method: 'POST', path: '/api/notifications/register_token', specAnchor: 's10-5', kind: 'Ghi',
      entry: 'Thông báo → nút "Bật thông báo" (chỉ gọi sau khi người dùng chủ động cấp quyền trình duyệt)',
      roleScope: 'ĐN · thiết bị đã cấp quyền Notification',
      condition: 'Quyền trình duyệt = granted và có fcm_token hợp lệ; không tự xin quyền khi vừa mở trang',
      destination: 'Banner trạng thái "Đã bật thông báo đẩy" tại Hộp thư',
      outcome: 'Lưu (1000): Đăng ký token thiết bị cho phiên hiện tại; preview push chỉ hiện nội dung chung ("Bạn có thông báo mới"). Từ chối quyền: Vẫn dùng hộp thư bình thường.',
      dependencyTag: 'Phụ thuộc cấu hình FCM/Push môi trường đích · Mô phỏng trong thử nghiệm',
      isMockOrDep: true
    },
    {
      stt: 87, groupId: 'group-9', groupName: 'Thông báo', scenario: 'A10',
      method: 'GET', path: '/api/notifications', specAnchor: 's10-9', kind: 'Đọc',
      entry: 'Đầu trang → nút "Thông báo" / chuyển trang hộp thư',
      roleScope: 'ĐN · chỉ người nhận',
      condition: 'Phiên hợp lệ',
      destination: 'Hộp thư thông báo (phân trang, hiển thị loại chung, thời điểm, trạng thái đọc "0"/"1")',
      outcome: 'Đọc (1000): Hiện thông báo mới nhất trước và đồng bộ số chưa đọc trên thanh đầu trang. Rỗng: Hiện "Chưa có thông báo nào". Quay lại từ hồ sơ khôi phục trang và mục chọn.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 88, groupId: 'group-9', groupName: 'Thông báo', scenario: 'A10',
      method: 'PUT', path: '/api/notifications/:id', specAnchor: 's10-13', kind: 'Ghi',
      entry: 'Hộp thư → chọn mục → nút "Đánh dấu đã đọc"',
      roleScope: 'ĐN · đúng người nhận',
      condition: 'Thông báo thuộc người dùng hiện tại (trả data.is_read = "1"; bấm lại vẫn trả 1000)',
      destination: 'Hộp thư thông báo (cập nhật tại chỗ)',
      outcome: 'Lưu (1000): Đổi trạng thái sang "Đã đọc", giảm chỉ báo chưa đọc; giữ trang đang xem. Lỗi (1009/9992): Báo lỗi.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 89, groupId: 'group-9', groupName: 'Thông báo', scenario: 'A10',
      method: 'DELETE', path: '/api/notifications/:id', specAnchor: 's10-17', kind: 'Xóa',
      entry: 'Hộp thư → chi tiết thông báo → nút "Xóa" → hộp thoại xác nhận',
      roleScope: 'ĐN · đúng người nhận',
      condition: 'Hộp thoại nêu loại và thời điểm thông báo sẽ xóa',
      destination: 'Hộp thư thông báo (bỏ mục và tải lại)',
      outcome: 'Lưu (1000): Xóa thông báo khỏi hộp thư. Lỗi (1009/9992): Báo lỗi. Hủy: Đóng hộp thoại, trả focus.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },

    // === NHÓM 10: Mẫu phiếu (11 · A4) ===
    {
      stt: 90, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'POST', path: '/api/templates', specAnchor: 's11-5', kind: 'Ghi',
      entry: 'Mẫu phiếu → nút "Tạo mẫu" HOẶC từ mẫu đã dùng → "Sao chép thành mã mới" (bước đầu)',
      roleScope: 'QT',
      condition: 'code_template duy nhất, tên, mô tả, phiên bản, loại hồ sơ, trạng thái hoạt động hợp lệ',
      destination: 'Trình chỉnh sửa mẫu vừa tạo (cây Mẫu → Phần → Câu hỏi)',
      outcome: 'Lưu (1000): Tạo mẫu mới (khi sao chép tiếp tục gọi tạo phần & câu hỏi, ánh xạ câu cha sang ID mới). Lỗi (9996 trùng mã/1002): Giữ biểu mẫu, báo tại trường. Hủy: Về danh sách mẫu.',
      dependencyTag: 'Sẵn có · Sao chép thực hiện chuỗi lệnh con & đối chiếu nếu lỗi giữa chừng',
      isMockOrDep: false
    },
    {
      stt: 91, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'GET', path: '/api/templates/all', specAnchor: 's11-8', kind: 'Đọc',
      entry: 'Điều hướng QT → "Mẫu phiếu" / đổi trang',
      roleScope: 'ĐN (màn hình quản trị chỉ hiển thị cho QT)',
      condition: 'Phiên hợp lệ',
      destination: 'Danh sách Mẫu phiếu có phân trang (tên, mã, trạng thái hoạt động)',
      outcome: 'Đọc (1000): Hiện danh sách mẫu để chọn mở trình chỉnh sửa. Rỗng/Lỗi: Hiện trạng thái tương ứng và "Thử lại".',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 92, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'GET', path: '/api/templates/:code_template', specAnchor: 's11-11', kind: 'Đọc',
      entry: 'Danh sách Mẫu phiếu → bấm mẫu (editor/preview) HOẶC sau sàng lọc để nạp Phiếu khám',
      roleScope: 'ĐN có quyền theo ngữ cảnh',
      condition: 'Dùng đúng code_template tồn tại',
      destination: 'Cây Mẫu → Phần → Câu hỏi (QT) hoặc Phiếu khám đang nhập (BN/BS/ĐD)',
      outcome: 'Đọc (1000): Nạp đầy đủ cây phần, câu hỏi, lựa chọn và quy tắc hiển thị theo câu cha. Lỗi (9992): Báo không tồn tại. "Về danh sách mẫu" khôi phục trang.',
      dependencyTag: 'Sẵn có · Chốt phạm vi đọc theo ngữ cảnh',
      isMockOrDep: false
    },
    {
      stt: 93, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'PUT', path: '/api/templates/:code_template', specAnchor: 's11-14', kind: 'Ghi',
      entry: 'Chi tiết Mẫu phiếu → nút "Lưu thông tin mẫu"',
      roleScope: 'QT · mẫu hiện hữu',
      condition: 'Tên, mô tả, phiên bản, hoạt động; loại hồ sơ theo chính sách (handler cho sửa metadata mẫu đã dùng)',
      destination: 'Chi tiết Mẫu phiếu (cập nhật tại chỗ)',
      outcome: 'Lưu (1000): Cập nhật metadata và danh sách. Lỗi (1002/9992): Giữ biểu mẫu, báo lỗi. Hủy: Khôi phục metadata ban đầu.',
      dependencyTag: 'Sẵn có · Đổi cấu trúc mẫu đã dùng hướng sang "Sao chép thành mã mới"',
      isMockOrDep: false
    },
    {
      stt: 94, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'DELETE', path: '/api/templates/:code_template', specAnchor: 's11-17', kind: 'Xóa',
      entry: 'Chi tiết Mẫu phiếu → nút "Xóa mẫu" → hộp thoại xác nhận',
      roleScope: 'QT · mẫu chưa từng dùng tạo hồ sơ',
      condition: 'Hộp thoại nêu rõ mã, tên và cấu trúc phần/câu hỏi bị xóa',
      destination: 'Danh sách Mẫu phiếu (bỏ mẫu và tải lại)',
      outcome: 'Lưu (1000): Xóa mẫu chưa dùng, về danh sách mẫu. Mẫu đã dùng (1010/1009): Giữ nguyên mẫu, báo lý do và gợi ý "Sao chép thành mã mới". Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 95, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'POST', path: '/api/templates/:code_template/sections', specAnchor: 's11-21', kind: 'Ghi',
      entry: 'Chi tiết Mẫu phiếu → nút "Thêm phần" → nút "Lưu"',
      roleScope: 'QT · mẫu chưa dùng',
      condition: 'Tiêu đề phần, thứ tự, bắt buộc, vai trò nhập (filled_by: patient/doctor/both)',
      destination: 'Cây Mẫu → Phần → Câu hỏi (chọn phần vừa thêm)',
      outcome: 'Lưu (1000): Thêm phần vào cây và cập nhật Preview. Mẫu đã dùng (1010): Khóa sửa cấu trúc, gợi ý sao chép. Hủy: Đóng biểu mẫu.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 96, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'PUT', path: '/api/templates/sections/:id', specAnchor: 's11-24', kind: 'Ghi',
      entry: 'Cây Mẫu phiếu → chọn Phần → nút "Lưu phần"',
      roleScope: 'QT · mẫu chưa dùng',
      condition: 'Tiêu đề, thứ tự, bắt buộc, vai trò nhập hợp lệ',
      destination: 'Cây Mẫu phiếu và bản Xem trước',
      outcome: 'Lưu (1000): Cập nhật phần. Lỗi (1010/9992): Giữ dữ liệu, báo lỗi. Hủy ("Về mẫu"): Khôi phục dữ liệu phần.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 97, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'DELETE', path: '/api/templates/sections/:id', specAnchor: 's11-27', kind: 'Xóa',
      entry: 'Chi tiết Phần → nút "Xóa phần" → hộp thoại xác nhận',
      roleScope: 'QT · mẫu chưa dùng',
      condition: 'Hộp thoại nêu tên phần và số câu hỏi bên trong bị xóa theo',
      destination: 'Chi tiết Mẫu phiếu (làm mới cây và preview)',
      outcome: 'Lưu (1000): Xóa phần, quay về cấp mẫu. Mẫu đã dùng (1010): Chặn xóa và gợi ý sao chép. Hủy: Đóng hộp thoại.',
      dependencyTag: 'Sẵn có',
      isMockOrDep: false
    },
    {
      stt: 98, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'POST', path: '/api/templates/sections/:section_id/questions', specAnchor: 's11-31', kind: 'Ghi',
      entry: 'Chi tiết Phần → nút "Thêm câu hỏi" → nút "Lưu"',
      roleScope: 'QT · mẫu chưa dùng',
      condition: 'Mã câu hỏi, nội dung, kiểu, thứ tự, bắt buộc, cho phép ảnh, lựa chọn (nếu trắc nghiệm), câu cha & điều kiện hiển thị (không tạo vòng lặp)',
      destination: 'Cây Phần → Câu hỏi và cập nhật Preview',
      outcome: 'Lưu (1000): Thêm câu hỏi vào phần. Lỗi (1002/1004/1010): Giữ biểu mẫu, báo tại trường. Hủy ("Về phần"): Quay lại cấp phần.',
      dependencyTag: 'Sẵn có · Khi sao chép cần mã câu hỏi mới và ánh xạ parent_question_id',
      isMockOrDep: false
    },
    {
      stt: 99, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'PUT', path: '/api/templates/questions/:id', specAnchor: 's11-35', kind: 'Ghi',
      entry: 'Chi tiết Câu hỏi → nút "Lưu câu hỏi"',
      roleScope: 'QT · mẫu chưa dùng',
      condition: 'Nội dung, thứ tự, bắt buộc, trợ giúp, ảnh, lựa chọn, điều kiện cha không tạo vòng lặp/tham chiếu lỗi (đổi kiểu qua tạo câu mới)',
      destination: 'Chi tiết Câu hỏi và bản Xem trước',
      outcome: 'Lưu (1000): Cập nhật câu hỏi và đồng bộ Preview ("Về chỉnh sửa" từ Preview giữ phần/câu & vai trò đang chọn). Lỗi (1010/9992): Báo lỗi. Hủy: Khôi phục giá trị trước sửa.',
      dependencyTag: 'Sẵn có · Kiểm tra vòng lặp & tham chiếu tại UI trước khi lưu',
      isMockOrDep: false
    },
    {
      stt: 100, groupId: 'group-10', groupName: 'Mẫu phiếu', scenario: 'A4',
      method: 'DELETE', path: '/api/templates/questions/:id', specAnchor: 's11-39', kind: 'Xóa',
      entry: 'Chi tiết Câu hỏi → nút "Xóa câu hỏi" → hộp thoại xác nhận',
      roleScope: 'QT · mẫu chưa dùng',
      condition: 'Hộp thoại nêu nội dung câu hỏi, lựa chọn và cảnh báo các câu phụ thuộc (con) bị ảnh hưởng',
      destination: 'Chi tiết Phần (làm mới cây và preview)',
      outcome: 'Lưu (1000): Xóa câu hỏi, tải lại cây phần và preview. Lỗi (1010/9992): Báo lý do. Hủy: Đóng hộp thoại, trả focus.',
      dependencyTag: 'Sẵn có · Xác minh tác động lên câu phụ thuộc',
      isMockOrDep: false
    }
  ];

  // Endpoint vận hành ngoài 100 thao tác nghiệp vụ
  const OPERATIONAL_ENDPOINTS = [
    {
      api: 'GET /api/health',
      trigger: 'Kiểm tra tình trạng dịch vụ (giám sát/vận hành ngoài điều hướng UI)',
      detail: 'Không cần phiên. Kiểm tra kết nối DB; thành công có data.ok. Không thuộc 100 dòng nghiệp vụ.'
    },
    {
      api: 'GET /api/testing/identity và GET /api/v1/testing/identity',
      trigger: 'Bộ kiểm thử xác thực môi trường backend trước khi chạy',
      detail: 'Chỉ môi trường test, yêu cầu header x-mayday-test-key và DB khớp marker lần chạy. Không thuộc 100 dòng nghiệp vụ.'
    }
  ];

  // Ví dụ luồng HS-01 cho 4 vai trò (+ BS Vy tranh chấp tiếp nhận)
  const HS01_ROLE_FLOWS = [
    {
      roleCode: 'QT',
      actor: 'QT Mai (Quản trị · 0900000001)',
      home: 'Cơ sở y tế',
      goal: 'Thiết lập Chi nhánh Mẫu → Khoa Da liễu → Phòng A, tạo & phân công ĐD Linh, BS Minh, BS Vy; kiểm tra & xem trước mẫu MAU-DA-LIEU.',
      steps: [
        { step: '1. Cơ sở y tế (A2)', group: 'group-3', detail: 'Tạo/xác minh cây Chi nhánh Mẫu → Khoa Da liễu → Phòng A; chặn xóa chi nhánh còn phụ thuộc.' },
        { step: '2. Tài khoản & phân công (A1/A3)', group: 'group-2', detail: 'Thêm nhân viên Linh, Minh, Vy; lọc theo vai trò; thử đổi Chi nhánh xóa Khoa/Phòng cũ.' },
        { step: '3. Mẫu phiếu (A4)', group: 'group-10', detail: 'Mở MAU-DA-LIEU → Xem trước (chuyển vai trò BN/BS, thử câu nhánh cha–con) → Về chỉnh sửa; kiểm tra mẫu đã dùng MAU-A khóa 1010 và nút Sao chép thành mã mới.' }
      ],
      handoff: 'Nạp fixture quy tắc sàng lọc trỏ tới MAU-DA-LIEU đang hoạt động để BN An mở đúng mẫu.'
    },
    {
      roleCode: 'BN',
      actor: 'BN An (Nguyễn Mẫu An · 1994 · ••••0123)',
      home: 'Hồ sơ của tôi',
      goal: 'Tạo phiếu khám HS-01, gắn ảnh tổn thương, theo dõi UAS7 & Đợt tổn thương trong lúc khám, nhận thông báo và xem lại kết quả/toa/hướng dẫn.',
      steps: [
        { step: '1. Tạo phiếu khám HS-01 (A5)', group: 'group-4', detail: 'Hồ sơ của tôi → Tạo phiếu khám → Sàng lọc → Phiếu khám MAU-DA-LIEU (nhánh cha–con) → Xem lại (bấm Sửa về đúng nhóm) → Gửi tạo HS-01 · Chờ tiếp nhận.' },
        { step: '2. Tải & gắn ảnh (A6)', group: 'group-7', detail: 'Tải 2 ảnh mẫu (Đã tải lên) → Gắn vào câu trả lời đã lưu; nếu 1 ảnh gắn lỗi, đọc lại liên kết và bấm "Thử gắn lại phần thiếu" bằng ID tệp cũ.' },
        { step: '3. Ghi UAS7 & Tổn thương khi Đang khám (A7/A8)', group: 'group-5', detail: 'Ghi UAS7 hôm nay → Tab Tuần hiện "12 điểm · 4/7 ngày đã ghi · Tuần chưa đủ dữ liệu" (3 ngày Chưa ghi). Thêm Đợt A → Cẳng tay trái → Ảnh mốc Khởi phát.' },
        { step: '4. Hộp thư & Xem lại sau hoàn tất (A10/A9)', group: 'group-9', detail: 'Mở Thông báo → Đánh dấu đã đọc → Mở hồ sơ HS-01 xem toa (fixture), kết quả XN và hướng dẫn mẫu → Quay lại thông báo khôi phục trang.' }
      ],
      handoff: 'Sau khi gửi HS-01 ở trạng thái Chờ tiếp nhận, hồ sơ xuất hiện trên Hàng đợi khám chung của ĐD Linh và BS Minh.'
    },
    {
      roleCode: 'DD',
      actor: 'ĐD Linh (Điều dưỡng · Chi nhánh Mẫu · Khoa Da liễu · Phòng A)',
      home: 'Hàng đợi khám',
      goal: 'Rà soát HS-01 khi đang chờ tiếp nhận (tổng quan, câu trả lời, ảnh), theo dõi bàn giao khi BS tiếp nhận, kiểm tra chỉ định XN chờ → có kết quả.',
      steps: [
        { step: '1. Lọc hàng đợi & rà HS-01 (A5/A6)', group: 'group-4', detail: 'Hàng đợi khám → lọc Chờ tiếp nhận (mobile qua bảng trượt) → mở HS-01 → xem Tổng quan, Câu trả lời, mở Trình xem ảnh xác thực và đóng trả focus. Không có nút Tiếp nhận/Kê toa/Hoàn tất.' },
        { step: '2. Bàn giao qua hàng đợi (A5)', group: 'group-4', detail: 'Quay lại hàng đợi (khôi phục bộ lọc). Khi BS Minh tiếp nhận, ĐD tải lại thấy HS-01 chuyển Đang khám · BS Minh.' },
        { step: '3. Theo dõi chỉ định XN & Hoàn tất (A9/A5)', group: 'group-6', detail: 'Mở tab Toa thuốc & xét nghiệm xem mục "Chờ kết quả"; sau khi có kết quả fixture bấm Tải lại thấy "12.4 đơn vị mẫu". Sau khi BS hoàn tất, lọc Đã hoàn tất xác nhận trạng thái.' }
      ],
      handoff: 'ĐD không đổi trạng thái hồ sơ; bàn giao bằng cùng mã HS-01 trên hàng đợi chung. Hồ sơ ngoài phạm vi (VD: HS-06) bị từ chối 1009.'
    },
    {
      roleCode: 'BS',
      actor: 'BS Minh (Bác sĩ phụ trách) & BS Vy (Bác sĩ 2 · thử tranh chấp)',
      home: 'Hàng đợi khám',
      goal: 'Tìm BN hoặc mở từ hàng đợi, tiếp nhận HS-01 (BS Vy gặp tranh chấp 1010), xem UAS7/Tổn thương chỉ đọc, kê toa & chỉ định XN, hoàn tất hồ sơ.',
      steps: [
        { step: '1. Tìm bệnh nhân & Hàng đợi (A5)', group: 'group-4', detail: 'Tìm bệnh nhân theo tên/năm sinh đơn hoặc khoảng năm sinh; phân biệt 2 người trùng tên bằng số che ••••0123 / ••••0456; mở Lịch sử BN → HS-01.' },
        { step: '2. Tiếp nhận & Tranh chấp đồng thời (A5)', group: 'group-4', detail: 'BS Minh bấm Tiếp nhận → Đang khám · BS Minh. BS Vy bấm Tiếp nhận cùng lúc → mã 1010, tự tải lại chi tiết/hàng đợi, hiện phân công BS Minh và khóa nút ghi.' },
        { step: '3. Xem theo dõi, Kê toa & Chỉ định (A7/A8/A9)', group: 'group-6', detail: 'Đọc UAS7 (4/7 ngày) và Đợt tổn thương từ ngữ cảnh HS-01. Tạo toa (tối đa 30 dòng) và Chỉ định XN (tối đa 20 dòng) qua bước Xem lại → Gửi.' },
        { step: '4. Hoàn tất hồ sơ (A5)', group: 'group-4', detail: 'Tổng quan → Hoàn tất → nhập hướng dẫn mẫu → Xác nhận. HS-01 khóa ghi, BN nhận thông báo và xem lại được.' }
      ],
      handoff: 'Chỉ BS được phân công (BS Minh) mới có quyền kê toa, chỉ định và hoàn tất HS-01 khi hồ sơ ở trạng thái Đang khám.'
    }
  ];

  // 11 Trạng thái bắt buộc trong Catalogue trạng thái
  const STATE_CATALOGUE = [
    {
      id: 'loading',
      title: '1. Đang tải (Loading)',
      badge: 'Đang tải',
      badgeClass: 'badge-info',
      codes: 'HTTP pending · aria-busy="true"',
      summary: 'Khung xương (skeleton) đúng cấu trúc bảng desktop hoặc thẻ mobile, không làm nhảy bố cục và phát thông báo polite cho trình đọc màn hình.',
      triggerNote: 'Xuất hiện khi mở Hàng đợi, Hồ sơ, UAS7, Danh sách mẫu hoặc chuyển trang.'
    },
    {
      id: 'empty',
      title: '2. Rỗng (Empty)',
      badge: 'Không có dữ liệu',
      badgeClass: 'badge-neutral',
      codes: '1000 (mảng rỗng) · 9994',
      summary: 'Khung viền nét đứt giải thích rõ vì sao trống (chưa có dữ liệu hay do bộ lọc) kèm đúng 1 hành động tiếp theo phù hợp (VD: "Tạo phiếu khám", "Tạo bệnh nhân", "Xóa bộ lọc").',
      triggerNote: 'Gặp ở Hồ sơ của tôi, Tìm bệnh nhân không khớp, Tab Tổn thương chưa có đợt, Hộp thư trống.'
    },
    {
      id: 'offline',
      title: '3. Mất mạng / Lỗi hệ thống (Offline)',
      badge: 'Mất kết nối',
      badgeClass: 'badge-danger',
      codes: 'Network Error · 9999',
      summary: 'Giữ nguyên dữ liệu đang nhập trong bộ nhớ. Với thao tác đọc hiện "Thử lại"; với thao tác ghi hiện cảnh báo bắt buộc đối chiếu kết quả trước khi gửi lại để tránh trùng dữ liệu.',
      triggerNote: 'Gặp khi mất kết nối giữa lúc gửi Phiếu khám, Toa thuốc, Chỉ định hoặc Gắn ảnh.'
    },
    {
      id: 'forbidden',
      title: '4. Bị từ chối quyền (Forbidden)',
      badge: 'Từ chối · 1009',
      badgeClass: 'badge-danger-solid',
      codes: '1009 · 9995',
      summary: 'Ẩn hoàn toàn chi tiết tài nguyên lâm sàng/tệp ảnh, giải thích lý do phạm vi hoặc quyền tài khoản và cung cấp nút an toàn quay về trang chính theo vai trò.',
      triggerNote: 'Ví dụ ĐD Linh mở trực tiếp /records/HS-06 ngoài phạm vi hoặc BN A mở hồ sơ BN B.'
    },
    {
      id: 'expired',
      title: '5. Phiên hết hạn (Session Expired)',
      badge: 'Phiên hết hạn · 9998',
      badgeClass: 'badge-warning',
      codes: '9998 · 401',
      summary: 'Hệ thống thử 1 lượt refresh token dùng chung dưới nền trước; nếu refresh thất bại, dọn dữ liệu nhạy cảm cục bộ, chuyển về Đăng nhập và nhắc đối chiếu thao tác ghi chưa rõ kết quả.',
      triggerNote: 'Gặp khi access token và refresh token hết hạn hoặc bị thu hồi từ phiên đăng xuất.'
    },
    {
      id: 'submitting',
      title: '6. Đang gửi (Submitting)',
      badge: 'Đang gửi...',
      badgeClass: 'badge-info',
      codes: 'In-flight write · aria-disabled="true"',
      summary: 'Vô hiệu hóa nút chính, hiển thị nhãn "Đang gửi...", chặn bấm gửi lần hai, giữ nguyên tham chiếu nút sau await để mở khóa lại đúng khi có lỗi nghiệp vụ/mạng.',
      triggerNote: 'Áp dụng cho mọi thao tác POST/PUT/PATCH/DELETE (Gửi phiếu, Tiếp nhận, Lưu toa, Lưu UAS7).'
    },
    {
      id: 'success',
      title: '7. Thành công (Success)',
      badge: 'Thành công · 1000',
      badgeClass: 'badge-success',
      codes: '1000',
      summary: 'Cập nhật giao diện từ kết quả, tải lại danh sách/chi tiết liên quan, thông báo polite qua live region và chuyển khỏi bước gửi để nút Back không gửi lặp.',
      triggerNote: 'Ví dụ tạo HS-01 thành công, lưu toa thuốc thành công, hoàn tất hồ sơ.'
    },
    {
      id: 'image-partial',
      title: '8. Ảnh tải được nhưng gắn lỗi',
      badge: 'Đã tải lên · Gắn lỗi',
      badgeClass: 'badge-warning',
      codes: 'Upload 1000 + Attach lỗi/1007/1008',
      summary: 'Hiển thị tách biệt "Đã tải lên" (đã có attachment_id) và "Gắn vào câu trả lời thất bại". Khi bấm "Thử gắn lại phần thiếu", đọc lại GET /api/answer-images/:answer_id trước rồi chỉ gắn phần thiếu bằng ID tệp cũ.',
      triggerNote: 'Kịch bản A6 · HS-01 có 2 ảnh: ảnh 1 Đã gắn, ảnh 2 Đã tải lên nhưng gắn lỗi.'
    },
    {
      id: 'uas7-missing',
      title: '9. Tuần UAS7 thiếu ngày',
      badge: '4/7 ngày · Thiếu dữ liệu',
      badgeClass: 'badge-warning',
      codes: 'GET /api/uas7-scores/week/:patient_id',
      summary: 'Hiển thị đủ 7 ngày (VD: "12 điểm · 4/7 ngày đã ghi"), đánh dấu 3 ngày thiếu bằng khung nét đứt màu hổ phách "Chưa ghi" (tuyệt đối không hiển thị như 0 điểm) và cảnh báo "Tuần chưa đủ dữ liệu".',
      triggerNote: 'Kịch bản A7 · HS-01 tuần mẫu có 4 ngày đã ghi và 3 ngày Chưa ghi.'
    },
    {
      id: 'template-used',
      title: '10. Mẫu phiếu đã dùng (Khóa cấu trúc)',
      badge: 'Mẫu đã dùng · 1010',
      badgeClass: 'badge-warning',
      codes: '1010 (hoặc 1009 khi xóa)',
      summary: 'Cho phép chỉnh metadata (tên, mô tả, trạng thái hoạt động) theo handler, nhưng khóa sửa/xóa phần và câu hỏi kèm thông báo 1010 rõ ràng và hành động chính "Sao chép thành mã mới" (MAU-A → MAU-B).',
      triggerNote: 'Kịch bản A4 · Mẫu MAU-A đã có hồ sơ sử dụng.'
    },
    {
      id: 'accept-conflict',
      title: '11. Tranh chấp tiếp nhận đồng thời',
      badge: 'Đã có BS nhận · 1010',
      badgeClass: 'badge-danger',
      codes: 'POST /api/medical_records/:id/accept → 1010',
      summary: 'Khi BS Minh và BS Vy cùng bấm Tiếp nhận HS-01, BS Vy nhận mã 1010; UI ở lại hồ sơ, tự tải lại chi tiết & hàng đợi, hiển thị trạng thái mới "Đang khám · BS Minh" và khóa các nút Kê toa/Chỉ định/Hoàn tất.',
      triggerNote: 'Kịch bản A5 · Diễn tập tranh chấp giữa BS Minh và BS Vy trên HS-01.'
    }
  ];

  // Các cặp màu chính cần kiểm tra độ tương phản tự động (WCAG 2.1 AA)
  const CONTRAST_PAIRS = [
    { name: 'Văn bản chính trên nền bề mặt', fg: '--color-text', bg: '--color-surface', minRatio: 4.5 },
    { name: 'Văn bản chính trên nền trang', fg: '--color-text', bg: '--color-bg', minRatio: 4.5 },
    { name: 'Văn bản phụ (muted) trên bề mặt', fg: '--color-text-muted', bg: '--color-surface', minRatio: 4.5 },
    { name: 'Văn bản phụ (muted) trên nền trang', fg: '--color-text-muted', bg: '--color-bg', minRatio: 4.5 },
    { name: 'Nút hành động chính (trắng trên teal)', fg: '--color-text-inverse', bg: '--color-primary', minRatio: 4.5 },
    { name: 'Mục điều hướng đang chọn (primary-ink trên primary-soft)', fg: '--color-primary-ink', bg: '--color-primary-soft', minRatio: 4.5 },
    { name: 'Nút phá hủy (trắng trên đỏ)', fg: '--color-text-inverse', bg: '--color-danger', minRatio: 4.5 },
    { name: 'Thông báo lỗi (danger-ink trên danger-soft)', fg: '--color-danger-ink', bg: '--color-danger-soft', minRatio: 4.5 },
    { name: 'Cảnh báo / Chờ tiếp nhận (warning-ink trên warning-soft)', fg: '--color-warning-ink', bg: '--color-warning-soft', minRatio: 4.5 },
    { name: 'Thành công / Đã hoàn tất (success-ink trên success-soft)', fg: '--color-success-ink', bg: '--color-success-soft', minRatio: 4.5 },
    { name: 'Thông tin / Đang khám (info-ink trên info-soft)', fg: '--color-info-ink', bg: '--color-info-soft', minRatio: 4.5 },
    { name: 'Nhãn trung tính (neutral-ink trên neutral-soft)', fg: '--color-neutral-ink', bg: '--color-neutral-soft', minRatio: 4.5 },
    { name: 'Viền ô nhập liệu (border-strong trên bề mặt · UI 1.4.11)', fg: '--color-border-strong', bg: '--color-surface', minRatio: 3.0 },
    { name: 'Vòng focus bàn phím (focus-ring trên bề mặt · UI 1.4.11)', fg: '--color-focus-ring', bg: '--color-surface', minRatio: 3.0 }
  ];

  global.DRMAYDAY_DESIGN_DATA = {
    GROUPS: GROUPS,
    MATRIX_ROWS: MATRIX_ROWS,
    OPERATIONAL_ENDPOINTS: OPERATIONAL_ENDPOINTS,
    HS01_ROLE_FLOWS: HS01_ROLE_FLOWS,
    STATE_CATALOGUE: STATE_CATALOGUE,
    CONTRAST_PAIRS: CONTRAST_PAIRS
  };
})(window);
