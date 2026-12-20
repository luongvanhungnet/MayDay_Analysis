import {check, id, sql} from './core';

// Used only after the existing record-level authorization has passed.
// Existing callers without history=1 still receive the original single object.
const PAGE_SIZE = 8;
function readBound(value:unknown) {
  if (value === undefined || value === '') return null;
  check(typeof value === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value),1004);
  const date = new Date(value);
  check(!Number.isNaN(date.valueOf()) && date.toISOString().slice(0,10) === value,1004);
  return value;
}
export async function readRecordPrescriptions(query: any, statement: string, recordId: number) {
  const exactId = query?.prescription_id === undefined ? null : id(query.prescription_id);
  const history = exactId === null && query?.history === '1';
  const page = history ? id(query?.page ?? '1') : 1;
  check(page <= 10000, 1004);
  const raw = query?.keyword ?? '';
  check(typeof raw === 'string' && raw.length <= 100, 1004);
  const keyword = history ? raw.trim() : '';
  const parameters:any[]=[recordId, exactId, history ? PAGE_SIZE + 1 : 1, history ? (page - 1) * PAGE_SIZE : 0];
  if (history) {
    const from=readBound(query.date_from),to=readBound(query.date_to);
    check(!from || !to || from<=to,1004);
    const words=keyword ? keyword.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d').split(/\s+/) : [];
    parameters.push(words,from,to);
    // Keep clinic calendar dates independent of the database session
    // timezone. Sort and filter this authorized record before LIMIT/OFFSET.
    statement = `select r.* from (
        select src.*,coalesce((to_jsonb(src)->>'prescribed_on')::date,
          (src.created_at at time zone 'Asia/Ho_Chi_Minh')::date) as tracking_date
        from (${statement}) src
      ) r where ($6::date is null or r.tracking_date >= $6)
          and ($7::date is null or r.tracking_date <= $7)
          and not exists (select 1 from unnest($5::text[]) w(word)
        where strpos(lower(translate(normalize(concat_ws(' ',r.prescription_id,r.doctor_name,
        r.note,r.tracking_date,to_char(r.tracking_date,'DD/MM/YYYY'),
        case to_jsonb(r)->>'prescription_status' when 'HOAN_THANH' then 'Đã hoàn thành'
           when 'DANG_DIEU_TRI' then 'Đang điều trị' end,
        (select string_agg(it->>'medicine_name',' ') from jsonb_array_elements(r.items) it)),NFD),
        'đĐ̛̣̀́̃̉̆̂','dd')),w.word)=0)
      order by r.tracking_date desc nulls last,r.prescription_id desc`;
  }
  const rows = await sql(statement + ' limit $3 offset $4',
    parameters);
  if (history) return {items: rows.slice(0, PAGE_SIZE), page, has_more: rows.length > PAGE_SIZE};
  if (!rows[0]) return {};
  const {prescription_status: _status, prescribed_on: _date, ...legacy} = rows[0];
  return legacy;
}
