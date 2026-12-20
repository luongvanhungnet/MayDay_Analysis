import {assertRecordScope, one, sql} from './core'

const event='uas7_updated';
const title='Nhật ký UAS7 đã cập nhật';
const body='Mở hồ sơ được phân công để xem nhật ký.';

// Called only after a patient's new diary row is written, before that same
// transaction commits. Look up the assigned account rather than a client recipient.
export async function notifyDoctorOfUas7(nativeRecord:boolean,record:any,scoreDate:string){
 if(record.assigned_doctor_id==null)return;
 const doctor=await one(`
   select a.ma_tai_khoan,a.ma_nguoi,a.ma_vai_tro,nv.ma_chi_nhanh
   from taikhoan a join vaitro v using(ma_vai_tro)
   left join nhanvien nv on nv.ma_nhan_vien=a.ma_nguoi
   where a.ma_tai_khoan=$1 and a.trang_thai_hoat_dong
     and to_jsonb(a)->>'deleted_at' is null and v.ten_vai_tro in ('bac_si','doctor')`,[record.assigned_doctor_id]);
 if(!doctor)return;
 if(nativeRecord){
  if(record.branch_id==null||Number(doctor.ma_chi_nhanh)!==Number(record.branch_id))return;
 }else{
  try{
   await assertRecordScope({id:doctor.ma_tai_khoan,person:doctor.ma_nguoi,role:'doctor',roleId:doctor.ma_vai_tro,sid:0},record);
  }catch(e:any){if(e?.code===1009)return;throw e;}
 }
 const data={medical_record_id:record.ma_ho_so,event,tab:'uas7',score_date:scoreDate};
 // Match the inbox reader's preference when both schemas coexist. Some
 // native dumps lack these tables or an appropriate registered type; that
 // must not prevent the patient from saving a diary entry.
 const inbox=await one(`select to_regclass('notifications') is not null as compatible,
   to_regclass('thongbao') is not null and to_regclass('danhmucloaithongbao') is not null as native`);
 if(inbox.compatible){
  await sql('insert into notifications(user_id,type,title,body,data) values($1,$2,$3,$4,$5)',
   [doctor.ma_tai_khoan,event,title,body,data]);
 }else if(inbox.native){
  await sql(`insert into thongbao(ma_tai_khoan,ma_loai_thong_bao,tieu_de,noi_dung,du_lieu)
   select $1,ma_loai_thong_bao,$2,$3,$4 from danhmucloaithongbao
   where upper(ma_loai_thong_bao::text)=any($5::text[])
   order by array_position($5::text[],upper(ma_loai_thong_bao::text)) limit 1`,
   [doctor.ma_tai_khoan,title,body,data,['UAS7_UPDATED','UAS7_CAP_NHAT','NHAT_KY_UAS7','NHAT_KY_UAS','UAS7','HE_THONG','THONG_BAO_HE_THONG','SYSTEM']]);
 }
}
