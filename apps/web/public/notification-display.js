import {formatRecordCode} from './api.js';

const LAB_TYPES = new Set(['lab_request', 'KET_QUA_CAN_LAM_SANG']);
const RX_TYPES = new Set(['prescription', 'DON_THUOC']);
export const positiveId =(value) => ['string','number'].includes(typeof value) && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? String(value) : null;
export const isUnreadNotification = (n) => ![true, 1, '1', 'true'].includes(n.is_read);

function notificationWeek(value) {
  if(typeof value!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value))return null;
  const day=new Date(value+'T12:00:00Z');
  if(!Number.isFinite(+day)||day.toISOString().slice(0,10)!==value)return null;
  day.setUTCDate(day.getUTCDate()-((day.getUTCDay()+6)%7));
  return day.toISOString().slice(0,10);
}

export function notificationDestination(n) {
  const data = n?.data;
  const recordId = positiveId(data?.medical_record_id);
  const isUas7=n?.type==='uas7_updated'||data?.event==='uas7_updated';
  const tab = LAB_TYPES.has(n?.type) ? 'labs' : RX_TYPES.has(n?.type) ? 'prescriptions' : isUas7 ? 'uas7' : 'overview';
  const itemId = tab === 'labs' ? positiveId(data?.lab_request_id) :
    tab === 'prescriptions' ? positiveId(data?.prescription_id) : null;
  const weekStart=tab==='uas7'?notificationWeek(data?.score_date):null;
  return {recordId, tab, itemId, ...(weekStart?{weekStart}:{})};
}

export function notificationDisplay(n) {
  const {recordId,tab,itemId} = notificationDestination(n);
  let title = String(n.title || 'Thông báo hệ thống').trim();
  if (tab === 'labs') {
    // New notices carry an event; keep both historic Vietnamese titles readable.
    const historicalResultTitle = /^(?:có\s+)?kết quả(?=\s|[.:,·-]|$)/iu.test(title);
    const result = n?.data?.event === 'lab_result_ready' || historicalResultTitle;
    if (result && !historicalResultTitle) title = 'Có kết quả xét nghiệm';
    title = result ? title + (itemId ? ' · Chỉ định #'+itemId : '') : (itemId ? 'Chỉ định xét nghiệm #'+itemId : 'Chỉ định xét nghiệm');
  }
  if (tab === 'uas7') title = 'Cập nhật nhật ký UAS7';
  if (tab === 'prescriptions') title = itemId ? 'Toa thuốc #'+itemId : 'Đơn thuốc mới';
  const context = recordId ? 'Hồ sơ '+formatRecordCode(recordId) : '';
  // Old notifications carry only the record ID. Never use the notification ID
  // as if it were a prescription or lab order number.
  const body = String(n.body || '').trim();
  const message = ['Vui lòng xem hồ sơ khám.','Bạn có thông báo mới'].includes(body) ? '' : body;
  return {title,context,message,tab};
}
