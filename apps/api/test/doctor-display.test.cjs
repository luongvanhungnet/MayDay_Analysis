const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pool}=require('../dist/core');
const {clinical}=require('../dist/clinical');
const pgModule=process.env.MAYDAY_TEST_PGLITE;
const patient={id:81,person:801,role:'patient'};
const read=(actor,...path)=>clinical({actor,method:'GET',parts:['medical_records',...path],query:{},res:{set(){}}});
test('native patient reads the assigned clinician name even without a login account', {skip:!pgModule&&'set MAYDAY_TEST_PGLITE'},async()=>{
 const db=new (require(pgModule).PGlite)();
 const orig=pool.query;
 pool.query=(...args)=>db.query(...args);
 try{
  await db.exec(`
  create table nguoi(ma_nguoi int,ho_ten text,ngay_sinh date,gioi_tinh text);
  create table taikhoan(ma_tai_khoan int,ma_nguoi int);
  create table benhnhan(ma_benh_nhan int);
  create table nhanvien(ma_nhan_vien int,ma_chi_nhanh int,ma_khoa_phong int,ma_phong_kham int);
  create table chinhanh(ma_chi_nhanh int,ten_chi_nhanh text,dia_chi text,so_dien_thoai text);
  create table khoaphong(ma_khoa_phong int,ten_khoa_phong text);
  create table phongkham(ma_phong_kham int,ten_phong_kham text);
  create table maubieu(ma_mau int,ma_code text);
  create table phieutraloi(ma_ho_so int,ma_nguoi_tra_loi int,loai_mau text,ma_phieu int,thoi_diem_nop timestamptz,ma_mau int);
  create table cauhoi(ma_cau_hoi int,ma_mau int,ma_code text,loai_cau_hoi text);
  create table luachon(ma_lua_chon int,ma_cau_hoi int,ma_code text);
  create table cautraloi(ma_cau_tra_loi int,ma_phieu int,ma_cau_hoi int,ma_lua_chon int);
  create table hosobenhan(ma_ho_so int,ma_benh_nhan int,loai_benh_an text,trang_thai text,ma_mau_ban_dau int,thoi_diem_kham_lan_dau timestamptz);
  create table phienkham(ma_phien_kham int,ma_ho_so int,ma_bac_si int,ma_mau int,dan_do text,ngay_kham date,lan_kham_thu int,ngay_hen_tai_kham date,loai_phien_kham text);
  insert into nguoi values(801,'Bệnh nhân mẫu',null,null),(300,'Nguyễn Minh An',null,null),(301,'Trần Minh Hà',null,null);
  insert into taikhoan values(81,801),(30,301);
  insert into benhnhan values(801);
  insert into nhanvien values(300,1,null,null),(301,1,null,null);
  insert into chinhanh values(1,'Cơ sở mẫu',null,null);
  insert into hosobenhan values(101,801,'CAP','in_progress',null,null),(102,801,'CAP','completed',null,null),(103,801,'CAP','pending',null,null);
  insert into phienkham values(1,101,300,null,null,current_date,2,null,null),(2,101,301,null,null,current_date-1,1,null,null),(3,102,301,null,null,current_date,1,null,null);
  insert into phieutraloi values(101,801,'PHAN_LOAI',10,now(),99),(102,801,'PHAN_LOAI',11,now(),99);
  insert into cauhoi values(20,99,'LOAI_LUOT_KHAM','CHON_MOT');
  insert into luachon values(201,20,'DA_TUNG_KHAM');
  insert into cautraloi values(30,10,20,201),(31,11,20,201);
  `);
  const rows=await read(patient,'patients','81');
  const get=id=>rows.find(r=>r.medical_record_id===id);
  assert.equal(get(101).assigned_doctor_name,'Nguyễn Minh An');
  assert.equal(get(101).assigned_doctor_id,null);
  assert.equal(get(101).has_assigned_doctor,true);
  assert.equal(get(101).visit_type,null); // Do not carry original intake into a later encounter.
  assert.equal(get(102).assigned_doctor_name,'Trần Minh Hà');
  assert.equal(get(102).assigned_doctor_id,30);
  assert.equal(get(102).visit_type,'DA_TUNG_KHAM'); // Old first encounters may not have copied the intake choice.
  assert.equal(get(103).has_assigned_doctor,false);
  assert.deepEqual(await read(patient,'101','doctor'),{name:'Nguyễn Minh An',branch:'Cơ sở mẫu',department:null,room:null,clinic_address:null,clinic_phone:null});
  await assert.rejects(read({...patient,id:82},'101','doctor'),{code:1009});
 }finally{pool.query=orig;await db.close();}
});
