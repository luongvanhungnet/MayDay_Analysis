const assert=require('node:assert/strict');
const {test}=require('node:test');
const {organization}=require('../dist/organization');
const {pool}=require('../dist/core');
const pg=process.env.MAYDAY_TEST_PGLITE;

test('administrative directories use creation order with stable descending ID fallback', {skip:!pg}, async()=>{
  const db=new(require(pg).PGlite)();
  const original=pool.query;
  pool.query=(...args)=>db.query(...args);
  const read=(parts,query={})=>organization({parts,query,actor:{role:'admin'},method:'GET',extra:{}});
  const ids=rows=>rows.map(row=>String(row.id));
  try {
    await db.exec(`
      create table chinhanh(ma_chi_nhanh bigint,ten_chi_nhanh text,dia_chi text,so_dien_thoai text);
      insert into chinhanh values(2,'Branch 2',null,null),(1,'Branch 1',null,null),(3,'Branch 3',null,null);
      create table khoaphong(ma_khoa_phong bigint,ma_chi_nhanh bigint,ten_khoa_phong text,thoi_diem_tao timestamptz);
      insert into khoaphong values(1,3,'Dept 1','2026-12-21'),(2,3,'Dept 2','2026-12-20'),(3,1,'Other branch','2026-12-22'),
        (4,3,'Dept 4','2026-12-21');
      create table phongkham(ma_phong_kham bigint,ma_khoa_phong bigint,ma_chi_nhanh bigint,ten_phong_kham text);
      insert into phongkham values(1,4,3,'Room 1'),(2,4,3,'Room 2'),(3,2,3,'Other dept');
      create table vaitro(ma_vai_tro bigint,ten_vai_tro text,mo_ta_vai_tro text,thoi_diem_tao timestamptz,thoi_diem_cap_nhat timestamptz);
      insert into vaitro values(1,'bac_si',null,'2026-12-20','2026-12-22'),(2,'benh_nhan',null,'2026-12-21',null),(3,'dieu_duong',null,null,null);
      create table quyenhan(ma_quyen_han bigint,ten_quyen_han text,mo_ta text,thoi_diem_tao timestamptz,thoi_diem_cap_nhat timestamptz);
      insert into quyenhan values(1,'old',null,'2026-12-20',null),(2,'new',null,'2026-12-21',null),(3,'same',null,'2026-12-21',null);
      create table vaitroquyenhan(ma_vai_tro bigint,ma_quyen_han bigint,thoi_diem_gan timestamptz);
      insert into vaitroquyenhan values(1,1,'2026-12-21'),(1,2,'2026-12-20'),(2,3,'2026-12-21');
    `);
    assert.deepEqual(ids(await read(['branches'])),['3','2','1']);
    assert.equal(String((await read(['branches','2'])).id),'2');
    assert.deepEqual(ids(await read(['departments'],{branch_id:'3'})),['4','1','2']);
    assert.deepEqual(ids(await read(['rooms'],{department_id:'4'})),['2','1']);
    assert.deepEqual(ids(await read(['roles'])),['2','1','3']);
    assert.deepEqual(ids(await read(['permissions'])),['3','2','1']);
    assert.deepEqual((await read(['role_permissions','role','1'])).map(row=>String(row.permission_id)),['1','2']);
  } finally {pool.query=original;await db.close();}
});
