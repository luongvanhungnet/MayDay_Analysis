import {Context, check, one, sql} from './core';

// Read-only operating statistics for the admin overview. Uses the native
// tables only, so it works on the cloud schema and on the extended copy.
const visibleAccount="to_jsonb(a)->>'deleted_at' is null";
const visibleRecord="to_jsonb(h)->>'deleted_at' is null";
const n=(v:any)=>v==null?0:Number(v);

export async function adminOverview(c:Context){
 check(c.actor.role==='admin',1009);
 check(c.method==='GET',9992);
 const [totals,roles,records,monthly,uas7,branches,templates,labs]=await Promise.all([
  one(`select
    (select count(*) from taikhoan a where ${visibleAccount}) accounts,
    (select count(*) from taikhoan a where ${visibleAccount} and a.trang_thai_hoat_dong) active_accounts,
    (select count(*) from taikhoan a where ${visibleAccount} and a.thoi_diem_tao>=date_trunc('month',now())) new_accounts_month,
    (select count(*) from taikhoan a where ${visibleAccount} and a.thoi_diem_tao>=date_trunc('month',now())-interval '1 month'
       and a.thoi_diem_tao<date_trunc('month',now())) new_accounts_prev_month,
    (select count(*) from phienkham where ngay_kham>=date_trunc('month',current_date)) encounters_month,
    (select count(*) from phienkham where ngay_kham>=date_trunc('month',current_date)-interval '1 month'
       and ngay_kham<date_trunc('month',current_date)) encounters_prev_month,
    (select count(*) from donthuoc where ngay_ke_don>=current_date-29) prescriptions_30d,
    (select count(*) from dottonthuongda where thoi_diem_tao>=now()-interval '30 days') lesion_episodes_30d,
    (select count(*) from tepdinhkem) attachments,
    (select count(*) from chinhanh) branches,
    (select count(*) from khoaphong) departments,
    (select count(*) from phongkham) rooms`),
  sql(`select v.ma_vai_tro role_id,v.ten_vai_tro role_key,v.ten_hien_thi role_name,
    count(a.ma_tai_khoan) total,count(a.ma_tai_khoan) filter (where a.trang_thai_hoat_dong) active
    from vaitro v left join taikhoan a on a.ma_vai_tro=v.ma_vai_tro and ${visibleAccount}
    group by 1,2,3 having count(a.ma_tai_khoan)>0 order by total desc,role_id`),
  sql(`select h.loai_benh_an kind,h.trang_thai status,count(*) total from hosobenhan h
    where ${visibleRecord} group by 1,2 order by 1,2`),
  sql(`with months as (
     select generate_series(date_trunc('month',current_date)-interval '11 months',date_trunc('month',current_date),interval '1 month')::date m)
    select to_char(m,'YYYY-MM') as month,
     (select count(*) from phienkham p where p.ngay_kham>=m and p.ngay_kham<(m+interval '1 month')) encounters,
     (select count(*) from taikhoan a where ${visibleAccount} and a.thoi_diem_tao>=m and a.thoi_diem_tao<(m+interval '1 month')) new_accounts
    from months order by m`),
  sql(`with days as (select generate_series(current_date-29,current_date,interval '1 day')::date d)
    select to_char(d,'YYYY-MM-DD') as day,count(u.ma_nhat_ky_uas) entries,
     round(avg(u.diem_uas_ngay),1) avg_score
    from days left join nhatkyuashangngay u on u.ngay_cham_diem=d group by d order by d`),
  sql(`select c.ma_chi_nhanh id,c.ten_chi_nhanh name,c.trang_thai is_active,
     (select count(*) from khoaphong k where k.ma_chi_nhanh=c.ma_chi_nhanh) departments,
     (select count(*) from phongkham r where r.ma_chi_nhanh=c.ma_chi_nhanh) rooms,
     (select count(*) from nhanvien s join taikhoan a on a.ma_nguoi=s.ma_nhan_vien
       where s.ma_chi_nhanh=c.ma_chi_nhanh and a.trang_thai_hoat_dong and ${visibleAccount}) staff,
     (select count(*) from phienkham p join nhanvien s on s.ma_nhan_vien=p.ma_bac_si
       where s.ma_chi_nhanh=c.ma_chi_nhanh and p.ngay_kham>=current_date-29) encounters_30d
    from chinhanh c order by encounters_30d desc,staff desc,c.ma_chi_nhanh`),
  sql(`select loai_mau kind,trang_thai status,count(*) total from maubieu group by 1,2 order by 1,2`),
  sql(`select coalesce(trang_thai,'KHAC') status,count(*) total from chidinhcanlamsang group by 1 order by 2 desc`),
 ]);
 const uasEntries=uas7.reduce((s:number,r:any)=>s+n(r.entries),0);
 const uasScored=uas7.filter((r:any)=>r.avg_score!=null);
 const uasAvg=uasEntries?Math.round(uas7.reduce((s:number,r:any)=>s+n(r.avg_score)*n(r.entries),0)/uasEntries*10)/10:null;
 return {
  generated_at:new Date().toISOString(),
  totals:{
   ...Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,n(v)])),
   open_records:records.filter((r:any)=>['pending','in_progress'].includes(r.status)).reduce((s:number,r:any)=>s+n(r.total),0),
   pending_records:records.filter((r:any)=>r.status==='pending').reduce((s:number,r:any)=>s+n(r.total),0),
   records:records.reduce((s:number,r:any)=>s+n(r.total),0),
   uas7_entries_30d:uasEntries,
   uas7_active_days_30d:uasScored.length,
   uas7_avg_score_30d:uasAvg,
  },
  accounts_by_role:roles.map((r:any)=>({...r,total:n(r.total),active:n(r.active)})),
  records_by_kind_status:records.map((r:any)=>({...r,total:n(r.total)})),
  monthly:monthly.map((r:any)=>({month:r.month,encounters:n(r.encounters),new_accounts:n(r.new_accounts)})),
  uas7_daily:uas7.map((r:any)=>({day:r.day,entries:n(r.entries),avg_score:r.avg_score==null?null:Number(r.avg_score)})),
  branches:branches.map((r:any)=>({...r,departments:n(r.departments),rooms:n(r.rooms),staff:n(r.staff),encounters_30d:n(r.encounters_30d)})),
  templates_by_kind_status:templates.map((r:any)=>({...r,total:n(r.total)})),
  lab_orders_by_status:labs.map((r:any)=>({...r,total:n(r.total)})),
 };
}
