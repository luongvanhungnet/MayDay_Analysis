import {formatRecordCode} from './api.js';

const LAB_TYPES = new Set(['lab_request', 'KET_QUA_CAN_LAM_SANG']);
const RX_TYPES = new Set(['prescription', 'DON_THUOC']);
export const positiveId =(value) => ['string','number'].includes(typeof value) && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? String(value) : null;
export const isUnreadNotification = (n) => ![true, 1, '1', 'true'].includes(n.is_read);

export function notificationDestination(n) {
  const data = n?.data;
  const recordId = positiveId(data?.medical_record_id);
  const tab = LAB_TYPES.has(n?.type) ? 'labs' : RX_TYPES.has(n?.type) ? 'prescriptions' : 'overview';
  const itemId = tab === 'labs' ? positiveId(data?.lab_request_id) :
    tab === 'prescriptions' ? positiveId(data?.prescription_id) : null;
  return {recordId, tab, itemId};
}

export function notificationDisplay(n) {
  const {recordId,tab,itemId} = notificationDestination(n);
  let title = String(n.title || 'Thông báo hệ thống').trim();
  if (tab === 'labs') {
    const result = /^kết quả/i.test(title);
    title = result ? title + (itemId ? ' · Chỉ định #'+itemId : '') : (itemId ? 'Chỉ định xét nghiệm #'+itemId : 'Chỉ định xét nghiệm');
  }
  if (tab === 'prescriptions') title = itemId ? 'Toa thuốc #'+itemId : 'Đơn thuốc mới';
  const context = recordId ? 'Hồ sơ '+formatRecordCode(recordId) : '';
  // Old notifications carry only the record ID. Never use the notification ID
  // as if it were a prescription or lab order number.
  const body = String(n.body || '').trim();
  const message = ['Vui lòng xem hồ sơ khám.','Bạn có thông báo mới'].includes(body) ? '' : body;
  return {title,context,message,tab};
}
