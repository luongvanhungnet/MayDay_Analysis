import { setupShell, syncShell } from './shell-kit.js';
import { icon } from './ui-kit.js';
import {
  apiRequest,
  hasActiveTokens,
  clearAuthTokens,
  registerSessionExpiredHandler,
  escapeHtml,
  showToast,
} from './api.js';
import {
  appState,
  navigate,
  registerRenderCallback,
  initHistoryListener,
  getDefaultHomeForRole,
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
import { renderTemplateStudio } from './views/template-studio.js';

const viewRoot = document.getElementById('view-root');
const appHeader = document.getElementById('app-header');
const sidebarNav = document.getElementById('sidebar-nav');
const mainContent = document.getElementById('main-content');
const mobileBackdrop = document.getElementById('mobile-nav-backdrop');
const navLinksEl = document.getElementById('nav-links');
const headerNotiBtn = document.getElementById('btn-header-notifications');
const footer = document.getElementById('md-footer');
const skipLink = document.querySelector('.skip-link');
const headerNotiBadge = document.getElementById('header-noti-badge');
const headerProfileBtn = document.getElementById('btn-header-profile');
const mobileMenuBtn = document.getElementById('btn-mobile-menu');
const closeMobileBtn = document.getElementById('btn-close-mobile-menu');
const envModePill = document.getElementById('env-mode-pill');

const MOBILE_MQ = window.matchMedia('(max-width: 820px)');
let mobileDrawerOpen = false;
let desktopSidebarOpen = true;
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
      { path: '/admin/facilities', label: 'Cơ sở y tế' },
      { path: '/admin/users', label: 'Tài khoản & Phân công' },
      { path: '/admin/roles', label: 'Vai trò & Quyền' },
      { path: '/admin/templates', label: 'Mẫu phiếu' },
      { path: '/staff/queue', label: 'Hàng đợi khám' },
    ];
  }
  if (role === 'patient') {
    return [
      { path: '/patient/records', label: 'Hồ sơ của tôi' },
      { path: '/patient/tracking/uas7', label: 'Theo dõi · UAS7' },
      { path: '/patient/tracking/lesions', label: 'Theo dõi · Tổn thương' },
      { path: '/library', label: 'Thư viện ảnh' },
    ];
  }
  if (role === 'nurse') {
    return [
      { path: '/staff/queue', label: 'Hàng đợi khám' },
      { path: '/library', label: 'Thư viện ảnh' },
    ];
  }
  if (role === 'doctor') {
    return [
      { path: '/staff/queue', label: 'Hàng đợi khám' },
      { path: '/staff/patients', label: 'Tìm bệnh nhân' },
      ...(appState.nativeSchema ? [{ path: '/staff/templates', label: 'Mẫu khám của tôi' }] : []),
      { path: '/library', label: 'Thư viện ảnh' },
    ];
  }
  return [];
}

function syncSidebar() {
  const signedIn = Boolean(appState.user);
  const mobile = MOBILE_MQ.matches;
  const drawer = signedIn && mobile && mobileDrawerOpen;
  const expanded = signedIn && (mobile ? drawer : desktopSidebarOpen);

  // Keep the closed mobile drawer mounted for its slide animation, but remove it
  // from keyboard interaction and the accessibility tree.
  sidebarNav.hidden = !signedIn || (!mobile && !expanded);
  sidebarNav.classList.toggle('open', drawer);
  sidebarNav.inert = !expanded;
  mobileBackdrop.hidden = !drawer;
  if (expanded) sidebarNav.removeAttribute('aria-hidden');
  else sidebarNav.setAttribute('aria-hidden', 'true');
  if (drawer) {
    sidebarNav.setAttribute('role', 'dialog');
    sidebarNav.setAttribute('aria-modal', 'true');
    sidebarNav.setAttribute('aria-labelledby', 'sidebar-drawer-title');
  } else {
    for (const name of ['role', 'aria-modal', 'aria-labelledby']) sidebarNav.removeAttribute(name);
  }

  for (const background of [appHeader, mainContent, footer, skipLink]) background.inert = drawer;
  mobileMenuBtn.setAttribute('aria-expanded', String(expanded));
  const label = expanded ? 'Thu gọn menu điều hướng' : 'Mở menu điều hướng';
  mobileMenuBtn.setAttribute('aria-label', label);
  mobileMenuBtn.title = label;
}

function toggleSidebar() {
  if (!appState.user) return;
  if (MOBILE_MQ.matches) {
    if (mobileDrawerOpen) return closeMobileNav(true);
    mobileDrawerOpen = true;
    syncSidebar();
    closeMobileBtn.focus();
  } else {
    desktopSidebarOpen = !desktopSidebarOpen;
    syncSidebar();
  }
}

function closeMobileNav(restoreFocus = false) {
  const wasOpen = mobileDrawerOpen;
  mobileDrawerOpen = false;
  syncSidebar();
  if (restoreFocus && wasOpen && MOBILE_MQ.matches) mobileMenuBtn.focus();
}

document.addEventListener('keydown', (e) => {
  if (!mobileDrawerOpen || !MOBILE_MQ.matches) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeMobileNav(true);
    return;
  }
  if (e.key === 'Tab') {
    const focusables = sidebarNav.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});

MOBILE_MQ.addEventListener('change', () => {
  const active = document.activeElement;
  const focusMayBeHidden = sidebarNav.contains(active) && (active === closeMobileBtn || MOBILE_MQ.matches || !desktopSidebarOpen);
  mobileDrawerOpen = false;
  syncSidebar();
  if (focusMayBeHidden && appState.user) mobileMenuBtn.focus();
});

const navGlyph = {
  '/patient/records':'record', '/patient/tracking/uas7':'chart', '/patient/tracking/lesions':'layers',
  '/library':'photos', '/staff/queue':'queue',
  '/staff/patients':'search', '/staff/templates':'record', '/admin/facilities':'building',
  '/admin/users':'team', '/admin/roles':'shield', '/admin/templates':'record'
};
function sectionLabel(path) {
  if (path.startsWith('/records/')) return 'Chi tiết hồ sơ';
  if (path.startsWith('/patient/intake')) return 'Tiếp nhận';
  if (path.startsWith('/patient/tracking/')) return 'Theo dõi';
  if (path.startsWith('/staff/patients/')) return 'Lịch sử khám';
  if (path.startsWith('/admin/templates/')) return 'Chi tiết mẫu';
  return ({ '/patient/records':'Tổng quan', '/staff/queue':'Tiếp nhận', '/library':'Hình ảnh',
    '/notifications':'Hộp thư', '/profile':'Tài khoản', '/admin/facilities':'Tổ chức',
    '/admin/users':'Tài khoản', '/admin/roles':'Phân quyền', '/admin/templates':'Biểu mẫu',
    '/staff/templates':'Biểu mẫu', '/staff/patients':'Tra cứu' })[path] || 'Chi tiết';
}
function syncHeaderAndSidebar(currentPath) {
  const user = appState.user;
  const context = document.getElementById('view-context');
  const items = user ? getRoleNavItems(user.role) : [];
  syncShell(user, user ? [...items, ...HEADER_TOOLS] : []);
  context.hidden = !user;
  document.getElementById('app-shell').classList.toggle('is-public', !user);
  if (!user) {
    appHeader.hidden = true;
    mobileDrawerOpen = false;
    desktopSidebarOpen = true;
    navLinksEl.replaceChildren();
    syncSidebar();
    return;
  }

  appHeader.hidden = false;
  if (envModePill) envModePill.hidden = !appState.fixtureConfig.fixtureMode;

  document.getElementById('workspace-label').textContent = 'Không gian ' + user.roleLabel.toLocaleLowerCase('vi');
  document.getElementById('section-label').textContent = sectionLabel(currentPath);
  for (const [route, button] of [['/notifications', headerNotiBtn], ['/profile', headerProfileBtn]]) {
    if (currentPath === route) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  const unread = appState.unreadCount;
  headerNotiBadge.textContent = String(unread);
  headerNotiBadge.hidden = unread <= 0;
  headerNotiBtn.setAttribute('aria-label', unread > 0 ? `Hộp thư thông báo · ${unread} chưa đọc` : 'Hộp thư thông báo');

  navLinksEl.innerHTML = items
    .map((it) => {
      const isActive = currentPath === it.path || (it.path !== '/' && currentPath.startsWith(`${it.path}/`));
      return `
        <button type="button" class="nav-item ${isActive ? 'active' : ''}" ${isActive ? 'aria-current="page"' : ''} data-nav-path="${escapeHtml(it.path)}">
          ${icon(navGlyph[it.path])}<span>${escapeHtml(it.label)}</span>
        </button>
      `;
    })
    .join('');

  navLinksEl.querySelectorAll('[data-nav-path]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      closeMobileNav(true);
      await navigate(btn.dataset.navPath);
    });
  });

  syncSidebar();
}

async function hydrateSessionProfile() {
  if (!hasActiveTokens()) {
    appState.user = null;
    return false;
  }
  const [profRes, notiRes] = await Promise.all([
    apiRequest('/api/profile'),
    apiRequest('/api/notifications?page=1&limit=20'),
  ]);
  if (!profRes.ok) {
    clearAuthTokens();
    appState.user = null;
    return false;
  }
  appState.user = normalizeProfileUser(profRes.data);
  if (notiRes.ok && Array.isArray(notiRes.data)) {
    appState.unreadCount = notiRes.data.filter((n) => String(n.is_read) !== '1').length;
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
let activeLoads = 0;
let renderCycle = 0;
let syncPending = false;

function setPageBusy(delta) {
  activeLoads += delta;
  routeProgress.hidden = activeLoads === 0;
  viewRoot.setAttribute('aria-busy', String(activeLoads > 0));
}

async function renderRoute(pathname, options) {
  const cycle = ++renderCycle;
  setPageBusy(1);
  try {
    return await renderPage(pathname, options);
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
    setPageBusy(-1);
  }
}

async function renderPage(pathname, { forceReadback = false } = {}) {
  let path = pathname || '/';
  const publicRoutes = ['/login', '/signup', '/forgot-password'];

  if (!appState.user && !publicRoutes.includes(path)) {
    if (path !== '/') {
      appState.postLoginRedirect = path;
    }
    syncHeaderAndSidebar('/login');
    window.history.replaceState(window.history.state, '', '/login');
    await renderLoginView(viewRoot, hydrateSessionProfile);
    return;
  }

  if (appState.user && (path === '/' || publicRoutes.includes(path))) {
    path = getDefaultHomeForRole(appState.user.role);
    window.history.replaceState(window.history.state, '', path);
  }

  syncHeaderAndSidebar(path);

  // Public routes
  if (path === '/login') return renderLoginView(viewRoot, hydrateSessionProfile);
  if (path === '/signup') return renderSignupView(viewRoot);
  if (path === '/forgot-password') return renderForgotPasswordView(viewRoot);

  // Shared authenticated routes
  if (path === '/profile') {
    return renderProfileView(viewRoot, () => syncHeaderAndSidebar('/profile'));
  }
  if (path === '/notifications') {
    return renderNotificationsView(viewRoot, () => syncHeaderAndSidebar('/notifications'));
  }
  if (path === '/library') {
    return renderImageLibraryView(viewRoot);
  }

  // Record detail: /records/:id
  const recMatch = path.match(/^\/records\/([^/]+)$/);
  if (recMatch) {
    return renderClinicalRecordView(viewRoot, decodeURIComponent(recMatch[1]));
  }

  // Admin routes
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
setupShell(path => path === '/profile' ? openProfile() : navigate(path));
mobileMenuBtn.addEventListener('click', toggleSidebar);
closeMobileBtn.addEventListener('click', () => closeMobileNav(true));
mobileBackdrop.addEventListener('click', () => closeMobileNav(true));

document.getElementById('btn-header-notifications').addEventListener('click', () => navigate('/notifications'));
headerProfileBtn.addEventListener('click', openProfile);

document.getElementById('btn-logout').addEventListener('click', async () => {
  closeMobileNav(false);
  await apiRequest('/api/auth/logout', { method: 'POST', body: {} });
  clearAuthTokens();
  clearSessionMemory();
  showToast('Đã đăng xuất và dọn toàn bộ dữ liệu phiên trong bộ nhớ', 'success');
  await navigate('/login', { replace: true, skipDirtyCheck: true });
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

document.addEventListener('click', async (event) => {
  const button = event.target.closest?.('#btn-hard-sync');
  if (!button || syncPending || !appState.user) return;
  if (activeLoads > 0) {
    showToast('Trang đang tải. Vui lòng đợi một lát.', 'warn');
    return;
  }
  if (hasUnsavedViewInput()) {
    showToast('Hãy lưu hoặc đóng phần đang chỉnh sửa trước khi đồng bộ.', 'warn');
    return;
  }
  syncPending = true;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  const cycle = renderCycle;
  const user = appState.user;
  const path = window.location.pathname;
  setPageBusy(1);
  try {
    const signal = AbortSignal.timeout(10000);
    const [profile, notifications] = await Promise.all([
      apiRequest('/api/profile', { signal }),
      apiRequest('/api/notifications?page=1&limit=20', { signal }),
    ]);
    if (appState.user !== user || cycle !== renderCycle || path !== window.location.pathname) return;
    if (!profile.ok) {
      showToast('Không kết nối được để đồng bộ. Nội dung hiện tại được giữ lại.', 'error');
      return;
    }
    if (hasUnsavedViewInput()) {
      showToast('Chưa đồng bộ vì có nội dung đang chỉnh sửa.', 'warn');
      return;
    }
    appState.user = normalizeProfileUser(profile.data);
    if (notifications.ok && Array.isArray(notifications.data)) {
      appState.unreadCount = notifications.data.filter((n) => String(n.is_read) !== '1').length;
    }
    await renderRoute(path, { forceReadback: true });
  } catch {
    showToast('Không hoàn tất đồng bộ. Vui lòng thử lại.', 'error');
  } finally {
    setPageBusy(-1);
    button.removeAttribute('aria-busy');
    button.disabled = false;
    syncPending = false;
  }
});

// ---- Bootstrap ----
registerRenderCallback(renderRoute);
initHistoryListener();

(async function bootstrap() {
  const signal = AbortSignal.timeout(8000);
  const [cfg, health] = await Promise.all([
    apiRequest('/api/web-fixtures/config', { skipAuth: true, signal }),
    apiRequest('/api/health', { skipAuth: true, signal }),
  ]);
  appState.nativeSchema = health.ok && health.data?.native_schema === true;
  appState.otpAvailable = health.data?.otp_available !== false;
  if (cfg.ok && cfg.data) {
    appState.fixtureConfig = {
      fixtureMode: Boolean(cfg.data.fixtureMode),
      patientSearchFixture: Boolean(cfg.data.patientSearchFixture),
      prescriptionReadbackFixture: Boolean(cfg.data.prescriptionReadbackFixture),
    };
  }
  await renderRoute(window.location.pathname || '/');
})();
