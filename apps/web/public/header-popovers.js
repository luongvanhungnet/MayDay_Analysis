import { apiRequest, escapeHtml, formatTime, showToast } from './api.js';
import { icon } from './ui-kit.js';
import { isUnreadNotification, notificationDisplay, readUnreadCount } from './notification-links.js';

const byId = (id) => document.getElementById(id);
export function createHeaderPopovers({ getUser, openProfile, openInbox, openItem, updateUnread }) {
  const notifications = byId('btn-header-notifications');
  const account = byId('btn-header-profile');
  const preview = byId('md-notification-preview');
  const markAll = byId('md-notification-read-all');
  let markingAll = false;
  let openingItem = false;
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
      const display = notificationDisplay(item);
      const when = escapeHtml(formatTime(item.created_at));
      return `<button type="button" class="md-notification-item" data-open-notification="${i}">
        <span class="md-notification-glyph" aria-hidden="true">${icon(display.tab === 'labs' ? 'chart' : 'record')}</span>
        <span class="md-notification-label"><strong>${escapeHtml(display.title)}</strong>
          ${display.message ? `<span class="md-notification-message">${escapeHtml(display.message)}</span>` : ''}
          <small>${display.context ? escapeHtml(display.context)+' · ' : ''}${when}</small></span>
        ${isUnreadNotification(item) ? '<span class="md-unread-dot" aria-label="Chưa đọc" role="img"></span>' : ''}
      </button>`;
    }).join('');
    for (const control of preview.querySelectorAll('[data-open-notification]')) {
      control.addEventListener('click', async () => {
        if (openingItem || markingAll) return;
        openingItem = true;
        const item = items[Number(control.dataset.openNotification)];
        control.setAttribute('aria-busy', 'true');
        try { await openItem(item); }
        finally {
          openingItem = false;
          control.removeAttribute('aria-busy');
        }
      });
    }
  }

  markAll.addEventListener('click', async () => {
    if (markingAll || openingItem || markAll.disabled || !getUser()) return;
    const owner = getUser();
    markingAll = true;
    markAll.disabled = true;
    markAll.setAttribute('aria-busy', 'true');
    try {
      const result = await apiRequest('/api/notifications/read-all', {method:'PUT',body:{},signal:AbortSignal.timeout(10000)});
      if (getUser() !== owner) return;
      if (!result.ok) {
        showToast('Chưa đánh dấu được tất cả thông báo. Hãy thử lại.', 'error');
        return;
      }
      updateUnread(0);
      preview.querySelectorAll('.md-unread-dot').forEach(dot => dot.remove());
      showToast('Đã đánh dấu tất cả thông báo là đã đọc.', 'success');
    } finally {
      markingAll = false;
      markAll.removeAttribute('aria-busy');
      if (active === notifications && getUser() === owner) await showNotifications();
    }
  });

  async function showNotifications() {
    load?.abort();
    const request = new AbortController();
    const owner = getUser();
    load = request;
    preview.setAttribute('aria-busy', 'true');
    preview.innerHTML = '<p class="md-popup-state" role="status"><span class="md-mini-spinner" aria-hidden="true"></span> Đang tải thông báo…</p>';
    markAll.disabled = true;
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10000)]);
    const [result, unreadCount] = await Promise.all([
      apiRequest('/api/notifications?page=1&limit=20', {signal}),
      readUnreadCount(signal),
    ]);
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
    const count = unreadCount ?? items.filter(isUnreadNotification).length;
    updateUnread(count);
    markAll.disabled = markingAll || count <= 0;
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
