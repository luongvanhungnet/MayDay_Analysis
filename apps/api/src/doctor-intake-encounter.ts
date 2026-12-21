import {Actor, check, one, sql} from './core';
import {setNativeClinician} from './native';

type ClinicalKind = 'CAP'|'MAN'|'TUY_CHINH';
type EncounterStage='encounter_actor'|'encounter_insert'|'encounter_subtype'|'encounter_activate';
export async function createInitialDoctorEncounter(actor:Actor, recordId:number, kind:ClinicalKind, templateId:number,
 encounterVisitType:'KHAM_LAN_DAU'|'DA_TUNG_KHAM'|null, onError:(error:unknown,stage:EncounterStage)=>never) {
 const run=<T>(stage:EncounterStage,work:()=>Promise<T>)=>Promise.resolve().then(work).catch(e=>onError(e,stage));
 await run('encounter_actor',()=>setNativeClinician(actor));
 const visit=await run('encounter_insert',()=>one(`insert into phienkham(ma_ho_so,ma_bac_si,ma_phong_kham,loai_benh_an,ngay_kham,lan_kham_thu,ma_mau,loai_phien_kham)
   select $1,$2,n.ma_phong_kham,$3,current_date,1,$4,$5 from nhanvien n where n.ma_nhan_vien=$2 returning ma_phien_kham`,
   [recordId,actor.person,kind,templateId,encounterVisitType]));
 check(visit,1009);
 if(kind==='CAP')await run('encounter_subtype',()=>sql('insert into phienkhamcap(ma_phien_kham) values($1)',[visit.ma_phien_kham]));
 if(kind==='MAN')await run('encounter_subtype',()=>sql('insert into phienkhamman(ma_phien_kham) values($1)',[visit.ma_phien_kham]));
 await run('encounter_activate',()=>sql(`update hosobenhan set trang_thai='in_progress',thoi_diem_kham_lan_dau=coalesce(thoi_diem_kham_lan_dau,now())
   where ma_ho_so=$1`,[recordId]));
}
