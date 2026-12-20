const {test}=require('node:test');
const assert=require('node:assert/strict');
const {late}=require('../dist/late');
const {pool}=require('../dist/core');
const pgModule=process.env.MAYDAY_TEST_PGLITE;

const patient={id:81,person:801,role:'patient'}, other={id:82,person:802,role:'patient'};
const doctor={id:30,person:300,role:'doctor'}, former={id:31,person:301,role:'doctor'};
const nurse={id:33,person:303,role:'nurse'}, switched={id:34,person:304,role:'doctor'};
const call=(actor,method,path,body={},query={})=>late({actor,method,parts:path.split('/'),query,body,extra:{}});

for(const native of [true,false])test(`${native?'native':'compatibility'} UAS7 alerts`,{skip:!pgModule},async t=>{
 const db=new (require(pgModule).PGlite)();
 const originalQuery=pool.query,originalConnect=pool.connect;
 pool.query=(...args)=>db.query(...args);
 pool.connect=async()=>({query:pool.query,release(){}});
 const save=(owner,date,rid=101,points={iss7:'0',hss7:'2'})=>call(owner,'POST','uas7-scores',
   {score_date:date,medical_record_id:rid,...points});
 const inbox=(owner,query={})=>call(owner,'GET','notifications',{},query);
 const count=async owner=>(await call(owner,'GET','notifications/unread-count')).unread_count;
 try{
  await db.exec(`
   create table vaitro(ma_vai_tro int primary key,ten_vai_tro text);
   insert into vaitro values(1,'benh_nhan'),(2,'bac_si'),(3,'dieu_duong');
   create table nguoi(ma_nguoi int primary key,ho_ten text);
   create table taikhoan(ma_tai_khoan int primary key,ma_nguoi int,ma_vai_tro int,trang_thai_hoat_dong boolean,deleted_at timestamp);
   create table nhanvien(ma_nhan_vien int,ma_chi_nhanh int);
   create table maubieu(ma_mau int);
   create table phieutraloi(ma_ho_so int,ma_nguoi_tra_loi int,loai_mau text,ma_phieu int);
   create table hosobenhan(ma_ho_so int primary key,ma_benh_nhan int,loai_benh_an text,trang_thai text,ma_mau_ban_dau int
      ${native?'':',assigned_doctor_id int,created_by int,created_at timestamptz,deleted_at timestamptz'});
   create table phienkham(ma_phien_kham int,ma_ho_so int,ma_bac_si int,ma_mau int,dan_do text,ngay_kham date,lan_kham_thu int,ngay_hen_tai_kham date,loai_phien_kham text);
   insert into nguoi values(801,'Private QA patient'),(802,'Other QA patient'),(300,'QA physician'),(301,'Former physician'),
    (302,'Former disabled physician'),(303,'QA nurse'),(304,'New QA physician');
   insert into taikhoan values(81,801,1,true,null),(82,802,1,true,null),(30,300,2,true,null),(31,301,2,true,null),
    (32,302,2,false,null),(33,303,3,true,null),(34,304,2,true,null);
   insert into nhanvien values(300,1),(301,2),(302,1),(303,1),(304,2);
   insert into hosobenhan(ma_ho_so,ma_benh_nhan,loai_benh_an,trang_thai) values
    (101,801,'MAN','in_progress'),(102,802,'MAN','in_progress'),(103,801,'MAN','in_progress'),
    (104,801,'MAN','completed'),(105,801,'MAN','in_progress'),(106,801,'MAN','in_progress');
   insert into phienkham(ma_phien_kham,ma_ho_so,ma_bac_si,lan_kham_thu) values
    (100,101,301,1),(101,101,300,2),(102,102,301,1),(104,104,300,1),(105,105,302,1),(106,106,303,1);
   ${native?'':"update hosobenhan set assigned_doctor_id=case ma_ho_so when 101 then 30 when 102 then 31 when 104 then 30 when 105 then 32 when 106 then 33 end;"}
   create table nhatkyuashangngay(ma_nhat_ky_uas int generated always as identity,ma_ho_so_man int,
    ma_benh_nhan int,ngay_cham_diem date,diem_san_phu_hss smallint,diem_ngua_iss smallint,
    diem_uas_ngay smallint generated always as (diem_san_phu_hss+diem_ngua_iss) stored,trang_thai_ngay text default 'HOP_LE'
    ${native?',unique(ma_benh_nhan,ngay_cham_diem)':",archived_at timestamptz,medical_record_id int,api_details jsonb default '{}'"} );
   ${native?`
   create table danhmucloaithongbao(ma_loai_thong_bao text primary key);
   insert into danhmucloaithongbao values('HE_THONG'),('NHAT_KY_UAS7'),('DON_THUOC');
   create table thongbao(ma_thong_bao int generated always as identity,ma_tai_khoan int,
    ma_loai_thong_bao text references danhmucloaithongbao(ma_loai_thong_bao),tieu_de text,noi_dung text,du_lieu jsonb,
    thoi_diem_tao timestamptz default now(),thoi_diem_doc timestamptz,thoi_diem_xoa timestamptz);`:`
   create unique index once_visible_score on nhatkyuashangngay(ma_benh_nhan,ngay_cham_diem) where archived_at is null;
   create table notifications(id int generated always as identity,user_id int,type text,title text,body text,data jsonb,
      is_read boolean default false,created_at timestamptz default now());`}
  `);
  await t.test('new patient entry is unread only for the currently assigned doctor; replay and failure emit nothing',async()=>{
   const result=await save(patient,'2026-01-01',101,{iss7:'0',hss7:'2',...(native?{}:{note:'PRIVATE QA score note'})});
   assert.equal(result.daily_score,'2');
   assert.equal(await count(doctor),1);
   assert.equal(await count(patient),0);
   assert.equal(await count(former),0);
   assert.equal(await count(nurse),0);
   const alert=(await inbox(doctor,{keyword:'nhat ky uas7'}))[0];
   assert.equal(alert.type,native?'NHAT_KY_UAS7':'uas7_updated');
   assert.deepEqual(alert.data,{medical_record_id:101,event:'uas7_updated',tab:'uas7',score_date:'2026-01-01'});
   assert.doesNotMatch(alert.title+' '+alert.body,/PRIVATE|2026|ISS|HSS|Bệnh nhân/iu);
   await assert.rejects(save(patient,'2026-01-01'),{code:1010});
   await assert.rejects(save(patient,'2026-01-02',102),{code:1009});
   await assert.rejects(save(patient,'2026-01-02',104),{code:native?9994:1010});
   await assert.rejects(save(patient,'2026-01-02',101,{iss7:'12',hss7:'0'}),{code:1004});
   await assert.rejects(call(patient,'PUT','notifications/'+alert.id),{code:1009});
   assert.equal(await count(doctor),1);
   assert.equal(await count(former),0);
   await call(doctor,'PUT','notifications/'+alert.id);
   assert.equal(await count(doctor),0);
  });
  await t.test('missing, disabled, and non-physician assignments never get alerts',async()=>{
   assert.equal((await save(patient,'2026-01-02',103)).daily_score,'2');
   assert.equal((await save(patient,'2026-01-03',105)).daily_score,'2');
   assert.equal((await save(patient,'2026-01-04',106)).daily_score,'2');
   if(native)assert.equal((await save(doctor,'2026-01-05',101)).daily_score,'2');
   assert.equal((await inbox(doctor)).length,1);
   assert.equal(await count(nurse),0);
   assert.equal(await count({id:32,person:302,role:'doctor'}),0);
  });
  await t.test('an alert after reassignment goes to the new doctor only',async()=>{
   if(native)await db.exec("insert into phienkham(ma_phien_kham,ma_ho_so,ma_bac_si,lan_kham_thu) values(107,101,304,3)");
   else await db.exec("update hosobenhan set assigned_doctor_id=34 where ma_ho_so=101");
   const result=await save(patient,'2026-01-06');
   assert.equal(result.daily_score,'2');
   assert.equal(await count(switched),1);
   assert.equal(await count(doctor),0);
   assert.equal(await count(other),0);
  });
  if(native)await t.test('use only an existing registered system/UAS7 type; otherwise save the score without an alert',async()=>{
   await db.exec("delete from thongbao; delete from danhmucloaithongbao where ma_loai_thong_bao='NHAT_KY_UAS7'");
   await save(patient,'2026-01-07');
   assert.equal((await inbox(switched))[0].type,'HE_THONG');
   await db.exec("delete from thongbao; delete from danhmucloaithongbao where ma_loai_thong_bao='HE_THONG'");
   assert.equal((await save(patient,'2026-01-08')).daily_score,'2');
   assert.equal(await count(switched),0);
   await db.exec('drop table thongbao');
   assert.equal((await save(patient,'2026-01-09')).daily_score,'2');
  });
  await t.test('calendar Monday starts at Vietnam midnight, not UTC midnight',async boundary=>{
   const endpoint='uas7-scores/week/81';
   const week=start_date=>call(patient,'GET',endpoint,{},start_date?{start_date}:{});
   boundary.mock.timers.enable({apis:['Date'],now:new Date('2026-12-20T16:59:59Z')});
   await assert.rejects(week('2026-12-21'),{code:1004});
   boundary.mock.timers.setTime(Date.parse('2026-12-20T17:00:00Z'));
   assert.deepEqual((await week('2026-12-21')).items,[]);
   await assert.rejects(week('2026-12-22'),{code:1004});
   await assert.rejects(week('2026-12-32'),{code:1004});
   await assert.rejects(save(patient,'2026-12-22'),{code:1004});
   const recorded=await save(patient,'2026-12-21');
   assert.equal(recorded.daily_score,'2');
   assert.equal((await week()).completed_days,'1');
   assert.equal((await week('2026-12-21')).completed_days,'1');
  });
 }finally{pool.query=originalQuery;pool.connect=originalConnect;await db.close();}
});
