import {Actor,Context,one,sql,tx,check,required,fail,str,id,int,testing,testFile} from './core';
import {JwtService} from '@nestjs/jwt';
import {compare,hash} from 'bcryptjs';
import {createHmac,randomBytes,randomInt,createHash} from 'node:crypto';
import {existsSync,writeFileSync,readFileSync} from 'node:fs';

const jwt=new JwtService({secret:process.env.JWT_SECRET});
const roles:Record<string,string>={benh_nhan:'patient',bac_si:'doctor',dieu_duong:'nurse',admin:'admin',ky_thuat_vien:'technician'};
const sexes:Record<string,string>={male:'Nam',female:'Nu',other:'Khac'};
const key=(s:string)=>createHash('sha256').update(s).digest();
const passwordHash=(s:string)=>hash(s,testing?4:12);
const failures=new Map<number,{at:number,n:number}>();
const phone=(p:any)=>{check(typeof p==='string',1003);check(/^0[35789]\d{8}$/.test(p));return p};
function password(s:any){check(typeof s==='string',1003);check(s.trim()&&s.length>=6&&s.length<=64&&Buffer.byteLength(s)<=72);return s}
function sex(s:any){if(s==null)return null;check(typeof s==='string',1003);check(Object.hasOwn(sexes,s));return sexes[s]}
function active(v:any){check(Number.isInteger(v),1003);check(v===1||v===0);return Boolean(v)}
const userQuery=`select a.ma_tai_khoan user_id,a.ma_vai_tro role_id,a.trang_thai_hoat_dong::int is_active,a.thoi_diem_tao created_at,a.thoi_diem_cap_nhat updated_at,
 n.ho_ten full_name,n.so_dien_thoai phone,case n.gioi_tinh when 'Nam' then 'male' when 'Nu' then 'female' when 'Khac' then 'other' end gender,
 extract(year from n.ngay_sinh)::int year_of_birth,n.dia_chi_so_nha_thon_pho hamlet_address,n.dia_chi_xa_phuong commune_address,n.dia_chi_tinh_tp city_address,
 coalesce(b.api_career,b.nghe_nghiep) career,b.dan_toc ethnic,b.bhyt_so_the health_insurance_number,b.bhyt_gia_tri_den health_insurance_validate,
 b.nguoi_nha_ho_ten_dia_chi next_of_kin_name,b.nguoi_nha_so_dien_thoai next_of_kin_phone,b.work_place,a.thoi_diem_tao first_visit,
 v.ma_chi_nhanh branch_id,v.ma_khoa_phong department_id,v.ma_phong_kham room_id
 from taikhoan a join nguoi n using(ma_nguoi) left join benhnhan b on b.ma_benh_nhan=n.ma_nguoi left join nhanvien v on v.ma_nhan_vien=n.ma_nguoi where a.deleted_at is null`;
async function user(uid:number){return await one(userQuery+' and a.ma_tai_khoan=$1',[uid])??fail(9992)}
async function account(p:string){
 const a=await one('select * from taikhoan where ten_dang_nhap=$1 and deleted_at is null',[phone(p)]);check(a,9992);check(a.trang_thai_hoat_dong,1009);return a
}
export async function authenticate(header?:string):Promise<Actor>{
 const token=header?.match(/^Bearer ([^ ]+)$/)?.[1];check(token,9998);
 let data;try{data=jwt.verify(token,{algorithms:['HS256']})}catch{fail(9998)}
 check(data.sub&&data.sid,9998);
 const a=await one('select a.*,r.ten_vai_tro,fn_phien_con_hieu_luc(p.ma_phien_dang_nhap) valid from taikhoan a join vaitro r using(ma_vai_tro) join phiendangnhap p using(ma_tai_khoan) where a.ma_tai_khoan=$1 and p.ma_phien_dang_nhap=$2 and a.deleted_at is null',[data.sub,data.sid]);
 check(a,9998);check(a.trang_thai_hoat_dong,1009);check(a.valid,9998);
 return {id:a.ma_tai_khoan,person:a.ma_nguoi,role:roles[a.ten_vai_tro]??a.ten_vai_tro,roleId:a.ma_vai_tro,sid:data.sid}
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
 const {user_id,full_name,phone,role_id}=await user(uid);
 return {...tokens(uid,sid,refresh),user_info:{user_id,full_name,phone,role_id}}
}
async function refresh(b:any){
 required(b,'refresh_token');check(typeof b.refresh_token==='string',1003)
 const raw=randomBytes(32).toString('hex');
 const {status}=await one('select fn_lam_moi_refresh_token($1,$2) status',[key(b.refresh_token),key(raw)]);check(status==='OK',9998);
 const r=await one('select p.ma_tai_khoan,p.ma_phien_dang_nhap from refreshtoken r join phiendangnhap p using(ma_phien_dang_nhap) where r.token_hash=$1',[key(raw)]);
 return tokens(r.ma_tai_khoan,r.ma_phien_dang_nhap,raw)
}
async function otp(b:any,reset:boolean){
 required(b,'phone',...(reset?['otp','new_password']:[]));
 if(reset){password(b.new_password);check(typeof b.otp==='string',1003);check(/^\d{6}$/.test(b.otp))}
 const a=await account(b.phone),uid=a.ma_tai_khoan;
 const clock=testFile('clock-ms.txt'), now=new Date(Date.now()+(clock&&existsSync(clock)?Number(readFileSync(clock,'utf8')):0));
 const digest=(otp:string,nonce:Buffer)=>createHmac('sha256',process.env.JWT_SECRET!).update(nonce).update(uid+':'+otp).digest();
 const result=await tx(async()=>{
 await one('select ma_tai_khoan from taikhoan where ma_tai_khoan=$1 for update',[uid]);
 if(!reset){
 const file=testFile('otp-'+b.phone+'.txt');
 const provider=process.env.OTP_DELIVERY_URL;
 if(file)check(!existsSync(testFile('otp-failure')!),9999);
 else check(provider&&new URL(provider).protocol==='https:',9999);
 const count=await one("select count(*) n from refreshtoken where ma_tai_khoan=$1 and thoi_diem_tao>$2::timestamptz-interval '10 minutes'",[uid,now]);check(count.n<5,1009);
 await sql('update refreshtoken set thoi_diem_da_su_dung=greatest(thoi_diem_tao,$2) where ma_tai_khoan=$1 and thoi_diem_da_su_dung is null',[uid,now]);
 const value=String(randomInt(100000,1000000)),nonce=randomBytes(16);
 await sql("insert into refreshtoken(ma_tai_khoan,token_hash,thoi_diem_tao,thoi_diem_het_han,otp_nonce) values($1,$2,$3,$3::timestamptz+interval '10 minutes',$4)",[uid,digest(value,nonce),now,nonce]);
 if(file)writeFileSync(file,value,{mode:0o600});
 else {
 const response=await fetch(provider!,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'content-type':'application/json',...(process.env.OTP_DELIVERY_TOKEN?{authorization:'Bearer '+process.env.OTP_DELIVERY_TOKEN}:{})},body:JSON.stringify({phone:b.phone,otp:value,expires_in:600})});
 check(response.ok,9999);
 }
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
async function assignment(b:any){
 required(b,'branch_id','department_id');const br=int(b.branch_id),dep=int(b.department_id),room=b.room_id==null?null:int(b.room_id);
 check(await one('select 1 from chinhanh where ma_chi_nhanh=$1',[br]),9992)
 const d=await one('select * from khoaphong where ma_khoa_phong=$1',[dep]);check(d,9992);check(d.ma_chi_nhanh===br);
 if(room){const r=await one('select * from phongkham where ma_phong_kham=$1',[room]);check(r,9992);check(r.ma_khoa_phong===dep)}
 return [br,dep,room];
}
async function register(b:any,mode:'signup'|'staff'|'admin'){
 required(b,'full_name','phone','password',...(mode==='signup'?[]:['role_id']));
 const name=str(b.full_name,100),mobile=phone(b.phone),hash=await passwordHash(password(b.password)),gender=sex(b.gender);
 const role=mode==='signup'?await one("select * from vaitro where ten_vai_tro='benh_nhan'"):await one('select * from vaitro where ma_vai_tro=$1',[int(b.role_id)]);
 check(role,9992);check(role.ten_vai_tro!=='admin');
 const isPatient=role.ten_vai_tro==='benh_nhan';
 if(mode==='staff')check(!isPatient);
 const job=mode==='staff'?await assignment(b):null;
 return tx(async()=>{
 const person=await one('insert into nguoi(ho_ten,so_dien_thoai,gioi_tinh) values ($1,$2,$3) returning ma_nguoi',[name,mobile,gender]);
 const acc=await one('insert into taikhoan(ma_nguoi,ma_vai_tro,ten_dang_nhap,mat_khau_ma_hoa,trang_thai_hoat_dong) values ($1,$2,$3,$4,$5) returning ma_tai_khoan',[person.ma_nguoi,role.ma_vai_tro,mobile,hash,mode==='admin'&&b.is_active!==undefined?active(b.is_active):true]);
 if(isPatient)await sql('insert into benhnhan(ma_benh_nhan) values ($1)',[person.ma_nguoi]);
 if(job)await sql('insert into nhanvien(ma_nhan_vien,ma_chi_nhanh,ma_khoa_phong,ma_phong_kham) values ($1,$2,$3,$4)',[person.ma_nguoi,...job]);
 return user(acc.ma_tai_khoan)
 })
}
async function edit(uid:number,b:any,admin=false){
 const current=await one('select a.*,v.ten_vai_tro from taikhoan a join vaitro v using(ma_vai_tro) where ma_tai_khoan=$1 and deleted_at is null',[uid]);check(current,9992)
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
 if(k==='career')await sql('update benhnhan set api_career=$2,nghe_nghiep=case when $2::text is null then null else nghe_nghiep end where ma_benh_nhan=$1',[current.ma_nguoi,v]);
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
 if(path==='/auth/logout'){
 return tx(async()=>{
 const r=await one("select fn_thu_hoi_phien($1,$2,'DANG_XUAT',$3) done",[a.sid,a.id,a.person]);
 check(r.done,9998);
 await sql('delete from user_fcm_tokens where session_id=$1 and user_id=$2',[a.sid,a.id]);
 return {};
 })
 }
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
 check(a.role==='admin',1009)
 if(path==='/auth/create-staff'&&m==='POST')return register(b,'staff')
 check(p[0]==='admin'&&p[1]==='users',9992)
 if(p.length===2){
 if(m==='POST')return register(b,'admin');
 check(m==='GET',9992);
 const page=id(q.page??1),limit=id(q.limit??20),rid=q.role_id===undefined?null:id(q.role_id);
 check(limit<=100);
 c.extra.total=(await one('select count(*) total from taikhoan where deleted_at is null and ($1::bigint is null or ma_vai_tro=$1)',[rid])).total
 return sql(userQuery+' and ($1::bigint is null or a.ma_vai_tro=$1) order by user_id limit $2 offset $3',[rid,limit,(page-1)*limit])
 }
 const uid=id(p[2])
 if(p.length===3&&m==='GET')return user(uid)
 if(m==='PUT'&&p[3]==='assign'){
 const job=await assignment(b)
 check(await one('update nhanvien set ma_chi_nhanh=$2,ma_khoa_phong=$3,ma_phong_kham=$4 where ma_nhan_vien=(select ma_nguoi from taikhoan where ma_tai_khoan=$1 and deleted_at is null) returning *',[uid,...job]),9992);return user(uid)
 }
 check(p.length===3,9992)
 if(m==='PUT'){check(uid!==a.id||(!('role_id' in b)&&b.is_active!==0),1009);return edit(uid,b,true)}
 if(m==='DELETE'){
 check(uid!==a.id,1009);
 check(await one('update taikhoan set deleted_at=now(),trang_thai_hoat_dong=false where ma_tai_khoan=$1 and deleted_at is null returning ma_nguoi',[uid]),9992);return {}
 }
 fail(9992)
}
