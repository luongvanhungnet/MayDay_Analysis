import {bindPageJump, paginationControls} from '../page-jump.js';
import { createLiveSearch, searchSpinner } from '../live-search.js';
import { bindDateRange, dateRangeMarkup } from '../date-range.js';
import { searchFoldButton, searchFoldPanel, bindSearchFold } from '../search-fold.js';
import {mountQuickInputs} from '../quick-inputs.js';
import { attachProfilePhoto } from '../shell-kit.js';
import { authPanel } from '../ui-kit.js';
import { isUnreadNotification, markNotificationRead, notificationDestination, notificationDisplay, openRecordNotification, readUnreadCount } from '../notification-links.js';
import {
  apiRequest,
  setAuthTokens,
  loginWithPassword,
  escapeHtml,
  formatRecordCode,
  genderLabel,
  maskPhone,
  roleKeyFromId,
  roleLabelFromKey,
  showToast,
  confirmDialog,
  renderSkeleton,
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
let authBannerType = 'notice-success';
let forgotFlowState = { step: 1, phone: '' };

export function setAuthBanner(msg, type = 'notice-success') {
  authBannerMessage = msg;
  authBannerType = type;
}

export function normalizeProfileUser(raw) {
  if (!raw) return null;
  const roleId = Number(raw.role_id);
  const role = raw.role_key || roleKeyFromId(roleId);
  return {
    id: Number(raw.user_id),
    roleId,
    role,
    roleLabel: roleLabelFromKey(role),
    name: raw.full_name || '',
    phone: raw.phone || '',
    phoneMasked: maskPhone(raw.phone || ''),
    gender: raw.gender || '',
    genderLabel: genderLabel(raw.gender),
    yearOfBirth: raw.year_of_birth ?? '',
    isActive: Number(raw.is_active ?? 1) === 1,
    branchId: raw.branch_id ?? null,
    departmentId: raw.department_id ?? null,
    roomId: raw.room_id ?? null,
    hamletAddress: raw.hamlet_address || '',
    communeAddress: raw.commune_address || '',
    cityAddress: raw.city_address || '',
    career: raw.career || '',
    ethnic: raw.ethnic || '',
    healthInsuranceNumber: raw.health_insurance_number || '',
    healthInsuranceValidate: raw.health_insurance_validate || '',
    nextOfKinName: raw.next_of_kin_name || '',
    nextOfKinPhone: raw.next_of_kin_phone || '',
    workPlace: raw.work_place || '',
  };
}

// Reuse the Figma eye control, scoped to the associated password field.
function bindPasswordReveals(container) {
  container.querySelectorAll('.auth-password').forEach(group => {
    const input = group.querySelector('input[type="password"]');
    if (!input) return;
    let toggle = group.querySelector('button');
    if (!toggle) {
      group.insertAdjacentHTML('beforeend','<button type="button" class="auth-password-toggle" aria-label="Hiện mật khẩu" aria-pressed="false"><img src="/figma-ui/eye.svg" width="17" height="17" alt=""></button>');
      toggle = group.querySelector('button');
    }
    toggle.setAttribute('aria-controls', input.id);
    toggle.addEventListener('click', () => {
      const reveal = input.type === 'password';
      input.type = reveal ? 'text' : 'password';
      toggle.setAttribute('aria-label', reveal ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
      toggle.setAttribute('aria-pressed', String(reveal));
    });
  });
}

export async function renderLoginView(root, onAuthSuccess) {
  clearDirtyGuard();
  const banner = authBannerMessage;
  const bannerCls = authBannerType;
  authBannerMessage = '';
  authBannerType = 'notice-success';

  root.innerHTML = `
    <div class="auth-wrapper">
        ${authPanel}
      <div class="auth-card">
        <div class="card-header">
          <div>
            <p class="auth-kicker">Tài khoản DrMayDay</p>
            <h1 class="page-title">Đăng nhập</h1>
            <p class="page-subtitle">Dùng số điện thoại đã đăng ký để truy cập DrMayDay.</p>
          </div>
        </div>

        ${banner ? `<div class="inline-notice ${escapeHtml(bannerCls)}" role="status">${escapeHtml(banner)}</div>` : ''}
        <div id="login-error" class="inline-notice notice-danger" role="alert" hidden></div>

        <form id="login-form" class="form-stack" novalidate>
          <div class="field">
            <label for="login-phone">Số điện thoại <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="login-phone" name="phone" type="tel" inputmode="tel" autocomplete="username" placeholder="Nhập số điện thoại" required />
          </div>

          <div class="field">
            <label for="login-password">Mật khẩu <span class="req-mark" aria-hidden="true">*</span></label>
            <div class="auth-password">
              <img src="/figma-ui/lock.svg" width="16" height="16" alt="">
              <input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu" required />
              <button type="button" id="btn-toggle-pwd" class="auth-password-toggle" aria-pressed="false" aria-label="Hiện mật khẩu"><img src="/figma-ui/eye.svg" width="17" height="17" alt=""></button>
            </div>
          </div>

          <div class="auth-recover"><button type="button" id="btn-go-forgot" class="btn btn-ghost">Quên mật khẩu?</button></div>
          <div class="form-actions">
            <button type="submit" id="btn-login-submit" class="btn btn-primary btn-block">Đăng nhập</button>
          </div>
        </form>

        <div class="auth-switch">
          <span>Lần đầu sử dụng DrMayDay?</span>
          <button type="button" id="btn-go-signup" class="btn btn-ghost">Tạo tài khoản</button>
        </div>

        <p class="auth-support-note">Cần hỗ trợ? Liên hệ cơ sở đang theo dõi hồ sơ của bạn.</p>
      </div>
    </div>
  `;

  focusHeadingOrMain();

  const phoneInput = root.querySelector('#login-phone');
  const pwdInput = root.querySelector('#login-password');
  const errBox = root.querySelector('#login-error');

  bindPasswordReveals(root);

  root.querySelector('#btn-go-signup').addEventListener('click', () => navigate('/signup'));
  root.querySelector('#btn-go-forgot').addEventListener('click', () => {
    forgotFlowState = { step: 1, phone: phoneInput.value.trim() };
    navigate('/forgot-password');
  });

  root.querySelector('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = root.querySelector('#btn-login-submit');
    const phone = phoneInput.value.trim();
    const password = pwdInput.value;

    errBox.hidden = true;
    phoneInput.removeAttribute('aria-invalid');
    pwdInput.removeAttribute('aria-invalid');

    if (!phone || !password) {
      errBox.textContent = 'Vui lòng nhập đầy đủ số điện thoại và mật khẩu.';
      errBox.hidden = false;
      if (!phone) {
        phoneInput.setAttribute('aria-invalid', 'true');
        phoneInput.focus();
      } else {
        pwdInput.setAttribute('aria-invalid', 'true');
        pwdInput.focus();
      }
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang đăng nhập...';

    const res = await loginWithPassword({ phone, password });

    if (!res.ok) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Đăng nhập';
      errBox.textContent = res.status === 502 && res.code === 9999
        ? 'Không thể kết nối máy chủ đăng nhập. Vui lòng thử lại sau. (Mã 9999)'
        : res.message;
      errBox.hidden = false;
      phoneInput.focus();
      return;
    }

    setAuthTokens(res.data);
    const loaded = await onAuthSuccess(res.data.user_info);
    if (!loaded) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Đăng nhập';
      errBox.textContent = 'Không thể tải thông tin hồ sơ người dùng sau khi đăng nhập.';
      errBox.hidden = false;
      return;
    }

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
        ${authPanel}
      <div class="auth-card">
        <div class="card-header">
          <div>
            <p class="auth-kicker">Tài khoản bệnh nhân</p>
            <h1 class="page-title">Tạo tài khoản</h1>
            <p class="page-subtitle">Bắt đầu bằng thông tin liên hệ của bạn.</p>
          </div>
        </div>
        <div id="signup-error" class="inline-notice notice-danger" role="alert" hidden></div>
        <form id="signup-form" class="form-stack" novalidate>
          <div class="field">
            <label for="su-name">Họ và tên <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="su-name" type="text" autocomplete="name" placeholder="Nhập họ và tên" required />
          </div>
          <div class="two-col-grid auth-registration-row">
            <div class="field">
              <label for="su-phone">Số điện thoại <span class="req-mark" aria-hidden="true">*</span></label>
              <input id="su-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="Nhập số điện thoại" required />
            </div>
            <div class="field">
              <label for="su-gender">Giới tính <span class="req-mark" aria-hidden="true">*</span></label>
              <select id="su-gender">
                <option value="female">Nữ</option>
                <option value="male">Nam</option>
                ${appState.nativeSchema ? '<option value="">Chưa cập nhật</option>' : '<option value="other">Khác</option>'}
              </select>
            </div>
          </div>
          <div class="field">
            <label for="su-pwd">Mật khẩu <span class="req-mark" aria-hidden="true">*</span></label>
            <div class="auth-password"><img src="/figma-ui/lock.svg" width="16" height="16" alt=""><input id="su-pwd" type="password" autocomplete="new-password" placeholder="Tạo mật khẩu (ít nhất 6 ký tự)" required /></div>
          </div>
          <div class="field">
            <label for="su-pwd-confirm">Xác nhận mật khẩu <span class="req-mark" aria-hidden="true">*</span></label>
            <div class="auth-password"><img src="/figma-ui/lock.svg" width="16" height="16" alt=""><input id="su-pwd-confirm" type="password" autocomplete="new-password" placeholder="Nhập lại mật khẩu" required /></div>
          </div>
          <div class="field">
            <label for="su-otp">Mã xác minh OTP (6 chữ số) <span class="req-mark" aria-hidden="true">*</span></label>
            <div class="auth-otp">
              <div class="auth-otp-cells" aria-hidden="true">${'<span></span>'.repeat(6)}</div>
              <input id="su-otp" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required />
            </div>
          </div>
          <div class="form-actions">
            <button type="submit" id="btn-signup-submit" class="btn btn-primary btn-block">Tạo tài khoản</button>
          </div>
        </form>
        <div class="auth-switch"><span>Bạn đã có tài khoản?</span><button type="button" id="btn-back-login" class="btn btn-ghost">Đăng nhập</button></div>
      </div>
    </div>
  `;

  focusHeadingOrMain();
  const form = root.querySelector('#signup-form');
  bindPasswordReveals(form);
  mountQuickInputs(form,'#su-gender');
  form.addEventListener('input', () => {
    dirty = true;
  });
  root.querySelector('#btn-back-login').addEventListener('click', () => navigate('/login'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = root.querySelector('#signup-error');
    const btn = root.querySelector('#btn-signup-submit');
    const nameEl = root.querySelector('#su-name');
    const phoneEl = root.querySelector('#su-phone');
    const pwdEl = root.querySelector('#su-pwd');
    const confEl = root.querySelector('#su-pwd-confirm');
    const otpEl = root.querySelector('#su-otp');

    errBox.hidden = true;
    for (const el of [nameEl, phoneEl, pwdEl, confEl, otpEl]) el.removeAttribute('aria-invalid');

    const full_name = nameEl.value.trim();
    const phone = phoneEl.value.trim();
    const gender = root.querySelector('#su-gender').value;
    const password = pwdEl.value;
    const confirmPassword = confEl.value;
    const otp = otpEl.value.trim();

    if (!full_name) {
      errBox.textContent = 'Vui lòng nhập họ và tên.';
      errBox.hidden = false;
      nameEl.setAttribute('aria-invalid', 'true');
      nameEl.focus();
      return;
    }
    if (!/^0[35789]\d{8}$/.test(phone)) {
      errBox.textContent = 'Số điện thoại phải gồm 10 chữ số hợp lệ (đầu 03/05/07/08/09).';
      errBox.hidden = false;
      phoneEl.setAttribute('aria-invalid', 'true');
      phoneEl.focus();
      return;
    }
    if (password.length < 6) {
      errBox.textContent = 'Mật khẩu phải có tối thiểu 6 ký tự.';
      errBox.hidden = false;
      pwdEl.setAttribute('aria-invalid', 'true');
      pwdEl.focus();
      return;
    }
    if (password !== confirmPassword) {
      errBox.textContent = 'Mật khẩu xác nhận không khớp.';
      errBox.hidden = false;
      confEl.setAttribute('aria-invalid', 'true');
      confEl.focus();
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      errBox.textContent = 'Mã OTP phải gồm đúng 6 chữ số.';
      errBox.hidden = false;
      otpEl.setAttribute('aria-invalid', 'true');
      otpEl.focus();
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Đang gửi...';
    const res = await apiRequest('/api/auth/signup', {
      method: 'POST',
      body: { full_name, phone, gender: gender || null, password, otp },
      skipAuth: true,
    });
    btn.disabled = false;
    btn.textContent = 'Tạo tài khoản';

    if (!res.ok) {
      errBox.textContent = res.message;
      errBox.hidden = false;
      if (res.code === 9996) {
        phoneEl.setAttribute('aria-invalid', 'true');
        phoneEl.focus();
      } else if (res.code === 9993) {
        otpEl.value = '';
        otpEl.setAttribute('aria-invalid', 'true');
        otpEl.focus();
      }
      return;
    }

    dirty = false;
    clearDirtyGuard();
    setAuthBanner('Đăng ký thành công. Bạn có thể đăng nhập bằng tài khoản vừa tạo.');
    await navigate('/login', { replace: true, skipDirtyCheck: true });
  });
}

export async function renderForgotPasswordView(root) {
  if (!appState.otpAvailable) {
    clearDirtyGuard();
    root.innerHTML = `<div class="auth-wrapper">${authPanel}<div class="auth-card form-stack"><div class="auth-heading"><p class="auth-kicker">Khôi phục tài khoản</p><h1 class="page-title">Quên mật khẩu?</h1></div>
      <div class="inline-notice notice-warn" role="alert">Hệ thống chưa có dịch vụ gửi mã OTP. Vui lòng liên hệ cơ sở y tế để được hỗ trợ khôi phục tài khoản.</div>
      <button type="button" class="btn btn-ghost" id="btn-otp-unavailable-back">Quay lại đăng nhập</button></div></div>`;
    root.querySelector('#btn-otp-unavailable-back').addEventListener('click', () => navigate('/login'));
    focusHeadingOrMain();
    return;
  }
  let dirty = false;
  setDirtyGuard(() => dirty);

  const renderStep = () => {
    if (forgotFlowState.step === 1) {
      root.innerHTML = `
        <div class="auth-wrapper">
        ${authPanel}
          <div class="auth-card">
            <div class="auth-heading"><p class="auth-kicker">Khôi phục tài khoản</p>
            <h1 class="page-title">Quên mật khẩu?</h1>
            <p class="page-subtitle">Nhập số điện thoại liên kết với tài khoản để nhận mã xác minh.</p></div>
            <div id="fp-error" class="inline-notice notice-danger" role="alert" hidden></div>
            <form id="fp-step1-form" class="form-stack" novalidate>
              <div class="field">
                <label for="fp-phone">Số điện thoại <span class="req-mark" aria-hidden="true">*</span></label>
                <input id="fp-phone" type="tel" inputmode="tel" autocomplete="tel" value="${escapeHtml(forgotFlowState.phone)}" placeholder="Nhập số điện thoại" required />
                ${appState.fixtureConfig.fixtureMode ? '<span class="field-help">Đây là phiên thử nghiệm: hệ thống không gửi SMS thật.</span>' : ''}
              </div>
              <div class="form-actions">
                <button type="submit" id="btn-fp-send" class="btn btn-primary btn-block">Gửi mã xác minh</button>
              </div>
            </form>
            <div class="auth-switch"><button type="button" id="btn-fp-login" class="btn btn-ghost">Quay lại đăng nhập</button></div>
          </div>
        </div>
      `;
      focusHeadingOrMain();
      const phoneEl = root.querySelector('#fp-phone');
      phoneEl.addEventListener('input', () => {
        dirty = true;
      });
      root.querySelector('#btn-fp-login').addEventListener('click', () => navigate('/login'));
      root.querySelector('#fp-step1-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#fp-error');
        const btn = root.querySelector('#btn-fp-send');
        err.hidden = true;
        const phone = phoneEl.value.trim();
        if (!/^0[35789]\d{8}$/.test(phone)) {
          err.textContent = 'Số điện thoại chưa đúng định dạng 10 chữ số.';
          err.hidden = false;
          phoneEl.focus();
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Đang gửi...';
        const res = await apiRequest('/api/auth/forgot-password', {
          method: 'POST',
          body: { phone },
          skipAuth: true,
        });
        btn.disabled = false;
        btn.textContent = 'Gửi mã xác minh';
        if (!res.ok) {
          err.textContent =
            res.code === 9999
              ? 'Dịch vụ gửi OTP chưa được cấu hình ở môi trường hiện tại (Mã 9999). Dùng môi trường kiểm thử cục bộ để thử luồng OTP.'
              : res.message;
          err.hidden = false;
          return;
        }
        forgotFlowState = { step: 2, phone };
        dirty = false;
        renderStep();
      });
      return;
    }

    root.innerHTML = `
      <div class="auth-wrapper">
        ${authPanel}
        <div class="auth-card">
          <div class="auth-heading"><p class="auth-kicker">Khôi phục tài khoản</p>
          <h1 class="page-title">Đặt mật khẩu mới</h1>
          <p class="page-subtitle">Nhập mã xác minh đã gửi đến <strong class="mono">${escapeHtml(forgotFlowState.phone)}</strong>.</p></div>
          <div id="fp2-status" class="inline-notice notice-success" role="status" style="margin-top:10px;" hidden></div>
          <div id="fp2-error" class="inline-notice notice-danger" role="alert" style="margin-top:10px;" hidden></div>
          <form id="fp-step2-form" class="form-stack" novalidate style="margin-top:12px;">
            <div class="field">
              <label for="fp-otp">Mã xác minh (6 chữ số) <span class="req-mark" aria-hidden="true">*</span></label>
              <div class="auth-otp">
                <div class="auth-otp-cells" aria-hidden="true">${'<span></span>'.repeat(6)}</div>
                <input id="fp-otp" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" required />
              </div>
            </div>
            <div class="field">
              <label for="fp-newpwd">Mật khẩu mới <span class="req-mark" aria-hidden="true">*</span></label>
              <div class="auth-password"><img src="/figma-ui/lock.svg" width="16" height="16" alt=""><input id="fp-newpwd" type="password" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự" required /></div>
            </div>
            <div class="field">
              <label for="fp-confirm">Xác nhận mật khẩu mới <span class="req-mark" aria-hidden="true">*</span></label>
              <div class="auth-password"><img src="/figma-ui/lock.svg" width="16" height="16" alt=""><input id="fp-confirm" type="password" autocomplete="new-password" placeholder="Nhập lại mật khẩu mới" required /></div>
            </div>
            <div class="auth-switch auth-recovery-links">
              <button type="button" id="btn-fp-resend" class="btn btn-ghost">Gửi lại mã</button>
              <button type="button" id="btn-fp-change-phone" class="btn btn-ghost">Đổi số điện thoại</button>
            </div>
            <div class="form-actions">
              <button type="submit" id="btn-fp-reset" class="btn btn-primary btn-block">Lưu mật khẩu mới</button>
            </div>
          </form>
          <div class="auth-switch"><button type="button" id="btn-fp-login2" class="btn btn-ghost">Quay lại đăng nhập</button></div>
        </div>
      </div>
    `;
    focusHeadingOrMain();

    bindPasswordReveals(root);
    const otpEl = root.querySelector('#fp-otp');
    const pwdEl = root.querySelector('#fp-newpwd');
    const confEl = root.querySelector('#fp-confirm');
    const err = root.querySelector('#fp2-error');
    const statusEl = root.querySelector('#fp2-status');

    root.querySelector('#fp-step2-form').addEventListener('input', () => {
      dirty = true;
    });
    root.querySelector('#btn-fp-login2').addEventListener('click', () => navigate('/login'));
    root.querySelector('#btn-fp-change-phone').addEventListener('click', () => {
      forgotFlowState.step = 1;
      dirty = false;
      renderStep();
    });

    root.querySelector('#btn-fp-resend').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      otpEl.value = '';
      otpEl.removeAttribute('aria-invalid');
      err.hidden = true;
      statusEl.hidden = true;
      const res = await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        body: { phone: forgotFlowState.phone },
        skipAuth: true,
      });
      if (!btn.isConnected) return;
      btn.disabled = false;
      if (res.ok) {
        statusEl.textContent = 'Đã gửi lại mã OTP mới. Mã cũ đã bị hủy, vui lòng nhập mã mới nhất.';
        statusEl.hidden = false;
        showToast('Đã gửi lại mã OTP mới', 'success');
      } else {
        err.textContent = res.message;
        err.hidden = false;
      }
      otpEl.focus();
    });

    root.querySelector('#fp-step2-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = root.querySelector('#btn-fp-reset');
      err.hidden = true;
      statusEl.hidden = true;
      otpEl.removeAttribute('aria-invalid');
      const otp = otpEl.value.trim();
      const new_password = pwdEl.value;
      const confirm = confEl.value;

      if (!/^\d{6}$/.test(otp)) {
        err.textContent = 'Mã OTP phải gồm đúng 6 chữ số.';
        err.hidden = false;
        otpEl.setAttribute('aria-invalid', 'true');
        otpEl.focus();
        return;
      }
      if (new_password.length < 6) {
        err.textContent = 'Mật khẩu mới phải có tối thiểu 6 ký tự.';
        err.hidden = false;
        pwdEl.focus();
        return;
      }
      if (new_password !== confirm) {
        err.textContent = 'Mật khẩu xác nhận không khớp.';
        err.hidden = false;
        confEl.focus();
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang đặt lại...';
      const res = await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { phone: forgotFlowState.phone, otp, new_password },
        skipAuth: true,
      });
      submitBtn.disabled = false;
      submitBtn.textContent = 'Lưu mật khẩu mới';

      if (!res.ok) {
        err.textContent = res.message;
        err.hidden = false;
        otpEl.value = '';
        otpEl.setAttribute('aria-invalid', 'true');
        otpEl.focus();
        return;
      }

      dirty = false;
      clearDirtyGuard();
      setAuthBanner('Đã đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.');
      await navigate('/login', { replace: true, skipDirtyCheck: true });
    });
  };

  renderStep();
}

export async function renderProfileView(root, onUserUpdated) {
  clearDirtyGuard();
  root.innerHTML = renderSkeleton('Đang tải hồ sơ cá nhân...');

  const owner = appState.user;
  const skeleton = root.firstElementChild;
  const res = await apiRequest('/api/profile');
  if (root.firstElementChild !== skeleton || window.location.pathname !== '/profile' || appState.user !== owner) return;
  if (!res.ok) {
    root.innerHTML = `
      <div class="back-bar"><button type="button" id="btn-prof-err-back" class="btn btn-outline btn-sm">← Quay lại</button></div>
      <div class="inline-notice notice-danger" role="alert">${escapeHtml(res.message)}</div>
    `;
    root.querySelector('#btn-prof-err-back').addEventListener('click', () => goBackToOrigin());
    return;
  }

  appState.user = normalizeProfileUser(res.data);
  onUserUpdated();

  const profileOwner = appState.user;
  // Resolve staff facility names if staff has assignment IDs
  let facilityLabel = '';
  if (appState.user.branchId) {
    const [brRes, depRes, rmRes] = await Promise.all([
      apiRequest(`/api/branches/${encodeURIComponent(appState.user.branchId)}`),
      appState.user.departmentId ? apiRequest(`/api/departments/${encodeURIComponent(appState.user.departmentId)}`) : Promise.resolve({ ok: false }),
      appState.user.roomId ? apiRequest(`/api/rooms/${encodeURIComponent(appState.user.roomId)}`) : Promise.resolve({ ok: false }),
    ]);
    if (root.firstElementChild !== skeleton || window.location.pathname !== '/profile' || appState.user !== profileOwner) return;
    facilityLabel = [
      brRes.ok ? brRes.data.name : `Chi nhánh #${appState.user.branchId}`,
      depRes.ok ? depRes.data.name : appState.user.departmentId ? `Khoa #${appState.user.departmentId}` : '',
      rmRes.ok ? rmRes.data.name : appState.user.roomId ? `Phòng #${appState.user.roomId}` : '',
    ]
      .filter(Boolean)
      .join(' → ');
  }

  let mode = 'view';
  let dirty = false;

  const render = () => {
    const u = appState.user;
    setDirtyGuard(() => mode !== 'view' && dirty);

    if (mode === 'view') {
      const addressText = [u.hamletAddress, u.communeAddress, u.cityAddress].filter(Boolean).join(', ');
      const fieldItem = (label, value, wide = false, htmlValue = null) => {
        const text = value == null || String(value).trim() === '' ? '' : String(value);
        const content = htmlValue ?? escapeHtml(text || 'Chưa cập nhật');
        return `<div${wide ? ' class="md-field-wide"' : ''}><dt>${label}</dt><dd${text ? '' : ' class="md-value-empty"'}>${content}</dd></div>`;
      };
      const infoCard = (title, iconSvg, items) => `
        <section class="md-info-card">
          <div class="md-info-card-head">
            <span class="md-info-card-icon" aria-hidden="true">${iconSvg}</span>
            <h2>${title}</h2>
          </div>
          <dl class="md-info-grid">
            ${items.map(([k, v, wide, htmlVal]) => fieldItem(k, v, wide, htmlVal)).join('')}
          </dl>
        </section>`;
      const bhytDateFormatted = u.healthInsuranceValidate ? u.healthInsuranceValidate.split('-').reverse().join('/') : '';
      const bhytExpired = u.healthInsuranceValidate ? u.healthInsuranceValidate < new Date().toISOString().slice(0, 10) : false;
      const bhytDateHtml = bhytDateFormatted
        ? `<span>${escapeHtml(bhytDateFormatted)}</span><span class="md-bhyt-tag ${bhytExpired ? 'is-expired' : 'is-valid'}">${bhytExpired ? 'Hết hạn' : 'Còn hiệu lực'}</span>`
        : null;
      const bhytCodeHtml = u.healthInsuranceNumber ? `<span class="md-bhyt-code">${escapeHtml(u.healthInsuranceNumber)}</span>` : null;
      const iconUser = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
      const iconShield = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>';
      const iconUsers = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
      const iconBuilding = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01"/></svg>';
      const facilitySteps = facilityLabel
        ? facilityLabel.split(' → ').map((part, idx) => `${idx > 0 ? '<span class="md-facility-arrow" aria-hidden="true">→</span>' : ''}<span class="md-facility-chip">${escapeHtml(part)}</span>`).join('')
        : '';

      root.innerHTML = `
        <div class="md-person-page">
          <div class="back-bar"><button type="button" id="btn-profile-back" class="btn btn-outline btn-sm">← Quay lại</button></div>
          <div class="md-person-top">
            <div class="md-copy-heading">
              <p>Tài khoản</p>
              <h1 class="page-title">Hồ sơ cá nhân</h1>
              <span>Quản lý thông tin hiển thị, liên hệ và bảo mật tài khoản của bạn.</span>
            </div>
            <div class="md-person-top-actions">
              <button type="button" id="btn-profile-pwd" class="btn btn-outline">Đổi mật khẩu</button>
              <button type="button" id="btn-profile-edit" class="btn btn-primary">Chỉnh sửa</button>
            </div>
          </div>

          <div class="md-person-grid">
            <aside class="md-person-aside">
              <div class="md-person-cover" aria-hidden="true"></div>
              <div class="md-profile-photo"></div>
              <div class="md-person-aside-meta">
                <div class="md-aside-row">
                  <span class="md-aside-label">Trạng thái</span>
                  <span class="md-status-pill">${u.isActive ? 'Đang hoạt động' : 'Tạm khóa'}</span>
                </div>
                <div class="md-aside-row">
                  <span class="md-aside-label">Số điện thoại</span>
                  <div class="md-aside-phone">
                    <span id="md-private-phone" class="md-aside-value">${escapeHtml(u.phone ? u.phoneMasked : 'Chưa cập nhật')}</span>
                    ${u.phone ? '<button class="btn btn-ghost btn-sm" type="button" id="md-phone-reveal" aria-pressed="false" aria-controls="md-private-phone">Hiện số</button>' : ''}
                  </div>
                </div>
                <div class="md-aside-row">
                  <span class="md-aside-label">Vai trò</span>
                  <span class="md-aside-value">${escapeHtml(u.roleLabel)}</span>
                </div>
              </div>
            </aside>

            <div class="md-person-main">
              ${infoCard('Thông tin cá nhân', iconUser, [
                ['Họ và tên', u.name],
                ['Năm sinh', u.yearOfBirth],
                ['Giới tính', u.genderLabel],
                ['Địa chỉ', addressText, true],
              ])}
              ${facilityLabel ? `
                <section class="md-info-card">
                  <div class="md-info-card-head">
                    <span class="md-info-card-icon" aria-hidden="true">${iconBuilding}</span>
                    <h2>Phân công cơ sở</h2>
                  </div>
                  <div class="md-facility-steps">${facilitySteps}</div>
                </section>` : ''}
              ${u.role === 'patient' ? infoCard('Hành chính và bảo hiểm', iconShield, [
                ['Nghề nghiệp', u.career],
                ['Dân tộc', u.ethnic],
                ['Số thẻ BHYT', u.healthInsuranceNumber, false, bhytCodeHtml],
                ['BHYT có giá trị đến', bhytDateFormatted, false, bhytDateHtml],
              ]) + infoCard('Liên hệ người nhà', iconUsers, [
                ['Họ tên và địa chỉ người nhà', u.nextOfKinName],
                ['Điện thoại người nhà', u.nextOfKinPhone],
              ]) : ''}
            </div>
          </div>
        </div>`;
      const phoneToggle = root.querySelector('#md-phone-reveal');
      phoneToggle?.addEventListener('click', () => {
        const reveal = phoneToggle.getAttribute('aria-pressed') !== 'true';
        phoneToggle.setAttribute('aria-pressed', String(reveal));
        phoneToggle.textContent = reveal ? 'Ẩn số' : 'Hiện số';
        root.querySelector('#md-private-phone').textContent = reveal ? u.phone : u.phoneMasked;
      });
      focusHeadingOrMain();
      attachProfilePhoto(root.querySelector('.md-profile-photo'), u, onUserUpdated);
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
      return;
    }

    if (mode === 'edit') {
      root.innerHTML = `
        <div class="md-person-page">
          <div class="back-bar"><button type="button" id="btn-pe-back" class="btn btn-outline btn-sm">← Quay lại</button></div>
          <div class="md-copy-heading"><p>Tài khoản</p><h1 class="page-title">Chỉnh sửa hồ sơ cá nhân</h1>
            <span>Kiểm tra thông tin và nhấn Lưu khi hoàn tất.</span></div>
          <div class="md-person-card">
            <div class="md-person-body">
              <div id="prof-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:14px;" hidden></div>
              <form id="prof-edit-form" class="form-stack" novalidate>
                <section class="md-person-section">
                  <h2>Thông tin cơ bản</h2>
                  <div class="form-stack" style="gap:14px;">
                    <div class="field">
                      <label for="pe-name">Họ và tên <span class="req-mark" aria-hidden="true">*</span></label>
                      <input id="pe-name" type="text" value="${escapeHtml(u.name)}" required />
                    </div>
                    <div class="two-col-grid">
                      <div class="field">
                        <label for="pe-gender">Giới tính</label>
                        <select id="pe-gender">
                          <option value="female" ${u.gender === 'female' ? 'selected' : ''}>Nữ</option>
                          <option value="male" ${u.gender === 'male' ? 'selected' : ''}>Nam</option>
                          ${appState.nativeSchema ? `<option value="" ${!u.gender ? 'selected' : ''}>Chưa cập nhật</option>` : `<option value="other" ${u.gender === 'other' ? 'selected' : ''}>Khác</option>`}
                        </select>
                      </div>
                      <div class="field">
                        <label for="pe-year">Năm sinh</label>
                        <input id="pe-year" type="number" inputmode="numeric" min="1900" max="2026" value="${escapeHtml(u.yearOfBirth)}" placeholder="VD: 1994" />
                      </div>
                    </div>
                  </div>
                </section>
                <section class="md-person-section">
                  <h2>Địa chỉ liên hệ</h2>
                  <div class="three-col-grid">
                    <div class="field"><label for="pe-hamlet">Số nhà / Đường</label><input id="pe-hamlet" type="text" value="${escapeHtml(u.hamletAddress)}" /></div>
                    <div class="field"><label for="pe-commune">Phường / Xã</label><input id="pe-commune" type="text" value="${escapeHtml(u.communeAddress)}" /></div>
                    <div class="field"><label for="pe-city">Tỉnh / Thành phố</label><input id="pe-city" type="text" value="${escapeHtml(u.cityAddress)}" /></div>
                  </div>
                </section>
                ${
                  u.role === 'patient'
                    ? `
                  <section class="md-person-section">
                    <h2>Hành chính và bảo hiểm</h2>
                    <div class="form-stack" style="gap:14px;">
                      <div class="two-col-grid">
                        <div class="field"><label for="pe-career">Nghề nghiệp</label>${appState.nativeSchema ?
                          `<select id="pe-career"><option value="">Chưa cập nhật</option>${[['Cong nhan','Công nhân'],['Nong dan','Nông dân'],['Hoc sinh - Sinh vien','Học sinh - Sinh viên'],['Can bo cong chuc','Cán bộ công chức'],['Khac','Khác']].map(([value,label])=>`<option value="${value}" ${u.career===value?'selected':''}>${label}</option>`).join('')}</select>` :
                          `<input id="pe-career" type="text" value="${escapeHtml(u.career)}" />`}</div>
                        <div class="field"><label for="pe-ethnic">Dân tộc</label><input id="pe-ethnic" type="text" maxlength="50" value="${escapeHtml(u.ethnic)}" /></div>
                      </div>
                      <div class="two-col-grid">
                        <div class="field"><label for="pe-bhyt">Số thẻ BHYT</label><input id="pe-bhyt" type="text" value="${escapeHtml(u.healthInsuranceNumber)}" /></div>
                        <div class="field"><label for="pe-bhyt-until">BHYT có giá trị đến</label><input id="pe-bhyt-until" type="date" value="${escapeHtml(u.healthInsuranceValidate)}" /></div>
                      </div>
                    </div>
                  </section>
                  <section class="md-person-section">
                    <h2>Liên hệ người nhà</h2>
                    <div class="two-col-grid">
                      <div class="field"><label for="pe-kin-name">Họ tên và địa chỉ người nhà</label><textarea id="pe-kin-name" rows="2" maxlength="255" placeholder="Họ tên, địa chỉ liên hệ">${escapeHtml(u.nextOfKinName)}</textarea></div>
                      <div class="field"><label for="pe-kin-phone">Điện thoại người nhà</label>
                        <input id="pe-kin-phone" type="tel" inputmode="tel" maxlength="10" pattern="0[35789][0-9]{8}" value="${escapeHtml(u.nextOfKinPhone)}" aria-describedby="pe-kin-phone-hint" />
                        <span id="pe-kin-phone-hint" class="field-help">10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.</span></div>
                    </div>
                  </section>
                `
                    : ''
                }
                <div class="form-actions">
                  <button type="button" id="btn-pe-cancel" class="btn btn-outline">Hủy</button>
                  <button type="submit" id="btn-pe-save" class="btn btn-primary">Lưu</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      `;
      focusHeadingOrMain();
      const form = root.querySelector('#prof-edit-form');
      mountQuickInputs(form,'#pe-gender,#pe-career');
      form.addEventListener('input', (event) => {
        event.target.removeAttribute('aria-invalid');
        dirty = true;
      });
      const leaveEdit = async () => {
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
      };
      root.querySelector('#btn-pe-back').addEventListener('click', leaveEdit);
      root.querySelector('#btn-pe-cancel').addEventListener('click', leaveEdit);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = root.querySelector('#btn-pe-save');
        const err = root.querySelector('#prof-err');
        err.hidden = true;

        const payload = {};
        const assignChange = (key, value, original) => {
          if (value !== original) payload[key] = value || null;
        };
        assignChange('full_name', form.querySelector('#pe-name').value.trim(), u.name);
        assignChange('gender', form.querySelector('#pe-gender').value, u.gender);
        // The existing API accepts a year, not a full birth date. Never
        // resend an unchanged year: doing so would replace the day with Jan 1.
        const year = form.querySelector('#pe-year').value;
        if (year && year !== String(u.yearOfBirth)) payload.year_of_birth = Number(year);
        assignChange('hamlet_address', form.querySelector('#pe-hamlet').value.trim(), u.hamletAddress);
        assignChange('commune_address', form.querySelector('#pe-commune').value.trim(), u.communeAddress);
        assignChange('city_address', form.querySelector('#pe-city').value.trim(), u.cityAddress);
        if (u.role === 'patient') {
          assignChange('career', form.querySelector('#pe-career').value.trim(), u.career);
          assignChange('health_insurance_number', form.querySelector('#pe-bhyt').value.trim(), u.healthInsuranceNumber);
          // PUT supports partial updates. An old contact is not rewritten merely
          // because the patient edited another field; clearing explicitly sends null.
          const changed = [
            ['#pe-ethnic', 'ethnic', u.ethnic],
            ['#pe-bhyt-until', 'health_insurance_validate', u.healthInsuranceValidate],
            ['#pe-kin-name', 'next_of_kin_name', u.nextOfKinName],
            ['#pe-kin-phone', 'next_of_kin_phone', u.nextOfKinPhone],
          ];
          for (const [selector, key, saved] of changed) {
            const field = form.querySelector(selector);
            const value = field.value.trim();
            const invalidDate = key === 'health_insurance_validate' &&
              (field.validity.badInput || (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)));
            if (!invalidDate && value === saved) continue;
            const message = invalidDate ? 'Nhập đầy đủ ngày, tháng, năm hết hạn BHYT.'
              : key === 'next_of_kin_phone' && value && !/^0[35789][0-9]{8}$/.test(value) ? 'Điện thoại người nhà cần 10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.'
              : /[<>]/.test(value) ? 'Không nhập ký tự < hoặc > vào mục ' + field.labels[0].textContent + '.'
              : '';
            if (message) {
              err.textContent = message;
              err.hidden = false;
              field.setAttribute('aria-invalid', 'true');
              field.focus();
              return;
            }
            payload[key] = value || null;
          }
        }

        if (Object.keys(payload).length === 0) {
          mode = 'view';
          dirty = false;
          render();
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Đang lưu...';
        const putRes = await apiRequest('/api/profile', { method: 'PUT', body: payload });
        btn.disabled = false;
        btn.textContent = 'Lưu';
        if (!putRes.ok) {
          err.textContent = putRes.message;
          err.hidden = false;
          return;
        }
        appState.user = normalizeProfileUser(putRes.data);
        onUserUpdated();
        showToast('Đã cập nhật hồ sơ cá nhân', 'success');
        mode = 'view';
        dirty = false;
        render();
      });
      return;
    }

    // Change password mode
    root.innerHTML = `
      <div class="md-person-page">
        <div class="back-bar"><button type="button" id="btn-cp-back" class="btn btn-outline btn-sm">← Quay lại</button></div>
        <div class="md-copy-heading"><p>Tài khoản</p><h1 class="page-title">Đổi mật khẩu</h1>
          <span>Nhập mật khẩu hiện tại, sau đó chọn mật khẩu mới cho tài khoản.</span></div>
        <div class="md-person-card md-pwd-card">
          <div class="md-person-body">
            <div class="md-pwd-tip"><span aria-hidden="true">🔒</span><span>Mật khẩu mới cần tối thiểu 6 ký tự và khác với mật khẩu hiện tại để bảo vệ tài khoản.</span></div>
            <div id="pwd-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:14px;" hidden></div>
            <form id="prof-pwd-form" class="form-stack" novalidate style="gap:14px;">
              <div class="field">
                <label for="cp-old">Mật khẩu hiện tại <span class="req-mark" aria-hidden="true">*</span></label>
                <div class="auth-password">
                  <input id="cp-old" type="password" autocomplete="current-password" required />
                </div>
              </div>
              <div class="field">
                <label for="cp-new">Mật khẩu mới <span class="req-mark" aria-hidden="true">*</span></label>
                <div class="auth-password">
                  <input id="cp-new" type="password" autocomplete="new-password" placeholder="Tối thiểu 6 ký tự, khác mật khẩu cũ" required />
                </div>
              </div>
              <div class="field">
                <label for="cp-conf">Xác nhận mật khẩu mới <span class="req-mark" aria-hidden="true">*</span></label>
                <div class="auth-password">
                  <input id="cp-conf" type="password" autocomplete="new-password" required />
                </div>
              </div>
              <div class="form-actions">
                <button type="button" id="btn-cp-cancel" class="btn btn-outline">Hủy</button>
                <button type="submit" id="btn-cp-save" class="btn btn-primary">Lưu</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `;
    focusHeadingOrMain();
    const form = root.querySelector('#prof-pwd-form');
    bindPasswordReveals(form);
    form.addEventListener('input', () => {
      dirty = true;
    });
    const leavePwd = () => {
      mode = 'view';
      dirty = false;
      render();
    };
    root.querySelector('#btn-cp-back').addEventListener('click', leavePwd);
    root.querySelector('#btn-cp-cancel').addEventListener('click', leavePwd);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = root.querySelector('#pwd-err');
      const btn = root.querySelector('#btn-cp-save');
      err.hidden = true;
      const old_password = root.querySelector('#cp-old').value;
      const new_password = root.querySelector('#cp-new').value;
      const confirm_password = root.querySelector('#cp-conf').value;

      if (new_password !== confirm_password) {
        err.textContent = 'Mật khẩu xác nhận không khớp.';
        err.hidden = false;
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Đang lưu...';
      const chRes = await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: { old_password, new_password, confirm_password },
      });
      btn.disabled = false;
      btn.textContent = 'Lưu';
      if (!chRes.ok) {
        err.textContent = chRes.message;
        err.hidden = false;
        return;
      }
      showToast('Đã đổi mật khẩu thành công', 'success');
      mode = 'view';
      dirty = false;
      render();
    });
  };

  render();
}

const inboxSentTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
function formatInboxSentAt(value) {
  if (!value) return '—';
  const instant = new Date(value);
  return Number.isNaN(+instant) ? String(value) : inboxSentTime.format(instant);
}

export async function renderNotificationsView(root, onUnreadChange) {
  clearDirtyGuard();
  const cache = appState.viewCache.notifications;
  const PAGE_LIMIT = 10;
  let items = [];
  let hasMore = false;
  let pageProbeFailed = false;
  let pushRegistered = false;
  let pushStatusNote = '';
  let rangeError = '';

  const user = appState.user;
  let list, searchInput, readFilter, sortField, opening = false, markingAll = false;
  const inView = () => list?.isConnected && appState.user === user && window.location.pathname === '/notifications';
  const search = createLiveSearch({
    pending: () => {
      items = [];
      hasMore = false;
      pageProbeFailed = false;
      list.setAttribute('aria-busy','true');
      list.innerHTML = searchSpinner('Đang tìm thông báo…');
    },
    run: readPage,
  });

  const filtered = () => Boolean(cache.keyword || cache.dateFrom || cache.dateTo || (cache.read && cache.read !== 'all'));
  const load = (refreshUnread = false) => rangeError ? Promise.resolve(false) :
    search.schedule({page: cache.page, refreshUnread}, {immediate: true});

  async function readPage({page, refreshUnread, fallbackPage}, {signal,isCurrent}) {
    const query = new URLSearchParams({page:String(page),limit:String(PAGE_LIMIT),pagination:'1'});
    if (cache.keyword) query.set('keyword',cache.keyword);
    if (cache.read && cache.read !== 'all') query.set('read',cache.read);
    if (cache.dateFrom) query.set('date_from',cache.dateFrom);
    if (cache.dateTo) query.set('date_to',cache.dateTo);
    if (cache.sort==='oldest') query.set('sort',cache.sort);
    const hasDateRange = query.has('date_from') || query.has('date_to');
    const hasFilters = filtered();
    const requestSignal = AbortSignal.any([signal,AbortSignal.timeout(10000)]);
    const [res, exactUnread] = await Promise.all([
      apiRequest('/api/notifications?'+query,{signal:requestSignal}).catch(() => ({ok:false})),
      refreshUnread ? readUnreadCount(AbortSignal.any([signal,AbortSignal.timeout(6000)])).catch(() => null) : null,
    ]);
    if (!inView() || !isCurrent()) return;
    if (exactUnread !== null) {
      appState.unreadCount = exactUnread;
      onUnreadChange();
    }
    if (!res.ok || (hasFilters && res.data?.search_applied !== true) ||
        (hasDateRange && res.data?.date_range_applied !== true) || (query.has('sort') && res.data?.sort_applied!==query.get('sort'))) {
      const message = res.ok ? 'Cần cập nhật máy chủ để tìm trong hộp thư.' : res.message || 'Không tải được thông báo.';
      list.setAttribute('aria-busy','false');
      list.innerHTML = `<div class="card"><p class="inline-notice notice-danger" role="alert">${escapeHtml(message)}</p>
        <button type="button" id="btn-noti-retry" class="btn btn-outline btn-sm">Thử lại</button></div>`;
      list.querySelector('#btn-noti-retry').onclick = () => load(refreshUnread);
      return;
    }
    const legacy = Array.isArray(res.data);
    const nextItems = legacy ? res.data : (Array.isArray(res.data?.items) ? res.data.items : []);
    let nextHasMore = !legacy && res.data?.has_more === true;
    let probeFailed = false;
    // An older unfiltered API ignores pagination=1; probe one row after this page.
    if (legacy && nextItems.length === PAGE_LIMIT) {
      let tail;
      try {
        tail = await apiRequest(`/api/notifications?page=${page * PAGE_LIMIT + 1}&limit=1`, {signal:requestSignal});
      } catch {}
      if (!inView() || !isCurrent()) return;
      nextHasMore = tail?.ok && Array.isArray(tail.data) && tail.data.length > 0;
      probeFailed = !tail?.ok;
    }
    if (nextItems.length === 0 && page > 1) {
      cache.page = fallbackPage ?? page - 1;
      void load();
      return;
    }
    cache.page = page;
    items = nextItems;
    hasMore = nextHasMore;
    pageProbeFailed = probeFailed;
    if (refreshUnread && exactUnread === null && page === 1 && !hasFilters) {
      appState.unreadCount = items.filter(isUnreadNotification).length;
      onUnreadChange();
    }
    if (!cache.selectedId || !items.some((i) => String(i.id) === String(cache.selectedId))) {
      cache.selectedId = items[0] ? String(items[0].id) : null;
    }
    updateInboxActions();
    renderResults();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }
  }

  const pageControls = () => `<nav class="pagination" aria-label="Phân trang thông báo">
    <span>Trang ${cache.page}</span>${paginationControls('noti', cache.page, hasMore ? undefined : cache.page, hasMore)}
    ${pageProbeFailed?'<span class="muted" role="status">Chưa xác định được còn thông báo hay không. Nhấn Tải lại để thử lại.</span>':''}
  </nav>`;

  function updateInboxActions() {
    const count = appState.unreadCount;
    const unread = root.querySelector('#noti-quick-unread');
    if (!unread) return;
    unread.textContent = count > 0 ? 'Chưa đọc · '+count : 'Chưa đọc';
    unread.setAttribute('aria-pressed',String(cache.read === 'unread'));
    root.querySelector('#noti-quick-all').setAttribute('aria-pressed',String(!cache.read || cache.read === 'all'));
    root.querySelector('#noti-mark-all').disabled = markingAll || count === 0;
    root.querySelector('#noti-quick-clear').hidden = !(filtered() || rangeError || cache.sort==='oldest');
  }

  const mount = () => {
    root.innerHTML = `
      <div class="md-inbox-page"><div class="page-header">
        <div class="page-header-left md-copy-heading"><p>Hộp thư</p>
          <h1 class="page-title">Hộp thư thông báo</h1>
          <p class="page-subtitle">Xem các cập nhật liên quan đến hồ sơ và tài khoản. Mở hồ sơ để xem chi tiết được cấp quyền.</p>
        </div>
        <div class="page-actions">
          ${searchFoldButton('inbox','Tìm trong hộp thư')}
          <button type="button" id="noti-quick-clear" class="btn btn-outline btn-sm" hidden>Bỏ lọc</button>
          <button type="button" id="btn-noti-reload" class="btn btn-outline btn-sm">Tải lại</button>
          ${appState.nativeSchema ? '' : `<button type="button" id="btn-enable-push" class="btn ${pushRegistered ? 'btn-outline' : 'btn-primary'} btn-sm">
            ${pushRegistered ? 'Đã đăng ký nhận thông báo' : 'Bật thông báo'}
          </button>`}
        </div>
      </div>

      <div id="noti-push-status" class="inline-notice notice-info" role="status" ${pushStatusNote ? '' : 'hidden'}>${escapeHtml(pushStatusNote)}</div>

      <div class="md-inbox-bar" role="group" aria-label="Trạng thái hộp thư">
        <button type="button" class="md-inbox-chip" id="noti-quick-all" aria-pressed="true">Tất cả</button>
        <button type="button" class="md-inbox-chip" id="noti-quick-unread" aria-pressed="false">Chưa đọc</button>
        <button type="button" id="noti-mark-all" class="btn btn-outline btn-sm">Đánh dấu tất cả đã đọc</button>
      </div>
      ${searchFoldPanel('inbox',`<form class="card filter-bar" id="noti-search" role="search" aria-label="Tìm trong hộp thư">
        <div class="field">
          <label for="noti-keyword">Tìm trong hộp thư</label>
          <input id="noti-keyword" type="search" autocomplete="off" maxlength="100"
            placeholder="Ví dụ: toa thuốc, HS-217 hoặc #123" value="${escapeHtml(cache.keyword || '')}" />
        </div>
        <div class="field">
          <label for="noti-read-filter">Trạng thái đọc</label>
          <select id="noti-read-filter">
            <option value="all">Tất cả</option><option value="unread">Chưa đọc</option><option value="read">Đã đọc</option>
          </select>
        </div>
        <div class="field"><label for="noti-sort">Sắp xếp</label>
          <select id="noti-sort"><option value="newest">Mới nhất trước</option><option value="oldest">Cũ nhất trước</option></select>
        </div>
        ${dateRangeMarkup('noti-sent',{from:cache.dateFrom,to:cache.dateTo},'Ngày gửi (giờ Việt Nam)')}
        <button type="button" id="noti-clear" class="btn btn-outline btn-sm">Xóa bộ lọc</button>
      </form>`)}
      <div id="noti-results"></div></div>`;
    list = root.querySelector('#noti-results');
    list.addEventListener('inbox-all-read', () => { if (inView()) { updateInboxActions(); void load(true); } });
    searchInput = root.querySelector('#noti-keyword');
    readFilter = root.querySelector('#noti-read-filter');
    readFilter.value = cache.read || 'all';
    sortField = root.querySelector('#noti-sort');
    sortField.value = cache.sort==='oldest'?'oldest':'newest';
    bindSearchFold(root,'inbox');

    updateInboxActions();
    for (const [id,value] of [['#noti-quick-all','all'],['#noti-quick-unread','unread']]) {
      root.querySelector(id).addEventListener('click', () => {
        if (readFilter.value === value) return;
        readFilter.value = value;
        void applyFilters(true);
      });
    }
    root.querySelector('#noti-mark-all').onclick = async (event) => {
      if (!inView() || markingAll || opening) return;
      const button = event.currentTarget;
      markingAll = true;
      updateInboxActions();
      button.setAttribute('aria-busy','true');
      try {
        const result = await apiRequest('/api/notifications/read-all', {method:'PUT',body:{},signal:AbortSignal.timeout(10000)});
        if (!inView()) return;
        if (!result.ok) { showToast('Chưa đánh dấu được tất cả thông báo. Hãy thử lại.', 'error'); return; }
        appState.unreadCount = 0;
        onUnreadChange();
        showToast('Đã đánh dấu tất cả thông báo là đã đọc.', 'success');
        await load(true);
      } finally {
        markingAll = false;
        button.removeAttribute('aria-busy');
        if (inView()) updateInboxActions();
      }
    };

    function applyFilters(immediate = false) {
      cache.keyword = searchInput.value.trim();
      cache.read = readFilter.value;
      cache.sort = sortField.value;
      updateInboxActions();
      cache.page = 1;
      cache.selectedId = null;
      cache.scrollY = 0;
      if (rangeError) {
        search.cancel();
        items = [];
        hasMore = false;
        list.setAttribute('aria-busy','false');
        list.innerHTML = `<p class="inline-notice notice-danger" role="alert">${escapeHtml(rangeError)}</p>`;
        return;
      }
      return search.schedule({page:1,refreshUnread:false},{immediate});
    }
    let composing = false;
    searchInput.addEventListener('compositionstart', () => {
      composing = true;
      search.cancel();
      items = [];
      hasMore = false;
      list.setAttribute('aria-busy','true');
      list.innerHTML = searchSpinner('Đang nhập từ khóa…');
    });
    searchInput.addEventListener('compositionend', () => { composing = false; applyFilters(); });
    searchInput.addEventListener('input',(event) => { if (!composing && !event.isComposing) applyFilters(); });
    readFilter.addEventListener('change', () => applyFilters(true));
    sortField.addEventListener('change', () => applyFilters(true));
    bindDateRange(root,'noti-sent',({from,to},error) => {
      rangeError = error;
      if (!error) {
        cache.dateFrom = from;
        cache.dateTo = to;
      }
      applyFilters();
    });
    root.querySelector('#noti-search').addEventListener('submit', (event) => { event.preventDefault(); if (!composing) applyFilters(true); });
    const clearFilters=()=>{
      searchInput.value='';readFilter.value='all';sortField.value='newest';
      root.querySelector('#noti-sent-clear').click();
      (root.querySelector('#search-fold-inbox-panel').hidden?root.querySelector('#search-fold-inbox-toggle'):searchInput).focus();
    };
    root.querySelector('#noti-clear').onclick=clearFilters;
    root.querySelector('#noti-quick-clear').onclick=clearFilters;
    root.querySelector('#btn-noti-reload')?.addEventListener('click', () => load(true));
    focusHeadingOrMain();

    root.querySelector('#btn-enable-push')?.addEventListener('click', async (event) => {
      const button = event.currentTarget;
      const status = root.querySelector('#noti-push-status');
      let perm = 'granted';
      if (typeof window.Notification !== 'undefined' && typeof window.Notification.requestPermission === 'function') {
        try {
          perm = await window.Notification.requestPermission();
        } catch {
          perm = 'denied';
        }
      }
      if (!inView()) return;
      if (perm === 'denied') {
        pushStatusNote = 'Trình duyệt đang từ chối quyền thông báo đẩy. Bạn vẫn có thể sử dụng hộp thư thông báo bình thường.';
        status.textContent = pushStatusNote;
        status.hidden = false;
        return;
      }
      const tokenStr = `web_token_${user.id}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const regRes = await apiRequest('/api/notifications/register_token', {
        method: 'POST',
        body: { fcm_token: tokenStr, device_type: 'web' },
      });
      if (!inView()) return;
      if (!regRes.ok) {
        showToast(regRes.message, 'error');
        return;
      }
      pushRegistered = true;
      pushStatusNote = 'Đã đăng ký token thiết bị web vào phiên hiện tại (POST /api/notifications/register_token). Dịch vụ gửi push ngoài cần xác minh riêng.';
      status.textContent = pushStatusNote;
      status.hidden = false;
      button.textContent = 'Đã đăng ký nhận thông báo';
      button.classList.replace('btn-primary','btn-outline');
      showToast('Đã đăng ký nhận thông báo cho phiên này', 'success');
    });
  };
  const renderResults = () => {
    updateInboxActions();
    const selected = items.find((i) => String(i.id) === String(cache.selectedId)) || null;
    const targetRecordId = notificationDestination(selected).recordId;
    list.setAttribute('aria-busy','false');
    list.innerHTML = `
      ${
        items.length === 0
          ? `<div class="card"><div class="empty-state">${filtered() ? 'Không có thông báo phù hợp.' : `Chưa có thông báo nào ở trang ${cache.page}.`}</div>${pageControls()}</div>`
          : `
        <div class="split-grid md-inbox-content">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Danh sách (Trang ${cache.page} · ${items.length} mục)</h2>
              <span class="badge badge-info">Chưa đọc trên trang: ${items.filter(isUnreadNotification).length}</span>
            </div>
            <div class="card-list">
              ${items
                .map((n) => {
                  const isRead = !isUnreadNotification(n);
                  const display = notificationDisplay(n);
                  return `
                    <div data-read-state="${isRead ? 'read' : 'unread'}" class="list-card ${String(n.id) === String(cache.selectedId) ? 'selected' : ''}" data-noti-select="${escapeHtml(n.id)}" tabindex="0" role="button">
                      <div class="list-card-row">
                        <strong>${escapeHtml(display.title)}</strong>
                        <span class="badge ${isRead ? 'badge-neutral' : 'badge-info'}">${isRead ? 'Đã đọc' : 'Chưa đọc'}</span>
                      </div>
                      ${display.message ? `<p class="md-inbox-excerpt">${escapeHtml(display.message)}</p>` : ''}
                      <div class="muted">${display.context ? escapeHtml(display.context)+' · ' : ''}${escapeHtml(formatInboxSentAt(n.created_at))}</div>
                    </div>
                  `;
                })
                .join('')}
            </div>
            ${pageControls()}
          </div>

          <div class="card" id="noti-detail-panel">
            ${
              selected
                ? `
              <div class="card-header">
                <h2 class="card-title">${escapeHtml(notificationDisplay(selected).title)}</h2>
                <span class="badge ${!isUnreadNotification(selected) ? 'badge-neutral' : 'badge-info'}">${
                  !isUnreadNotification(selected) ? 'Đã đọc' : 'Chưa đọc'
                }</span>
              </div>
              <p class="muted">${escapeHtml(notificationDisplay(selected).context)} · ${escapeHtml(formatInboxSentAt(selected.created_at))}</p>
              <p><strong>Bản xem trước đẩy:</strong> Bạn có thông báo mới</p>
              <p>${escapeHtml(selected.body || 'Vui lòng mở hồ sơ để xem chi tiết được cấp quyền.')}</p>
              <div id="noti-target-alert" class="inline-notice notice-warn" role="alert" hidden></div>
              <div class="page-actions" style="margin-top:12px;">
                ${
                  targetRecordId
                    ? `<button type="button" id="btn-noti-open" class="btn btn-primary btn-sm">Mở hồ sơ ${escapeHtml(formatRecordCode(targetRecordId))}</button>`
                    : ''
                }
                <button type="button" id="btn-noti-delete" class="btn btn-danger-soft btn-sm">Xóa</button>
              </div>
            `
                : `<div class="empty-state">Chọn một thông báo để xem chi tiết.</div>`
            }
          </div>
        </div>
      `
      }
    `;

    const panel = root.querySelector('#noti-detail-panel');
    panel?.addEventListener('notice-read', (event) => {
      const item = items.find((n)=>String(n.id)===event.detail);
      if (!item) return;
      item.is_read = '1';
      if (cache.read === 'unread') void load(); else renderResults();
    });
    async function openItem(item) {
      if (!item || opening) return;
      opening = true;
      cache.selectedId = String(item.id);
      cache.scrollY = window.scrollY;
      try {
        if (notificationDestination(item).recordId) {
          await openRecordNotification(item,onUnreadChange,(message) => {
            if (!panel?.isConnected) return;
            const alert = panel.querySelector('#noti-target-alert');
            if (alert) {alert.textContent = message; alert.hidden = false;}
            else showToast(message,'warn');
          });
        } else {
          renderResults();
          const marked = await markNotificationRead(item,onUnreadChange);
          if (!inView() || !items.includes(item)) return;
          if (marked && cache.read === 'unread') void load(); else renderResults();
        }
      } finally {opening = false;}
    }
    root.querySelectorAll('[data-noti-select]').forEach((el) => {
      const selectFn = () => openItem(items.find((item) => String(item.id) === el.dataset.notiSelect));
      el.addEventListener('click', selectFn);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {e.preventDefault();void selectFn();}
      });
    });

    bindPageJump(root,'noti',async page=>{
      if (rangeError || page===cache.page) return;
      await search.schedule({page, refreshUnread:false, fallbackPage:cache.page},{immediate:true});
      root.querySelector('#noti-page-number')?.focus();
    });
    root.querySelector('#noti-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });
    root.querySelector('#noti-next')?.addEventListener('click', async () => {
      if (!hasMore) return;
      cache.page += 1;
      await load();
    });

    root.querySelector('#btn-noti-open')?.addEventListener('click', () => openItem(selected));

    root.querySelector('#btn-noti-delete')?.addEventListener('click', async (e) => {
      const ok = await confirmDialog({
        title: 'Xóa thông báo?',
        message: `Xóa mục "${notificationDisplay(selected).title}" (${formatInboxSentAt(selected.created_at)}) khỏi hộp thư?`,
        confirmLabel: 'Xóa thông báo',
        danger: true,
        opener: e.currentTarget,
      });
      if (!ok || !inView()) return;
      const res = await apiRequest(`/api/notifications/${encodeURIComponent(selected.id)}`, { method: 'DELETE' });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      if (!inView()) return;
      showToast('Đã xóa thông báo', 'success');
      if (cache.selectedId === String(selected.id)) cache.selectedId = null;
      await load(true);
    });
  };

  mount();
  await load(true);
}
