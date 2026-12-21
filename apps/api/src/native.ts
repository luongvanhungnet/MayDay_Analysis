import {Actor, check, configuredClinicBranch, hasColumn, one, sql, staffBranch} from './core';

export function usesNativeRecords() {
  return hasColumn('hosobenhan','created_at').then(present=>!present);
}

export const nativeRecordFrom=`from hosobenhan h
 join taikhoan a on a.ma_nguoi=h.ma_benh_nhan
 join nguoi n on n.ma_nguoi=a.ma_nguoi
 left join lateral (
   select p.ma_phien_kham,p.ma_bac_si,p.ma_mau,p.dan_do,p.ngay_kham,p.lan_kham_thu,
    p.ngay_hen_tai_kham,p.loai_phien_kham
   from phienkham p where p.ma_ho_so=h.ma_ho_so
   order by p.lan_kham_thu desc,p.ma_phien_kham desc limit 1
 ) encounter on true
 left join maubieu m on m.ma_mau=coalesce(encounter.ma_mau,h.ma_mau_ban_dau)
 left join nhanvien nv on nv.ma_nhan_vien=encounter.ma_bac_si
 left join lateral (
   select staff.ma_chi_nhanh from phieutraloi f join nhanvien staff on staff.ma_nhan_vien=f.ma_nguoi_tra_loi
   where f.ma_ho_so=h.ma_ho_so and f.loai_mau='PHAN_LOAI'
   order by f.ma_phieu limit 1
 ) intake on h.trang_thai='pending'
 left join lateral (
   select staff.ma_chi_nhanh from hosobenhan previous
   join phienkham p on p.ma_ho_so=previous.ma_ho_so join nhanvien staff on staff.ma_nhan_vien=p.ma_bac_si
   where previous.ma_benh_nhan=h.ma_benh_nhan and previous.trang_thai<>'cancelled'
   order by p.ngay_kham desc,p.ma_phien_kham desc limit 1
 ) prior on h.trang_thai='pending' and intake.ma_chi_nhanh is null
 left join taikhoan doctor on doctor.ma_nguoi=encounter.ma_bac_si`;

export async function nativeRecord(actor:Actor,id:number,write=false) {
  const record=await one(`select h.ma_ho_so,h.ma_benh_nhan,h.loai_benh_an,h.trang_thai,h.ma_mau_ban_dau,
    a.ma_tai_khoan as owner,coalesce(nv.ma_chi_nhanh,intake.ma_chi_nhanh,prior.ma_chi_nhanh) as branch_id,doctor.ma_tai_khoan as assigned_doctor_id,
    encounter.ma_phien_kham,encounter.ma_mau,encounter.ma_bac_si as assigned_doctor_person_id ${nativeRecordFrom}
    where h.ma_ho_so=$1${write?' for update of h':''}`,[id]);
  check(record,9992);
  if(actor.role==='patient')check(actor.id===record.owner,1009);
  else if(actor.role!=='admin'){
    check(actor.role==='doctor'||actor.role==='nurse',1009);
    const branch=record.branch_id??(record.trang_thai==='pending'?configuredClinicBranch():null);
    check(branch!=null&&branch===await staffBranch(actor.person),1009);
  }
  return record;
}

export async function setNativeClinician(actor:Actor) {
  check(actor.role==='doctor',1009);
  await sql("select set_config('mayday.ma_nguoi',$1,true)",[String(actor.person)]);
}

export async function nativePatientAccess(actor:Actor, patientUserId:number) {
  if(actor.role==='admin'||actor.id===patientUserId)return;
  check(actor.role==='doctor'||actor.role==='nurse',1009);
  const branch=await staffBranch(actor.person);
  check(branch!=null,1009);
  check(await one(`select 1 ${nativeRecordFrom}
    where a.ma_tai_khoan=$1 and h.trang_thai<>'cancelled'
      and coalesce(nv.ma_chi_nhanh,intake.ma_chi_nhanh,prior.ma_chi_nhanh,case when h.trang_thai='pending' then $3::bigint end)=$2 limit 1`,
    [patientUserId,branch,configuredClinicBranch()]),1009);
}
