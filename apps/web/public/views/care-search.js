// Search only fields already available to the viewer. Keep IDs of other actors
// and administrative data out of patient-facing text matching.
import {formatRecordCode, statusLabel} from '../api.js';

import {matchesSearch} from '../live-search.js';
export const matchesCareSearch = (query, fields) => matchesSearch(query,...fields);
export function matchesCareRecord(record, value) {
  const dates = [record.exam_date, record.follow_up_date, record.exam_started_at, record.intake_submitted_at, record.created_at];
  return matchesCareSearch(value, [
    formatRecordCode(record.medical_record_id), record.patient_name, record.template_id, record.template_name,
    record.assigned_doctor_name, statusLabel(record.status), record.record_type,
    ...dates.flatMap(v => {
      const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
      return parts ? [v, parts[3]+'/'+parts[2]+'/'+parts[1]] : [];
    })
  ]);
}
