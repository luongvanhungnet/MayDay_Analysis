const {test}=require('node:test');
const assert=require('node:assert/strict');
const {clinical}=require('../dist/clinical');
const {accounts}=require('../dist/accounts');
const {pool}=require('../dist/core');

const pg=process.env.MAYDAY_TEST_PGLITE;
const doctor={id:41,person:401,role:'doctor'};
const nurse={id:41,person:401,role:'nurse'};
const admin={id:50,person:501,role:'admin'};
const patient={id:81,person:801,role:'patient'};
for (const native of [true,false]) test(`scoped live search, ${native?'native':'compatibility'}`,{skip:!pg},async t=>{
 const db=new (require(pg).PGlite)();
 const original=pool.query;
 pool.query=(...args)=>db.query(...args);
 const rec=(actor,query)=>clinical({method:'GET',parts:['medical_records','all'],actor,query,extra:{}});
 const own=(id)=>clinical({method:'GET',parts:['medical_records','patients',String(id)],actor:patient,query:{},extra:{}});
 const pat=(query)=>accounts({method:'GET',path:'/doctor/patients',actor:doctor,query,extra:{}});
 try {
   await db.exec(`
    create table nguoi(ma_nguoi int,ho_ten text,so_dien_thoai text,ngay_sinh date,gioi_tinh text);
    create table vaitro(ma_vai_tro int,ten_vai_tro text);
    insert into vaitro values(1,'benh_nhan');
    create table taikhoan(ma_tai_khoan int,ma_nguoi int,ma_vai_tro int default 1,deleted_at timestamp,trang_thai_hoat_dong bool default true);
    create table benhnhan(ma_benh_nhan int,ma_his text);
    create table nhanvien(ma_nhan_vien int,ma_chi_nhanh int);
    create table maubieu(ma_mau int, ma_code text);
    create table phieutraloi(ma_ho_so int,ma_nguoi_tra_loi int,loai_mau text,ma_phieu int,thoi_diem_nop timestamptz,ma_mau int);
    create table cautraloi(ma_cau_tra_loi int,ma_phieu int,ma_cau_hoi int,ma_lua_chon int);
    create table cauhoi(ma_cau_hoi int,ma_mau int,ma_code text,loai_cau_hoi text);
    create table luachon(ma_lua_chon int,ma_cau_hoi int,ma_code text);
    create table phienkham(ma_phien_kham int,ma_ho_so int,ma_bac_si int,ma_mau int,dan_do text,ngay_kham date,lan_kham_thu int,ngay_hen_tai_kham date,loai_phien_kham text);
    create table hosobenhan(ma_ho_so int,ma_benh_nhan int,loai_benh_an text,trang_thai text,ma_mau_ban_dau int,thoi_diem_kham_lan_dau timestamptz
    ${native?'':',template_id text,assigned_doctor_id int,created_by int,created_at timestamptz,updated_at timestamptz,instructions text,completed_at timestamptz,deleted_at timestamptz'});
    insert into nguoi values(801,'Nguyễn Hạ','0901230001','1992-02-02','Nu'),(802,'Mai Đông','0911230002','1995-02-02','Nam'),(803,'Đỗ An','0981230003','1995-02-02','Nam'),(804,'Mai Đông','0908880004','1996-02-02','Nu'),(401,'Đào Bác Sĩ',null,null,null),(402,'Bác sĩ ngoài',null,null,null);
    insert into taikhoan(ma_tai_khoan,ma_nguoi) values (81,801),(82,802),(83,803),(84,804),(41,401),(42,402);
    insert into benhnhan values(801,'HIS-FOO'),(802,'HIS-HIDDEN'),(803,'HIS-NEW'),(804,'HIS-VISIBLE');
    insert into nhanvien values(401,1),(402,2);
    insert into maubieu values(1,'MAU-CAP'),(2,'MAU-MAN');
    insert into hosobenhan(ma_ho_so,ma_benh_nhan,loai_benh_an,trang_thai,ma_mau_ban_dau,thoi_diem_kham_lan_dau) values
      (1,801,'CAP','completed',1,'2020-01-01'),(217,804,'MAN','completed',2,'2020-02-01'),(600,802,'MAN','in_progress',2,'2020-03-01');
    insert into phienkham(ma_phien_kham,ma_ho_so,ma_bac_si,lan_kham_thu) values (31,1,401,1),(32,217,401,1),(33,600,402,1);
    ${native?'':"update hosobenhan set assigned_doctor_id=case when ma_ho_so=600 then 42 else 41 end,template_id=case when ma_ho_so=1 then 'MAU-CAP' else 'MAU-MAN' end,created_at=thoi_diem_kham_lan_dau;"}
   `);
   const recordIds=res=>res.items.map(r=>Number(r.medical_record_id));
   const patientIds=res=>res.items.map(r=>Number(r.patient_id));
   await t.test('accent-insensitive queue search runs before pagination and remains branch scoped',async()=>{
      const result=await rec(nurse,{keyword:'mai dong',limit:1});
      assert.deepEqual(recordIds(result),[217]); assert.equal(Number(result.total),1);
      assert.deepEqual(recordIds(await rec(admin,{keyword:'mai dong'})),[600,217]);
      assert.deepEqual(recordIds(await rec(doctor,{keyword:'HS-01'})),[1]);
      assert.deepEqual(recordIds(await rec(doctor,{keyword:'84'})),[217]);
      assert.deepEqual(recordIds(await rec(doctor,{keyword:'dao bac si',page:2,limit:1})),[1]);
      assert.deepEqual(recordIds(await rec(doctor,{keyword:'mau-man',status:'pending'})),[]);
      await assert.rejects(rec(patient,{keyword:'mai dong'}),{code:1009});
   });
   await t.test('submitted dates use real intake, scoped before count/page, inclusive clinic day',async()=>{
      // First two are midnight and the last microsecond of Jan 3 in Vietnam.
      await db.exec(`insert into phieutraloi(ma_ho_so,ma_phieu,loai_mau,thoi_diem_nop) values
        (1,101,'PHAN_LOAI','2020-01-02T17:00:00Z'),(217,102,'PHAN_LOAI','2020-01-03T16:59:59.999999Z'),
        (600,103,'PHAN_LOAI','2020-01-03T16:00:00Z'),(1,104,'PHAN_LOAI','2020-01-04T00:00:00Z'),
        (1,105,'BENH_AN','2020-01-01T14:00:00Z'),(217,106,'PHAN_LOAI',null);`);
      const range={submitted_from:'2020-01-03',submitted_to:'2020-01-03'};
      const list=await rec(nurse,{...range,status:'completed',page:2,limit:1});
      assert.equal(Number(list.total),2);assert.equal(list.submitted_range_applied,true);assert.deepEqual(recordIds(list),[1]);
      assert.equal(new Date(list.items[0].intake_submitted_at).toISOString(),'2020-01-02T17:00:00.000Z');
      assert.equal(new Date((await own(81))[0].intake_submitted_at).toISOString(),'2020-01-02T17:00:00.000Z');
      await assert.rejects(own(82),{code:1009});
      assert.equal(Number((await rec(admin,range)).total),3);
      assert.deepEqual(recordIds(await rec(doctor,{...range,keyword:'HS-0217'})),[217]);
      assert.deepEqual(recordIds(await rec(doctor,{submitted_from:'2020-01-04'})),[]);
      assert.deepEqual(recordIds(await rec(doctor,{submitted_to:'2020-01-02'})),[]);
      // Neither old creation time, clinic visit nor a clinical (non-intake) form can stand in.
      await db.exec("delete from phieutraloi where ma_ho_so=1 and loai_mau='PHAN_LOAI'");
      const missing=await rec(doctor,{keyword:'HS-01'});assert.equal(missing.items[0].intake_submitted_at,null);
      assert.equal((await own(81))[0].intake_submitted_at,null);
      assert.equal(Number((await rec(doctor,{...range,keyword:'HS-01'})).total),0);
      for(const bad of [{submitted_from:'2026-02-29'},{submitted_to:['2020-01-03']},{submitted_from:'2020-01-04',submitted_to:'2020-01-03'}])
        await assert.rejects(rec(nurse,bad),{code:1004});
      await assert.rejects(rec(patient,range),{code:1009});
      if(!native){
        await db.exec('alter table phieutraloi rename to native_intakes_unavailable');
        try {
          assert.equal((await rec(doctor,{keyword:'HS-0217'})).items[0].intake_submitted_at,null);
          assert.equal(Number((await rec(nurse,range)).total),0);
        } finally {await db.exec('alter table native_intakes_unavailable rename to phieutraloi')}
      }
   });
   await t.test('patient name, HIS and account ID do not expose patients outside the branch',async()=>{
      assert.deepEqual(patientIds(await pat({keyword:'nguyen ha'})),[81]);
      assert.deepEqual(patientIds(await pat({keyword:'his-vis',gender:'female',min_year:1996})),[84]);
      assert.deepEqual(patientIds(await pat({keyword:'BN-81'})),[81]);
      assert.deepEqual(patientIds(await pat({keyword:'HIS-HIDDEN'})),[]);
      assert.deepEqual(patientIds(await pat({keyword:'090888'})),[84]);
      assert.deepEqual(patientIds(await pat({keyword:'098123'})),[]);
      assert.deepEqual(patientIds(await pat({keyword:'098.123.0003'})),[83]);
   });
 } finally {pool.query=original;await db.close();}
});
