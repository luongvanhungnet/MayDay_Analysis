// Access tokens live in memory; browser refresh credentials are HttpOnly cookies.
// single-flight shared token refresh, business-code mapping (HTTP 200 JSON code),
// authenticated image blob loader with revocation, and WCAG accessible dialogs.

const tokenVault = {
  accessToken: '',
  refreshToken: '',
  browserSession: null,
  expiresAt: 0,
};

const activeBlobUrls = new Set();
let sessionEpoch = 0;
let expiredNotifiedEpoch = -1;
let inFlightRefresh = null; // { epoch, promise }
let sessionExpiredHandler = null;

export const API_ERROR_MESSAGES = {
  1000: 'Thành công',
  1002: 'Thiếu thông tin bắt buộc. Vui lòng kiểm tra các trường được đánh dấu.',
  1003: 'Định dạng hoặc kiểu dữ liệu chưa đúng.',
  1004: 'Giá trị nhập không hợp lệ.',
  1006: 'Tệp vượt quá giới hạn dung lượng cho phép (tối đa 10 MiB).',
  1007: 'Tải tệp lên thất bại. Vui lòng thử lại.',
  1008: 'Vượt quá số lượng tệp hoặc ảnh tối đa cho phép (tối đa 10).',
  1009: 'Bạn không có quyền thực hiện thao tác này hoặc tài nguyên ngoài phạm vi cho phép.',
  1010: 'Thao tác đã được thực hiện trước đó hoặc trạng thái đối tượng đã thay đổi.',
  9992: 'Đối tượng không tồn tại hoặc không còn khả dụng.',
  9993: 'Mã OTP không đúng, đã hết hạn hoặc đã được sử dụng.',
  9994: 'Chưa có dữ liệu hoặc hồ sơ chưa đủ điều kiện trạng thái.',
  9995: 'Thông tin xác thực chưa đúng hoặc tài khoản chưa hợp lệ.',
  9996: 'Dữ liệu đã tồn tại (trùng số điện thoại, tên hoặc mã).',
  9998: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
  9999: 'Không thể xử lý yêu cầu lúc này. Vui lòng thử lại hoặc đối chiếu kết quả.',
};

export const ROLE_ID_TO_KEY = {
  1: 'admin',
  2: 'doctor',
  3: 'nurse',
  4: 'technician',
  8: 'patient',
};

export const ROLE_KEY_TO_LABEL = {
  admin: 'Quản trị',
  doctor: 'Bác sĩ',
  nurse: 'Điều dưỡng',
  technician: 'Kỹ thuật viên',
  patient: 'Bệnh nhân',
};

export const STATUS_LABELS = {
  draft: 'Bản nháp',
  pending: 'Chờ tiếp nhận',
  in_progress: 'Đang khám',
  completed: 'Đã hoàn tất',
  cancelled: 'Đã hủy',
};

export const GENDER_LABELS = {
  male: 'Nam',
  female: 'Nữ',
  other: 'Khác',
};

export const MILESTONE_LABELS = {
  start: 'Khởi phát (ban đầu)',
  peak: 'Đỉnh điểm',
  fading: 'Đang mờ dần',
  recovery: 'Hồi phục',
  resolved: 'Đã hết tổn thương',
  end: 'Kết thúc đợt',
};

export function roleKeyFromId(roleId) {
  return ROLE_ID_TO_KEY[Number(roleId)] || 'patient';
}

export function roleLabelFromKey(roleKey) {
  return ROLE_KEY_TO_LABEL[roleKey] || String(roleKey || 'Người dùng');
}

export function statusLabel(status) {
  return STATUS_LABELS[status] || String(status || '—');
}

export function genderLabel(gender) {
  return GENDER_LABELS[gender] || 'Chưa cập nhật';
}

export function milestoneLabel(code) {
  return MILESTONE_LABELS[code] || String(code || '—');
}

export function maskPhone(phone = '') {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length <= 4) return '••••';
  return `••••${digits.slice(-4)}`;
}

export function formatRecordCode(id) {
  if (id == null || id === '') return '—';
  return `HS-${String(id).padStart(2, '0')}`;
}

export function registerSessionExpiredHandler(fn) {
  sessionExpiredHandler = fn;
}

const browserAuthHeaders = { 'X-Mayday-Web-Session': '1' };
const browserAuthSupported = () => globalThis.isSecureContext === true;
const withBrowserAuthLock = (action, signal) =>
  globalThis.navigator?.locks?.request('mayday-browser-auth', { signal }, action) ?? action();

export async function loginWithPassword(body) {
  const options = { method: 'POST', body, skipAuth: true };
  if (!browserAuthSupported()) return apiRequest('/api/auth/login', options);
  return withBrowserAuthLock(() => apiRequest('/api/auth/login', { ...options, headers: browserAuthHeaders }));
}

export async function logoutSession() {
  const sessionId = tokenVault.browserSession;
  if (!sessionId) return apiRequest('/api/auth/logout', { method: 'POST', body: {} });
  return withBrowserAuthLock(() => apiRequest('/api/auth/logout', {
    method: 'POST', body: { session_id: sessionId }, skipAuth: true, headers: browserAuthHeaders,
    signal: AbortSignal.timeout(8000),
  }));
}

export async function restoreBrowserSession() {
  if (!browserAuthSupported()) return 'unavailable';
  const epoch = sessionEpoch;
  const signal = AbortSignal.timeout(8000);
  const options = { skipAuth: true, headers: browserAuthHeaders, signal };
  const status = await apiRequest('/api/auth/browser-session', options);
  if (!status.ok) return status.networkError || status.status >= 500 ? 'retry' : 'unavailable';
  if (status.data?.available !== true) return 'unavailable';
  try {
    return await withBrowserAuthLock(async () => {
      if (epoch !== sessionEpoch || hasActiveTokens()) return 'unavailable';
      const result = await apiRequest('/api/auth/refresh-token', { ...options, method: 'POST', body: {} });
      if (epoch !== sessionEpoch) return 'unavailable';
      if (result.ok && result.data?.browser_session && result.data?.token) {
        setAuthTokens(result.data);
        return 'restored';
      }
      return [9998,9995,9992].includes(result.code) ? 'unavailable' : 'retry';
    }, signal);
  } catch {
    return 'retry';
  }
}

export function setAuthTokens({ token, refresh_token, expired, browser_session } = {}) {
  sessionEpoch += 1;
  inFlightRefresh = null;
  tokenVault.accessToken = typeof token === 'string' ? token : '';
  tokenVault.refreshToken = typeof refresh_token === 'string' ? refresh_token : '';
  tokenVault.browserSession = /^\d+$/.test(browser_session ?? '') ? String(browser_session) : null;
  const ttlSec = Number(expired) || 3600;
  tokenVault.expiresAt = tokenVault.accessToken ? Date.now() + ttlSec * 1000 : 0;
}

function rotateTokensForEpoch(expectedEpoch, { token, refresh_token, expired, browser_session } = {}) {
  if (expectedEpoch !== sessionEpoch) return false;
  if (typeof token !== 'string' || !token) return false;
  if (tokenVault.browserSession) {
    if (browser_session !== tokenVault.browserSession) return false;
  } else if (typeof refresh_token !== 'string' || !refresh_token) return false;
  tokenVault.accessToken = token;
  tokenVault.refreshToken = refresh_token || '';
  const ttlSec = Number(expired) || 3600;
  tokenVault.expiresAt = Date.now() + ttlSec * 1000;
  return true;
}

export function hasActiveTokens() {
  return Boolean(tokenVault.accessToken);
}

export function getSessionEpoch() {
  return sessionEpoch;
}

export function revokeAllBlobUrls() {
  for (const url of activeBlobUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  activeBlobUrls.clear();
}

export function trackBlobUrl(url) {
  if (url) activeBlobUrls.add(url);
  return url;
}

export function releaseBlobUrl(url) {
  if (!url) return;
  activeBlobUrls.delete(url);
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore
  }
}

export function clearAuthTokens() {
  sessionEpoch += 1;
  tokenVault.accessToken = '';
  tokenVault.refreshToken = '';
  tokenVault.browserSession = null;
  tokenVault.expiresAt = 0;
  inFlightRefresh = null;
  revokeAllBlobUrls();
}

function notifySessionExpiredOnce(failedEpoch) {
  if (failedEpoch !== sessionEpoch) return;
  if (expiredNotifiedEpoch === failedEpoch) return;
  expiredNotifiedEpoch = failedEpoch;
  clearAuthTokens();
  if (sessionExpiredHandler) sessionExpiredHandler();
}

export function formatApiError(code, fallbackMessage = '') {
  const num = Number(code);
  const mapped = API_ERROR_MESSAGES[num];
  if (mapped) return `${mapped} (Mã ${num})`;
  return fallbackMessage || `Yêu cầu không thành công (Mã ${code})`;
}

// Single-flight shared refresh scoped strictly by sessionEpoch and failedAccessToken.
// - Never resurrects a session cleared/logged out while refresh was in flight.
// - If another request already rotated accessToken (currentToken !== failedAccessToken),
//   returns true immediately so caller retries once without triggering a second refresh.
export async function refreshSessionShared(expectedEpoch = sessionEpoch, failedAccessToken = '') {
  if (expectedEpoch !== sessionEpoch) return false;
  if (!canRefresh()) return false;
  if (failedAccessToken && tokenVault.accessToken && tokenVault.accessToken !== failedAccessToken) {
    return true;
  }
  if (inFlightRefresh && inFlightRefresh.epoch === expectedEpoch) {
    return inFlightRefresh.promise;
  }

  const myEpoch = expectedEpoch;
  const currentRefresh = tokenVault.refreshToken;
  const currentBrowserSession = tokenVault.browserSession;
  const promise = (async () => {
    try {
      if (currentBrowserSession) {
        const signal = AbortSignal.timeout(8000);
        return await withBrowserAuthLock(async () => {
          if (sessionEpoch !== myEpoch) return false;
          const result = await apiRequest('/api/auth/refresh-token', {
            method: 'POST', body: { session_id: currentBrowserSession }, skipAuth: true,
            headers: browserAuthHeaders, signal,
          });
          return result.ok && rotateTokensForEpoch(myEpoch, result.data);
        }, signal);
      }
      const res = await fetch('/api/auth/refresh-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ refresh_token: currentRefresh }),
        cache: 'no-store',
      });
      if (sessionEpoch !== myEpoch) return false;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return false;
      const json = await res.json();
      if (sessionEpoch !== myEpoch) return false;
      if (Number(json.code) === 1000 && json.data?.token && json.data?.refresh_token) {
        return rotateTokensForEpoch(myEpoch, json.data);
      }
      return false;
    } catch {
      return false;
    } finally {
      if (inFlightRefresh && inFlightRefresh.promise === promise) {
        inFlightRefresh = null;
      }
    }
  })();

  inFlightRefresh = { epoch: myEpoch, promise };
  return promise;
}

const canRefresh = () => Boolean(tokenVault.refreshToken || tokenVault.browserSession);

function shouldAttemptRefresh(urlPath, skipAuth, retried, reqEpoch) {
  if (skipAuth || retried) return false;
  if (reqEpoch !== sessionEpoch) return false;
  const noRefreshPaths = [
    '/api/auth/login',
    '/api/auth/logout',
    '/api/auth/browser-session',
    '/api/auth/signup',
    '/api/auth/refresh-token',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
  ];
  return !noRefreshPaths.includes(urlPath) && canRefresh();
}

export async function apiRequest(
  path,
  { method = 'GET', body = null, headers: extraHeaders = null, skipAuth = false, signal, _retried = false } = {}
) {
  const reqEpoch = sessionEpoch;
  const sentToken = !skipAuth ? tokenVault.accessToken : '';
  const headers = { Accept: 'application/json', ...(extraHeaders || {}) };
  if (sentToken) {
    headers.Authorization = `Bearer ${sentToken}`;
  }
  if (body !== null && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === null ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      cache: 'no-store',
      signal,
    });
  } catch {
    return {
      ok: false,
      code: 9999,
      rawMessage: 'Network error',
      message: 'Mất kết nối mạng tới máy chủ. Dữ liệu đang nhập vẫn được giữ lại; hãy đối chiếu kết quả trước khi gửi lại.',
      data: null,
      total: undefined,
      status: 0,
      networkError: true,
    };
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (res.status === 401 && shouldAttemptRefresh(path, skipAuth, _retried, reqEpoch)) {
      const refreshed = await refreshSessionShared(reqEpoch, sentToken);
      if (refreshed && reqEpoch === sessionEpoch) {
        return apiRequest(path, { method, body, headers: extraHeaders, skipAuth, signal, _retried: true });
      }
      if (reqEpoch === sessionEpoch) notifySessionExpiredOnce(reqEpoch);
      return { ok: false, code: 9998, message: formatApiError(9998), data: null, status: res.status };
    }
    return {
      ok: false,
      code: 9999,
      rawMessage: 'Non-JSON response',
      message: 'Phản hồi máy chủ không đúng định dạng JSON (Mã 9999)',
      data: null,
      status: res.status,
    };
  }

  let json;
  try { json=await res.json(); } catch { json=null; }
  if(!json || typeof json!=='object'){
    return {ok:false,code:9999,rawMessage:'Invalid JSON response',message:'Không đọc được phản hồi máy chủ. Vui lòng thử lại.',data:null,status:res.status};
  }
  const code = Number(json.code);

  if ((code === 9998 || res.status === 401) && shouldAttemptRefresh(path, skipAuth, _retried, reqEpoch)) {
    const refreshed = await refreshSessionShared(reqEpoch, sentToken);
    if (refreshed && reqEpoch === sessionEpoch) {
      return apiRequest(path, { method, body, headers: extraHeaders, skipAuth, signal, _retried: true });
    }
    if (reqEpoch === sessionEpoch) notifySessionExpiredOnce(reqEpoch);
    return {
      ok: false,
      code: 9998,
      rawMessage: json.message || '',
      message: formatApiError(9998),
      data: null,
      status: res.status,
    };
  }

  const ok = code === 1000;
  const message = res.status === 503 && json.reason === 'database_schema'
    ? 'Chức năng này cần cập nhật cấu trúc hoặc quyền truy cập cơ sở dữ liệu.'
    : formatApiError(code, json.message);
  return {
    ok,
    code,
    rawMessage: json.message || '',
    message: ok ? (json.message || 'Thành công') : message,
    data: json.data,
    total: json.total,
    sortApplied: json.sort_applied,
    statusCounts: json.status_counts,
    roleTree: json.role_tree,
    status: res.status,
  };
}

export async function fetchAuthorizedImageBlobUrl(attachmentId, _retried = false) {
  const reqEpoch = sessionEpoch;
  const sentToken = tokenVault.accessToken;
  const headers = {};
  if (sentToken) {
    headers.Authorization = `Bearer ${sentToken}`;
  }
  const url = `/api/image-attachments/view/${encodeURIComponent(attachmentId)}`;
  const res = await fetch(url, { headers, cache: 'no-store' });
  const contentType = res.headers.get('content-type') || '';

  if (contentType.includes('application/json') || res.status === 401) {
    const errJson = contentType.includes('application/json')
      ? await res.json().catch(() => ({ code: 9999 }))
      : { code: 9998 };
    const code = Number(errJson.code || (res.status === 401 ? 9998 : 9999));
    if ((code === 9998 || res.status === 401) && !_retried && reqEpoch === sessionEpoch && canRefresh()) {
      const refreshed = await refreshSessionShared(reqEpoch, sentToken);
      if (refreshed && reqEpoch === sessionEpoch) return fetchAuthorizedImageBlobUrl(attachmentId, true);
      if (reqEpoch === sessionEpoch) notifySessionExpiredOnce(reqEpoch);
    }
    throw new Error(formatApiError(code, errJson.message));
  }

  if (!res.ok || !contentType.startsWith('image/')) {
    throw new Error('Không thể xác minh nội dung hình ảnh từ máy chủ (Mã 9999)');
  }

  const blob = await res.blob();
  if (reqEpoch !== sessionEpoch) {
    throw new Error('Phiên đăng nhập đã thay đổi trong lúc tải ảnh.');
  }
  return trackBlobUrl(URL.createObjectURL(blob));
}

export async function hydrateAuthImages(container, localTrackedUrls = null) {
  const imgs = container.querySelectorAll('img[data-auth-img]');
  for (const imgEl of imgs) {
    const id = imgEl.dataset.authImg;
    if (!id) continue;
    try {
      const blobUrl = await fetchAuthorizedImageBlobUrl(id);
      if (localTrackedUrls) localTrackedUrls.push(blobUrl);
      imgEl.src = blobUrl;
    } catch (err) {
      imgEl.alt = err?.message || 'Không có quyền tải ảnh';
    }
  }
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()} ${hh}:${mi}`;
}

export function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

export function formatDateOffset(offsetDays) {
  return new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
}

export function renderSkeleton(title = 'Đang tải dữ liệu...') {
  return `
    <div class="card" aria-busy="true" aria-label="${escapeHtml(title)}">
      <div class="skeleton-line" style="width:38%; height:22px;"></div>
      <div class="skeleton-line" style="width:88%;"></div>
      <div class="skeleton-line" style="width:74%;"></div>
      <div class="skeleton-line" style="width:60%;"></div>
    </div>
  `;
}

export function announce(message) {
  const el = document.getElementById('live-announcer');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => {
    el.textContent = message;
  }, 20);
}

export function showToast(message, type = 'info') {
  announce(message);
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  const appearance = {
    error: ['toast-error', '!'],
    success: ['toast-success', '✓'],
    warn: ['toast-warning', '!'],
  };
  const [modifier, symbol] = Object.hasOwn(appearance, type) ? appearance[type] : ['', 'i'];
  el.className = modifier ? `toast ${modifier}` : 'toast';
  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = symbol;
  const label = document.createElement('span');
  label.className = 'toast-message';
  label.textContent = message;
  el.append(icon, label);
  container.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

// --- Accessible Modal / Sheet Dialog with Focus Trap & Background Inert ---
let activeDialogCleanup = null;

export function closeDialog() {
  if (activeDialogCleanup) {
    const fn = activeDialogCleanup;
    activeDialogCleanup = null;
    fn();
  }
}

const dialogSizes = { lg: 'modal-lg', compact: 'modal-compact', preview: 'modal-preview', lesion: 'modal-lesion', image: 'modal-image-viewer' };
const dialogFocusable = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]';

export function dialogDetails(rows) {
  return `<dl class="preview-details">${rows.map(([label, value]) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value ?? '—')}</dd></div>`).join('')}</dl>`;
}

export function openDialog({
  title, description = '', kicker = '', bodyHtml = '', footerButtons = [], size = '',
  onMount = null, opener = null, dismissOnBackdrop = false, initialFocus = null, onClose = null,
}) {
  closeDialog();
  const root = document.getElementById('dialog-root');
  const previousFocus = opener || document.activeElement;
  const background = ['app-shell', 'md-footer'].map((id) => document.getElementById(id)).filter(Boolean);
  const previousInert = background.map((node) => node.inert);

  root.innerHTML = `
    <div class="modal-card ${Object.hasOwn(dialogSizes, size) ? dialogSizes[size] : ''}" role="dialog" aria-modal="true" aria-labelledby="dlg-title"
      ${description ? 'aria-describedby="dlg-description"' : ''} tabindex="-1">
      <div class="modal-header">
        <div>
          ${kicker ? `<p class="modal-kicker">${escapeHtml(kicker)}</p>` : ''}
          <h2 id="dlg-title">${escapeHtml(title)}</h2>
          ${description ? `<p id="dlg-description" class="modal-description">${escapeHtml(description)}</p>` : ''}
        </div>
        <button type="button" class="icon-btn" data-dlg-close aria-label="Đóng hộp thoại">×</button>
      </div>
      <div class="modal-body" id="dlg-body">${bodyHtml}</div>
      ${
        footerButtons.length
          ? `<div class="modal-footer" id="dlg-footer">${footerButtons
              .map(
                (b, idx) =>
                  `<button type="button" class="btn ${b.variant || 'btn-outline'}" data-dlg-btn="${idx}">${escapeHtml(
                    b.label
                  )}</button>`
              )
              .join('')}</div>`
          : ''
      }
    </div>
  `;
  root.hidden = false;
  background.forEach((node) => { node.inert = true; });
  document.body.classList.add('has-open-dialog');

  const card = root.querySelector('.modal-card');
  const blobUrlsToRevoke = [];
  const registerBlobUrl = (url) => {
    if (card.isConnected) blobUrlsToRevoke.push(url);
    else releaseBlobUrl(url);
  };
  const tabbable = () => [...card.querySelectorAll(dialogFocusable)].filter(
    (node) => node.tabIndex >= 0 && !node.matches(':disabled') && node.getClientRects().length,
  );
  let startedOnBackdrop = false;
  const onPointerDown = (event) => { startedOnBackdrop = event.target === root; };
  const onBackdrop = (event) => {
    if (startedOnBackdrop && event.target === root) closeDialog();
  };

  const cleanup = () => {
    for (const u of blobUrlsToRevoke) releaseBlobUrl(u);
    document.removeEventListener('keydown', onKeyDown);
    root.removeEventListener('pointerdown', onPointerDown);
    root.removeEventListener('click', onBackdrop);
    root.hidden = true;
    root.innerHTML = '';
    background.forEach((node, index) => { node.inert = previousInert[index]; });
    document.body.classList.remove('has-open-dialog');
    try { onClose?.(); } catch { /* Restoring focus must not depend on optional cleanup. */ }
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected && previousFocus.getClientRects().length) {
      previousFocus.focus();
    } else {
      const heading = document.querySelector('#view-root .page-title') || document.getElementById('main-content');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDialog();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = tabbable();
      if (!focusables.length) { e.preventDefault(); card.focus(); return; }
      const first = focusables[0];
      const last = focusables.at(-1);
      const outside = !focusables.includes(document.activeElement);
      if (e.shiftKey && (outside || document.activeElement === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (outside || document.activeElement === last)) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  document.addEventListener('keydown', onKeyDown);
  if (dismissOnBackdrop) {
    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('click', onBackdrop);
  }
  activeDialogCleanup = cleanup;

  root.querySelector('[data-dlg-close]')?.addEventListener('click', () => closeDialog());
  footerButtons.forEach((btn, idx) => {
    const el = root.querySelector(`[data-dlg-btn="${idx}"]`);
    if (!el) return;
    el.addEventListener('click', async () => {
      if (btn.onClick) {
        el.disabled = true;
        try {
          const keepOpen = await btn.onClick(root, { registerBlobUrl });
          if (!card.isConnected) return;
          if (keepOpen === true) {
            el.disabled = false;
            return;
          }
        } catch (err) {
          if (!card.isConnected) return;
          el.disabled = false;
          showToast(err?.message || 'Thao tác thất bại', 'error');
          return;
        }
      }
      closeDialog();
    });
  });

  if (onMount) {
    onMount(root, { registerBlobUrl, close: () => { if (card.isConnected) closeDialog(); } });
  }

  if (card.isConnected && !card.contains(document.activeElement)) {
    const controls = tabbable();
    const target = (initialFocus && controls.find((node) => node.matches(initialFocus)))
      || controls.find((node) => node.matches('input, select, textarea'))
      || controls.find((node) => node.matches('[data-dlg-btn]'))
      || controls[0]
      || card;
    target.focus({ preventScroll: true });
  }
}

export function confirmDialog({ title, message, description, subject, confirmLabel = 'Xác nhận', cancelLabel = 'Hủy', danger = false, opener = null }) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (val) => {
      if (resolved) return;
      resolved = true;
      resolve(val);
    };
    openDialog({
      title,
      description,
      bodyHtml: `${subject ? `<div class="modal-identity">
        <span class="identity-mark" aria-hidden="true">${escapeHtml(subject.initials)}</span>
        <div><strong>${escapeHtml(subject.name)}</strong>${subject.detail ? `<small>${escapeHtml(subject.detail)}</small>` : ''}</div>
      </div>` : ''}${message ? `<p>${escapeHtml(message)}</p>` : ''}`,
      opener,
      size: 'compact',
      initialFocus: '[data-dlg-btn="0"]',
      footerButtons: [
        { label: cancelLabel, variant: 'btn-outline', onClick: () => finish(false) },
        { label: confirmLabel, variant: danger ? 'btn-danger' : 'btn-primary', onClick: () => finish(true) },
      ],
    });
    const origCleanup = activeDialogCleanup;
    activeDialogCleanup = () => {
      if (origCleanup) origCleanup();
      finish(false);
    };
  });
}

export function confirmUnsavedLeave(opener = null) {
  return confirmDialog({
    title: 'Rời khỏi biểu mẫu chưa lưu?',
    message: 'Bạn có thay đổi chưa lưu trong bộ nhớ phiên. Chọn "Tiếp tục chỉnh sửa" để ở lại hoặc "Bỏ thay đổi" để rời đi.',
    confirmLabel: 'Bỏ thay đổi',
    cancelLabel: 'Tiếp tục chỉnh sửa',
    danger: true,
    opener,
  });
}
