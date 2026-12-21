import {check, configuredClinicBranch, Context, id, one, staffBranch} from './core'
import {nativeRecordFrom, usesNativeRecords} from './native'
import {compatibleLabSource,nativeLabSource,nativePrescriptionSource,visibleNativeLab,visiblePrescription} from './care-order-source'
import {searchSql,searchText} from './search'
import {labResultRow,labResultValues} from './lab-result-entry'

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
 if(native)return `select distinct h.ma_ho_so as medical_record_id, n.ho_ten as patient_name,
   h.trang_thai as record_status, encounter.ma_bac_si as assigned_person
   ${nativeRecordFrom}
   where h.trang_thai<>'cancelled' and (
     $1::text='admin' or ($1='patient' and a.ma_tai_khoan=$2::bigint)
     or ($1 in ('doctor','nurse') and coalesce(nv.ma_chi_nhanh,intake.ma_chi_nhanh,prior.ma_chi_nhanh,
       case when h.trang_thai='pending' then $4::bigint end)=$3::bigint))`;
 return `select distinct h.ma_ho_so as medical_record_id, n.ho_ten as patient_name,
   h.trang_thai as record_status, null::bigint as assigned_person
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
 return `select h.medical_record_id,h.patient_name,h.record_status,d.ma_don_thuoc as prescription_id,
   n.ho_ten as doctor_name,d.trang_thai_don as prescription_status,
   ${day} as prescribed_on,coalesce(${day},(d.thoi_diem_tao at time zone 'Asia/Ho_Chi_Minh')::date) as tracking_date,
   d.ghi_chu_dieu_tri as note,d.thoi_diem_tao as created_at,
   ${native?`p.lan_kham_thu as visit_number,p.loai_benh_an as record_kind,p.ngay_kham as visit_on,
   p.ngay_hen_tai_kham as revisit_on,p.dan_do as advice,coalesce(d.ngung_thuoc_lan_sau,false) as stop_before_revisit,
   d.thuoc_can_ngung_truoc_tai_kham as stop_medicines,p.ma_bac_si=$11::bigint as mine`
   :`null::int as visit_number,null::text as record_kind,null::date as visit_on,null::date as revisit_on,
   null::text as advice,false as stop_before_revisit,null::text as stop_medicines,(to_jsonb(d)->>'created_by')::bigint=$2::bigint as mine`},
   coalesce((select jsonb_agg(jsonb_build_object('medicine_name',coalesce(t.ten_thuoc,i.ten_thuoc_bo_sung),
       'dosage',i.lieu_dung,'duration',i.thoi_gian_dung${native?",'active_ingredient',t.hoat_chat,'drug_group',t.nhom_dieu_tri":",'frequency',i.frequency,'instruction',i.instruction"}) order by i.ma_chi_tiet_don_thuoc)
     from chitietdonthuoc i left join thuoc t using(ma_thuoc) where i.ma_don_thuoc=d.ma_don_thuoc),'[]') as items
   from ${source} join scoped h on h.medical_record_id=d.ma_ho_so
   where ${visiblePrescription}`;
}

function labs(native:boolean){
 if(!native)return `select h.medical_record_id,h.patient_name,i.id,i.test_name,i.lab_request_id,
   case when v.result_value is not null and btrim(v.result_value)<>'' then 'CO_KET_QUA' else 'CHO_KET_QUA' end as result_status,
   v.result_value,v.unit,v.reference_range,v.note,
   (to_jsonb(p)->>'created_at')::timestamptz as ordered_at,
   ((to_jsonb(p)->>'created_at')::timestamptz at time zone 'Asia/Ho_Chi_Minh')::date as ordered_on
   from ${compatibleLabSource}
   join scoped h on h.medical_record_id=p.medical_record_id
   left join lateral (
     select v.result_value,v.unit,v.reference_range,v.note from lab_results v
     where v.lab_request_item_id=i.id order by v.created_at desc nulls last,v.id desc limit 1
   ) v on true`;
 return `select h.medical_record_id,h.patient_name,i.ma_chi_tiet as id,d.ten as test_name,c.ma_chi_dinh as lab_request_id,
   i.trang_thai as result_status,null::text as unit,null::text as reference_range,
   (to_jsonb(c)->>'thoi_diem_tao')::timestamptz as created_at,
   coalesce((to_jsonb(c)->>'thoi_diem_chi_dinh')::timestamptz,
     (to_jsonb(c)->>'thoi_diem_tao')::timestamptz) as ordered_at,
   (coalesce((to_jsonb(c)->>'thoi_diem_chi_dinh')::timestamptz,
     (to_jsonb(c)->>'thoi_diem_tao')::timestamptz) at time zone 'Asia/Ho_Chi_Minh')::date as ordered_on,
   case when i.trang_thai='CO_KET_QUA' then d.ten end as result_value,d.cot_ket_qua as result_columns,
   case when r.ma_ket_qua_can_lam_sang is not null then jsonb_build_object('ketquacanlamsang',to_jsonb(r),
     'ketquacanlamsangcap',to_jsonb(cap),'ketquacanlamsangman',to_jsonb(man)) end as result_stored,
   coalesce(i.ghi_chu,r.can_lam_sang_khac_ghi_chu,c.ghi_chu) as note
   from ${nativeLabSource} join scoped h on h.medical_record_id=p.ma_ho_so
   left join ketquacanlamsang r on r.ma_ket_qua_can_lam_sang=i.ma_ket_qua_can_lam_sang
   left join ketquacanlamsangcap cap on cap.ma_ket_qua_can_lam_sang=r.ma_ket_qua_can_lam_sang
   left join ketquacanlamsangman man on man.ma_ket_qua_can_lam_sang=r.ma_ket_qua_can_lam_sang
   where ${visibleNativeLab}`;
}

// One row per lab order with its items, matching the spec's lab02 shape.
const labRequests=`select h.medical_record_id,h.patient_name,c.ma_chi_dinh as id,c.ma_chi_dinh as lab_request_id,
   case when x.ready_count=0 then 'pending' when x.ready_count=x.item_count then 'ready' else 'partial' end as progress,
   c.muc_do_uu_tien as priority,c.ly_do_chi_dinh as reason,c.ghi_chu as note,bs.ho_ten as doctor_name,
   c.ma_bac_si=$11::bigint as mine,p.lan_kham_thu as visit_number,p.loai_benh_an as record_kind,
   (to_jsonb(c)->>'thoi_diem_tao')::timestamptz as created_at,
   c.thoi_diem_chi_dinh as ordered_at,(c.thoi_diem_chi_dinh at time zone 'Asia/Ho_Chi_Minh')::date as ordered_on,
   ($1::text='doctor' and h.assigned_person=$11::bigint and c.ma_bac_si=$11::bigint
     and h.record_status in ('in_progress','completed') and p.loai_benh_an in ('CAP','MAN')) as can_enter,
   x.items,x.item_count,x.ready_count,x.test_names
   from chidinhcanlamsang c join phienkham p using(ma_phien_kham)
   join scoped h on h.medical_record_id=p.ma_ho_so
   left join nguoi bs on bs.ma_nguoi=c.ma_bac_si
   cross join lateral (
     select jsonb_agg(jsonb_build_object('id',i.ma_chi_tiet,'test_name',d.ten,'group',d.nhom,'status',i.trang_thai,
         'result_at',i.thoi_diem_co_ket_qua,'note',coalesce(i.ghi_chu,r.can_lam_sang_khac_ghi_chu),'columns',d.cot_ket_qua,
         'stored',case when r.ma_ket_qua_can_lam_sang is not null then jsonb_build_object('ketquacanlamsang',to_jsonb(r),
           'ketquacanlamsangcap',to_jsonb(cap),'ketquacanlamsangman',to_jsonb(man)) end) order by i.ma_chi_tiet) as items,
       count(*)::int as item_count,(count(*) filter (where i.trang_thai='CO_KET_QUA'))::int as ready_count,
       string_agg(d.ten,' ') as test_names
     from chitietchidinhcanlamsang i join danhmuccanlamsang d using(ma_can_lam_sang)
     left join ketquacanlamsang r on r.ma_ket_qua_can_lam_sang=i.ma_ket_qua_can_lam_sang
     left join ketquacanlamsangcap cap on cap.ma_ket_qua_can_lam_sang=r.ma_ket_qua_can_lam_sang
     left join ketquacanlamsangman man on man.ma_ket_qua_can_lam_sang=r.ma_ket_qua_can_lam_sang
     where i.ma_chi_dinh=c.ma_chi_dinh and i.trang_thai<>'HUY'
   ) x
   where c.trang_thai<>'HUY' and x.item_count>0`;

export async function readCareFeed(c:Context){
 const {actor,query}=c,kind=query.kind;
 check(kind==='prescriptions'||kind==='labs');
 const rx=kind==='prescriptions';
 const sort=query.sort??'newest';
 check(sort==='newest'||sort==='oldest');
 const native=await usesNativeRecords();
 const grouped=!rx&&query.group==='request'&&native;
 const status=query.status??'all';
 check(status==='all'||(rx?['active','done'].includes(status):['pending','ready',...(grouped?['partial']:[])].includes(status)));
 const mine=query.mine==='1';
 check(query.mine===undefined||query.mine==='0'||mine);
 const raw=query.keyword??'';
 check(typeof raw==='string'&&raw.length<=100);
 const from=dateBound(query.date_from),to=dateBound(query.date_to);
 check(!from||!to||from<=to);
 const page=id(query.page??1),limit=id(query.limit??8),offset=(page-1)*limit;
 check(limit<=100&&Number.isSafeInteger(offset));
 const words=searchText(raw).trim().split(/\s+/u).filter(Boolean);
 const date=rx?'tracking_date':'ordered_on', key=rx?'prescription_id':'id', direction=sort==='oldest'?'asc':'desc';
 // Keep calendar dates for filtering, not sorting. A backdated order still
 // belongs with the records created when it was entered, not the visit day.
 // Some native schemas have no creation column for lab requests. The request
 // ID is the entry-order fallback; item order within a request never reverses.
 const stamp=rx||native?'created_at':'ordered_at';
 const order=`${stamp} ${direction} nulls last,${!rx&&native&&!grouped?`lab_request_id ${direction},id asc`:`${key} ${direction}`}`;
 // Bucket each row falls into for the status filter and its counts.
 const bucket=rx?"case prescription_status when 'DANG_DIEU_TRI' then 'active' when 'HOAN_THANH' then 'done' else 'unknown' end"
   :grouped?'progress':"case when result_status='CO_KET_QUA' then 'ready' else 'pending' end";
 const catalogSearch=rx?`prescription_id,doctor_name,
   case prescription_status when 'HOAN_THANH' then 'Đã hoàn thành' when 'DANG_DIEU_TRI' then 'Đang điều trị' end,
   case record_status when 'draft' then 'Bản nháp' when 'pending' then 'Chờ tiếp nhận' when 'in_progress' then 'Đang khám' when 'completed' then 'Đã hoàn tất' end,
   (select string_agg(it->>'medicine_name',' ') from jsonb_array_elements(orders.items) it)`
   :grouped?`lab_request_id,test_names,doctor_name,reason,
   case progress when 'ready' then 'Đã đủ kết quả' when 'partial' then 'Có một phần' else 'Chờ kết quả' end,
   case when priority='KHAN' then 'Khẩn' end`
   :`lab_request_id,test_name,result_value,unit,
   case when result_status='CO_KET_QUA' then 'Đã có kết quả' else 'Chờ kết quả' end`;
 const text=searchSql(`concat_ws(' ',patient_name,'HS-'||medical_record_id,medical_record_id,note,
   ${date},to_char(${date},'DD/MM/YYYY'),${catalogSearch})`);
 const branch=['doctor','nurse'].includes(actor.role)?await staffBranch(actor.person):null;
 c.res.set('Cache-Control','private, no-store');
 const row=await one(`
   with scoped as (${chartScope(native)}), orders as (${rx?prescriptions(native):grouped?labRequests:labs(native)}), base as (
     select orders.*,${bucket} as bucket from orders where ($5::date is null or ${date}>=$5) and ($6::date is null or ${date}<=$6)
       and not exists (select 1 from unnest($7::text[]) as words(word) where strpos(${text},word)=0)
       and ($11::bigint is null or true) and (not $12::boolean or ${rx||grouped?'mine':'true'})
   ), matching as (
     select * from base where $8::text='all' or bucket=$8
   ), paged as (
     select * from matching order by ${order} limit $9 offset $10
   )
   select (select count(*) from matching) as total,
     (select coalesce(jsonb_object_agg(bucket,n),'{}') from (select bucket,count(*) as n from base group by bucket) b) as counts,
     coalesce((select jsonb_agg(paged order by ${order}) from paged),'[]') as items
 `,[actor.role,actor.id,branch,configuredClinicBranch(),from,to,words,status,limit,offset,actor.person,mine]);
 const total=Number(row.total);
 const counts=Object.fromEntries(Object.entries(row.counts??{}).map(([k,v])=>[k,Number(v)]));
 c.extra.status_counts={...counts,all:Object.values(counts).reduce((a,b)=>a+b,0)};
 if(!rx&&!grouped&&native)row.items=row.items.map(labResultRow);
 if(grouped)for(const order of row.items)order.items=(order.items??[]).map(({columns,stored,...item}:any)=>
   ({...item,results:labResultValues(columns,stored)}));
 return {items:row.items,total,page,limit,has_more:total>offset+limit};
}
