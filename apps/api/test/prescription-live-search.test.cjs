const assert=require('node:assert/strict');
const {test}=require('node:test');
const {pool}=require('../dist/core');
const {readRecordPrescriptions}=require('../dist/prescription-history');
const mod=process.env.MAYDAY_TEST_PGLITE;
test('look up medicines across every page within the authorized record, native and legacy projections',{skip:!mod},async()=>{
  const db=new(require(mod).PGlite)(),prev=pool.query;
  pool.query=(...args)=>db.query(...args);
  try {
    await db.exec("SET TIME ZONE 'America/Los_Angeles'");
    for(const native of [true,false]) {
      const statement=`select i prescription_id, case when i=1 then 'Bác sĩ Đỗ' end doctor_name,
        'ghi chú' note, case when i=12 then null when i<=2 then timestamptz '2026-12-19 18:00:00Z' else timestamptz '2026-12-21 05:00:00Z' end created_at,
        jsonb_build_array(jsonb_build_object('medicine_name',case when i=1 then 'Thuốc riêng' else 'Thuốc chung' end)) items
        ${native?",case when i=1 then date '2026-12-18' end prescribed_on,'DANG_DIEU_TRI'::text prescription_status":""}
        from generate_series(1,12) i where $1::bigint=321 and ($2::bigint is null or i=$2) order by i desc`;
      const query=(q,record=321)=>readRecordPrescriptions({history:'1',...q},statement,record);
      assert.equal((await query({})).items.length,8);
      assert.deepEqual((await query({keyword:'thuoc rieng Do'})).items.map(x=>x.prescription_id),[1]);
      assert.deepEqual((await query({date_to:'2026-12-20'})).items.map(x=>x.prescription_id),[2,1]);
      assert.deepEqual((await query({date_from:'2026-12-20',date_to:'2026-12-20',keyword:'20/12/2026'})).items.map(x=>x.prescription_id),native?[2]:[2,1]);
      assert.deepEqual((await query({date_from:'2026-12-21',page:2})).items.map(x=>x.prescription_id),[3]);
      assert.deepEqual((await query({page:2})).items.map(x=>x.prescription_id),[3,2,1,12]);
      assert.deepEqual((await query({keyword:'thuoc rieng',date_to:'2026-12-19'})).items.map(x=>x.prescription_id),native?[1]:[]);
      for(const date_from of ['0000-12-20','2026-02-31','bad date',['2026-12-20']])await assert.rejects(query({date_from}),{code:1004});
      await assert.rejects(query({date_from:'2026-12-22',date_to:'2026-12-20'}),{code:1004});
      assert.equal((await query({keyword:'%'})).items.length,0);
      assert.equal((await query({keyword:'thuoc rieng'},322)).items.length,0);
      if(native) assert.equal((await query({keyword:'dang dieu tri'})).has_more,true);
      await assert.rejects(query({keyword:'x'.repeat(101)}),{code:1004});
    }
  } finally {pool.query=prev;await db.close();}
});
