const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {late}=require('../dist/late');
const {pool}=require('../dist/core');
const pgModule=process.env.MAYDAY_TEST_PGLITE;
const doctor={id:30,person:300,role:'doctor'},otherDoctor={id:31,person:301,role:'doctor'};
const patient={id:81,person:801,role:'patient'},nurse={id:32,person:302,role:'nurse'};
const base='ketquacanlamsang.',cap='ketquacanlamsangcap.',man='ketquacanlamsangman.';
const call=(actor,method,record=101,item=8,values)=>late({actor,method,parts:['lab-results',String(record),...(item===''?[]:[String(item)])],body:{values},query:{}});

for(const native of [true,false])test((native?'native':'compatibility')+' lab result entry', {skip:!pgModule&&'set MAYDAY_TEST_PGLITE'},async t=>{
 const db=new (require(pgModule).PGlite)();
 const origQuery=pool.query,origConnect=pool.connect;
 pool.query=(...args)=>db.query(...args);
 pool.connect=async()=>({query:pool.query,release(){}});
 try{
 await db.exec(`
 create table nguoi(ma_nguoi int,ho_ten text);
 create table taikhoan(ma_tai_khoan int,ma_nguoi int,deleted_at timestamp);
 create table nhanvien(ma_nhan_vien int,ma_chi_nhanh int);
 create table maubieu(ma_mau int);
 create table phieutraloi(ma_ho_so int,ma_nguoi_tra_loi int,loai_mau text,ma_phieu int);
 create table hosobenhan(ma_ho_so int primary key,ma_benh_nhan int,loai_benh_an text,trang_thai text,ma_mau_ban_dau int
 ${native?'':',assigned_doctor_id int,created_by int,created_at timestamp,deleted_at timestamp'});
 create table phienkham(ma_phien_kham bigint,ma_ho_so int,ma_bac_si int,ma_mau int,dan_do text,ngay_kham date,lan_kham_thu int,ngay_hen_tai_kham date,loai_phien_kham text,loai_benh_an varchar(3),unique(ma_phien_kham,loai_benh_an));
 insert into nguoi values(801,'Patient QA'),(802,'Other QA'),(300,'Doctor QA'),(301,'Other Doctor QA'),(302,'Nurse QA');
 insert into taikhoan values(81,801),(82,802),(30,300),(31,301),(32,302);
 insert into nhanvien values(300,1),(301,1),(302,1);
 insert into hosobenhan values
 (101,801,'CAP','completed',null${native?'':',30,30'}),
 (102,802,'MAN','in_progress',null${native?'':',30,30'}),
 (103,801,'CAP','cancelled',null${native?'':',30,30'});
 insert into phienkham(ma_phien_kham,ma_ho_so,ma_bac_si,loai_benh_an) values (3001,101,300,'CAP'),(3002,102,300,'MAN'),(3003,103,300,'CAP');
 `);
 if(native){
  // Real parent, subtype, PK, check and deferred FK definitions from the checked-in DB dump.
  const dump=fs.readFileSync(path.join(__dirname,'../../../db/cloud-schema.sql'),'utf8');
  const definitions=[...dump.matchAll(/CREATE TABLE public\.ketquacanlamsang(?:cap|man)? \([\s\S]*?\n\);/g)].map(m=>m[0]);
  const alterations=[...dump.matchAll(/ALTER TABLE (?:ONLY )?public\.ketquacanlamsang(?:cap|man)?\s+(?:ALTER COLUMN [\s\S]*?|\s*ADD CONSTRAINT [\s\S]*?);/g)].map(m=>m[0]);
  assert.equal(definitions.length,3);
  assert.ok(alterations.some(a=>a.includes('fk_kqcls_bat_buoc_cap')));
  await db.exec([...definitions,...alterations].join('\n'));
  // The deployed order/catalog extension is newer than the checked-in dump;
  // mirror only its columns referenced by the existing production API.
  await db.exec(`
  create table chidinhcanlamsang(ma_chi_dinh int primary key,ma_phien_kham bigint,trang_thai text,ghi_chu text,thoi_diem_chi_dinh timestamptz,thoi_diem_tao timestamptz);
  create table danhmuccanlamsang(ma_can_lam_sang text primary key,ten text,cot_ket_qua text[]);
  create table chitietchidinhcanlamsang(ma_chi_tiet int primary key,ma_chi_dinh int,ma_can_lam_sang text,ghi_chu text,trang_thai text,ma_ket_qua_can_lam_sang bigint references ketquacanlamsang,thoi_diem_co_ket_qua timestamptz);
  create table danhmucloaithongbao(ma_loai_thong_bao text primary key);
  create table thongbao(ma_tai_khoan int,ma_loai_thong_bao text,tieu_de text,noi_dung text,du_lieu jsonb);
  insert into danhmucloaithongbao values ('KET_QUA_CAN_LAM_SANG');
  insert into chidinhcanlamsang(ma_chi_dinh,ma_phien_kham,trang_thai,ghi_chu) values (76,3001,'MOI',null),(77,3002,'MOI',null),(78,3001,'HUY',null),(79,3003,'MOI',null);
  update chidinhcanlamsang set thoi_diem_chi_dinh='2026-12-19 18:00Z',thoi_diem_tao='2026-12-18 18:00Z' where ma_chi_dinh=76;
  insert into danhmuccanlamsang values
  ('CBC','CBC QA',array['${base}wbc','${cap}lym','${cap}neu','${cap}nlr','${base}ma_phien_kham']),
  ('ASST','ASST QA',array['${man}test_huyet_thanh_tu_than','${man}asst_duong_kinh_mm']),
  ('NO','Not mapped',array['${base}ma_phien_kham']);
  insert into chitietchidinhcanlamsang values (8,76,'CBC','order note','CHO',null),(9,77,'ASST',null,'CHO',null),
   (10,76,'CBC',null,'HUY',null),(11,78,'CBC',null,'CHO',null),(12,76,'NO',null,'CHO',null),(13,79,'CBC',null,'CHO',null);
  `);
 }else{
  await db.exec(`create table lab_requests(id int primary key,medical_record_id int,created_by int,created_at timestamptz);
  create table lab_request_items(id int primary key,lab_request_id int,test_name text,note text);
  create table lab_results(id int generated always as identity,lab_request_item_id int,result_value text,unit text,reference_range text,note text);
  create table notifications(user_id int,type text,title text,body text,data jsonb);
  insert into lab_requests values(76,101,30,'2026-12-19 18:00Z'),(77,102,30,null),(79,103,30,null);
  insert into lab_request_items values(8,76,'CBC QA',null),(9,77,'ASST QA',null),(13,79,'CBC QA',null);`);
 }
 await t.test('only the chart/visit doctor, only the matching active order item',async()=>{
  for(const actor of [patient,nurse,otherDoctor,{id:90,person:900,role:'technician'},{id:91,person:901,role:'admin'}]){
    await assert.rejects(call(actor,'GET'),{code:1009});
    await assert.rejects(call(actor,'PUT',101,8,{}),{code:1009});
  }
  await assert.rejects(call(doctor,'PUT',101,9,{}),{code:9992});
  await assert.rejects(call(doctor,'PUT',103,13,{}),{code:9994});
  if(native){
    await assert.rejects(call(doctor,'GET',101,10),{code:9992});
    await assert.rejects(call(doctor,'GET',101,11),{code:9992});
    await assert.rejects(call(doctor,'GET',101,12),{code:1004,data:{unsupported_lab_result:true}});
  }
 });
 await t.test('maps only valid fields, commits result once, and patient read-back shows a value of zero',async()=>{
  const meta=await call(doctor,'GET');
  assert.deepEqual(meta.fields.map(f=>f.key),native?[base+'wbc',cap+'lym',cap+'neu']:['result_value','unit','reference_range','note']);
  await assert.rejects(call(doctor,'PUT',101,8,{}),{code:1002});
  await assert.rejects(call(doctor,'PUT',101,8,{[base+'ma_phien_kham']:'99'}),{code:1004});
  if(native)await assert.rejects(call(doctor,'PUT',101,8,{[base+'wbc']:'1.23456'}),{code:1004});
  await call(doctor,'PUT',101,8,native?{[base+'wbc']:'0',[cap+'lym']:'2',[cap+'neu']:'4,25'}:{result_value:'0',unit:'QA units'});
  const [row]=await call(patient,'GET',101,'');
  assert.match(row.result_value,native?/WBC \(bạch cầu\): 0.*Neutrophil \(NEU\): 4,25/:/^0$/);
  assert.equal(row.id,8);
  const adminRows=await call({id:91,person:901,role:'admin'},'GET',101,'');
  assert.deepEqual(adminRows.find(item=>item.id===8),row,'Admin reads the same complete lab result without becoming its author');
  assert.equal(row.ordered_on,'2026-12-20');
  await assert.rejects(call(doctor,'PUT',101,8,{}),{code:1010});
  if(native){
   assert.equal(row.result_status,'CO_KET_QUA');
   assert.equal(row.note,'order note');
   assert.ok(row.result_at);
   const {rows}=await db.query('select count(*)::int as total from ketquacanlamsang');
   assert.equal(rows[0].total,1);
   assert.deepEqual((await db.query('select ma_tai_khoan,du_lieu from thongbao')).rows,[
     {ma_tai_khoan:81,du_lieu:{event:'lab_result_ready',medical_record_id:101,lab_request_id:76,lab_item_id:8}},
   ]);
   assert.equal(Number((await db.query('select nlr from ketquacanlamsangcap')).rows[0].nlr),2.125);
  }else{
   assert.deepEqual((await db.query('select user_id,data from notifications')).rows,[
     {user_id:81,data:{event:'lab_result_ready',medical_record_id:101,lab_request_id:76,lab_item_id:8}},
   ]);
  }
 });
 if(native)await t.test('ASST database constraint and valid subtype are preserved',async()=>{
  await assert.rejects(call(doctor,'PUT',102,9,{[man+'asst_duong_kinh_mm']:'2'}),{code:1004});
  await assert.rejects(call(doctor,'PUT',102,9,{[man+'test_huyet_thanh_tu_than']:'Chua lam'}),{code:1002});
  await call(doctor,'PUT',102,9,{[man+'test_huyet_thanh_tu_than']:'Duong tinh',[man+'asst_duong_kinh_mm']:'2'});
  const [row]=await call(doctor,'GET',102,'');
  assert.match(row.result_value,/Dương tính.*Đường kính ASST \(mm\): 2/);
  assert.equal(row.ordered_on,null,'Do not invent the order date from a result.');
 });
 }finally{pool.query=origQuery;pool.connect=origConnect;await db.close();}
});
