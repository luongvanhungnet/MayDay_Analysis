// Shared by order history and the chart picker so they use the same
// order rows. The picker can check eligibility without loading details.
export const visiblePrescription = "d.trang_thai_don is distinct from 'HUY'";
export const nativePrescriptionSource =
  'donthuoc d join phienkham p using(ma_phien_kham) join nguoi n on n.ma_nguoi=p.ma_bac_si';

export const nativeLabSource = `chidinhcanlamsang c join phienkham p using(ma_phien_kham)
  join chitietchidinhcanlamsang i using(ma_chi_dinh) join danhmuccanlamsang d using(ma_can_lam_sang)`;
export const visibleNativeLab = "c.trang_thai<>'HUY' and i.trang_thai<>'HUY'";
export const compatibleLabSource = 'lab_request_items i join lab_requests p on p.id=i.lab_request_id';
