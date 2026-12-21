const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pool}=require('../dist/core');
const {nativeIntake}=require('../dist/native-intake');
const {clinical}=require('../dist/clinical');
const {applyIntakeVisitType,hasIntakeVisitQuestion}=require('../dist/native-intake-visit-type');
const pgModule=process.env.MAYDAY_TEST_PGLITE;
const options=['KHAM_LAN_DAU','DA_TUNG_KHAM'].map(ma_code=>({ma_code}));
const question={ma_code:'LOAI_LUOT_KHAM',loai:'CHON_MOT',lua_chon:options};
const form={ma_mau:99,phan:[{cau_hoi:[question]}]};

test('intake visit adapter validates dedicated choices and never discards a supplied value',()=>{
 assert.equal(hasIntakeVisitQuestion(form),true);
 for(const q of [{...question,loai:'CHU'},{...question,dieu_kien_hien_thi:{}},{...question,lua_chon:[]}]){
  assert.equal(hasIntakeVisitQuestion({phan:[{cau_hoi:[q]}]}),false);
 }
 assert.deepEqual(applyIntakeVisitType(form,{NOTE:'kept'},'DA_TUNG_KHAM'),
   {answers:{NOTE:'kept',LOAI_LUOT_KHAM:'DA_TUNG_KHAM'},visitType:'DA_TUNG_KHAM'});
 assert.throws(()=>applyIntakeVisitType(form,{},'TAI_KHAM'),{code:1004});
 assert.throws(()=>applyIntakeVisitType(form,{LOAI_LUOT_KHAM:'KHAM_LAN_DAU'},'DA_TUNG_KHAM'),{code:1004});
 assert.throws(()=>applyIntakeVisitType({}, {},'DA_TUNG_KHAM'),{code:1004,data:{visit_type_unconfigured:true}});
 assert.deepEqual(applyIntakeVisitType({}, {},null),{answers:{},visitType:null});
 assert.deepEqual(applyIntakeVisitType({}, {},'DA_TUNG_KHAM',true),{answers:{},visitType:'DA_TUNG_KHAM'});
});

test('all intake roles persist a selected status and native accept copies it without fabricating an ordinal',
 {skip:!pgModule&&'set MAYDAY_TEST_PGLITE'},async()=>{
 const db=new (require(pgModule).PGlite)();
 const origQuery=pool.query,origConnect=pool.connect,priorBranch=process.env.MAYDAY_CLINIC_BRANCH_ID;
 const priorDefault=process.env.MAYDAY_INTAKE_DEFAULT_TEMPLATE_CODE;
 pool.query=(...args)=>db.query(...args);
 pool.connect=async()=>({query:pool.query,release(){}});
 process.env.MAYDAY_CLINIC_BRANCH_ID='1';
 try{
  await db.exec(`
   create table nguoi(ma_nguoi int primary key,ho_ten text,so_dien_thoai text,ngay_sinh date,gioi_tinh text);
   create table benhnhan(ma_benh_nhan int primary key);
   create table chinhanh(ma_chi_nhanh int primary key,trang_thai boolean not null);
   insert into chinhanh values(1,true),(2,false);
   create table taikhoan(ma_tai_khoan int primary key,ma_nguoi int,trang_thai_hoat_dong bool);
   create table nhanvien(ma_nhan_vien int primary key,ma_chi_nhanh int,ma_phong_kham int);
   create table maubieu(ma_mau int primary key,ma_code text,ten_mau text,loai_mau text,trang_thai text,pham_vi_chia_se text);
   create table hosobenhan(ma_ho_so int generated always as identity primary key,ma_benh_nhan int,loai_benh_an text,
      trang_thai text,ma_mau_ban_dau int,thoi_diem_kham_lan_dau timestamptz);
   create table phienkham(ma_phien_kham int generated always as identity primary key,ma_ho_so int,ma_bac_si int,
      ma_phong_kham int,loai_benh_an text,ngay_kham date,lan_kham_thu int,ma_mau int,dan_do text,ngay_hen_tai_kham date,loai_phien_kham text);
   create table phieutraloi(ma_phieu int generated always as identity primary key,ma_mau int,ma_benh_nhan int,
      ma_ho_so int,ma_nguoi_tra_loi int,loai_mau text default 'PHAN_LOAI',thoi_diem_nop timestamptz default now());
   create table cauhoi(ma_cau_hoi int primary key,ma_mau int,ma_code text,loai_cau_hoi text);
   create table luachon(ma_lua_chon int primary key,ma_cau_hoi int,ma_code text);
   create table cautraloi(ma_cau_tra_loi int generated always as identity primary key,ma_phieu int,ma_cau_hoi int,ma_lua_chon int);
   create function fn_bo_cau_hoi_phan_loai() returns jsonb language sql as $$ select '${JSON.stringify(form)}'::jsonb $$;
   create function fn_luu_cau_tra_loi(int,jsonb) returns void language sql as $$
     insert into cautraloi(ma_phieu,ma_cau_hoi,ma_lua_chon)
     select f.ma_phieu,q.ma_cau_hoi,o.ma_lua_chon
     from phieutraloi f join cauhoi q using(ma_mau) join luachon o using(ma_cau_hoi)
     where f.ma_phieu=$1 and o.ma_code=$2->>q.ma_code $$;
   create function fn_kiem_tra_cau_bat_buoc(int) returns boolean language sql as $$ select true $$;
   insert into nguoi values(80,'Patient QA','0900000008','1990-04-01','Nam'),(30,'Doctor QA',null,null,null),(40,'Nurse QA',null,null,null);
   insert into benhnhan values(80);
   insert into taikhoan values(8,80,true),(3,30,true),(4,40,true);
   insert into nhanvien values(30,1,2),(40,1,2);
   insert into maubieu values(98,'MAU','Mẫu','BENH_AN','DANG_DUNG','CONG_KHAI');
   insert into cauhoi values(20,99,'LOAI_LUOT_KHAM','CHON_MOT');
   insert into luachon values(201,20,'KHAM_LAN_DAU'),(202,20,'DA_TUNG_KHAM');
  `);
  const doctor={role:'doctor',person:30,id:3},nurse={role:'nurse',person:40,id:4},patient={role:'patient',person:80,id:8};
  const history=actor=>clinical({actor,method:'GET',parts:['medical_records','patients','8'],query:{}});
  const firstVisitBody={template_id:'MAU',template_version:98,screening_version:99,screening_answers:{},visit_type:'KHAM_LAN_DAU'};
  for(const [setting,issue] of [[undefined,'clinic_default_not_configured'],['abc','clinic_default_not_configured'],
    ['2','clinic_default_unavailable'],['42','clinic_default_unavailable']]){
   if(setting==null)delete process.env.MAYDAY_CLINIC_BRANCH_ID;
   else process.env.MAYDAY_CLINIC_BRANCH_ID=setting;
   const meta=await nativeIntake({actor:patient,method:'GET',query:{}});
   assert.deepEqual([meta.can_submit,meta.intake_conflict],[false,issue]);
   await assert.rejects(nativeIntake({actor:patient,method:'POST',body:firstVisitBody}),{
    code:1009,data:{intake_conflict:issue},
   });
  }
  assert.equal((await db.query('select count(*)::int n from hosobenhan')).rows[0].n,0);
  process.env.MAYDAY_CLINIC_BRANCH_ID='1';
  for(const [actor,visit_type] of [[patient,'DA_TUNG_KHAM'],[doctor,'KHAM_LAN_DAU'],[nurse,'DA_TUNG_KHAM']]){
   const common=actor.role==='patient'?{}:{patient_id:8,patient_phone:'0900000008'};
   process.env.MAYDAY_INTAKE_DEFAULT_TEMPLATE_CODE='UNPUBLISHED';
   assert.equal((await nativeIntake({actor,method:'GET',query:common})).default_template_code,null);
   process.env.MAYDAY_INTAKE_DEFAULT_TEMPLATE_CODE='MAU';
   const meta=await nativeIntake({actor,method:'GET',query:common});
   assert.equal(meta.default_template_code,'MAU');
   assert.equal(meta.can_submit,true);
   assert.equal(meta.intake_conflict,undefined);
   assert.equal(meta.visit_type_configured,true);
   const made=await nativeIntake({actor,method:'POST',body:{
     ...common,template_id:'MAU',template_version:98,screening_version:99,screening_answers:{},visit_type,
   }});
   const id=made.medical_record_id;
   assert.equal(made.status,'pending');
   assert.equal((await db.query('select count(*)::int n from phienkham where ma_ho_so=$1',[id])).rows[0].n,0);
   const readBefore=(await history(actor)).find(r=>r.medical_record_id===id);
   assert.equal(readBefore.visit_type,visit_type);
   assert.equal(readBefore.visit_number,null);
   await clinical({actor:doctor,method:'POST',parts:['medical_records',String(id),'accept'],body:{}});
   const accepted=(await history(actor)).find(r=>r.medical_record_id===id);
   assert.equal(accepted.visit_type,visit_type);
   assert.equal(accepted.visit_number,1);
   assert.deepEqual((await db.query('select loai_phien_kham,lan_kham_thu from phienkham where ma_ho_so=$1',[id])).rows,
     [{loai_phien_kham:visit_type,lan_kham_thu:1}]);
  }
  process.env.MAYDAY_CLINIC_BRANCH_ID='42';
  const returning=await nativeIntake({actor:patient,method:'GET',query:{}});
  assert.equal(returning.can_submit,true,'a real prior visit keeps its clinic even if default is unavailable');
 }finally{
  pool.query=origQuery;pool.connect=origConnect;
  if(priorDefault===undefined)delete process.env.MAYDAY_INTAKE_DEFAULT_TEMPLATE_CODE;
  else process.env.MAYDAY_INTAKE_DEFAULT_TEMPLATE_CODE=priorDefault;
  if(priorBranch===undefined)delete process.env.MAYDAY_CLINIC_BRANCH_ID;
  else process.env.MAYDAY_CLINIC_BRANCH_ID=priorBranch;
  await db.close();
 }
});
