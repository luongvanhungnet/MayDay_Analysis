import {readCareFeed} from './care-feed'
import {changeNativeRecordKind} from './native-record-kind'
import {Context,check,fail,hasColumn,id,int,one,required,sql,str,tx,withIdempotency,assertRecordScope,assertPatientScope,configuredClinicBranch,staffBranch} from './core'
import {nativeRecord, nativeRecordFrom, setNativeClinician, usesNativeRecords} from './native'
import {searchSql,searchText} from './search'
import {nativeUpdatedAt} from './record-timeline'
import {nativeIntake} from './native-intake'
import {nativeTemplateSections} from './native-template-studio'
import {nativeIntakeVisitTypeSql,readNativeIntakeVisitType} from './native-intake-visit-type'

const demographicColumns=`extract(year from n.ngay_sinh)::int as patient_year_of_birth,
 extract(year from age((now() at time zone 'Asia/Ho_Chi_Minh')::date,n.ngay_sinh))::int as patient_age,
 case n.gioi_tinh when 'Nam' then 'male' when 'Nu' then 'female' when 'Khac' then 'other' end as patient_gender`;
async function getPatientProfile(uid:number) {
 return one(`select n.ngay_sinh::text as date_of_birth,n.so_dien_thoai as phone,
   n.dia_chi_so_nha_thon_pho as hamlet_address,n.dia_chi_xa_phuong as commune_address,n.dia_chi_tinh_tp as city_address,
   b.ma_his as his_code,coalesce(to_jsonb(b)->>'api_career',b.nghe_nghiep) as career,b.dan_toc as ethnicity,
   to_jsonb(b)->>'work_place' as work_place,b.bhyt_so_the as health_insurance_number,
   b.bhyt_gia_tri_den::text as health_insurance_valid_until,b.nguoi_nha_ho_ten_dia_chi as next_of_kin,
   b.nguoi_nha_so_dien_thoai as next_of_kin_phone
   from taikhoan a join nguoi n using(ma_nguoi) join benhnhan b on b.ma_benh_nhan=n.ma_nguoi
   where a.ma_tai_khoan=$1`,[uid]);
}

const recordBase=(extraColumns='')=>`select h.ma_ho_so as medical_record_id, a.ma_tai_khoan as patient_id,n.ho_ten as patient_name,
 clinician.ho_ten as assigned_doctor_name,
 to_jsonb(n)->>'duong_dan_anh_dai_dien' as patient_avatar_url,
 ${demographicColumns},
 h.template_id,to_jsonb(h)->'template_snapshot'->>'name' as template_name,h.trang_thai as status,h.assigned_doctor_id,h.created_by,h.created_at,h.updated_at,h.instructions,h.completed_at${extraColumns}
 from hosobenhan h join taikhoan a on a.ma_nguoi=h.ma_benh_nhan join nguoi n using(ma_nguoi)
 left join taikhoan assigned on assigned.ma_tai_khoan=h.assigned_doctor_id
 left join nguoi clinician on clinician.ma_nguoi=assigned.ma_nguoi
 where h.deleted_at is null and a.deleted_at is null`
const base=recordBase();
// A migrated chart's created_at can be the migration time: it must never be
// presented as the time an intake was sent. Older schemas may have no intake log.
const intakeSentSql=`select min(f.thoi_diem_nop) as submitted_at from phieutraloi f
 where f.ma_ho_so=h.ma_ho_so and f.loai_mau='PHAN_LOAI'`;
async function compatibleListBase(){
 const hasSubmission=await hasColumn('phieutraloi','thoi_diem_nop');
 return recordBase(`,${hasSubmission?'('+intakeSentSql+')':'null::timestamptz'} as intake_submitted_at`);
}
const ordered=' order by h.created_at desc nulls last,h.ma_ho_so desc'
const open=(r:any)=>!['cancelled','completed'].includes(r.status)
function object(v:any) { return !!v && typeof v==='object'&&!Array.isArray(v) }

async function patient(uid:number,roleError=9992){
 const a=await one(`select ma_nguoi,ten_vai_tro from taikhoan join vaitro using(ma_vai_tro) where ma_tai_khoan=$1 and deleted_at is null`,[uid])
 check(a,9992)
 check(a.ten_vai_tro==='benh_nhan',roleError)
 return a.ma_nguoi
}

async function screening(c:Context){
 const rules=await sql(`select r.id,r.conditions,r.template_id,t.name as template_name from classification_rules r
 join templates t on t.code_template=r.template_id where t.is_active='1' order by r.id`)
 const ids=[...new Set(rules.flatMap(r=>r.conditions.map((v:any)=>v.question_id)))]
 const questions=await sql(`select q.question_id,q.question_text,q.type_question,
 (select json_agg(o order by o."order",o.id) from question_options o where o.question_id=q.question_id) options
 from questions q where q.question_id=any($1::text[]) order by q."order",q.question_id`,[ids])
 if(c.method==='GET')return questions
 const {answers}=c.body
 required(c.body,'answers')
 check(Array.isArray(answers),1003)
 check(answers.length,1002)
 check(answers.length<=50)
 const submitted=new Map<string,string>()
 for(const ans of answers){
   check(object(ans),1003)
   required(ans,'question_id','option_value')
   check(typeof ans.question_id==='string'&&typeof ans.option_value==='string',1003)
   check(!submitted.has(ans.question_id))
   check(questions.some(q=>q.question_id===ans.question_id&&q.options?.some((o:any)=>o.option_value===ans.option_value)),9992)
   submitted.set(ans.question_id,ans.option_value)
 }
 check(submitted.size===ids.length,1002)
 const rule=rules.find(r=>r.conditions.every((v:any)=>submitted.get(v.question_id)===v.option_value))
 check(rule,9992)
 return {template_id:rule.template_id,template_name:rule.template_name}
}

async function storeAnswers(c:Context,recordId:number,template:string,answers:any){
 check(answers!=null,1002)
 check(Array.isArray(answers),1003)
 check(answers.length,1002)
 check(answers.length<=200)
 const ids=new Set<string>()
 for(const a of answers){
  check(object(a),1003)
  required(a,'question_id')
  check(typeof a.question_id==='string',1003)
  check(a.question_option_id!=null||a.answer_text!=null||a.answer_value!=null,1002)
  if(a.question_option_id!=null)int(a.question_option_id)
  if(a.answer_text!=null)str(a.answer_text,2000)
  if(a.answer_value!=null)check(object(a.answer_value),1003)
  check(!ids.has(a.question_id))
  ids.add(a.question_id)
 }
 const fields=await sql(`select q.question_id,o.id from questions q join template_sections s using(section_id)
 left join question_options o using(question_id) where s.template_id=$1 and q.question_id=any($2::text[])`,[template,[...ids]])
 for(const a of answers)check(fields.some(f=>f.question_id===a.question_id&&(a.question_option_id==null||f.id===a.question_option_id)),9992)
 await sql(`insert into answers(medical_record_id,question_id,question_option_id,answer_text,answer_value,answered_by)
 select $1,x.question_id,x.question_option_id,x.answer_text,x.answer_value,$2 from jsonb_to_recordset($3::jsonb)
 x(question_id text,question_option_id bigint,answer_text text,answer_value jsonb)
 on conflict(medical_record_id,question_id) do update set
 question_option_id=excluded.question_option_id,answer_text=excluded.answer_text,answer_value=excluded.answer_value,
 answered_by=excluded.answered_by,updated_at=now()`,[recordId,c.actor.id,JSON.stringify(answers)])
 return {count:answers.length}
}

async function createRecord(c:Context){
 const {actor:a,body:b}=c
 check(['patient','doctor','nurse'].includes(a.role),1009)
 required(b,'template_id')
 check(typeof b.template_id==='string',1003)
 check(/^[a-zA-Z0-9_-]+$/.test(b.template_id))
 if(b.patient_id!=null)int(b.patient_id)
 if(a.role!=='patient'){
  required(b,'patient_id')
  await assertPatientScope(a,b.patient_id)
 }
 const person=await patient(a.role==='patient'?a.id:b.patient_id,1004)
 const template=await one(`select * from templates where code_template=$1 and is_active='1' for share`,[b.template_id])
 check(template,9992)
 // Clinical type comes from the configured template, never a symptom heuristic.
 check(['MAN','CAP'].includes(template.record_type))
 const sections=await sql(`select s.*,(select json_agg(x order by x."order",x.question_id) from
 (select q.*,(select json_agg(o order by o."order",o.id) from question_options o where o.question_id=q.question_id) options
 from questions q where q.section_id=s.section_id) x) questions
 from template_sections s where template_id=$1 order by s."order",s.section_id`,[b.template_id])
 const doctor=a.role==='doctor'?a.id:null
 const r=await one(`insert into hosobenhan(ma_benh_nhan,loai_benh_an,trang_thai,created_by,assigned_doctor_id,template_id,template_snapshot)
 values($1,$2,$3,$4,$5,$6,$7) returning ma_ho_so medical_record_id,trang_thai status`,
 [person,template.record_type,doctor?'in_progress':'pending',a.id,doctor,b.template_id,JSON.stringify({...template,sections})])
 await sql(template.record_type==='MAN'?'insert into benhanmaydayman(ma_ho_so) values($1)':'insert into benhanmaydaycap(ma_ho_so) values($1)',[r.medical_record_id])
 if(b.answers!==undefined)await storeAnswers(c,r.medical_record_id,b.template_id,b.answers)
 return r
}

function recordSearchFilter(query:Context['query'], params:any[]) {
 if (query.keyword==null) return '';
 check(typeof query.keyword==='string'&&query.keyword.length<=100);
 const raw=query.keyword.trim();
 if(!raw) return '';
 const keyword=searchText(raw);
 params.push(keyword);
 const q='$'+params.length+'::text';
 const recordCode=`('hs-'||medical_record_id::text)`;
 return ` and (strpos(${searchSql('patient_name')},${q})>0
  or strpos(${searchSql('assigned_doctor_name')},${q})>0
  or strpos(${searchSql('template_id::text')},${q})>0
  or (${q} ~ '^[0-9]+$' and (patient_id::text=${q} or medical_record_id::text=${q}))
  or (${q} ~ '^hs-[0-9]+$' and (strpos(${recordCode},${q})=1
      or ltrim(substr(${q},4),'0')=medical_record_id::text)))`;
}

// Queue dates are civil days at the clinic, not the API server's timezone.
function recordSubmissionFilter(query:Context['query'],params:any[]){
 const day=(value:unknown)=>{
  if(value==null)return null;
  check(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!value.startsWith('0000'));
  const d=new Date(value+'T00:00:00Z');
  check(Number.isFinite(+d)&&d.toISOString().slice(0,10)===value);
  return value;
 };
 const from=day(query.submitted_from),to=day(query.submitted_to);
 check(!from||!to||from<=to);
 let filter='';
 if(from)filter+=` and intake_submitted_at >= ($${params.push(from)}::date::timestamp at time zone 'Asia/Ho_Chi_Minh')`;
 if(to)filter+=` and intake_submitted_at < (($${params.push(to)}::date+1)::timestamp at time zone 'Asia/Ho_Chi_Minh')`;
 return filter;
}

// Choose from fixed clauses only; ordering must apply to the complete scoped result.
function recordListOrder(sort:Context['query']['sort'],native=false){
 check(sort===undefined||sort==='newest'||sort==='oldest');
 const direction=sort==='oldest'?'asc':'desc';
 // The native chart has no creation timestamp. ma_ho_so is generated by
 // identity; submission and first-visit timestamps are not insertion dates.
 return (native?'':`created_at ${direction} nulls last, `)+`medical_record_id ${direction}`;
}

async function listRecords(c:Context){
 const {query:q,actor:a}=c
 check(['doctor','admin','nurse'].includes(a.role),1009)
 const page=id(q.page??1),limit=id(q.limit??20)
 const order=recordListOrder(q.sort);
 check(limit<=100)
 if(q.status!==undefined)check(['draft','pending','in_progress','completed','cancelled'].includes(q.status))
 const params:any[]=[q.patient_id===undefined?null:id(q.patient_id),q.status??null]
 let filtered=(await compatibleListBase())+` and ($1::bigint is null or a.ma_tai_khoan=$1) and
 (case when $2::text is null then h.trang_thai<>'cancelled' else h.trang_thai=$2 end)`
 if(a.role==='doctor'||a.role==='nurse'){
  const actorBr=await staffBranch(a.person)
  const defaultBranch=configuredClinicBranch()
  params.push(defaultBranch,actorBr)
  filtered+=` and (coalesce(
   (select nv.ma_chi_nhanh from taikhoan td join nhanvien nv on nv.ma_nhan_vien=td.ma_nguoi where td.ma_tai_khoan=h.assigned_doctor_id),
   (select nv.ma_chi_nhanh from taikhoan tc join nhanvien nv on nv.ma_nhan_vien=tc.ma_nguoi where tc.ma_tai_khoan=h.created_by),
   $3::bigint
  ) is null or ($4::bigint is not null and coalesce(
   (select nv.ma_chi_nhanh from taikhoan td join nhanvien nv on nv.ma_nhan_vien=td.ma_nguoi where td.ma_tai_khoan=h.assigned_doctor_id),
   (select nv.ma_chi_nhanh from taikhoan tc join nhanvien nv on nv.ma_nhan_vien=tc.ma_nguoi where tc.ma_tai_khoan=h.created_by),
   $3::bigint
  )=$4::bigint))`
 }
 const matching='select * from ('+filtered+') scoped where true'+recordSearchFilter(q,params)+recordSubmissionFilter(q,params);
 const {total}=await one('select count(*) as total from ('+matching+') records',params)
 const limitIdx=params.length+1, offsetIdx=params.length+2
 const items=await sql(matching+` order by ${order} limit $${limitIdx} offset $${offsetIdx}`,[...params,limit,(page-1)*limit])
 return {items,total,page,limit,...(q.submitted_from||q.submitted_to?{submitted_range_applied:true}:{}),...(q.sort?{sort_applied:q.sort}:{})}
}

const nativeRecords=(withTimeline=false)=>`select h.ma_ho_so as medical_record_id,a.ma_tai_khoan as patient_id,
 n.ho_ten as patient_name,${demographicColumns},m.ma_code as template_id,to_jsonb(m)->>'ten_mau' as template_name,h.trang_thai as status,h.loai_benh_an as record_type,
 clinician.ho_ten as assigned_doctor_name,encounter.ma_bac_si is not null as has_assigned_doctor,
 to_jsonb(n)->>'duong_dan_anh_dai_dien' as patient_avatar_url,
 doctor.ma_tai_khoan as assigned_doctor_id,null::bigint as created_by,
 coalesce(submission.submitted_at,h.thoi_diem_kham_lan_dau) as created_at,${withTimeline?nativeUpdatedAt:"null::timestamptz"} as updated_at,
 submission.submitted_at as intake_submitted_at,
 encounter.ngay_kham::text as exam_date,encounter.lan_kham_thu as visit_number,
 encounter.ngay_hen_tai_kham::text as follow_up_date,
 case when encounter.lan_kham_thu is null or encounter.lan_kham_thu=1
   then coalesce(encounter.loai_phien_kham,${nativeIntakeVisitTypeSql('h.ma_ho_so')})
   else encounter.loai_phien_kham end as visit_type,
 case when encounter.lan_kham_thu=1 then h.thoi_diem_kham_lan_dau end as exam_started_at,
 encounter.dan_do as instructions,null::timestamptz as completed_at,
 coalesce(nv.ma_chi_nhanh,intake.ma_chi_nhanh,prior.ma_chi_nhanh) as branch_id
 ${nativeRecordFrom}
 left join nguoi clinician on clinician.ma_nguoi=encounter.ma_bac_si
 left join lateral (${intakeSentSql}) submission on true`;

async function readNativeRecords({actor,parts:[,key,action],query,res}:Context){
 const staff=actor.role==='doctor'||actor.role==='nurse';
 const branch=staff?await staffBranch(actor.person):null;
 const intakeBranch=configuredClinicBranch();
 const visible=(row:any)=>actor.role==='admin'||(staff?branch!==null&&branch===(row.branch_id??(row.status==='pending'?intakeBranch:null)):actor.id===row.patient_id);
 const withoutBranch=({branch_id,...row}:any)=>row;
 if(key==='all'&&!action){
  check(actor.role!=='patient',1009);
  const page=id(query.page??1),limit=id(query.limit??20);check(limit<=100);
  const order=recordListOrder(query.sort,true);
  if(query.status!==undefined)check(['draft','pending','in_progress','completed','cancelled'].includes(query.status));
  const params=[query.patient_id===undefined?null:id(query.patient_id),query.status??null,staff,branch,intakeBranch];
  let filtered=`select * from (${nativeRecords()}) records where ($1::bigint is null or patient_id=$1)
    and (case when $2::text is null then status<>'cancelled' else status=$2 end)
    and (not $3::boolean or coalesce(branch_id,case when status='pending' then $5::bigint end)=$4::bigint)`;
  filtered+=recordSearchFilter(query,params)+recordSubmissionFilter(query,params);
  const {total}=await one(`select count(*) as total from (${filtered}) counted`,params);
  const items=await sql(`${filtered} order by ${order} limit $${params.length+1} offset $${params.length+2}`,[...params,limit,(page-1)*limit]);
  return {items:items.map(withoutBranch),total,page,limit,...(query.submitted_from||query.submitted_to?{submitted_range_applied:true}:{}),...(query.sort?{sort_applied:query.sort}:{})};
 }
 if(key==='patients'&&action){
  const patientId=id(action);
  check(actor.role!=='patient'||actor.id===patientId,1009);
  check(await one(`select 1 from taikhoan join benhnhan on ma_benh_nhan=ma_nguoi where ma_tai_khoan=$1`,[patientId]),9992);
  const rows=await sql(`select * from (${nativeRecords()}) records where patient_id=$1 and status<>'cancelled'
    order by ${recordListOrder(undefined,true)}`,[patientId]);
  return rows.filter(visible).map(withoutBranch);
 }
 const record=await one(`select * from (${nativeRecords(true)}) records where medical_record_id=$1`,[id(key)]);
 check(record,9992);
 check(visible(record),1009);
 res.set('Cache-Control','private, no-store');
 const {instructions,...summary}=withoutBranch(record);
 return action==='summary'?summary:{...summary,instructions,patient_profile:await getPatientProfile(summary.patient_id)};
}

async function nativeRecordAction(c:Context,key:string,action?:string){
 const {actor:a,method:m,body:b}=c;
 const rid=id(key);
 if(m==='PATCH'&&action==='record-type')return changeNativeRecordKind(c,rid);
 if(m==='GET'&&action==='doctor'){
  const record=await nativeRecord(a,rid);
  c.res.set('Cache-Control','private, no-store');
  return readAssignedDoctor(record.assigned_doctor_person_id, true);
 }
 if(m==='GET'&&action==='template'){
  const record=await nativeRecord(a,rid);
  const template=record.ma_mau??record.ma_mau_ban_dau;
  return {sections:template==null?[]:await nativeTemplateSections(template)};
 }
 if(m==='GET'&&action==='answers'){
  await nativeRecord(a,rid);
  return sql(`select r.ma_cau_tra_loi as id,r.ma_cau_tra_loi as answer_id,
    q.ma_code as question_id,q.noi_dung as question_text,p.loai_mau as form_type,r.ma_lua_chon as question_option_id,
    coalesce(r.gia_tri_chu,r.gia_tri_so::text,r.gia_tri_ngay::text,r.gia_tri_co_khong::text,o.noi_dung) as answer_text,
    (select jsonb_build_object('selected_values',jsonb_agg(o.ma_code order by o.thu_tu))
      from cautraloiluachon l join luachon o using(ma_lua_chon) where l.ma_cau_tra_loi=r.ma_cau_tra_loi) as answer_value
    from phieutraloi p join cautraloi r using(ma_phieu) join cauhoi q on q.ma_cau_hoi=r.ma_cau_hoi
    left join luachon o on o.ma_lua_chon=r.ma_lua_chon
    where p.ma_ho_so=$1 and (p.loai_mau='PHAN_LOAI' or p.ma_phien_kham=(
      select ma_phien_kham from phienkham where ma_ho_so=$1 order by lan_kham_thu desc limit 1))
    order by r.ma_cau_tra_loi`,[rid]);
 }
 return tx(async()=>{
  const r=await nativeRecord(a,rid,m!=='GET');
  if(m==='POST'&&action==='accept'){
   check(a.role==='doctor',1009);
   check(r.trang_thai!=='in_progress',1010);
   check(r.trang_thai==='pending',1004);
   if(r.ma_phien_kham){
    check(r.assigned_doctor_id===a.id,1009);
    await sql(`update hosobenhan set trang_thai='in_progress',thoi_diem_kham_lan_dau=coalesce(thoi_diem_kham_lan_dau,now()) where ma_ho_so=$1`,[rid]);
    return {id:rid,status:'in_progress'};
   }
   await setNativeClinician(a);
   const visitType=await readNativeIntakeVisitType(rid);
   const visit=await one(`insert into phienkham(ma_ho_so,ma_bac_si,ma_phong_kham,loai_benh_an,ngay_kham,lan_kham_thu,ma_mau,loai_phien_kham)
     select $1,$2,n.ma_phong_kham,$3,current_date,1,$4,$5 from nhanvien n where n.ma_nhan_vien=$2 returning ma_phien_kham`,
     [rid,a.person,r.loai_benh_an,r.ma_mau_ban_dau,visitType]);
   check(visit,1009);
   if(r.loai_benh_an==='CAP')await sql('insert into phienkhamcap(ma_phien_kham) values($1)',[visit.ma_phien_kham]);
   if(r.loai_benh_an==='MAN')await sql('insert into phienkhamman(ma_phien_kham) values($1)',[visit.ma_phien_kham]);
   await sql(`update hosobenhan set trang_thai='in_progress',thoi_diem_kham_lan_dau=coalesce(thoi_diem_kham_lan_dau,now()) where ma_ho_so=$1`,[rid]);
   return {id:rid,status:'in_progress'};
  }
  if(!action&&m==='PUT'&&b.status==='completed'){
   check(a.role==='doctor'&&r.assigned_doctor_id===a.id,1009);
   check(r.trang_thai==='in_progress',1010);
   if(r.ma_mau!=null){
    await setNativeClinician(a);
    const form=await nativeEncounterForm(r,a.person);
    if(form.trang_thai==='DANG_TRA_LOI'){
     const missing=await sql(`select q.ma_code as question_id,q.noi_dung as question_text
       from cauhoi q join phanmau s using(ma_phan)
       where q.ma_mau=$1 and q.bat_buoc and q.ma_cau_hoi_cha is null
       and not exists (
        select 1 from cautraloi answer where answer.ma_phieu=$2 and answer.ma_cau_hoi=q.ma_cau_hoi
        and (q.loai_cau_hoi<>'CHON_NHIEU' or exists (
         select 1 from cautraloiluachon choice where choice.ma_cau_tra_loi=answer.ma_cau_tra_loi
        ))
       ) order by s.thu_tu,q.thu_tu,q.ma_cau_hoi`,[r.ma_mau,form.ma_phieu]);
     if(missing.length)fail(1004,{missing_required_questions:missing});
     try{await sql('select fn_nop_phieu($1)',[form.ma_phieu])}
     catch(e:any){if(e.code==='P0001')fail(1004);throw e;}
    }
   }
   if(b.instructions!=null)await sql('update phienkham set dan_do=$2 where ma_phien_kham=$1',[r.ma_phien_kham,str(b.instructions,5000)]);
   await sql("update hosobenhan set trang_thai='completed' where ma_ho_so=$1",[rid]);
   return {id:rid,status:'completed'};
  }
  if(action==='answers'&&m==='PUT'){
   check(a.role==='doctor'&&r.assigned_doctor_id===a.id,1009);
   check(r.trang_thai==='in_progress'&&r.ma_mau!=null,1010);
   await setNativeClinician(a);
   const form=await nativeEncounterForm(r,a.person);
   check(form.trang_thai==='DANG_TRA_LOI',1010);
   return saveNativeEncounterAnswers(form.ma_phieu,r.ma_mau,b.answers);
  }
  if((!action&&m==='DELETE')||(action==='status'&&m==='PATCH'&&b.status==='cancelled')){
   check(m==='DELETE'?a.role==='admin':a.role==='admin'||(a.role==='patient'&&r.trang_thai==='pending')||(a.role==='doctor'&&r.assigned_doctor_id===a.id),1009);
   check(!['cancelled','completed'].includes(r.trang_thai),1010);
   const reason=b.reason==null?null:str(b.reason,1000);
   check((await one('select fn_huy_ho_so($1,$2,$3) as done',[rid,a.person,reason])).done,1010);
   return m==='DELETE'?{}:{id:rid,status:'cancelled'};
  }
  fail(9992);
 });
}

async function readAssignedDoctor(doctorId:number|null, byPerson=false){
 check(doctorId!=null,9992);
 const profile=await one(`select p.ho_ten as name, cn.ten_chi_nhanh as branch, k.ten_khoa_phong as department,
  pk.ten_phong_kham as room, cn.dia_chi as clinic_address, cn.so_dien_thoai as clinic_phone
  from nguoi p
  left join nhanvien nv on nv.ma_nhan_vien=p.ma_nguoi
  left join chinhanh cn on cn.ma_chi_nhanh=nv.ma_chi_nhanh
  left join khoaphong k on k.ma_khoa_phong=nv.ma_khoa_phong
  left join phongkham pk on pk.ma_phong_kham=nv.ma_phong_kham
  where p.ma_nguoi=${byPerson?'$1':'(select ma_nguoi from taikhoan where ma_tai_khoan=$1)'}`,[doctorId]);
 check(profile,9992);
 return profile;
}

async function nativeEncounterForm(r:any,person:number){
 const found=await one(`select ma_phieu,trang_thai from phieutraloi where ma_phien_kham=$1
  and ma_mau=$2 and loai_mau='BENH_AN' order by ma_phieu desc limit 1`,[r.ma_phien_kham,r.ma_mau]);
 return found??await one(`insert into phieutraloi(ma_mau,ma_benh_nhan,ma_ho_so,ma_phien_kham,ma_nguoi_tra_loi)
  values($1,$2,$3,$4,$5) returning ma_phieu,trang_thai`,[r.ma_mau,r.ma_benh_nhan,r.ma_ho_so,r.ma_phien_kham,person]);
}

async function saveNativeEncounterAnswers(formId:number,templateId:number,answers:any){
 check(Array.isArray(answers),1003);
 check(answers.length>0,1002);
 const questions=await sql(`select q.ma_code,q.loai_cau_hoi,
   coalesce((select jsonb_object_agg(o.ma_lua_chon,o.ma_code) from luachon o where o.ma_cau_hoi=q.ma_cau_hoi),'{}'::jsonb) as options
   from cauhoi q where q.ma_mau=$1`,[templateId]);
 check(answers.length<=questions.length);
 const fields=new Map(questions.map(q=>[q.ma_code,q]));
 const submission:Record<string,any>=Object.create(null);
 for(const a of answers){
  required(a,'question_id');
  check(!Object.hasOwn(submission,a.question_id));
  const field=fields.get(a.question_id);
  check(field,9992);
  if(a.clear===true){
   submission[a.question_id]=null;
   continue;
  }
  const value=a.answer_text;
  switch(field.loai_cau_hoi){
   case 'CHON_MOT': check(Object.hasOwn(field.options,a.question_option_id),1004);submission[a.question_id]=field.options[a.question_option_id];break;
   case 'CHON_NHIEU':{
    const choices=a.answer_value?.selected_values;
    check(Array.isArray(choices)&&choices.length>0&&choices.every(v=>typeof v==='string'&&Object.values(field.options).includes(v)),1004);
    submission[a.question_id]=choices;break;
   }
   case 'CO_KHONG': check(['true','false'].includes(value),1004);submission[a.question_id]=value==='true';break;
   case 'SO': check(typeof value==='string'&&value.trim()&&Number.isFinite(Number(value)),1004);submission[a.question_id]=Number(value);break;
   case 'NGAY': check(typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value),1004);submission[a.question_id]=value;break;
   default:submission[a.question_id]=str(value,2000);
  }
 }
 try{return await one('select fn_luu_cau_tra_loi($1,$2::jsonb) as count',[formId,JSON.stringify(submission)])}
 catch(e:any){if(e.code==='P0001')fail(1004);throw e;}
}

async function updateStatus(c:Context,r:any,deleted=false){
 const {actor:a,body:b,method}=c
 const key=r.medical_record_id
 if(deleted)check(a.role==='admin',1009)
 else {
  if(method==='PUT')check(a.role==='doctor',1009)
  else check(['admin','doctor','patient'].includes(a.role),1009)
  required(b,'status')
  check(typeof b.status==='string',1003)
  check(b.status==='cancelled'||(method==='PUT'&&b.status==='completed'))
  if(b.instructions!=null)str(b.instructions,5000)
  check(open(r),1010)
  if(a.role==='doctor'){
   check(r.assigned_doctor_id===a.id,1009)
   check(r.status==='in_progress')
  }
  if(a.role==='patient')check(r.status==='pending')
 }
 if(!deleted&&b.status==='completed'){
  await sql("update hosobenhan set trang_thai='completed',completed_at=now(),updated_at=now(),instructions=$2 where ma_ho_so=$1",[key,b.instructions])
 } else {
  const reason=b.reason==null?(deleted?'administrative cancellation':'cancelled by '+a.role):str(b.reason,1000)
  await sql(`update hosobenhan set trang_thai='cancelled',cancelled_by=coalesce(cancelled_by,$2),
   cancelled_at=coalesce(cancelled_at,now()),cancellation_reason=coalesce(cancellation_reason,$3),
   updated_at=now(),deleted_at=case when $4 then now() else deleted_at end where ma_ho_so=$1`,[key,a.id,reason,deleted])
 }
 return deleted?{}:{id:key,status:b.status}
}

export async function clinical(c:Context):Promise<any>{
 const {parts,actor:a,method:m,body:b}=c
 const [,key,action]=parts
 check(parts.length<=3,9992)
 check(['doctor','nurse','admin','patient'].includes(a.role),1009)
 if(key==='care-orders'&&!action&&m==='GET')return readCareFeed(c)
 if(key==='intake'&&!action&&await usesNativeRecords())return nativeIntake(c);
 if(key&&key!=='classify-questions'&&key!=='classify'&&await usesNativeRecords()){
  if(m==='GET'&&(!action||action==='summary'||key==='patients'))return readNativeRecords(c);
  return nativeRecordAction(c,key,action);
 }
 if(parts.length===1&&m==='POST')return withIdempotency(c,'POST /medical_records',()=>createRecord(c))
 if(!action&&((key==='classify'&&m==='POST')||(key==='classify-questions'&&m==='GET')))return screening(c)
 if(key==='all'&&!action&&m==='GET')return listRecords(c)
 if(key==='patients'&&action&&m==='GET'){
   const uid=id(action)
   await patient(uid)
   await assertPatientScope(a,uid)
   const listBase=await compatibleListBase();
   if(a.role==='doctor'||a.role==='nurse'){
    const actorBr=await staffBranch(a.person)
    const defaultBranch=configuredClinicBranch()
    const rows=await sql(listBase+` and a.ma_tai_khoan=$1 and h.trang_thai<>'cancelled' and (coalesce(
     (select nv.ma_chi_nhanh from taikhoan td join nhanvien nv on nv.ma_nhan_vien=td.ma_nguoi where td.ma_tai_khoan=h.assigned_doctor_id),
     (select nv.ma_chi_nhanh from taikhoan tc join nhanvien nv on nv.ma_nhan_vien=tc.ma_nguoi where tc.ma_tai_khoan=h.created_by),
     $2::bigint
    ) is null or ($3::bigint is not null and coalesce(
     (select nv.ma_chi_nhanh from taikhoan td join nhanvien nv on nv.ma_nhan_vien=td.ma_nguoi where td.ma_tai_khoan=h.assigned_doctor_id),
     (select nv.ma_chi_nhanh from taikhoan tc join nhanvien nv on nv.ma_nhan_vien=tc.ma_nguoi where tc.ma_tai_khoan=h.created_by),
     $2::bigint
    )=$3::bigint))`+ordered,[uid,defaultBranch,actorBr])
    return rows
   }
   const rows=await sql(listBase+" and a.ma_tai_khoan=$1 and h.trang_thai<>'cancelled'"+ordered,[uid])
   return rows
 }
 return tx(async()=>{
  const recordId=id(key)
  const r=await one(base+' and h.ma_ho_so=$1'+(m==='GET'?'':' for update of h'),[recordId])
  check(r,9992)
  await assertRecordScope(a,r)
  if(m==='GET'&&action==='doctor'){
    c.res.set('Cache-Control','private, no-store');
    return readAssignedDoctor(r.assigned_doctor_id);
  }
  if(m==='GET'&&(!action||action==='summary')){
   c.res.set('Cache-Control','private, no-store');
   const {instructions,...summary}=r;
   return action==='summary'?summary:{...summary,instructions,patient_profile:await getPatientProfile(summary.patient_id)};
  }
  if(m==='POST'&&action==='accept'){
    check(a.role==='doctor',1009)
    check(r.status!=='in_progress',1010)
    check(r.status==='pending')
    await sql("update hosobenhan set assigned_doctor_id=$2,trang_thai='in_progress',updated_at=now() where ma_ho_so=$1",[recordId,a.id])
    return {id:recordId,status:'in_progress'}
  }
  if(action==='answers'){
   if(m==='GET')return sql('select answer_id as id, * from answers where medical_record_id=$1 order by answer_id',[recordId])
   if(m==='PUT'){
     check(['patient','doctor'].includes(a.role),1009)
     check(open(r),1010)
     if(a.role==='doctor'&&r.assigned_doctor_id!=null)check(r.assigned_doctor_id===a.id,1009)
     return storeAnswers(c,recordId,r.template_id,b.answers)
   }
  }
  if(!action&&m==='DELETE')return updateStatus(c,r,true)
  if((m==='PATCH'&&action==='status')||(m==='PUT'&&!action))return updateStatus(c,r)
  fail(9992)
 })
}
