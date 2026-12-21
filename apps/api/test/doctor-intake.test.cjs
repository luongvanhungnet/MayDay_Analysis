const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pool}=require('../dist/core');
const {nativeIntake}=require('../dist/native-intake');
const {nativeRecordFrom}=require('../dist/native');

const pglite=process.env.MAYDAY_TEST_PGLITE;
test('shortcut creates an assigned encounter atomically without changing classic intake', {skip:!pglite&&'set MAYDAY_TEST_PGLITE'},async t=>{
 const db=new (require(pglite).PGlite)();
 const originalQuery=pool.query,originalConnect=pool.connect;
 let rejectEncounter=false;
 pool.query=(...args)=>{
  if(rejectEncounter&&args[0].includes('insert into phienkham('))
   throw Object.assign(new Error('Test constraint'),{code:'23514',constraint:'fixture_encounter_rejected'});
  return db.query(...args);
 };
 pool.connect=async()=>({query:pool.query,release(){}});
 const doctor={role:'doctor',person:30,id:3};
 const nurse={role:'nurse',person:40,id:4};
 const patient={role:'patient',person:80,id:8};
 const outOfScope={role:'doctor',person:90,id:9};
 const submit=(actor=doctor,patch={})=>nativeIntake({actor,method:'POST',body:{
   patient_id:8,patient_phone:'0900000008',record_type:'TUY_CHINH',template_id:'HAI',template_version:102,
   screening_version:99,screening_answers:{QUESTION_99:'Ghi nhận'},accept_and_edit:true,...patch,
 }});
 try {
  await db.exec(`
    create table nguoi(ma_nguoi bigint primary key,so_dien_thoai text);
    create table taikhoan(ma_tai_khoan bigint primary key,ma_nguoi bigint,trang_thai_hoat_dong boolean);
    create table benhnhan(ma_benh_nhan bigint primary key);
    create table nhanvien(ma_nhan_vien bigint primary key,ma_chi_nhanh int,ma_phong_kham int);
    create table maubieu(ma_mau bigint primary key,ma_code text,loai_mau text,trang_thai text,pham_vi_chia_se text,
      ten_mau text,thoi_diem_tao timestamptz);
    create table cauhoi(ma_cau_hoi bigint primary key,ma_mau bigint references maubieu);
    create table hosobenhan(ma_ho_so bigint generated always as identity primary key,
      ma_benh_nhan bigint references benhnhan,loai_benh_an text,trang_thai text,
      ma_mau_ban_dau bigint references maubieu,thoi_diem_kham_lan_dau timestamptz,
      constraint ck_hoso_mau_ban_dau check ((loai_benh_an='TUY_CHINH')=(ma_mau_ban_dau is not null)),
      unique(ma_ho_so,loai_benh_an));
    create table benhanmaydaycap(ma_ho_so bigint primary key references hosobenhan);
    create table benhanmaydayman(ma_ho_so bigint primary key references hosobenhan);
    create table phienkham(ma_phien_kham bigint generated always as identity primary key,
      ma_ho_so bigint not null,ma_bac_si bigint not null references nhanvien,ma_phong_kham int,
      loai_benh_an text,ngay_kham date,lan_kham_thu int,ma_mau bigint references maubieu,
      dan_do text,ngay_hen_tai_kham date,loai_phien_kham text,
      foreign key(ma_ho_so,loai_benh_an) references hosobenhan(ma_ho_so,loai_benh_an));
    create table phienkhamcap(ma_phien_kham bigint primary key references phienkham);
    create table phienkhamman(ma_phien_kham bigint primary key references phienkham);
    create table phieutraloi(ma_phieu bigint generated always as identity primary key,ma_mau bigint references maubieu,
      ma_benh_nhan bigint references benhnhan,ma_ho_so bigint references hosobenhan,ma_nguoi_tra_loi bigint,
      loai_mau text generated always as (case when ma_mau=99 then 'PHAN_LOAI' else 'BENH_AN' end) stored);
    create table intake_saved(ma_phieu bigint references phieutraloi,answers jsonb);
    create function fn_bo_cau_hoi_phan_loai() returns jsonb language sql
      as 'select ''{"ma_mau":99}''::jsonb';
    create function fn_luu_cau_tra_loi(bigint,jsonb) returns int language plpgsql as $$
      begin
        if $2->>'QUESTION_99'='thrown' then raise exception 'Rejected answer'; end if;
        insert into intake_saved values($1,$2);
        return 1;
      end;
    $$;
    create function fn_kiem_tra_cau_bat_buoc(bigint) returns boolean language sql as 'select true';
    insert into nguoi values(30,'0900000003'),(40,'0900000004'),(80,'0900000008'),(90,'0900000009');
    insert into taikhoan values(3,30,true),(4,40,true),(8,80,true),(9,90,true);
    insert into benhnhan values(80);
    insert into nhanvien values(30,1,35),(40,1,45),(90,2,95);
    insert into maubieu values(99,'SCREEN','PHAN_LOAI','DANG_DUNG','CONG_KHAI','Tiếp nhận',null),
      (101,'MOT','BENH_AN','DANG_DUNG','CONG_KHAI','Z mẫu','2026-12-20'),
      (102,'HAI','BENH_AN','DANG_DUNG','CONG_KHAI','A mẫu','2026-12-19'),
      (103,'AN','BENH_AN','DANG_DUNG','RIENG_TU','Riêng tư','2026-12-21'),
      (104,'TRONG','BENH_AN','DANG_DUNG','CONG_KHAI','Không có câu',null);
    insert into cauhoi values(1001,101),(1002,102),(1003,103);
  `);
  const counts=async()=>(await db.query(`select (select count(*)::int from hosobenhan) records,
    (select count(*)::int from phienkham) visits,(select count(*)::int from phieutraloi) forms,
    (select count(*)::int from intake_saved) saved`)).rows[0];
  await t.test('public intake choices are newest-created before the UI groups them',async()=>{
   const intake=await nativeIntake({actor:doctor,method:'GET',query:{patient_id:8}});
   assert.deepEqual(intake.templates.map(t=>t.code),['MOT','HAI','TRONG']);
  });
  await t.test('the live check rejects a classified chart carrying the initial-template FK',async()=>{
   await assert.rejects(db.query(`insert into hosobenhan(ma_benh_nhan,loai_benh_an,trang_thai,ma_mau_ban_dau)
     values(80,'CAP','pending',102)`),{code:'23514',constraint:'ck_hoso_mau_ban_dau'});
   assert.deepEqual(await counts(),{records:0,visits:0,forms:0,saved:0});
  });
  await t.test('doctor-only, phone, active public template, non-empty questions; rollback invalid answers',async()=>{
   for(const actor of [patient,nurse])await assert.rejects(submit(actor),{code:1009});
   await assert.rejects(submit(doctor,{patient_phone:'wrong'}),{code:1009});
   await assert.rejects(submit(doctor,{template_version:101}),{code:1010,data:{intake_conflict:'template_changed'}});
   await assert.rejects(submit(doctor,{template_id:'AN',template_version:103}),{code:9992});
   await assert.rejects(submit(doctor,{template_id:'TRONG',template_version:104}),{code:1004,data:{intake_issue:'empty_clinical_template'}});
   await assert.rejects(submit(doctor,{screening_answers:{QUESTION_99:'thrown'}}),{code:1004,data:{intake_issue:'screening_answers_rejected'}});
   assert.deepEqual(await counts(),{records:0,visits:0,forms:0,saved:0});
  });
  await t.test('CAP/MAN quick-template submissions are declined before any write; no choice is substituted',async()=>{
   for(const kind of ['CAP','MAN']){
    await assert.rejects(submit(doctor,{record_type:kind,visit_type:'KHAM_LAN_DAU'}),{
     code:1004,data:{intake_issue:'classified_quick_template_unsupported'},
    });
   }
   assert.deepEqual(await counts(),{records:0,visits:0,forms:0,saved:0});
  });
  await t.test('a database constraint at immediate acceptance is distinct from pending and rolls back the entire intake',async()=>{
   rejectEncounter=true;
   try{
    await assert.rejects(submit(doctor,{visit_type:'KHAM_LAN_DAU'}),{
      code:1004,data:{intake_issue:'encounter_start_rejected'},
    });
    assert.deepEqual(await counts(),{records:0,visits:0,forms:0,saved:0});
   }finally{rejectEncounter=false;}
  });
  let acceptedId;
  await t.test('doctor can explicitly keep the selected template as custom and immediately accept',async()=>{
   const result=await submit(doctor,{visit_type:'DA_TUNG_KHAM'});
   acceptedId=result.medical_record_id;
   assert.equal(result.status,'in_progress');
   assert.deepEqual((await db.query(`select h.trang_thai,h.loai_benh_an,h.ma_mau_ban_dau,p.ma_bac_si,p.ma_phong_kham,p.lan_kham_thu,p.ma_mau,p.loai_phien_kham,
     f.loai_mau as form_kind,f.ma_mau as screening_id,s.answers
     from hosobenhan h join phienkham p using(ma_ho_so) join phieutraloi f using(ma_ho_so) join intake_saved s using(ma_phieu)
     where h.ma_ho_so=$1`,[acceptedId])).rows,[{trang_thai:'in_progress',loai_benh_an:'TUY_CHINH',
      ma_mau_ban_dau:102,ma_bac_si:30,ma_phong_kham:35,lan_kham_thu:1,ma_mau:102,loai_phien_kham:'DA_TUNG_KHAM',
      form_kind:'PHAN_LOAI',screening_id:99,answers:{QUESTION_99:'Ghi nhận'}}]);
   assert.deepEqual((await db.query(`select m.ma_code as template_id ${nativeRecordFrom}
     where h.ma_ho_so=$1`,[acceptedId])).rows,[{template_id:'HAI'}]);
   await assert.rejects(submit(outOfScope),{code:1009});
   await assert.rejects(submit(),{code:1010,data:{intake_conflict:'active_match',existing_medical_record_id:acceptedId}});
   assert.deepEqual(await counts(),{records:1,visits:1,forms:1,saved:1});
  });
  await t.test('doctor can explicitly preserve CAP/MAN as pending, and patient intake remains pending',async()=>{
   const chronic=await submit(doctor,{accept_and_edit:false,record_type:'MAN',template_id:undefined,template_version:undefined});
   assert.equal(chronic.status,'pending');
   assert.deepEqual((await db.query('select loai_benh_an,ma_mau_ban_dau from hosobenhan where ma_ho_so=$1',[chronic.medical_record_id])).rows,[{loai_benh_an:'MAN',ma_mau_ban_dau:null}]);
   await db.query("update hosobenhan set trang_thai='cancelled' where ma_ho_so=$1",[chronic.medical_record_id]);
   const classic=await submit(doctor,{accept_and_edit:false,record_type:'CAP',template_id:undefined,template_version:undefined});
   assert.equal(classic.status,'pending');
   assert.deepEqual((await db.query('select loai_benh_an,ma_mau_ban_dau from hosobenhan where ma_ho_so=$1',[classic.medical_record_id])).rows,[{loai_benh_an:'CAP',ma_mau_ban_dau:null}]);
   const before=await counts();
   for(const actor of [doctor,nurse,patient]){
    await assert.rejects(submit(actor,{accept_and_edit:actor===doctor}),{
     code:1010,data:{intake_conflict:'pending_intake',existing_medical_record_id:classic.medical_record_id},
    });
   }
   await db.query('update phieutraloi set ma_nguoi_tra_loi=90 where ma_ho_so=$1',[classic.medical_record_id]);
   await assert.rejects(submit(),{code:1010,data:{intake_conflict:'pending_intake'}});
   assert.deepEqual(await counts(),before,'conflicts do not create records, visits, or answers');
   await db.query("update hosobenhan set trang_thai='cancelled' where ma_ho_so=$1",[classic.medical_record_id]);
   const fromPatient=await submit(patient,{accept_and_edit:undefined});
   assert.equal(fromPatient.status,'pending');
   assert.deepEqual(await counts(),{records:4,visits:1,forms:4,saved:4});
  });
 } finally {pool.query=originalQuery;pool.connect=originalConnect;await db.close();}
});
