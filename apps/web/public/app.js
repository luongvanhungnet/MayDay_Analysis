import { renderAdminOverviewView } from './views/admin-overview.js';
import { setupShell, syncShell } from './shell-kit.js';
import { createPatientGuide } from './patient-guide.js';
import { contactLink, icon } from './ui-kit.js';
import { isUnreadNotification, markNotificationRead, notificationDestination, openRecordNotification, readUnreadCount } from './notification-links.js';
import { createHeaderPopovers } from './header-popovers.js';
import {
  apiRequest,
  hasActiveTokens,
  restoreBrowserSession,
  logoutSession,
  clearAuthTokens,
  registerSessionExpiredHandler,
  escapeHtml,
  showToast,
  closeDialog,
  confirmUnsavedLeave,
} from './api.js';
import {
  appState,
  navigate,
  registerRenderCallback,
  initHistoryListener,
  getDefaultHomeForRole,
  currentRouteUrl,
  getCurrentOrigin,
  clearSessionMemory,
  isFormDirty,
} from './router.js';
import {
  normalizeProfileUser,
  setAuthBanner,
  renderLoginView,
  renderSignupView,
  renderForgotPasswordView,
  renderProfileView,
  renderNotificationsView,
} from './views/auth.js';
import {
  renderAdminFacilitiesView,
  renderAdminUsersView,
  renderAdminRolesView,
  renderAdminTemplatesListView,
  renderAdminTemplateDetailView,
} from './views/admin.js';
import {
  renderPatientOverviewView,
  renderPatientRecordsView,
  renderIntakeFlowView,
  renderImageLibraryView,
  renderPatientUas7View,
  renderPatientLesionsView,
} from './views/patient.js';
import {
  renderStaffQueueView,
  renderPatientSearchView,
  renderPatientHistoryView,
} from './views/staff.js';
import { renderClinicalRecordView } from './views/record.js';
import { renderAssignedDoctor } from './views/record-actions.js';
import { ORDER_TRACKING_NAV, renderOrderTracking } from './views/order-tracking.js';
import { renderTemplateStudio } from './views/template-studio.js';

const viewRoot = document.getElementById('view-root');
const appShell = document.getElementById('app-shell');
const appHeader = document.getElementById('app-header');
const headerHomeLink = document.getElementById('md-home-link');
function headerHomeForRole(role) {
  if(role==='patient')return '/patient/overview';
  if(role==='admin')return '/admin/overview';
  return getDefaultHomeForRole(role);
}
headerHomeLink.addEventListener('click',event=>{
  if(!appState.user||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();
  const home=headerHomeForRole(appState.user.role);
  if(currentRouteUrl()!==home)void navigate(home);
});
const navLinksEl = document.getElementById('nav-links');
const headerNotiBtn = document.getElementById('btn-header-notifications');
const headerNotiBadge = document.getElementById('header-noti-badge');
const headerProfileBtn = document.getElementById('btn-header-profile');
const patientContact = document.getElementById('patient-contact-call');
patientContact.innerHTML = contactLink();
const envModePill = document.getElementById('env-mode-pill');

const HEADER_TOOLS = [
  { path: '/notifications', label: 'Thông báo' },
  { path: '/profile', label: 'Hồ sơ cá nhân' },
];
function openProfile() {
  return navigate('/profile', {
    origin: { type: 'caller', label: 'Quay lại', path: window.location.pathname },
  });
}

function getRoleNavItems(role) {
  if (role === 'admin') {
    return [
      { path: '/admin/overview', label: 'Tổng quan' },
      { path: '/admin/facilities', label: 'Cơ sở y tế' },
      { path: '/admin/users', label: 'Tài khoản & Phân công' },
      { path: '/admin/roles', label: 'Vai trò & Quyền' },
      { path: '/admin/templates', label: 'Mẫu phiếu' },
      { path: '/staff/queue', label: 'Hàng đợi khám' },
    ];
  }
  if (role === 'patient') {
    return [
      { path: '/patient/overview', label: 'Tổng quan' },
      { path: '/patient/records', label: 'Hồ sơ của tôi' },
      { path: '/patient/tracking/uas7', label: 'Theo dõi · UAS7' },
      { path: '/patient/tracking/lesions', label: 'Theo dõi · Tổn thương' },
      ...ORDER_TRACKING_NAV,
    ];
  }
  if (role === 'nurse') {
    return [
      { path: '/staff/queue', label: 'Hàng đợi khám' },
      ...ORDER_TRACKING_NAV,
    ];
  }
  if (role === 'doctor') {
    return [
      { path: '/staff/queue', label: 'Hàng đợi khám' },
      { path: '/staff/patients', label: 'Bệnh nhân' },
      ...(appState.nativeSchema ? [{ path: '/staff/templates', label: 'Mẫu khám' }] : []),
      ...ORDER_TRACKING_NAV,
    ];
  }
  return [];
}

const navGlyph = {
  '/patient/overview':'chart', '/patient/records':'record', '/patient/tracking/uas7':'chart', '/patient/tracking/lesions':'layers',
  '/care/prescriptions':'record', '/care/labs':'chart', '/staff/queue':'queue',
  '/staff/patients':'user', '/staff/templates':'record', '/admin/facilities':'building',
  '/admin/overview':'chart', '/admin/users':'team', '/admin/roles':'shield', '/admin/templates':'record'
};
const patientCopyIcons = {
  '/patient/overview': 'home',
  '/patient/records': 'folder',
  '/patient/tracking/uas7': 'pulse',
  '/patient/tracking/lesions': 'photo',
};
const headerDateFormat = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh',
});
function sectionLabel(path) {
  if (path === '/care/prescriptions') return 'Theo dõi toa thuốc';
  if (path === '/care/labs') return 'Theo dõi xét nghiệm';
  if (path.startsWith('/records/')) return 'Chi tiết hồ sơ';
  if (path.startsWith('/patient/intake')) return 'Tiếp nhận';
  if (path.startsWith('/patient/tracking/')) return 'Theo dõi';
  if (path.startsWith('/staff/patients/')) return 'Lịch sử khám';
  if (path.startsWith('/admin/templates/')) return 'Chi tiết mẫu';
  return ({ '/patient/overview':'Tổng quan', '/patient/records':'Hồ sơ của tôi', '/staff/queue':'Hàng đợi khám', '/library':'Hình ảnh',
    '/notifications':'Hộp thư', '/profile':'Tài khoản', '/admin/overview':'Tổng quan', '/admin/facilities':'Tổ chức',
    '/admin/users':'Tài khoản', '/admin/roles':'Phân quyền', '/admin/templates':'Biểu mẫu',
    '/staff/templates':'Biểu mẫu', '/staff/patients':'Bệnh nhân' })[path] || 'Chi tiết';
}
// Body styles are independent from the shared header and its role-based menu.
const workspaceTitles = Object.freeze({
  patient: 'Cổng bệnh nhân',
  doctor: 'Không gian bác sĩ',
  nurse: 'Không gian điều dưỡng',
  admin: 'Không gian quản trị',
});
function hasFigmaBody(role, path) {
  if (!['patient', 'doctor', 'nurse'].includes(role)) return false;
  return path === '/profile' || path === '/notifications' ||
    /^\/(?:patient\/(?:overview|records|intake(?:\/[^/]+)?|tracking\/(?:uas7|lesions))|staff\/(?:queue|patients(?:\/[^/]+)?|templates)|records\/[^/]+)$/.test(path);
}
function syncHeader(currentPath) {
  popovers.close(true);
  const user = appState.user;
  patientGuide.sync(user);
  const context = document.getElementById('view-context');
  patientContact.hidden = user?.role !== 'patient' || !patientContact.firstElementChild;
  const items = user ? getRoleNavItems(user.role) : [];
  syncShell(user, user ? [...items, ...HEADER_TOOLS] : []);
  context.hidden = !user;
  appShell.classList.toggle('is-public', !user);
  appShell.classList.toggle('is-admin', user?.role === 'admin');
  const figmaBody = hasFigmaBody(user?.role, currentPath);
  appShell.classList.toggle('is-copy-view', figmaBody);
  if (!user) {
    appHeader.hidden = true;
    navLinksEl.replaceChildren();
    return;
  }

  appHeader.hidden = false;
  headerHomeLink.setAttribute('href',headerHomeForRole(user.role));
  const date = new Date();
  const headerDate = document.getElementById('header-date-text');
  headerDate.textContent = headerDateFormat.format(date);
  headerDate.parentElement.dateTime = date.toISOString();
  if (envModePill) envModePill.hidden = !appState.fixtureConfig.fixtureMode;

  document.getElementById('workspace-label').textContent = workspaceTitles[user.role] ?? user.roleLabel;
  document.getElementById('section-label').textContent = sectionLabel(currentPath);
  for (const [route, button] of [['/notifications', headerNotiBtn], ['/profile', headerProfileBtn]]) {
    if (currentPath === route) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  updateNotificationBadge();

  const navFocus = navLinksEl.contains(document.activeElement) ? document.activeElement.dataset.navPath : null;
  const navScrollLeft = navLinksEl.scrollLeft;
  const underRecord = /^\/records\/[^/]+(?:\/doctor)?$/.test(currentPath);
  const recordOrigin = underRecord ? getCurrentOrigin() : null;
  const inPatientHistory = ['patient-history','patient-search'].includes(recordOrigin?.type) || recordOrigin?.path?.startsWith('/staff/patients/');
  const inOrderTracking = recordOrigin?.type === 'order-tracking' && items.some(it=>it.path===recordOrigin.path);
  const adminPatientHistory = user.role === 'admin' && currentPath.startsWith('/staff/patients/');
  const fallbackActive = inOrderTracking ? recordOrigin.path : adminPatientHistory ? '/staff/queue' : underRecord
    ? (user.role==='patient' ? '/patient/records' : inPatientHistory && items.some(it=>it.path==='/staff/patients') ? '/staff/patients' : '/staff/queue')
    : '';
  navLinksEl.innerHTML = items
    .map((it) => {
      const parentActive = fallbackActive === it.path;
      const directActive = currentPath === it.path || (it.path !== '/' && currentPath.startsWith(`${it.path}/`));
      const isActive = directActive || parentActive;
      const patientIcon = user.role === 'patient' && patientCopyIcons[it.path];
      const navImage = patientIcon ? `copy-patient-${patientIcon}` : null;
      return `
        <button type="button" class="nav-item ${isActive ? 'active' : ''}" ${isActive ? 'aria-current="'+(directActive?'page':'location')+'"' : ''} data-nav-path="${escapeHtml(it.path)}">
          ${navImage ? `<img class="admin-nav-icon" src="${new URL(`./figma-ui/${navImage}.svg`, import.meta.url).href}" width="18" height="18" alt="">` : icon(navGlyph[it.path])}<span>${escapeHtml(it.label)}</span>
        </button>
      `;
    })
    .join('');

  navLinksEl.scrollLeft = navScrollLeft;
  navLinksEl.querySelectorAll('[data-nav-path]').forEach((btn) => {
    if (btn.dataset.navPath === navFocus) btn.focus({ preventScroll:true });
    btn.addEventListener('click', async () => {
      await navigate(btn.dataset.navPath);
    });
  });
  const activeTab = navLinksEl.querySelector('[aria-current]');
  if (activeTab) {
    const viewport = navLinksEl.getBoundingClientRect();
    const item = activeTab.getBoundingClientRect();
    if (item.left < viewport.left) navLinksEl.scrollLeft -= viewport.left - item.left;
    else if (item.right > viewport.right) navLinksEl.scrollLeft += item.right - viewport.right;
  }
}

async function hydrateSessionProfile({onProfileFailure} = {}) {
  if (!hasActiveTokens()) {
    appState.user = null;
    return false;
  }
  const [profRes, exactUnread] = await Promise.all([
    apiRequest('/api/profile', { signal: AbortSignal.timeout(8000) }),
    readUnreadCount(AbortSignal.timeout(7000)),
  ]);
  if (!profRes.ok) {
    onProfileFailure?.(profRes);
    clearAuthTokens();
    appState.user = null;
    return false;
  }
  appState.user = normalizeProfileUser(profRes.data);
  if (exactUnread !== null) appState.unreadCount = exactUnread;
  else {
    const notiRes = await apiRequest('/api/notifications?page=1&limit=20', {signal:AbortSignal.timeout(6000)});
    if (notiRes.ok && Array.isArray(notiRes.data)) appState.unreadCount = notiRes.data.filter(isUnreadNotification).length;
  }
  return true;
}

function renderAccessDenied(path) {
  const home = getDefaultHomeForRole(appState.user?.role);
  viewRoot.innerHTML = `
    <div class="card">
      <h1 class="page-title">Không có quyền truy cập</h1>
      <div class="inline-notice notice-danger" role="alert" style="margin:12px 0;">
        Vai trò <strong>${escapeHtml(appState.user?.roleLabel || '')}</strong> không được phép mở trang <code>${escapeHtml(path)}</code>.
      </div>
      <button type="button" id="btn-denied-home" class="btn btn-primary btn-sm">Về trang chính của vai trò</button>
    </div>
  `;
  viewRoot.querySelector('#btn-denied-home').addEventListener('click', () => navigate(home, { replace: true }));
}

const routeProgress = document.getElementById('route-progress');
let renderCycle = 0;

function setPageBusy(busy) {
  routeProgress.hidden = !busy;
  viewRoot.setAttribute('aria-busy', String(busy));
}

async function renderRoute(pathname, options) {
  closeDialog();
  const cycle = ++renderCycle;
  setPageBusy(true);
  try {
    return await renderPage(pathname, {...options, isCurrent:()=>cycle===renderCycle});
  } catch {
    if (cycle !== renderCycle) return;
    viewRoot.innerHTML = '<div class="inline-notice notice-danger" role="alert">Không tải được trang này. Vui lòng kiểm tra kết nối rồi thử lại.</div>';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn btn-outline';
    retry.textContent = 'Thử lại';
    retry.addEventListener('click', () => { void renderRoute(window.location.pathname); });
    viewRoot.append(retry);
    return false;
  } finally {
    if(cycle===renderCycle)setPageBusy(false);
  }
}

async function renderPage(pathname, { forceReadback = false, isCurrent } = {}) {
  let path = pathname || '/';
  const publicRoutes = ['/login', '/signup', '/forgot-password'];

  if (!appState.user && !publicRoutes.includes(path)) {
    if (path !== '/') {
      appState.postLoginRedirect = currentRouteUrl();
    }
    syncHeader('/login');
    window.history.replaceState(window.history.state, '', '/login');
    await renderLoginView(viewRoot, hydrateSessionProfile);
    return;
  }

  if (appState.user && (path === '/' || publicRoutes.includes(path))) {
    path = getDefaultHomeForRole(appState.user.role);
    window.history.replaceState(window.history.state, '', path);
  }

  syncHeader(path);

  // Public routes
  if (path === '/login') return renderLoginView(viewRoot, hydrateSessionProfile);
  if (path === '/signup') return renderSignupView(viewRoot);
  if (path === '/forgot-password') return renderForgotPasswordView(viewRoot);

  // Shared authenticated routes
  if (path === '/profile') {
    return renderProfileView(viewRoot, () => syncHeader('/profile'));
  }
  if (path === '/notifications') {
    return renderNotificationsView(viewRoot, updateNotificationBadge);
  }
  if (path === '/library') {
    return renderImageLibraryView(viewRoot);
  }

  if (path === '/care/prescriptions' || path === '/care/labs') {
    if (!['patient', 'nurse', 'doctor'].includes(appState.user.role)) return renderAccessDenied(path);
    return renderOrderTracking(viewRoot, path === '/care/prescriptions' ? 'prescriptions' : 'labs');
  }

  // Record detail: /records/:id
  const doctorMatch = path.match(/^\/records\/(\d+)\/doctor$/);
  if (doctorMatch) return renderAssignedDoctor(viewRoot, doctorMatch[1]);
  const recMatch = path.match(/^\/records\/([^/]+)$/);
  if (recMatch) {
    return renderClinicalRecordView(viewRoot, decodeURIComponent(recMatch[1]), isCurrent);
  }

  // Admin routes
  if (path === '/admin/overview') {
    if (appState.user.role !== 'admin') return renderAccessDenied(path);
    return renderAdminOverviewView(viewRoot);
  }
  if (path === '/admin/facilities') {
    if (appState.user.role !== 'admin') return renderAccessDenied(path);
    return renderAdminFacilitiesView(viewRoot);
  }
  if (path === '/admin/users') {
    if (appState.user.role !== 'admin') return renderAccessDenied(path);
    return renderAdminUsersView(viewRoot);
  }
  if (path === '/admin/roles') {
    if (appState.user.role !== 'admin') return renderAccessDenied(path);
    return renderAdminRolesView(viewRoot);
  }
  if (path === '/admin/templates') {
    if (appState.user.role !== 'admin') return renderAccessDenied(path);
    return renderAdminTemplatesListView(viewRoot);
  }
  const tplMatch = path.match(/^\/admin\/templates\/([^/]+)$/);
  if (tplMatch) {
    if (appState.user.role !== 'admin') return renderAccessDenied(path);
    return renderAdminTemplateDetailView(viewRoot, decodeURIComponent(tplMatch[1]));
  }

  // Patient routes
  if (path === '/patient/overview') {
    if (appState.user.role !== 'patient') return renderAccessDenied(path);
    return renderPatientOverviewView(viewRoot);
  }
  if (path === '/patient/records') {
    if (appState.user.role !== 'patient') return renderAccessDenied(path);
    return renderPatientRecordsView(viewRoot);
  }
  if (path === '/patient/intake' || path.startsWith('/patient/intake/')) {
    if (appState.user.role === 'admin') return renderAccessDenied(path);
    const subStep = path === '/patient/intake' ? 'screening' : path.slice('/patient/intake/'.length);
    return renderIntakeFlowView(viewRoot, subStep);
  }
  if (path === '/patient/tracking/uas7') {
    if (appState.user.role !== 'patient') return renderAccessDenied(path);
    return renderPatientUas7View(viewRoot);
  }
  if (path === '/patient/tracking/lesions') {
    if (appState.user.role !== 'patient') return renderAccessDenied(path);
    return renderPatientLesionsView(viewRoot);
  }

  // Staff routes
  if (path === '/staff/queue') {
    if (appState.user.role === 'patient') return renderAccessDenied(path);
    return renderStaffQueueView(viewRoot);
  }
  if (path === '/staff/patients') {
    return renderPatientSearchView(viewRoot, { forceReadback });
  }
  if (path === '/staff/templates' && appState.nativeSchema) {
    if (appState.user.role !== 'doctor') return renderAccessDenied(path);
    return renderTemplateStudio(viewRoot);
  }
  const patHistMatch = path.match(/^\/staff\/patients\/([^/]+)$/);
  if (patHistMatch) {
    if (appState.user.role === 'patient') return renderAccessDenied(path);
    return renderPatientHistoryView(viewRoot, decodeURIComponent(patHistMatch[1]));
  }

  const home = getDefaultHomeForRole(appState.user.role);
  await navigate(home, { replace: true, skipDirtyCheck: true });
}

// ---- Global Shell Controls ----
function updateNotificationBadge() {
  const unread = appState.unreadCount;
  headerNotiBadge.textContent = unread > 99 ? '99+' : String(unread);
  headerNotiBadge.hidden = unread <= 0;
  headerNotiBtn.setAttribute('aria-label', unread > 0 ? `Hộp thư thông báo · ${unread} chưa đọc` : 'Hộp thư thông báo');
}

const popovers = createHeaderPopovers({
  getUser: () => appState.user,
  openProfile,
  openInbox: () => navigate('/notifications'),
  openItem: async (item) => {
    if (notificationDestination(item).recordId) {
      await openRecordNotification(item,updateNotificationBadge);
      return;
    }
    // A system notice without a linked page opens its own inbox detail.
    const cache = appState.viewCache.notifications;
    cache.page = 1;
    cache.selectedId = String(item.id);
    if (await navigate('/notifications')) {
      await markNotificationRead(item,() => {
        updateNotificationBadge();
        document.getElementById('noti-detail-panel')?.dispatchEvent(new CustomEvent('notice-read',{detail:String(item.id)}));
      });
    }
  },
  updateUnread: (unread) => { appState.unreadCount = unread; updateNotificationBadge(); },
});
const patientGuide = createPatientGuide({
  navigate: path => path === '/profile' ? openProfile() : navigate(path),
  beforeOpen: () => popovers.close(false),
});
setupShell(path => path === '/profile' ? openProfile() : navigate(path));

const logout = document.getElementById('btn-logout');
logout.addEventListener('click', async () => {
  popovers.close(true);
  if (hasUnsavedViewInput() && !(await confirmUnsavedLeave(headerProfileBtn))) return;
  logout.disabled = true;
  try {
    const result = await logoutSession();
    if (!result.ok && result.code !== 9998) {
      showToast('Chưa xác nhận đăng xuất được. Vui lòng thử lại.', 'error');
      return;
    }
    clearAuthTokens();
    clearSessionMemory();
    showToast('Đã đăng xuất', 'success');
    await navigate('/login', { replace: true, skipDirtyCheck: true });
  } finally {
    logout.disabled = false;
  }
});

registerSessionExpiredHandler(async () => {
  clearSessionMemory();
  setAuthBanner(
    'Phiên đăng nhập đã hết hạn (Mã 9998). Nếu bạn vừa thực hiện thao tác ghi, vui lòng đối chiếu lại kết quả sau khi đăng nhập.',
    'notice-warn'
  );
  await navigate('/login', { replace: true, skipDirtyCheck: true });
});

function hasUnsavedViewInput() {
  if (isFormDirty() || !document.getElementById('dialog-root')?.hidden) return true;
  return [...viewRoot.querySelectorAll('form input, form textarea, form select')].some((field) => {
    if (field.disabled || field.type === 'hidden') return false;
    if (field.type === 'file') return field.files.length > 0;
    if (field.type === 'radio' || field.type === 'checkbox') return field.checked !== field.defaultChecked;
    if (field.matches('select')) {
      const options = [...field.options];
      const initial = options.filter((opt) => opt.defaultSelected);
      const defaults = field.multiple || initial.length ? initial : [options[0]].filter(Boolean);
      return [...field.selectedOptions].some((opt) => !defaults.includes(opt))
        || field.selectedOptions.length !== defaults.length;
    }
    return field.value !== field.defaultValue;
  });
}

// ---- Bootstrap ----
registerRenderCallback(renderRoute);
initHistoryListener();

(async function bootstrap() {
  const signal = AbortSignal.timeout(8000);
  const [cfg, health, restored] = await Promise.all([
    apiRequest('/api/web-fixtures/config', { skipAuth: true, signal }),
    apiRequest('/api/health', { skipAuth: true, signal }),
    restoreBrowserSession(),
  ]);
  appState.labOrderModeKnown = health.ok && (typeof health.data?.native_schema === 'boolean' || health.data?.schema_ready === true);
  appState.nativeSchema = health.ok && health.data?.native_schema === true;
  appState.otpAvailable = health.data?.otp_available !== false;
  if (cfg.ok && cfg.data) {
    appState.fixtureConfig = {
      fixtureMode: Boolean(cfg.data.fixtureMode),
      patientSearchFixture: Boolean(cfg.data.patientSearchFixture),
      prescriptionReadbackFixture: Boolean(cfg.data.prescriptionReadbackFixture),
    };
  }
  let retryRestore = restored === 'retry';
  if (restored === 'restored') await hydrateSessionProfile({
    onProfileFailure: result => { retryRestore = ![9998,9995,1009,9992].includes(result.code); },
  });
  if (retryRestore) {
    // Keep the deep link intact on a transient outage; login won't fix an unreachable server.
    viewRoot.innerHTML = '<div class="inline-notice notice-warn" role="alert">Chưa thể khôi phục phiên đăng nhập. Vui lòng thử lại.</div><button type="button" id="session-restore-retry" class="btn btn-outline">Thử lại</button>';
    viewRoot.querySelector('#session-restore-retry').addEventListener('click', () => location.reload());
    return;
  }
  await renderRoute(window.location.pathname || '/');
})();
