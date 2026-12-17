/* ==========================================================================
   DrMayDay · Interactive Design Showcase & Specification Browser (Bước 2)
   Hỗ trợ chạy cả qua file:// (mở thẳng index.html) và HTTP server cục bộ.
   ========================================================================== */
(function () {
  'use strict';

  const DATA = window.DRMAYDAY_DESIGN_DATA;
  const SCREENS = window.DRMAYDAY_SCREENS;

  const OVERVIEW_ROUTES = [
    { id: 'hs01', label: 'Luồng HS-01 (4 vai trò)', count: 'HS-01' },
    { id: 'tokens', label: 'Token & Thành phần', count: 'UI Kit' },
    { id: 'states', label: 'Catalogue 11 trạng thái', count: '11' },
    { id: 'matrix', label: 'Ma trận 100 thao tác API', count: '100' }
  ];

  const state = {
    route: 'hs01',
    roleLens: 'ALL',
    activeStateId: 'loading',
    matrixGroupFilter: 'ALL',
    matrixScenarioFilter: 'ALL',
    matrixMockFilter: 'ALL',
    matrixSearch: '',
    lastOpenerEl: null,
    overlayKeyHandler: null,
    drawerKeyHandler: null,
    drawerOpen: false
  };

  const els = {
    skipLink: document.querySelector('.skip-link'),
    designShell: document.getElementById('design-shell'),
    appHeader: document.getElementById('app-header'),
    navOverview: document.getElementById('nav-overview'),
    navGroups: document.getElementById('nav-groups'),
    viewRoot: document.getElementById('view-root'),
    overlayRoot: document.getElementById('overlay-root'),
    liveAnnouncer: document.getElementById('live-announcer'),
    toastContainer: document.getElementById('toast-container'),
    sidebar: document.getElementById('sidebar-nav'),
    mobileBackdrop: document.getElementById('mobile-nav-backdrop'),
    btnMobileMenu: document.getElementById('btn-mobile-menu'),
    btnCloseMobileMenu: document.getElementById('btn-close-mobile-menu'),
    roleLensSelect: document.getElementById('role-lens-select'),
    btnHeaderMatrix: document.getElementById('btn-header-matrix'),
    mainContent: document.getElementById('main-content')
  };

  const mqMobile = window.matchMedia('(max-width: 820px)');

  function isMobileViewport() {
    return mqMobile.matches;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function announce(msg) {
    els.liveAnnouncer.textContent = '';
    window.setTimeout(function () {
      els.liveAnnouncer.textContent = msg;
    }, 20);
  }

  function showToast(msg, variant) {
    const t = document.createElement('div');
    t.className = 'toast' + (variant ? ' toast-' + variant : '');
    t.textContent = msg;
    els.toastContainer.appendChild(t);
    announce(msg);
    window.setTimeout(function () {
      t.remove();
    }, 3200);
  }

  function getFocusable(container) {
    return Array.from(
      container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(function (el) {
      if (el.hasAttribute('hidden') || el.closest('[hidden]') || el.closest('[inert]')) return false;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    });
  }

  function setBackgroundInertForDrawer(isInert) {
    const targets = [els.skipLink, els.appHeader, els.mainContent];
    targets.forEach(function (el) {
      if (!el) return;
      el.inert = isInert;
      if (isInert) {
        el.setAttribute('aria-hidden', 'true');
      } else {
        el.removeAttribute('aria-hidden');
      }
    });
  }

  function setBackgroundInertForOverlay(isInert) {
    const targets = [els.skipLink, els.designShell];
    targets.forEach(function (el) {
      if (!el) return;
      el.inert = isInert;
      if (isInert) {
        el.setAttribute('aria-hidden', 'true');
      } else {
        el.removeAttribute('aria-hidden');
      }
    });
  }

  /* --- Mobile Drawer & Responsive Sidebar A11y Sync --- */
  function detachDrawerTrap() {
    if (state.drawerKeyHandler) {
      document.removeEventListener('keydown', state.drawerKeyHandler);
      state.drawerKeyHandler = null;
    }
  }

  function syncSidebarA11y() {
    const mobile = isMobileViewport();
    if (!mobile) {
      state.drawerOpen = false;
      detachDrawerTrap();
      els.sidebar.classList.remove('open');
      els.sidebar.inert = false;
      els.sidebar.removeAttribute('aria-hidden');
      els.sidebar.removeAttribute('role');
      els.sidebar.removeAttribute('aria-modal');
      els.sidebar.removeAttribute('aria-labelledby');
      els.sidebar.setAttribute('aria-label', 'Điều hướng bộ thiết kế');
      els.mobileBackdrop.hidden = true;
      els.btnMobileMenu.setAttribute('aria-expanded', 'false');
      if (els.overlayRoot.hidden) {
        setBackgroundInertForDrawer(false);
      }
      return;
    }

    if (state.drawerOpen) {
      els.sidebar.classList.add('open');
      els.sidebar.inert = false;
      els.sidebar.removeAttribute('aria-hidden');
      els.sidebar.setAttribute('role', 'dialog');
      els.sidebar.setAttribute('aria-modal', 'true');
      els.sidebar.setAttribute('aria-labelledby', 'sidebar-drawer-title');
      els.sidebar.removeAttribute('aria-label');
      els.mobileBackdrop.hidden = false;
      els.btnMobileMenu.setAttribute('aria-expanded', 'true');
      setBackgroundInertForDrawer(true);
    } else {
      detachDrawerTrap();
      els.sidebar.classList.remove('open');
      els.sidebar.inert = true;
      els.sidebar.setAttribute('aria-hidden', 'true');
      els.sidebar.removeAttribute('role');
      els.sidebar.removeAttribute('aria-modal');
      els.sidebar.removeAttribute('aria-labelledby');
      els.sidebar.setAttribute('aria-label', 'Điều hướng bộ thiết kế');
      els.mobileBackdrop.hidden = true;
      els.btnMobileMenu.setAttribute('aria-expanded', 'false');
      if (els.overlayRoot.hidden) {
        setBackgroundInertForDrawer(false);
      }
    }
  }

  function openDrawer() {
    if (!isMobileViewport()) return;
    state.drawerOpen = true;
    syncSidebarA11y();

    detachDrawerTrap();
    state.drawerKeyHandler = function (e) {
      if (!state.drawerOpen || !els.overlayRoot.hidden) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer(true);
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getFocusable(els.sidebar);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !els.sidebar.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !els.sidebar.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };
    document.addEventListener('keydown', state.drawerKeyHandler);

    // Force style flush so visibility:visible applies immediately before moving focus
    void els.sidebar.offsetHeight;
    els.btnCloseMobileMenu.focus();
    announce('Đã mở menu điều hướng thiết kế');
  }

  function closeDrawer(returnFocus) {
    if (!state.drawerOpen) {
      syncSidebarA11y();
      return;
    }
    state.drawerOpen = false;
    detachDrawerTrap();
    syncSidebarA11y();
    if (returnFocus && isMobileViewport()) {
      els.btnMobileMenu.focus();
    }
    announce('Đã đóng menu điều hướng');
  }

  /* --- Accessible Modal / Overlay Manager with Focus Trap & Return --- */
  function openOverlay(overlayKey, openerEl) {
    const cfg = SCREENS.OVERLAYS[overlayKey];
    if (!cfg) return;
    state.lastOpenerEl = openerEl || document.activeElement;

    const modalClass = 'modal-card' + (cfg.large ? ' modal-lg' : '');
    const cancelText = cfg.cancelLabel || 'Hủy';
    const confirmText = cfg.confirmLabel || 'Xác nhận';
    const confirmClass = cfg.confirmClass || 'btn-primary';

    els.overlayRoot.innerHTML = `
      <div class="${modalClass}" role="dialog" aria-modal="true" aria-labelledby="overlay-dialog-title">
        <div class="modal-header">
          <h2 id="overlay-dialog-title">${cfg.title}</h2>
          <button type="button" class="icon-btn" id="btn-overlay-x" aria-label="Đóng hộp thoại">✕</button>
        </div>
        <div class="modal-body">
          ${cfg.body}
        </div>
        <div class="modal-footer">
          ${cfg.singleAction ? '' : `<button type="button" class="btn btn-outline" id="btn-overlay-cancel">${cancelText}</button>`}
          <button type="button" class="btn ${confirmClass}" id="btn-overlay-confirm">${confirmText}</button>
        </div>
      </div>
    `;
    els.overlayRoot.hidden = false;
    setBackgroundInertForOverlay(true);

    const dialog = els.overlayRoot.querySelector('[role="dialog"]');
    const btnX = document.getElementById('btn-overlay-x');
    const btnCancel = document.getElementById('btn-overlay-cancel');
    const btnConfirm = document.getElementById('btn-overlay-confirm');

    const closeHandler = function (reason) {
      closeOverlay();
      if (reason === 'confirm') {
        showToast('Đã mô phỏng thao tác: ' + confirmText, 'success');
      }
    };

    btnX.addEventListener('click', function () { closeHandler('close'); });
    if (btnCancel) btnCancel.addEventListener('click', function () { closeHandler('cancel'); });
    btnConfirm.addEventListener('click', function () { closeHandler('confirm'); });

    state.overlayKeyHandler = function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeOverlay();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getFocusable(dialog);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialog.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !dialog.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };
    document.addEventListener('keydown', state.overlayKeyHandler);

    const firstFocusable = getFocusable(dialog)[0];
    if (firstFocusable) firstFocusable.focus();
    announce('Đã mở hộp thoại: ' + cfg.title);
  }

  function closeOverlay() {
    if (els.overlayRoot.hidden) return;
    els.overlayRoot.hidden = true;
    els.overlayRoot.innerHTML = '';
    setBackgroundInertForOverlay(false);
    syncSidebarA11y();
    if (state.overlayKeyHandler) {
      document.removeEventListener('keydown', state.overlayKeyHandler);
      state.overlayKeyHandler = null;
    }
    if (state.lastOpenerEl && typeof state.lastOpenerEl.focus === 'function') {
      state.lastOpenerEl.focus();
    }
    state.lastOpenerEl = null;
    announce('Đã đóng hộp thoại');
  }

  /* --- Render Sidebar Navigation --- */
  function renderNav() {
    els.navOverview.innerHTML = OVERVIEW_ROUTES.map(function (item) {
      const active = state.route === item.id;
      return `
        <button type="button" class="nav-item ${active ? 'active' : ''}" data-nav="${item.id}" ${active ? 'aria-current="page"' : ''}>
          <span>${item.label}</span>
          <span class="nav-count">${item.count}</span>
        </button>
      `;
    }).join('');

    els.navGroups.innerHTML = DATA.GROUPS.map(function (g) {
      const active = state.route === g.id;
      return `
        <button type="button" class="nav-item ${active ? 'active' : ''}" data-nav="${g.id}" ${active ? 'aria-current="page"' : ''}>
          <span>${g.number}. ${g.name}</span>
          <span class="nav-count">${g.count}</span>
        </button>
      `;
    }).join('');
  }

  /* --- Views --- */
  function renderHs01View() {
    const flows = DATA.HS01_ROLE_FLOWS.filter(function (f) {
      return state.roleLens === 'ALL' || f.roleCode === state.roleLens;
    });

    return `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title" tabindex="-1">Ví dụ luồng HS-01 cho 4 vai trò (Desktop &amp; Mobile)</h1>
          <p class="page-subtitle">Ca khám giả lập <strong>Nguyễn Mẫu An (1994 · ••••0123)</strong> tại <strong>Chi nhánh Mẫu → Khoa Da liễu → Phòng A</strong>, nối xuyên 10 nhóm ma trận.</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-outline btn-sm" data-nav="states">Xem 11 trạng thái</button>
          <button type="button" class="btn btn-primary btn-sm" data-nav="matrix">Mở ma trận 100 API</button>
        </div>
      </div>

      <div class="inline-notice notice-info">
        <strong>Trạng thái Bước 2:</strong> Bộ thiết kế này kế thừa prototype Bước 1 và chuẩn hóa theo <code>docs/SCREEN_FLOW.md</code>, <code>WORKFLOW_WALKTHROUGH.md</code>, <code>API_SPEC.md</code>. Các lựa chọn thiết kế chờ chủ repo nghiệm thu chốt.
      </div>

      <div class="two-col-grid">
        ${flows.map(function (f) {
          return `
            <article class="card" aria-label="Luồng HS-01 của ${f.actor}">
              <div class="card-header">
                <h2 class="card-title">${f.actor}</h2>
                <span class="badge badge-primary">Đích: ${f.home}</span>
              </div>
              <p class="muted" style="margin-top:0;">${f.goal}</p>
              <div class="card-list">
                ${f.steps.map(function (st) {
                  return `
                    <div class="card-subtle">
                      <div class="list-card-row">
                        <strong>${st.step}</strong>
                        <button type="button" class="btn btn-outline btn-sm" data-nav="${st.group}">Mở nhóm màn hình</button>
                      </div>
                      <p class="muted" style="margin:6px 0 0;">${st.detail}</p>
                    </div>
                  `;
                }).join('')}
              </div>
              <div class="inline-notice" style="margin-top:10px; font-size:13px;">
                <strong>Bàn giao:</strong> ${f.handoff}
              </div>
            </article>
          `;
        }).join('')}
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Bản đồ 10 nhóm ma trận (tổng 100 thao tác nghiệp vụ)</h2>
          <span class="badge badge-success">Khớp SCREEN_FLOW.md</span>
        </div>
        <div class="three-col-grid">
          ${DATA.GROUPS.map(function (g) {
            return `
              <div class="card-subtle">
                <div class="list-card-row">
                  <strong>${g.number}. ${g.name}</strong>
                  <span class="badge badge-info">${g.count} API · ${g.scenario}</span>
                </div>
                <div class="muted" style="margin:6px 0;">Vai trò: ${g.roles.join(', ')}</div>
                <button type="button" class="btn btn-outline btn-sm" data-nav="${g.id}">Xem thiết kế chi tiết</button>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  function renderTokensView() {
    const swatches = [
      { label: 'Nút chính (Primary)', bg: 'var(--color-primary)', fg: 'var(--color-text-inverse)', meta: '--color-primary (#0f766e) · Tỷ lệ >= 5.4:1' },
      { label: 'Mục đang chọn (Primary Soft)', bg: 'var(--color-primary-soft)', fg: 'var(--color-primary-ink)', meta: '--color-primary-ink (#115e59) / #ccfbf1 · >= 6.7:1' },
      { label: 'Chờ tiếp nhận / Cảnh báo', bg: 'var(--color-warning-soft)', fg: 'var(--color-warning-ink)', meta: '--color-warning-ink (#92400e) / #fef3c7 · >= 6.4:1' },
      { label: 'Đang khám / Thông tin', bg: 'var(--color-info-soft)', fg: 'var(--color-info-ink)', meta: '--color-info-ink (#1e40af) / #dbeafe · >= 6.9:1' },
      { label: 'Đã hoàn tất / Thành công', bg: 'var(--color-success-soft)', fg: 'var(--color-success-ink)', meta: '--color-success-ink (#166534) / #dcfce7 · >= 6.3:1' },
      { label: 'Lỗi / Phá hủy (Danger)', bg: 'var(--color-danger)', fg: 'var(--color-text-inverse)', meta: '--color-danger (#b91c1c) / #ffffff · >= 6.4:1' },
      { label: 'Thông báo lỗi (Danger Soft)', bg: 'var(--color-danger-soft)', fg: 'var(--color-danger-ink)', meta: '--color-danger-ink (#991b1b) / #fee2e2 · >= 6.7:1' },
      { label: 'Đã hủy / Trung tính', bg: 'var(--color-neutral-soft)', fg: 'var(--color-neutral-ink)', meta: '--color-neutral-ink (#334155) / #e2e8f0 · >= 8.1:1' }
    ];

    return `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title" tabindex="-1">Hệ thống Token, Breakpoint &amp; Thành phần chuẩn</h1>
          <p class="page-subtitle">Chuẩn hóa từ prototype Bước 1 với kiểm định tương phản WCAG 2.1 AA (≥ 4.5:1 chữ thường, ≥ 3:1 viền &amp; focus).</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn btn-primary btn-sm" data-open-overlay="unsaved-guard">Thử Focus Trap hộp thoại</button>
        </div>
      </div>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Token màu ngữ nghĩa &amp; Độ tương phản WCAG 2.1 AA</h2>
          <span class="badge badge-success">14 cặp màu kiểm định tự động</span>
        </div>
        <div class="swatch-grid">
          ${swatches.map(function (s) {
            return `
              <div class="swatch-card">
                <div class="swatch-preview" style="background:${s.bg}; color:${s.fg};">
                  <span>${s.label}</span>
                  <span>Aa</span>
                </div>
                <div class="swatch-meta"><span>${s.meta}</span></div>
              </div>
            `;
          }).join('')}
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Quy chuẩn Breakpoint &amp; Bàn phím ảo Mobile</h2>
        </div>
        <div class="three-col-grid">
          <div class="card-subtle">
            <strong>Desktop (≥ 1024px · 1440×900)</strong>
            <p class="muted">Thanh bên 268px, nội dung tối đa 1280px, bố cục chia đôi 1.35fr / 1fr cho danh sách + ngăn chi tiết, bảng mật độ lâm sàng, tab ngang <code>role="tablist"</code>.</p>
          </div>
          <div class="card-subtle">
            <strong>Mobile (≤ 820px · 390×844)</strong>
            <p class="muted">Drawer điều hướng trượt trái, thẻ 1 cột thay bảng rộng, bộ lọc mở bottom-sheet, mục chọn <code>&lt;select&gt;</code> thay tab, vùng chạm ≥ 44px, cỡ chữ input 16px tránh auto-zoom.</p>
          </div>
          <div class="card-subtle">
            <strong>Bàn phím ảo (chiều cao ≤ 520px)</strong>
            <p class="muted">Bỏ cố định header để nhường chiều cao, hành động chính đặt cuối biểu mẫu trong dòng cuộn (không ghim thanh cố định che trường đang nhập), dùng <code>scroll-margin-bottom</code>.</p>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Mẫu thành phần cốt lõi (Hành động, Huy hiệu, Trường lỗi)</h2>
        </div>
        <div class="form-stack">
          <div class="page-actions">
            <button type="button" class="btn btn-primary">Hành động chính (1 mỗi màn hình)</button>
            <button type="button" class="btn btn-outline">Hành động phụ</button>
            <button type="button" class="btn btn-ghost">Quay lại / Hủy</button>
            <button type="button" class="btn btn-danger">Xác nhận phá hủy</button>
            <button type="button" class="btn btn-primary" disabled>Đang gửi...</button>
          </div>
          <div class="page-actions">
            <span class="badge badge-neutral">Bản nháp</span>
            <span class="badge badge-warning">Chờ tiếp nhận</span>
            <span class="badge badge-info">Đang khám</span>
            <span class="badge badge-success">Đã hoàn tất</span>
            <span class="badge badge-neutral">Đã hủy</span>
            <span class="badge badge-danger">Gắn ảnh lỗi</span>
          </div>
          <div class="two-col-grid">
            <div class="field">
              <label for="kit-valid">Trường hợp lệ (nhãn luôn hiển thị)</label>
              <input id="kit-valid" type="text" value="Nguyễn Mẫu An" />
              <span class="field-help">Viền #64748b đạt tương phản ≥ 4.7:1 trên nền trắng.</span>
            </div>
            <div class="field">
              <label for="kit-invalid">Trường báo lỗi tại chỗ <span class="req-mark">*</span></label>
              <input id="kit-invalid" type="text" value="" aria-invalid="true" aria-describedby="kit-invalid-err" />
              <span id="kit-invalid-err" class="field-error">Bắt buộc nhập trường này (mã 1002).</span>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderStateLivePanelMarkup(activeObj) {
    return `
      <p style="margin-top:0;"><strong>Mã / Tín hiệu:</strong> <code>${escapeHtml(activeObj.codes)}</code> · ${escapeHtml(activeObj.summary)}</p>
      ${SCREENS.renderStatePreview(activeObj.id)}
      <p class="muted" style="margin-bottom:0; margin-top:8px;"><strong>Ngữ cảnh xuất hiện:</strong> ${escapeHtml(activeObj.triggerNote)}</p>
    `;
  }

  function renderStatesView() {
    const activeObj = DATA.STATE_CATALOGUE.find(function (s) {
      return s.id === state.activeStateId;
    }) || DATA.STATE_CATALOGUE[0];

    return `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title" tabindex="-1">Catalogue 11 trạng thái có thể xem &amp; tái hiện</h1>
          <p class="page-subtitle">Tất cả trạng thái biên theo Bước 2: tải, rỗng, mất mạng, bị từ chối, phiên hết hạn, đang gửi, thành công, ảnh gắn lỗi, UAS7 thiếu ngày, mẫu đã dùng, tranh chấp tiếp nhận.</p>
        </div>
      </div>

      <!-- Interactive State Selector (in-place update preserves focus) -->
      <section class="card">
        <div class="card-header">
          <h2 class="card-title" id="state-active-title">Bộ tái hiện nhanh trạng thái: ${escapeHtml(activeObj.title)}</h2>
          <span class="badge ${activeObj.badgeClass}" id="state-active-badge">${escapeHtml(activeObj.badge)}</span>
        </div>

        <div class="tabs-bar" role="tablist" aria-label="Chọn trạng thái tái hiện" data-state-tablist>
          ${DATA.STATE_CATALOGUE.map(function (st) {
            const isSel = st.id === activeObj.id;
            return `<button type="button" id="state-tab-${st.id}" class="tab-btn ${isSel ? 'active' : ''}" role="tab" aria-selected="${isSel}" aria-controls="state-live-preview" tabindex="${isSel ? '0' : '-1'}" data-state-pick="${st.id}">${escapeHtml(st.title.split(' (')[0])}</button>`;
          }).join('')}
        </div>

        <div class="mobile-tab-select field">
          <label for="mobile-state-select">Chọn trạng thái cần tái hiện</label>
          <select id="mobile-state-select">
            ${DATA.STATE_CATALOGUE.map(function (st) {
              return `<option value="${st.id}" ${st.id === activeObj.id ? 'selected' : ''}>${escapeHtml(st.title)}</option>`;
            }).join('')}
          </select>
        </div>

        <div style="margin-top: 12px;" id="state-live-preview" role="tabpanel" aria-labelledby="state-tab-${activeObj.id}">
          ${renderStateLivePanelMarkup(activeObj)}
        </div>
      </section>

      <!-- Full 11-state gallery for instant visual audit -->
      <div class="two-col-grid">
        ${DATA.STATE_CATALOGUE.map(function (st) {
          return `
            <article class="card" data-state-card="${st.id}">
              <div class="card-header">
                <h3 class="card-title">${escapeHtml(st.title)}</h3>
                <span class="badge ${st.badgeClass}">${escapeHtml(st.badge)}</span>
              </div>
              <p class="muted" style="margin-top:0;">${escapeHtml(st.summary)}</p>
              ${SCREENS.renderStatePreview(st.id)}
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function getFilteredMatrixRows() {
    const q = state.matrixSearch.trim().toLowerCase();
    return DATA.MATRIX_ROWS.filter(function (row) {
      if (state.matrixGroupFilter !== 'ALL' && row.groupId !== state.matrixGroupFilter) return false;
      if (state.matrixScenarioFilter !== 'ALL' && row.scenario !== state.matrixScenarioFilter) return false;
      if (state.matrixMockFilter === 'MOCK_DEP' && !row.isMockOrDep) return false;
      if (state.matrixMockFilter === 'READY' && row.isMockOrDep) return false;
      if (q) {
        const hay = (
          row.method + ' ' + row.path + ' ' + row.entry + ' ' +
          row.roleScope + ' ' + row.condition + ' ' + row.destination + ' ' +
          row.outcome + ' ' + row.dependencyTag
        ).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderMatrixResultsMarkup() {
    const filtered = getFilteredMatrixRows();
    return `
      <p class="muted" style="margin: 0 0 10px;" id="mx-count-label">Đang hiển thị <strong>${filtered.length}</strong> / ${DATA.MATRIX_ROWS.length} thao tác nghiệp vụ.</p>

      ${filtered.length === 0 ? `
        <div class="empty-state">
          <strong>Không có thao tác nào khớp bộ lọc hiện tại.</strong>
          <span class="muted">Thử bỏ dấu ngoặc kép hoặc điều chỉnh từ khóa/bộ lọc phía trên.</span>
        </div>
      ` : `
        <!-- Desktop Table -->
        <div class="desktop-table-only table-wrap">
          <table class="data-table" id="matrix-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Nhóm · Ca</th>
                <th>API (nguồn)</th>
                <th>Điểm vào / Nhãn</th>
                <th>Vai trò / Phạm vi</th>
                <th>Điều kiện / Trạng thái</th>
                <th>Đích &amp; Kết quả lưu/hủy hoặc đọc</th>
                <th>Mock / Phụ thuộc</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map(function (r) {
                return `
                  <tr data-matrix-row="${r.stt}">
                    <td class="mono">${r.stt}</td>
                    <td>
                      <span class="badge badge-info">${escapeHtml(r.scenario)}</span>
                      <div class="muted">${escapeHtml(r.groupName)}</div>
                    </td>
                    <td>
                      <strong class="mono">${escapeHtml(r.method)} ${escapeHtml(r.path)}</strong>
                      <div class="muted">${escapeHtml(r.kind)} · #${escapeHtml(r.specAnchor)}</div>
                    </td>
                    <td>${escapeHtml(r.entry)}</td>
                    <td>${escapeHtml(r.roleScope)}</td>
                    <td>${escapeHtml(r.condition)}</td>
                    <td>
                      <div><strong>Đích:</strong> ${escapeHtml(r.destination)}</div>
                      <div class="muted" style="margin-top:4px;">${escapeHtml(r.outcome)}</div>
                    </td>
                    <td>
                      <span class="badge ${r.isMockOrDep ? 'badge-warning' : 'badge-success'}">${r.isMockOrDep ? 'Mock / Phụ thuộc' : 'Backend sẵn'}</span>
                      <div class="muted" style="margin-top:4px;">${escapeHtml(r.dependencyTag)}</div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <!-- Mobile Cards -->
        <div class="mobile-cards-only card-list">
          ${filtered.map(function (r) {
            return `
              <article class="list-card" data-matrix-card="${r.stt}">
                <div class="list-card-row">
                  <strong class="mono">#${r.stt} · ${escapeHtml(r.method)} ${escapeHtml(r.path)}</strong>
                  <span class="badge ${r.isMockOrDep ? 'badge-warning' : 'badge-success'}">${escapeHtml(r.scenario)}</span>
                </div>
                <div><strong>Điểm vào:</strong> ${escapeHtml(r.entry)}</div>
                <div class="muted"><strong>Vai trò:</strong> ${escapeHtml(r.roleScope)} · <strong>Điều kiện:</strong> ${escapeHtml(r.condition)}</div>
                <div><strong>Đích:</strong> ${escapeHtml(r.destination)}</div>
                <div class="muted">${escapeHtml(r.outcome)}</div>
                <div class="muted"><strong>Nguồn:</strong> ${escapeHtml(r.dependencyTag)}</div>
              </article>
            `;
          }).join('')}
        </div>
      `}
    `;
  }

  function renderMatrixView() {
    const mockDepCount = DATA.MATRIX_ROWS.filter(function (r) { return r.isMockOrDep; }).length;

    return `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title" tabindex="-1">Ma trận đối chiếu 100 thao tác API · 10 nhóm (A1–A10)</h1>
          <p class="page-subtitle">Đối chiếu trực tiếp từ <code>docs/SCREEN_FLOW.md</code> (93 thao tác chính + 7 thao tác bổ sung từ test). Endpoint vận hành tách riêng bên dưới.</p>
        </div>
        <div class="page-actions">
          <span class="badge badge-primary">Tổng nghiệp vụ: ${DATA.MATRIX_ROWS.length} dòng</span>
          <span class="badge badge-warning">Mock / phụ thuộc: ${mockDepCount} dòng</span>
        </div>
      </div>

      <section class="card">
        <div class="filter-bar">
          <div class="field">
            <label for="mx-group">Nhóm ma trận (1–10)</label>
            <select id="mx-group">
              <option value="ALL">Tất cả 10 nhóm (100 dòng)</option>
              ${DATA.GROUPS.map(function (g) {
                return `<option value="${g.id}" ${state.matrixGroupFilter === g.id ? 'selected' : ''}>${g.number}. ${escapeHtml(g.name)} (${g.count})</option>`;
              }).join('')}
            </select>
          </div>
          <div class="field">
            <label for="mx-scenario">Ca diễn tập (A1–A10)</label>
            <select id="mx-scenario">
              <option value="ALL">Tất cả A1–A10</option>
              ${['A1','A2','A3','A4','A5','A6','A7','A8','A9','A10'].map(function (sc) {
                return `<option value="${sc}" ${state.matrixScenarioFilter === sc ? 'selected' : ''}>${sc}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="field">
            <label for="mx-dep">Nguồn dữ liệu / phụ thuộc</label>
            <select id="mx-dep">
              <option value="ALL" ${state.matrixMockFilter === 'ALL' ? 'selected' : ''}>Tất cả</option>
              <option value="MOCK_DEP" ${state.matrixMockFilter === 'MOCK_DEP' ? 'selected' : ''}>Chỉ Mock / Phụ thuộc (${mockDepCount})</option>
              <option value="READY" ${state.matrixMockFilter === 'READY' ? 'selected' : ''}>Backend sẵn có (${100 - mockDepCount})</option>
            </select>
          </div>
          <div class="field">
            <label for="mx-search">Tìm theo đường dẫn / nhãn</label>
            <input id="mx-search" type="search" placeholder="VD: /api/uas7, Tiếp nhận..." />
          </div>
        </div>
      </section>

      <div id="matrix-results-region">
        ${renderMatrixResultsMarkup()}
      </div>

      <!-- Separate Operational Endpoints -->
      <section class="card" aria-label="Endpoint vận hành tách riêng">
        <div class="card-header">
          <h2 class="card-title">Endpoint vận hành ngoài 100 thao tác nghiệp vụ</h2>
          <span class="badge badge-neutral">Loại trừ khỏi 100 dòng</span>
        </div>
        <div class="card-list">
          ${DATA.OPERATIONAL_ENDPOINTS.map(function (op) {
            return `
              <div class="card-subtle">
                <strong class="mono">${escapeHtml(op.api)}</strong>
                <div class="muted">${escapeHtml(op.trigger)} — ${escapeHtml(op.detail)}</div>
              </div>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  function renderGroupView(groupId) {
    const group = DATA.GROUPS.find(function (g) { return g.id === groupId; });
    const rows = DATA.MATRIX_ROWS.filter(function (r) { return r.groupId === groupId; });
    const renderer = SCREENS.GROUP_RENDERERS[groupId];

    const idx = DATA.GROUPS.findIndex(function (g) { return g.id === groupId; });
    const prevGroup = idx > 0 ? DATA.GROUPS[idx - 1] : null;
    const nextGroup = idx < DATA.GROUPS.length - 1 ? DATA.GROUPS[idx + 1] : null;

    return `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title" tabindex="-1">Nhóm ${group.number} · ${escapeHtml(group.name)}</h1>
          <p class="page-subtitle">Gồm <strong>${group.count} thao tác API</strong> (${escapeHtml(group.scenario)}) · Vai trò chính: <strong>${escapeHtml(group.roles.join(', '))}</strong> · Thiết kế đầy đủ cho Desktop (1440×900) và Mobile (390×844).</p>
        </div>
        <div class="page-actions">
          ${prevGroup ? `<button type="button" class="btn btn-outline btn-sm" data-nav="${prevGroup.id}">← Nhóm ${prevGroup.number}</button>` : ''}
          ${nextGroup ? `<button type="button" class="btn btn-primary btn-sm" data-nav="${nextGroup.id}">Nhóm ${nextGroup.number} →</button>` : ''}
        </div>
      </div>

      ${renderer ? renderer() : ''}

      <section class="card" aria-label="Danh sách API thuộc nhóm ${escapeHtml(group.name)}">
        <div class="card-header">
          <h2 class="card-title">Đối chiếu ${rows.length} thao tác API thuộc Nhóm ${group.number} (${escapeHtml(group.scenario)})</h2>
          <button type="button" class="btn btn-outline btn-sm" data-nav="matrix">Mở toàn bộ ma trận 100 dòng</button>
        </div>
        <div class="desktop-table-only table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>API</th>
                <th>Điểm vào / Nhãn</th>
                <th>Vai trò / Trạng thái</th>
                <th>Kết quả &amp; Phụ thuộc</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map(function (r) {
                return `
                  <tr>
                    <td class="mono">${r.stt}</td>
                    <td><strong class="mono">${escapeHtml(r.method)} ${escapeHtml(r.path)}</strong></td>
                    <td>${escapeHtml(r.entry)}</td>
                    <td>${escapeHtml(r.roleScope)}<div class="muted">${escapeHtml(r.condition)}</div></td>
                    <td>
                      <div>${escapeHtml(r.outcome)}</div>
                      <span class="badge ${r.isMockOrDep ? 'badge-warning' : 'badge-success'}" style="margin-top:4px;">${escapeHtml(r.dependencyTag)}</span>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="mobile-cards-only card-list">
          ${rows.map(function (r) {
            return `
              <article class="list-card">
                <div class="list-card-row">
                  <strong class="mono">#${r.stt} ${escapeHtml(r.method)} ${escapeHtml(r.path)}</strong>
                  <span class="badge ${r.isMockOrDep ? 'badge-warning' : 'badge-success'}">${escapeHtml(r.kind)}</span>
                </div>
                <div>${escapeHtml(r.entry)}</div>
                <div class="muted">${escapeHtml(r.roleScope)}</div>
                <div class="muted">${escapeHtml(r.outcome)}</div>
              </article>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  /* --- Bind Interactive Behavior Inside Rendered Views --- */
  function bindViewInteractions() {
    // Password show/hide toggles
    els.viewRoot.querySelectorAll('[data-toggle-pass]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const input = document.getElementById(btn.getAttribute('data-toggle-pass'));
        if (!input) return;
        const isPass = input.type === 'password';
        input.type = isPass ? 'text' : 'password';
        btn.textContent = isPass ? 'Ẩn' : 'Hiện';
        btn.setAttribute('aria-pressed', String(isPass));
      });
    });

    // Facility Cascade Demo (Group 2)
    const cascadeWrap = els.viewRoot.querySelector('[data-cascade-demo]');
    if (cascadeWrap) {
      const branchSel = document.getElementById('cascade-branch');
      const deptSel = document.getElementById('cascade-dept');
      const roomSel = document.getElementById('cascade-room');
      const statusEl = document.getElementById('cascade-status');

      const DEPT_MAP = {
        b1: [
          { id: 'd1', label: 'Khoa Da liễu' },
          { id: 'd2', label: 'Khoa Xét nghiệm mẫu' }
        ],
        b2: [
          { id: 'd3', label: 'Khoa Khám tổng hợp (CN-02)' }
        ]
      };
      const ROOM_MAP = {
        d1: [{ id: 'r1', label: 'Phòng A' }, { id: 'r2', label: 'Phòng B' }],
        d2: [{ id: 'r3', label: 'Phòng XN-1' }],
        d3: [{ id: 'r4', label: 'Phòng 201 (CN-02)' }]
      };

      branchSel.addEventListener('change', function () {
        const depts = DEPT_MAP[branchSel.value] || [];
        deptSel.innerHTML = '<option value="">-- Chọn khoa --</option>' +
          depts.map(function (d) { return `<option value="${d.id}">${escapeHtml(d.label)}</option>`; }).join('');
        roomSel.innerHTML = '<option value="">-- Không chọn / chọn sau khi chọn khoa --</option>';
        statusEl.textContent = 'Đã đổi Chi nhánh: Khoa và Phòng cũ không còn hợp lệ đã được xóa sạch.';
        announce('Đã xóa khoa và phòng cũ sau khi đổi chi nhánh');
      });

      deptSel.addEventListener('change', function () {
        const rooms = ROOM_MAP[deptSel.value] || [];
        roomSel.innerHTML = '<option value="">-- Không chọn phòng --</option>' +
          rooms.map(function (r) { return `<option value="${r.id}">${escapeHtml(r.label)}</option>`; }).join('');
        statusEl.textContent = 'Đã đổi Khoa: Phòng cũ không còn hợp lệ đã được xóa sạch.';
        announce('Đã cập nhật danh sách phòng theo khoa mới');
      });
    }

    // Birth Year Single / Range Demo (Group 4)
    const birthDemo = els.viewRoot.querySelector('[data-birthyear-demo]');
    if (birthDemo) {
      const toggle = document.getElementById('toggle-year-range');
      const singleWrap = document.getElementById('year-single-wrap');
      const rangeWrap = document.getElementById('year-range-wrap');
      const minIn = document.getElementById('bs-year-min');
      const maxIn = document.getElementById('bs-year-max');
      const errEl = document.getElementById('year-range-error');
      const searchBtn = document.getElementById('btn-run-year-search');

      toggle.addEventListener('change', function () {
        const isRange = toggle.checked;
        singleWrap.hidden = isRange;
        rangeWrap.hidden = !isRange;
        errEl.hidden = true;
        errEl.textContent = '';
        announce(isRange ? 'Đã bật chế độ Khoảng năm sinh' : 'Đã chuyển về chế độ Năm sinh đơn');
      });

      searchBtn.addEventListener('click', function () {
        errEl.hidden = true;
        errEl.textContent = '';
        if (toggle.checked) {
          const minV = Number(minIn.value);
          const maxV = Number(maxIn.value);
          if (minIn.value && maxIn.value && minV > maxV) {
            errEl.textContent = 'Năm sinh bắt đầu phải nhỏ hơn hoặc bằng năm sinh kết thúc (min_year <= max_year).';
            errEl.hidden = false;
            minIn.setAttribute('aria-invalid', 'true');
            minIn.focus();
            announce(errEl.textContent);
            return;
          }
          minIn.removeAttribute('aria-invalid');
          showToast('Đã gửi truy vấn khoảng năm sinh: ' + minV + '–' + maxV + ' (về trang 1)', 'success');
        } else {
          const singleV = document.getElementById('bs-year-single').value;
          showToast('Đã gửi truy vấn năm sinh đơn min_year=' + (singleV || 'bỏ trống') + ' (về trang 1)', 'success');
        }
      });
    }

    // Dependent Conditional Question Demo (Group 4) — pure textContent rendering (no innerHTML injection)
    const condDemo = els.viewRoot.querySelector('[data-conditional-demo]');
    if (condDemo) {
      const yesR = document.getElementById('cond-q1-yes');
      const noR = document.getElementById('cond-q1-no');
      const q2Wrap = document.getElementById('cond-q2-wrap');
      const q2Input = document.getElementById('cond-q2-input');
      const q2Err = document.getElementById('cond-q2-err');
      const summary = document.getElementById('cond-review-summary');

      const renderCondSummary = function (showChild) {
        summary.textContent = '';
        const strong = document.createElement('strong');
        strong.textContent = 'Xem trước payload Xem lại: ';
        summary.appendChild(strong);
        const msg = showChild
          ? 'Gồm Q1 ("Có") và Q1.1 ("' + (q2Input.value || 'chưa nhập') + '").'
          : 'Chỉ gửi Q1 ("Không"). Câu con Q1.1 đã bị ẩn, xóa lỗi và loại khỏi trang Xem lại & payload.';
        summary.appendChild(document.createTextNode(msg));
      };

      const updateCond = function (announceChange) {
        const showChild = yesR.checked;
        q2Wrap.hidden = !showChild;
        if (!showChild) {
          q2Err.hidden = true;
          q2Input.removeAttribute('aria-invalid');
          renderCondSummary(false);
          if (announceChange) announce('Đã ẩn câu hỏi phụ thuộc Q1.1 và loại khỏi bản xem lại');
        } else {
          renderCondSummary(true);
          if (announceChange) announce('Đã hiện câu hỏi phụ thuộc Q1.1');
        }
      };

      yesR.addEventListener('change', function () { updateCond(true); });
      noR.addEventListener('change', function () { updateCond(true); });
      q2Input.addEventListener('input', function () { updateCond(false); });
    }

    // Demo Tablist + Mobile Select Sync with Arrow Keys & Roving Tabindex (Group 4)
    const demoTablist = els.viewRoot.querySelector('[data-demo-tablist]');
    if (demoTablist) {
      const tabs = Array.from(demoTablist.querySelectorAll('[role="tab"]'));
      const select = els.viewRoot.querySelector('[data-demo-tabselect]');
      const panel = document.getElementById('g4-tab-panel');
      const TAB_TEXT = {
        overview: '<strong>Tổng quan hồ sơ HS-01:</strong> Trạng thái <em>Đang khám</em> · BS Minh phụ trách. ĐD Linh chỉ xem đọc; BS Vy không thấy nút Kê toa/Hoàn tất.',
        answers: '<strong>Câu trả lời HS-01:</strong> Q1 = Có · Q1.1 = Cẳng tay trái (kèm 2 ảnh). BN/BS được phép sửa khi hồ sơ mở.',
        images: '<strong>Ảnh HS-01 (2):</strong> 2 ảnh tải qua route xác thực <code>/api/image-attachments/view/:id</code>; thu hồi blob URL khi đóng.',
        uas7: '<strong>UAS7 (Chỉ đọc từ ngữ cảnh HS-01):</strong> 12 điểm · 4/7 ngày đã ghi · Tuần chưa đủ dữ liệu.',
        rx: '<strong>Toa thuốc &amp; xét nghiệm:</strong> Toa mẫu 1 dòng (tối đa 30) · XN-01 Chờ kết quả, XN-02 Đã có kết quả fixture.'
      };

      const activate = function (val, focusTab) {
        tabs.forEach(function (t) {
          const isMatch = t.getAttribute('data-tab-val') === val;
          t.classList.toggle('active', isMatch);
          t.setAttribute('aria-selected', String(isMatch));
          t.setAttribute('tabindex', isMatch ? '0' : '-1');
          if (isMatch) {
            if (panel) panel.setAttribute('aria-labelledby', t.id);
            if (focusTab) t.focus();
          }
        });
        if (select) select.value = val;
        if (panel) panel.innerHTML = TAB_TEXT[val] || '';
      };

      tabs.forEach(function (t, i) {
        t.addEventListener('click', function () { activate(t.getAttribute('data-tab-val'), true); });
        t.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            activate(tabs[(i + 1) % tabs.length].getAttribute('data-tab-val'), true);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            activate(tabs[(i - 1 + tabs.length) % tabs.length].getAttribute('data-tab-val'), true);
          } else if (e.key === 'Home') {
            e.preventDefault();
            activate(tabs[0].getAttribute('data-tab-val'), true);
          } else if (e.key === 'End') {
            e.preventDefault();
            activate(tabs[tabs.length - 1].getAttribute('data-tab-val'), true);
          }
        });
      });

      if (select) {
        select.addEventListener('change', function () { activate(select.value, false); });
      }
    }

    // Dynamic Prescription Rows (Group 6, max 30)
    const rxDemo = els.viewRoot.querySelector('[data-dynamic-rx]');
    if (rxDemo) {
      const list = document.getElementById('rx-rows-list');
      const counter = document.getElementById('rx-row-counter');
      const addBtn = document.getElementById('btn-add-rx-row');
      let rxSeq = 1;

      const syncRx = function () {
        const rows = Array.from(list.querySelectorAll('[data-rx-row]'));
        counter.textContent = rows.length + ' / 30 dòng';
        addBtn.disabled = rows.length >= 30;
        rows.forEach(function (r, idx) {
          r.querySelector('strong').textContent = 'Dòng thuốc #' + (idx + 1);
          const rm = r.querySelector('[data-remove-rx]');
          rm.disabled = rows.length <= 1;
        });
      };

      addBtn.addEventListener('click', function () {
        const cur = list.querySelectorAll('[data-rx-row]').length;
        if (cur >= 30) return;
        rxSeq += 1;
        const row = document.createElement('div');
        row.className = 'dynamic-row';
        row.setAttribute('data-rx-row', '');
        row.innerHTML = `
          <div class="list-card-row">
            <strong>Dòng thuốc #${cur + 1}</strong>
            <button type="button" class="btn btn-danger-soft btn-sm" data-remove-rx>Xóa dòng</button>
          </div>
          <div class="two-col-grid">
            <div class="field">
              <label for="rx-name-${rxSeq}">Tên thuốc (mẫu) <span class="req-mark">*</span></label>
              <input id="rx-name-${rxSeq}" type="text" placeholder="Nhập tên thuốc mẫu..." />
            </div>
            <div class="field">
              <label for="rx-dose-${rxSeq}">Liều dùng <span class="req-mark">*</span></label>
              <input id="rx-dose-${rxSeq}" type="text" placeholder="VD: 1 đơn vị mẫu" />
            </div>
          </div>
        `;
        row.querySelector('[data-remove-rx]').addEventListener('click', function () {
          row.remove();
          syncRx();
          announce('Đã xóa một dòng thuốc');
        });
        list.appendChild(row);
        syncRx();
        document.getElementById('rx-name-' + rxSeq).focus();
        announce('Đã thêm dòng thuốc thứ ' + (cur + 1));
      });
    }

    // Dynamic Lab Rows (Group 6, max 20)
    const labDemo = els.viewRoot.querySelector('[data-dynamic-lab]');
    if (labDemo) {
      const list = document.getElementById('lab-rows-list');
      const counter = document.getElementById('lab-row-counter');
      const addBtn = document.getElementById('btn-add-lab-row');
      let labSeq = 1;

      const syncLab = function () {
        const rows = Array.from(list.querySelectorAll('[data-lab-row]'));
        counter.textContent = rows.length + ' / 20 dòng';
        addBtn.disabled = rows.length >= 20;
        rows.forEach(function (r, idx) {
          r.querySelector('strong').textContent = 'Mục xét nghiệm #' + (idx + 1);
          const rm = r.querySelector('[data-remove-lab]');
          rm.disabled = rows.length <= 1;
        });
      };

      addBtn.addEventListener('click', function () {
        const cur = list.querySelectorAll('[data-lab-row]').length;
        if (cur >= 20) return;
        labSeq += 1;
        const row = document.createElement('div');
        row.className = 'dynamic-row';
        row.setAttribute('data-lab-row', '');
        row.innerHTML = `
          <div class="list-card-row">
            <strong>Mục xét nghiệm #${cur + 1}</strong>
            <button type="button" class="btn btn-danger-soft btn-sm" data-remove-lab>Xóa mục</button>
          </div>
          <div class="two-col-grid">
            <div class="field">
              <label for="lab-name-${labSeq}">Tên xét nghiệm (mẫu) <span class="req-mark">*</span></label>
              <input id="lab-name-${labSeq}" type="text" placeholder="VD: Xét nghiệm mẫu XN-03" />
            </div>
            <div class="field">
              <label for="lab-desc-${labSeq}">Mô tả</label>
              <input id="lab-desc-${labSeq}" type="text" placeholder="Mô tả tùy chọn" />
            </div>
          </div>
        `;
        row.querySelector('[data-remove-lab]').addEventListener('click', function () {
          row.remove();
          syncLab();
          announce('Đã xóa một mục xét nghiệm');
        });
        list.appendChild(row);
        syncLab();
        document.getElementById('lab-name-' + labSeq).focus();
        announce('Đã thêm mục xét nghiệm thứ ' + (cur + 1));
      });
    }

    // State Catalogue Selector (in-place DOM update preserves focus + ArrowLeft/ArrowRight/Home/End)
    const stateTablist = els.viewRoot.querySelector('[data-state-tablist]');
    if (stateTablist) {
      const stateTabs = Array.from(stateTablist.querySelectorAll('[data-state-pick]'));
      const mSel = document.getElementById('mobile-state-select');
      const titleEl = document.getElementById('state-active-title');
      const badgeEl = document.getElementById('state-active-badge');
      const panelEl = document.getElementById('state-live-preview');

      const applyActiveState = function (stateId, focusDesktopTab) {
        const activeObj = DATA.STATE_CATALOGUE.find(function (s) { return s.id === stateId; }) || DATA.STATE_CATALOGUE[0];
        state.activeStateId = activeObj.id;

        if (titleEl) titleEl.textContent = 'Bộ tái hiện nhanh trạng thái: ' + activeObj.title;
        if (badgeEl) {
          badgeEl.className = 'badge ' + activeObj.badgeClass;
          badgeEl.textContent = activeObj.badge;
        }
        stateTabs.forEach(function (t) {
          const isMatch = t.getAttribute('data-state-pick') === activeObj.id;
          t.classList.toggle('active', isMatch);
          t.setAttribute('aria-selected', String(isMatch));
          t.setAttribute('tabindex', isMatch ? '0' : '-1');
          if (isMatch && focusDesktopTab) {
            t.focus();
          }
        });
        if (mSel && mSel.value !== activeObj.id) {
          mSel.value = activeObj.id;
        }
        if (panelEl) {
          panelEl.setAttribute('aria-labelledby', 'state-tab-' + activeObj.id);
          panelEl.innerHTML = renderStateLivePanelMarkup(activeObj);
        }
        announce('Đang xem trạng thái: ' + activeObj.title);
      };

      stateTabs.forEach(function (btn, idx) {
        btn.addEventListener('click', function () {
          applyActiveState(btn.getAttribute('data-state-pick'), true);
        });
        btn.addEventListener('keydown', function (e) {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            applyActiveState(stateTabs[(idx + 1) % stateTabs.length].getAttribute('data-state-pick'), true);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            applyActiveState(stateTabs[(idx - 1 + stateTabs.length) % stateTabs.length].getAttribute('data-state-pick'), true);
          } else if (e.key === 'Home') {
            e.preventDefault();
            applyActiveState(stateTabs[0].getAttribute('data-state-pick'), true);
          } else if (e.key === 'End') {
            e.preventDefault();
            applyActiveState(stateTabs[stateTabs.length - 1].getAttribute('data-state-pick'), true);
          }
        });
      });

      if (mSel) {
        mSel.addEventListener('change', function () {
          applyActiveState(mSel.value, false);
        });
      }
    }

    // Matrix Filters & Search (in-place results update preserves focus, cursor, quotes & IME)
    const mxGroup = document.getElementById('mx-group');
    if (mxGroup) {
      const mxScenario = document.getElementById('mx-scenario');
      const mxDep = document.getElementById('mx-dep');
      const mxSearch = document.getElementById('mx-search');
      const resultsRegion = document.getElementById('matrix-results-region');

      // Assign search value via DOM property, never HTML attribute interpolation
      mxSearch.value = state.matrixSearch;

      const updateMatrixResults = function () {
        resultsRegion.innerHTML = renderMatrixResultsMarkup();
      };

      mxGroup.addEventListener('change', function () {
        state.matrixGroupFilter = mxGroup.value;
        updateMatrixResults();
      });
      mxScenario.addEventListener('change', function () {
        state.matrixScenarioFilter = mxScenario.value;
        updateMatrixResults();
      });
      mxDep.addEventListener('change', function () {
        state.matrixMockFilter = mxDep.value;
        updateMatrixResults();
      });

      let isComposing = false;
      mxSearch.addEventListener('compositionstart', function () {
        isComposing = true;
      });
      mxSearch.addEventListener('compositionend', function () {
        isComposing = false;
        state.matrixSearch = mxSearch.value;
        updateMatrixResults();
      });
      mxSearch.addEventListener('input', function () {
        if (isComposing) return;
        state.matrixSearch = mxSearch.value;
        updateMatrixResults();
      });
    }
  }

  /* --- Main Render --- */
  function renderView(moveFocus) {
    renderNav();
    if (state.route === 'hs01') {
      els.viewRoot.innerHTML = renderHs01View();
    } else if (state.route === 'tokens') {
      els.viewRoot.innerHTML = renderTokensView();
    } else if (state.route === 'states') {
      els.viewRoot.innerHTML = renderStatesView();
    } else if (state.route === 'matrix') {
      els.viewRoot.innerHTML = renderMatrixView();
    } else if (state.route.indexOf('group-') === 0) {
      els.viewRoot.innerHTML = renderGroupView(state.route);
    } else {
      state.route = 'hs01';
      els.viewRoot.innerHTML = renderHs01View();
    }

    bindViewInteractions();

    if (moveFocus) {
      const h1 = els.viewRoot.querySelector('h1');
      if (h1) h1.focus();
    }
  }

  function navigateTo(routeId, moveFocus) {
    const valid = OVERVIEW_ROUTES.some(function (r) { return r.id === routeId; }) ||
      DATA.GROUPS.some(function (g) { return g.id === routeId; });
    state.route = valid ? routeId : 'hs01';
    if (window.location.hash !== '#' + state.route) {
      window.location.hash = '#' + state.route;
    }
    closeDrawer(false);
    renderView(moveFocus !== false);
    window.scrollTo(0, 0);
  }

  /* --- Global Event Delegation --- */
  document.addEventListener('click', function (e) {
    const navBtn = e.target.closest('[data-nav]');
    if (navBtn) {
      e.preventDefault();
      navigateTo(navBtn.getAttribute('data-nav'), true);
      return;
    }
    const overlayBtn = e.target.closest('[data-open-overlay]');
    if (overlayBtn) {
      e.preventDefault();
      openOverlay(overlayBtn.getAttribute('data-open-overlay'), overlayBtn);
      return;
    }
  });

  els.overlayRoot.addEventListener('click', function (e) {
    if (e.target === els.overlayRoot) {
      closeOverlay();
    }
  });

  els.btnMobileMenu.addEventListener('click', openDrawer);
  els.btnCloseMobileMenu.addEventListener('click', function () { closeDrawer(true); });
  els.mobileBackdrop.addEventListener('click', function () { closeDrawer(true); });

  els.roleLensSelect.addEventListener('change', function () {
    state.roleLens = els.roleLensSelect.value;
    renderView(false);
    announce('Đã chuyển góc nhìn vai trò sang ' + els.roleLensSelect.options[els.roleLensSelect.selectedIndex].text);
  });

  els.btnHeaderMatrix.addEventListener('click', function () {
    navigateTo('matrix', true);
  });

  window.addEventListener('hashchange', function () {
    const h = (window.location.hash || '').replace(/^#/, '');
    if (h && h !== state.route) {
      state.route = h;
      renderView(true);
    }
  });

  if (typeof mqMobile.addEventListener === 'function') {
    mqMobile.addEventListener('change', syncSidebarA11y);
  }
  window.addEventListener('resize', syncSidebarA11y);

  // Initial Boot
  const initialHash = (window.location.hash || '').replace(/^#/, '');
  if (initialHash) {
    const valid = OVERVIEW_ROUTES.some(function (r) { return r.id === initialHash; }) ||
      DATA.GROUPS.some(function (g) { return g.id === initialHash; });
    if (valid) state.route = initialHash;
  }
  syncSidebarA11y();
  renderView(false);
})();
