import {Context,check,fail,id,one,required,sql,str,tx} from './core';
import {nativeRecord} from './native';

const episodeSource=`select e.ma_dot_ton_thuong_da::text as episode_id,e.ma_ho_so_man::text as medical_record_id,
  a.ma_tai_khoan::text as patient_id,e.ma_benh_nhan,e.ten_dot_ton_thuong_da as name,
  to_char(e.thoi_diem_xuat_hien,'YYYY-MM-DD HH24:MI:SS') as occurred_at,
  case when e.hoan_canh_xuat_hien is not null then jsonb_build_array(case e.hoan_canh_xuat_hien when 'Khac' then 'other' else e.hoan_canh_xuat_hien end)::text end as context_tags,
  e.hoan_canh_xuat_hien_khac as context_other,e.ten_thuoc_dung_gan_thoi_diem_xuat_hien as medication_name,
  e.thoi_gian_dung_thuoc_truoc_khi_xuat_hien as medication_taken_ago,e.don_vi_thoi_gian as medication_unit,
  e.chi_tiet_dot_ton_thuong as description,e.thoi_diem_tao as created_at,e.thoi_diem_cap_nhat as updated_at
  from dottonthuongda e left join taikhoan a on a.ma_nguoi=e.ma_benh_nhan`;
const locationSource=`select v.ma_vi_tri_ton_thuong::text as lesion_location_id,v.ma_dot_ton_thuong_da::text as episode_id,
  v.vi_tri_co_the as body_part,to_char(v.thoi_diem_xuat_hien,'YYYY-MM-DD HH24:MI:SS') as occurred_at,
  case when v.hoan_canh_xuat_hien is not null then jsonb_build_array(case v.hoan_canh_xuat_hien when 'Khac' then 'other' else v.hoan_canh_xuat_hien end)::text end as context_tags,
  v.hoan_canh_xuat_hien_khac as context_other,v.ten_thuoc_lien_quan as medication_name,
  v.thoi_gian_dung_thuoc_truoc_khi_xuat_hien as medication_taken_ago,v.don_vi_thoi_gian as medication_unit,
  v.thoi_diem_tao as created_at,v.thoi_diem_cap_nhat as updated_at from vitritonthuong v`;
const photoSource=`select p.ma_anh::text as photo_id,p.ma_dot_ton_thuong_da::text as episode_id,p.ma_vi_tri_ton_thuong::text as location_id,
  p.ma_tep_dinh_kem::text as attachment_id,p.moc_tien_trien as milestone,p.thoi_diem_chup as taken_at,
  p.diem_ngua_nrs::text as itch_score,p.diem_dau_nrs::text as pain_score,p.diem_bong_rat_nrs::text as burn_score,
  p.so_luong_not_san::text as hives_count,p.chi_so_auas_cuc_bo::text as local_auas,p.url_anh as annotated_url,
  ('/api/image-attachments/view/'||p.ma_tep_dinh_kem) as file_url,p.thoi_diem_tao as created_at,p.thoi_diem_cap_nhat as updated_at
  from anhchuptonthuong p`;

const optional=(v:any, max:number)=>v==null||v===''?null:str(v,max);
function nativeFields(body:any,episode:boolean){
  const values:Record<string,any>={};
  for(const [field,column,max] of [
    ['medication_name',episode?'ten_thuoc_dung_gan_thoi_diem_xuat_hien':'ten_thuoc_lien_quan',255],
    ['medication_taken_ago','thoi_gian_dung_thuoc_truoc_khi_xuat_hien',100],['medication_unit','don_vi_thoi_gian',50],
  ] as const)if(Object.hasOwn(body,field))values[column]=optional(body[field],max);
  if(Object.hasOwn(body,'description')){
    if(episode)values.chi_tiet_dot_ton_thuong=optional(body.description,1000);
    else check(!body.description,1004);
  }
  if(Object.hasOwn(body,'occurred_at')){
    const value=optional(body.occurred_at,35);
    if(value)check(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)&&Date.parse(value)<=Date.now(),1004);
    values.thoi_diem_xuat_hien=value;
  }
  if(Object.hasOwn(body,'context_tags')||Object.hasOwn(body,'context_other')){
    let tags:any;
    try{tags=body.context_tags?JSON.parse(body.context_tags):[]}catch{fail(1004)}
    check(Array.isArray(tags)&&tags.length<=1,1004);
    const tag=optional(tags[0],255);
    const other=optional(body.context_other,1000);
    check((tag==='other')===Boolean(other),1004);
    values.hoan_canh_xuat_hien=tag==='other'?'Khac':tag;
    values.hoan_canh_xuat_hien_khac=other;
  }
  return values;
}

async function readEpisode(c:Context,key:any,write=false){
  const e=await one(`${episodeSource} where e.ma_dot_ton_thuong_da=$1`,[id(key)]);
  check(e,9992);
  if(e.medical_record_id!=null){
    const r=await nativeRecord(c.actor,id(e.medical_record_id),write);
    check(r.trang_thai!=='cancelled',9992);
    if(write)check(c.actor.role!=='admin'&&r.trang_thai!=='completed',1010);
  }else check(!write&&(c.actor.role==='admin'||c.actor.person===e.ma_benh_nhan),1009);
  return e;
}

const readPhotos=(key:number)=>sql(`${photoSource} where p.ma_vi_tri_ton_thuong=$1 order by coalesce(p.thoi_diem_chup,p.thoi_diem_tao) desc nulls last,p.ma_anh desc`,[key]);
async function readLocations(key:number){
  const locations=await sql(`${locationSource} where v.ma_dot_ton_thuong_da=$1 order by v.thoi_diem_tao desc nulls last,v.ma_vi_tri_ton_thuong desc`,[key]);
  return Promise.all(locations.map(async v=>({...v,photos:await readPhotos(Number(v.lesion_location_id))})));
}

export async function nativeLesions(c:Context){
  const {parts:[kind,key,sub],method,actor,body,query}=c;
  if(kind==='lesion-photos')return nativePhotos(c);
  const episode=kind==='lesion-episodes';
  if(method==='GET'&&episode&&key==='my'){
    check(actor.role==='patient',1009);
    const target=query.medical_record_id==null?null:id(query.medical_record_id);
    return sql(`${episodeSource} where e.ma_benh_nhan=$1 and ($2::bigint is null or e.ma_ho_so_man=$2)
      and not exists(select 1 from hosobenhan h where h.ma_ho_so=e.ma_ho_so_man and h.trang_thai='cancelled') order by e.thoi_diem_tao desc nulls last,e.ma_dot_ton_thuong_da desc`,[actor.person,target]);
  }
  if(method==='GET'&&episode&&key==='record'){
    await nativeRecord(actor,id(sub));
    return sql(`${episodeSource} where e.ma_ho_so_man=$1 order by e.thoi_diem_tao desc nulls last,e.ma_dot_ton_thuong_da desc`,[id(sub)]);
  }
  if(method==='GET'&&!episode&&key==='episode'){
    await readEpisode(c,sub);
    return readLocations(id(sub));
  }
  if(method==='GET'&&episode)return {...await readEpisode(c,key),locations:await readLocations(id(key))};
  const table=episode?'dottonthuongda':'vitritonthuong';
  const pk=episode?'ma_dot_ton_thuong_da':'ma_vi_tri_ton_thuong';
  const titleField=episode?'name':'body_part',titleColumn=episode?'ten_dot_ton_thuong_da':'vi_tri_co_the';
  return tx(async()=>{
    if(method==='POST'&&!key){
      required(body,titleField,episode?'medical_record_id':'episode_id');
      let association;
      if(episode){
        const r=await nativeRecord(actor,id(body.medical_record_id),true);
        check(actor.role!=='admin'&&r.loai_benh_an==='MAN'&&!['completed','cancelled'].includes(r.trang_thai),1004);
        association={ma_ho_so_man:r.ma_ho_so,ma_benh_nhan:r.ma_benh_nhan};
      }else{
        await readEpisode(c,body.episode_id,true);
        association={ma_dot_ton_thuong_da:id(body.episode_id)};
      }
      const fields={...association,...nativeFields(body,episode),[titleColumn]:str(body[titleField],100)};
      const names=Object.keys(fields);
      const newRow=await one(`insert into ${table}(${names.join(',')}) values(${names.map((_,i)=>'$'+(i+1)).join(',')}) returning ${pk} as id`,Object.values(fields));
      return one(`${episode?episodeSource:locationSource} where ${episode?'e':'v'}.${pk}=$1`,[newRow.id]);
    }
    const target=id(key);
    const row=episode?await readEpisode(c,target,true):await one(`${locationSource} where v.ma_vi_tri_ton_thuong=$1`,[target]);
    check(row,9992);
    if(!episode)await readEpisode(c,row.episode_id,true);
    if(method==='PATCH'){
      const fields=nativeFields(body,episode);
      if(Object.hasOwn(body,titleField))fields[titleColumn]=str(body[titleField],100);
      const values=Object.entries(fields);
      check(values.length,1002);
      await sql(`update ${table} set ${values.map(([col],i)=>`${col}=$${i+2}`).join(',')} where ${pk}=$1`,[target,...values.map(([,value])=>value)]);
      return one(`${episode?episodeSource:locationSource} where ${episode?'e':'v'}.${pk}=$1`,[target]);
    }
    check(method==='DELETE',9992);
    await sql(`delete from anhchuptonthuong where ${pk}=$1`,[target]);
    if(episode)await sql('delete from vitritonthuong where ma_dot_ton_thuong_da=$1',[target]);
    await sql(`delete from ${table} where ${pk}=$1`,[target]);
    return {};
  });
}

async function nativePhotos(c:Context){
  const {parts:[,key,sub],method,actor,body}=c;
  if(method==='GET'&&key==='location'){
    const loc=await one(`${locationSource} where v.ma_vi_tri_ton_thuong=$1`,[id(sub)]);
    check(loc,9992);
    await readEpisode(c,loc.episode_id);
    return readPhotos(id(sub));
  }
  return tx(async()=>{
    let prior;
    if(method==='POST')required(body,'episode_id','attachment_id','milestone');
    else{
      prior=await one(`${photoSource} where p.ma_anh=$1`,[id(key)]);
      check(prior,9992);
    }
    const e=await readEpisode(c,prior?.episode_id??body.episode_id,true);
    if(method==='DELETE'){
      await sql('delete from anhchuptonthuong where ma_anh=$1',[id(key)]);
      return {};
    }
    const fields:Record<string,any>={};
    if(body.milestone!=null){
      check(['start','peak','end','recovery','resolved','fading'].includes(body.milestone));fields.moc_tien_trien=body.milestone;
    }
    for(const [field,column,max] of [['itch_score','diem_ngua_nrs',10],['pain_score','diem_dau_nrs',10],['burn_score','diem_bong_rat_nrs',10],
      ['hives_count','so_luong_not_san',500],['local_auas','chi_so_auas_cuc_bo',100]] as const){
      if(body[field]==null)continue;
      check(typeof body[field]==='string'&&/^\d+$/.test(body[field])&&Number(body[field])<=max);
      fields[column]=Number(body[field]);
    }
    if(method==='POST'){
      const file=await one('select ma_tai_khoan,ma_ho_so from tepdinhkem where ma_tep_dinh_kem=$1',[id(body.attachment_id)]);
      check(file,9992);
      check(file.ma_tai_khoan===actor.id&&String(file.ma_ho_so)===e.medical_record_id,1009);
      if(body.location_id!=null)check(await one('select 1 from vitritonthuong where ma_vi_tri_ton_thuong=$1 and ma_dot_ton_thuong_da=$2',[id(body.location_id),e.episode_id]),9992);
      const names=Object.keys(fields);
      const p=await one(`insert into anhchuptonthuong(ma_tep_dinh_kem,ma_dot_ton_thuong_da,ma_vi_tri_ton_thuong,thoi_diem_chup,${names.join(',')})
        values($1,$2,$3,coalesce($4::timestamptz,now()),${names.map((_,i)=>'$'+(i+5)).join(',')}) returning ma_anh`,
        [body.attachment_id,e.episode_id,body.location_id??null,body.taken_at??null,...Object.values(fields)]);
      return one(`${photoSource} where p.ma_anh=$1`,[p.ma_anh]);
    }
    check(method==='PATCH'&&sub==='milestone',9992);
    const values=Object.entries(fields);
    check(values.length,1002);
    await sql(`update anhchuptonthuong set ${values.map(([col],i)=>`${col}=$${i+2}`).join(',')} where ma_anh=$1`,[id(key),...values.map(([,v])=>v)]);
    return one(`${photoSource} where p.ma_anh=$1`,[id(key)]);
  });
}
