import {
  apiRequest,
  setSessionId,
  escapeHtml,
  formatTime,
  showToast,
  confirmDialog,
} from '../api.js';
import {
  appState,
  navigate,
  goBackToOrigin,
  getDefaultHomeForRole,
  setDirtyGuard,
  clearDirtyGuard,
  focusHeadingOrMain,
} from '../router.js';

let authBannerMessage = '';
let forgotFlowState = { step: 1, phone: '' };

export function setAuthBanner(msg) {
  authBannerMessage = msg;
}

export async function renderLoginView(root, onAuthSuccess) {
  clearDirtyGuard();
  const metaRes = await apiRequest('/api/proto/meta');
  const demoAccounts = metaRes.ok ? metaRes.data.demoAccounts : [];

  const banner = authBannerMessage;
  authBannerMessage = '';

  root.innerHTML = `
    <div class="auth-wrapper">
      <div class="auth-card">
        <div class="card-header">
          <div>
            <h1 class="page-title">Đăng nhập DrMayDay</h1>
            <p class="page-subtitle">Prototype tương tác · Dữ liệu giả lập (không dùng thông tin thật)</p>
          </div>
          <span class="badge badge-warn">Fixture</span>
        </div>

        ${banner ? `<div class="inline-notice notice-success" role="status">${escapeHtml(banner)}</div>` : ''}
        <div id="login-error" class="inline-notice notice-danger" role="alert" hidden></div>

        <form id="login-form" class="form-stack" novalidate>
          <div class="field">
            <label for="login-phone">Số điện thoại</label>
            <input id="login-phone" name="phone" type="tel" autocomplete="username" placeholder="VD: 0900000123" required />
          </div>

          <div class="field">
            <label for="login-password">Mật khẩu</label>
            <div class="password-row">
              <input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu mẫu (demo)" required />
              <button type="button" id="btn-toggle-pwd" class="btn btn-outline btn-sm" aria-pressed="false">Hiện</button>
            </div>
          </div>

          <div class="form-actions">
            <button type="submit" id="btn-login-submit" class="btn btn-primary btn-block">Đăng nhập</button>
          </div>
        </form>

        <div style="display:flex; justify-content:space-between; gap:10px; margin-top:14px; flex-wrap:wrap;">
          <button type="button" id="btn-go-signup" class="btn btn-ghost btn-sm">Đăng ký (Bệnh nhân)</button>
          <button type="button" id="btn-go-forgot" class="btn btn-ghost btn-sm">Quên mật khẩu</button>
        </div>

        <hr style="border:none; border-top:1px solid var(--border); margin:16px 0;" />

        <div>
          <div class="field-label">Chọn nhanh tài khoản diễn tập (mật khẩu: <code>demo</code>)</div>
          <p class="muted" style="margin:4px 0 8px;">Mỗi tab hoặc cửa sổ trình duyệt giữ một phiên đăng nhập độc lập.</p>
          <div class="demo-chips">
            ${demoAccounts
              .map(
                (acc) => `
              <button type="button" class="btn btn-outline btn-sm" data-quick-phone="${escapeHtml(acc.phone)}" data-quick-role="${escapeHtml(acc.role)}">
                ${escapeHtml(acc.name)} · ${escapeHtml(acc.roleLabel)}
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      </div>
    </div>
  `;

  focusHeadingOrMain();

  const phoneInput = root.querySelector('#login-phone');
  const pwdInput = root.querySelector('#login-password');
  const errBox = root.querySelector('#login-error');

  root.querySelector('#btn-toggle-pwd').addEventListener('click', (e) => {
    const isPwd = pwdInput.type === 'password';
    pwdInput.type = isPwd ? 'text' : 'password';
    e.currentTarget.textContent = isPwd ? 'Ẩn' : 'Hiện';
    e.currentTarget.setAttribute('aria-pressed', String(isPwd));
  });

  root.querySelectorAll('[data-quick-phone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      phoneInput.value = btn.dataset.quickPhone;
      pwdInput.value = 'demo';
      errBox.hidden = true;
      pwdInput.focus();
    });
  });

  root.querySelector('#btn-go-signup').addEventListener('click', () => navigate('/signup'));
  root.querySelector('#btn-go-forgot').addEventListener('click', () => {
    forgotFlowState = { step: 1, phone: '' };
    navigate('/forgot-password');
  });

  root.querySelector('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = root.querySelector('#btn-login-submit');
    submitBtn.disabled = true;
    errBox.hidden = true;

    const res = await apiRequest('/api/proto/auth/login', {
      method: 'POST',
      body: { phone: phoneInput.value.trim(), password: pwdInput.value },
    });

    submitBtn.disabled = false;
    if (!res.ok) {
      errBox.textContent = res.message || 'Đăng nhập thất bại';
      errBox.hidden = false;
      phoneInput.focus();
      return;
    }

    setSessionId(res.data.sessionId);
    appState.user = res.data.user;
    await onAuthSuccess();

    const target = appState.postLoginRedirect || getDefaultHomeForRole(appState.user.role);
    appState.postLoginRedirect = null;
    await navigate(target, { replace: true, skipDirtyCheck: true });
  });
}

export async function renderSignupView(root) {
  let dirty = false;
  setDirtyGuard(() => dirty);

  root.innerHTML = `
    <div class="auth-wrapper">
      <div class="auth-card">
        <div class="card-header">
          <div>
            <h1 class="page-title">Đăng ký tài khoản Bệnh nhân</h1>
            <p class="page-subtitle">Dữ liệu giả lập cho kịch bản diễn tập</p>
          </div>
        </div>
        <div id="signup-error" class="inline-notice notice-danger" role="alert" hidden></div>
        <form id="signup-form" class="form-stack" novalidate>
          <div class="field">
            <label for="su-name">Họ tên *</label>
            <input id="su-name" type="text" placeholder="VD: Lê Mẫu Cúc" required />
          </div>
          <div class="field">
            <label for="su-phone">Số điện thoại *</label>
            <input id="su-phone" type="tel" placeholder="VD: 0900009999" required />
          </div>
          <div class="two-col-grid">
            <div class="field">
              <label for="su-gender">Giới tính</label>
              <select id="su-gender">
                <option value="Nữ">Nữ</option>
                <option value="Nam">Nam</option>
                <option value="Khác">Khác</option>
              </select>
            </div>
            <div class="field">
              <label for="su-year">Năm sinh</label>
              <input id="su-year" type="number" value="1995" min="1920" max="2025" />
            </div>
          </div>
          <div class="field">
            <label for="su-pwd">Mật khẩu *</label>
            <input id="su-pwd" type="password" placeholder="Tối thiểu 4 ký tự" required />
          </div>
          <div class="form-actions">
            <button type="button" id="btn-back-login" class="btn btn-outline">Về đăng nhập</button>
            <button type="submit" id="btn-signup-submit" class="btn btn-primary">Đăng ký</button>
          </div>
        </form>
      </div>
    </div>
  `;

  focusHeadingOrMain();
  const form = root.querySelector('#signup-form');
  form.addEventListener('input', () => { dirty = true; });
  root.querySelector('#btn-back-login').addEventListener('click', () => navigate('/login'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = root.querySelector('#signup-error');
    const btn = root.querySelector('#btn-signup-submit');
    errBox.hidden = true;
    btn.disabled = true;

    const res = await apiRequest('/api/proto/auth/signup', {
      method: 'POST',
      body: {
        name: root.querySelector('#su-name').value.trim(),
        phone: root.querySelector('#su-phone').value.trim(),
        gender: root.querySelector('#su-gender').value,
        birthYear: Number(root.querySelector('#su-year').value),
        password: root.querySelector('#su-pwd').value,
      },
    });

    btn.disabled = false;
    if (!res.ok) {
      errBox.textContent = res.message;
      errBox.hidden = false;
      return;
    }

    dirty = false;
    clearDirtyGuard();
    setAuthBanner('Đăng ký thành công. Bạn có thể đăng nhập bằng tài khoản vừa tạo.');
    await navigate('/login', { replace: true, skipDirtyCheck: true });
  });
}

export async function renderForgotPasswordView(root) {
  let dirty = false;
  setDirtyGuard(() => dirty);

  const renderStep = () => {
    if (forgotFlowState.step === 1) {
      root.innerHTML = `
        <div class="auth-wrapper">
          <div class="auth-card">
            <h1 class="page-title">Khôi phục mật khẩu</h1>
            <p class="page-subtitle">Nhập số điện thoại tài khoản mẫu để nhận OTP giả lập (<code>123456</code>).</p>
            <div id="fp-error" class="inline-notice notice-danger" role="alert" hidden></div>
            <form id="fp-step1-form" class="form-stack" novalidate style="margin-top:12px;">
              <div class="field">
                <label for="fp-phone">Số điện thoại *</label>
                <input id="fp-phone" type="tel" value="${escapeHtml(forgotFlowState.phone)}" placeholder="VD: 0900000123" required />
              </div>
              <div class="form-actions">
                <button type="button" id="btn-fp-login" class="btn btn-outline">Về đăng nhập</button>
                <button type="submit" id="btn-fp-send" class="btn btn-primary">Gửi mã</button>
              </div>
            </form>
          </div>
        </div>
      `;
      focusHeadingOrMain();
      const phoneEl = root.querySelector('#fp-phone');
      phoneEl.addEventListener('input', () => { dirty = true; });
      root.querySelector('#btn-fp-login').addEventListener('click', () => navigate('/login'));
      root.querySelector('#fp-step1-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#fp-error');
        err.hidden = true;
        const res = await apiRequest('/api/proto/auth/forgot-password', {
          method: 'POST',
          body: { phone: phoneEl.value.trim() },
        });
        if (!res.ok) {
          err.textContent = res.message;
          err.hidden = false;
          return;
        }
        forgotFlowState = { step: 2, phone: phoneEl.value.trim() };
        dirty = false;
        showToast('Đã gửi OTP mẫu (123456; nhập 000000 để thử mã hết hạn 9993)', 'success');
        renderStep();
      });
    } else {
      root.innerHTML = `
        <div class="auth-wrapper">
          <div class="auth-card">
            <h1 class="page-title">Nhập OTP &amp; Mật khẩu mới</h1>
            <p class="page-subtitle">Số điện thoại: <strong>${escapeHtml(forgotFlowState.phone)}</strong> · Mã mẫu: <code>123456</code> (<code>000000</code> để thử <code>9993</code>)</p>
            <div id="fp2-status" class="inline-notice notice-success" role="status" hidden></div>
            <div id="fp2-error" class="inline-notice notice-danger" role="alert" hidden></div>
            <form id="fp-step2-form" class="form-stack" novalidate style="margin-top:12px;">
              <div class="field">
                <label for="fp-otp">Mã OTP (6 số) *</label>
                <input id="fp-otp" type="text" inputmode="numeric" maxlength="6" placeholder="123456" required />
              </div>
              <div class="field">
                <label for="fp-newpwd">Mật khẩu mới *</label>
                <input id="fp-newpwd" type="password" required />
              </div>
              <div class="field">
                <label for="fp-confirm">Xác nhận mật khẩu mới *</label>
                <input id="fp-confirm" type="password" required />
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" id="btn-fp-resend" class="btn btn-ghost btn-sm">Gửi lại mã</button>
                <button type="button" id="btn-fp-change-phone" class="btn btn-ghost btn-sm">Đổi số điện thoại</button>
              </div>
              <div class="form-actions">
                <button type="button" id="btn-fp-login2" class="btn btn-outline">Về đăng nhập</button>
                <button type="submit" id="btn-fp-reset" class="btn btn-primary">Đặt lại mật khẩu</button>
              </div>
            </form>
          </div>
        </div>
      `;
      focusHeadingOrMain();
      const otpEl = root.querySelector('#fp-otp');
      const pwdEl = root.querySelector('#fp-newpwd');
      const confEl = root.querySelector('#fp-confirm');
      const err = root.querySelector('#fp2-error');
      root.querySelector('#fp-step2-form').addEventListener('input', () => { dirty = true; });
      root.querySelector('#btn-fp-login2').addEventListener('click', () => navigate('/login'));
      root.querySelector('#btn-fp-change-phone').addEventListener('click', () => {
        forgotFlowState.step = 1;
        dirty = false;
        renderStep();
      });
      root.querySelector('#btn-fp-resend').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        const statusEl = root.querySelector('#fp2-status');
        btn.disabled = true;
        otpEl.value = '';
        err.hidden = true;
        statusEl.hidden = true;
        const res = await apiRequest('/api/proto/auth/forgot-password', {
          method: 'POST',
          body: { phone: forgotFlowState.phone },
        });
        btn.disabled = false;
        if (res.ok) {
          statusEl.textContent = 'Đã gửi lại mã OTP mẫu mới (123456). Vui lòng nhập mã để đặt lại mật khẩu.';
          statusEl.hidden = false;
          showToast('Đã gửi lại mã OTP mẫu (123456)', 'success');
        } else {
          err.textContent = res.message;
          err.hidden = false;
        }
        otpEl.focus();
      });
      root.querySelector('#fp-step2-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        err.hidden = true;
        if (pwdEl.value !== confEl.value) {
          err.textContent = 'Mật khẩu xác nhận không khớp';
          err.hidden = false;
          confEl.focus();
          return;
        }
        const res = await apiRequest('/api/proto/auth/reset-password', {
          method: 'POST',
          body: { phone: forgotFlowState.phone, otp: otpEl.value.trim(), newPassword: pwdEl.value },
        });
        if (!res.ok) {
          err.textContent = res.message;
          err.hidden = false;
          otpEl.value = '';
          otpEl.focus();
          return;
        }
        dirty = false;
        clearDirtyGuard();
        setAuthBanner('Đã đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.');
        await navigate('/login', { replace: true, skipDirtyCheck: true });
      });
    }
  };

  renderStep();
}

export async function renderProfileView(root, onUserUpdated) {
  clearDirtyGuard();
  let mode = 'view'; // view | edit | password
  let dirty = false;

  const render = () => {
    const u = appState.user;
    setDirtyGuard(() => mode !== 'view' && dirty);

    if (mode === 'view') {
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-profile-back" class="btn btn-outline btn-sm">← Quay lại</button>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Hồ sơ cá nhân</h1>
            <p class="page-subtitle">Thông tin tài khoản trong phiên hiện tại</p>
          </div>
          <div class="page-actions">
            <button type="button" id="btn-profile-edit" class="btn btn-primary">Chỉnh sửa</button>
            <button type="button" id="btn-profile-pwd" class="btn btn-outline">Đổi mật khẩu</button>
          </div>
        </div>
        <div class="card">
          <div class="kv-grid">
            <div class="kv-item"><div class="kv-label">Họ tên</div><div class="kv-value">${escapeHtml(u.name)}</div></div>
            <div class="kv-item"><div class="kv-label">Vai trò</div><div class="kv-value">${escapeHtml(u.roleLabel)}</div></div>
            <div class="kv-item"><div class="kv-label">Số điện thoại</div><div class="kv-value">${escapeHtml(u.phone || u.phoneMasked)}</div></div>
            <div class="kv-item"><div class="kv-label">Giới tính</div><div class="kv-value">${escapeHtml(u.gender)}</div></div>
            <div class="kv-item"><div class="kv-label">Năm sinh</div><div class="kv-value">${escapeHtml(u.birthYear)}</div></div>
            ${
              u.assignment
                ? `<div class="kv-item"><div class="kv-label">Phân công cơ sở</div><div class="kv-value">${escapeHtml(
                    [u.assignment.branchName, u.assignment.departmentName, u.assignment.roomName].filter(Boolean).join(' → ') || 'Chưa phân công'
                  )}</div></div>`
                : ''
            }
          </div>
        </div>
      `;
      focusHeadingOrMain();
      root.querySelector('#btn-profile-back').addEventListener('click', () => goBackToOrigin());
      root.querySelector('#btn-profile-edit').addEventListener('click', () => {
        mode = 'edit';
        dirty = false;
        render();
      });
      root.querySelector('#btn-profile-pwd').addEventListener('click', () => {
        mode = 'password';
        dirty = false;
        render();
      });
    } else if (mode === 'edit') {
      root.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Chỉnh sửa hồ sơ cá nhân</h1>
          </div>
        </div>
        <div class="card">
          <div id="prof-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <form id="prof-edit-form" class="form-stack">
            <div class="field">
              <label for="pe-name">Họ tên *</label>
              <input id="pe-name" type="text" value="${escapeHtml(u.name)}" required />
            </div>
            <div class="two-col-grid">
              <div class="field">
                <label for="pe-gender">Giới tính</label>
                <select id="pe-gender">
                  ${['Nữ', 'Nam', 'Khác']
                    .map((g) => `<option value="${g}" ${u.gender === g ? 'selected' : ''}>${g}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label for="pe-year">Năm sinh</label>
                <input id="pe-year" type="number" value="${escapeHtml(u.birthYear)}" />
              </div>
            </div>
            <div class="form-actions">
              <button type="button" id="btn-pe-cancel" class="btn btn-outline">Hủy</button>
              <button type="submit" id="btn-pe-save" class="btn btn-primary">Lưu</button>
            </div>
          </form>
        </div>
      `;
      focusHeadingOrMain();
      const form = root.querySelector('#prof-edit-form');
      form.addEventListener('input', () => { dirty = true; });
      root.querySelector('#btn-pe-cancel').addEventListener('click', async () => {
        if (dirty) {
          const ok = await confirmDialog({
            title: 'Rời khỏi biểu mẫu chưa lưu?',
            message: 'Các chỉnh sửa hồ sơ cá nhân chưa được lưu.',
            confirmLabel: 'Bỏ thay đổi',
            cancelLabel: 'Tiếp tục chỉnh sửa',
            danger: true,
          });
          if (!ok) return;
        }
        mode = 'view';
        dirty = false;
        render();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await apiRequest('/api/proto/profile', {
          method: 'PUT',
          body: {
            name: root.querySelector('#pe-name').value.trim(),
            gender: root.querySelector('#pe-gender').value,
            birthYear: Number(root.querySelector('#pe-year').value),
          },
        });
        if (!res.ok) {
          const err = root.querySelector('#prof-err');
          err.textContent = res.message;
          err.hidden = false;
          return;
        }
        appState.user = res.data.user;
        onUserUpdated();
        showToast('Đã cập nhật hồ sơ cá nhân', 'success');
        mode = 'view';
        dirty = false;
        render();
      });
    } else {
      root.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Đổi mật khẩu</h1>
          </div>
        </div>
        <div class="card">
          <div id="pwd-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <form id="prof-pwd-form" class="form-stack">
            <div class="field">
              <label for="cp-old">Mật khẩu hiện tại *</label>
              <input id="cp-old" type="password" required />
            </div>
            <div class="field">
              <label for="cp-new">Mật khẩu mới *</label>
              <input id="cp-new" type="password" required />
            </div>
            <div class="field">
              <label for="cp-conf">Xác nhận mật khẩu mới *</label>
              <input id="cp-conf" type="password" required />
            </div>
            <div class="form-actions">
              <button type="button" id="btn-cp-cancel" class="btn btn-outline">Hủy</button>
              <button type="submit" class="btn btn-primary">Lưu</button>
            </div>
          </form>
        </div>
      `;
      focusHeadingOrMain();
      const form = root.querySelector('#prof-pwd-form');
      form.addEventListener('input', () => { dirty = true; });
      root.querySelector('#btn-cp-cancel').addEventListener('click', () => {
        mode = 'view';
        dirty = false;
        render();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#pwd-err');
        err.hidden = true;
        const np = root.querySelector('#cp-new').value;
        const cf = root.querySelector('#cp-conf').value;
        if (np !== cf) {
          err.textContent = 'Mật khẩu xác nhận không khớp';
          err.hidden = false;
          return;
        }
        const res = await apiRequest('/api/proto/profile/change-password', {
          method: 'POST',
          body: { oldPassword: root.querySelector('#cp-old').value, newPassword: np },
        });
        if (!res.ok) {
          err.textContent = res.message;
          err.hidden = false;
          return;
        }
        showToast('Đã đổi mật khẩu thành công', 'success');
        mode = 'view';
        dirty = false;
        render();
      });
    }
  };

  render();
}

export async function renderNotificationsView(root, onUnreadChange) {
  clearDirtyGuard();
  const cache = appState.viewCache.notifications;
  let listData = null;

  const load = async () => {
    const res = await apiRequest(`/api/proto/notifications?page=${cache.page}&limit=4`);
    if (!res.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(res.message)}</div>`;
      return;
    }
    listData = res.data;
    cache.page = listData.page;
    appState.unreadCount = listData.unreadCount;
    onUnreadChange();
    if (!cache.selectedId || !listData.items.some((i) => i.id === cache.selectedId)) {
      cache.selectedId = listData.items[0]?.id || null;
    }
    render();
  };

  const render = () => {
    const selected = listData.items.find((i) => i.id === cache.selectedId) || null;
    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Hộp thư thông báo</h1>
          <p class="page-subtitle">Hiển thị nội dung chung; dữ liệu lâm sàng chỉ mở sau kiểm tra quyền.</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-enable-push" class="btn ${listData.pushRegistered ? 'btn-outline' : 'btn-primary'} btn-sm">
            ${listData.pushRegistered ? 'Đã bật thông báo (mẫu)' : 'Bật thông báo'}
          </button>
        </div>
      </div>

      ${
        listData.items.length === 0
          ? `<div class="empty-state">Chưa có thông báo nào trong hộp thư.</div>`
          : `
        <div class="split-grid">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Danh sách (${listData.total}) · Chưa đọc: ${listData.unreadCount}</h2>
            </div>
            <div class="card-list">
              ${listData.items
                .map(
                  (n) => `
                <div class="list-card ${n.id === cache.selectedId ? 'selected' : ''}" data-noti-select="${escapeHtml(n.id)}" tabindex="0" role="button">
                  <div class="list-card-row">
                    <strong>${escapeHtml(n.type)}</strong>
                    <span class="badge ${n.read ? 'badge-draft' : 'badge-info'}">${n.read ? 'Đã đọc' : 'Chưa đọc'}</span>
                  </div>
                  <div class="muted">${escapeHtml(n.preview)} · ${formatTime(n.createdAt)}</div>
                </div>
              `
                )
                .join('')}
            </div>
            <div class="pagination">
              <span>Trang ${listData.page}/${listData.totalPages} (Tổng ${listData.total})</span>
              <div class="pagination-controls">
                <button type="button" class="btn btn-outline btn-sm" id="noti-prev" ${listData.page <= 1 ? 'disabled' : ''}>Trang trước</button>
                <button type="button" class="btn btn-outline btn-sm" id="noti-next" ${listData.page >= listData.totalPages ? 'disabled' : ''}>Trang sau</button>
              </div>
            </div>
          </div>

          <div class="card" id="noti-detail-panel">
            ${
              selected
                ? `
              <div class="card-header">
                <h2 class="card-title">${escapeHtml(selected.type)}</h2>
                <span class="badge ${selected.read ? 'badge-draft' : 'badge-info'}">${selected.read ? 'Đã đọc' : 'Chưa đọc'}</span>
              </div>
              <p class="muted">Thời điểm: ${formatTime(selected.createdAt)}</p>
              <p><strong>Bản xem trước push:</strong> ${escapeHtml(selected.preview)}</p>
              <p>${escapeHtml(selected.detail)}</p>
              <div id="noti-target-alert" class="inline-notice notice-warn" hidden></div>
              <div class="page-actions" style="margin-top:12px;">
                ${
                  !selected.read
                    ? `<button type="button" id="btn-noti-read" class="btn btn-outline btn-sm">Đánh dấu đã đọc</button>`
                    : ''
                }
                ${
                  selected.recordId
                    ? `<button type="button" id="btn-noti-open" class="btn btn-primary btn-sm">Mở hồ sơ ${escapeHtml(selected.recordId)}</button>`
                    : ''
                }
                <button type="button" id="btn-noti-delete" class="btn btn-danger-ghost btn-sm">Xóa</button>
              </div>
            `
                : `<div class="empty-state">Chọn một thông báo để xem chi tiết.</div>`
            }
          </div>
        </div>
      `
      }
    `;

    focusHeadingOrMain();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }

    root.querySelector('#btn-enable-push')?.addEventListener('click', async () => {
      const res = await apiRequest('/api/proto/notifications/register-token', { method: 'POST', body: {} });
      if (res.ok) {
        showToast('Đã bật thông báo đẩy giả lập cho phiên này', 'success');
        await load();
      }
    });

    root.querySelectorAll('[data-noti-select]').forEach((el) => {
      const selectFn = () => {
        cache.selectedId = el.dataset.notiSelect;
        render();
      };
      el.addEventListener('click', selectFn);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectFn();
        }
      });
    });

    root.querySelector('#noti-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });

    root.querySelector('#noti-next')?.addEventListener('click', async () => {
      cache.page = Math.min(listData.totalPages, cache.page + 1);
      await load();
    });

    root.querySelector('#btn-noti-read')?.addEventListener('click', async () => {
      const res = await apiRequest(`/api/proto/notifications/${encodeURIComponent(selected.id)}/read`, {
        method: 'PUT',
        body: {},
      });
      if (res.ok) {
        showToast('Đã đánh dấu đã đọc', 'success');
        await load();
      }
    });

    root.querySelector('#btn-noti-open')?.addEventListener('click', async () => {
      const alertEl = root.querySelector('#noti-target-alert');
      if (!selected.canOpenTarget) {
        alertEl.textContent = `Hồ sơ đích (${selected.recordId}) hiện không khả dụng hoặc ngoài phạm vi quyền của bạn. Đã giữ nguyên ở hộp thư.`;
        alertEl.hidden = false;
        return;
      }
      cache.scrollY = window.scrollY;
      if (selected.targetTab) {
        appState.viewCache.recordTabs[selected.recordId] = selected.targetTab;
      }
      await navigate(`/records/${encodeURIComponent(selected.recordId)}`, {
        origin: {
          type: 'notifications',
          label: 'Quay lại thông báo',
          path: '/notifications',
        },
      });
    });

    root.querySelector('#btn-noti-delete')?.addEventListener('click', async (e) => {
      const ok = await confirmDialog({
        title: 'Xóa thông báo?',
        message: `Xóa mục "${selected.type}" (${formatTime(selected.createdAt)}) khỏi hộp thư?`,
        confirmLabel: 'Xóa thông báo',
        danger: true,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/proto/notifications/${encodeURIComponent(selected.id)}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('Đã xóa thông báo', 'success');
        cache.selectedId = null;
        await load();
      }
    });
  };

  await load();
}
