// Test-only fixtures for a single isolated, locally owned PostgreSQL database.
const {Pool} = require('pg')
const {randomUUID,randomInt} = require('node:crypto')
const fs = require('node:fs')
const {join,isAbsolute} = require('node:path')
const E = process.env
const local = ['127.0.0.1','localhost','[::1]']
let db, verified = false, staff
const fixtures = new Map(), baseline = new Map(), relations = new Map()
const q = name => '"'+name.replaceAll('"','""')+'"'
const all = async (sql, params=[], conn=db) => (await conn.query(sql,params)).rows
const first = async (...args) => (await all(...args))[0]
async function transaction(fn) {
  const c = await db.connect()
  try {
    await c.query('BEGIN')
    await c.query('SET CONSTRAINTS ALL DEFERRED')
    const result = await fn(c)
    await c.query('COMMIT')
    return result
  } catch(e) {
    await c.query('ROLLBACK')
    throw e
  } finally {c.release()}
}
async function assertTestDatabase({expectedDatabaseName}) {
  const url = new URL(E.TEST_DATABASE_URL)
  const api = new URL(E.MAYDAY_TEST_BASE_URL)
  if (E.MAYDAY_TEST_ENV !== '1' || E.MAYDAY_TEST_DB !== '1' ||
      !local.includes(url.hostname) || !local.includes(api.hostname) ||
      api.origin !== E.MAYDAY_TEST_BASE_URL || E.MAYDAY_TEST_CONFIRM_HOST !== api.hostname ||
      !E.MAYDAY_TEST_BACKEND_KEY || !E.MAYDAY_TEST_RUN_ID ||
      !/^mayday_test_[a-z0-9_]+$/.test(expectedDatabaseName) ||
      url.pathname !== '/'+expectedDatabaseName || expectedDatabaseName !== E.MAYDAY_TEST_DB_NAME ||
      [...url.searchParams.keys()].some(k => k!=='schema')) throw Error('Expected a local, disposable test run')
  db ??= new Pool({connectionString:E.TEST_DATABASE_URL,allowExitOnIdle:true,max:3,idleTimeoutMillis:500})
  const {marker,name} = await first("select current_database() name, shobj_description(oid,'pg_database') marker from pg_database where datname=current_database()")
  const tag = JSON.parse(marker||'{}')
  if(name!==expectedDatabaseName || tag.runId!==E.MAYDAY_TEST_RUN_ID || tag.owner!=='mayday-upstream-contract') throw Error('Wrong test database marker')
  if(!verified) {
    const response = await fetch(api.origin+'/api/v1/testing/identity',{headers:{'x-mayday-test-key':E.MAYDAY_TEST_BACKEND_KEY},redirect:'error',signal:AbortSignal.timeout(10000)})
    const {data} = await response.json()
    if(!response.ok || !data?.isTestDatabase || data.databaseName!==name || data.runId!==tag.runId)throw Error('Backend and adapter database identities differ')
    await snapshot()
    verified = true
  }
  return {isTestDatabase:true,databaseName:name}
}
// Inspect PK/FK metadata so cleanup also handles the cloud schema's composite and deferred keys.
async function snapshot(){
  const keys = await all(`select rel.relname child, parent.relname parent,
    ARRAY(select attname::text from unnest(k.conkey) WITH ORDINALITY AS z(x,pos) join pg_attribute a on a.attrelid=k.conrelid and a.attnum=x order by pos) cols,
    ARRAY(select attname::text from unnest(k.confkey) WITH ORDINALITY AS z(x,pos) join pg_attribute a on a.attrelid=k.confrelid and a.attnum=x order by pos) refs
    from pg_constraint k join pg_class rel on rel.oid=k.conrelid left join pg_class parent on parent.oid=k.confrelid
    where k.connamespace='public'::regnamespace and k.contype in ('p','f')`)
  for (const {child,parent,cols,refs} of keys){
    if(parent){
      if(!relations.has(parent))relations.set(parent,[])
      relations.get(parent).push({child,cols,refs})
    } else {
      const rows=await all('select '+cols.map(q).join(',')+' from public.'+q(child))
      baseline.set(child,{cols,keys:new Set(rows.map(r=>JSON.stringify(cols.map(k=>r[k]))))})
    }
  }
}
function owned(table,row) {
  const b=baseline.get(table)
  if(!b)throw Error('Missing primary key on '+table)
  const values=b.cols.map(k=>row[k])
  if (values.some(v=>v==null) || b.keys.has(JSON.stringify(values)))throw Error('Refusing to modify baseline '+table)
  return values
}
const root = (table,key,value)=>({table,key,value})
function remember(...roots) {
  const id=randomUUID()
  fixtures.set(id,roots)
  return id
}
async function remove(roots) {
  if(!roots.length)return
  await transaction(async c=>{
    const visited=new Set()
    async function walk(table,cols,params) {
      if(!baseline.has(table)||params.some(v=>v==null)) throw Error('Invalid cleanup root')
      const clause = cols=>cols.map((k,i)=>q(k)+'=$'+(i+1)).join(' AND ')
      for(const row of await all('select * from public.'+q(table)+' where '+clause(cols)+' for update',params,c)){
        const pk=owned(table,row)
        const id=table+JSON.stringify(pk)
        if(visited.has(id))continue
        if(visited.size>=5000)throw Error('Fixture exceeds cleanup limit')
        visited.add(id)
        for(const {child,cols,refs} of relations.get(table)||[]){
          const vals=refs.map(k=>row[k])
          if(vals.every(v=>v!=null))await walk(child,cols,vals)
        }
        await c.query('delete from public.'+q(table)+' where '+clause(baseline.get(table).cols),pk)
      }
    }
    for(const r of roots)await walk(r.table,[r.key],[r.value])
  })
}
async function account(phone) {
  if(!/^\d{10}$/.test(phone))throw Error('Expected test phone')
  const row=await first('select t.* from taikhoan t join nguoi n using(ma_nguoi) where n.so_dien_thoai=$1 order by t.ma_tai_khoan desc limit 1',[phone])
  if(row)owned('taikhoan',row)
  return row
}
async function getRoleIds(){
  const roles=await all('select * from vaitro')
  return Object.fromEntries(Object.entries({admin:'admin',doctor:'bac_si',patient:'benh_nhan',nurse:'dieu_duong',technician:'ky_thuat_vien'}).map(([k,v])=>{
    const role=roles.find(r=>r.ten_vai_tro===v)
    if(!role)throw Error('Missing fixture role '+v)
    return [k,Number(role.ma_vai_tro)]
  }))
}
const branchRoot=id=>root('chinhanh','ma_chi_nhanh',id)
const personRoot=id=>root('nguoi','ma_nguoi',id)
const recordRoot=id=>root('hosobenhan','ma_ho_so',id)
const codeRoot=code=>baseline.has('maubieu')?root('maubieu','api_code',code):root('templates','code_template',code)
const sectionRoot=id=>baseline.has('phanmau')?root('phanmau','ma_phan',id):root('template_sections','section_id',id)
async function department(branchId,c=db){
  return Number((await first("insert into khoaphong(ten_khoa_phong,loai_khoa,ma_chi_nhanh) values($1,'KHOA',$2) returning ma_khoa_phong",['QA '+randomUUID(),branchId],c)).ma_khoa_phong)
}
const staffRoots=[]
async function prepareStaffFixture(){
 if(staff)return staff
 staff=await transaction(async c=>{
   async function site(){
     const b=Number((await first("insert into chinhanh(ten_chi_nhanh,dia_chi) values($1,'QA') returning ma_chi_nhanh",['QA '+randomUUID()],c)).ma_chi_nhanh)
     const d=await department(b,c)
     const r=Number((await first("insert into phongkham(ten_phong_kham,ma_chi_nhanh,ma_khoa_phong) values('QA',$1,$2) returning ma_phong_kham",[b,d],c)).ma_phong_kham)
     return {branch_id:b,department_id:d,room_id:r}
   }
   const a=await site(),b=await site(),deleted=await site()
   await c.query('delete from phongkham where ma_phong_kham=$1',[deleted.room_id])
   await c.query('delete from khoaphong where ma_khoa_phong=$1',[deleted.department_id])
   await c.query('delete from chinhanh where ma_chi_nhanh=$1',[deleted.branch_id])
   staffRoots.push(branchRoot(a.branch_id),branchRoot(b.branch_id))
   return {...a,other_branch_department_id:b.department_id,other_department_room_id:b.room_id,deleted_branch_id:deleted.branch_id,deleted_department_id:deleted.department_id}
 })
 return staff
}
async function promoteUser({phone,roleId}){
 const a=await account(phone)
 if(!a)throw Error('Missing suite account')
 const roles=await getRoleIds()
 if(Number(roleId)!==roles.patient){
   const f=await prepareStaffFixture()
   await all('insert into nhanvien(ma_nhan_vien,ma_chi_nhanh,ma_khoa_phong,ma_phong_kham) values($1,$2,$3,$4) on conflict do nothing',[a.ma_nguoi,f.branch_id,f.department_id,f.room_id])
 }
 await all('update taikhoan set ma_vai_tro=$1 where ma_tai_khoan=$2',[roleId,a.ma_tai_khoan])
 return {roleId}
}
async function deleteUser({phone}){
 const a=await account(phone)
 if(a)await remove([personRoot(a.ma_nguoi)])
 return {cleaned:true}
}
async function setUserActive({phone,isActive}){
 const a=await account(phone)
 await all('update taikhoan set trang_thai_hoat_dong=$1 where ma_tai_khoan=$2',[isActive,a.ma_tai_khoan])
 return {updated:true}
}
async function softDeleteUser({phone}){
 const a=await account(phone)
 await all('update taikhoan set deleted_at=now() where ma_tai_khoan=$1',[a.ma_tai_khoan])
 return {updated:true}
}
async function deleteTestRole({name}){
 await remove([root('vaitro','ten_vai_tro',name)])
 return {cleaned:true}
}
async function cleanupTestFixtures(){
 await remove([...fixtures.values()].flat().concat(staffRoots))
 fixtures.clear()
 staffRoots.length=0
 staff=undefined
 return {cleaned:true}
}
async function cleanupWeek3Resources({permissionIds=[],roleIds=[],branchIds=[]}){
 await remove([...permissionIds.map(i=>root('quyenhan','ma_quyen_han',i)),...branchIds.map(branchRoot),...roleIds.map(i=>root('vaitro','ma_vai_tro',i))])
 return {cleaned:true}
}
async function restoreRolePermission({roleId,permissionId}){
 await all('insert into vaitroquyenhan(ma_vai_tro,ma_quyen_han) values($1,$2) on conflict do nothing',[roleId,permissionId])
 return {restored:true}
}
async function getExpiredToken({phone}){
 const a=await account(phone)
 const row=await first("insert into phiendangnhap(ma_tai_khoan,thoi_diem_tao,thoi_diem_het_han) values($1,now()-interval '1 hour',now()-interval '1 minute') returning ma_phien_dang_nhap",[a.ma_tai_khoan])
 return require('jsonwebtoken').sign({sub:Number(a.ma_tai_khoan),sid:Number(row.ma_phien_dang_nhap)},E.JWT_SECRET,{expiresIn:-60})
}
function file(key){
 if(!E.TEST_CONTROL_DIR||!isAbsolute(E.TEST_CONTROL_DIR))throw Error('Expected absolute test control directory')
 return join(E.TEST_CONTROL_DIR,key)
}
async function getOtp({phone}){
 if(!await account(phone))throw Error('No OTP recipient')
 return fs.readFileSync(file('otp-'+phone+'.txt'),'utf8').trim()
}
function flag(key,enabled){
 if(enabled)fs.writeFileSync(file(key),'1',{mode:0o600})
 else if(fs.existsSync(file(key)))fs.unlinkSync(file(key))
 return {updated:true}
}
function advanceTestClock({milliseconds}){
 const p=file('clock-ms.txt')
 const offset=fs.existsSync(p)?Number(fs.readFileSync(p,'utf8')):0
 fs.writeFileSync(p,String(offset+milliseconds))
 return {updated:true}
}
function resetTestHooks(){
 for(const k of ['clock-ms.txt','otp-failure','minio-failure'])flag(k,false)
 return {reset:true}
}
async function person(){
 return (await first("insert into nguoi(ho_ten,so_dien_thoai) values('QA Dependency',$1) returning ma_nguoi",['09'+randomInt(10000000,100000000)])).ma_nguoi
}
async function prepareBranchDependencies({branchId,withStaff}){
 const d=await department(branchId)
 const id=withStaff?await person():null
 if(id)await all('insert into nhanvien(ma_nhan_vien,ma_chi_nhanh,ma_khoa_phong) values($1,$2,$3)',[id,branchId,d])
 const fixtureId=remember(...(id?[personRoot(id)]:[]),root('khoaphong','ma_khoa_phong',d))
 return {fixtureId,departmentId:d,department_id:d,staffId:id}
}
async function record({patientId,personId,templateId,status='pending',assignedDoctorId,createdBy}){
 if(!personId){
   const a=await first('select * from taikhoan where ma_tai_khoan=$1',[patientId])
   owned('taikhoan',a)
   personId=a.ma_nguoi
 }
 const rec=await transaction(async c=>{
   const row=await first(`insert into hosobenhan(ma_benh_nhan,loai_benh_an,template_id,trang_thai,assigned_doctor_id,created_by)
   values($1,'MAN',$2,$3,$4,$5) returning *`,[personId,templateId,status,assignedDoctorId,createdBy??patientId],c)
   await c.query('insert into benhanmaydayman(ma_ho_so) values($1)',[row.ma_ho_so])
   return row
 })
 return {fixtureId:remember(recordRoot(rec.ma_ho_so)),medicalRecordId:rec.ma_ho_so,record:rec}
}
async function prepareUserWithLinkedData({phone}){
 const a=await account(phone)
 return record({patientId:a.ma_tai_khoan})
}
async function templateUsage({codeTemplate}){
 const p=await person()
 await all('insert into benhnhan(ma_benh_nhan) values($1)',[p])
 const r=await record({personId:p,templateId:codeTemplate})
 fixtures.get(r.fixtureId).push(personRoot(p))
 return {...r,fixtureIds:[r.fixtureId]}
}
const suffix=()=>randomUUID().replaceAll('-','').slice(0,12).toUpperCase()
async function section(code,n=1){
 const s=await first(`insert into template_sections(template_id,title,"order",filled_by,is_required) values($1,'Fixture',$2,'patdoc','0') returning section_id`,[code,n])
 return s.section_id
}
async function question(sectionId,type,n){
 const item=await first(`insert into questions(section_id,question_id,question_text,type_question,"order") values($1,$2,$3,$4,$5) returning question_id,question_text,type_question`,[sectionId,'Q_'+suffix(),'Fixture '+n,type,n])
 if (type==='radio'){
   item.options=await all(`insert into question_options(question_id,option_text,option_value,"order") values($1,'Yes','yes',1),($1,'No','no',2) returning id,option_text,option_value`,[item.question_id])
   item.question_option_id=Number(item.options[0].id)
 }
 return item
}
async function prepareWeek4OrganizationDependency(a){
 if(a.kind==='template_in_use')return templateUsage(a)
 if(a.kind==='template_tree'){
   const sectionIds=[await section(a.codeTemplate),await section(a.codeTemplate,2)]
   const questionIds=[]
   for(const s of sectionIds)questionIds.push((await question(s,'radio',1)).question_id)
   return {sectionIds,questionIds,fixtureId:remember(...sectionIds.map(sectionRoot))}
 }
 const staffId=await person()
 await all('insert into nhanvien(ma_nhan_vien,ma_khoa_phong,ma_phong_kham,ma_chi_nhanh) select $1,$2,$3,ma_chi_nhanh from khoaphong where ma_khoa_phong=$2',[staffId,a.departmentId,a.roomId])
 const user=await first(`insert into taikhoan(ma_nguoi,ma_vai_tro,ten_dang_nhap,mat_khau_ma_hoa)
 select ma_nguoi,2,so_dien_thoai,'disabled test fixture' from nguoi where ma_nguoi=$1 returning ma_tai_khoan`,[staffId])
 return {fixtureId:remember(personRoot(staffId)),staffId:Number(user.ma_tai_khoan)}
}
async function makeTemplate(active=true){
 const code='TMPL_'+suffix(), name='Fixture '+code
 await all("insert into templates(code_template,name,is_active,record_type) values($1,$2,$3,'MAN')",[code,name,active?'1':'0'])
 return {code,id:code,name}
}
async function prepareWeek7Fixtures(){
 const template=await makeTemplate()
 const s=await section(template.id)
 const questions={text:await question(s,'text',1),choice:await question(s,'radio',2),json:await question(s,'text',3),foreignOption:await question(s,'radio',4)}
 let absentQuestionId
 do {absentQuestionId='Q_'+suffix()}while(await first('select 1 from questions where question_id=$1',[absentQuestionId]))
 return {fixtureIds:[remember(codeRoot(template.id))],template,questions,absentQuestionId}
}
async function prepareWeek6Fixtures(){
 const f=await prepareWeek7Fixtures()
 const inactive=await makeTemplate(false),screening=await makeTemplate()
 f.fixtureIds.push(remember(codeRoot(inactive.id),codeRoot(screening.id)))
 const sectionId=await section(screening.id)
 const screeningQuestions=[await question(sectionId,'radio',1),await question(sectionId,'radio',2)]
 const mapAnswers=option_value=>screeningQuestions.map(({question_id})=>({question_id,option_value}))
 const classification={validAnswers:mapAnswers('yes'),noMatchAnswers:mapAnswers('no')}
 await all('insert into classification_rules(template_id,conditions) values($1,$2)',[f.template.id,JSON.stringify(classification.validAnswers)])
 const {text,choice,json,foreignOption}=f.questions
 const recordAnswers=[{question_id:text.question_id,answer_text:'Fixture text'},{question_id:choice.question_id,question_option_id:choice.question_option_id},{question_id:json.question_id,answer_value:{value:'Fixture'}}]
 const cross=await question(await section(inactive.id),'text',1)
 let absent
 do {absent=randomInt(900000000,999999999)}while(await first('select 1 from hosobenhan where ma_ho_so=$1 union all select 1 from taikhoan where ma_tai_khoan=$1',[absent]))
 let missing
 do {missing='TMPL_'+suffix()}while(await first('select 1 from templates where code_template=$1',[missing]))
 return {...f,screeningQuestions,classification,recordQuestions:[text,choice,json],recordAnswers,foreignQuestionOptionId:foreignOption.question_option_id,crossTemplateQuestionId:cross.question_id,crossTemplateAnswer:{question_id:cross.question_id,answer_text:'Other'},inactiveTemplateId:inactive.id,absentValues:{medicalRecordId:absent,patientId:absent,questionId:f.absentQuestionId,optionValue:'unlisted',templateId:missing}}
}
async function prepareWeek8LesionPhoto(a){
 const fileUrl='/api/image-attachments/view/'+suffix()
 const attachmentId=await transaction(async c=>{
  const r=await first(`insert into tepdinhkem(ma_ho_so,ma_tai_khoan,ten_tep_goc,duong_dan_luu_tru,duong_dan_url,loai_phuong_tien) values($1,$2,'fixture.png',$3,$3,'image') returning ma_tep_dinh_kem`,[a.medicalRecordId,a.patientId,fileUrl],c)
  await c.query('insert into anhchuptonthuong(ma_tep_dinh_kem,ma_dot_ton_thuong_da,ma_vi_tri_ton_thuong,thoi_diem_chup,url_anh) values($1,$2,$3,now(),$4)',[r.ma_tep_dinh_kem,a.episodeId,a.locationId,fileUrl])
  return r.ma_tep_dinh_kem
 })
 return {fixtureId:remember(root('tepdinhkem','ma_tep_dinh_kem',attachmentId)),attachmentId,fileUrl}
}
async function prepareWeek10Fixtures(){
 const t=await makeTemplate()
 return {templateId:t.id,fixtureIds:[remember(codeRoot(t.id))]}
}
async function prepareWeek10LabResult(a){
 await all('insert into lab_results(lab_request_item_id,result_value,note) values($1,$2,$3)',[a.labRequestItemId,a.resultValue,a.resultNote])
 return {created:true}
}
async function cleanup({fixtureIds=[],medicalRecordIds=[],patientIds=[]}){
 const roots=medicalRecordIds.map(recordRoot)
 for(const patientId of patientIds){
   const a=await first('select * from taikhoan where ma_tai_khoan=$1',[patientId])
   if(!a) continue
   owned('taikhoan',a)
   roots.push(root('hosobenhan','ma_benh_nhan',a.ma_nguoi))
 }
 for(const id of fixtureIds)roots.push(...(fixtures.get(id)||[]))
 await remove(roots)
 for(const id of fixtureIds)fixtures.delete(id)
 return {cleaned:true}
}
const actions={getRoleIds,prepareStaffFixture,promoteUser,deleteUser,setUserActive,softDeleteUser,deleteTestRole,cleanupTestFixtures,cleanupWeek3Resources,getExpiredToken,resetTestHooks,prepareUserWithLinkedData,prepareBranchDependencies,restoreRolePermission,getOtp,advanceTestClock,
 setOtpServiceFailure:({enabled})=>flag('otp-failure',enabled),setMinioFailure:({enabled})=>flag('minio-failure',enabled),
 prepareWeek4OrganizationDependency,cleanupWeek4OrganizationDependencies:cleanup,prepareWeek5TemplateUsage:templateUsage,prepareWeek6Fixtures,prepareWeek7Fixtures,prepareWeek8LesionPhoto,prepareWeek10Fixtures,prepareWeek10LabResult}
for(const w of [6,7,10])actions['prepareWeek'+w+'MedicalRecord']=record
for(const w of [5,6,7,8,10])actions['cleanupWeek'+w+'Fixtures']=cleanup
module.exports={assertTestDatabase,close:async()=>{if(db){await db.end();db=null;verified=false}}}
for(const [name,fn] of Object.entries(actions))module.exports[name]=async a=>{
 await assertTestDatabase(a)
 return fn(a)
}
