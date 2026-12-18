// In-memory application state, History API router, origin return stack,
// view context restoration, dirty-form guard, and privacy-safe memory cleanup.

import { confirmUnsavedLeave, revokeAllBlobUrls } from './api.js';

export const appState = {
  user: null, // normalized { id, roleId, role, roleLabel, name, phone, phoneMasked, gender, yearOfBirth, ... }
  unreadCount: 0,
  nativeSchema: false,
  labOrderModeKnown: false,
  otpAvailable: true,
  fixtureConfig: {
    fixtureMode: false,
    patientSearchFixture: false,
    prescriptionReadbackFixture: false,
  },
  postLoginRedirect: null,

  // In-memory UI restoration cache (never written to URL, localStorage, or sessionStorage)
  viewCache: {
    queue: { status: 'active', patientId: '', page: 1, scrollY: 0 },
    patientSearch: {
      keyword: '',
      gender: 'all',
      yearMode: 'single',
      minYear: '',
      maxYear: '',
      page: 1,
      hasSearched: false,
      results: null,
      scrollY: 0,
    },
    patientRecords: { page: 1, scrollY: 0 },
    notifications: { page: 1, selectedId: null, scrollY: 0 },
    adminUsers: { roleId: 'all', keyword: '', page: 1, selectedId: null, scrollY: 0 },
    adminFacilities: { branchId: '', departmentId: '', roomId: '' },
    adminTemplates: { page: 1, previewRole: 'patient', selectedSectionId: null },
    uas7: { tab: 'week', startDate: '' },
    lesions: { episodeId: null, locationId: null },
    recordTabs: {},
  },

  // In-memory drafts cleared on submit, discard, or logout
  drafts: {
    intake: null,
    prescription: {},
    labOrder: {},
  },
  submittedIntakeTokens: new Map(),
};

const originStore = new Map();
let navSeq = 1;
let currentNavId = null;
let currentPath = window.location.pathname || '/';
let currentHistoryState = null;
let dirtyGuardFn = null;
let renderCallback = null;
let ignoringPopState = false;

export function registerRenderCallback(fn) {
  renderCallback = fn;
}

export function setDirtyGuard(fn) {
  dirtyGuardFn = fn;
}

export function clearDirtyGuard() {
  dirtyGuardFn = null;
}

export function isFormDirty(targetPath = null) {
  return typeof dirtyGuardFn === 'function' ? Boolean(dirtyGuardFn(targetPath)) : false;
}

export function getDefaultHomeForRole(role) {
  switch (role) {
    case 'admin':
      return '/admin/facilities';
    case 'patient':
      return '/patient/records';
    case 'nurse':
    case 'doctor':
      return '/staff/queue';
    default:
      return '/profile';
  }
}

export function getDefaultFallbackOrigin(role) {
  if (role === 'patient') {
    return { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' };
  }
  return { type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue' };
}

export function patchCurrentHistoryState(patch) {
  const nextState = { ...(window.history.state || currentHistoryState || {}), ...(patch || {}) };
  currentHistoryState = nextState;
  window.history.replaceState(nextState, '', window.location.pathname);
}

export function getCurrentOrigin() {
  const st = window.history.state;
  if (st && st.navId && originStore.has(st.navId)) {
    return originStore.get(st.navId);
  }
  return null;
}

export function clearSessionMemory() {
  revokeAllBlobUrls();
  appState.user = null;
  appState.unreadCount = 0;
  appState.postLoginRedirect = null;
  appState.drafts.intake = null;
  appState.drafts.prescription = {};
  appState.drafts.labOrder = {};
  appState.submittedIntakeTokens.clear();
  appState.viewCache.queue = { status: 'active', patientId: '', page: 1, scrollY: 0 };
  appState.viewCache.patientSearch = {
    keyword: '',
    gender: 'all',
    yearMode: 'single',
    minYear: '',
    maxYear: '',
    page: 1,
    hasSearched: false,
    results: null,
    scrollY: 0,
  };
  appState.viewCache.patientRecords = { page: 1, scrollY: 0 };
  appState.viewCache.notifications = { page: 1, selectedId: null, scrollY: 0 };
  appState.viewCache.adminUsers = { roleId: 'all', keyword: '', page: 1, selectedId: null, scrollY: 0 };
  appState.viewCache.adminFacilities = { branchId: '', departmentId: '', roomId: '' };
  appState.viewCache.adminTemplates = { page: 1, previewRole: 'patient', selectedSectionId: null };
  appState.viewCache.uas7 = { tab: 'week', startDate: '' };
  appState.viewCache.lesions = { episodeId: null, locationId: null };
  appState.viewCache.recordTabs = {};
  originStore.clear();
  clearDirtyGuard();
}

export async function navigate(path, { replace = false, origin = null, skipDirtyCheck = false, extraState = null } = {}) {
  if (!skipDirtyCheck && isFormDirty(path)) {
    const leave = await confirmUnsavedLeave();
    if (!leave) return false;
    clearDirtyGuard();
  }

  const navId = `nav_${navSeq++}`;
  if (origin) {
    originStore.set(navId, origin);
  }

  const stateObj = { ...(extraState || {}), navId, path };
  if (replace) {
    window.history.replaceState(stateObj, '', path);
  } else {
    window.history.pushState(stateObj, '', path);
  }

  currentNavId = navId;
  currentPath = path;
  currentHistoryState = stateObj;
  if (renderCallback) await renderCallback(path);
  return true;
}

export async function goBackToOrigin(fallbackOrigin = null, { skipDirtyCheck = false } = {}) {
  const origin = getCurrentOrigin() || fallbackOrigin || getDefaultFallbackOrigin(appState.user?.role);
  if (!skipDirtyCheck && isFormDirty(origin?.path || null)) {
    const leave = await confirmUnsavedLeave();
    if (!leave) return false;
    clearDirtyGuard();
  }

  if (origin && origin.path) {
    return navigate(origin.path, {
      origin: origin.parentOrigin || null,
      skipDirtyCheck: true,
    });
  }
  window.history.back();
  return true;
}

export function initHistoryListener() {
  if (!window.history.state || !window.history.state.navId) {
    const navId = `nav_${navSeq++}`;
    currentNavId = navId;
    currentPath = window.location.pathname || '/';
    currentHistoryState = { navId, path: currentPath };
    window.history.replaceState(currentHistoryState, '', currentPath);
  } else {
    currentNavId = window.history.state.navId;
    currentPath = window.location.pathname || '/';
    currentHistoryState = window.history.state;
  }

  window.addEventListener('popstate', async (event) => {
    if (ignoringPopState) {
      ignoringPopState = false;
      return;
    }

    const targetPath = window.location.pathname || '/';
    if (isFormDirty(targetPath)) {
      const stayState = currentHistoryState || { navId: currentNavId, path: currentPath };
      ignoringPopState = true;
      window.history.pushState(stayState, '', currentPath);
      ignoringPopState = false;
      const leave = await confirmUnsavedLeave();
      if (!leave) return;
      clearDirtyGuard();
      const leaveState = event.state || { navId: `nav_${navSeq++}`, path: targetPath };
      window.history.replaceState(leaveState, '', targetPath);
      currentNavId = leaveState.navId || null;
      currentPath = targetPath;
      currentHistoryState = leaveState;
      if (renderCallback) await renderCallback(targetPath);
      return;
    }

    currentNavId = event.state?.navId || null;
    currentPath = targetPath;
    currentHistoryState = event.state || { navId: currentNavId, path: targetPath };
    if (renderCallback) await renderCallback(targetPath);
  });
}

export function focusHeadingOrMain() {
  requestAnimationFrame(() => {
    const h1 = document.querySelector('#view-root h1');
    if (h1) {
      h1.setAttribute('tabindex', '-1');
      h1.focus({ preventScroll: true });
    } else {
      document.getElementById('main-content')?.focus({ preventScroll: true });
    }
  });
}
