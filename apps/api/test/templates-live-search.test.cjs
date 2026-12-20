const {test}=require('node:test'),assert=require('node:assert/strict');
const {templates}=require('../dist/templates'),{pool}=require('../dist/core');
const mod=process.env.MAYDAY_TEST_PGLITE;
test('template search filters authorized latest versions before paging; hidden templates do not leak',{skip:!mod&&'set MAYDAY_TEST_PGLITE'},async()=>{
  const db=new(require(mod).PGlite)(),orig=pool.query;
  pool.query=(...a)=>db.query(...a);
  const get=async(query,actor={role:'doctor',person:12})=>{
    const c={method:'GET',parts:['templates','all'],actor,query,extra:{}};
    return {rows:await templates(c),total:c.extra.total};
  };
  try{
    await db.exec(`CREATE TABLE maubieu(ma_mau bigint,ma_code text,ten_mau text,mo_ta text,phien_ban integer,
         trang_thai text,thoi_diem_tao timestamp,thoi_diem_cap_nhat timestamp,pham_vi_chia_se text,ma_nguoi_tao bigint);
      INSERT INTO maubieu VALUES
      (1,'SKIN_A','Mẫu da liễu','Hướng dẫn đánh giá',2,'DANG_DUNG',now(),now(),'CONG_KHAI',777),
      (2,'SKIN_B','Mẫu da liễu','Đánh giá mới',3,'NHAP',now(),now(),'RIENG_TU',12),
      (3,'HIDDEN','Mẫu da liễu','Đánh giá riêng',1,'NHAP',now(),now(),'RIENG_TU',777);`);
    await db.exec("alter table maubieu add column loai_mau text default 'BENH_AN'");
    assert.equal((await get({keyword:'HIDDEN'},{role:'admin',person:1})).total,1);
    const a=await get({keyword:'da lieu danh gia',limit:'1'}), b=await get({keyword:'da lieu danh gia',limit:'1',page:'2'});
    assert.equal(a.total,2);assert.equal(a.rows[0].code_template,'SKIN_A');assert.equal(b.rows[0].code_template,'SKIN_B');
    assert.equal((await get({keyword:'riêng'})).total,0);
    assert.equal((await get({keyword:'ĐANG KHÔNG CÓ'})).total,0);
    assert.equal((await get({keyword:'tạm ẩn'})).total,1);
    await assert.rejects(get({keyword:['bad']}),{code:1004});
    await assert.rejects(get({keyword:'x'.repeat(101)}),{code:1004});
  }finally{pool.query=orig;await db.close();}
});
