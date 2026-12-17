/* ==========================================================================
   DrMayDay · Implementation-Detail Screen Blueprints for All 10 Matrix Groups
   & 11 State Catalogue Visual Renderers (Desktop 1440×900 & Mobile 390×844)
   Toàn bộ tên, hồ sơ HS-01, thuốc/xét nghiệm/hướng dẫn đều là dữ liệu giả lập.
   ========================================================================== */
(function (global) {
  'use strict';

  function renderGroup1() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 1 · Tài khoản và phiên (10 thao tác · A1) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Đăng nhập / Khôi phục:</strong> Khung đơn căn giữa (max-width 480px); luôn hiển thị nhãn, nút Hiện/Ẩn mật khẩu rõ tên accessible. Khi OTP hết hạn (<code>9993</code>), giữ nguyên Số điện thoại, xóa trắng ô OTP và bật <strong>Gửi lại mã</strong>.</li>
          <li><strong>Hồ sơ cá nhân:</strong> Mở mặc định ở chế độ xem (<code>GET /api/profile</code>), chuyển sang <strong>Chỉnh sửa</strong> hoặc <strong>Đổi mật khẩu</strong>; nút <strong>Quay lại</strong> ưu tiên màn hình nguồn đã mở hồ sơ.</li>
          <li><strong>Phiên &amp; bảo mật:</strong> Làm mới phiên nền dùng chung 1 lượt cho các request đồng thời; không lưu token/SĐT/mật khẩu trong URL hoặc <code>localStorage</code>.</li>
        </ul>
      </div>

      <div class="split-grid">
        <!-- Screen A: Login + OTP Recovery -->
        <section class="mock-frame" aria-label="Bố cục Đăng nhập và Khôi phục OTP">
          <div class="mock-frame-bar">
            <div class="mock-frame-title">
              <span class="badge badge-primary">Màn hình xác thực</span>
              <span>Đăng nhập &amp; Quên mật khẩu (OTP)</span>
            </div>
            <div class="page-actions">
              <button type="button" class="btn btn-outline btn-sm" data-open-overlay="logout-confirm">Lớp phủ: Xác nhận đăng xuất</button>
              <button type="button" class="btn btn-outline btn-sm" data-open-overlay="unsaved-guard">Lớp phủ: Rời biểu mẫu bẩn</button>
            </div>
          </div>
          <div class="mock-frame-body">
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Đăng nhập DrMayDay</h3>
                <span class="badge badge-neutral">Khách</span>
              </div>
              <form class="form-stack" onsubmit="return false" aria-label="Biểu mẫu đăng nhập mẫu">
                <div class="field">
                  <label for="g1-phone">Số điện thoại <span class="req-mark" aria-hidden="true">*</span></label>
                  <input id="g1-phone" type="tel" inputmode="tel" autocomplete="username" value="0900000123" aria-describedby="g1-phone-help" />
                  <span id="g1-phone-help" class="field-help">10 chữ số, bắt đầu bằng 0 · Dữ liệu giả lập BN An</span>
                </div>
                <div class="field">
                  <label for="g1-pass">Mật khẩu <span class="req-mark" aria-hidden="true">*</span></label>
                  <div class="input-row">
                    <input id="g1-pass" type="password" autocomplete="current-password" value="demo-pass" />
                    <button type="button" class="btn btn-outline btn-sm" data-toggle-pass="g1-pass" aria-pressed="false">Hiện</button>
                  </div>
                </div>
                <div class="form-actions">
                  <button type="button" class="btn btn-ghost">Quên mật khẩu</button>
                  <button type="button" class="btn btn-outline">Đăng ký</button>
                  <button type="button" class="btn btn-primary">Đăng nhập</button>
                </div>
              </form>
            </div>

            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Khôi phục mật khẩu · Bước OTP (biến thể lỗi 9993)</h3>
                <span class="badge badge-warning">OTP hết hạn</span>
              </div>
              <div class="inline-notice notice-danger" role="alert">
                <strong>Mã OTP đã hết hạn hoặc không đúng (mã 9993).</strong>
                <span>Số điện thoại <code>0900000123</code> được giữ nguyên; ô mã OTP đã xóa để nhập mã mới.</span>
              </div>
              <div class="form-stack" style="margin-top: 10px;">
                <div class="field">
                  <label for="g1-otp">Mã xác thực OTP (6 chữ số) <span class="req-mark" aria-hidden="true">*</span></label>
                  <input id="g1-otp" type="text" inputmode="numeric" maxlength="6" placeholder="Nhập 6 chữ số OTP" aria-invalid="true" aria-describedby="g1-otp-err" />
                  <span id="g1-otp-err" class="field-error">Vui lòng nhập mã OTP 6 chữ số mới nhất.</span>
                </div>
                <div class="two-col-grid">
                  <div class="field">
                    <label for="g1-newpass">Mật khẩu mới <span class="req-mark" aria-hidden="true">*</span></label>
                    <input id="g1-newpass" type="password" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự" />
                  </div>
                  <div class="field">
                    <label for="g1-confpass">Xác nhận mật khẩu mới <span class="req-mark" aria-hidden="true">*</span></label>
                    <input id="g1-confpass" type="password" autocomplete="new-password" placeholder="Nhập lại mật khẩu mới" />
                  </div>
                </div>
                <div class="form-actions">
                  <button type="button" class="btn btn-ghost">Đổi số điện thoại</button>
                  <button type="button" class="btn btn-outline">Gửi lại mã</button>
                  <button type="button" class="btn btn-primary">Đặt lại mật khẩu</button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Screen B: Personal Profile Detail -->
        <section class="mock-frame" aria-label="Bố cục Hồ sơ cá nhân">
          <div class="mock-frame-bar">
            <div class="mock-frame-title">
              <span class="badge badge-info">Màn hình chi tiết</span>
              <span>Hồ sơ cá nhân · Chế độ xem</span>
            </div>
            <button type="button" class="btn btn-ghost btn-sm">← Quay lại Hồ sơ của tôi</button>
          </div>
          <div class="mock-frame-body">
            <div class="card">
              <div class="page-header">
                <div class="page-header-left">
                  <h3 class="card-title">Nguyễn Mẫu An</h3>
                  <p class="muted">Vai trò: Bệnh nhân (BN) · Phiên độc lập hiện tại</p>
                </div>
                <div class="page-actions">
                  <button type="button" class="btn btn-outline btn-sm">Đổi mật khẩu</button>
                  <button type="button" class="btn btn-primary btn-sm">Chỉnh sửa</button>
                </div>
              </div>
              <div class="kv-grid" style="margin-top: 12px;">
                <div class="kv-item"><div class="kv-label">Họ và tên</div><div class="kv-value">Nguyễn Mẫu An</div></div>
                <div class="kv-item"><div class="kv-label">Số điện thoại</div><div class="kv-value">0900000123</div></div>
                <div class="kv-item"><div class="kv-label">Giới tính</div><div class="kv-value">Nữ</div></div>
                <div class="kv-item"><div class="kv-label">Năm sinh</div><div class="kv-value">1994</div></div>
              </div>
              <div class="inline-notice notice-info" style="margin-top: 12px;">
                <strong>Quy tắc quay lại:</strong> Nút <strong>Quay lại</strong> trả về đúng màn hình đã mở Hồ sơ cá nhân. Bấm <strong>Hủy</strong> khi đang chỉnh sửa sẽ hỏi xác nhận nếu có thay đổi chưa lưu.
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Đích điều hướng mặc định theo 4 vai trò (HS-01)</h3>
              </div>
              <div class="kv-grid">
                <div class="kv-item"><div class="kv-label">QT Mai (Quản trị)</div><div class="kv-value">Cơ sở y tế</div></div>
                <div class="kv-item"><div class="kv-label">BN An (Bệnh nhân)</div><div class="kv-value">Hồ sơ của tôi</div></div>
                <div class="kv-item"><div class="kv-label">ĐD Linh (Điều dưỡng)</div><div class="kv-value">Hàng đợi khám</div></div>
                <div class="kv-item"><div class="kv-label">BS Minh / BS Vy</div><div class="kv-value">Hàng đợi khám</div></div>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function renderGroup2() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 2 · Tài khoản và quyền (15 thao tác · A3) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Phân cấp thông tin:</strong> Bảng/thẻ danh sách chỉ hiện tên, vai trò, trạng thái và số điện thoại che (<code>••••0123</code>). Liên hệ đầy đủ chỉ hiện trong ngăn chi tiết được cấp quyền QT.</li>
          <li><strong>Phân công theo cây cơ sở:</strong> Chọn <strong>Chi nhánh → Khoa → Phòng</strong> (Phòng tùy chọn). Đổi Chi nhánh bắt buộc xóa Khoa và Phòng cũ; đổi Khoa xóa Phòng cũ (thử tương tác bên dưới).</li>
          <li><strong>Xác nhận thao tác nhạy cảm:</strong> Đổi vai trò, ngừng hoạt động, xóa tài khoản và <strong>Thu hồi quyền</strong> đều yêu cầu hộp thoại nêu rõ tên tài khoản/vai trò/quyền và tác động.</li>
        </ul>
      </div>

      <section class="mock-frame" aria-label="Màn hình Tài khoản và Ngăn chi tiết phân công">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Danh sách + Ngăn chi tiết</span>
            <span>Quản trị Tài khoản &amp; Phân công (QT Mai)</span>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-outline btn-sm" data-open-overlay="revoke-perm">Lớp phủ: Thu hồi quyền</button>
            <button type="button" class="btn btn-primary btn-sm">+ Thêm nhân viên</button>
          </div>
        </div>
        <div class="mock-frame-body">
          <div class="split-grid">
            <!-- Left: List -->
            <div class="card">
              <div class="filter-bar" style="margin-bottom: 12px;">
                <div class="field">
                  <label for="g2-role-filter">Lọc theo vai trò (API)</label>
                  <select id="g2-role-filter">
                    <option value="all">Tất cả vai trò (5)</option>
                    <option value="doctor">Bác sĩ (2)</option>
                    <option value="nurse">Điều dưỡng (1)</option>
                    <option value="patient">Bệnh nhân (1)</option>
                    <option value="admin">Quản trị (1)</option>
                  </select>
                </div>
                <div class="field">
                  <label for="g2-local-filter">Lọc tên trên trang hiện tại</label>
                  <input id="g2-local-filter" type="search" placeholder="Chỉ lọc trang này..." />
                </div>
              </div>

              <!-- Desktop Table -->
              <div class="desktop-table-only table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Họ tên</th>
                      <th>Liên hệ (che)</th>
                      <th>Vai trò</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr class="clickable selected">
                      <td><strong>BS Minh</strong></td>
                      <td class="mono">••••0003</td>
                      <td>Bác sĩ</td>
                      <td><span class="badge badge-success">Hoạt động</span></td>
                    </tr>
                    <tr class="clickable">
                      <td><strong>ĐD Linh</strong></td>
                      <td class="mono">••••0002</td>
                      <td>Điều dưỡng</td>
                      <td><span class="badge badge-success">Hoạt động</span></td>
                    </tr>
                    <tr class="clickable">
                      <td><strong>BS Vy</strong></td>
                      <td class="mono">••••0004</td>
                      <td>Bác sĩ</td>
                      <td><span class="badge badge-success">Hoạt động</span></td>
                    </tr>
                    <tr class="clickable">
                      <td><strong>Nguyễn Mẫu An</strong></td>
                      <td class="mono">••••0123</td>
                      <td>Bệnh nhân</td>
                      <td><span class="badge badge-success">Hoạt động</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <!-- Mobile Cards -->
              <div class="mobile-cards-only card-list">
                <article class="list-card selected">
                  <div class="list-card-row"><strong>BS Minh</strong><span class="badge badge-success">Hoạt động</span></div>
                  <div class="muted">Bác sĩ · <span class="mono">••••0003</span></div>
                  <div class="muted">Chi nhánh Mẫu → Khoa Da liễu → Phòng A</div>
                </article>
                <article class="list-card">
                  <div class="list-card-row"><strong>ĐD Linh</strong><span class="badge badge-success">Hoạt động</span></div>
                  <div class="muted">Điều dưỡng · <span class="mono">••••0002</span></div>
                  <div class="muted">Chi nhánh Mẫu → Khoa Da liễu → Phòng A</div>
                </article>
                <article class="list-card">
                  <div class="list-card-row"><strong>Nguyễn Mẫu An</strong><span class="badge badge-success">Hoạt động</span></div>
                  <div class="muted">Bệnh nhân · <span class="mono">••••0123</span></div>
                </article>
              </div>

              <div class="pagination">
                <span>Trang 1 / 1 · Tổng 5 tài khoản · <span class="badge badge-neutral">Chỉ lọc trang này</span></span>
                <div class="pagination-controls">
                  <button type="button" class="btn btn-outline btn-sm" disabled>Trước</button>
                  <button type="button" class="btn btn-outline btn-sm" disabled>Sau</button>
                </div>
              </div>
            </div>

            <!-- Right: Detail & Interactive Cascade Assign -->
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Chi tiết &amp; Phân công: BS Minh</h3>
                <span class="badge badge-info">Bác sĩ</span>
              </div>
              <div class="kv-grid" style="margin-bottom: 12px;">
                <div class="kv-item"><div class="kv-label">Điện thoại (chỉ QT xem)</div><div class="kv-value mono">0900000003</div></div>
                <div class="kv-item"><div class="kv-label">Trạng thái</div><div class="kv-value">Đang hoạt động</div></div>
              </div>

              <div class="form-stack" data-cascade-demo>
                <div class="field">
                  <label for="cascade-branch">Chi nhánh công tác <span class="req-mark" aria-hidden="true">*</span></label>
                  <select id="cascade-branch">
                    <option value="b1" selected>Chi nhánh Mẫu (CN-01)</option>
                    <option value="b2">Chi nhánh Phụ (CN-02)</option>
                  </select>
                </div>
                <div class="field">
                  <label for="cascade-dept">Khoa / Phòng ban <span class="req-mark" aria-hidden="true">*</span></label>
                  <select id="cascade-dept">
                    <option value="d1" selected>Khoa Da liễu</option>
                    <option value="d2">Khoa Xét nghiệm mẫu</option>
                  </select>
                </div>
                <div class="field">
                  <label for="cascade-room">Phòng khám (tùy chọn)</label>
                  <select id="cascade-room">
                    <option value="r1" selected>Phòng A</option>
                    <option value="r2">Phòng B</option>
                  </select>
                  <span id="cascade-status" class="field-help">Thử đổi Chi nhánh để xem Khoa và Phòng cũ tự động được xóa sạch.</span>
                </div>
                <div class="form-actions">
                  <button type="button" class="btn btn-danger-soft btn-sm" data-open-overlay="deactivate-user">Ngừng hoạt động</button>
                  <button type="button" class="btn btn-primary btn-sm" id="btn-save-cascade">Lưu phân công</button>
                </div>
              </div>
            </div>
          </div>

          <!-- RBAC Role & Permissions strip -->
          <div class="card">
            <div class="card-header">
              <h3 class="card-title">Vai trò &amp; quyền đã cấp · Vai trò đang chọn: Bác sĩ</h3>
              <button type="button" class="btn btn-outline btn-sm">+ Cấp quyền</button>
            </div>
            <div class="kv-grid">
              <div class="kv-item">
                <div class="list-card-row">
                  <strong>accept_medical_record</strong>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-open-overlay="revoke-perm">Thu hồi quyền</button>
                </div>
                <div class="muted">Tiếp nhận hồ sơ chờ khám · Cấp ngày 10/12/2026</div>
              </div>
              <div class="kv-item">
                <div class="list-card-row">
                  <strong>create_prescription</strong>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-open-overlay="revoke-perm">Thu hồi quyền</button>
                </div>
                <div class="muted">Kê toa thuốc trong hồ sơ đang khám</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderGroup3() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 3 · Cơ sở y tế (15 thao tác · A2) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Cây 3 cấp đồng nhất:</strong> <strong>Chi nhánh → Khoa → Phòng</strong>. Desktop hiển thị cây phân cấp bên trái kèm chi tiết bên phải; Mobile mở từng cấp có đường dẫn <strong>Về khoa</strong> / <strong>Về chi nhánh</strong> giữ nguyên mục cha đang chọn.</li>
          <li><strong>Chặn xóa có phụ thuộc (RESTRICT):</strong> Khi xóa Chi nhánh còn Khoa/nhân sự hoặc Phòng còn nhân sự phân công, giữ nguyên mục và hiện thông báo lý do phụ thuộc thay vì mất trạng thái màn hình.</li>
        </ul>
      </div>

      <section class="mock-frame" aria-label="Màn hình Cây Cơ sở y tế">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Cây phân cấp + Chi tiết</span>
            <span>Cơ sở y tế · Chi nhánh → Khoa → Phòng</span>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-outline btn-sm" data-open-overlay="delete-branch-blocked">Lớp phủ: Chặn xóa có phụ thuộc</button>
            <button type="button" class="btn btn-primary btn-sm">+ Thêm chi nhánh</button>
          </div>
        </div>
        <div class="mock-frame-body">
          <div class="split-grid">
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Sơ đồ tổ chức hiện hành</h3>
                <span class="badge badge-neutral">1 chi nhánh · 2 khoa · 2 phòng</span>
              </div>
              <div class="tree-list" role="tree" aria-label="Cây cơ sở y tế">
                <div class="tree-node active" role="treeitem" aria-selected="true">
                  <div><strong>Chi nhánh Mẫu</strong><div class="muted">123 Đường Mẫu, Quận 1 · Đang có 3 nhân sự</div></div>
                  <span class="badge badge-primary">Chi nhánh</span>
                </div>
                <div class="tree-node indent-1" role="treeitem" aria-selected="false">
                  <div><strong>Khoa Da liễu</strong><div class="muted">Trực thuộc Chi nhánh Mẫu · 2 phòng</div></div>
                  <span class="badge badge-info">Khoa</span>
                </div>
                <div class="tree-node indent-2" role="treeitem" aria-selected="false">
                  <div><strong>Phòng A</strong><div class="muted">ĐD Linh, BS Minh · HS-01</div></div>
                  <span class="badge badge-success">Phòng</span>
                </div>
                <div class="tree-node indent-2" role="treeitem" aria-selected="false">
                  <div><strong>Phòng B</strong><div class="muted">BS Vy</div></div>
                  <span class="badge badge-neutral">Phòng</span>
                </div>
                <div class="tree-node indent-1" role="treeitem" aria-selected="false">
                  <div><strong>Khoa Xét nghiệm mẫu</strong><div class="muted">Trực thuộc Chi nhánh Mẫu · 0 phòng</div></div>
                  <span class="badge badge-info">Khoa</span>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="back-bar">
                <span class="muted">Đường dẫn mobile: <strong>Cơ sở y tế / Chi nhánh Mẫu</strong></span>
                <button type="button" class="btn btn-outline btn-sm">+ Thêm khoa</button>
              </div>
              <div class="card-header" style="margin-top: 10px;">
                <h3 class="card-title">Chi tiết: Chi nhánh Mẫu</h3>
                <span class="badge badge-primary">QT có quyền sửa/xóa</span>
              </div>
              <div class="form-stack">
                <div class="field">
                  <label for="g3-name">Tên chi nhánh <span class="req-mark" aria-hidden="true">*</span></label>
                  <input id="g3-name" type="text" value="Chi nhánh Mẫu" />
                </div>
                <div class="field">
                  <label for="g3-phone">Điện thoại liên hệ <span class="req-mark" aria-hidden="true">*</span></label>
                  <input id="g3-phone" type="tel" value="0280000111" />
                </div>
                <div class="field">
                  <label for="g3-addr">Địa chỉ <span class="req-mark" aria-hidden="true">*</span></label>
                  <input id="g3-addr" type="text" value="123 Đường Mẫu, Quận 1 (dữ liệu giả)" />
                </div>
                <div class="form-actions">
                  <button type="button" class="btn btn-danger-soft btn-sm" data-open-overlay="delete-branch-blocked">Xóa chi nhánh</button>
                  <button type="button" class="btn btn-primary btn-sm">Lưu thay đổi</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderGroup4() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 4 · Bệnh nhân và bệnh án (15 thao tác · A5) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Tìm bệnh nhân (BS · Mô phỏng):</strong> Mặc định 1 ô <strong>Năm sinh</strong> gửi <code>min_year</code>; bật <strong>Khoảng năm sinh</strong> để nhập 2 mốc có kiểm tra <code>Từ năm &lt;= Đến năm</code>. Bấm <strong>Tìm kiếm</strong> mới gửi truy vấn (không đưa từ khóa lên URL); trùng tên phân biệt qua số che (<code>••••0123</code> / <code>••••0456</code>).</li>
          <li><strong>Hàng đợi &amp; Hồ sơ HS-01:</strong> Desktop dùng bảng + bộ lọc ngang + tab ngang; Mobile dùng thẻ 1 cột + bảng trượt <strong>Bộ lọc</strong> + <code>&lt;select&gt;</code> có nhãn chuyển tab. ĐD không có nút Tiếp nhận/Kê toa/Hoàn tất.</li>
          <li><strong>Câu hỏi phụ thuộc:</strong> Khi đổi đáp án cha, đánh giá lại nhánh ngay lập tức, bỏ lỗi trường ẩn và loại đáp án ẩn khỏi bước <strong>Xem lại</strong> và payload gửi đi.</li>
        </ul>
      </div>

      <!-- Part A: Queue + Patient Search (Birth Year Single/Range) -->
      <section class="mock-frame" aria-label="Hàng đợi khám và Tìm bệnh nhân">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Danh sách &amp; Tìm kiếm</span>
            <span>Hàng đợi khám (ĐD/BS) &amp; Tìm bệnh nhân (BS · Mô phỏng)</span>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-outline btn-sm" data-open-overlay="mobile-filter-sheet">Lớp phủ: Bảng trượt bộ lọc mobile</button>
            <button type="button" class="btn btn-primary btn-sm" data-open-overlay="complete-record">Lớp phủ: Hoàn tất HS-01</button>
          </div>
        </div>
        <div class="mock-frame-body">
          <div class="split-grid">
            <!-- Queue List -->
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Hàng đợi khám (mặc định loại Đã hủy)</h3>
                <button type="button" class="btn btn-outline btn-sm mobile-only" data-open-overlay="mobile-filter-sheet">Bộ lọc</button>
              </div>
              <div class="filter-bar desktop-only" style="margin-bottom: 12px;">
                <div class="field">
                  <label for="g4-q-status">Trạng thái hồ sơ</label>
                  <select id="g4-q-status">
                    <option value="active">Đang mở (mặc định)</option>
                    <option value="pending" selected>Chờ tiếp nhận</option>
                    <option value="in_progress">Đang khám</option>
                    <option value="completed">Đã hoàn tất</option>
                  </select>
                </div>
                <div class="field">
                  <label for="g4-q-patient">Bệnh nhân đã chọn</label>
                  <input id="g4-q-patient" type="text" value="Tất cả trong phạm vi" readonly />
                </div>
              </div>

              <div class="desktop-table-only table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Mã HS</th>
                      <th>Bệnh nhân</th>
                      <th>Thời điểm</th>
                      <th>Trạng thái</th>
                      <th>Phân công</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr class="clickable selected">
                      <td><strong class="mono">HS-01</strong></td>
                      <td>Nguyễn Mẫu An · 1994</td>
                      <td>16/12/2026 09:15</td>
                      <td><span class="badge badge-warning">Chờ tiếp nhận</span></td>
                      <td>Chưa phân công</td>
                    </tr>
                    <tr class="clickable">
                      <td><strong class="mono">HS-02</strong></td>
                      <td>Trần Mẫu Bình · 1988</td>
                      <td>16/12/2026 08:40</td>
                      <td><span class="badge badge-info">Đang khám</span></td>
                      <td>BS Minh</td>
                    </tr>
                    <tr class="clickable">
                      <td><strong class="mono">HS-03</strong></td>
                      <td>Lê Mẫu Chi · 1991</td>
                      <td>15/12/2026 16:10</td>
                      <td><span class="badge badge-success">Đã hoàn tất</span></td>
                      <td>BS Vy</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div class="mobile-cards-only card-list">
                <article class="list-card selected">
                  <div class="list-card-row"><strong class="mono">HS-01</strong><span class="badge badge-warning">Chờ tiếp nhận</span></div>
                  <div>Nguyễn Mẫu An · 1994 · <span class="mono">••••0123</span></div>
                  <div class="muted">16/12/2026 09:15 · Chưa phân công</div>
                </article>
                <article class="list-card">
                  <div class="list-card-row"><strong class="mono">HS-02</strong><span class="badge badge-info">Đang khám</span></div>
                  <div>Trần Mẫu Bình · 1988</div>
                  <div class="muted">16/12/2026 08:40 · BS Minh</div>
                </article>
              </div>

              <div class="pagination">
                <span>Trang 1 / 2 · Tổng 12 hồ sơ</span>
                <div class="pagination-controls">
                  <button type="button" class="btn btn-outline btn-sm" disabled>Trước</button>
                  <button type="button" class="btn btn-outline btn-sm">Sau</button>
                </div>
              </div>
            </div>

            <!-- Interactive Patient Search with Birth Year Single vs Range -->
            <div class="card" data-birthyear-demo>
              <div class="card-header">
                <h3 class="card-title">Tìm bệnh nhân (BS · Mô phỏng)</h3>
                <span class="badge badge-warning">Chưa có handler API</span>
              </div>
              <form class="form-stack" onsubmit="return false" aria-label="Biểu mẫu tìm bệnh nhân">
                <div class="field">
                  <label for="bs-search-kw">Họ tên hoặc số điện thoại</label>
                  <input id="bs-search-kw" type="search" value="Nguyễn Mẫu An" placeholder="Nhập họ tên hoặc SĐT..." />
                </div>
                <div class="two-col-grid">
                  <div class="field">
                    <label for="bs-search-gender">Giới tính (tùy chọn)</label>
                    <select id="bs-search-gender">
                      <option value="">Tất cả</option>
                      <option value="female" selected>Nữ</option>
                      <option value="male">Nam</option>
                    </select>
                  </div>
                  <div class="field">
                    <span class="field-label">Chế độ lọc năm sinh</span>
                    <label class="radio-pill" for="toggle-year-range">
                      <input id="toggle-year-range" type="checkbox" />
                      <span>Khoảng năm sinh</span>
                    </label>
                  </div>
                </div>

                <!-- Single year mode -->
                <div class="field" id="year-single-wrap">
                  <label for="bs-year-single">Năm sinh (gửi <code>min_year</code>)</label>
                  <input id="bs-year-single" type="number" inputmode="numeric" min="1900" max="2026" value="1994" />
                </div>

                <!-- Range year mode -->
                <div class="two-col-grid" id="year-range-wrap" hidden>
                  <div class="field">
                    <label for="bs-year-min">Từ năm (<code>min_year</code>)</label>
                    <input id="bs-year-min" type="number" inputmode="numeric" min="1900" max="2026" value="1990" />
                  </div>
                  <div class="field">
                    <label for="bs-year-max">Đến năm (<code>max_year</code>)</label>
                    <input id="bs-year-max" type="number" inputmode="numeric" min="1900" max="2026" value="1998" />
                  </div>
                </div>
                <div id="year-range-error" class="field-error" role="alert" hidden></div>

                <div class="form-actions">
                  <button type="button" class="btn btn-outline btn-sm">Tạo bệnh nhân</button>
                  <button type="button" class="btn btn-primary btn-sm" id="btn-run-year-search">Tìm kiếm</button>
                </div>
              </form>

              <div class="card-list" style="margin-top: 10px;" id="year-search-results">
                <div class="list-card">
                  <div class="list-card-row"><strong>Nguyễn Mẫu An · 1994 · <span class="mono">••••0123</span></strong><span class="badge badge-primary">HS-01</span></div>
                  <span class="muted">Trùng tên: bắt buộc chọn rõ người qua số điện thoại che.</span>
                </div>
                <div class="list-card">
                  <div class="list-card-row"><strong>Nguyễn Mẫu An · 1994 · <span class="mono">••••0456</span></strong><span class="badge badge-neutral">BN khác</span></div>
                </div>
              </div>
            </div>
          </div>

          <!-- Part B: HS-01 Clinical Detail + Dependent Question Demo -->
          <div class="split-grid">
            <div class="card">
              <div class="back-bar">
                <button type="button" class="btn btn-ghost btn-sm">← Quay lại hàng đợi</button>
                <span class="badge badge-neutral">Điểm vào: Hàng đợi khám</span>
              </div>
              <div class="page-header" style="margin-top: 10px;">
                <div class="page-header-left">
                  <h3 class="card-title">Hồ sơ <span class="mono">HS-01</span> · Nguyễn Mẫu An</h3>
                  <p class="muted">Mẫu: MAU-DA-LIEU · Bác sĩ phụ trách: BS Minh</p>
                </div>
                <div class="page-actions">
                  <span class="badge badge-info">Đang khám</span>
                  <button type="button" class="btn btn-primary btn-sm" data-open-overlay="complete-record">Hoàn tất</button>
                </div>
              </div>

              <!-- Desktop Tablist -->
              <div class="tabs-bar" role="tablist" aria-label="Các mục hồ sơ HS-01" style="margin-top: 12px;" data-demo-tablist>
                <button type="button" id="g4-tab-overview" class="tab-btn active" role="tab" aria-selected="true" aria-controls="g4-tab-panel" tabindex="0" data-tab-val="overview">Tổng quan</button>
                <button type="button" id="g4-tab-answers" class="tab-btn" role="tab" aria-selected="false" aria-controls="g4-tab-panel" tabindex="-1" data-tab-val="answers">Câu trả lời</button>
                <button type="button" id="g4-tab-images" class="tab-btn" role="tab" aria-selected="false" aria-controls="g4-tab-panel" tabindex="-1" data-tab-val="images">Ảnh (2)</button>
                <button type="button" id="g4-tab-uas7" class="tab-btn" role="tab" aria-selected="false" aria-controls="g4-tab-panel" tabindex="-1" data-tab-val="uas7">UAS7</button>
                <button type="button" id="g4-tab-rx" class="tab-btn" role="tab" aria-selected="false" aria-controls="g4-tab-panel" tabindex="-1" data-tab-val="rx">Toa &amp; XN</button>
              </div>

              <!-- Mobile Tab Select -->
              <div class="mobile-tab-select field" style="margin-top: 10px;">
                <label for="g4-mobile-tab-select">Mục hồ sơ HS-01</label>
                <select id="g4-mobile-tab-select" data-demo-tabselect>
                  <option value="overview" selected>Tổng quan</option>
                  <option value="answers">Câu trả lời</option>
                  <option value="images">Ảnh (2)</option>
                  <option value="uas7">UAS7</option>
                  <option value="rx">Toa &amp; XN</option>
                </select>
              </div>

              <div class="card-subtle" style="margin-top: 10px;" id="g4-tab-panel" role="tabpanel" aria-labelledby="g4-tab-overview">
                <strong>Tổng quan hồ sơ HS-01:</strong> Trạng thái <em>Đang khám</em> · BS Minh phụ trách. ĐD Linh chỉ xem đọc; BS Vy không thấy nút Kê toa/Hoàn tất.
              </div>
            </div>

            <!-- Interactive Dependent Question Demo -->
            <div class="card" data-conditional-demo>
              <div class="card-header">
                <h3 class="card-title">Phiếu khám · Câu hỏi phụ thuộc (tương tác)</h3>
                <span class="badge badge-primary">MAU-DA-LIEU</span>
              </div>
              <div class="form-stack">
                <fieldset style="border: 1px solid var(--color-border); border-radius: 8px; padding: 10px 12px; margin: 0;">
                  <legend style="font-weight: 700; font-size: 13px; padding: 0 4px;">Q1. Bạn có xuất hiện mảng sẩn phù trong 24 giờ qua không? <span class="req-mark">*</span></legend>
                  <div class="radio-group" style="margin-top: 6px;">
                    <label class="radio-pill" for="cond-q1-yes">
                      <input id="cond-q1-yes" type="radio" name="cond_q1" value="yes" checked />
                      <span>Có</span>
                    </label>
                    <label class="radio-pill" for="cond-q1-no">
                      <input id="cond-q1-no" type="radio" name="cond_q1" value="no" />
                      <span>Không</span>
                    </label>
                  </div>
                </fieldset>

                <div class="field" id="cond-q2-wrap">
                  <label for="cond-q2-input">Q1.1 (Câu phụ thuộc khi Q1 = "Có") · Mô tả vùng da xuất hiện <span class="req-mark">*</span></label>
                  <input id="cond-q2-input" type="text" value="Cẳng tay trái, rải rác (dữ liệu mẫu)" aria-describedby="cond-q2-err" />
                  <span id="cond-q2-err" class="field-error" hidden>Bắt buộc nhập khi câu cha chọn "Có".</span>
                </div>

                <div class="inline-notice notice-info" id="cond-review-summary">
                  <strong>Xem trước payload Xem lại:</strong> Gồm Q1 ("Có") và Q1.1 ("Cẳng tay trái, rải rác (dữ liệu mẫu)"). Khi đổi sang "Không", Q1.1 bị ẩn, xóa lỗi và loại khỏi Xem lại.
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderGroup5() {
    const days = [
      { d: 'T2 · 10/12', iss: 2, hss: 1, total: 3, missing: false },
      { d: 'T3 · 11/12', iss: 1, hss: 2, total: 3, missing: false },
      { d: 'T4 · 12/12', iss: null, hss: null, total: null, missing: true },
      { d: 'T5 · 13/12', iss: 2, hss: 2, total: 4, missing: false },
      { d: 'T6 · 14/12', iss: null, hss: null, total: null, missing: true },
      { d: 'T7 · 15/12', iss: null, hss: null, total: null, missing: true },
      { d: 'CN · 16/12', iss: 1, hss: 1, total: 2, missing: false }
    ];
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 5 · UAS7 (4 thao tác · A7) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Kiểm tra đủ điều kiện trước:</strong> Mở tab gọi <code>GET /api/uas7-scores/eligibility</code>. BN chỉ ghi được khi có hồ sơ <strong>Đang khám</strong>; BS/ĐD mở từ HS-01 ở chế độ <strong>chỉ đọc</strong>.</li>
          <li><strong>Ràng buộc trường:</strong> Chặn ngày tương lai; Điểm ngứa (HSS7) và Điểm sẩn phù (ISS7) trong khoảng <code>0–3</code> (API nhận dạng chuỗi <code>"0"–"3"</code>). Lỗi trùng ngày (<code>1010</code>) phải giữ thông báo lỗi sau khi tải lại lịch sử.</li>
          <li><strong>Tuần thiếu ngày:</strong> Hiển thị đủ 7 ngày; ngày thiếu đánh dấu <strong>Chưa ghi</strong> (nét đứt màu hổ phách, không diễn giải là 0 điểm) kèm cảnh báo <strong>Tuần chưa đủ dữ liệu</strong>.</li>
        </ul>
      </div>

      <section class="mock-frame" aria-label="Màn hình Theo dõi UAS7">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Biểu mẫu + Bảng tuần 7 ngày</span>
            <span>Theo dõi UAS7 · HS-01 (BN ghi · BS/ĐD chỉ đọc)</span>
          </div>
          <button type="button" class="btn btn-outline btn-sm" data-open-overlay="uas7-duplicate">Lớp phủ: Lỗi trùng ngày 1010</button>
        </div>
        <div class="mock-frame-body">
          <div class="split-grid">
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Ghi điểm hôm nay (BN · HS-01 Đang khám)</h3>
                <span class="badge badge-success">Đủ điều kiện</span>
              </div>
              <form class="form-stack" onsubmit="return false" aria-label="Biểu mẫu ghi điểm UAS7">
                <div class="field">
                  <label for="g5-date">Ngày chấm điểm <span class="req-mark">*</span></label>
                  <input id="g5-date" type="date" value="2026-12-16" max="2026-12-16" aria-describedby="g5-date-help" />
                  <span id="g5-date-help" class="field-help">Định dạng YYYY-MM-DD · Không cho chọn ngày tương lai.</span>
                </div>
                <div class="two-col-grid">
                  <div class="field">
                    <label for="g5-hss">Điểm ngứa (HSS7 · 0–3 điểm) <span class="req-mark">*</span></label>
                    <select id="g5-hss">
                      <option value="0">0 — Không ngứa</option>
                      <option value="1" selected>1 — Nhẹ</option>
                      <option value="2">2 — Trung bình</option>
                      <option value="3">3 — Nặng</option>
                    </select>
                  </div>
                  <div class="field">
                    <label for="g5-iss">Điểm sẩn phù (ISS7 · 0–3 điểm) <span class="req-mark">*</span></label>
                    <select id="g5-iss">
                      <option value="0">0 — Không có</option>
                      <option value="1" selected>1 — Nhẹ (&lt;20 nốt)</option>
                      <option value="2">2 — Trung bình (20–50)</option>
                      <option value="3">3 — Nặng (&gt;50 / mảng lớn)</option>
                    </select>
                  </div>
                </div>
                <div class="field">
                  <label for="g5-note">Ghi chú (tùy chọn)</label>
                  <textarea id="g5-note" placeholder="Ghi chú bối cảnh mẫu trong ngày...">Dữ liệu giả lập ngày 16/12</textarea>
                </div>
                <div class="form-actions">
                  <button type="button" class="btn btn-outline">Hủy</button>
                  <button type="button" class="btn btn-primary">Lưu điểm hôm nay</button>
                </div>
              </form>
            </div>

            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Tab Tuần · 12 điểm · 4/7 ngày đã ghi</h3>
                <span class="badge badge-warning">Tuần chưa đủ dữ liệu</span>
              </div>
              <div class="field" style="margin-bottom: 10px;">
                <label for="g5-week-start">Ngày đầu tuần (<code>start_date</code>)</label>
                <input id="g5-week-start" type="date" value="2026-12-10" />
              </div>
              <div class="inline-notice notice-warning" style="margin-bottom: 10px;">
                <strong>Tuần chưa đủ dữ liệu (4/7 ngày đã ghi).</strong>
                <span>3 ngày chưa ghi được đánh dấu riêng và không tính là 0 điểm; tránh diễn giải phân mức như tuần hoàn chỉnh.</span>
              </div>
              <div class="week-grid">
                ${days.map((day) => `
                  <div class="day-card ${day.missing ? 'missing' : ''}">
                    <strong style="font-size: 12px;">${day.d}</strong>
                    ${day.missing
                      ? '<span class="badge badge-warning">Chưa ghi</span>'
                      : `<span style="font-weight:700;">${day.total} điểm</span><span class="muted">HSS ${day.hss} · ISS ${day.iss}</span>`}
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderGroup6() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 6 · Toa thuốc và xét nghiệm (3 thao tác · A9) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Quyền &amp; trạng thái:</strong> Chỉ <strong>BS được phân công</strong> khi hồ sơ <strong>Đang khám</strong> mới thấy nút <strong>Tạo toa</strong> (1 toa/hồ sơ, tối đa 30 dòng) và <strong>Chỉ định xét nghiệm</strong> (tối đa 20 dòng). ĐD và BN chỉ xem.</li>
          <li><strong>Bước xem lại bắt buộc:</strong> Biểu mẫu động → <strong>Xem lại</strong> → <strong>Quay lại chỉnh sửa</strong> (giữ đủ dòng) hoặc <strong>Gửi</strong>. Lỗi khi gửi phải mở lại nút và giữ nguyên toàn bộ dòng.</li>
          <li><strong>Phụ thuộc chưa có API:</strong> Danh mục API chưa có GET đọc lại toa thuốc (dùng fixture khi đọc ở phiên khác) và chưa có API nhập kết quả XN (dùng fixture chuyển từ <strong>Chờ kết quả</strong> sang <strong>Đã có kết quả</strong>).</li>
        </ul>
      </div>

      <section class="mock-frame" aria-label="Màn hình Toa thuốc động và Xét nghiệm">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Biểu mẫu động + Kết quả</span>
            <span>Tab Toa thuốc &amp; xét nghiệm · HS-01 (Dữ liệu giả lập)</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-open-overlay="rx-review-modal">Lớp phủ: Xem lại trước khi gửi</button>
        </div>
        <div class="mock-frame-body">
          <div class="split-grid">
            <!-- Dynamic Prescription Rows -->
            <div class="card" data-dynamic-rx>
              <div class="card-header">
                <h3 class="card-title">Tạo toa thuốc (tối đa 30 dòng · giả lập)</h3>
                <span class="badge badge-info" id="rx-row-counter">1 / 30 dòng</span>
              </div>
              <div id="rx-rows-list" class="form-stack">
                <div class="dynamic-row" data-rx-row>
                  <div class="list-card-row">
                    <strong>Dòng thuốc #1</strong>
                    <button type="button" class="btn btn-danger-soft btn-sm" data-remove-rx disabled>Xóa dòng</button>
                  </div>
                  <div class="two-col-grid">
                    <div class="field">
                      <label for="rx-name-1">Tên thuốc (mẫu) <span class="req-mark">*</span></label>
                      <input id="rx-name-1" type="text" value="Thuốc mẫu kiểm thử A" />
                    </div>
                    <div class="field">
                      <label for="rx-dose-1">Liều dùng <span class="req-mark">*</span></label>
                      <input id="rx-dose-1" type="text" value="1 đơn vị mẫu" />
                    </div>
                  </div>
                  <div class="three-col-grid">
                    <div class="field">
                      <label for="rx-freq-1">Tần suất</label>
                      <input id="rx-freq-1" type="text" value="1 lần/ngày" />
                    </div>
                    <div class="field">
                      <label for="rx-dur-1">Thời gian dùng</label>
                      <input id="rx-dur-1" type="text" value="7 ngày" />
                    </div>
                    <div class="field">
                      <label for="rx-guide-1">Hướng dẫn</label>
                      <input id="rx-guide-1" type="text" value="Ghi chú kiểm thử UI" />
                    </div>
                  </div>
                </div>
              </div>
              <div class="form-actions" style="margin-top: 10px;">
                <button type="button" class="btn btn-outline btn-sm" id="btn-add-rx-row">+ Thêm dòng thuốc</button>
                <button type="button" class="btn btn-primary btn-sm" data-open-overlay="rx-review-modal">Xem lại toa</button>
              </div>
            </div>

            <!-- Lab Requests (Dynamic) + Lab Results -->
            <div class="form-stack">
              <div class="card" data-dynamic-lab>
                <div class="card-header">
                  <h3 class="card-title">Chỉ định xét nghiệm (tối đa 20 dòng)</h3>
                  <span class="badge badge-info" id="lab-row-counter">1 / 20 dòng</span>
                </div>
                <div id="lab-rows-list" class="form-stack">
                  <div class="dynamic-row" data-lab-row>
                    <div class="list-card-row">
                      <strong>Mục xét nghiệm #1</strong>
                      <button type="button" class="btn btn-danger-soft btn-sm" data-remove-lab disabled>Xóa mục</button>
                    </div>
                    <div class="two-col-grid">
                      <div class="field">
                        <label for="lab-name-1">Tên xét nghiệm (mẫu) <span class="req-mark">*</span></label>
                        <input id="lab-name-1" type="text" value="Xét nghiệm mẫu XN-01" />
                      </div>
                      <div class="field">
                        <label for="lab-desc-1">Mô tả</label>
                        <input id="lab-desc-1" type="text" value="Kiểm thử trạng thái chờ → kết quả" />
                      </div>
                    </div>
                  </div>
                </div>
                <div class="form-actions" style="margin-top: 8px;">
                  <button type="button" class="btn btn-outline btn-sm" id="btn-add-lab-row">+ Thêm xét nghiệm</button>
                  <button type="button" class="btn btn-primary btn-sm" data-open-overlay="rx-review-modal">Xem lại chỉ định</button>
                </div>
              </div>

              <div class="card">
                <div class="card-header">
                  <h3 class="card-title">Danh sách chỉ định &amp; kết quả xét nghiệm</h3>
                  <button type="button" class="btn btn-outline btn-sm">Tải lại</button>
                </div>
                <div class="card-list">
                  <div class="list-card">
                    <div class="list-card-row"><strong>Xét nghiệm mẫu XN-01</strong><span class="badge badge-warning">Chờ kết quả</span></div>
                    <span class="muted">Đã gửi chỉ định lúc 09:30 · Chưa có giá trị trả về.</span>
                  </div>
                  <div class="list-card">
                    <div class="list-card-row"><strong>Xét nghiệm mẫu XN-02 (fixture)</strong><span class="badge badge-success">Đã có kết quả</span></div>
                    <div>Giá trị: <strong>12.4 đơn vị mẫu</strong> · Khoảng tham chiếu: <code>0–20 đơn vị mẫu</code></div>
                    <span class="muted">Ghi chú: Dữ liệu fixture kiểm thử hiển thị đơn vị và khoảng tham chiếu.</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderGroup7() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 7 · Tệp đính kèm và ảnh câu trả lời (9 thao tác · A6) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Tách 2 trạng thái:</strong> Hiển thị riêng <strong>Đã tải lên</strong> (đã có <code>attachment_id</code>) và <strong>Đã gắn vào câu trả lời</strong>. Lỗi gắn một phần phải đọc lại <code>GET /api/answer-images/:answer_id</code> rồi chỉ gắn phần thiếu bằng ID tệp cũ.</li>
          <li><strong>Phân biệt 2 hành động phá hủy:</strong> <strong>Gỡ ảnh khỏi câu trả lời</strong> giữ tệp trong thư viện; <strong>Xóa tệp ảnh</strong> xóa vĩnh viễn khỏi thư viện (chặn nếu đang có liên kết).</li>
          <li><strong>Xem ảnh xác thực:</strong> Tải bytes qua <code>GET /api/image-attachments/view/:id</code> bằng Bearer token, thu hồi blob URL khi đóng trình xem và trả focus về đúng nút thumbnail.</li>
        </ul>
      </div>

      <section class="mock-frame" aria-label="Màn hình Quản lý ảnh và Gắn vào câu trả lời">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Lưới ảnh + Bước gắn ảnh</span>
            <span>Ảnh câu trả lời HS-01 (JPEG/PNG/WebP · tối đa 10 MiB/tệp · tối đa 10 tệp)</span>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-outline btn-sm" data-open-overlay="detach-vs-delete">Lớp phủ: Gỡ ảnh vs Xóa tệp</button>
            <button type="button" class="btn btn-primary btn-sm">Thử gắn lại phần thiếu (1)</button>
          </div>
        </div>
        <div class="mock-frame-body">
          <div class="inline-notice notice-warning">
            <strong>1 / 2 ảnh đã tải lên nhưng chưa gắn vào câu trả lời.</strong>
            <span>Bấm <strong>Thử gắn lại phần thiếu</strong> sẽ đối chiếu liên kết hiện có rồi gắn tiếp ID tệp <code>att_mock_02</code> mà không cần tải lại tệp.</span>
          </div>

          <div class="image-grid">
            <article class="image-tile">
              <button type="button" class="image-thumb-btn" data-open-overlay="image-viewer" aria-label="Xem ảnh minh họa mẫu 1 (cang-tay-trai-01.png)">
                [Ảnh mẫu 1 · 1.4 MiB]
              </button>
              <div class="image-tile-body">
                <strong>cang-tay-trai-01.png</strong>
                <div class="list-card-row">
                  <span class="badge badge-success">Đã gắn vào câu trả lời</span>
                </div>
                <span class="muted">ID tệp: <code class="mono">att_mock_01</code></span>
                <button type="button" class="btn btn-outline btn-sm" data-open-overlay="detach-vs-delete">Gỡ khỏi câu trả lời</button>
              </div>
            </article>

            <article class="image-tile">
              <button type="button" class="image-thumb-btn" data-open-overlay="image-viewer" aria-label="Xem ảnh minh họa mẫu 2 (cang-tay-trai-02.png)">
                [Ảnh mẫu 2 · 2.1 MiB]
              </button>
              <div class="image-tile-body">
                <strong>cang-tay-trai-02.png</strong>
                <div class="list-card-row">
                  <span class="badge badge-info">Đã tải lên</span>
                  <span class="badge badge-danger">Gắn lỗi</span>
                </div>
                <span class="muted">ID tệp: <code class="mono">att_mock_02</code></span>
                <button type="button" class="btn btn-primary btn-sm">Thử gắn lại</button>
              </div>
            </article>

            <article class="image-tile">
              <div class="image-thumb-btn" aria-hidden="true" style="cursor:default; background:#fee2e2; color:#991b1b;">
                [Tệp vượt 10 MiB · 1006]
              </div>
              <div class="image-tile-body">
                <strong>anh-qua-lon.png (12.4 MiB)</strong>
                <span class="badge badge-danger-solid">Quá dung lượng · 1006</span>
                <span class="field-error">Giới hạn 10 MiB mỗi tệp.</span>
                <button type="button" class="btn btn-outline btn-sm">Bỏ tệp này</button>
              </div>
            </article>
          </div>
        </div>
      </section>
    `;
  }

  function renderGroup8() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 8 · Theo dõi tổn thương (14 thao tác · A8) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Cây 3 tầng:</strong> <strong>Đợt tổn thương (Đợt A · HS-01) → Vị trí cơ thể (Cẳng tay trái) → Dòng thời gian ảnh</strong> (mới trước). Nhân viên mở từ tab Tổn thương trong hồ sơ HS-01.</li>
          <li><strong>Ánh xạ mốc thân thiện:</strong> Giao diện hiển thị <strong>Khởi phát</strong> (<code>start</code>), <strong>Đỉnh điểm</strong> (<code>peak</code>), <strong>Hồi phục</strong> (<code>normal</code>); điểm triệu chứng ngứa/đau/rát tùy chọn trong khoảng <code>0–10</code>.</li>
          <li><strong>Xác nhận xóa dây chuyền:</strong> Xóa đợt hoặc vị trí phải báo rõ vị trí và mục ảnh liên quan sẽ bị gỡ khỏi dòng thời gian.</li>
        </ul>
      </div>

      <section class="mock-frame" aria-label="Màn hình Theo dõi tổn thương 3 tầng">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Đợt → Vị trí → Dòng thời gian</span>
            <span>Theo dõi tổn thương · Đợt A (HS-01)</span>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-danger-soft btn-sm" data-open-overlay="delete-episode">Lớp phủ: Xóa đợt tổn thương</button>
            <button type="button" class="btn btn-primary btn-sm">+ Thêm ảnh tiến triển</button>
          </div>
        </div>
        <div class="mock-frame-body">
          <div class="split-grid">
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Đợt &amp; Vị trí cơ thể (HS-01)</h3>
                <button type="button" class="btn btn-outline btn-sm">+ Thêm vị trí</button>
              </div>
              <div class="tree-list">
                <div class="tree-node active">
                  <div><strong>Đợt A (mẫu) · Liên kết HS-01</strong><div class="muted">Khởi phát: 16/12/2026 · Bối cảnh: Sau vận động (mẫu)</div></div>
                  <span class="badge badge-primary">Đang mở</span>
                </div>
                <div class="tree-node indent-1 active">
                  <div><strong>Cẳng tay trái</strong><div class="muted">2 ảnh tiến triển · Mới nhất: Đỉnh điểm</div></div>
                  <span class="badge badge-info">Vị trí</span>
                </div>
                <div class="tree-node indent-1">
                  <div><strong>Lưng trên</strong><div class="muted">0 ảnh · Bấm để thêm ảnh</div></div>
                  <span class="badge badge-neutral">Vị trí</span>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="back-bar">
                <span class="muted">Đợt A → <strong>Cẳng tay trái</strong></span>
                <span class="badge badge-neutral">Mới nhất trước</span>
              </div>
              <div class="card-list" style="margin-top: 10px;">
                <article class="list-card">
                  <div class="list-card-row">
                    <strong>16/12/2026 11:00 · Ảnh mốc Đỉnh điểm</strong>
                    <span class="badge badge-warning">Đỉnh điểm (peak)</span>
                  </div>
                  <div class="muted">Điểm ngứa: 6/10 · Điểm đau: 1/10 · Điểm rát: 2/10 (dữ liệu mẫu)</div>
                  <div class="page-actions">
                    <button type="button" class="btn btn-outline btn-sm" data-open-overlay="image-viewer">Xem ảnh</button>
                    <button type="button" class="btn btn-outline btn-sm">Đổi mốc</button>
                    <button type="button" class="btn btn-danger-soft btn-sm">Xóa mục ảnh</button>
                  </div>
                </article>
                <article class="list-card">
                  <div class="list-card-row">
                    <strong>16/12/2026 08:30 · Ảnh mốc Khởi phát</strong>
                    <span class="badge badge-info">Khởi phát (start)</span>
                  </div>
                  <div class="muted">Điểm ngứa: 3/10 · Điểm đau: 0/10 · Điểm rát: 1/10 (dữ liệu mẫu)</div>
                </article>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderGroup9() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 9 · Thông báo (4 thao tác · A10) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Quyền riêng tư Push:</strong> Bản xem trước trên màn hình khóa chỉ hiện nội dung chung (<code>Bạn có thông báo mới</code>); không đưa tên bệnh nhân, số điện thoại hay thông tin lâm sàng vào payload hiển thị công khai.</li>
          <li><strong>Xin quyền chủ động:</strong> Chỉ gọi <code>Notification.requestPermission()</code> và <code>POST /api/notifications/register_token</code> sau khi người dùng bấm <strong>Bật thông báo</strong>. Khi bị từ chối quyền, hộp thư vẫn hoạt động đầy đủ.</li>
          <li><strong>Kiểm tra quyền đích:</strong> Bấm <strong>Mở hồ sơ</strong> kiểm tra quyền riêng; nếu đích bị thu hồi quyền, giữ người dùng tại hộp thư và báo trạng thái. Quay lại từ hồ sơ khôi phục trang hộp thư.</li>
        </ul>
      </div>

      <section class="mock-frame" aria-label="Màn hình Hộp thư thông báo">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Hộp thư + Chi tiết</span>
            <span>Thông báo của BN An (1 chưa đọc)</span>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-outline btn-sm" data-open-overlay="push-preview">Lớp phủ: Xem trước Push chung</button>
            <button type="button" class="btn btn-primary btn-sm">Bật thông báo đẩy</button>
          </div>
        </div>
        <div class="mock-frame-body">
          <div class="split-grid">
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Hộp thư thông báo</h3>
                <span class="badge badge-info">1 chưa đọc</span>
              </div>
              <div class="card-list">
                <article class="list-card selected">
                  <div class="list-card-row">
                    <strong>Chỉ định &amp; kết quả xét nghiệm</strong>
                    <span class="badge badge-primary">Chưa đọc ("0")</span>
                  </div>
                  <div class="muted">16/12/2026 10:15 · Hồ sơ HS-01 có cập nhật mới.</div>
                </article>
                <article class="list-card">
                  <div class="list-card-row">
                    <strong>Toa thuốc mới</strong>
                    <span class="badge badge-neutral">Đã đọc ("1")</span>
                  </div>
                  <div class="muted">16/12/2026 09:45 · Hồ sơ HS-01 có cập nhật mới.</div>
                </article>
              </div>
              <div class="pagination">
                <span>Trang 1 / 1 · Tổng 2 thông báo</span>
                <div class="pagination-controls">
                  <button type="button" class="btn btn-outline btn-sm" disabled>Trước</button>
                  <button type="button" class="btn btn-outline btn-sm" disabled>Sau</button>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Chi tiết thông báo đã chọn</h3>
                <span class="badge badge-primary">Chưa đọc</span>
              </div>
              <p>Loại thông báo: <strong>Chỉ định &amp; kết quả xét nghiệm</strong> · Thời điểm: <strong>16/12/2026 10:15</strong>.</p>
              <p class="muted">Nội dung chi tiết lâm sàng chỉ được tải sau khi mở hồ sơ đích HS-01 và vượt qua kiểm tra quyền trên server.</p>
              <div class="form-actions">
                <button type="button" class="btn btn-danger-soft btn-sm" data-open-overlay="delete-noti">Xóa thông báo</button>
                <button type="button" class="btn btn-outline btn-sm">Đánh dấu đã đọc</button>
                <button type="button" class="btn btn-primary btn-sm">Mở hồ sơ HS-01</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderGroup10() {
    return `
      <div class="annotation-box">
        <h2 class="annotation-title">Nhóm 10 · Mẫu phiếu (11 thao tác · A4) · Điểm chốt triển khai</h2>
        <ul class="annotation-list">
          <li><strong>Cây 4 tầng:</strong> Desktop hiển thị cây <strong>Mẫu → Phần → Câu hỏi</strong> cạnh biểu mẫu chỉnh sửa và nút <strong>Xem trước</strong>. Mobile đi từng cấp với <strong>Về phần / Về mẫu / Về danh sách mẫu</strong>.</li>
          <li><strong>Mẫu đã dùng (<code>1010</code>):</strong> Cho phép sửa metadata (tên, mô tả, trạng thái hoạt động) theo handler, nhưng khóa sửa/xóa phần và câu hỏi; hướng QT bấm <strong>Sao chép thành mã mới</strong> (<code>MAU-A</code> → <code>MAU-B</code>) kèm ánh xạ lại <code>parent_question_id</code> sang ID mới.</li>
          <li><strong>Xem trước (Preview):</strong> Đổi vai trò nhập (BN/BS), thử đáp án cha ẩn/hiện câu con, kiểm tra vòng lặp/tham chiếu lỗi; nút <strong>Về chỉnh sửa</strong> giữ nguyên phần/câu và vai trò đang chọn.</li>
        </ul>
      </div>

      <section class="mock-frame" aria-label="Màn hình Quản trị Mẫu phiếu">
        <div class="mock-frame-bar">
          <div class="mock-frame-title">
            <span class="badge badge-primary">Danh sách + Cây Editor + Xem trước</span>
            <span>Quản trị Mẫu phiếu (QT Mai)</span>
          </div>
          <div class="page-actions">
            <button type="button" class="btn btn-outline btn-sm" data-open-overlay="template-preview">Lớp phủ: Xem trước mẫu</button>
            <button type="button" class="btn btn-primary btn-sm" data-open-overlay="template-clone">Sao chép thành mã mới</button>
          </div>
        </div>
        <div class="mock-frame-body">
          <div class="inline-notice notice-warning">
            <strong>Mẫu <code class="mono">MAU-A</code> đã được sử dụng trong hồ sơ bệnh án (mã 1010).</strong>
            <span>Chỉ được sửa thông tin chung (tên, mô tả, bật/tắt hoạt động). Để thay đổi phần hoặc câu hỏi, dùng <strong>Sao chép thành mã mới</strong>.</span>
          </div>

          <div class="split-grid">
            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Cây mẫu: MAU-DA-LIEU (chưa khóa)</h3>
                <button type="button" class="btn btn-outline btn-sm">+ Thêm phần</button>
              </div>
              <div class="tree-list">
                <div class="tree-node active">
                  <div><strong>MAU-DA-LIEU · Phiếu khám Da liễu mẫu</strong><div class="muted">Phiên bản 1.0 · Đang hoạt động</div></div>
                  <span class="badge badge-success">Hoạt động</span>
                </div>
                <div class="tree-node indent-1">
                  <div><strong>Phần 1 · Triệu chứng hiện tại</strong><div class="muted">Vai trò nhập: Bệnh nhân (patient) · Thứ tự 1</div></div>
                  <span class="badge badge-info">2 câu hỏi</span>
                </div>
                <div class="tree-node indent-2 active">
                  <div><strong>Q1.1 · Mô tả vùng da xuất hiện</strong><div class="muted">Kiểu: text · Phụ thuộc Q1 = "Có" · Cho phép ảnh</div></div>
                  <span class="badge badge-primary">Nhánh con</span>
                </div>
                <div class="tree-node indent-1">
                  <div><strong>Phần 2 · Đánh giá lâm sàng</strong><div class="muted">Vai trò nhập: Bác sĩ (doctor) · Thứ tự 2</div></div>
                  <span class="badge badge-info">1 câu hỏi</span>
                </div>
              </div>
            </div>

            <div class="card">
              <div class="card-header">
                <h3 class="card-title">Chỉnh sửa câu hỏi: Q1.1</h3>
                <button type="button" class="btn btn-outline btn-sm" data-open-overlay="template-preview">Xem trước</button>
              </div>
              <div class="form-stack">
                <div class="two-col-grid">
                  <div class="field">
                    <label for="g10-code">Mã câu hỏi <span class="req-mark">*</span></label>
                    <input id="g10-code" type="text" value="Q1_1_REGION" />
                  </div>
                  <div class="field">
                    <label for="g10-type">Kiểu câu hỏi (đổi kiểu qua câu mới)</label>
                    <select id="g10-type" disabled>
                      <option selected>Văn bản (text)</option>
                    </select>
                  </div>
                </div>
                <div class="field">
                  <label for="g10-label">Nội dung câu hỏi <span class="req-mark">*</span></label>
                  <input id="g10-label" type="text" value="Mô tả vùng da xuất hiện sẩn phù" />
                </div>
                <div class="two-col-grid">
                  <div class="field">
                    <label for="g10-parent">Câu hỏi cha (parent_question_id)</label>
                    <select id="g10-parent">
                      <option value="q1" selected>Q1 · Có xuất hiện mảng sẩn phù?</option>
                    </select>
                  </div>
                  <div class="field">
                    <label for="g10-showif">Hiển thị khi đáp án cha bằng</label>
                    <input id="g10-showif" type="text" value="Có" />
                  </div>
                </div>
                <div class="form-actions">
                  <button type="button" class="btn btn-danger-soft btn-sm">Xóa câu hỏi</button>
                  <button type="button" class="btn btn-primary btn-sm">Lưu câu hỏi</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderStatePreview(stateId) {
    switch (stateId) {
      case 'loading':
        return `
          <div class="skeleton-box" aria-busy="true" aria-label="Đang tải danh sách hàng đợi khám">
            <div class="skeleton-line" style="width: 38%;"></div>
            <div class="skeleton-line" style="width: 100%; height: 34px;"></div>
            <div class="skeleton-line" style="width: 96%; height: 34px;"></div>
            <div class="skeleton-line" style="width: 88%; height: 34px;"></div>
            <span class="muted">Trình đọc màn hình nhận thông báo polite: "Đang tải danh sách hàng đợi khám..."</span>
          </div>
        `;
      case 'empty':
        return `
          <div class="empty-state">
            <strong>Không tìm thấy bệnh nhân khớp với "Nguyễn Không Có".</strong>
            <span class="muted">Kiểm tra lại từ khóa/bộ lọc hoặc tạo hồ sơ bệnh nhân mới.</span>
            <button type="button" class="btn btn-primary btn-sm">Tạo bệnh nhân</button>
          </div>
        `;
      case 'offline':
        return `
          <div class="inline-notice notice-danger" role="alert">
            <strong>Mất kết nối mạng khi đang lưu phiếu khám.</strong>
            <span>Dữ liệu bạn đã nhập vẫn được giữ trong bộ nhớ. Vui lòng kiểm tra kết nối và đối chiếu xem hồ sơ đã được tạo chưa trước khi bấm gửi lại.</span>
            <div class="page-actions" style="margin-top: 6px;">
              <button type="button" class="btn btn-outline btn-sm">Đối chiếu danh sách</button>
              <button type="button" class="btn btn-primary btn-sm">Thử lại</button>
            </div>
          </div>
        `;
      case 'forbidden':
        return `
          <div class="inline-notice notice-danger" role="alert">
            <strong>Bạn không có quyền truy cập tài nguyên này (mã 1009).</strong>
            <span>Hồ sơ <code>HS-06</code> nằm ngoài phạm vi phân công của tài khoản hiện tại. Chi tiết lâm sàng đã được ẩn.</span>
            <div class="page-actions" style="margin-top: 6px;">
              <button type="button" class="btn btn-primary btn-sm">Quay lại Hàng đợi khám</button>
            </div>
          </div>
        `;
      case 'expired':
        return `
          <div class="inline-notice notice-warning" role="alert">
            <strong>Phiên đăng nhập đã hết hạn (mã 9998).</strong>
            <span>Lượt làm mới token nền không thành công. Dữ liệu phiên cục bộ đã được dọn sạch; vui lòng đăng nhập lại và đối chiếu lại thao tác ghi gần nhất.</span>
            <div class="page-actions" style="margin-top: 6px;">
              <button type="button" class="btn btn-primary btn-sm">Đăng nhập lại</button>
            </div>
          </div>
        `;
      case 'submitting':
        return `
          <div class="card-subtle">
            <div class="list-card-row">
              <span><strong>Đang gửi toa thuốc cho HS-01...</strong> (chặn gửi lần hai, giữ tham chiếu nút sau await)</span>
              <button type="button" class="btn btn-primary btn-sm" disabled aria-disabled="true">Đang gửi...</button>
            </div>
          </div>
        `;
      case 'success':
        return `
          <div class="inline-notice notice-success" role="status">
            <strong>Đã tạo hồ sơ HS-01 thành công (mã 1000).</strong>
            <span>Trạng thái hiện tại: <strong>Chờ tiếp nhận</strong>. Lịch sử điều hướng đã loại bước gửi để nút Back không gửi lại phiếu.</span>
          </div>
        `;
      case 'image-partial':
        return `
          <div class="card-subtle">
            <div class="list-card-row" style="margin-bottom: 6px;">
              <span>Ảnh 1 (<code>att_mock_01</code>)</span>
              <span class="badge badge-success">Đã gắn vào câu trả lời</span>
            </div>
            <div class="list-card-row" style="margin-bottom: 8px;">
              <span>Ảnh 2 (<code>att_mock_02</code>)</span>
              <span><span class="badge badge-info">Đã tải lên</span> <span class="badge badge-danger">Gắn lỗi</span></span>
            </div>
            <button type="button" class="btn btn-primary btn-sm">Đọc lại liên kết &amp; Thử gắn lại phần thiếu</button>
          </div>
        `;
      case 'uas7-missing':
        return `
          <div class="card-subtle">
            <div class="list-card-row" style="margin-bottom: 6px;">
              <strong>12 điểm · 4/7 ngày đã ghi</strong>
              <span class="badge badge-warning">Tuần chưa đủ dữ liệu</span>
            </div>
            <div class="muted">3 ngày thiếu hiển thị nhãn <strong>Chưa ghi</strong> với khung nét đứt màu hổ phách, không quy đổi thành 0 điểm.</div>
          </div>
        `;
      case 'template-used':
        return `
          <div class="inline-notice notice-warning">
            <strong>Mẫu MAU-A đã được sử dụng (mã 1010) — khóa sửa cấu trúc phần &amp; câu hỏi.</strong>
            <span>Bạn vẫn có thể cập nhật tên/mô tả/trạng thái hoạt động hoặc sao chép sang mã mới để chỉnh sửa câu hỏi.</span>
            <div class="page-actions" style="margin-top: 6px;">
              <button type="button" class="btn btn-primary btn-sm">Sao chép thành mã mới</button>
            </div>
          </div>
        `;
      case 'accept-conflict':
        return `
          <div class="inline-notice notice-danger" role="alert">
            <strong>Hồ sơ HS-01 đã được BS Minh tiếp nhận trước đó (mã 1010).</strong>
            <span>Hệ thống đã tự tải lại chi tiết và hàng đợi. Trạng thái mới: <strong>Đang khám · BS Minh</strong>. Các nút Kê toa, Chỉ định và Hoàn tất đã bị khóa cho BS Vy.</span>
          </div>
        `;
      default:
        return '';
    }
  }

  const OVERLAYS = {
    'logout-confirm': {
      title: 'Xác nhận đăng xuất',
      body: '<p>Bạn có chắc muốn kết thúc phiên đăng nhập hiện tại? Hệ thống sẽ thu hồi token của phiên này và dọn sạch toàn bộ dữ liệu tạm/ảnh trong bộ nhớ trình duyệt.</p>',
      confirmLabel: 'Đăng xuất',
      confirmClass: 'btn-danger'
    },
    'unsaved-guard': {
      title: 'Rời khỏi biểu mẫu chưa lưu?',
      body: '<p>Bạn có thay đổi chưa được lưu trên biểu mẫu hiện tại. Nếu rời đi ngay, các thay đổi vừa nhập sẽ không được ghi lại.</p>',
      cancelLabel: 'Tiếp tục chỉnh sửa',
      confirmLabel: 'Bỏ thay đổi',
      confirmClass: 'btn-danger'
    },
    'revoke-perm': {
      title: 'Xác nhận thu hồi quyền',
      body: '<p>Bạn sắp thu hồi quyền <strong><code>accept_medical_record</code></strong> khỏi vai trò <strong>Bác sĩ</strong>.</p><p class="muted"><strong>Tác động:</strong> Tất cả người dùng thuộc vai trò Bác sĩ sẽ không còn thực hiện được thao tác tiếp nhận hồ sơ chờ khám sau khi quyền được cập nhật.</p>',
      confirmLabel: 'Thu hồi quyền',
      confirmClass: 'btn-danger'
    },
    'deactivate-user': {
      title: 'Ngừng hoạt động tài khoản',
      body: '<p>Tài khoản đích: <strong>BS Minh</strong> · Vai trò: <strong>Bác sĩ</strong>.</p><p class="muted">Tài khoản sẽ bị khóa đăng nhập cho đến khi quản trị kích hoạt lại. Các hồ sơ y tế cũ vẫn được lưu trữ nguyên vẹn.</p>',
      confirmLabel: 'Xác nhận ngừng hoạt động',
      confirmClass: 'btn-danger'
    },
    'delete-branch-blocked': {
      title: 'Không thể xóa Chi nhánh Mẫu (còn phụ thuộc)',
      body: '<div class="inline-notice notice-danger"><strong>Bị chặn bởi ràng buộc dữ liệu (mã 1009/1010).</strong><span>Chi nhánh Mẫu hiện còn 2 Khoa trực thuộc và 3 nhân sự đang được phân công. Vui lòng điều chuyển nhân sự và xóa các cấp con trước.</span></div>',
      confirmLabel: 'Đã hiểu',
      confirmClass: 'btn-primary',
      singleAction: true
    },
    'mobile-filter-sheet': {
      title: 'Bộ lọc Hàng đợi khám',
      body: `
        <div class="form-stack">
          <div class="field">
            <label for="sheet-status">Trạng thái hồ sơ</label>
            <select id="sheet-status">
              <option value="active">Đang mở (loại Đã hủy)</option>
              <option value="pending" selected>Chờ tiếp nhận</option>
              <option value="in_progress">Đang khám</option>
              <option value="completed">Đã hoàn tất</option>
            </select>
          </div>
          <div class="field">
            <label for="sheet-scope">Phạm vi bệnh nhân</label>
            <input id="sheet-scope" type="text" value="Tất cả bệnh nhân trong phạm vi" />
          </div>
        </div>
      `,
      cancelLabel: 'Xóa bộ lọc',
      confirmLabel: 'Áp dụng',
      confirmClass: 'btn-primary'
    },
    'complete-record': {
      title: 'Hoàn tất hồ sơ HS-01',
      body: `
        <div class="form-stack">
          <p class="muted">Sau khi hoàn tất, hồ sơ <strong>HS-01</strong> sẽ chuyển trạng thái <strong>Đã hoàn tất</strong> và khóa toàn bộ thao tác chỉnh sửa câu trả lời, kê toa, chỉ định và ghi UAS7/tổn thương.</p>
          <div class="field">
            <label for="complete-guide">Hướng dẫn sau khám (mẫu kiểm thử) <span class="req-mark">*</span></label>
            <textarea id="complete-guide">Theo dõi lịch tái khám giả lập và xem lại kết quả trên mục Hồ sơ của tôi (không phải khuyến nghị y khoa thật).</textarea>
          </div>
        </div>
      `,
      confirmLabel: 'Xác nhận hoàn tất',
      confirmClass: 'btn-primary'
    },
    'uas7-duplicate': {
      title: 'Ngày chấm điểm đã tồn tại (mã 1010)',
      body: '<div class="inline-notice notice-danger"><strong>Ngày 16/12/2026 đã được ghi điểm trước đó.</strong><span>Hệ thống đã tự động tải lại lịch sử UAS7 mới nhất và giữ nguyên cảnh báo này để bạn đối chiếu.</span></div>',
      confirmLabel: 'Đóng',
      confirmClass: 'btn-primary',
      singleAction: true
    },
    'rx-review-modal': {
      title: 'Xem lại trước khi gửi (Toa thuốc & Chỉ định mẫu)',
      body: `
        <p><strong>Bệnh nhân:</strong> Nguyễn Mẫu An · <strong>Hồ sơ:</strong> HS-01 · <strong>Bác sĩ:</strong> BS Minh</p>
        <div class="card-subtle">
          <div>1. <strong>Thuốc mẫu kiểm thử A</strong> — 1 đơn vị mẫu · 1 lần/ngày · 7 ngày</div>
          <div class="muted">Ghi chú: Dữ liệu kiểm thử giao diện, không phải kê đơn y khoa thật.</div>
        </div>
        <p class="muted">Bấm <strong>Quay lại chỉnh sửa</strong> sẽ giữ nguyên toàn bộ các dòng và ghi chú đã nhập.</p>
      `,
      cancelLabel: 'Quay lại chỉnh sửa',
      confirmLabel: 'Gửi xác nhận',
      confirmClass: 'btn-primary'
    },
    'image-viewer': {
      title: 'Trình xem ảnh xác thực · cang-tay-trai-01.png',
      body: `
        <div style="background:#0f172a; color:#f8fafc; border-radius:8px; padding:36px 16px; text-align:center;">
          <strong>[Khung ảnh nhị phân nạp qua GET /api/image-attachments/view/:id]</strong>
          <div style="font-size:12px; color:#cbd5e1; margin-top:6px;">Blob URL tạm thời sẽ được thu hồi (revokeObjectURL) ngay khi bấm "Đóng ảnh" hoặc đăng xuất.</div>
        </div>
        <p class="muted">Đóng hộp thoại bằng nút <strong>Đóng ảnh</strong> hoặc phím <code>Escape</code> sẽ trả focus về đúng nút thumbnail đã mở.</p>
      `,
      confirmLabel: 'Đóng ảnh',
      confirmClass: 'btn-primary',
      singleAction: true,
      large: true
    },
    'detach-vs-delete': {
      title: 'Phân biệt Gỡ ảnh khỏi câu trả lời vs Xóa tệp ảnh',
      body: `
        <div class="inline-notice notice-info">
          <strong>Gỡ ảnh khỏi câu trả lời (<code>DELETE /api/answer-images/:id</code>):</strong>
          <span>Chỉ ngắt liên kết với câu trả lời hiện tại; tệp ảnh gốc <strong>vẫn được giữ lại trong Thư viện ảnh</strong>.</span>
        </div>
        <div class="inline-notice notice-danger">
          <strong>Xóa tệp ảnh (<code>DELETE /api/image-attachments/:id</code>):</strong>
          <span>Xóa vĩnh viễn tệp khỏi Thư viện ảnh nếu tệp không còn liên kết chặn xóa.</span>
        </div>
      `,
      confirmLabel: 'Xác nhận gỡ khỏi câu trả lời',
      confirmClass: 'btn-danger'
    },
    'delete-episode': {
      title: 'Xác nhận xóa Đợt tổn thương',
      body: '<p>Bạn sắp xóa <strong>Đợt A (mẫu)</strong> thuộc hồ sơ <strong>HS-01</strong>.</p><p class="muted"><strong>Hậu quả:</strong> Tất cả vị trí cơ thể (2 vị trí) và mục ảnh trong dòng thời gian của đợt này sẽ bị gỡ bỏ khỏi quá trình theo dõi.</p>',
      confirmLabel: 'Xóa đợt tổn thương',
      confirmClass: 'btn-danger'
    },
    'delete-noti': {
      title: 'Xác nhận xóa thông báo',
      body: '<p>Xóa thông báo <strong>Chỉ định &amp; kết quả xét nghiệm</strong> (16/12/2026 10:15) khỏi hộp thư của bạn? Thao tác này không ảnh hưởng đến hồ sơ HS-01.</p>',
      confirmLabel: 'Xóa thông báo',
      confirmClass: 'btn-danger'
    },
    'push-preview': {
      title: 'Bản xem trước Push trên màn hình khóa (Riêng tư)',
      body: `
        <div class="card-subtle" style="border-left: 4px solid var(--color-primary);">
          <strong>DrMayDay · Vừa xong</strong>
          <div>Bạn có thông báo mới. Mở ứng dụng để xem chi tiết.</div>
        </div>
        <p class="muted">Không hiển thị tên bệnh nhân, mã bệnh lý, kết quả xét nghiệm hay tên thuốc trên thông báo đẩy công khai.</p>
      `,
      confirmLabel: 'Đóng',
      confirmClass: 'btn-primary',
      singleAction: true
    },
    'template-preview': {
      title: 'Xem trước Mẫu phiếu · MAU-DA-LIEU',
      body: `
        <div class="form-stack">
          <div class="field">
            <label for="prev-role">Thử góc nhìn vai trò nhập</label>
            <select id="prev-role">
              <option value="patient" selected>Bệnh nhân (chỉ hiện Phần 1)</option>
              <option value="doctor">Bác sĩ (hiện Phần 1 &amp; Phần 2)</option>
            </select>
          </div>
          <div class="inline-notice notice-success">
            <strong>Kiểm tra cấu trúc hợp lệ:</strong> Thứ tự phần/câu hợp lệ, không phát hiện tham chiếu lỗi hoặc vòng lặp cha–con.
          </div>
        </div>
      `,
      confirmLabel: 'Về chỉnh sửa',
      confirmClass: 'btn-primary',
      singleAction: true,
      large: true
    },
    'template-clone': {
      title: 'Sao chép mẫu MAU-A thành mã mới',
      body: `
        <div class="form-stack">
          <p class="muted">Bản sao sẽ tạo mẫu mới, sao chép từng phần/câu hỏi và tự ánh xạ <code>parent_question_id</code> sang ID mới của bản sao.</p>
          <div class="field">
            <label for="clone-code">Mã mẫu mới (<code>code_template</code>) <span class="req-mark">*</span></label>
            <input id="clone-code" type="text" value="MAU-B" />
          </div>
        </div>
      `,
      confirmLabel: 'Tạo bản sao & Mở trình sửa',
      confirmClass: 'btn-primary'
    }
  };

  const GROUP_RENDERERS = {
    'group-1': renderGroup1,
    'group-2': renderGroup2,
    'group-3': renderGroup3,
    'group-4': renderGroup4,
    'group-5': renderGroup5,
    'group-6': renderGroup6,
    'group-7': renderGroup7,
    'group-8': renderGroup8,
    'group-9': renderGroup9,
    'group-10': renderGroup10
  };

  global.DRMAYDAY_SCREENS = {
    GROUP_RENDERERS: GROUP_RENDERERS,
    renderStatePreview: renderStatePreview,
    OVERLAYS: OVERLAYS
  };
})(window);
