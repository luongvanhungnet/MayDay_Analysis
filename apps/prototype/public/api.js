// Core API client, session ID storage (opaque ID ONLY in sessionStorage), notifications & accessible dialogs

const SESSION_KEY = 'proto_sid';

export function getSessionId() {
  try {
    return window.sessionStorage.getItem(SESSION_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionId(sid) {
  try {
    if (sid) window.sessionStorage.setItem(SESSION_KEY, sid);
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function apiRequest(path, { method = 'GET', body = null } = {}) {
  const headers = {};
  const sid = getSessionId();
  if (sid) headers['X-Proto-Session'] = sid;
  if (body !== null) headers['Content-Type'] = 'application/json';

  const res = await fetch(path, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { ok: false, code: 9999, message: 'Phản hồi không đúng định dạng JSON', data: null, status: res.status };
  }

  const json = await res.json();
  return {
    ok: json.code === 1000,
    code: json.code,
    message: json.message || '',
    data: json.data,
    status: res.status,
  };
}

export async function fetchAuthorizedImageBlobUrl(imageId) {
  const headers = {};
  const sid = getSessionId();
  if (sid) headers['X-Proto-Session'] = sid;

  const res = await fetch(`/api/proto/images/${encodeURIComponent(imageId)}`, {
    headers,
    cache: 'no-store',
  });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || contentType.includes('application/json')) {
    let msg = 'Không thể tải ảnh xác thực';
    try {
      const errJson = await res.json();
      msg = errJson.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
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
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()} ${hh}:${mi}`;
}

export function announce(message) {
  const el = document.getElementById('live-announcer');
  if (el) {
    el.textContent = '';
    setTimeout(() => {
      el.textContent = message;
    }, 20);
  }
}

export function showToast(message, type = 'info') {
  announce(message);
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'toast-error' : type === 'success' ? 'toast-success' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3600);
}

let activeDialogCleanup = null;

export function closeDialog() {
  if (activeDialogCleanup) {
    const fn = activeDialogCleanup;
    activeDialogCleanup = null;
    fn();
  }
}

export function openDialog({ title, bodyHtml, footerButtons = [], size = '', onMount = null, opener = null }) {
  closeDialog();
  const root = document.getElementById('dialog-root');
  const previousFocus = opener || document.activeElement;

  root.innerHTML = `
    <div class="modal-card ${size === 'lg' ? 'modal-lg' : ''}" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
      <div class="modal-header">
        <h2 id="dlg-title">${escapeHtml(title)}</h2>
        <button type="button" class="icon-btn" data-dlg-close aria-label="Đóng hộp thoại">✕</button>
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

  const card = root.querySelector('.modal-card');
  const blobUrlsToRevoke = [];

  const cleanup = () => {
    for (const u of blobUrlsToRevoke) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // ignore
      }
    }
    document.removeEventListener('keydown', onKeyDown);
    root.hidden = true;
    root.innerHTML = '';
    if (previousFocus && typeof previousFocus.focus === 'function' && document.contains(previousFocus)) {
      previousFocus.focus();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeDialog();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = card.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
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
  };

  document.addEventListener('keydown', onKeyDown);
  activeDialogCleanup = cleanup;

  root.querySelector('[data-dlg-close]')?.addEventListener('click', () => closeDialog());
  footerButtons.forEach((btn, idx) => {
    const el = root.querySelector(`[data-dlg-btn="${idx}"]`);
    if (el) {
      el.addEventListener('click', async () => {
        if (btn.onClick) {
          const keepOpen = await btn.onClick(root, { registerBlobUrl: (u) => blobUrlsToRevoke.push(u) });
          if (keepOpen === true) return;
        }
        closeDialog();
      });
    }
  });

  if (onMount) {
    onMount(root, { registerBlobUrl: (u) => blobUrlsToRevoke.push(u), close: closeDialog });
  }

  const firstInput = card.querySelector('input, select, textarea, button[data-dlg-btn]');
  if (firstInput) firstInput.focus();
}

export function confirmDialog({ title, message, confirmLabel = 'Xác nhận', cancelLabel = 'Hủy', danger = false, opener = null }) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (val) => {
      if (resolved) return;
      resolved = true;
      resolve(val);
    };
    openDialog({
      title,
      bodyHtml: `<p>${escapeHtml(message)}</p>`,
      opener,
      footerButtons: [
        {
          label: cancelLabel,
          variant: 'btn-outline',
          onClick: () => finish(false),
        },
        {
          label: confirmLabel,
          variant: danger ? 'btn-danger' : 'btn-primary',
          onClick: () => finish(true),
        },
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
