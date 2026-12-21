import {Actor, ApiError, Context, check, fail, configuredClinicBranch, id, one, required, sql, staffBranch, str, tx} from './core';
import {Logger} from '@nestjs/common';
import {nativeRecord, nativeRecordFrom} from './native';
import {nativeTemplateSections} from './native-template-studio';
import {createInitialDoctorEncounter} from './doctor-intake-encounter';
import {applyIntakeVisitType,hasIntakeVisitQuestion} from './native-intake-visit-type';

const log=new Logger('NativeIntake');
// Only the operation, SQL state and a schema label belong in runtime logs.
// Driver text and parameters can include clinical answers or personal data.
function rejectOnDatabaseValidation(e:unknown,stage:string,intakeIssue:string):never{
  const {code,constraint}=(e??{}) as {code?:string,constraint?:string};
  if(e instanceof ApiError || typeof code!=='string' ||
    !(code==='P0001'||(/^(22|23)[0-9A-Z]{3}$/.test(code)&&!['23503','23505'].includes(code))))throw e;
  const label=typeof constraint==='string'&&/^[A-Za-z0-9_]{1,80}$/.test(constraint)?constraint:'none';
  log.warn(`validation stage=${stage} sqlstate=${code} constraint=${label}`);
  fail(1004,{intake_issue:intakeIssue});
}

async function branchFor(actor:Actor,person:number) {
  if(actor.role!=='patient')return {branch:await staffBranch(actor.person),issue:'staff_branch_required'};
  const previous=await one(`select nv.ma_chi_nhanh as branch ${nativeRecordFrom}
    where h.ma_benh_nhan=$1 and h.trang_thai<>'cancelled' and nv.ma_chi_nhanh is not null
    order by encounter.ma_phien_kham desc limit 1`,[person]);
  if(previous?.branch!=null)return {branch:previous.branch};
  // No new chart has a persistent branch column. Staff scope uses this same
  // explicit default for unassigned first-visit charts; never pick a branch by ID order.
  const configured=configuredClinicBranch();
  if(configured==null)return {branch:null,issue:'clinic_default_not_configured'};
  const clinic=await one('select 1 from chinhanh where ma_chi_nhanh=$1 and trang_thai is true',[configured]);
  return clinic ? {branch:configured} : {branch:null,issue:'clinic_default_unavailable'};
}

function intakePhone(value:unknown) {
  if(typeof value!=='string'||!/^[+\d\s().-]+$/.test(value))return null;
  const compact=value.replace(/[\s().-]/g,'');
  const local=compact.replace(/^\+84(?=\d{9}$)/,'0');
  return /^\d+$/.test(local)?local:null;
}

async function patientFor(c:Context,payload:any){
  const {actor}=c;
  check(['patient','doctor','nurse'].includes(actor.role),1009);
  const accountId=actor.role==='patient'?actor.id:id(payload.patient_id);
  const p=await one(`select a.ma_nguoi as person,a.ma_tai_khoan as account,n.so_dien_thoai as phone from taikhoan a
    join benhnhan b on b.ma_benh_nhan=a.ma_nguoi join nguoi n using(ma_nguoi)
    where a.ma_tai_khoan=$1 and a.trang_thai_hoat_dong`,[accountId]);
  check(p,9992);
  if(actor.role!=='patient'){
    const branch=await staffBranch(actor.person);
    if(branch==null)fail(1009,{intake_conflict:'staff_branch_required'});
    const scopes=await sql(`select distinct coalesce(nv.ma_chi_nhanh,intake.ma_chi_nhanh,prior.ma_chi_nhanh) as branch ${nativeRecordFrom}
      where h.ma_benh_nhan=$1 and h.trang_thai<>'cancelled'`,[p.person]);
    const established=scopes.filter(s=>s.branch!=null);
    if(established.length&&!established.some(s=>String(s.branch)===String(branch)))fail(1009,{intake_conflict:'patient_outside_branch'});
    if(c.method==='POST'){
      const supplied=intakePhone(payload.patient_phone),registered=intakePhone(p.phone);
      if(!supplied||supplied!==registered)fail(1009,{intake_conflict:'patient_phone_mismatch'});
    }
  }
  return p;
}

export async function nativeIntake(c:Context){
  const {method,body,query,actor}=c;
  const patient=await patientFor(c,method==='GET'?query:body);
  if(method==='GET'){
    if(query.template_code!=null){
      const template=await one(`select ma_mau as id,ma_code as code,ten_mau as name from maubieu
        where ma_code=$1 and loai_mau='BENH_AN' and trang_thai='DANG_DUNG' and pham_vi_chia_se='CONG_KHAI'`,
        [str(query.template_code,50)]);
      check(template,9992);
      c.res.set('Cache-Control','private, no-store');
      return {...template,sections:await nativeTemplateSections(template.id)};
    }
    const [screening,templates,access]=await Promise.all([
      one('select fn_bo_cau_hoi_phan_loai() as form'),
      sql(`select ma_code as code,ten_mau as name from maubieu where loai_mau='BENH_AN'
        and trang_thai='DANG_DUNG' and pham_vi_chia_se='CONG_KHAI'
        order by (to_jsonb(maubieu)->>'thoi_diem_tao')::timestamptz desc nulls last,ma_mau desc`),
      branchFor(actor,patient.person),
    ]);
    const configuredCode=process.env.MAYDAY_INTAKE_DEFAULT_TEMPLATE_CODE?.trim();
    const defaultCode=configuredCode && templates.some(t=>t.code===configuredCode) ? configuredCode : null;
    return {templates,default_template_code:defaultCode,screening:screening.form,can_submit:access.branch!=null,visit_type_configured:hasIntakeVisitQuestion(screening.form),
      ...(access.branch==null?{intake_conflict:access.issue}:{})};
  }
  check(method==='POST',9992);
  check(body.accept_and_edit==null||typeof body.accept_and_edit==='boolean',1003);
  const acceptAndEdit=body.accept_and_edit===true;
  if(acceptAndEdit)check(actor.role==='doctor',1009);
  const kind=actor.role==='doctor'?(body.record_type??'TUY_CHINH'):'TUY_CHINH';
  check(kind==='CAP'||kind==='MAN'||kind==='TUY_CHINH');
  // Live native CAP/MAN encounters reject this linkage. Until the deployed
  // constraints are confirmed, neither discard a selected template nor
  // silently substitute a different record kind. The client offers both
  // known-good alternatives as explicit choices.
  if(acceptAndEdit&&kind!=='TUY_CHINH')
    fail(1004,{intake_issue:'classified_quick_template_unsupported'});
  const usesTemplate=kind==='TUY_CHINH'||acceptAndEdit;
  required(body,'screening_version','screening_answers',...(usesTemplate?['template_id']:[]),...(acceptAndEdit?['template_version']:[]));
  const code=usesTemplate?str(body.template_id,50):null,version=id(body.screening_version);
  const answers=body.screening_answers;
  check(answers&&typeof answers==='object'&&!Array.isArray(answers),1003);
  if(Object.keys(answers).length>200)fail(1004,{intake_issue:'too_many_answers'});
  return tx(async()=>{
    const access=await branchFor(actor,patient.person);
    if(access.branch==null)fail(1009,{intake_conflict:access.issue});
    // Serialise requests from the same patient so a retry cannot create a second pending intake.
    await one('select ma_tai_khoan from taikhoan where ma_tai_khoan=$1 for update',[patient.account]);
    const pending=await one(`select h.ma_ho_so from hosobenhan h join phieutraloi f using(ma_ho_so)
      where h.ma_benh_nhan=$1 and h.trang_thai='pending' and f.loai_mau='PHAN_LOAI'
      order by h.ma_ho_so desc limit 1`,[patient.person]);
    if(pending){
      // The conflict can prevent a duplicate even if the existing record is
      // outside the caller's branch. Don't disclose a link in that case.
      let recordId:number|undefined;
      try{recordId=(await nativeRecord(actor,pending.ma_ho_so)).ma_ho_so;}
      catch(e){if(!(e instanceof ApiError)||![1009,9992].includes(e.code))throw e;}
      fail(1010,{intake_conflict:'pending_intake',...(recordId!=null?{existing_medical_record_id:recordId}:{})});
    }
    const template=code==null?null:await one(`select ma_mau from maubieu where ma_code=$1 and loai_mau='BENH_AN'
      and trang_thai='DANG_DUNG' and pham_vi_chia_se='CONG_KHAI' for share`,[code]);
    check(code==null||template,9992);
    if(body.template_version!=null && (!template || String(template.ma_mau)!==String(id(body.template_version))))
      fail(1010,{intake_conflict:'template_changed'});
    if(acceptAndEdit){
      if(!await one('select 1 from cauhoi where ma_mau=$1 limit 1',[template.ma_mau]))
        fail(1004,{intake_issue:'empty_clinical_template'});
      // This fast path leaves no pending record, so the existing pending guard
      // alone cannot catch a repeated request after an uncertain network result.
      const existing=await one(`select h.ma_ho_so from hosobenhan h
        join phienkham p on p.ma_ho_so=h.ma_ho_so
        where h.ma_benh_nhan=$1 and h.trang_thai='in_progress' and h.loai_benh_an=$2
          and p.ma_mau=$3 and p.ma_bac_si=$4
          and not exists (select 1 from phienkham newer where newer.ma_ho_so=h.ma_ho_so and newer.lan_kham_thu>p.lan_kham_thu)
        order by h.ma_ho_so desc limit 1`,[patient.person,kind,template.ma_mau,actor.person]);
      if(existing)fail(1010,{intake_conflict:'active_match',existing_medical_record_id:existing.ma_ho_so});
    }
    const form=(await one('select fn_bo_cau_hoi_phan_loai() as form')).form;
    if(!form||form.ma_mau!==version)fail(1010,{intake_conflict:'screening_changed'});
    const intakeVisit=applyIntakeVisitType(form,answers,body.visit_type,acceptAndEdit);
    if(Object.keys(intakeVisit.answers).length>200)fail(1004,{intake_issue:'too_many_answers'});
    // ck_hoso_mau_ban_dau reserves the initial chart template for TUY_CHINH.
    const initialTemplate=kind==='TUY_CHINH'?template?.ma_mau??null:null;
    const record=await one(`insert into hosobenhan(ma_benh_nhan,loai_benh_an,trang_thai,ma_mau_ban_dau)
      values($1,$2,'pending',$3) returning ma_ho_so`,[patient.person,kind,initialTemplate])
      .catch(e=>rejectOnDatabaseValidation(e,'record_insert','record_configuration_rejected'));
    try{
      if(kind==='CAP')await sql('insert into benhanmaydaycap(ma_ho_so) values($1)',[record.ma_ho_so]);
      if(kind==='MAN')await sql('insert into benhanmaydayman(ma_ho_so) values($1)',[record.ma_ho_so]);
    }catch(e){rejectOnDatabaseValidation(e,'record_subtype','record_configuration_rejected');}
    const formRow=await one(`insert into phieutraloi(ma_mau,ma_benh_nhan,ma_ho_so,ma_nguoi_tra_loi)
      values($1,$2,$3,$4) returning ma_phieu`,[version,patient.person,record.ma_ho_so,actor.person])
      .catch(e=>rejectOnDatabaseValidation(e,'screening_create','screening_answers_rejected'));
    // Intake captures responses for the clinician. Native classification results require an approved ruleset.
    try{await sql('select fn_luu_cau_tra_loi($1,$2::jsonb)',[formRow.ma_phieu,JSON.stringify(intakeVisit.answers)]);}
    catch(e){rejectOnDatabaseValidation(e,'screening_save','screening_answers_rejected');}
    try{
      const checked=await one('select fn_kiem_tra_cau_bat_buoc($1) as valid',[formRow.ma_phieu]);
      if(checked?.valid===false)fail(1004,{intake_issue:'screening_required'});
    }catch(e){rejectOnDatabaseValidation(e,'screening_required','screening_required');}
    if(acceptAndEdit){
      await createInitialDoctorEncounter(actor,record.ma_ho_so,kind,template.ma_mau,intakeVisit.visitType,
        (e,stage)=>rejectOnDatabaseValidation(e,stage,'encounter_start_rejected'));
    }
    return {medical_record_id:record.ma_ho_so,status:acceptAndEdit?'in_progress':'pending'};
  });
}
