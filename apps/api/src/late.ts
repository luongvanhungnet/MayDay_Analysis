import {notifyDoctorOfUas7} from './uas7-notify'
import {nativeLabResultEntry, compatibleLabResultEntry} from './lab-result-entry';
import {Context,fail,check,id,required,str,sql,one,tx,testFile,withIdempotency,assertRecordScope,assertPatientScope,assertAttachmentScope,isRecordIdInStaffScope,isAttachmentInScope} from './core'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {nativeRecord, nativePatientAccess, usesNativeRecords} from './native'
import {nativeOrders} from './native-orders'
import {readRecordPrescriptions} from './prescription-history'
import {compatibleLabSource} from './care-order-source'
import {nativeLesions} from './native-lesions'

import {checkImageKey,getImage,newImageKey,putImage,removeImage} from './image-storage'
const recordSql='select h.*,a.ma_tai_khoan as owner from hosobenhan h join taikhoan a on a.ma_nguoi=h.ma_benh_nhan where h.ma_ho_so=$1 and a.deleted_at is null and h.deleted_at is null'
async function record(c:Context,value:any,write=false){
 const r=await one(recordSql,[id(value)])
 check(r,9992)
 await assertRecordScope(c.actor,r)
 if(write){
 check(c.actor.role!=='admin',1009)
 check(!['completed','cancelled'].includes(r.trang_thai),1010)
 }
 return r
}
function text(value:any,max=255){
 check(value!=null&&String(value).trim()!=='',1002)
 return str(value,max)
}
function optional(value:any,max=255){return value==null||value===''?null:str(value,max)}
// Keep the existing array response for the bell, and expose exact paging
// to the full inbox without a separate COUNT scan or changing page offsets.
async function notificationPage(query:Context['query'], fetchRows:(limit:number,offset:number)=>Promise<any[]>){
 const page=id(query.page??1),limit=id(query.limit??20);
 const offset=(page-1)*limit, paged=query.pagination==='1';
 check(limit<=100&&Number.isSafeInteger(offset));
 const rows=await fetchRows(limit+Number(paged),offset);
 return paged?{items:rows.slice(0,limit),has_more:rows.length>limit}:rows;
}
function inboxDate(value:unknown){
 if(value==null) return null;
 check(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!value.startsWith('0000'));
 const parsed=new Date(value);
 check(Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value);
 return value;
}
async function searchNotifications(c:Context, native:boolean, cols:string){
 const q=c.query;
 const raw=q.keyword??'';
 check(typeof raw==='string'&&raw.length<=100,1004);
 const keyword=raw.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/\s+/g,' ');
 const sort=q.sort??'newest';
 check(sort==='newest'||sort==='oldest',1004);
 const direction=sort==='oldest'?'asc':'desc';
 const state=q.read??'all';
 check(state==='all'||state==='unread'||state==='read',1004);
 const dateFrom=inboxDate(q.date_from),dateTo=inboxDate(q.date_to);
 check(!dateFrom||!dateTo||dateFrom<=dateTo);
 const source=native
  ? {table:'thongbao',scope:'ma_tai_khoan=$1 and thoi_diem_xoa is null',title:'tieu_de',body:'noi_dung',data:'du_lieu',type:'ma_loai_thong_bao',read:'(thoi_diem_doc is not null)',sent:'thoi_diem_tao',id:'ma_thong_bao'}
  : {table:'notifications',scope:'user_id=$1',title:'title',body:'body',data:'data',type:'type',read:'is_read',sent:'created_at',id:'notifications.id'};
 const displayTitle=`case when ${source.type} in ('prescription','DON_THUOC') then 'toa thuoc'
  when ${source.type} in ('lab_request','KET_QUA_CAN_LAM_SANG') then 'chi dinh xet nghiem' end`;
 const folded=`lower(translate(normalize(concat_ws(' ',${source.title},${source.body},${displayTitle}),NFD),'đĐ\u0300\u0301\u0303\u0309\u0323\u0306\u0302\u031b','dd'))`;
 const record=(keyword.match(/^hs[- ]*(\d+)$/)?.[1]??'').replace(/^0+(?=\d)/,'');
 const related=(keyword.match(/^#?(\d+)$/)?.[1]??'').replace(/^0+(?=\d)/,'');
 const dateRange=Boolean(dateFrom||dateTo);
 const searchMode=Boolean(keyword||state!=='all'||dateRange||q.sort);
 // Compare instants with clinic-local midnight; the end date is inclusive
 // even for records sent just before midnight. Keep the column indexable.
 const page=await notificationPage(q,(limit,offset)=>sql(`select ${cols} from ${source.table} where ${source.scope}
   and ($4::text='' or not exists (select 1 from unnest(string_to_array($4,' ')) as token(term) where strpos(${folded},token.term)=0)
    or ($6::text<>'' and ${source.data}->>'medical_record_id'=$6)
    or ($7::text<>'' and $7 in (${source.data}->>'medical_record_id',${source.data}->>'lab_request_id',${source.data}->>'prescription_id')))
   and ($5::text='all' or ${source.read}=($5='read'))
   and ($8::date is null or ${source.sent}>=($8::date::timestamp at time zone 'Asia/Ho_Chi_Minh'))
   and ($9::date is null or ${source.sent}<(($9::date+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'))
   order by ${source.sent} ${direction},${source.id} ${direction} limit $2 offset $3`,[c.actor.id,limit,offset,keyword,state,record,related,dateFrom,dateTo]));
 return searchMode&&q.pagination==='1'?{...page,search_applied:true,...(dateRange?{date_range_applied:true}:{}),...(q.sort?{sort_applied:sort}:{})}:page;
}
async function notifications(c:Context){
 const {actor:a,parts:[,k],body:b,method:m,query:q}=c
 if(m==='POST'&&k==='register_token'){
 required(b,'fcm_token')
 check(b.device_type!=null,1002)
 const token=text(b.fcm_token,512),device=str(b.device_type)
 check(['android','ios','web'].includes(device))
 if(await usesNativeRecords()){
  check(!token.startsWith('web_token_'),1004);
  return one("select fn_dang_ky_thiet_bi($1,'MAYDAY','FCM',$2,$3,$4) as id",[a.id,token,device.toUpperCase(),a.sid]);
 }
 return one('insert into user_fcm_tokens(user_id,fcm_token,device_type,session_id) values($1,$2,$3,$4) on conflict(fcm_token) do update set user_id=$1,device_type=$3,session_id=$4,updated_at=now() returning *',[a.id,token,device,a.sid])
 }
 const legacy=(await one(`select to_regclass('notifications') is not null as present`)).present;
 if(k==='unread-count'||k==='read-all'){
  check(c.parts.length===2,9992);
  // All identifiers and predicates here are constants. The authenticated actor is the only scope.
  const table=legacy?'notifications':'thongbao';
  const unread=legacy?'user_id=$1 and not is_read':'ma_tai_khoan=$1 and thoi_diem_xoa is null and thoi_diem_doc is null';
  if(k==='unread-count'){
   check(m==='GET',9992);
   return one(`select count(*)::int as unread_count from ${table} where ${unread}`,[a.id]);
  }
  check(m==='PUT',9992);
  const mark=legacy?'is_read=true':'thoi_diem_doc=now()';
  return one(`with marked as (update ${table} set ${mark} where ${unread} returning 1)
    select count(*)::int as marked_count from marked`,[a.id]);
 }
 if(!legacy)return nativeNotifications(c)
 const cols="id::text,user_id::text,type,title,body,data,is_read::int::text as is_read,created_at"
 if(m==='GET'&&!k){
 return searchNotifications(c,false,cols);
 }
 const row=await one('select user_id from notifications where id=$1',[id(k)])
 check(row,9992);check(row.user_id===a.id,1009)
 if(m==='PUT')return one('update notifications set is_read=true where id=$1 returning '+cols,[k])
 check(m==='DELETE',9992)
 await sql('delete from notifications where id=$1',[k]);return {}
}
async function nativeNotifications(c:Context){
 const {actor,parts:[,key],method}=c;
 const cols=`ma_thong_bao::text id,ma_tai_khoan::text user_id,ma_loai_thong_bao type,tieu_de title,
   noi_dung body,du_lieu data,(thoi_diem_doc is not null)::int::text is_read,thoi_diem_tao created_at`;
 if(method==='GET'&&!key){
  return searchNotifications(c,true,cols);
 }
 check(method==='PUT'||method==='DELETE',9992);
 const notification=id(key);
 const update=method==='PUT'?'thoi_diem_doc=coalesce(thoi_diem_doc,now())':'thoi_diem_xoa=now()';
 const row=await one(`update thongbao set ${update} where ma_thong_bao=$1 and ma_tai_khoan=$2
   and thoi_diem_xoa is null returning ${cols}`,[notification,actor.id]);
 if(!row){
  const record=await one('select ma_tai_khoan from thongbao where ma_thong_bao=$1 and thoi_diem_xoa is null',[notification]);
  fail(record&&record.ma_tai_khoan!==actor.id?1009:9992);
 }
 return method==='PUT'?row:{};
}
async function orders(c:Context){
 const {actor:a,parts:[key,k],body:b,method:m}=c
 const native=await usesNativeRecords();
 if(key==='lab-results'&&c.parts.length>2)
  return native?nativeLabResultEntry(c):compatibleLabResultEntry(c,()=>record(c,k));
 if(native)return nativeOrders(c);
 if(key==='prescriptions'&&m==='GET'&&k){
  const r=await record(c,k);
  return readRecordPrescriptions(c.query,`select d.ma_don_thuoc as prescription_id,n.ho_ten as doctor_name,
    d.ghi_chu_dieu_tri as note,d.thoi_diem_tao as created_at,
    coalesce((select jsonb_agg(jsonb_build_object('medicine_name',coalesce(t.ten_thuoc,i.ten_thuoc_bo_sung),
      'dosage',i.lieu_dung,'duration',i.thoi_gian_dung,'frequency',i.frequency,'instruction',i.instruction) order by i.ma_chi_tiet_don_thuoc)
      from chitietdonthuoc i left join thuoc t using(ma_thuoc) where i.ma_don_thuoc=d.ma_don_thuoc),'[]') as items
    from donthuoc d left join taikhoan u on u.ma_tai_khoan=d.created_by left join nguoi n using(ma_nguoi)
    where d.ma_ho_so=$1 and ($2::bigint is null or (d.ma_don_thuoc=$2 and d.trang_thai_don is distinct from 'HUY'))
    order by d.thoi_diem_tao desc nulls last,d.ma_don_thuoc desc`,r.ma_ho_so);
 }
 if(key==='lab-results'&&m==='GET'){
 const r=await record(c,k)
 return sql(`select i.id,i.test_name,i.lab_request_id,v.result_value,v.unit,v.reference_range,v.note,
    ((to_jsonb(p)->>'created_at')::timestamptz at time zone 'Asia/Ho_Chi_Minh')::date::text as ordered_on
    from ${compatibleLabSource}
      left join lab_results v on v.lab_request_item_id=i.id where p.medical_record_id=$1
    order by (to_jsonb(p)->>'created_at')::timestamptz desc nulls last,p.id desc,i.id`,[r.ma_ho_so]);
 }
 check(m==='POST'&&!k&&key!=='lab-results',9992);check(a.role==='doctor',1009)
 required(b,'medical_record_id','items')
 const rx=key==='prescriptions'
 check(Array.isArray(b.items),1003);check(b.items.length>0,1002);check(b.items.length<=(rx?30:20))
 const note=optional(b.note,1000)
 return withIdempotency(c,rx?'POST /prescriptions':'POST /lab-requests',async()=>{
 const ridToLock=id(b.medical_record_id)
 await one('select ma_ho_so from hosobenhan where ma_ho_so=$1 for update',[ridToLock])
 const r=await record(c,ridToLock,true)
 check(r.trang_thai==='in_progress',9994);check(r.assigned_doctor_id===a.id,1009)
 const rid=r.ma_ho_so
 if(rx)check(!await one('select 1 from donthuoc where ma_ho_so=$1',[rid]),1010)
 const row=rx?await one('insert into donthuoc(ma_ho_so,created_by,ghi_chu_dieu_tri) values($1,$2,$3) returning ma_don_thuoc as id',[rid,a.id,note]):
 await one('insert into lab_requests(medical_record_id,created_by,note) values($1,$2,$3) returning id',[rid,a.id,note])
 const items=[]
 for(const item of b.items){
 check(item&&typeof item==='object'&&!Array.isArray(item),1003)
 if(rx)await sql('insert into chitietdonthuoc(ma_don_thuoc,ten_thuoc_bo_sung,lieu_dung,thoi_gian_dung,frequency,instruction) values($1,$2,$3,$4,$5,$6)',[row.id,text(item.medicine_name,100),optional(item.dosage,50),optional(item.duration,50),optional(item.frequency,50),optional(item.instruction,255)])
 else items.push(await one('insert into lab_request_items(lab_request_id,test_name,note) values($1,$2,$3) returning id,test_name,note',[row.id,text(item.test_name,100),optional(item.description??item.note,255)]))
 }
 await sql('insert into notifications(user_id,type,title,body,data) values($1,$2,$3,$4,$5)',[r.owner,rx?'prescription':'lab_request',rx?'Đơn thuốc mới':'Chỉ định xét nghiệm','Vui lòng xem hồ sơ khám.',{medical_record_id:rid,[rx?'prescription_id':'lab_request_id']:row.id}])
 return {medical_record_id:rid,created_by:a.id,...(rx?{prescription_id:row.id}:{id:row.id,status:'pending',items})}
 })
}
const uas7ClinicCalendar=new Intl.DateTimeFormat('en-CA',{
 timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',
});
function uas7ClinicDate(){
 const fields=Object.fromEntries(uas7ClinicCalendar.formatToParts(new Date()).map(part=>[part.type,part.value]));
 return `${fields.year}-${fields.month}-${fields.day}`;
}
function dateString(value:any,today=new Date().toISOString().slice(0,10)){
 check(typeof value==='string',1003)
 check(/^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value&&value<=today)
 return value
}
async function scores(c:Context){
 const {actor:a,parts:[,k,v],body:b,method:m,query:q}=c
 const native=await usesNativeRecords();
 if(k==='eligibility'&&m==='GET'){
 check(a.role==='patient',1009)
 const row=await one("select ma_ho_so from hosobenhan where ma_benh_nhan=$1 and trang_thai='in_progress'"+
   (native?" and loai_benh_an='MAN'":'')+' order by ma_ho_so desc limit 1',[a.person])
 return {eligible:String(!!row),medical_record_id:row?String(row.ma_ho_so):null}
 }
 const fields='ma_nhat_ky_uas::text as id,ngay_cham_diem as score_date,diem_ngua_iss::text as iss7,diem_san_phu_hss::text as hss7,diem_uas_ngay::text as daily_score,'+
   (native?'ma_ho_so_man':'coalesce(medical_record_id,ma_ho_so_man)')+'::text medical_record_id'
 if(m==='POST'&&!k)return tx(async()=>{
 check(a.role==='patient'||(native&&a.role==='doctor'),1009)
 required(b,'medical_record_id','score_date','iss7','hss7')
 const rid=id(b.medical_record_id)
 // Serialize with reassignment/closing the chart before reading the
 // recipient. Do not lock an unrelated patient's chart.
 if(a.role==='patient')await one('select ma_ho_so from hosobenhan where ma_ho_so=$1 and ma_benh_nhan=$2 for update',[rid,a.person])
 const r=native?await nativeRecord(a,rid,a.role!=='patient'):await record(c,rid,true)
 if(a.role==='doctor')check(r.assigned_doctor_id===a.id,1009)
 check(r.trang_thai==='in_progress',9994)
 if(native){check(r.loai_benh_an==='MAN',1004);check(!b.note,1004)}
 for(const val of [b.iss7,b.hss7]){
 check(typeof val==='string',1003);check(/^[0-3]$/.test(val))
 }
 const scoreDate=dateString(b.score_date,uas7ClinicDate())
 const values=[native?r.ma_benh_nhan:a.person,r.loai_benh_an==='MAN'?r.ma_ho_so:null,scoreDate,b.iss7,b.hss7];
 const row=native?await one(`insert into nhatkyuashangngay(ma_benh_nhan,ma_ho_so_man,ngay_cham_diem,diem_ngua_iss,diem_san_phu_hss)
   values($1,$2,$3,$4,$5) on conflict do nothing returning ${fields}`,values):
   await one('insert into nhatkyuashangngay(ma_benh_nhan,ma_ho_so_man,ngay_cham_diem,diem_ngua_iss,diem_san_phu_hss,api_details,medical_record_id) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing returning '+fields,[...values,{medical_record_id:r.ma_ho_so,note:optional(b.note,500)},r.ma_ho_so])
 check(row,1010)
 if(a.role==='patient')await notifyDoctorOfUas7(native,r,scoreDate)
 return {...row,patient_id:String(native?r.owner:a.id)}
 })
 check(m==='GET'&&['week','patient'].includes(k),9992)
 const owner=await one("select ma_nguoi from taikhoan a where ma_tai_khoan=$1 and to_jsonb(a)->>'deleted_at' is null",[id(v)])
 check(owner,9992);await (native?nativePatientAccess:assertPatientScope)(a,Number(v))
 const today=uas7ClinicDate();
 const start=q.start_date?dateString(q.start_date,today):null;
 const active=native?`trang_thai_ngay='HOP_LE' and not exists(select 1 from hosobenhan h where h.ma_ho_so=ma_ho_so_man and h.trang_thai='cancelled')`:'archived_at is null';
 if(q.medical_record_id!=null){
  const requested=id(q.medical_record_id)
  const rec=native?await nativeRecord(a,requested):await record(c,requested)
  check(Number(rec.ma_benh_nhan)===Number(owner.ma_nguoi),1009)
 }
 const rawItems=(await sql('select '+fields+' from nhatkyuashangngay where ma_benh_nhan=$1 and '+active+' '+(k==='week'?'and ngay_cham_diem between coalesce($2::date,$3::date-6) and coalesce($2::date+6,$3::date)':'')+' order by '+(k==='week'?'ngay_cham_diem desc,ma_nhat_ky_uas desc':'ma_nhat_ky_uas desc'),k==='week'?[owner.ma_nguoi,start,today]:[owner.ma_nguoi])).map(row=>({...row,patient_id:String(v)}))
 let items=rawItems
 if(a.role==='doctor'||a.role==='nurse'){
  const scoped:any[]=[]
  for(const row of rawItems){
   if(native){
    if(row.medical_record_id==null){scoped.push(row);continue;}
    try{await nativeRecord(a,id(row.medical_record_id));scoped.push(row)}catch(e:any){if(![1009,9992].includes(e.code))throw e}
   }else if(await isRecordIdInStaffScope(a,row.medical_record_id,owner.ma_nguoi))scoped.push(row)
  }
  items=scoped
 }
 if(k==='patient')return items
 const total=items.reduce((s,x)=>s+Number(x.daily_score),0)
 return {patient_id:String(v),week_score:String(total),severity_label:total===0?'Không có':total<=15?'Nhẹ':total<=27?'Trung bình':'Nặng',completed_days:String(items.length),items}
}
const fileCols="ma_tep_dinh_kem::text as attachment_id, ma_tai_khoan::text as user_id,ma_ho_so::text as medical_record_id,ten_tep_goc as file_name,duong_dan_url as file_url,dinh_dang_tep as file_type,loai_phuong_tien as media_type,phan_loai_muc_dich as category,mo_ta_tep as description,(to_jsonb(tepdinhkem)->'api_details'->>'question_id') as question_id,thoi_diem_tao created_at"
function mayRead(c:Context,user:any){
 check(c.actor.id===Number(user)||['admin','doctor','nurse'].includes(c.actor.role),1009)
}
async function attachments(c:Context){
 const {actor:a,parts:[,k,v],body:b,files,method:m}=c
 const native=await usesNativeRecords();
 if(m==='POST'&&['upload','upload-multiple'].includes(k)){
 const multi=k==='upload-multiple'
 if(multi){required(b,'user_id');check(id(b.user_id)===a.id,1009)}
 if(!files.length&&b.file!==undefined)fail(1003)
 check(files.length>0,1002);check(multi?files.length<=10:files.length===1,multi?1008:1004)
 if(native)required(b,'medical_record_id');
 if(b.medical_record_id!=null&&b.medical_record_id!=='')await (native?nativeRecord(a,id(b.medical_record_id)):record(c,b.medical_record_id));
 const question=optional(b.question_id,100)
 if(question)check(await one(native?'select 1 from cauhoi where ma_code=$1':'select 1 from questions where question_id=$1',[question]),9992)
 if(b.media_type!=null){check(typeof b.media_type==='string',1003);check(b.media_type==='image')}
 const flag=testFile('minio-failure')
 if(flag&&existsSync(flag))fail(1007)
 const written:string[]=[]
 try{return await tx(async()=>{
 if(native){
   const r=await nativeRecord(a,id(b.medical_record_id),true);
   check(!['completed','cancelled'].includes(r.trang_thai),1010);
 }
 const rows=[]
 for(const f of files){
 check(f.fieldname===(multi?'images[]':'file')&&f.size>0,1002)
 const type=f.buffer.subarray(0,3).toString('hex')==='ffd8ff'?'image/jpeg':f.buffer.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'image/png':f.buffer.toString('ascii',0,4)==='RIFF'&&f.buffer.toString('ascii',8,12)==='WEBP'?'image/webp':null
 check(type&&type===f.mimetype,1003)
 const key=newImageKey(type)
 const filename=Buffer.from(f.originalname,'latin1').toString('utf8')
 const params=[a.id,b.medical_record_id||null,text(filename),key,type,f.size,optional(b.category,50),optional(b.description,255)];
 const file=await one(`insert into tepdinhkem(ma_tai_khoan,ma_ho_so,ten_tep_goc,duong_dan_luu_tru,dinh_dang_tep,loai_phuong_tien,dung_luong_byte,phan_loai_muc_dich,mo_ta_tep${native?'':',api_details'})
  values($1,$2,$3,$4,$5,'image',$6,$7,$8${native?'':',$9'}) returning ma_tep_dinh_kem as id`,native?params:[...params,{question_id:question}]);
 rows.push(await one('update tepdinhkem set duong_dan_url=$2 where ma_tep_dinh_kem=$1 returning '+fileCols,[file.id,'/api/image-attachments/view/'+file.id]))
 await putImage(key,f.buffer,type);written.push(key)
 }
 return multi?rows:rows[0]
 })}catch(e){await Promise.allSettled(written.map(removeImage));throw e}
 }
 if(m==='GET'&&k==='record'){
  const r=native?await nativeRecord(a,id(v)):await record(c,v);
  const uploader=!native&&a.role==='patient'?a.id:null;
  return sql(`select ${fileCols} from tepdinhkem where ma_ho_so=$1 and dinh_dang_tep in ('image/jpeg','image/png','image/webp')
    and ($2::bigint is null or ma_tai_khoan=$2) order by thoi_diem_tao desc nulls last,ma_tep_dinh_kem desc`,[r.ma_ho_so,uploader]);
 }
 if(m==='GET'&&k==='user'){
 const uid=id(v);mayRead(c,uid)
 check(await one("select 1 from taikhoan a where ma_tai_khoan=$1 and to_jsonb(a)->>'deleted_at' is null",[uid]),9992)
 await (native?nativePatientAccess:assertPatientScope)(a,uid)
 const rows=await sql('select ma_tep_dinh_kem,ma_tai_khoan,ma_ho_so,'+fileCols+' from tepdinhkem where ma_tai_khoan=$1'+
   (native?" and dinh_dang_tep in ('image/jpeg','image/png','image/webp')":'')+' order by thoi_diem_tao desc nulls last,ma_tep_dinh_kem desc',[uid])
 const out:any[]=[]
 for(const row of rows){
  if(a.role==='doctor'||a.role==='nurse'){
   if(native){try{await nativeRecord(a,row.ma_ho_so)}catch(e:any){if([1009,9992].includes(e.code))continue;throw e}}
   else if(!await isAttachmentInScope(a,row))continue
  }
  const {ma_tep_dinh_kem,ma_tai_khoan,ma_ho_so,...clean}=row
  out.push(clean)
 }
 return out
 }
 check((m==='GET'&&k==='view')||(m==='DELETE'&&!v),9992)
 const file=await one('select * from tepdinhkem where ma_tep_dinh_kem=$1',[id(v||k)])
 check(file,9992);
 if(native)await nativeRecord(a,file.ma_ho_so);
 else await assertAttachmentScope(c.actor,file);
 const key=file.duong_dan_luu_tru
 checkImageKey(key)
 if(m==='GET'){
 check(['image/jpeg','image/png','image/webp'].includes(file.dinh_dang_tep),9992);
 const bytes=await getImage(key)
 c.res.set('Cache-Control','private, no-store').type(file.dinh_dang_tep).send(bytes);return
 }
 check(a.id===file.ma_tai_khoan||a.role==='admin',1009)
 return tx(async()=>{
 check(await one('select 1 from tepdinhkem where ma_tep_dinh_kem=$1 for update',[file.ma_tep_dinh_kem]),9992)
 if(native){
  check(!await one('select 1 from anhchuptonthuong where ma_tep_dinh_kem=$1',[file.ma_tep_dinh_kem]),1009);
  await sql('delete from tepdinhkem where ma_tep_dinh_kem=$1',[file.ma_tep_dinh_kem]);
  check(await removeImage(key),1007);return {};
 }
 const associations=await sql(`select h.deleted_at from anhchuptonthuong p
 join dottonthuongda e on e.ma_dot_ton_thuong_da=p.ma_dot_ton_thuong_da
 join hosobenhan h on h.ma_ho_so=coalesce(e.ma_ho_so,e.ma_ho_so_man)
 where p.ma_tep_dinh_kem=$1
 union all
 select h.deleted_at from answer_images i join answers a on a.answer_id=i.answer_id
 join hosobenhan h on h.ma_ho_so=a.medical_record_id where i.attachment_id=$1
 union all
 select h.deleted_at from hosobenhan h where h.ma_ho_so=$2 and h.deleted_at is not null`,[file.ma_tep_dinh_kem,file.ma_ho_so])
 if(associations.length)fail(associations.every(r=>r.deleted_at)?9992:1009)
 await sql('delete from tepdinhkem where ma_tep_dinh_kem=$1',[file.ma_tep_dinh_kem]);check(await removeImage(key),1007);return {}
 })
}
async function answerImages(c:Context){
 const {parts:[,k],actor:a,method:m,body:b}=c
 check(['POST','GET','DELETE'].includes(m),9992)
 if(m==='POST')required(b,'answer_id',...(k==='bulk'?['attachments']:['attachment_id']))
 const link=m==='DELETE'?await one('select * from answer_images where id=$1',[id(k)]):null
 if(m==='DELETE')check(link,9992)
 const aid=id(m==='POST'?b.answer_id:link?.answer_id??k)
 const ans=await one('select * from answers where answer_id=$1',[aid]);check(ans,9992)
 const r=await record(c,ans.medical_record_id,m!=='GET')
 if(m==='GET')return sql('select i.id::text,i.answer_id::text,i.attachment_id::text,i.option_value,t.duong_dan_url file_url,i.created_at from answer_images i join tepdinhkem t on t.ma_tep_dinh_kem=i.attachment_id where i.answer_id=$1 order by i.created_at desc nulls last,i.id desc',[aid])
 if(m==='DELETE'){await sql('delete from answer_images where id=$1',[link.id]);return {}}
 const items=k==='bulk'?b.attachments:[b]
 check(Array.isArray(items),1003);check(items.length);check(items.length<=10,1008)
 return tx(async()=>{
 await one('select answer_id from answers where answer_id=$1 for update',[aid])
 const ids=items.map(x=>id(x?.attachment_id))
 check(new Set(ids).size===ids.length)
 const current=await one('select count(*) n from answer_images where answer_id=$1',[aid])
 check(!await one('select 1 from answer_images where answer_id=$1 and attachment_id=any($2::bigint[])',[aid,ids]),1010)
 check(current.n+items.length<=10,1008)
 const result=[]
 for(const x of items){
 required(x,'attachment_id')
 const fid=id(x.attachment_id)
 const file=await one('select * from tepdinhkem where ma_tep_dinh_kem=$1',[fid]);check(file,9992)
 check([a.id,r.owner].includes(file.ma_tai_khoan),1009)
 const row=await one('insert into answer_images(answer_id,attachment_id,option_value) values($1,$2,$3) on conflict do nothing returning id::text,answer_id::text,attachment_id::text,option_value',[aid,fid,optional(x.option_value,100)])
 check(row,1010);result.push(row)
 }
 return k==='bulk'?{items:result,total:String(result.length)}:result[0]
 })
}
function timestamp(v:any){
 check(typeof v==='string',1003)
 check(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v)&&Date.parse(v)<=Date.now())
 dateString(v.slice(0,10));return v
}
function lesionFields(b:any){
 const ago=b.medication_taken_ago,unit=b.medication_unit
 check((ago==null||ago==='')===(unit==null||unit===''),1002)
 const fields:any={}
 for(const [key,max] of Object.entries({occurred_at:19,context_tags:2000,context_other:255,medication_name:100,medication_taken_ago:4,medication_unit:15,description:1000})){
 if(!(key in b))continue
 const v=optional(b[key],max);fields[key]=v
 if(!v)continue
 if(key==='occurred_at')timestamp(v)
 if(key==='context_tags'){
 let tags;try{tags=JSON.parse(v)}catch{fail(1004)}
 check(Array.isArray(tags)&&tags.length<=20&&tags.every(t=>typeof t==='string'&&t.trim()&&t.length<=50&&!/[<>]/.test(t)))
 }
 if(key==='medication_taken_ago')check(/^\d+$/.test(v))
 if(key==='medication_unit')check(['minute','hour','day','week','month'].includes(v))
 }
 return fields
}
const episodeSelect='select e.api_details,e.ma_dot_ton_thuong_da::text episode_id,coalesce(e.ma_ho_so,e.ma_ho_so_man)::text medical_record_id,a.ma_tai_khoan::text patient_id,e.ten_dot_ton_thuong_da name,e.thoi_diem_tao created_at,e.thoi_diem_cap_nhat updated_at from dottonthuongda e join taikhoan a on a.ma_nguoi=e.ma_benh_nhan '
const locSelect='select api_details,ma_vi_tri_ton_thuong::text lesion_location_id,ma_dot_ton_thuong_da::text episode_id,vi_tri_co_the body_part,thoi_diem_tao created_at,thoi_diem_cap_nhat updated_at from vitritonthuong '
const photoSelect=`select p.api_details,p.ma_anh::text photo_id,p.ma_dot_ton_thuong_da::text episode_id,p.ma_vi_tri_ton_thuong::text location_id,p.ma_tep_dinh_kem::text attachment_id,p.moc_tien_trien milestone,p.thoi_diem_chup taken_at,t.duong_dan_url file_url,json_build_object('attachment_id',t.ma_tep_dinh_kem::text,'file_url',t.duong_dan_url) attachment,p.thoi_diem_tao created_at,p.thoi_diem_cap_nhat updated_at from anhchuptonthuong p join tepdinhkem t on t.ma_tep_dinh_kem=p.ma_tep_dinh_kem `
function unpack({api_details,...row}:any){return {...('episode_id' in row&&('name' in row||'body_part' in row)?{description:null,occurred_at:null,context_tags:null,context_other:null,medication_name:null,medication_taken_ago:null,medication_unit:null}:{}),...api_details,...row}}
async function episode(c:Context,key:any,write=false){
 const row=await one(episodeSelect+'where e.ma_dot_ton_thuong_da=$1',[id(key)])
 check(row,9992);await record(c,row.medical_record_id,write);return unpack(row)
}
async function locations(ep:any){
 const list=await sql(locSelect+'where ma_dot_ton_thuong_da=$1 order by thoi_diem_tao desc nulls last,ma_vi_tri_ton_thuong desc',[ep])
 return Promise.all(list.map(async x=>({...unpack(x),photos:await photos(x.lesion_location_id)})))
}
async function photos(loc:any){
 return (await sql(photoSelect+'where p.ma_vi_tri_ton_thuong=$1 order by p.thoi_diem_tao desc nulls last,p.ma_anh desc',[loc])).map(unpack)
}
async function lesions(c:Context){
 const {parts:[key,k,v],method:m,body:b,actor:a,query:q}=c
 const ep=key==='lesion-episodes'
 if(m==='GET'&&ep&&(k==='my'||k==='record')){
 if(k==='my')check(a.role==='patient',1009);else check(['doctor','admin','nurse'].includes(a.role),1009)
 const rid=k==='my'?q.medical_record_id:v
 if(rid!=null){
 const key=id(rid)
 if(k==='my'){
 const r=await one(recordSql,[key])
 if(!r||r.owner!==a.id)return []
 }else await record(c,key)
 }
 const active=" and exists(select 1 from hosobenhan h where h.ma_ho_so=coalesce(e.ma_ho_so,e.ma_ho_so_man) and h.deleted_at is null)"
 const rows=await sql(episodeSelect+(rid!=null?'where coalesce(e.ma_ho_so,e.ma_ho_so_man)=$1':'where e.ma_benh_nhan=$1')+active+' order by e.thoi_diem_tao desc nulls last,e.ma_dot_ton_thuong_da desc',[rid??a.person])
 return rows.map(unpack)
 }
 if(m==='GET'&&k==='episode'&&!ep){await episode(c,v);return locations(v)}
 let item:any,episodeId:any
 const field=ep?'name':'body_part'
 if(m==='POST'&&!k){
 required(b,field,ep?'medical_record_id':'episode_id')
 const name=text(b[field],100),details=lesionFields(b)
 if(ep){
 const r=await record(c,b.medical_record_id,true)
 const row=await one('insert into dottonthuongda(ma_ho_so,ma_benh_nhan,ten_dot_ton_thuong_da,api_details) values($1,$2,$3,$4) returning ma_dot_ton_thuong_da id',[r.ma_ho_so,r.ma_benh_nhan,name,details])
 return episode(c,row.id)
 }
 await episode(c,b.episode_id,true)
 const row=await one('insert into vitritonthuong(ma_dot_ton_thuong_da,vi_tri_co_the,api_details) values($1,$2,$3) returning ma_vi_tri_ton_thuong id',[b.episode_id,name,details])
 return unpack(await one(locSelect+'where ma_vi_tri_ton_thuong=$1',[row.id]))
 }
 const n=id(k)
 if(ep){item=await episode(c,n,m!=='GET');episodeId=n}
 else{
 const row=await one(locSelect+'where ma_vi_tri_ton_thuong=$1',[n]);check(row,9992)
 item=unpack(row);episodeId=item.episode_id;await episode(c,episodeId,m!=='GET')
 }
 if(m==='GET'&&ep)return {...item,locations:await locations(n)}
 const table=ep?'dottonthuongda':'vitritonthuong',pk=ep?'ma_dot_ton_thuong_da':'ma_vi_tri_ton_thuong',col=ep?'ten_dot_ton_thuong_da':'vi_tri_co_the'
 if(m==='PATCH'){
 const details=lesionFields(b);check(field in b||Object.keys(details).length,1002)
 await sql('update '+table+' set '+col+'=$1,api_details=api_details||$2::jsonb where '+pk+'=$3',[field in b?text(b[field],100):item[field],details,n])
 return ep?episode(c,n):unpack(await one(locSelect+'where ma_vi_tri_ton_thuong=$1',[n]))
 }
 check(m==='DELETE',9992)
 return tx(async()=>{
 await sql('delete from anhchuptonthuong where '+pk+'=$1',[n])
 if(ep)await sql('delete from vitritonthuong where ma_dot_ton_thuong_da=$1',[n])
 await sql('delete from '+table+' where '+pk+'=$1',[n]);return {}
 })
}
async function lesionPhotos(c:Context){
 const {method:m,parts:[,k,v],body:b,actor:a}=c
 if(m==='GET'&&k==='location'){
 const loc=await one('select ma_dot_ton_thuong_da from vitritonthuong where ma_vi_tri_ton_thuong=$1',[id(v)])
 check(loc,9992);await episode(c,loc.ma_dot_ton_thuong_da);return photos(v)
 }
 if(m==='POST')required(b,'episode_id','attachment_id')
 const prior=m==='POST'?null:await one(photoSelect+'where p.ma_anh=$1',[id(k)])
 if(m!=='POST')check(prior,9992)
 const ep=await episode(c,prior?.episode_id??b.episode_id,true)
 if(m==='DELETE'){await sql('delete from anhchuptonthuong where ma_anh=$1',[k]);return {}}
 if(m==='POST')check(b.milestone!=null,1002)
 if(b.milestone!==undefined){
 check(typeof b.milestone==='string',1003)
 check(['start','peak','end','recovery','resolved','fading'].includes(b.milestone))
 }
 const scores:Record<string,[string,number]>={itch_score:['diem_ngua_nrs',10],pain_score:['diem_dau_nrs',10],burn_score:['diem_bong_rat_nrs',10],hives_count:['so_luong_not_san',500],local_auas:['chi_so_auas_cuc_bo',100]}
 for(const [field,[,limit]] of Object.entries(scores))if(b[field]!=null){
 check(typeof b[field]==='string',1003)
 check(/^\d+$/.test(b[field])&&Number(b[field])<=limit)
 }
 const url=optional(b.annotated_url,500)
 if(url)check(/^https?:\/\//.test(url))
 let key=k
 if(m==='PATCH'&&v==='milestone'){
 const cols:Record<string,string>={milestone:'moc_tien_trien',annotated_url:'url_anh'}
 for(const [field,[column]] of Object.entries(scores))cols[field]=column
 const updates=Object.keys(cols).filter(field=>Object.hasOwn(b,field))
 check(updates.length,1002)
 await sql('update anhchuptonthuong set '+updates.map((f,i)=>cols[f]+'=$'+(i+1)).join(',')+' where ma_anh=$'+(updates.length+1),[...updates.map(f=>b[f]),k])
 }else{
 check(m==='POST'&&!k,9992)
 const file=await one('select * from tepdinhkem where ma_tep_dinh_kem=$1',[id(b.attachment_id)])
 check(file,9992);check(file.ma_tai_khoan===a.id,1009)
 if(b.location_id!=null){
 const loc=await one('select * from vitritonthuong where ma_vi_tri_ton_thuong=$1',[id(b.location_id)])
 check(loc,9992);check(String(loc.ma_dot_ton_thuong_da)===ep.episode_id)
 }
 const row=await one('insert into anhchuptonthuong(ma_tep_dinh_kem,ma_dot_ton_thuong_da,ma_vi_tri_ton_thuong,thoi_diem_chup,moc_tien_trien,diem_ngua_nrs,diem_dau_nrs,diem_bong_rat_nrs,so_luong_not_san,chi_so_auas_cuc_bo,url_anh) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning ma_anh',[file.ma_tep_dinh_kem,ep.episode_id,b.location_id,b.taken_at?timestamp(b.taken_at):new Date(),b.milestone,b.itch_score,b.pain_score,b.burn_score,b.hives_count,b.local_auas,url])
 key=row.ma_anh
 }
 return unpack(await one(photoSelect+'where p.ma_anh=$1',[key]))
}
export async function late(c:Context):Promise<any>{
 switch(c.parts[0]){
 case 'notifications':return notifications(c)
 case 'prescriptions':case 'lab-requests':case 'lab-results':case 'lab-catalog':return orders(c)
 case 'uas7-scores':return scores(c)
 case 'image-attachments':return attachments(c)
 case 'answer-images':return answerImages(c)
 case 'lesion-episodes':case 'lesion-locations':return await usesNativeRecords()?nativeLesions(c):lesions(c)
 case 'lesion-photos':return await usesNativeRecords()?nativeLesions(c):lesionPhotos(c)
 default:fail(9992)
 }
}
