import { apiRequest, escapeHtml, formatTime, showToast } from './api.js';
import { icon } from './ui-kit.js';

const byId = (id) => document.getElementById(id);
const labelFor = (item) => item.title || ({
  prescription: 'Đơn thuốc mới',
  lab_request: 'Chỉ định xét nghiệm',
})[item.type] || 'Thông báo hệ thống';
const unread = (item) => String(item.is_read) !== '1';

export function createHeaderPopovers({ getUser, openProfile, openInbox, updateUnread }) {
  const notifications = byId('btn-header-notifications');
  const account = byId('btn-header-profile');
  const preview = byId('md-notification-preview');
  let active = null;
  let load = null;
  const panelFor = (button) => byId(button.getAttribute('aria-controls'));

  function close(restoreFocus = false) {
    if (!active) return;
    const button = active;
    active = null;
    panelFor(button).hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (load) load.abort();
    load = null;
    preview.replaceChildren();
    preview.removeAttribute('aria-busy');
    if (restoreFocus) button.focus();
  }

  function printItems(items) {
    if (!items.length) {
      preview.innerHTML = '<p class="md-popup-state" role="status">Bạn chưa có thông báo.</p>';
      return;
    }
    preview.innerHTML = items.slice(0, 5).map((item, i) => {
      return `<details class="md-notification-item">
        <summary>
          <span class="md-notification-glyph" aria-hidden="true">${icon(item.type === 'lab_request' ? 'chart' : 'record')}</span>
          <span class="md-notification-label"><strong>${escapeHtml(labelFor(item))}</strong><small>${escapeHtml(formatTime(item.created_at))}</small></span>
          ${unread(item) ? '<span class="md-unread-dot" aria-label="Chưa đọc" role="img"></span>' : ''}
        </summary>
        <div class="md-notification-detail">
          <p>${escapeHtml(item.body || 'Mở hộp thư để xem các thao tác liên quan.')}</p>
          ${unread(item) ? `<button type="button" class="md-popover-link" data-read-notification="${i}">Đánh dấu đã đọc</button>` : ''}
        </div>
      </details>`;
    }).join('');
    for (const control of preview.querySelectorAll('[data-read-notification]')) {
      control.addEventListener('click', async () => {
        const i = Number(control.dataset.readNotification);
        const owner = getUser();
        control.disabled = true;
        try {
          const result = await apiRequest('/api/notifications/' + encodeURIComponent(items[i].id), { method: 'PUT', body: {} });
          if (getUser() !== owner) return;
          if (!result.ok) { showToast(result.message, 'error'); return; }
          items[i] = { ...items[i], is_read: 1 };
          if (!control.isConnected) {
            if (active === notifications) await showNotifications();
            return;
          }
          updateUnread(items.filter(unread).length);
          const row = control.closest('details');
          row.querySelector('.md-unread-dot')?.remove();
          row.querySelector('summary').focus();
          control.remove();
        } finally {
          control.disabled = false;
        }
      });
    }
  }

  async function showNotifications() {
    load?.abort();
    const request = new AbortController();
    const owner = getUser();
    load = request;
    preview.setAttribute('aria-busy', 'true');
    preview.innerHTML = '<p class="md-popup-state" role="status"><span class="md-mini-spinner" aria-hidden="true"></span> Đang tải thông báo…</p>';
    const result = await apiRequest('/api/notifications?page=1&limit=20', {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
    });
    if (request !== load || active !== notifications || getUser() !== owner) return;
    preview.removeAttribute('aria-busy');
    if (!result.ok) {
      preview.innerHTML = '<p class="md-popup-state" role="status">Chưa tải được thông báo.</p><button type="button" class="md-popover-link">Thử lại</button>';
      preview.querySelector('button').addEventListener('click', () => {
        byId('md-notification-title').focus();
        void showNotifications();
      });
      return;
    }
    const items = Array.isArray(result.data) ? result.data : [];
    updateUnread(items.filter(unread).length);
    printItems(items);
  }

  for (const button of [notifications, account]) {
    button.addEventListener('click', () => {
      const toggleOff = active === button;
      close();
      if (toggleOff || !getUser()) return;
      active = button;
      panelFor(button).hidden = false;
      button.setAttribute('aria-expanded', 'true');
      if (button === notifications) {
        byId('md-notification-title').focus();
        void showNotifications();
      } else {
        byId('btn-view-profile').focus();
      }
    });
  }
  byId('btn-view-profile').addEventListener('click', () => { close(true); void openProfile(); });
  byId('btn-open-notification-inbox').addEventListener('click', () => { close(true); void openInbox(); });
  const contains = (target) => active && (active.contains(target) || panelFor(active).contains(target));
  document.addEventListener('pointerdown', (event) => { if (active && !contains(event.target)) close(panelFor(active).contains(document.activeElement)); });
  document.addEventListener('focusin', (event) => { if (active && !contains(event.target)) close(); });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !active || event.defaultPrevented || !contains(event.target)) return;
    event.preventDefault();
    close(true);
  });
  return { close };
}
