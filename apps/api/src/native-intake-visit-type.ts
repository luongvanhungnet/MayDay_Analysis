import {check,fail,one} from './core';

const questionCode='LOAI_LUOT_KHAM';
const visitTypes=['KHAM_LAN_DAU','DA_TUNG_KHAM'] as const;
export type IntakeVisitType=typeof visitTypes[number];

function isVisitType(value:unknown):value is IntakeVisitType {
  return visitTypes.some(code=>code===value);
}

/** A deliberately configured native intake question, never a guessed legacy field. */
export function hasIntakeVisitQuestion(form:any):boolean {
  const sections=Array.isArray(form?.phan)?form.phan:[];
  const matches=sections
    .flatMap((section:any)=>Array.isArray(section?.cau_hoi)?section.cau_hoi:[])
    .filter((q:any)=>q?.ma_code===questionCode);
  if(matches.length!==1)return false;
  const q=matches[0];
  const options=Array.isArray(q.lua_chon)?q.lua_chon:[];
  return q.loai==='CHON_MOT' && !q.dieu_kien_hien_thi && q.ma_cau_hoi_cha==null
    && options.length===visitTypes.length && visitTypes.every(code=>options.some((o:any)=>o?.ma_code===code));
}

/** Save pending choices as this specific PHAN_LOAI answer, not dummy encounter data. */
export function applyIntakeVisitType(form:any,answers:Record<string,unknown>,value:unknown,canWriteEncounter=false) {
  const configured=hasIntakeVisitQuestion(form);
  if(value==null){
    const legacy=configured?answers[questionCode]:null;
    if(legacy!=null)check(isVisitType(legacy));
    return {answers,visitType:isVisitType(legacy)?legacy:null};
  }
  check(isVisitType(value));
  if(!configured){
    if(canWriteEncounter)return {answers,visitType:value};
    fail(1004,{visit_type_unconfigured:true});
  }
  if(Object.hasOwn(answers,questionCode))check(answers[questionCode]===value);
  return {answers:{...answers,[questionCode]:value},visitType:value};
}

export function nativeIntakeVisitTypeSql(ref:'h.ma_ho_so'|'$1') {
  return `(select choice.ma_code from phieutraloi f
    join cautraloi a on a.ma_phieu=f.ma_phieu
    join cauhoi q on q.ma_cau_hoi=a.ma_cau_hoi and q.ma_mau=f.ma_mau
    join luachon choice on choice.ma_lua_chon=a.ma_lua_chon and choice.ma_cau_hoi=q.ma_cau_hoi
    where f.ma_ho_so=${ref} and f.loai_mau='PHAN_LOAI'
      and q.ma_code='LOAI_LUOT_KHAM' and q.loai_cau_hoi='CHON_MOT'
      and choice.ma_code in ('KHAM_LAN_DAU','DA_TUNG_KHAM')
    order by f.ma_phieu desc,a.ma_cau_tra_loi desc limit 1)`;
}

export async function readNativeIntakeVisitType(recordId:number):Promise<IntakeVisitType|null> {
  const row=await one(`select ${nativeIntakeVisitTypeSql('$1')} as visit_type`,[recordId]);
  return isVisitType(row?.visit_type)?row.visit_type:null;
}
