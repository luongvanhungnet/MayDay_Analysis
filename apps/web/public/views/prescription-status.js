import {STATUS_LABELS} from '../api.js';

const rxStatuses = {
  DANG_DIEU_TRI:{tone:'info',label:'Đang điều trị'},
  HOAN_THANH:{tone:'ok',label:'Đã hoàn thành'},
  HUY:{tone:'cancelled',label:'Đã hủy'},
};
const recordTones = {draft:'draft',pending:'warn',in_progress:'info',completed:'ok',cancelled:'cancelled'};
const unrecorded = {tone:'neutral',label:'Chưa ghi nhận'};

export const prescriptionState = code => Object.hasOwn(rxStatuses, code) ? rxStatuses[code] : unrecorded;
export const careRecordState = code => Object.hasOwn(recordTones, code)
  ? {tone:recordTones[code],label:STATUS_LABELS[code]} : unrecorded;
