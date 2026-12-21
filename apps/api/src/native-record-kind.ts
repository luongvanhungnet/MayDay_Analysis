import {Context, check, fail, one, sql, tx} from './core';
import {nativeRecord, setNativeClinician} from './native';

const tableFor = {
 CAP: {record:'benhanmaydaycap',visit:'phienkhamcap'},
 MAN: {record:'benhanmaydayman',visit:'phienkhamman'},
} as const;
type Classified = keyof typeof tableFor;
type RecordKind = Classified|'TUY_CHINH';
const isClassified = (kind:unknown):kind is Classified => kind==='CAP'||kind==='MAN';
const isKind = (kind:unknown):kind is RecordKind => kind==='TUY_CHINH'||isClassified(kind);

const incompatible = () => fail(1010,{record_type_conflict:'existing_clinical_data'});

export async function changeNativeRecordKind(c:Context, recordId:number) {
 const {actor,body}=c;
 check(actor.role==='doctor',1009);
 const target:unknown=body?.record_type, expected:unknown=body?.expected_record_type;
 check(isClassified(target)&&isKind(expected),1004);
 try {
  return await tx(async()=>{
   const record=await nativeRecord(actor,recordId,true);
   check(String(record.assigned_doctor_id)===String(actor.id),1009);
   check(record.trang_thai==='in_progress'&&record.ma_phien_kham!=null,1010);
   const prior:unknown=record.loai_benh_an;
   if(prior!==expected)fail(1010,{record_type_conflict:'stale_record'});
   if(prior===target)return {medical_record_id:recordId,record_type:target};

   // The composite visit FK ties a record's category to every linked encounter.
   // Do not retroactively reclassify previous visits or their clinical history.
   const visits=await sql('select ma_phien_kham,loai_benh_an from phienkham where ma_ho_so=$1 for update',[recordId]);
   if(visits.length!==1 || String(visits[0].ma_phien_kham)!==String(record.ma_phien_kham) || visits[0].loai_benh_an!==prior)
     fail(1010,{record_type_conflict:'visit_history'});
   const visitId=visits[0].ma_phien_kham;
   // Classified charts cannot retain ma_mau_ban_dau. Avoid dropping a
   // different initial template that cannot fit on the only encounter.
   if(record.ma_mau_ban_dau!=null&&record.ma_mau!=null&&String(record.ma_mau_ban_dau)!==String(record.ma_mau))
     incompatible();

   if(isClassified(prior)){
    const from=tableFor[prior];
    // Never delete chart-linked rows through a cascading/nulling reference.
    if(await one(`select 1 from pg_constraint where contype='f'
       and confrelid in ($1::regclass,$2::regclass) and confdeltype not in ('a','r') limit 1`,[from.record,from.visit]))incompatible();
    const recordSubtype=await one(`select jsonb_strip_nulls(to_jsonb(s)-array['ma_ho_so','loai_benh_an','thoi_diem_cap_nhat'])<>'{}'::jsonb as populated
      from ${from.record} s where ma_ho_so=$1 for update`,[recordId]);
    const visitSubtype=await one(`select jsonb_strip_nulls(to_jsonb(s)-array['ma_phien_kham','loai_benh_an'])<>'{}'::jsonb as populated
      from ${from.visit} s where ma_phien_kham=$1 for update`,[visitId]);
    if(recordSubtype?.populated||visitSubtype?.populated)incompatible();
   }
   await setNativeClinician(actor);
   // Keep IDs and the actual clinical template by keeping it on the visit.
   // The immediate composite FK sees both category changes together.
   const changed=await one(`with record_change as (
      update hosobenhan set loai_benh_an=$2,ma_mau_ban_dau=null where ma_ho_so=$1 returning ma_ho_so
     ), visit_change as (
      update phienkham set loai_benh_an=$2,ma_mau=coalesce(ma_mau,$4::bigint) where ma_phien_kham=$3 returning ma_phien_kham
     )
     select record_change.ma_ho_so,visit_change.ma_phien_kham from record_change cross join visit_change`,[recordId,target,visitId,record.ma_mau_ban_dau]);
   check(changed,1010);
   const to=tableFor[target];
   await sql(`insert into ${to.record}(ma_ho_so) values($1)`,[recordId]);
   await sql(`insert into ${to.visit}(ma_phien_kham) values($1)`,[visitId]);

   if(isClassified(prior)){
    // Only null-only shells are removed. Restrictive FKs protect dependent
    // clinical rows (UAS7, lesions and so on) and abort the entire transaction.
    const from=tableFor[prior];
    await sql(`delete from ${from.visit} where ma_phien_kham=$1`,[visitId]);
    await sql(`delete from ${from.record} where ma_ho_so=$1`,[recordId]);
   }
   return {medical_record_id:recordId,record_type:target};
  });
 } catch(e:unknown) {
  if(typeof e==='object'&&e!==null&&'code' in e&&(e.code==='23001'||e.code==='23503'||e.code==='23514'||e.code==='23505'))incompatible();
  throw e;
 }
}
