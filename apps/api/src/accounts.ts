import {adminOverview} from './admin-overview';
import {searchSql,searchText} from './search'
import {Actor,Context,one,sql,tx,check,required,fail,str,id,int,testing,testFile,hasColumn} from './core';
import {JwtService} from '@nestjs/jwt';
import {compare,hash} from 'bcryptjs';
import {createHmac,randomBytes,randomInt,createHash} from 'node:crypto';
import {existsSync,writeFileSync,readFileSync} from 'node:fs';
import {nativeRecordFrom,usesNativeRecords} from './native';

const jwt=new JwtService({secret:process.env.JWT_SECRET});
const roles:Record<string,string>={benh_nhan:'patient',bac_si:'doctor',dieu_duong:'nurse',admin:'admin',ky_thuat_vien:'technician'};
const roleKey=(name:string)=>Object.hasOwn(roles,name)?roles[name]:name;
const sexes:Record<string,string>={male:'Nam',female:'Nu',other:'Khac'};
const key=(s:string)=>createHash('sha256').update(s).digest();
const passwordHash=(s:string)=>hash(s,testing?4:12);
const failures=new Map<number,{at:number,n:number}>();
const phone=(p:any)=>{check(typeof p==='string',1003);check(/^0[35789]\d{8}$/.test(p));return p};
function password(s:any){check(typeof s==='string',1003);check(s.trim()&&s.length>=6&&s.length<=64&&Buffer.byteLength(s)<=72);return s}
function sex(s:any){if(s==null)return null;check(typeof s==='string',1003);check(Object.hasOwn(sexes,s));return sexes[s]}
function active(v:any){check(Number.isInteger(v),1003);check(v===1||v===0);return Boolean(v)}
// The original cloud schema has no soft-delete column. A migrated account
// must still be excluded whenever that column contains a timestamp.
const visibleAccount="to_jsonb(a)->>'deleted_at' is null";
const userQuery=`select a.ma_tai_khoan user_id,a.ma_vai_tro role_id,a.trang_thai_hoat_dong::int is_active,a.thoi_diem_tao created_at,a.thoi_diem_cap_nhat updated_at,
 n.ho_ten full_name,n.so_dien_thoai phone,case n.gioi_tinh when 'Nam' then 'male' when 'Nu' then 'female' when 'Khac' then 'other' end gender,
 extract(year from n.ngay_sinh)::int year_of_birth,n.dia_chi_so_nha_thon_pho hamlet_address,n.dia_chi_xa_phuong commune_address,n.dia_chi_tinh_tp city_address,
 coalesce(to_jsonb(b)->>'api_career',b.nghe_nghiep) career,b.dan_toc ethnic,b.bhyt_so_the health_insurance_number,b.bhyt_gia_tri_den health_insurance_validate,
 b.nguoi_nha_ho_ten_dia_chi next_of_kin_name,b.nguoi_nha_so_dien_thoai next_of_kin_phone,to_jsonb(b)->>'work_place' work_place,a.thoi_diem_tao first_visit,
 v.ma_chi_nhanh branch_id,(to_jsonb(v)->>'ma_khoa_phong')::bigint department_id,(to_jsonb(v)->>'ma_phong_kham')::bigint room_id
 from taikhoan a join nguoi n using(ma_nguoi) left join benhnhan b on b.ma_benh_nhan=n.ma_nguoi left join nhanvien v on v.ma_nhan_vien=n.ma_nguoi where ${visibleAccount}`;
async function user(uid:number){
 const row=await one(`select profile.*,r.ten_vai_tro from (${userQuery} and a.ma_tai_khoan=$1) profile
  join vaitro r on r.ma_vai_tro=profile.role_id`,[uid]);
 check(row,9992);
 const {ten_vai_tro,...profile}=row;
 return {...profile,role_key:roleKey(ten_vai_tro)};
}
async function account(p:string){
 const a=await one(`select a.*,n.ho_ten full_name,n.so_dien_thoai phone from taikhoan a join nguoi n using(ma_nguoi) where a.ten_dang_nhap=$1 and ${visibleAccount}`,[phone(p)]);check(a,9992);check(a.trang_thai_hoat_dong,1009);return a
}
export async function authenticate(header?:string):Promise<Actor>{
 const token=header?.match(/^Bearer ([^ ]+)$/)?.[1];check(token,9998);
 let data;try{data=jwt.verify(token,{algorithms:['HS256']})}catch{fail(9998)}
 check(data.sub&&data.sid,9998);
 const a=await one(`select a.*,r.ten_vai_tro,fn_phien_con_hieu_luc(p.ma_phien_dang_nhap) valid from taikhoan a join vaitro r using(ma_vai_tro) join phiendangnhap p using(ma_tai_khoan) where a.ma_tai_khoan=$1 and p.ma_phien_dang_nhap=$2 and ${visibleAccount}`,[data.sub,data.sid]);
 check(a,9998);check(a.trang_thai_hoat_dong,1009);check(a.valid,9998);
 return {id:a.ma_tai_khoan,person:a.ma_nguoi,role:roleKey(a.ten_vai_tro),roleId:a.ma_vai_tro,sid:data.sid}
}
function tokens(sub:number,sid:number,refresh_token:string){
 return {token:jwt.sign({sub,sid},{expiresIn:3600}),expired:'3600',refresh_token}
}
async function login(b:any){
 required(b,'phone','password');check(typeof b.password==='string',1003);
 const a=await account(b.phone),uid=a.ma_tai_khoan;
 let n=failures.get(uid);if(n&&Date.now()-n.at>60000)n=undefined;
 check(!n||n.n<5,1009);
 if(!await compare(b.password,a.mat_khau_ma_hoa)){
  const count=(n?.n??0)+1;failures.set(uid,{at:Date.now(),n:count});fail(count>=5?1009:9995)
 }
 failures.delete(uid);
 const refresh=randomBytes(32).toString('hex');
 const {sid}=await one("select fn_tao_phien_dang_nhap($1,$2,'WEB') sid",[uid,key(refresh)]);
 return {...tokens(uid,sid,refresh),user_info:{user_id:uid,full_name:a.full_name,phone:a.phone,role_id:a.ma_vai_tro}}
}
async function refresh(b:any,expectedSid?:string){
 required(b,'refresh_token');check(typeof b.refresh_token==='string',1003)
 if(expectedSid!==undefined){
  const existing=await one('select ma_phien_dang_nhap from refreshtoken where token_hash=$1',[key(b.refresh_token)]);
  check(existing&&String(existing.ma_phien_dang_nhap)===expectedSid,9998);
 }
 const raw=randomBytes(32).toString('hex');
 const {status}=await one('select fn_lam_moi_refresh_token($1,$2) status',[key(b.refresh_token),key(raw)]);check(status==='OK',9998);
 const r=await one('select p.ma_tai_khoan,p.ma_phien_dang_nhap from refreshtoken r join phiendangnhap p using(ma_phien_dang_nhap) where r.token_hash=$1',[key(raw)]);
 return tokens(r.ma_tai_khoan,r.ma_phien_dang_nhap,raw)
}
const HARDCODED_OTP='000000';
const browserCookieName='mayday_web_refresh';
const browserCookieOptions={path:'/api/auth',httpOnly:true,secure:true,sameSite:'strict' as const};
export const browserAuthPaths=new Set(['/auth/browser-session','/auth/login','/auth/refresh-token','/auth/logout']);

export async function browserAuth(c:Context,headers:{cookie?:string;site?:string}){
 const {path,method,body,res}=c;
 check(!headers.site||headers.site==='same-origin',1009);
 res.setHeader('Cache-Control','private, no-store');
 const matches=(headers.cookie??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(browserCookieName+'='));
 const raw=matches.length===1?matches[0].slice(browserCookieName.length+1):'';
 const cookie=/^[a-f0-9]{64}$/.test(raw)?raw:null;
 if(path==='/auth/browser-session'&&method==='GET')return {available:cookie!==null};
 check(method==='POST',9992);
 const expected=body.session_id;
 if(expected!==undefined)check(typeof expected==='string'&&/^\d+$/.test(expected));
 if(path==='/auth/logout'){
  if(cookie){
   // Do not revoke a different account opened in another tab; revoke by current
   // refresh token so logout also works after the in-memory access token expired.
   const row=await one(`select p.ma_phien_dang_nhap sid,p.ma_tai_khoan uid,a.ma_nguoi person,
     r.thoi_diem_da_su_dung is null and r.thoi_diem_het_han>clock_timestamp() as current
     from refreshtoken r join phiendangnhap p using(ma_phien_dang_nhap)
     join taikhoan a using(ma_tai_khoan) where r.token_hash=$1 and ${visibleAccount}`,[key(cookie)]);
   if(row&&expected!==undefined&&String(row.sid)!==expected)return {};
   if(row?.current)await revokeSession(row.sid,row.uid,row.person,false);
  }
  res.clearCookie(browserCookieName,browserCookieOptions);
  return {};
 }
 let result;
 if(path==='/auth/login')result=await login(body);
 else if(path==='/auth/refresh-token'){
  check(cookie,9998);
  result=await refresh({refresh_token:cookie},expected);
 }else fail(9992);
 const {refresh_token,...client}=result;
 // Read the exact DB session identity (not a token) for per-tab account binding.
 const row=await one('select ma_phien_dang_nhap from refreshtoken where token_hash=$1',[key(refresh_token)]);
 check(row,9998);
 res.cookie(browserCookieName,refresh_token,browserCookieOptions);
 return {...client,browser_session:String(row.ma_phien_dang_nhap)};
}

async function revokeSession(sid:number,uid:number,person:number,strict=true){
 return tx(async()=>{
  const r=await one("select fn_thu_hoi_phien($1,$2,'DANG_XUAT',$3) done",[sid,uid,person]);
  if(strict)check(r.done,9998);
  const {hasApiTokens}=await one(`select to_regclass('user_fcm_tokens') is not null as "hasApiTokens"`);
  if(hasApiTokens)await sql('delete from user_fcm_tokens where session_id=$1 and user_id=$2',[sid,uid]);
  return {};
 });
}
async function otp(b:any,reset:boolean){
 required(b,'phone',...(reset?['otp','new_password']:[]));
 if(reset){password(b.new_password);check(typeof b.otp==='string',1003);check(/^\d{6}$/.test(b.otp))}
 const a=await account(b.phone),uid=a.ma_tai_khoan;
 if(await usesNativeRecords())return nativeOtp(b,reset);
 const clock=testFile('clock-ms.txt'), now=new Date(Date.now()+(clock&&existsSync(clock)?Number(readFileSync(clock,'utf8')):0));
 const digest=(otp:string,nonce:Buffer)=>createHmac('sha256',process.env.JWT_SECRET!).update(nonce).update(uid+':'+otp).digest();
 const result=await tx(async()=>{
 await one('select ma_tai_khoan from taikhoan where ma_tai_khoan=$1 for update',[uid]);
 if(!reset){
 const file=testFile('otp-'+b.phone+'.txt');
 if(file)check(!existsSync(testFile('otp-failure')!),9999);
 const count=await one("select count(*) n from refreshtoken where ma_tai_khoan=$1 and thoi_diem_tao>$2::timestamptz-interval '10 minutes'",[uid,now]);check(count.n<5,1009);
 await sql('update refreshtoken set thoi_diem_da_su_dung=greatest(thoi_diem_tao,$2) where ma_tai_khoan=$1 and thoi_diem_da_su_dung is null',[uid,now]);
 const value=HARDCODED_OTP,nonce=randomBytes(16);
 await sql("insert into refreshtoken(ma_tai_khoan,token_hash,thoi_diem_tao,thoi_diem_het_han,otp_nonce) values($1,$2,$3,$3::timestamptz+interval '10 minutes',$4)",[uid,digest(value,nonce),now,nonce]);
 if(file)writeFileSync(file,value,{mode:0o600});
 return true;
 }
 const existing=await one('select otp_nonce from refreshtoken where ma_tai_khoan=$1 and thoi_diem_da_su_dung is null',[uid])
 if(!existing?.otp_nonce)return false
 const r=await one('update refreshtoken set attempts=attempts+1,thoi_diem_da_su_dung=case when token_hash=$2 then $3::timestamptz end where ma_tai_khoan=$1 and attempts<5 and thoi_diem_da_su_dung is null and thoi_diem_het_han>$3 returning thoi_diem_da_su_dung',[uid,digest(b.otp,existing.otp_nonce),now]);
 if(!r?.thoi_diem_da_su_dung)return false;
 await sql('update taikhoan set mat_khau_ma_hoa=$2 where ma_tai_khoan=$1',[uid,await passwordHash(b.new_password)]);return true;
 });
 check(result,9993);return {}
}
async function nativeOtp(b:any, reset:boolean){
 const digest=(code:string)=>createHmac('sha256',process.env.JWT_SECRET!).update('native-otp:'+b.phone+':'+code).digest();
 if(reset){
  const next=await passwordHash(b.new_password);
  const {status}=await one('select fn_dat_lai_mat_khau($1,$2,$3) as status',[b.phone,digest(b.otp),next]);
  check(status==='OK',9993);
  return {};
 }
 const file=testFile('otp-'+b.phone+'.txt');
 if(file)check(!existsSync(testFile('otp-failure')!),9999);
 return tx(async()=>{
  const otp=HARDCODED_OTP;
  const row=await one('select ket_qua from fn_tao_ma_khoi_phuc($1,$2)',[b.phone,digest(otp)]);
  check(row.ket_qua==='OK',row.ket_qua==='KHONG_TIM_THAY'?9992:1009);
  if(file)writeFileSync(file,otp,{mode:0o600});
  return {};
 });
}
async function assignment(b:any){
 required(b,'branch_id','department_id');const br=int(b.branch_id),dep=int(b.department_id),room=b.room_id==null?null:int(b.room_id);
 check(await one('select 1 from chinhanh where ma_chi_nhanh=$1',[br]),9992)
 const d=await one('select * from khoaphong where ma_khoa_phong=$1',[dep]);check(d,9992);check(d.ma_chi_nhanh===br);
 if(room){const r=await one('select * from phongkham where ma_phong_kham=$1',[room]);check(r,9992);check(r.ma_khoa_phong===dep)}
 return [br,dep,room];
}
async function register(b:any,mode:'signup'|'staff'|'admin'|'doctor'){
 const patientRegistration=mode==='signup'||mode==='doctor';
 required(b,'full_name','phone','password',...(patientRegistration?[]:['role_id']));
 if(mode==='signup'&&b.otp!==undefined){check(typeof b.otp==='string',1003);check(/^\d{6}$/.test(b.otp)&&b.otp===HARDCODED_OTP,9993);}
 const name=str(b.full_name,100),mobile=phone(b.phone),hash=await passwordHash(password(b.password)),gender=sex(b.gender);
 const role=patientRegistration?await one("select * from vaitro where ten_vai_tro='benh_nhan'"):await one('select * from vaitro where ma_vai_tro=$1',[int(b.role_id)]);
 check(role,9992);check(role.ten_vai_tro!=='admin');
 const isPatient=role.ten_vai_tro==='benh_nhan';
 if(mode==='staff')check(!isPatient);
 const job=mode==='staff'?await assignment(b):null;
 return tx(async()=>{
 const birth=mode!=='doctor'||b.year_of_birth==null?null:`${birthYear(b.year_of_birth)}-01-01`;
 const person=await one('insert into nguoi(ho_ten,so_dien_thoai,gioi_tinh,ngay_sinh) values ($1,$2,$3,$4) returning ma_nguoi',[name,mobile,gender,birth]);
 const acc=await one('insert into taikhoan(ma_nguoi,ma_vai_tro,ten_dang_nhap,mat_khau_ma_hoa,trang_thai_hoat_dong) values ($1,$2,$3,$4,$5) returning ma_tai_khoan',[person.ma_nguoi,role.ma_vai_tro,mobile,hash,mode==='admin'&&b.is_active!==undefined?active(b.is_active):true]);
 if(isPatient)await sql('insert into benhnhan(ma_benh_nhan) values ($1)',[person.ma_nguoi]);
 if(job)await sql('insert into nhanvien(ma_nhan_vien,ma_chi_nhanh,ma_khoa_phong,ma_phong_kham) values ($1,$2,$3,$4)',[person.ma_nguoi,...job]);
 return user(acc.ma_tai_khoan)
 })
}
function birthYear(value:any){
 const year=id(value);
 check(year>=1900&&year<=new Date().getFullYear());
 return year;
}
// docpat02: the doctor may fill the patient's basic administrative details at
// creation. They are saved with the same checks and columns as a profile edit,
// in the same transaction, so a bad value never leaves a half-created account.
const createPatientExtras=['career','ethnic','hamlet_address','commune_address','city_address','work_place',
 'health_insurance_number','health_insurance_validate','next_of_kin_name','next_of_kin_phone'];
async function createPatient(b:any){
 const extra:Record<string,unknown>={};
 for(const k of createPatientExtras)if(b?.[k]!=null&&b[k]!=='')extra[k]=b[k];
 // The native schema has no work-place column; keep the account creatable.
 if('work_place' in extra&&!await hasColumn('benhnhan','work_place'))delete extra.work_place;
 return tx(async()=>{
  const created=await register(b,'doctor');
  return Object.keys(extra).length?edit(created.user_id,extra):created;
 });
}
async function doctorPatients(c:Context){
 const {actor,method,body,query}=c;
 check(actor.role==='doctor',1009);
 const {branch}=await one('select ma_chi_nhanh as branch from nhanvien where ma_nhan_vien=$1',[actor.person])??{};
 check(branch!=null,1009);
 if(method==='POST')return createPatient(body);
 check(method==='GET',9992);
 const page=id(query.page??1),limit=id(query.limit??20);
 check(limit<=100&&Number.isSafeInteger(page*limit));
 const sorting=query.sort??'newest';
 check(sorting==='name_asc'||sorting==='name_desc'||sorting==='newest'||sorting==='oldest');
 const order=sorting==='name_asc'?'full_name asc,user_id asc'
   :sorting==='name_desc'?'full_name desc,user_id desc'
   :sorting==='oldest'?'registered_at asc nulls last,user_id asc':'registered_at desc nulls last,user_id desc';
 const registeredAt=(sorting==='newest'||sorting==='oldest') && await hasColumn('taikhoan','thoi_diem_tao')
   ?'a.thoi_diem_tao':'null::timestamptz';
 const raw=query.keyword==null?'':str(query.keyword,100);
 const keyword=searchText(raw);
 const words=keyword.split(/\s+/).filter(Boolean);
 const phoneDigits=/^[0-9 +().-]+$/.test(raw)?raw.replace(/[^0-9]/g,''):'';
 const gender=query.gender==null?null:sex(query.gender);
 const min=query.min_year==null?null:birthYear(query.min_year),max=query.max_year==null?null:birthYear(query.max_year);
 check(min==null||max==null||min<=max);
 const native=await usesNativeRecords();
 const visits=native?`select distinct h.ma_benh_nhan as person,coalesce(nv.ma_chi_nhanh,intake.ma_chi_nhanh,prior.ma_chi_nhanh) as branch ${nativeRecordFrom}
   where h.trang_thai<>'cancelled'`:`select h.ma_benh_nhan as person,coalesce(doctor.ma_chi_nhanh,creator.ma_chi_nhanh) as branch from hosobenhan h
   left join taikhoan d on d.ma_tai_khoan=h.assigned_doctor_id left join nhanvien doctor on doctor.ma_nhan_vien=d.ma_nguoi
   left join taikhoan c on c.ma_tai_khoan=h.created_by left join nhanvien creator on creator.ma_nhan_vien=c.ma_nguoi
   where h.deleted_at is null and h.trang_thai<>'cancelled'`;
 const filtered=`with visits as (${visits})
  select a.ma_tai_khoan as user_id,n.ho_ten as full_name,n.so_dien_thoai as phone,
   ${registeredAt} as registered_at,
   case n.gioi_tinh when 'Nam' then 'male' when 'Nu' then 'female' when 'Khac' then 'other' end as gender,
   extract(year from n.ngay_sinh)::int as year_of_birth,
   extract(year from age((now() at time zone 'Asia/Ho_Chi_Minh')::date,n.ngay_sinh))::int as patient_age
  from benhnhan b join nguoi n on n.ma_nguoi=b.ma_benh_nhan join taikhoan a using(ma_nguoi)
  where ${visibleAccount} and a.trang_thai_hoat_dong and (
    exists(select 1 from visits where person=b.ma_benh_nhan and branch=$1)
    or ($6<>'' and n.so_dien_thoai=$6 and not exists(select 1 from visits where person=b.ma_benh_nhan)))
   and (not exists (
       select 1 from unnest($7::text[]) as q(term)
       where strpos(${searchSql('n.ho_ten')},q.term)=0
         and strpos(${searchSql("to_jsonb(b)->>'ma_his'")},q.term)=0
     ) or ($6<>'' and strpos(n.so_dien_thoai,$6)>0)
     or a.ma_tai_khoan::text=ltrim(regexp_replace($2,'^(bn[- #]*|#)',''),'0'))
   and ($3::text is null or n.gioi_tinh=$3)
   and ($4::int is null or extract(year from n.ngay_sinh) between $4 and $5)`;
 const params=[branch,keyword,gender,min??max,max??min,phoneDigits,words];
 const {total}=await one(`select count(*) as total from (${filtered}) matched`,params);
 const rows=await sql(`${filtered} order by ${order} limit $8 offset $9`,[...params,limit,(page-1)*limit]);
 c.extra.total=total;
 return {items:rows.map(({registered_at,...row})=>({...row,patient_id:row.user_id})),total,total_records:total,page,limit,sort_applied:sorting};
}
async function edit(uid:number,b:any,admin=false){
 const current=await one(`select a.*,v.ten_vai_tro from taikhoan a join vaitro v using(ma_vai_tro) where ma_tai_khoan=$1 and ${visibleAccount}`,[uid]);check(current,9992)
 const fields:Record<string,string>={full_name:'ho_ten',gender:'gioi_tinh',year_of_birth:'ngay_sinh',city_address:'dia_chi_tinh_tp',commune_address:'dia_chi_xa_phuong',hamlet_address:'dia_chi_so_nha_thon_pho'}
 const patient:Record<string,string>={career:'api_career',ethnic:'dan_toc',health_insurance_number:'bhyt_so_the',health_insurance_validate:'bhyt_gia_tri_den',next_of_kin_phone:'nguoi_nha_so_dien_thoai',next_of_kin_name:'nguoi_nha_ho_ten_dia_chi',work_place:'work_place'}
 const keys=Object.keys(b).filter(k=>admin?['full_name','gender','role_id','is_active'].includes(k):Object.hasOwn(fields,k)||Object.hasOwn(patient,k));check(keys.length,1002)
 return tx(async()=>{
 for(const k of keys){
 let v=b[k];
 if(k==='role_id'){
 const r=await one('select * from vaitro where ma_vai_tro=$1',[int(v)]);check(r,9992);check((r.ten_vai_tro==='benh_nhan')===(current.ten_vai_tro==='benh_nhan')&&r.ten_vai_tro!=='admin');
 await sql('update taikhoan set ma_vai_tro=$2 where ma_tai_khoan=$1',[uid,v]);continue;
 }
 if(k==='is_active'){await sql('update taikhoan set trang_thai_hoat_dong=$2 where ma_tai_khoan=$1',[uid,active(v)]);continue}
 if(k==='gender')v=sex(v);
 else if(k==='full_name')v=str(v,100);
 else if(v!==null){
 if(k==='year_of_birth'){check(Number.isInteger(v),1003);check(v>=1900&&v<=new Date().getFullYear());v+='-01-01'}
 else {v=str(v);if(k==='next_of_kin_phone')phone(v);if(k==='health_insurance_validate')check(/^\d{4}-\d{2}-\d{2}$/.test(v))}
 }
 if(fields[k])await sql('update nguoi set '+fields[k]+'=$2 where ma_nguoi=$1',[current.ma_nguoi,v]);
 else {
 if(k==='career'){
  const field=await hasColumn('benhnhan','api_career')?'api_career=$2,nghe_nghiep=case when $2::text is null then null else nghe_nghiep end':'nghe_nghiep=$2';
  await sql('update benhnhan set '+field+' where ma_benh_nhan=$1',[current.ma_nguoi,v]);
 }
 else await sql('update benhnhan set '+patient[k]+'=$2 where ma_benh_nhan=$1',[current.ma_nguoi,v]);
 }
 }
 return user(uid)
 })
}
export async function accounts(c:Context){
 const {method:m,path,actor:a,body:b,parts:p,query:q}=c;
 if(m==='POST'){
 if(path==='/auth/login')return login(b)
 if(path==='/auth/refresh-token')return refresh(b)
 if(path==='/auth/signup')return register(b,'signup')
 if(path==='/auth/forgot-password'||path==='/auth/reset-password')return otp(b,path.endsWith('/reset-password'))
 if(path==='/auth/logout')return revokeSession(a.sid,a.id,a.person);
 if(path==='/auth/change-password'){
 required(b,'old_password','new_password','confirm_password')
 check(typeof b.old_password==='string'&&typeof b.confirm_password==='string',1003);
 check(password(b.new_password)===b.confirm_password&&b.new_password!==b.old_password)
 const r=await one('select mat_khau_ma_hoa from taikhoan where ma_tai_khoan=$1',[a.id]);
 check(await compare(b.old_password,r.mat_khau_ma_hoa),9995)
 await sql('update taikhoan set mat_khau_ma_hoa=$2 where ma_tai_khoan=$1',[a.id,await passwordHash(b.new_password)]);return {}
 }
 }
 if(path==='/profile'&&m==='GET')return user(a.id);
 if(path==='/profile'&&m==='PUT')return edit(a.id,b);
 if(path==='/doctor/patients')return doctorPatients(c);
 check(a.role==='admin',1009)
 if(path==='/auth/create-staff'&&m==='POST')return register(b,'staff')
 if(p[0]==='admin'&&p[1]==='overview'&&p.length===2)return adminOverview(c)
 check(p[0]==='admin'&&p[1]==='users',9992)
 if(p.length===2){
 if(m==='POST')return register(b,'admin');
 check(m==='GET',9992);
 const page=id(q.page??1),limit=id(q.limit??20),rid=q.role_id===undefined?null:id(q.role_id);
 check(limit<=100 && Number.isSafeInteger(page*limit));
 const status=q.active??'';
 check(typeof status==='string' && ['','0','1'].includes(status));
 const raw=q.keyword??'';
 check(typeof raw==='string',1003); check(raw.length<=100);
 const keyword=raw.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
 const digits=keyword && /^[0-9\s.()-]+$/.test(keyword)?keyword.replace(/\D/g,''):'';
 // No extension or schema change: strip Vietnamese tone/vowel combining marks after NFD.
 const foldedName=`lower(translate(normalize(n.ho_ten,NFD),'đĐ\u0300\u0301\u0303\u0309\u0323\u0306\u0302\u031b','dd'))`;
 const filter=` and ($1::bigint is null or a.ma_vai_tro=$1)
   and ($2::text='' or strpos(${foldedName},$2)>0 or a.ma_tai_khoan::text=$2 or ($3::text<>'' and strpos(n.so_dien_thoai,$3)>0))
   and ($4::boolean is null or a.trang_thai_hoat_dong=$4)`;
 const sort=q.sort??'';
 const orders:Record<string,string>={'':'a.thoi_diem_tao desc nulls last,user_id desc',newest:'a.thoi_diem_tao desc nulls last,user_id desc',
   oldest:'a.thoi_diem_tao asc nulls last,user_id asc',name_asc:`${foldedName} collate "C" asc nulls last,user_id asc`,
   name_desc:`${foldedName} collate "C" desc nulls last,user_id asc`};
 check(typeof sort==='string'&&Object.hasOwn(orders,sort),1004);
 if(sort)c.extra.sort_applied=sort;
 const params=[rid,keyword,digits,status===''?null:status==='1'];
 c.extra.total=(await one(`select count(*) total from taikhoan a join nguoi n using(ma_nguoi) where ${visibleAccount}${filter}`,params)).total;
 return sql(userQuery+filter+` order by ${orders[sort]} limit $5 offset $6`,[...params,limit,(page-1)*limit])
 }
 const uid=id(p[2])
 if(p.length===3&&m==='GET')return user(uid)
 if(m==='PUT'&&p[3]==='assign'){
 const job=await assignment(b)
 check(await one(`update nhanvien set ma_chi_nhanh=$2,ma_khoa_phong=$3,ma_phong_kham=$4 where ma_nhan_vien=(select ma_nguoi from taikhoan a where ma_tai_khoan=$1 and ${visibleAccount}) returning *`,[uid,...job]),9992);return user(uid)
 }
 check(p.length===3,9992)
 if(m==='PUT'){check(uid!==a.id||(!('role_id' in b)&&b.is_active!==0),1009);return edit(uid,b,true)}
 if(m==='DELETE'){
 check(uid!==a.id,1009);
 if(await hasColumn('taikhoan','deleted_at')){
  check(await one('update taikhoan set deleted_at=now(),trang_thai_hoat_dong=false where ma_tai_khoan=$1 and deleted_at is null returning ma_nguoi',[uid]),9992);return {}
 }
 // Spec admin05 on the native schema (no soft-delete column): remove the account and what only it owns
 // (push devices, sessions, reset codes, its notifications). The person row, medical records and
 // attachments stay; attachments drop the account link through their ON DELETE SET NULL key.
 return tx(async()=>{
  check(await one('select 1 from taikhoan where ma_tai_khoan=$1 for update',[uid]),9992);
  await sql('delete from thietbinhanthongbao where ma_tai_khoan=$1',[uid]);
  // Refresh tokens hang off sessions (RESTRICT); clear them before the sessions themselves.
  await sql('delete from refreshtoken where ma_phien_dang_nhap in (select ma_phien_dang_nhap from phiendangnhap where ma_tai_khoan=$1)',[uid]);
  for(const table of ['phiendangnhap','makhoiphuc','thongbao'])
   await sql(`delete from ${table} where ma_tai_khoan=$1`,[uid]);
  await one('delete from taikhoan where ma_tai_khoan=$1 returning ma_tai_khoan',[uid]);
  return {};
 });
 }
 fail(9992)
}
