const {test}=require('node:test'),assert=require('node:assert/strict');
const {templates}=require('../dist/templates'),{pool}=require('../dist/core');
const mod=process.env.MAYDAY_TEST_PGLITE;
test('template search filters authorized latest versions before paging; hidden templates do not leak',{skip:!mod&&'set MAYDAY_TEST_PGLITE'},async()=>{
  const db=new(require(mod).PGlite)(),orig=pool.query;
  pool.query=(...a)=>db.query(...a);
  const get=async(query,actor={role:'doctor',person:12})=>{
    const c={method:'GET',parts:['templates','all'],actor,query,extra:{}};
    return {rows:await templates(c),total:c.extra.total,sort:c.extra.sort_applied};
  };
  try{
    await db.exec(`CREATE TABLE maubieu(ma_mau bigint,ma_code text,ten_mau text,mo_ta text,phien_ban integer,
         trang_thai text,thoi_diem_tao timestamp,thoi_diem_cap_nhat timestamp,pham_vi_chia_se text,ma_nguoi_tao bigint);
      CREATE TABLE phanmau(ma_mau bigint);
      CREATE TABLE cauhoi(ma_mau bigint);
      INSERT INTO maubieu VALUES
      (1,'SKIN_A','Mẫu da liễu','Hướng dẫn đánh giá',2,'DANG_DUNG',now(),now(),'CONG_KHAI',777),
      (2,'SKIN_B','Mẫu da liễu','Đánh giá mới',3,'NHAP',now(),now(),'RIENG_TU',12),
      (3,'HIDDEN','Mẫu da liễu','Đánh giá riêng',1,'NHAP',now(),now(),'RIENG_TU',777);`);
    await db.exec("alter table maubieu add column loai_mau text default 'BENH_AN'");
    assert.equal((await get({keyword:'HIDDEN'},{role:'admin',person:1})).total,1);
    const a=await get({keyword:'da lieu danh gia',limit:'1'}), b=await get({keyword:'da lieu danh gia',limit:'1',page:'2'});
    assert.equal(a.total,2);assert.equal(a.rows[0].code_template,'SKIN_B');assert.equal(b.rows[0].code_template,'SKIN_A');
    assert.equal((await get({keyword:'riêng'})).total,0);
    assert.equal((await get({keyword:'ĐANG KHÔNG CÓ'})).total,0);
    assert.equal((await get({keyword:'bản nháp'})).total,1);
    await assert.rejects(get({keyword:['bad']}),{code:1004});
    await assert.rejects(get({keyword:'x'.repeat(101)}),{code:1004});
    await db.exec(`update maubieu set ten_mau='A - Mẫu da liễu',thoi_diem_cap_nhat='2026-08-01' where ma_mau=2;
      update maubieu set thoi_diem_cap_nhat='2026-09-01' where ma_mau=1;`);
    await db.exec("update maubieu set thoi_diem_tao='2026-06-02' where ma_mau=2; update maubieu set thoi_diem_tao='2026-06-01' where ma_mau=1;");
    assert.equal((await get({limit:1})).rows[0].code_template,'SKIN_B');
    assert.equal((await get({limit:1,page:2})).rows[0].code_template,'SKIN_A');
    const byName=await get({sort:'name_asc',keyword:'da lieu',limit:1});
    assert.equal(byName.sort,'name_asc');assert.equal(byName.total,2);
    assert.equal(byName.rows[0].code_template,'SKIN_B');
    assert.equal((await get({sort:'name_asc',keyword:'da lieu',limit:1,page:2})).rows[0].code_template,'SKIN_A');
    assert.equal((await get({sort:'name_desc',limit:1})).rows[0].code_template,'SKIN_A');
    assert.equal((await get({sort:'newest',limit:1})).rows[0].code_template,'SKIN_A');
    assert.equal((await get({sort:'oldest',limit:1})).rows[0].code_template,'SKIN_B');
    assert.deepEqual((await get({sort:'name_asc'})).rows.map(row=>row.code_template),['SKIN_B','SKIN_A']);
    await assert.rejects(get({sort:'unsupported'}),{code:1004});
    await assert.rejects(get({sort:['oldest','newest']}),{code:1004});
    await db.exec(`CREATE TABLE templates(code_template text,name text,description text,version text,record_type text,is_active text,created_at timestamp,updated_at timestamp);
      insert into templates values ('B','A Name',null,'1','MAN','1','2026-01-02','2026-01-02'),('A','Z Name',null,'1','MAN','1','2026-01-01','2026-01-01');`);
    assert.equal((await get({sort:'name_asc',limit:1})).rows[0].code_template,'B');
    assert.equal((await get({sort:'oldest',limit:1})).rows[0].code_template,'A');
  }finally{pool.query=orig;await db.close();}
});
