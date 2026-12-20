import {Context, check, fail, id, one, required, sql, str, tx} from './core';
import {nativeRecord} from './native';
import {readRecordPrescriptions} from './prescription-history';
import {nativeLabSource,nativePrescriptionSource,visibleNativeLab,visiblePrescription} from './care-order-source';

const noteOf=(value:any)=>value==null||value===''?null:str(value,1000);

export async function nativeOrders(c:Context){
  const {parts:[kind,key],method,actor,body}=c;
  if(method==='GET'){
    const record=await nativeRecord(actor,id(key));
    if(kind==='prescriptions'){
      return readRecordPrescriptions(c.query,`select d.ma_don_thuoc as prescription_id,n.ho_ten as doctor_name,
        d.trang_thai_don as prescription_status,d.ngay_ke_don as prescribed_on,
        d.ghi_chu_dieu_tri as note,d.thoi_diem_tao as created_at,
        coalesce((select jsonb_agg(jsonb_build_object('medicine_name',coalesce(t.ten_thuoc,i.ten_thuoc_bo_sung),
            'dosage',i.lieu_dung,'duration',i.thoi_gian_dung) order by i.ma_chi_tiet_don_thuoc)
          from chitietdonthuoc i left join thuoc t using(ma_thuoc) where i.ma_don_thuoc=d.ma_don_thuoc),'[]') as items
        from ${nativePrescriptionSource}
        where d.ma_ho_so=$1 and ($2::bigint is null or d.ma_don_thuoc=$2) and ${visiblePrescription}
        order by d.ngay_ke_don desc nulls last,d.thoi_diem_tao desc nulls last,d.ma_don_thuoc desc`,record.ma_ho_so);
    }
    if(kind==='lab-catalog'){
      check(actor.role==='doctor'&&record.assigned_doctor_id===actor.id,1009);
      return sql(`select ma_can_lam_sang as code,ten as name from danhmuccanlamsang
        where dang_su_dung and pham_vi in ('CA_HAI',$1) order by ten,ma_can_lam_sang`,[record.loai_benh_an]);
    }
    if(kind==='lab-results'){
      return sql(`select i.ma_chi_tiet as id,d.ten as test_name,c.ma_chi_dinh as lab_request_id,
        i.trang_thai as result_status,
        (coalesce((to_jsonb(c)->>'thoi_diem_chi_dinh')::timestamptz,
          (to_jsonb(c)->>'thoi_diem_tao')::timestamptz) at time zone 'Asia/Ho_Chi_Minh')::date::text as ordered_on,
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
        from ${nativeLabSource}
        left join ketquacanlamsang r on r.ma_ket_qua_can_lam_sang=i.ma_ket_qua_can_lam_sang
        left join ketquacanlamsangcap cap on cap.ma_ket_qua_can_lam_sang=r.ma_ket_qua_can_lam_sang
        left join ketquacanlamsangman man on man.ma_ket_qua_can_lam_sang=r.ma_ket_qua_can_lam_sang
        where p.ma_ho_so=$1 and ${visibleNativeLab} order by coalesce((to_jsonb(c)->>'thoi_diem_chi_dinh')::timestamptz,(to_jsonb(c)->>'thoi_diem_tao')::timestamptz) desc nulls last,c.ma_chi_dinh desc,i.ma_chi_tiet`,[record.ma_ho_so]);
    }
    fail(9992);
  }
  check(method==='POST'&&!key&&['prescriptions','lab-requests'].includes(kind),9992);
  check(actor.role==='doctor',1009);
  required(body,'medical_record_id','items');
  const prescription=kind==='prescriptions';
  check(Array.isArray(body.items),1003);
  check(body.items.length>0,1002);
  check(body.items.length<=(prescription?30:20));
  const note=noteOf(body.note);
  return tx(async()=>{
    const record=await nativeRecord(actor,id(body.medical_record_id),true);
    check(record.assigned_doctor_id===actor.id,1009);
    check(record.trang_thai==='in_progress'&&record.ma_phien_kham,9994);
    const recipient=record.owner,rid=record.ma_ho_so;
    let result;
    let orderId;
    if(prescription){
      check(!await one("select 1 from donthuoc where ma_phien_kham=$1 and trang_thai_don is distinct from 'HUY'",[record.ma_phien_kham]),1010);
      const row=await one(`insert into donthuoc(ma_ho_so,ma_phien_kham,ghi_chu_dieu_tri) values($1,$2,$3) returning ma_don_thuoc`,[rid,record.ma_phien_kham,note]);
      for(const item of body.items){
        required(item,'medicine_name','dosage','duration');
        check(!item.frequency&&!item.instruction,1004);
        await sql(`insert into chitietdonthuoc(ma_don_thuoc,ten_thuoc_bo_sung,lieu_dung,thoi_gian_dung) values($1,$2,$3,$4)`,
          [row.ma_don_thuoc,str(item.medicine_name,255),str(item.dosage,100),str(item.duration,100)]);
      }
      orderId=row.ma_don_thuoc;
      result={prescription_id:orderId};
    }else{
      const codes=[];
      for(const item of body.items){
        required(item,'test_name');
        const name=str(item.test_name,200);
        const tests=await sql(`select ma_can_lam_sang from danhmuccanlamsang where dang_su_dung
          and pham_vi in ('CA_HAI',$2) and (ma_can_lam_sang=$1 or lower(ten)=lower($1)) limit 2`,[name,record.loai_benh_an]);
        check(tests.length===1,1004);
        codes.push(tests[0].ma_can_lam_sang);
      }
      check(new Set(codes).size===codes.length,1004);
      const order=await one(`select fn_tao_chi_dinh_can_lam_sang($1,$2,$3::text[],'THUONG',null,$4) as id`,[record.ma_phien_kham,actor.person,codes,note]);
      for(const [index,item] of body.items.entries()){
        const description=noteOf(item.description??item.note);
        if(description)await sql('update chitietchidinhcanlamsang set ghi_chu=$3 where ma_chi_dinh=$1 and ma_can_lam_sang=$2',[order.id,codes[index],description]);
      }
      const items=await sql(`select i.ma_chi_tiet as id,d.ten as test_name,i.ghi_chu as note
        from chitietchidinhcanlamsang i join danhmuccanlamsang d using(ma_can_lam_sang)
        where ma_chi_dinh=$1 order by i.ma_chi_tiet`,[order.id]);
      orderId=order.id;
      result={id:orderId,status:'pending',items};
    }
    await sql(`insert into thongbao(ma_tai_khoan,ma_loai_thong_bao,tieu_de,noi_dung,du_lieu)
      select $1,ma_loai_thong_bao,$3,'Vui lòng xem hồ sơ khám.',$4
      from danhmucloaithongbao where ma_loai_thong_bao=$2`,
      [recipient,prescription?'DON_THUOC':'KET_QUA_CAN_LAM_SANG',prescription?'Đơn thuốc mới':'Chỉ định xét nghiệm',{medical_record_id:rid,[prescription?'prescription_id':'lab_request_id']:orderId}]);
    return {medical_record_id:rid,created_by:actor.id,...result};
  });
}
