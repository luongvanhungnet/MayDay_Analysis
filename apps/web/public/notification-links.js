import {apiRequest, formatRecordCode, showToast} from './api.js';
import {appState, navigate} from './router.js';

import {isUnreadNotification, notificationDestination, positiveId} from './notification-display.js';
export {isUnreadNotification, notificationDestination, notificationDisplay} from './notification-display.js';

export async function readUnreadCount(signal) {
  const res = await apiRequest('/api/notifications/unread-count', {signal});
  const count = res.data?.unread_count;
  return res.ok && Number.isSafeInteger(Number(count)) && count != null && count !== '' && Number(count) >= 0 ? Number(count) : null;
}

export async function markNotificationRead(n, onChanged) {
  const id = positiveId(n?.id);
  if (!id || !isUnreadNotification(n)) return true;
  const actor = appState.user;
  const result = await apiRequest('/api/notifications/'+encodeURIComponent(id), {method:'PUT',body:{},signal:AbortSignal.timeout(10000)});
  if (appState.user !== actor) return false;
  if (!result.ok) {
    showToast('Đã mở thông báo nhưng chưa cập nhật được trạng thái đã đọc.', 'warn');
    return false;
  }
  n.is_read = '1';
  const count = await readUnreadCount(AbortSignal.timeout(6000));
  if (appState.user !== actor) return false;
  appState.unreadCount = count ?? Math.max(0,appState.unreadCount-1);
  onChanged?.(n);
  return true;
}

export async function openRecordNotification(n, onChanged, onError = (message) => showToast(message,'warn')) {
  const related = notificationDestination(n);
  if (!related.recordId) return false;
  const actor = appState.user;
  const currentPath = window.location.pathname;
  const next = '/records/'+encodeURIComponent(related.recordId);
  const access = await apiRequest('/api/medical_records/'+encodeURIComponent(related.recordId)+'/summary',{signal:AbortSignal.timeout(10000)});
  if (actor !== appState.user || currentPath !== window.location.pathname) return false;
  if (!access.ok) {
    onError('Không mở được hồ sơ đích ('+formatRecordCode(related.recordId)+'). Thông báo chưa bị đánh dấu đã đọc.');
    return false;
  }
  const previousTab = appState.viewCache.recordTabs[related.recordId];
  appState.viewCache.recordTabs[related.recordId] = related.tab;
  const didOpen = await navigate(next,{origin:{type:'notifications',label:'Quay lại thông báo',path:'/notifications',related}});
  if (!didOpen) {
    if (previousTab == null) delete appState.viewCache.recordTabs[related.recordId];
    else appState.viewCache.recordTabs[related.recordId] = previousTab;
    return false;
  }
  if (actor === appState.user) await markNotificationRead(n,onChanged);
  return true;
}
