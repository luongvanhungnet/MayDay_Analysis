// Scalar expression for the fixed native schema; outer "h" is exactly one hosobenhan.
// Use recorded instants only. A date of a future appointment is not a modification;
// simply opening a chart must never move its clock forward.
export const nativeUpdatedAt = `greatest(
  h.thoi_diem_kham_lan_dau,
  (to_jsonb(h)->>'thoi_diem_cap_nhat')::timestamptz,
  (to_jsonb(h)->>'thoi_diem_huy')::timestamptz,
  (to_jsonb(h)->>'thoi_diem_tao')::timestamptz,
  (select max(at) from (
    select greatest(f.thoi_diem_tao,f.thoi_diem_nop,(to_jsonb(f)->>'thoi_diem_cap_nhat')::timestamptz) as at
      from phieutraloi f where f.ma_ho_so=h.ma_ho_so
    union all select a.thoi_diem_cap_nhat from phieutraloi f join cautraloi a using(ma_phieu) where f.ma_ho_so=h.ma_ho_so
    union all select b.thoi_diem_cap_nhat from benhanmaydaycap b where b.ma_ho_so=h.ma_ho_so
    union all select d.thoi_diem_cap_nhat from donthuoc d where d.ma_ho_so=h.ma_ho_so
    union all select t.thoi_diem_cap_nhat from tepdinhkem t where t.ma_ho_so=h.ma_ho_so
    union all select u.thoi_diem_cap_nhat from nhatkyuashangngay u where u.ma_ho_so_man=h.ma_ho_so
    union all select e.thoi_diem_cap_nhat from dottonthuongda e where e.ma_ho_so_man=h.ma_ho_so
    union all select v.thoi_diem_cap_nhat from dottonthuongda e join vitritonthuong v using(ma_dot_ton_thuong_da) where e.ma_ho_so_man=h.ma_ho_so
    union all select i.thoi_diem_cap_nhat from anhchuptonthuong i join tepdinhkem t using(ma_tep_dinh_kem) where t.ma_ho_so=h.ma_ho_so
    union all select r.thoi_diem_cap_nhat from phienkham v join ketquacanlamsang r using(ma_phien_kham) where v.ma_ho_so=h.ma_ho_so
    union all select greatest((to_jsonb(c)->>'thoi_diem_tao')::timestamptz,(to_jsonb(c)->>'thoi_diem_chi_dinh')::timestamptz,
      (to_jsonb(c)->>'thoi_diem_cap_nhat')::timestamptz,(to_jsonb(i)->>'thoi_diem_cap_nhat')::timestamptz)
      from phienkham v join chidinhcanlamsang c using(ma_phien_kham)
      left join chitietchidinhcanlamsang i using(ma_chi_dinh) where v.ma_ho_so=h.ma_ho_so
  ) events)
)`;
