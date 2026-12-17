import {Context,check,fail,id,int,one,required,sql,str,tx,withIdempotency,assertRecordScope,assertPatientScope,configuredClinicBranch,staffBranch} from './core'

const base=`select h.ma_ho_so as medical_record_id, a.ma_tai_khoan as patient_id,n.ho_ten as patient_name,
 h.template_id,h.trang_thai as status,h.assigned_doctor_id,h.created_by,h.created_at,h.updated_at,h.instructions,h.completed_at
 from hosobenhan h join taikhoan a on a.ma_nguoi=h.ma_benh_nhan join nguoi n using(ma_nguoi)
 where h.deleted_at is null and a.deleted_at is null`
const ordered=' order by h.created_at desc,h.ma_ho_so desc'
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

async function listRecords(c:Context){
 const {query:q,actor:a}=c
 check(['doctor','admin','nurse'].includes(a.role),1009)
 const page=id(q.page??1),limit=id(q.limit??20)
 check(limit<=100)
 if(q.status!==undefined)check(['draft','pending','in_progress','completed','cancelled'].includes(q.status))
 const params:any[]=[q.patient_id===undefined?null:id(q.patient_id),q.status??null]
 let filtered=base+` and ($1::bigint is null or a.ma_tai_khoan=$1) and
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
 const {total}=await one('select count(*) as total from ('+filtered+') records',params)
 const limitIdx=params.length+1, offsetIdx=params.length+2
 const items=await sql(filtered+ordered+` limit $${limitIdx} offset $${offsetIdx}`,[...params,limit,(page-1)*limit])
 return {items,total,page,limit}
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
 if(parts.length===1&&m==='POST')return withIdempotency(c,'POST /medical_records',()=>createRecord(c))
 if(!action&&((key==='classify'&&m==='POST')||(key==='classify-questions'&&m==='GET')))return screening(c)
 if(key==='all'&&!action&&m==='GET')return listRecords(c)
 if(key==='patients'&&action&&m==='GET'){
   const uid=id(action)
   await patient(uid)
   await assertPatientScope(a,uid)
   if(a.role==='doctor'||a.role==='nurse'){
    const actorBr=await staffBranch(a.person)
    const defaultBranch=configuredClinicBranch()
    return sql(base+` and a.ma_tai_khoan=$1 and h.trang_thai<>'cancelled' and (coalesce(
     (select nv.ma_chi_nhanh from taikhoan td join nhanvien nv on nv.ma_nhan_vien=td.ma_nguoi where td.ma_tai_khoan=h.assigned_doctor_id),
     (select nv.ma_chi_nhanh from taikhoan tc join nhanvien nv on nv.ma_nhan_vien=tc.ma_nguoi where tc.ma_tai_khoan=h.created_by),
     $2::bigint
    ) is null or ($3::bigint is not null and coalesce(
     (select nv.ma_chi_nhanh from taikhoan td join nhanvien nv on nv.ma_nhan_vien=td.ma_nguoi where td.ma_tai_khoan=h.assigned_doctor_id),
     (select nv.ma_chi_nhanh from taikhoan tc join nhanvien nv on nv.ma_nhan_vien=tc.ma_nguoi where tc.ma_tai_khoan=h.created_by),
     $2::bigint
    )=$3::bigint))`+ordered,[uid,defaultBranch,actorBr])
   }
   return sql(base+" and a.ma_tai_khoan=$1 and h.trang_thai<>'cancelled'"+ordered,[uid])
 }
 return tx(async()=>{
  const recordId=id(key)
  const r=await one(base+' and h.ma_ho_so=$1'+(m==='GET'?'':' for update of h'),[recordId])
  check(r,9992)
  await assertRecordScope(a,r)
  if(m==='GET'&&!action)return r
  if(m==='GET'&&action==='summary'){
    const {instructions,...summary}=r
    return summary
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
