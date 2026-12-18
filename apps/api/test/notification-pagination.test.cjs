const {test}=require('node:test');
const assert=require('node:assert/strict');
const {late}=require('../dist/late');
const {pool}=require('../dist/core');
const pgModule=process.env.MAYDAY_TEST_PGLITE;
for (const native of [true,false]) test('exact inbox pages: '+(native?'native':'compatibility'),{skip:!pgModule&&'set MAYDAY_TEST_PGLITE'},async()=>{
  const db=new (require(pgModule).PGlite)();
  const orig=pool.query; pool.query=(...args)=>db.query(...args);
  const check=(page=1,limit=10,extra={pagination:'1'},id=1)=>late({method:'GET',parts:['notifications'],actor:{id},query:{page,limit,...extra}});
  try{
    if(native)await db.exec(`create table thongbao(ma_thong_bao int,ma_tai_khoan int,ma_loai_thong_bao text,tieu_de text,noi_dung text,du_lieu jsonb,thoi_diem_doc timestamp,thoi_diem_tao timestamp,thoi_diem_xoa timestamp);
      insert into thongbao(ma_thong_bao,ma_tai_khoan,thoi_diem_tao) select i,1,'2026-01-01'::timestamp from generate_series(1,20) i;
      insert into thongbao(ma_thong_bao,ma_tai_khoan,thoi_diem_tao,thoi_diem_xoa) values(99,1,'2026-02-01','2026-02-02'),(100,2,'2026-02-01',null);`);
    else await db.exec(`create table notifications(id int,user_id int,type text,title text,body text,data jsonb,is_read boolean,created_at timestamp);
      insert into notifications(id,user_id,is_read,created_at) select i,1,false,'2026-01-01'::timestamp from generate_series(1,20) i;
      insert into notifications(id,user_id,is_read,created_at) values(100,2,false,'2026-02-01');`);
    const asIds=rows=>rows.map(r=>Number(r.id));
    const first=await check(), second=await check(2);
    assert.equal(first.has_more,true);assert.equal(second.has_more,false);
    assert.deepEqual(asIds(first.items),[20,19,18,17,16,15,14,13,12,11]);
    assert.deepEqual(asIds(second.items),[10,9,8,7,6,5,4,3,2,1]);
    assert.deepEqual(await check(3),{items:[],has_more:false});
    assert.deepEqual(asIds(await check(2,10,{})),asIds(second.items));
    assert.deepEqual(asIds((await check(1,10,{pagination:'1'},2)).items),[100]);
    await assert.rejects(check(1,101),{code:1004});
    await assert.rejects(check(Number.MAX_SAFE_INTEGER,100),{code:1004});
  }finally{pool.query=orig;await db.close();}
});
