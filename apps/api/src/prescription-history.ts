import {check, id, sql} from './core';

// Used only after the existing record-level authorization has passed.
// Existing callers without history=1 still receive the original single object.
const PAGE_SIZE = 8;
export async function readRecordPrescriptions(query: any, statement: string, recordId: number) {
  const exactId = query?.prescription_id === undefined ? null : id(query.prescription_id);
  const history = exactId === null && query?.history === '1';
  const page = history ? id(query?.page ?? '1') : 1;
  check(page <= 10000, 1004);
  const rows = await sql(statement + ' limit $3 offset $4',
    [recordId, exactId, history ? PAGE_SIZE + 1 : 1, history ? (page - 1) * PAGE_SIZE : 0]);
  if (history) return {items: rows.slice(0, PAGE_SIZE), page, has_more: rows.length > PAGE_SIZE};
  if (!rows[0]) return {};
  const {prescription_status: _status, prescribed_on: _date, ...legacy} = rows[0];
  return legacy;
}
