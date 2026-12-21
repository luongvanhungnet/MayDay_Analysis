const {test}=require('node:test');
const assert=require('node:assert/strict');
const {clinical}=require('../dist/clinical');
const {late}=require('../dist/late');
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
 const own=(id,query={},actor=patient)=>clinical({method:'GET',parts:['medical_records','patients',String(id)],actor,query,extra:{}});
 const feed=(actor,query)=>clinical({method:'GET',parts:['medical_records','care-orders'],actor,query,extra:{},res:{set:(name,value)=>{
  assert.equal(name,'Cache-Control');assert.equal(value,'private, no-store');
 }}});
 const history=(type,id,query={},actor=patient)=>late({method:'GET',parts:[type,String(id)],actor,query,extra:{}});
 const pat=(query)=>accounts({method:'GET',path:'/doctor/patients',actor:doctor,query,extra:{}});
 try {
   await db.exec(`
    create table nguoi(ma_nguoi int,ho_ten text,so_dien_thoai text,ngay_sinh date,gioi_tinh text);
    create table vaitro(ma_vai_tro int,ten_vai_tro text);
    insert into vaitro values(1,'benh_nhan');
    create table taikhoan(ma_tai_khoan int,ma_nguoi int,ma_vai_tro int default 1,deleted_at timestamp,trang_thai_hoat_dong bool default true,thoi_diem_tao timestamptz);
    create table benhnhan(ma_benh_nhan int,ma_his text);
    create table nhanvien(ma_nhan_vien int,ma_chi_nhanh int);
    create table maubieu(ma_mau int, ma_code text,ten_mau text);
    create table phieutraloi(ma_ho_so int,ma_nguoi_tra_loi int,loai_mau text,ma_phieu int,thoi_diem_nop timestamptz,ma_mau int);
    create table cautraloi(ma_cau_tra_loi int,ma_phieu int,ma_cau_hoi int,ma_lua_chon int);
    create table cauhoi(ma_cau_hoi int,ma_mau int,ma_code text,loai_cau_hoi text);
    create table luachon(ma_lua_chon int,ma_cau_hoi int,ma_code text);
    create table phienkham(ma_phien_kham int,ma_ho_so int,ma_bac_si int,ma_mau int,dan_do text,ngay_kham date,lan_kham_thu int,ngay_hen_tai_kham date,loai_phien_kham text,loai_benh_an text);
    create table hosobenhan(ma_ho_so int,ma_benh_nhan int,loai_benh_an text,trang_thai text,ma_mau_ban_dau int,thoi_diem_kham_lan_dau timestamptz
    ${native?'':',template_id text,assigned_doctor_id int,created_by int,created_at timestamptz,updated_at timestamptz,instructions text,completed_at timestamptz,deleted_at timestamptz'});
    insert into nguoi values(801,'Nguyễn Hạ · Bệnh Nhân Test','0901230001','1992-02-02','Nu'),(802,'Mai Đông','0911230002','1995-02-02','Nam'),(803,'Đỗ An','0981230003','1995-02-02','Nam'),(804,'Mai Đông','0908880004','1996-02-02','Nu'),(401,'Đào Bác Sĩ',null,null,null),(402,'Bác sĩ ngoài',null,null,null);
    insert into taikhoan(ma_tai_khoan,ma_nguoi) values (81,801),(82,802),(83,803),(84,804),(41,401),(42,402);
    update taikhoan set thoi_diem_tao=case ma_tai_khoan when 81 then '2026-02-01'::timestamptz when 84 then '2026-01-01'::timestamptz else null end;
    insert into benhnhan values(801,'HIS-FOO'),(802,'HIS-HIDDEN'),(803,'HIS-NEW'),(804,'HIS-VISIBLE');
    insert into nhanvien values(401,1),(402,2);
    insert into maubieu(ma_mau,ma_code) values(1,'MAU-CAP'),(2,'MAU-MAN');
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
   await t.test('queue ordering is allowed-list only, stable and applied within scope before pagination',async()=>{
      const newest=await rec(doctor,{sort:'newest',limit:1});
      assert.deepEqual(recordIds(newest),[217]); assert.equal(newest.sort_applied,'newest');
      const oldest=await rec(doctor,{sort:'oldest',limit:1});
      assert.deepEqual(recordIds(oldest),[1]); assert.equal(oldest.sort_applied,'oldest');
      assert.equal(Number(oldest.total),2);
      assert.deepEqual(recordIds(await rec(doctor,{sort:'oldest',limit:1,page:2})),[217]);
      assert.deepEqual(recordIds(await rec(admin,{sort:'oldest',limit:1,page:3})),[600]);
      for(const sort of ['old','name_asc',['newest','oldest']])
        await assert.rejects(rec(doctor,{sort}),{code:1004});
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
   await t.test('native identity order wins over submission and visit dates across queue pages and histories',async()=>{
      await db.exec(`insert into hosobenhan(ma_ho_so,ma_benh_nhan,loai_benh_an,trang_thai,ma_mau_ban_dau,thoi_diem_kham_lan_dau) values
        (1201,801,'CAP','in_progress',1,'2025-04-11'),
        (1202,801,'CAP','in_progress',1,'2025-04-01'),
        (1203,801,'CAP','draft',1,null);
        insert into phienkham (ma_phien_kham,ma_ho_so,ma_bac_si,lan_kham_thu) values (2101,1201,401,1),(2102,1202,401,1),(2103,1203,401,1);
        insert into phieutraloi(ma_ho_so,ma_phieu,loai_mau,thoi_diem_nop) values (1201,2401,'PHAN_LOAI','2025-04-14T01:00:00Z');
        ${native?'':"update hosobenhan set assigned_doctor_id=41,created_at=thoi_diem_kham_lan_dau where ma_ho_so between 1201 and 1203;"}
      `);
      try {
        const q={patient_id:81,limit:2};
        const first=await rec(doctor,q), second=await rec(doctor,{...q,page:2});
        assert.equal(Number(first.total),4);
        assert.deepEqual(recordIds(first),native?[1203,1202]:[1201,1202]);
        assert.deepEqual(recordIds(second),native?[1201,1]:[1,1203]);
        assert.deepEqual(recordIds(await rec(doctor,{...q,sort:'oldest',page:2})),native?[1202,1203]:[1201,1203]);
        for(const actor of [patient,doctor,nurse,admin])
          assert.deepEqual((await own(81,{},actor)).map(r=>Number(r.medical_record_id)),native?[1203,1202,1201,1]:[1201,1202,1,1203]);
        const dated=await rec(doctor,{...q,submitted_from:'2025-04-14',submitted_to:'2025-04-14'});
        assert.deepEqual(recordIds(dated),[1201]);
        assert.equal(dated.submitted_range_applied,true);
      } finally {
        await db.exec(`delete from phieutraloi where ma_ho_so between 1201 and 1203;
          delete from phienkham where ma_ho_so between 1201 and 1203;
          delete from hosobenhan where ma_ho_so between 1201 and 1203;`);
      }
   });
   await t.test('patient directory sorts all authorized matches without exposing registration metadata',async()=>{
      const newest=await pat({sort:'newest',limit:1});
      assert.deepEqual(patientIds(newest),[81]);
      const defaultPage=await pat({limit:1});
      assert.deepEqual(patientIds(defaultPage),[81]);assert.equal(defaultPage.sort_applied,'newest');
      assert.equal(newest.sort_applied,'newest');
      assert.equal('registered_at' in newest.items[0],false);
      assert.deepEqual(patientIds(await pat({sort:'oldest',limit:1})),[84]);
      assert.deepEqual(patientIds(await pat({sort:'oldest',limit:1,page:2})),[81]);
      assert.deepEqual(patientIds(await pat({sort:'name_desc',limit:1})),[81]);
      assert.deepEqual(patientIds(await pat({sort:'name_asc',limit:1})),[84]);
      for(const sort of ['name',['oldest']]) await assert.rejects(pat({sort}),{code:1004});
   });
   await t.test('patient name, HIS and account ID do not expose patients outside the branch',async()=>{
      assert.deepEqual(patientIds(await pat({keyword:'nguyen ha'})),[81]);
      assert.deepEqual(patientIds(await pat({keyword:'test nhân',limit:1})),[81]);
      assert.deepEqual(patientIds(await pat({keyword:'NHAN   tÉst'})),[81]);
      assert.deepEqual(patientIds(await pat({keyword:'his-foo test'})),[81]);
      assert.deepEqual(patientIds(await pat({keyword:'test nhân khongtheco'})),[]);
      assert.deepEqual(patientIds(await pat({keyword:'dong his-hidden'})),[]);
      assert.deepEqual(patientIds(await pat({keyword:'his-vis',gender:'female',min_year:1996})),[84]);
      assert.deepEqual(patientIds(await pat({keyword:'BN-81'})),[81]);
      assert.deepEqual(patientIds(await pat({keyword:'HIS-HIDDEN'})),[]);
      assert.deepEqual(patientIds(await pat({keyword:'090888'})),[84]);
      assert.deepEqual(patientIds(await pat({keyword:'098123'})),[]);
      assert.deepEqual(patientIds(await pat({keyword:'098.123.0003'})),[83]);
   });
   await t.test('care feeds return visible orders with exact counts, independent of chart pages',async()=>{
      await db.exec(`
        insert into hosobenhan(ma_ho_so,ma_benh_nhan,loai_benh_an,trang_thai,ma_mau_ban_dau,thoi_diem_kham_lan_dau) values
        (901,801,'CAP','completed',1,'2020-09-01'),(902,801,'CAP','completed',1,'2020-09-02'),
        (903,801,'CAP','completed',1,'2020-09-03'),(904,801,'CAP','completed',1,'2020-09-04'),
        (905,801,'CAP','cancelled',1,'2020-09-05'),(906,801,'CAP','completed',1,'2020-09-06');
        insert into phienkham(ma_phien_kham,ma_ho_so,ma_bac_si,lan_kham_thu)
        select ma_ho_so+1000,ma_ho_so,401,1 from hosobenhan where ma_ho_so>=900;
        ${native?'':"update hosobenhan set assigned_doctor_id=41,created_at=thoi_diem_kham_lan_dau where ma_ho_so>=900;"}
        insert into phieutraloi(ma_ho_so,ma_phieu,loai_mau,thoi_diem_nop)
        values(903,903,'PHAN_LOAI','2020-09-03T09:00:00Z'),(904,904,'PHAN_LOAI','2020-09-03T09:00:00Z');
        create table donthuoc(ma_don_thuoc int,ma_ho_so int,ma_phien_kham int,trang_thai_don text,
          ngay_ke_don date,ghi_chu_dieu_tri text,thoi_diem_tao timestamptz,created_by int,ngung_thuoc_lan_sau boolean,thuoc_can_ngung_truoc_tai_kham text);
        create table thuoc(ma_thuoc int,ten_thuoc text,hoat_chat text,nhom_dieu_tri text);
        create table chitietdonthuoc(ma_chi_tiet_don_thuoc int,ma_don_thuoc int,ma_thuoc int,ten_thuoc_bo_sung text,
          lieu_dung text,thoi_gian_dung text,frequency text,instruction text);
        insert into donthuoc(ma_don_thuoc,ma_ho_so,ma_phien_kham,trang_thai_don,created_by) values
          (11,1,31,'DANG_DIEU_TRI',41),(12,1,31,null,41),(21,902,1902,'HUY',41),
          (41,904,1904,'HOAN_THANH',41),(42,904,1904,'HUY',41),
          (51,905,1905,'HOAN_THANH',41),(61,600,33,'DANG_DIEU_TRI',42);
        update donthuoc set thoi_diem_tao='2020-01-01T17:00:00Z' where ma_don_thuoc in (11,12);
        update donthuoc set thoi_diem_tao='2020-02-01T16:59:59Z' where ma_don_thuoc=41;
        insert into chitietdonthuoc(ma_chi_tiet_don_thuoc,ma_don_thuoc,ten_thuoc_bo_sung,lieu_dung) values
          (1,11,'Thuốc riêng','Theo toa mô phỏng'),(2,12,'Thuốc khác','Mô phỏng');
      `);
      if(native)await db.exec(`
        create table chidinhcanlamsang(ma_chi_dinh int,ma_phien_kham int,trang_thai text,
          thoi_diem_chi_dinh timestamptz,thoi_diem_tao timestamptz,ghi_chu text,muc_do_uu_tien text,ly_do_chi_dinh text, ma_bac_si int);
        create table chitietchidinhcanlamsang(ma_chi_tiet int,ma_chi_dinh int,ma_can_lam_sang text,
          trang_thai text,ma_ket_qua_can_lam_sang int,ghi_chu text,thoi_diem_co_ket_qua timestamptz);
        create table danhmuccanlamsang(ma_can_lam_sang text,ten text,cot_ket_qua text[],nhom text);
        create table ketquacanlamsang(ma_ket_qua_can_lam_sang int,can_lam_sang_khac_ghi_chu text);
        create table ketquacanlamsangcap(ma_ket_qua_can_lam_sang int);
        create table ketquacanlamsangman(ma_ket_qua_can_lam_sang int);
        insert into danhmuccanlamsang values('MO_PHONG','Xét nghiệm mô phỏng',array[]::text[]);
        insert into chidinhcanlamsang(ma_chi_dinh,ma_phien_kham,trang_thai) values
          (101,31,'CHO_KET_QUA'),(102,31,'CHO_KET_QUA'),(103,1903,'CHO_KET_QUA'),(106,1906,'CHO_KET_QUA'),
          (600,33,'CHO_KET_QUA'),(905,1905,'CHO_KET_QUA'),(902,1902,'HUY'),(912,1902,'CHO_KET_QUA');
        insert into chitietchidinhcanlamsang(ma_chi_tiet,ma_chi_dinh,ma_can_lam_sang,trang_thai) values
          (101,101,'MO_PHONG','CHO_KET_QUA'),(102,102,'MO_PHONG','CHO_KET_QUA'),(103,103,'MO_PHONG','CHO_KET_QUA'),
          (600,600,'MO_PHONG','CHO_KET_QUA'),(905,905,'MO_PHONG','CHO_KET_QUA'),(902,902,'MO_PHONG','CHO_KET_QUA'),
          (912,912,'MO_PHONG','HUY');
        update chidinhcanlamsang set thoi_diem_chi_dinh='2020-01-01T17:00:00Z',thoi_diem_tao='2020-01-01T17:00:00Z' where ma_chi_dinh in (101,102);
        update chidinhcanlamsang set thoi_diem_chi_dinh='2020-02-01T16:59:59Z',thoi_diem_tao='2020-02-01T16:59:59Z' where ma_chi_dinh=103;
        insert into ketquacanlamsang values(43,'0');
        update danhmuccanlamsang set cot_ket_qua=array['ketquacanlamsang.can_lam_sang_khac_ghi_chu'];
        update chitietchidinhcanlamsang set trang_thai='CO_KET_QUA',ma_ket_qua_can_lam_sang=43 where ma_chi_tiet=101;
      `);else await db.exec(`
        create table lab_requests(id int,medical_record_id int,created_at timestamptz);
        create table lab_request_items(id int,lab_request_id int,test_name text);
        create table lab_results(id int generated always as identity,lab_request_item_id int,result_value text,unit text,reference_range text,note text,created_at timestamptz);
        insert into lab_requests(id,medical_record_id) values
          (101,1),(102,1),(103,903),(106,906),(600,600),(905,905);
        insert into lab_request_items values
          (101,101,'Xét nghiệm mô phỏng'),(102,102,'Xét nghiệm mô phỏng'),(103,103,'Xét nghiệm mô phỏng'),
          (600,600,'Xét nghiệm mô phỏng'),(905,905,'Xét nghiệm mô phỏng');
        update lab_requests set created_at='2020-01-01T17:00:00Z' where id in (101,102);
        update lab_requests set created_at='2020-02-01T16:59:59Z' where id=103;
        insert into lab_results(lab_request_item_id,result_value,unit,reference_range,note,created_at) values
          (101,'1','IU','0-1','KQ cũ','2020-01-02T01:02:00Z'),
          (101,'0','IU','0-1','KQ mô phỏng','2020-01-02T01:03:00Z');
      `);
      for(const [kind,newest,latestOrder,oldOrders] of [
        ['prescriptions',904,41,[11,12]],['labs',903,103,[101,102]]]){
        const idOf=kind==='labs'?'id':'prescription_id';
        const orders=got=>got.items.map(r=>Number(r[idOf]));
        for(const actor of [patient,doctor,nurse]){
          const got=await feed(actor,{kind,limit:1});
          assert.equal(got.total,3);
          assert.equal(got.has_more,true);
          assert.deepEqual(recordIds(got),[newest]);
          assert.deepEqual(orders(got),[latestOrder]);
          assert.deepEqual(orders(await feed(actor,{kind,limit:1,page:2})),[oldOrders[1]]);
          const last=await feed(actor,{kind,limit:1,page:3});
          assert.deepEqual(orders(last),[oldOrders[0]]);
          assert.equal(last.has_more,false);
          assert.deepEqual(orders(await feed(actor,{kind,limit:1,page:4})),[]);
          const old=await feed(actor,{kind,sort:'oldest',limit:2});
          assert.deepEqual(orders(old),oldOrders);
          const dates=await feed(actor,{kind,date_from:'2020-01-02',date_to:'2020-01-02',keyword:'nguyen ha',limit:1});
          assert.equal(dates.total,2);
          assert.deepEqual(orders(dates),[oldOrders[1]]);
          assert.equal((await feed(actor,{kind,keyword:'HIS-HIDDEN'})).total,0);
        }
        const all=await feed(admin,{kind,sort:'oldest'});
        assert.equal(all.total,4);
        assert.deepEqual(recordIds(all),[1,1,newest,600]); // Unknown date always last.
        assert.equal((await feed(admin,{kind,keyword:'mai dong'})).total,1);
      }
      // IDs and displayed clinic dates do not replace the full entry timestamp.
      await db.exec(`update donthuoc set thoi_diem_tao='2020-01-02T01:00:00Z' where ma_don_thuoc=11;
        update donthuoc set ngay_ke_don='2019-01-01' where ma_don_thuoc=41;
        ${native?"update chidinhcanlamsang set thoi_diem_tao='2020-01-02T01:00:00Z' where ma_chi_dinh=101; update chidinhcanlamsang set thoi_diem_chi_dinh='2019-01-01T12:00:00Z' where ma_chi_dinh=103;":
        "update lab_requests set created_at='2020-01-02T01:00:00Z' where id=101;"}`);
      for(const [kind,idOf,expected] of [
        ['prescriptions','prescription_id',[41,11,12]],['labs','id',[103,101,102]]]){
        for(const [i,expectedId] of expected.entries()){
          const paged=await feed(patient,{kind,limit:1,page:i+1});
          assert.equal(Number(paged.items[0][idOf]),expectedId);
        }
      }
      if(native){
        const grouped=await feed(patient,{kind:'labs',group:'request',limit:1,page:2});
        assert.equal(Number(grouped.items[0].lab_request_id),101);
        const labId = row => Number(row.lab_request_id);
        const byClinicalDate = await feed(patient,{kind:'labs',group:'request',date_from:'2019-01-01',date_to:'2019-01-01'});
        assert.deepEqual(byClinicalDate.items.map(labId),[103]);
        assert.equal(String(byClinicalDate.items[0].ordered_on).slice(0,10),'2019-01-01');
        const recordLabs=(await history('lab-results',1)).map(labId);
        assert.deepEqual(recordLabs,[101,102]); // same shown date; newest creation first despite lower ID
        assert.equal((await feed(patient,{kind:'prescriptions',date_from:'2019-01-01',date_to:'2019-01-01'})).items[0].prescription_id,41);
      }
      const states=await feed(patient,{kind:'labs',status:'pending'});
      assert.equal(states.total,2);
      assert(states.items.every(r=>r.result_status!=='CO_KET_QUA'));
      const ready=await feed(patient,{kind:'labs',status:'ready'});
      assert.equal(ready.total,1);
      assert.deepEqual(recordIds(ready),[1]);
      assert.match(ready.items[0].result_value,/0$/);
      const oldMedicine=await feed(patient,{kind:'prescriptions',keyword:'thuoc rieng',limit:1});
      assert.equal(oldMedicine.total,1);
      assert.deepEqual(oldMedicine.items[0].items.map(i=>i.medicine_name),['Thuốc riêng']);
      assert.equal(oldMedicine.items[0].record_status,'completed');
      assert.equal(oldMedicine.items[0].prescription_status,'DANG_DIEU_TRI');
      const rxIds=got=>got.items.map(r=>Number(r.prescription_id));
      assert.deepEqual(rxIds(await feed(patient,{kind:'prescriptions',status:'active'})),[11]);
      assert.deepEqual(rxIds(await feed(patient,{kind:'prescriptions',status:'done'})),[41]);
      assert.deepEqual(rxIds(await feed(patient,{kind:'prescriptions',keyword:'đã hoàn tất'})),[41,11,12]);
      assert.equal((await feed(patient,{kind:'prescriptions'})).items.find(row=>Number(row.prescription_id)===12).prescription_status,null);
      for(const invalid of [{kind:'bad'},{kind:'labs',sort:'DESC'},{kind:'labs',status:['pending']},
        {kind:'labs',date_from:'2026-02-30'},{kind:'labs',date_from:'2026-12-22',date_to:'2026-12-20'},
        {kind:'labs',limit:101}])await assert.rejects(feed(admin,invalid),{code:1004});
      const rx=await history('prescriptions',904,{history:'1'});
      assert.deepEqual(rx.items.map(r=>Number(r.prescription_id)).sort((a,b)=>a-b),native?[41]:[41,42]);
      assert.deepEqual((await history('prescriptions',902,{history:'1'})).items.map(r=>Number(r.prescription_id)),native?[]:[21]);
      assert.deepEqual(await history('prescriptions',904,{prescription_id:'42'}),{});
      assert.equal(Number((await history('prescriptions',904,{prescription_id:'41'})).prescription_id),41);
      const legacyCancelled=await history('prescriptions',902);
      if(native)assert.deepEqual(legacyCancelled,{});
      else assert.equal(Number(legacyCancelled.prescription_id),21);
      const labs=await history('lab-results',903);
      assert.equal(labs.length,1);
      assert.equal(labs[0].result_value,null);
      assert.deepEqual(await history('lab-results',906),[]);
      assert.deepEqual(await history('lab-results',902),[]);
      assert.deepEqual((await own(81)).map(r=>Number(r.medical_record_id)),[906,904,903,902,901,1]);
      if(native){
        // Older deployments may not expose a separate creation timestamp; do not substitute the clinical date.
        await db.exec(`alter table chidinhcanlamsang drop column thoi_diem_tao;
          insert into chitietchidinhcanlamsang(ma_chi_tiet,ma_chi_dinh,ma_can_lam_sang,trang_thai)
            values(42,102,'MO_PHONG','CHO_KET_QUA')`);
        const ids=(order,field='id')=>order.items.map(row=>Number(row[field]));
        assert.deepEqual(ids(await feed(patient,{kind:'labs',limit:2})),[103,42]);
        assert.deepEqual(ids(await feed(patient,{kind:'labs',limit:2,page:2})),[102,101]);
        assert.deepEqual(ids(await feed(patient,{kind:'labs',sort:'oldest'})),[101,42,102,103]);
        const grouped=await feed(patient,{kind:'labs',group:'request'});
        assert.deepEqual(ids(grouped,'lab_request_id'),[103,102,101]);
        assert.deepEqual(grouped.items[1].items.map(i=>Number(i.id)),[42,102]);
        assert.deepEqual((await history('lab-results',1)).map(row=>Number(row.id)),[42,102,101]);
      }

   });
 } finally {pool.query=original;await db.close();}
});
