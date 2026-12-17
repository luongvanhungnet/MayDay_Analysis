import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {Pool, PoolClient, types} from 'pg';
import {Response} from 'express';
import {join} from 'node:path';

types.setTypeParser(20, raw => {
 const n=Number(raw); return Number.isSafeInteger(n)?n:raw;
});
types.setTypeParser(1082,raw=>raw);
export const pool=new Pool({connectionString:process.env.DATABASE_URL,max:16});
const session=new AsyncLocalStorage<PoolClient>();
export async function sql(text:string,params:any[]=[]):Promise<any[]> {
 return (await (session.getStore()??pool).query(text,params)).rows;
}
export async function one(text:string,params:any[]=[]):Promise<any> { return (await sql(text,params))[0] }
export async function hasColumn(table:string,column:string):Promise<boolean>{
 return (await one(`select exists(select from pg_attribute where attrelid=to_regclass($1)
   and attname=$2 and attnum>0 and not attisdropped) as present`,[table,column])).present;
}
export async function tx<T>(cb:()=>Promise<T>):Promise<T>{
 if(session.getStore())return cb();
 const client=await pool.connect();
 try{await client.query('BEGIN');const result=await session.run(client,cb);await client.query('COMMIT');return result}
 catch(e){await client.query('ROLLBACK');throw e}
 finally{client.release()}
}

export type Actor={id:number,person:number,role:string,roleId:number,sid:number};
export type Context={method:string,path:string,parts:string[],body:any,query:any,actor:Actor,files:Express.Multer.File[],res:Response,extra:Record<string,any>,idempotencyKey?:string};
export class ApiError extends Error {
 constructor(public code:number,public data:Record<string,unknown>={}){super(String(code))}
}
export function fail(code:number,data?:Record<string,unknown>):never{throw new ApiError(code,data)}
export function check(condition:any,code=1004):asserts condition{if(!condition) fail(code)}
export function required(body:any,...fields:string[]){
 for(const f of fields) check(body?.[f]!=null&&body[f]!=='',1002)
}
export function id(value:any):number{
 check(['string','number'].includes(typeof value)&&/^-?\d+$/.test(String(value)),1003)
 const n=Number(value);check(Number.isSafeInteger(n)&&n>0);return n;
}
export function int(value:any):number{check(Number.isInteger(value),1003);return id(value)}
export function str(value:any,max=255):string{
 check(typeof value==='string',1003);check(value.trim()&&value.length<=max&&!/[<>]/.test(value));return value.trim()
}
export const testing=process.env.MAYDAY_TEST_ENV==='1'&&process.env.MAYDAY_TEST_DB==='1'&&!!process.env.MAYDAY_TEST_RUN_ID&&/^mayday_test_[a-z0-9_]+$/.test(process.env.MAYDAY_TEST_DB_NAME??'')&&new URL(process.env.DATABASE_URL!).pathname==='/' + process.env.MAYDAY_TEST_DB_NAME && ['localhost','127.0.0.1','[::1]'].includes(new URL(process.env.DATABASE_URL!).hostname);
export function testFile(name:string):string|undefined {return testing&&process.env.TEST_CONTROL_DIR?join(process.env.TEST_CONTROL_DIR,name):undefined}

function canonicalJson(value:any):string{
 if(value===null||typeof value!=='object')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(v=>canonicalJson(v===undefined?null:v)).join(',')+']';
 const keys=Object.keys(value).filter(k=>value[k]!==undefined).sort();
 return '{'+keys.map(k=>JSON.stringify(k)+':'+canonicalJson(value[k])).join(',')+'}';
}

export async function withIdempotency<T>(c:Context,operation:string,fn:()=>Promise<T>):Promise<T>{
 const rawKey=c.idempotencyKey;
 if(!rawKey)return tx(fn);
 check(typeof rawKey==='string'&&rawKey.length>=8&&rawKey.length<=128&&/^[A-Za-z0-9._:-]+$/.test(rawKey),1004);
 const payloadHash=createHash('sha256').update(canonicalJson(c.body??{})).digest('hex');
 return tx(async()=>{
  await sql('select pg_advisory_xact_lock(hashtextextended($1,0))',[c.actor.id+':'+operation+':'+rawKey]);
  const existing=await one('select payload_hash,response_data from api_idempotency_keys where actor_id=$1 and operation=$2 and idempotency_key=$3',[c.actor.id,operation,rawKey]);
  if(existing){
   check(existing.payload_hash===payloadHash,1010);
   return existing.response_data as T;
  }
  const result=await fn();
  await sql('insert into api_idempotency_keys(actor_id,operation,idempotency_key,payload_hash,response_data) values($1,$2,$3,$4,$5::jsonb)',[c.actor.id,operation,rawKey,payloadHash,JSON.stringify(result??{})]);
  return result;
 });
}

export function configuredClinicBranch():number|null{
 const raw=process.env.MAYDAY_CLINIC_BRANCH_ID;
 if(!raw||!/^\d+$/.test(raw.trim()))return null;
 const n=Number(raw.trim());
 return Number.isSafeInteger(n)&&n>0?n:null;
}

export async function staffBranch(personId:number):Promise<number|null>{
 const r=await one('select ma_chi_nhanh from nhanvien where ma_nhan_vien=$1',[personId]);
 return r?.ma_chi_nhanh==null?null:Number(r.ma_chi_nhanh);
}

export async function accountBranch(accountId:number|null|undefined):Promise<number|null>{
 if(accountId==null)return null;
 const r=await one('select nv.ma_chi_nhanh from taikhoan a join nhanvien nv on nv.ma_nhan_vien=a.ma_nguoi where a.ma_tai_khoan=$1',[Number(accountId)]);
 return r?.ma_chi_nhanh==null?null:Number(r.ma_chi_nhanh);
}

export async function recordEffectiveBranch(rec:{assigned_doctor_id?:any,created_by?:any}):Promise<number|null>{
 const assigned=await accountBranch(rec.assigned_doctor_id);
 if(assigned!=null)return assigned;
 const creator=await accountBranch(rec.created_by);
 if(creator!=null)return creator;
 return configuredClinicBranch();
}

export async function assertRecordScope(actor:Actor,rec:{patient_id?:any,owner?:any,assigned_doctor_id?:any,created_by?:any}):Promise<void>{
 if(actor.role==='admin')return;
 if(actor.role==='patient'){
  check(Number(rec.patient_id??rec.owner)===actor.id,1009);
  return;
 }
 check(actor.role==='doctor'||actor.role==='nurse',1009);
 const recBranch=await recordEffectiveBranch(rec);
 if(recBranch==null)return;
 const actorBr=await staffBranch(actor.person);
 check(actorBr!=null&&actorBr===recBranch,1009);
}

async function patientScopedBranches(patientPersonId:number,defaultBranch:number|null):Promise<number[]>{
 const branches=await sql(`select distinct coalesce(
  (select nv.ma_chi_nhanh from taikhoan td join nhanvien nv on nv.ma_nhan_vien=td.ma_nguoi where td.ma_tai_khoan=h.assigned_doctor_id),
  (select nv.ma_chi_nhanh from taikhoan tc join nhanvien nv on nv.ma_nhan_vien=tc.ma_nguoi where tc.ma_tai_khoan=h.created_by),
  $2::bigint
 ) as branch_id
 from hosobenhan h where h.ma_benh_nhan=$1 and h.deleted_at is null`,[patientPersonId,defaultBranch]);
 return branches.map(r=>r.branch_id==null?null:Number(r.branch_id)).filter((b):b is number=>b!=null);
}

export async function assertPatientScope(actor:Actor,targetUserId:number):Promise<void>{
 if(actor.role==='admin'||actor.id===targetUserId)return;
 if(actor.role==='patient')fail(1009);
 check(actor.role==='doctor'||actor.role==='nurse',1009);
 const actorBr=await staffBranch(actor.person);
 const target=await one('select a.ma_nguoi,v.ten_vai_tro,nv.ma_chi_nhanh as staff_branch from taikhoan a join vaitro v using(ma_vai_tro) left join nhanvien nv on nv.ma_nhan_vien=a.ma_nguoi where a.ma_tai_khoan=$1 and a.deleted_at is null',[targetUserId]);
 if(!target)return;
 if(target.ten_vai_tro!=='benh_nhan'){
  if(target.staff_branch!=null)check(actorBr!=null&&actorBr===Number(target.staff_branch),1009);
  return;
 }
 const defaultBranch=configuredClinicBranch();
 const scopedBranches=await patientScopedBranches(target.ma_nguoi,defaultBranch);
 if(scopedBranches.length>0){
  check(actorBr!=null&&scopedBranches.includes(actorBr),1009);
  return;
 }
 if(defaultBranch!=null)check(actorBr!=null&&actorBr===defaultBranch,1009);
}

export async function isRecordIdInStaffScope(actor:Actor,recordId:any,patientPersonId?:number):Promise<boolean>{
 if(actor.role==='admin')return true;
 if(actor.role!=='doctor'&&actor.role!=='nurse')return false;
 const defaultBranch=configuredClinicBranch();
 const actorBr=await staffBranch(actor.person);
 if(recordId==null||recordId===''){
  // Conservative rule: unlinked items cannot prove scope when clinic branch is configured
  // or when the patient has records in another branch.
  if(defaultBranch!=null)return false;
  if(patientPersonId!=null){
   const scoped=await patientScopedBranches(patientPersonId,null);
   if(scoped.some(b=>actorBr==null||b!==actorBr))return false;
  }
  return true;
 }
 const rec=await one('select h.assigned_doctor_id,h.created_by from hosobenhan h where h.ma_ho_so=$1 and h.deleted_at is null',[Number(recordId)]);
 if(!rec)return false;
 const recBranch=await recordEffectiveBranch(rec);
 if(recBranch==null)return defaultBranch==null;
 return actorBr!=null&&actorBr===recBranch;
}

export async function isAttachmentInScope(actor:Actor,file:{ma_tep_dinh_kem:any,ma_tai_khoan:any,ma_ho_so?:any}):Promise<boolean>{
 if(actor.role==='admin'||actor.id===Number(file.ma_tai_khoan))return true;
 if(actor.role!=='doctor'&&actor.role!=='nurse')return false;
 const linkedRecordIds=new Set<number>();
 if(file.ma_ho_so!=null)linkedRecordIds.add(Number(file.ma_ho_so));
 const linked=await sql(`select a.medical_record_id as rid from answer_images i join answers a on a.answer_id=i.answer_id where i.attachment_id=$1
  union
  select coalesce(e.ma_ho_so,e.ma_ho_so_man) as rid from anhchuptonthuong p join dottonthuongda e on e.ma_dot_ton_thuong_da=p.ma_dot_ton_thuong_da where p.ma_tep_dinh_kem=$1`,[file.ma_tep_dinh_kem]);
 for(const row of linked)if(row.rid!=null)linkedRecordIds.add(Number(row.rid));
 if(linkedRecordIds.size>0){
  for(const rid of linkedRecordIds){
   if(await isRecordIdInStaffScope(actor,rid))return true;
  }
  return false;
 }
 // No linked record: conservative deny when branch scope is configured, or if owner is a patient with foreign-branch records.
 const defaultBranch=configuredClinicBranch();
 if(defaultBranch!=null)return false;
 const actorBr=await staffBranch(actor.person);
 const owner=await one('select a.ma_nguoi,v.ten_vai_tro,nv.ma_chi_nhanh as staff_branch from taikhoan a join vaitro v using(ma_vai_tro) left join nhanvien nv on nv.ma_nhan_vien=a.ma_nguoi where a.ma_tai_khoan=$1 and a.deleted_at is null',[Number(file.ma_tai_khoan)]);
 if(!owner)return false;
 if(owner.ten_vai_tro!=='benh_nhan'){
  return owner.staff_branch==null||(actorBr!=null&&actorBr===Number(owner.staff_branch));
 }
 const scoped=await patientScopedBranches(owner.ma_nguoi,null);
 if(scoped.some(b=>actorBr==null||b!==actorBr))return false;
 return true;
}

export async function assertAttachmentScope(actor:Actor,file:{ma_tep_dinh_kem:any,ma_tai_khoan:any,ma_ho_so?:any}):Promise<void>{
 check(await isAttachmentInScope(actor,file),1009);
}
