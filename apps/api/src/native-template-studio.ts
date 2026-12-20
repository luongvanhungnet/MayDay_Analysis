import {randomUUID} from 'node:crypto';
import {Context,check,fail,id,one,required,sql,str,tx} from './core';
import {setNativeClinician} from './native';

const types=['CHU','SO','NGAY','CO_KHONG','CHON_MOT','CHON_NHIEU'];
const optional=(value:any,max:number)=>value==null||value===''?null:str(value,max);
const typeChoices=(type:string)=>type==='CHON_MOT'||type==='CHON_NHIEU';
const columns=`ma_mau as id,ma_code as code,phien_ban as version,ten_mau as name,mo_ta as description,
  trang_thai as status,pham_vi_chia_se='CONG_KHAI' as shared`;

export async function nativeTemplateSections(templateId:number) {
  return sql(`SELECT s.ma_phan AS section_id, s.tieu_de AS title, s.thu_tu AS "order",
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id',q.ma_cau_hoi,'question_id',q.ma_code,'question_text',q.noi_dung,'order',q.thu_tu,'is_required',q.bat_buoc::int::text,
      'type_question',CASE q.loai_cau_hoi WHEN 'SO' THEN 'number' WHEN 'NGAY' THEN 'date' WHEN 'CO_KHONG' THEN 'boolean'
        WHEN 'CHON_MOT' THEN 'radio' WHEN 'CHON_NHIEU' THEN 'checkbox' ELSE 'text' END,
      'parent_question_id',parent.ma_code,'visibility',q.dieu_kien_hien_thi,
      'min',q.gia_tri_nho_nhat,'max',q.gia_tri_lon_nhat,'unit',q.don_vi,
      'options',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',o.ma_lua_chon,'option_text',o.noi_dung,
        'option_value',o.ma_code,'order',o.thu_tu) ORDER BY o.thu_tu,o.ma_lua_chon) FROM luachon o
        WHERE o.ma_cau_hoi=q.ma_cau_hoi),'[]'::jsonb)) ORDER BY q.thu_tu,q.ma_cau_hoi)
      FROM cauhoi q LEFT JOIN cauhoi parent ON parent.ma_cau_hoi=q.ma_cau_hoi_cha
      WHERE q.ma_mau=s.ma_mau AND q.ma_phan=s.ma_phan),'[]'::jsonb) AS questions
    FROM phanmau s WHERE s.ma_mau=$1 ORDER BY s.thu_tu,s.ma_phan`,[templateId]);
}

function code(value:any){
  const key=str(value,50);
  check(/^[A-Z][A-Z0-9_]{2,49}$/.test(key));
  return key;
}

export async function nativeTemplateStudio(c:Context){
  const {actor,method,parts:[,,key,action,target],body}=c;
  const admin=actor.role==='admin';
  check(admin||actor.role==='doctor',1009);
  check(c.parts.length<=5,9992);
  if(method==='GET'){
    // Doctors can browse active shared clinical templates, but can mutate only their own.
    const scope="($1::boolean OR ma_nguoi_tao=$2 OR (trang_thai='DANG_DUNG' AND pham_vi_chia_se='CONG_KHAI'))";
    const readable=`select ${columns},($1::boolean OR coalesce(ma_nguoi_tao=$2,false)) as can_edit from maubieu where loai_mau='BENH_AN' and ${scope}`;
    if(!key)return sql(readable+' order by coalesce(thoi_diem_tao,thoi_diem_cap_nhat) desc nulls last,ma_mau desc',[admin,actor.person]);
    const t=await one(readable+' and ma_mau=$3',[admin,actor.person,id(key)]);
    check(t,9992);
    return {...t,sections:await nativeTemplateSections(t.id)};
  }
  return tx(async()=>{
    // Supply the authenticated admin's own person for template audit triggers.
    // Never assign drafts to another person or bypass DB ownership constraints.
    if(admin)await sql("select set_config('mayday.ma_nguoi',$1,true)",[String(actor.person)]);
    else await setNativeClinician(actor);
    if(method==='POST'&&!key){
      required(body,'code','name');
      try {return await one(`insert into maubieu(ma_code,loai_mau,ten_mau,mo_ta,ma_nguoi_tao,pham_vi_chia_se)
        values($1,'BENH_AN',$2,$3,$4,$5) returning ${columns}`,
        [code(body.code),str(body.name,200),optional(body.description,1000),actor.person,body.shared===true?'CONG_KHAI':'RIENG_TU']);
      } catch(e:any) {
        // Older installations may enforce a doctor-only creator FK, trigger, or RLS policy.
        // Roll the same transaction back. Never substitute another person's identifier.
        if(admin && ['23503','42501','P0001'].includes(e?.code)) fail(1009,{reason:'admin_template_create_restricted'});
        throw e;
      }
    }
    const t=await one(`select ${columns} from maubieu where ma_mau=$1 and (ma_nguoi_tao=$2 or $3::boolean) and loai_mau='BENH_AN' for update`,[id(key),actor.person,admin]);
    check(t,9992);
    if(method==='POST'&&action==='version'){
      check(t.status!=='NHAP',1010);
      check(!await one("select 1 from maubieu where ma_code=$1 and trang_thai='NHAP'",[t.code]),1010);
      const next=await one('select fn_sao_chep_mau_benh_an($1) as id',[t.id]);
      return next;
    }
    if(method==='POST'&&action==='archive'){
      check(t.status==='DANG_DUNG',1010);
      await sql("update maubieu set trang_thai='NGUNG_DUNG' where ma_mau=$1",[t.id]);
      return {};
    }
    check(t.status==='NHAP',1010);
    if(method==='POST'&&action==='publish'){
      check(await one('select 1 from cauhoi where ma_mau=$1 limit 1',[t.id]),1004);
      await sql('select fn_phat_hanh_mau($1)',[t.id]);
      return {};
    }
    if(!action&&method==='PUT'){
      required(body,'name');
      return one(`update maubieu set ten_mau=$2,mo_ta=$3,pham_vi_chia_se=$4 where ma_mau=$1 returning ${columns}`,
        [t.id,str(body.name,200),optional(body.description,1000),body.shared===true?'CONG_KHAI':'RIENG_TU']);
    }
    if(!action&&method==='DELETE'){
      await sql('delete from maubieu where ma_mau=$1',[t.id]);
      return {};
    }
    if(action==='sections'){
      if(method==='POST'&&!target){
        required(body,'title');
        return one(`insert into phanmau(ma_mau,tieu_de,thu_tu) select $1,$2,coalesce(max(thu_tu),0)+1
          from phanmau where ma_mau=$1 returning ma_phan as id`,[t.id,str(body.title,200)]);
      }
      const section=id(target);
      if(method==='PUT'){
        required(body,'title');
        check(await one(`update phanmau set tieu_de=$3 where ma_mau=$1 and ma_phan=$2 returning ma_phan`,[t.id,section,str(body.title,200)]),9992);
      }else if(method==='DELETE'){
        check(await one(`delete from phanmau where ma_mau=$1 and ma_phan=$2 returning ma_phan`,[t.id,section]),9992);
      }else fail(9992);
      return {};
    }
    if(action==='questions'){
      if(method==='DELETE'){
        check(await one(`delete from cauhoi where ma_mau=$1 and ma_cau_hoi=$2 returning ma_cau_hoi`,[t.id,id(target)]),9992);
        return {};
      }
      check(method==='POST'||method==='PUT',9992);
      required(body,'text');
      let q;
      if(method==='POST'){
        required(body,'type','section');
        check(types.includes(body.type));
        const section=id(body.section);
        check(await one('select 1 from phanmau where ma_mau=$1 and ma_phan=$2',[t.id,section]),9992);
        q=await one(`insert into cauhoi(ma_mau,ma_phan,ma_code,noi_dung,loai_cau_hoi,bat_buoc,thu_tu)
          select $1,$2,$3,$4,$5,$6,coalesce(max(thu_tu),0)+1 from cauhoi where ma_phan=$2
          returning ma_cau_hoi,loai_cau_hoi,ma_code`,[t.id,section,
          'Q_'+randomUUID().replaceAll('-','').toUpperCase(),str(body.text,1000),body.type,body.required===true]);
      }else{
        q=await one(`update cauhoi set noi_dung=$3,bat_buoc=$4 where ma_mau=$1 and ma_cau_hoi=$2 returning ma_cau_hoi,loai_cau_hoi`,
          [t.id,id(target),str(body.text,1000),body.required===true]);
        check(q,9992);
      }
      if(typeChoices(q.loai_cau_hoi)&&body.options!==undefined){
        check(Array.isArray(body.options)&&body.options.length>0&&body.options.length<=50,1004);
        await sql('delete from luachon where ma_cau_hoi=$1',[q.ma_cau_hoi]);
        for(const [index,option] of body.options.entries()){
          await sql(`insert into luachon(ma_cau_hoi,loai_cau_hoi,ma_code,noi_dung,thu_tu) values($1,$2,$3,$4,$5)`,
            [q.ma_cau_hoi,q.loai_cau_hoi,code(option.code),str(option.text,200),index+1]);
        }
      }else if(method==='POST')check(!typeChoices(q.loai_cau_hoi),1002);
      return {id:q.ma_cau_hoi,...(method==='POST'?{code:q.ma_code}:{})};
    }
    fail(9992);
  });
}
