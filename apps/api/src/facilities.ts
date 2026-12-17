import {Context,check,fail,id,int,one,required,sql,str,tx,hasColumn} from './core';

// All identifiers are selected from this closed mapping. User values are bound.
const department = {
  table:'khoaphong', key:'ma_khoa_phong', name:'ten_khoa_phong',
  parent:'ma_chi_nhanh', parameter:'branch_id',
};
const room = {
  table:'phongkham',key:'ma_phong_kham',name:'ten_phong_kham',
  parent:'ma_khoa_phong',parameter:'department_id',
};

export async function facilities(c:Context) {
  const {actor,parts,method,query,body}=c;
  const config=parts[0]==='rooms'?room:department;
  const {table,key,name,parent,parameter}=config;
  const parentValue=config===room?`(to_jsonb(${table})->>'${parent}')::bigint`:parent;
  const columns=`${key} AS id, ${name} AS name, ${parentValue} AS ${parameter},
    to_jsonb(${table})->>'mo_ta' AS description,
    (to_jsonb(${table})->>'thoi_diem_tao')::timestamptz AS created_at,
    (to_jsonb(${table})->>'thoi_diem_cap_nhat')::timestamptz AS updated_at`;
  check(parts.length<=2,9992);
  if(method!=='GET')check(actor.role==='admin',1009);
  const recordId=parts.length===2?id(parts[1]):undefined;
  if(method==='GET'){
    if(recordId!==undefined){
      const found=await one(`SELECT ${columns} FROM ${table} WHERE ${key}=$1`,[recordId]);
      check(found,9992);
      return found;
    }
    const filter=query[parameter];
    return sql(`SELECT ${columns} FROM ${table} WHERE ($1::bigint IS NULL OR ${parentValue}=$1) ORDER BY ${key}`,
      [filter===undefined?null:id(filter)]);
  }
  if(method==='DELETE'&&recordId!==undefined){
    const result=await one(`DELETE FROM ${table} WHERE ${key}=$1 RETURNING ${key}`,[recordId]);
    check(result,9992);
    return {};
  }
  const creating=method==='POST'&&recordId===undefined;
  if(!creating && !(method==='PUT'&&recordId!==undefined)) fail(9992);
  if(creating) required(body,'name',parameter);
  else check(['name','description',parameter].some(f=>Object.hasOwn(body,f)),1002);

  return tx(async()=>{
    const before=creating?{}:await one(
      `SELECT ${columns},ma_chi_nhanh FROM ${table} WHERE ${key}=$1 FOR UPDATE`,[recordId]);
    check(before,9992);
    const next={...before,...body};
    const title=str(next.name,100);
    const description=next.description==null?null:str(next.description,500);
    if(Object.hasOwn(body,parameter))check(body[parameter]!==null);
    const parentId=next[parameter]==null?null:int(next[parameter]);
    const timestamp=await hasColumn(table,'thoi_diem_cap_nhat')?',thoi_diem_cap_nhat=now()':'';
    if(config===room){
      let branch=before.ma_chi_nhanh;
      if(parentId!=null){
        const owner=await one('SELECT ma_chi_nhanh FROM khoaphong WHERE ma_khoa_phong=$1 FOR KEY SHARE',[parentId]);
        check(owner,9992);
        branch=owner.ma_chi_nhanh;
      }
      const hasDescription=await hasColumn(table,'mo_ta');
      check(hasDescription||description===null,1004);
      const params=hasDescription?[title,parentId,branch,description]:[title,parentId,branch];
      const descriptionColumn=hasDescription?',mo_ta':'';
      return creating?
        one(`INSERT INTO phongkham(ten_phong_kham,ma_khoa_phong,ma_chi_nhanh${descriptionColumn})
          VALUES($1,$2,$3${hasDescription?',$4':''}) RETURNING ${columns}`,params):
        one(`UPDATE phongkham SET ten_phong_kham=$1,ma_khoa_phong=$2,ma_chi_nhanh=$3
          ${hasDescription?',mo_ta=$4':''}${timestamp} WHERE ma_phong_kham=$${params.length+1} RETURNING ${columns}`,[...params,recordId]);
    }
    const params=[title,description,parentId];
    return creating?
      one(`INSERT INTO khoaphong(ten_khoa_phong,mo_ta,ma_chi_nhanh,loai_khoa)
        VALUES($1,$2,$3,'KHOA') RETURNING ${columns}`,params):
      one(`UPDATE khoaphong SET ten_khoa_phong=$1,mo_ta=$2,ma_chi_nhanh=$3${timestamp}
        WHERE ma_khoa_phong=$4 RETURNING ${columns}`,[...params,recordId]);
  });
}
