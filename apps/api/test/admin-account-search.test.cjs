const {test}=require('node:test');
const assert=require('node:assert/strict');
const {accounts}=require('../dist/accounts'),{pool}=require('../dist/core');
const mod=process.env.MAYDAY_TEST_PGLITE;
test('admin account search: whole authorized list, exact counts, literal text and page boundaries', {skip:!mod&&'set MAYDAY_TEST_PGLITE'},async()=>{
  const db=new(require(mod).PGlite)(),orig=pool.query;
  pool.query=(...args)=>db.query(...args);
  const get=async(query={},role='admin')=>{
    const c={actor:{role},method:'GET',path:'/admin/users',parts:['admin','users'],query,extra:{}};
    return {rows:await accounts(c),total:Number(c.extra.total),sort:c.extra.sort_applied};
  };
  try{
    // Disposable test fixtures only: never open a production connection.
    await db.exec(`create table taikhoan(ma_tai_khoan bigint,ma_nguoi bigint,ma_vai_tro bigint,trang_thai_hoat_dong boolean,thoi_diem_tao timestamp,thoi_diem_cap_nhat timestamp,deleted_at timestamp);
    create table nguoi(ma_nguoi bigint,ho_ten text,so_dien_thoai text,gioi_tinh text,ngay_sinh date,dia_chi_so_nha_thon_pho text,dia_chi_xa_phuong text,dia_chi_tinh_tp text);
    create table benhnhan(ma_benh_nhan bigint,nghe_nghiep text,dan_toc text,bhyt_so_the text,bhyt_gia_tri_den date,nguoi_nha_ho_ten_dia_chi text,nguoi_nha_so_dien_thoai text);
    create table nhanvien(ma_nhan_vien bigint,ma_chi_nhanh bigint);
    insert into taikhoan select i,i,case when i%2=0 then 2 else 3 end,true,now(),now(),case when i=20 then now() end from generate_series(1,20)i;
    insert into nguoi(ma_nguoi,ho_ten,so_dien_thoai) select i,case when i<9 then 'Mẫu thử' else 'ĐỖ Nguyễn Mẫu' end,'090000'||lpad(i::text,4,'0') from generate_series(1,20)i;`);
    assert.equal((await get()).total,19);
    await db.exec("update taikhoan set trang_thai_hoat_dong=false where ma_tai_khoan=18; update nguoi set so_dien_thoai='0980001234' where ma_nguoi=18;");
    assert.equal((await get({keyword:'18',active:'0'})).rows[0].user_id,18);
    assert.equal((await get({active:'1'})).total,18);
    await assert.rejects(get({active:'2'}),{code:1004});
    const first=await get({keyword:'do nguyen',limit:8}),second=await get({keyword:'Đỗ NGUYỄN',page:2,limit:8});
    assert.deepEqual([first.total,first.rows.length,Number(first.rows[0].user_id)],[11,8,19]);
    assert.deepEqual(second.rows.map(r=>Number(r.user_id)),[11,10,9]);
    const subset=await get({keyword:'do nguyen',role_id:2});assert.equal(subset.total,5);
    assert.deepEqual(subset.rows.map(r=>Number(r.user_id)),[18,16,14,12,10]);
    assert.equal((await get({keyword:'090 000 0019'})).total,1);
    assert.equal((await get({keyword:'0019'})).total,1);
    for(const keyword of ['0020','%', '_', 'không tìm được'])assert.equal((await get({keyword})).total,0);
    await assert.rejects(get({keyword:'a'.repeat(101)}),{code:1004});
    await assert.rejects(get({keyword:['a','b']}),{code:1003});
    await assert.rejects(get({keyword:'0019'},'nurse'),{code:1009});
    await db.exec(`update nguoi set ho_ten='An test' where ma_nguoi=19;
      update taikhoan set thoi_diem_tao=timestamp '2000-01-01'+ma_tai_khoan*interval '1 day';`);
    const byName=await get({sort:'name_asc',limit:2});
    assert.equal(byName.sort,'name_asc');
    assert.deepEqual(byName.rows.map(r=>Number(r.user_id)),[19,9]);
    const byNameSecond=await get({sort:'name_asc',limit:2,page:2});
    assert.deepEqual(byNameSecond.rows.map(r=>Number(r.user_id)),[10,11]); // Tie order is stable across LIMIT.
    assert.equal((await get({sort:'name_desc',limit:1})).rows[0].user_id,1);
    assert.equal((await get({sort:'newest',limit:1})).rows[0].user_id,19);
    assert.equal((await get({sort:'oldest',limit:1})).rows[0].user_id,1);
    await db.exec("update taikhoan set thoi_diem_tao='2026-12-20' where ma_tai_khoan=3; update taikhoan set thoi_diem_tao=null where ma_tai_khoan=19;");
    assert.deepEqual((await get({limit:2})).rows.map(r=>Number(r.user_id)),[3,18]);
    assert.deepEqual((await get({limit:2,page:2})).rows.map(r=>Number(r.user_id)),[17,16]);
    await assert.rejects(get({sort:'unsupported'}),{code:1004});
    await assert.rejects(get({sort:['oldest','newest']}),{code:1004});
  } finally {pool.query=orig;await db.close();}
});
