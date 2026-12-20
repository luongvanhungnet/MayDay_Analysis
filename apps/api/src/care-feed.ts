import {check, configuredClinicBranch, Context, id, one, staffBranch} from './core'
import {nativeRecordFrom, usesNativeRecords} from './native'
import {compatibleLabSource,nativeLabSource,nativePrescriptionSource,visibleNativeLab,visiblePrescription} from './care-order-source'
import {searchSql,searchText} from './search'

function dateBound(value:unknown){
 if(value===undefined)return null;
 check(typeof value==='string'&&/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value));
 const parsed=new Date(value);
 check(Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===value);
 return value;
}

function chartScope(native:boolean){
 // Same effective-clinic policies as the general record lists. Every order
 // joins an authorized chart before it enters the searchable result set.
 if(native)return `select distinct h.ma_ho_so as medical_record_id, n.ho_ten as patient_name
   ${nativeRecordFrom}
   where h.trang_thai<>'cancelled' and (
     $1::text='admin' or ($1='patient' and a.ma_tai_khoan=$2::bigint)
     or ($1 in ('doctor','nurse') and coalesce(nv.ma_chi_nhanh,intake.ma_chi_nhanh,prior.ma_chi_nhanh,
       case when h.trang_thai='pending' then $4::bigint end)=$3::bigint))`;
 return `select distinct h.ma_ho_so as medical_record_id, n.ho_ten as patient_name
   from hosobenhan h join taikhoan a on a.ma_nguoi=h.ma_benh_nhan join nguoi n using(ma_nguoi)
   left join taikhoan td on td.ma_tai_khoan=h.assigned_doctor_id
   left join nhanvien nd on nd.ma_nhan_vien=td.ma_nguoi
   left join taikhoan tc on tc.ma_tai_khoan=h.created_by
   left join nhanvien nc on nc.ma_nhan_vien=tc.ma_nguoi
   where h.deleted_at is null and a.deleted_at is null and h.trang_thai<>'cancelled' and (
     $1::text='admin' or ($1='patient' and a.ma_tai_khoan=$2::bigint)
     or ($1 in ('doctor','nurse') and (coalesce(nd.ma_chi_nhanh,nc.ma_chi_nhanh,$4::bigint) is null
       or coalesce(nd.ma_chi_nhanh,nc.ma_chi_nhanh,$4::bigint)=$3::bigint)))`;
}

function prescriptions(native:boolean){
 const source=native?nativePrescriptionSource:`donthuoc d
   left join taikhoan u on u.ma_tai_khoan=d.created_by left join nguoi n using(ma_nguoi)`;
 const day=native?'d.ngay_ke_don':'null::date';
 return `select h.medical_record_id,h.patient_name,d.ma_don_thuoc as prescription_id,
   n.ho_ten as doctor_name,d.trang_thai_don as prescription_status,
   ${day} as prescribed_on,coalesce(${day},(d.thoi_diem_tao at time zone 'Asia/Ho_Chi_Minh')::date) as tracking_date,
   d.ghi_chu_dieu_tri as note,d.thoi_diem_tao as created_at,
   coalesce((select jsonb_agg(jsonb_build_object('medicine_name',coalesce(t.ten_thuoc,i.ten_thuoc_bo_sung),
       'dosage',i.lieu_dung,'duration',i.thoi_gian_dung${native?'':",'frequency',i.frequency,'instruction',i.instruction"}) order by i.ma_chi_tiet_don_thuoc)
     from chitietdonthuoc i left join thuoc t using(ma_thuoc) where i.ma_don_thuoc=d.ma_don_thuoc),'[]') as items
   from ${source} join scoped h on h.medical_record_id=d.ma_ho_so
   where ${visiblePrescription}`;
}

function labs(native:boolean){
 if(!native)return `select h.medical_record_id,h.patient_name,i.id,i.test_name,i.lab_request_id,
   case when v.result_value is not null and btrim(v.result_value)<>'' then 'CO_KET_QUA' else 'CHO_KET_QUA' end as result_status,
   v.result_value,v.unit,v.reference_range,v.note,
   ((to_jsonb(p)->>'created_at')::timestamptz at time zone 'Asia/Ho_Chi_Minh')::date as ordered_on
   from ${compatibleLabSource}
   join scoped h on h.medical_record_id=p.medical_record_id
   left join lateral (
     select v.result_value,v.unit,v.reference_range,v.note from lab_results v
     where v.lab_request_item_id=i.id order by v.created_at desc nulls last,v.id desc limit 1
   ) v on true`;
 return `select h.medical_record_id,h.patient_name,i.ma_chi_tiet as id,d.ten as test_name,c.ma_chi_dinh as lab_request_id,
   i.trang_thai as result_status,null::text as unit,null::text as reference_range,
   (coalesce((to_jsonb(c)->>'thoi_diem_chi_dinh')::timestamptz,
     (to_jsonb(c)->>'thoi_diem_tao')::timestamptz) at time zone 'Asia/Ho_Chi_Minh')::date as ordered_on,
   case when i.trang_thai='CO_KET_QUA' then coalesce((
     select string_agg(split_part(k.column_name,'.',2)||': '||m.value,', ' order by k.position)
     from unnest(d.cot_ket_qua) with ordinality k(column_name,position)
     cross join lateral (select case split_part(k.column_name,'.',1)
       when 'ketquacanlamsang' then to_jsonb(r)->>split_part(k.column_name,'.',2)
       when 'ketquacanlamsangcap' then to_jsonb(cap)->>split_part(k.column_name,'.',2)
       when 'ketquacanlamsangman' then to_jsonb(man)->>split_part(k.column_name,'.',2)
       end as value) m where m.value is not null
   ),'Đã có kết quả') end as result_value,
   coalesce(i.ghi_chu,r.can_lam_sang_khac_ghi_chu,c.ghi_chu) as note
   from ${nativeLabSource} join scoped h on h.medical_record_id=p.ma_ho_so
   left join ketquacanlamsang r on r.ma_ket_qua_can_lam_sang=i.ma_ket_qua_can_lam_sang
   left join ketquacanlamsangcap cap on cap.ma_ket_qua_can_lam_sang=r.ma_ket_qua_can_lam_sang
   left join ketquacanlamsangman man on man.ma_ket_qua_can_lam_sang=r.ma_ket_qua_can_lam_sang
   where ${visibleNativeLab}`;
}

export async function readCareFeed(c:Context){
 const {actor,query}=c,kind=query.kind;
 check(kind==='prescriptions'||kind==='labs');
 const rx=kind==='prescriptions';
 const sort=query.sort??'newest';
 check(sort==='newest'||sort==='oldest');
 const status=query.status??'all';
 check(status==='all'||(!rx&&(status==='pending'||status==='ready')));
 const raw=query.keyword??'';
 check(typeof raw==='string'&&raw.length<=100);
 const from=dateBound(query.date_from),to=dateBound(query.date_to);
 check(!from||!to||from<=to);
 const page=id(query.page??1),limit=id(query.limit??8),offset=(page-1)*limit;
 check(limit<=100&&Number.isSafeInteger(offset));
 const words=searchText(raw).trim().split(/\s+/u).filter(Boolean);
 const date=rx?'tracking_date':'ordered_on', key=rx?'prescription_id':'id', direction=sort==='oldest'?'asc':'desc';
 const catalogSearch=rx?`prescription_id,doctor_name,
   case prescription_status when 'HOAN_THANH' then 'Đã hoàn thành' when 'DANG_DIEU_TRI' then 'Đang điều trị' end,
   (select string_agg(it->>'medicine_name',' ') from jsonb_array_elements(orders.items) it)`
   :`lab_request_id,test_name,result_value,unit,
   case when result_status='CO_KET_QUA' then 'Đã có kết quả' else 'Chờ kết quả' end`;
 const text=searchSql(`concat_ws(' ',patient_name,'HS-'||medical_record_id,medical_record_id,note,
   ${date},to_char(${date},'DD/MM/YYYY'),${catalogSearch})`);
 const native=await usesNativeRecords();
 const branch=['doctor','nurse'].includes(actor.role)?await staffBranch(actor.person):null;
 c.res.set('Cache-Control','private, no-store');
 const row=await one(`
   with scoped as (${chartScope(native)}), orders as (${rx?prescriptions(native):labs(native)}), matching as (
     select * from orders where ($5::date is null or ${date}>=$5) and ($6::date is null or ${date}<=$6)
       and not exists (select 1 from unnest($7::text[]) as words(word) where strpos(${text},word)=0)
       and ${rx?"$8::text='all'":"($8::text='all' or (result_status='CO_KET_QUA')=($8='ready'))"}
   ), paged as (
     select * from matching order by ${date} ${direction} nulls last,${key} ${direction} limit $9 offset $10
   )
   select (select count(*) from matching) as total,
     coalesce((select jsonb_agg(paged order by ${date} ${direction} nulls last,${key} ${direction}) from paged),'[]') as items
 `,[actor.role,actor.id,branch,configuredClinicBranch(),from,to,words,status,limit,offset]);
 const total=Number(row.total);
 return {items:row.items,total,page,limit,has_more:total>offset+limit};
}
