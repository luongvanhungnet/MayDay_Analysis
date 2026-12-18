const assert = require('node:assert/strict');
const {test} = require('node:test');
const {nativeUpdatedAt} = require('../dist/record-timeline.js');

// Optional isolated PostgreSQL connection, or PGlite in memory. No DDL, no writes:
// each CTE shadows its actual relation and supplies synthetic records only.
test('native clock selects only persisted events belonging to this chart', {
  skip: !(process.env.MAYDAY_TIMELINE_TEST_DB || process.env.MAYDAY_TEST_PGLITE) && 'set MAYDAY_TIMELINE_TEST_DB (isolated PostgreSQL) or MAYDAY_TEST_PGLITE (module path)'
}, async () => {
  const pg = process.env.MAYDAY_TEST_PGLITE
    ? new (require(process.env.MAYDAY_TEST_PGLITE).PGlite)()
    : new (require('pg').Client)({connectionString: process.env.MAYDAY_TIMELINE_TEST_DB});
  if (pg.connect) await pg.connect();
  const fixture = `with
    hosobenhan(ma_ho_so,thoi_diem_kham_lan_dau,thoi_diem_huy) as (values
      (1,null::timestamptz,null::timestamptz),(2,'2026-02-03Z',null),(3,null,null),(4,null,'2026-01-30Z'),(5,null,null),(6,null,null),(7,null,null)),
    phieutraloi(ma_ho_so,ma_phieu,thoi_diem_tao,thoi_diem_nop) as (values
      (1,10,'2026-01-01Z'::timestamptz,'2026-01-02Z'::timestamptz),(2,20,'2026-01-01Z',null),(3,30,'2026-01-03Z',null)),
    cautraloi(ma_phieu,thoi_diem_cap_nhat) as (values (10,$1::timestamptz),(20,'2030-12-30Z')),
    benhanmaydaycap(ma_ho_so,thoi_diem_cap_nhat) as (values (1,'2026-01-02Z'::timestamptz)),
    donthuoc(ma_ho_so,thoi_diem_cap_nhat) as (values (3,'2026-04-20Z'::timestamptz)),
    tepdinhkem(ma_ho_so,ma_tep_dinh_kem,thoi_diem_cap_nhat) as (values (5,9,'2026-04-20Z'::timestamptz)),
    nhatkyuashangngay(ma_ho_so_man,thoi_diem_cap_nhat) as (values (2,'2026-04-20Z'::timestamptz)),
    dottonthuongda(ma_ho_so_man,ma_dot_ton_thuong_da,thoi_diem_cap_nhat) as (values (2,2,'2026-04-20Z'::timestamptz)),
    vitritonthuong(ma_dot_ton_thuong_da,thoi_diem_cap_nhat) as (values (2,'2026-04-20Z'::timestamptz)),
    anhchuptonthuong(ma_tep_dinh_kem,thoi_diem_cap_nhat) as (values (9,'2026-05-20Z'::timestamptz)),
    phienkham(ma_ho_so,ma_phien_kham,ngay_hen_tai_kham) as (values (6,60,'2099-06-06'::date),(1,10,'2099-06-06')),
    ketquacanlamsang(ma_phien_kham,thoi_diem_cap_nhat) as (values (60,'2026-06-21Z'::timestamptz)),
    chidinhcanlamsang(ma_phien_kham,ma_chi_dinh,thoi_diem_chi_dinh) as (values (60,80,'2026-06-20Z'::timestamptz)),
    chitietchidinhcanlamsang(ma_chi_dinh,thoi_diem_cap_nhat) as (values (80,'2026-06-22Z'::timestamptz))
    select h.ma_ho_so,${nativeUpdatedAt} as updated_at from hosobenhan h order by h.ma_ho_so`;
  const read = async when => (await pg.query(fixture,[when])).rows.map(row => row.updated_at && new Date(row.updated_at).toISOString());
  try {
    const early = await read('2026-01-08T03:29:55Z');
    assert.deepEqual(early, [
      '2026-01-08T03:29:55.000Z','2030-12-30T00:00:00.000Z','2026-04-20T00:00:00.000Z',
      '2026-01-30T00:00:00.000Z','2026-05-20T00:00:00.000Z','2026-06-22T00:00:00.000Z',null]);
    assert.deepEqual(await read('2026-01-08T03:29:55Z'), early, 'reading does not change the clock');
    const edited = await read('2026-07-15T04:05:06Z');
    assert.equal(edited[0], '2026-07-15T04:05:06.000Z');
    assert.deepEqual(edited.slice(1),early.slice(1),'other charts stay unchanged');
    const first = await read(null);
    assert.equal(first[0], '2026-01-02T00:00:00.000Z', 'intake-only record shows its real submission');
  } finally { if(pg.end) await pg.end(); else await pg.close(); }
});

test('record timeline displays clinic timezone, including UTC date rollover, and handles missing data',async()=>{
  const {formatMilestone}=await import('../../web/public/views/record-timeline.js');
  assert.equal(formatMilestone('2026-12-17T17:05:07Z'),'18/12/2026 00:05:07');
  assert.equal(formatMilestone('2026-12-18T09:30:11+07:00'),'18/12/2026 09:30:11');
  assert.equal(formatMilestone(null),'Chưa ghi nhận thời điểm');
  assert.equal(formatMilestone('not-a-time'),'Chưa ghi nhận thời điểm');
});
