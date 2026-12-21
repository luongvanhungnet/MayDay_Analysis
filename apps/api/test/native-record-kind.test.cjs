const assert = require('node:assert/strict');
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {pool} = require('../dist/core');
const {clinical} = require('../dist/clinical');

const pglite = process.env.MAYDAY_TEST_PGLITE;
test('assigned doctor can safely reclassify a native record and its visit', {skip:!pglite&&'set MAYDAY_TEST_PGLITE'},async t=>{
 const db = new (require(pglite).PGlite)();
 const origQuery=pool.query,origConnect=pool.connect;
 pool.query=(...args)=>db.query(...args);
 pool.connect=async()=>({query:pool.query,release(){}});
 const fixtureNames='hosobenhan|phienkham|benhanmaydaycap|benhanmaydayman|phienkhamcap|phienkhamman|nhatkyuashangngay';
 const dump=readFileSync(join(__dirname,'../../../db/cloud-schema.sql'),'utf8');
 const ddl=[...dump.matchAll(new RegExp('CREATE TABLE public\\.('+fixtureNames+') \\([\\s\\S]*?\\n\\);','g'))].map(m=>m[0]);
 assert.equal(ddl.length,7);
 const related=[...dump.matchAll(new RegExp('ALTER TABLE ONLY public\\.('+fixtureNames+')\\s+ADD CONSTRAINT [^;]*;','g'))].map(m=>m[0])
  .filter(s=>!s.includes('FOREIGN KEY')||new RegExp('REFERENCES public\\.('+fixtureNames+')\\(').test(s));
 assert.ok(related.some(s=>s.includes('fk_phienkham_hoso')&&!s.includes('DEFERRABLE')));
 const doctor={id:3,person:30,role:'doctor'};
 const call=(recordId=211,expected_record_type='TUY_CHINH',record_type='MAN',actor=doctor)=>clinical({
   actor,method:'PATCH',parts:['medical_records',String(recordId),'record-type'],body:{expected_record_type,record_type},
 });
 try {
  // The checked-in reference dump predates the native API's TUY_CHINH and
  // template links. Reflect those existing API-era columns and enum values
  // only in the isolated fixture; preserve the dump's actual relational FKs.
  await db.exec(ddl.join('\n').replaceAll("ARRAY['CAP'::text, 'MAN'::text]","ARRAY['CAP'::text, 'MAN'::text, 'TUY_CHINH'::text]"));
  await db.exec(related.join('\n'));
  await db.exec(`
    alter table hosobenhan add column ma_mau_ban_dau bigint;
    alter table hosobenhan add constraint ck_hoso_mau_ban_dau check ((loai_benh_an='TUY_CHINH')=(ma_mau_ban_dau is not null));
    alter table phienkham add column ma_mau bigint;
    create table taikhoan(ma_tai_khoan bigint primary key,ma_nguoi bigint);
    create table nguoi(ma_nguoi bigint primary key);
    create table maubieu(ma_mau bigint primary key);
    create table nhanvien(ma_nhan_vien bigint primary key,ma_chi_nhanh bigint);
    create table phieutraloi(ma_phieu bigint primary key,ma_ho_so bigint references hosobenhan,
      ma_phien_kham bigint references phienkham,ma_nguoi_tra_loi bigint,loai_mau text);
    insert into taikhoan values (3,30),(4,40),(7,70),(8,80);
    insert into nguoi values(30),(40),(70),(80);
    insert into nhanvien values(30,1),(40,1),(70,2);
    insert into maubieu values(42);
    begin;
    insert into hosobenhan(ma_ho_so,ma_benh_nhan,loai_benh_an,trang_thai,ma_mau_ban_dau) values
      (211,80,'TUY_CHINH','in_progress',42),
      (212,80,'TUY_CHINH','completed',42),
      (213,80,'CAP','in_progress',null),
      (214,80,'MAN','in_progress',null),
      (215,80,'CAP','in_progress',null),
      (216,80,'CAP','in_progress',null);
    insert into phienkham(ma_phien_kham,ma_ho_so,ma_bac_si,loai_benh_an,ngay_kham,lan_kham_thu,ma_mau,dan_do) values
      (311,211,30,'TUY_CHINH',current_date,1,null,'Giữ nguyên'),
      (312,212,30,'TUY_CHINH',current_date,1,42,null),
      (313,213,30,'CAP',current_date,1,42,null),
      (314,214,30,'MAN',current_date,1,42,null),
      (315,215,30,'CAP',current_date,1,42,null),
      (316,216,30,'CAP',current_date,1,42,null),
      (317,216,30,'CAP',current_date,2,42,null);
    insert into benhanmaydaycap(ma_ho_so) values (213),(215),(216);
    update benhanmaydaycap set nhap_vien=false where ma_ho_so=213;
    insert into benhanmaydayman(ma_ho_so) values (214);
    insert into phienkhamcap(ma_phien_kham) values (313),(315),(316),(317);
    insert into phienkhamman(ma_phien_kham) values (314);
    insert into phieutraloi values(411,211,311,30,'BENH_AN');
    insert into nhatkyuashangngay(ma_nhat_ky_uas,ma_ho_so_man,ma_benh_nhan,ngay_cham_diem,diem_ngua_iss,diem_san_phu_hss) values (514,214,80,current_date,0,0);
    commit;
  `);
  const kind=async id=>(await db.query('select loai_benh_an from hosobenhan where ma_ho_so=$1',[id])).rows[0].loai_benh_an;
  await t.test('role, assignment, branch, record status, and requested input gates',async()=>{
   for(const actor of [{id:4,person:40,role:'doctor'},{id:7,person:70,role:'doctor'},{...doctor,role:'nurse'},{...doctor,role:'admin'},{id:8,person:80,role:'patient'}]){
    await assert.rejects(call(211,'TUY_CHINH','MAN',actor),{code:1009});
   }
   await assert.rejects(call(212),{code:1010});
   await assert.rejects(call(211,'TUY_CHINH','anything'),{code:1004});
   assert.equal(await kind(211),'TUY_CHINH');
  });
  await t.test('custom → chronic preserves IDs, template and existing answer link',async()=>{
   assert.deepEqual(await call(),{medical_record_id:211,record_type:'MAN'});
   assert.deepEqual((await db.query(`select h.loai_benh_an,p.loai_benh_an as visit_kind,h.ma_mau_ban_dau,p.ma_mau,p.dan_do,
     f.ma_phieu,s.ma_ho_so as chronic_record,v.ma_phien_kham as chronic_visit
     from hosobenhan h join phienkham p using(ma_ho_so) join phieutraloi f using(ma_phien_kham)
     join benhanmaydayman s on s.ma_ho_so=h.ma_ho_so join phienkhamman v using(ma_phien_kham)
     where h.ma_ho_so=211`)).rows,[{loai_benh_an:'MAN',visit_kind:'MAN',ma_mau_ban_dau:null,ma_mau:42,dan_do:'Giữ nguyên',ma_phieu:411,chronic_record:211,chronic_visit:311}]);
   await assert.rejects(call(211,'TUY_CHINH','CAP'),{code:1010,data:{record_type_conflict:'stale_record'}});
   assert.deepEqual(await call(211,'MAN','MAN'),{medical_record_id:211,record_type:'MAN'});
  });
  await t.test('safe empty acute/chronic conversion both ways and refusal of populated history',async()=>{
   await call(215,'CAP','MAN');
   await call(215,'MAN','CAP');
   assert.equal(await kind(215),'CAP');
   assert.deepEqual((await db.query('select ma_ho_so from benhanmaydayman order by ma_ho_so')).rows,[{ma_ho_so:211},{ma_ho_so:214}]);
   await assert.rejects(call(213,'CAP','MAN'),{code:1010,data:{record_type_conflict:'existing_clinical_data'}});
   await assert.rejects(call(214,'MAN','CAP'),{code:1010,data:{record_type_conflict:'existing_clinical_data'}});
   await assert.rejects(call(216,'CAP','MAN'),{code:1010,data:{record_type_conflict:'visit_history'}});
   assert.equal(await kind(213),'CAP');
   assert.equal(await kind(214),'MAN');
   assert.equal((await db.query('select count(*)::integer as n from nhatkyuashangngay')).rows[0].n,1);
   assert.equal((await db.query('select count(*)::integer as n from benhanmaydaycap where ma_ho_so=214')).rows[0].n,0);
  });
 } finally{
  pool.query=origQuery;pool.connect=origConnect;
  await db.close();
 }
});
