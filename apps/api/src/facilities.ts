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
  // Rooms also report their branch: a room whose department was removed still belongs to one.
  const columns=`${key} AS id, ${name} AS name, ${parentValue} AS ${parameter},${config===room?` ${table}.ma_chi_nhanh AS branch_id,`:''}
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
    return sql(`SELECT ${columns} FROM ${table} WHERE ($1::bigint IS NULL OR ${parentValue}=$1) ORDER BY created_at DESC NULLS LAST, ${key} DESC`,
      [filter===undefined?null:id(filter)]);
  }
  if(method==='DELETE'&&recordId!==undefined){
    if(config===department)return tx(async()=>{
      check(await one('SELECT 1 FROM khoaphong WHERE ma_khoa_phong=$1 FOR UPDATE',[recordId]),9992);
      // Spec dept05: rooms survive with no department. The FK has no ON DELETE SET NULL, so detach first;
      // staff still assigned here keep the RESTRICT behaviour (1009).
      check(!await one('SELECT 1 FROM nhanvien WHERE ma_khoa_phong=$1 LIMIT 1',[recordId]),1009);
      await sql('UPDATE phongkham SET ma_khoa_phong=NULL WHERE ma_khoa_phong=$1',[recordId]);
      await one('DELETE FROM khoaphong WHERE ma_khoa_phong=$1 RETURNING ma_khoa_phong',[recordId]);
      return {};
    });
    try {check(await one(`DELETE FROM ${table} WHERE ${key}=$1 RETURNING ${key}`,[recordId]),9992);}
    catch(e:any){if(e.code==='23503')fail(1009);throw e}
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
    const moving=!creating&&parentId!=null&&String(parentId)!==String(before[parameter]);
    if(config===room&&moving){
      // Staff hold branch/department/room together; moving an occupied room would split them.
      check(!await one('SELECT 1 FROM nhanvien WHERE ma_phong_kham=$1 LIMIT 1',[recordId]),1009);
    }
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
    // Spec dept01/04: unknown branch is 1004; a name repeated within one branch is 9996.
    check(parentId!=null&&await one('SELECT 1 FROM chinhanh WHERE ma_chi_nhanh=$1',[parentId]),1004);
    check(!await one(`SELECT 1 FROM khoaphong WHERE ma_chi_nhanh=$1 AND lower(btrim(ten_khoa_phong))=lower($2)
      AND ($3::bigint IS NULL OR ma_khoa_phong<>$3) LIMIT 1`,[parentId,title,recordId??null]),9996);
    // Staff pin (department, branch) together, so a staffed department cannot change branch.
    if(moving)check(!await one('SELECT 1 FROM nhanvien WHERE ma_khoa_phong=$1 LIMIT 1',[recordId]),1009);
    // Rooms reference (department, branch) with a non-deferrable FK: detach them, move, then re-attach in the new branch.
    const rooms=moving?(await sql('UPDATE phongkham SET ma_khoa_phong=NULL WHERE ma_khoa_phong=$1 RETURNING ma_phong_kham',[recordId])).map((r:any)=>r.ma_phong_kham):[];
    const params=[title,description,parentId];
    const saved=creating?
      await one(`INSERT INTO khoaphong(ten_khoa_phong,mo_ta,ma_chi_nhanh,loai_khoa)
        VALUES($1,$2,$3,'KHOA') RETURNING ${columns}`,params):
      await one(`UPDATE khoaphong SET ten_khoa_phong=$1,mo_ta=$2,ma_chi_nhanh=$3${timestamp}
        WHERE ma_khoa_phong=$4 RETURNING ${columns}`,[...params,recordId]);
    if(rooms.length)await sql('UPDATE phongkham SET ma_khoa_phong=$1,ma_chi_nhanh=$2 WHERE ma_phong_kham=ANY($3::bigint[])',[recordId,parentId,rooms]);
    return saved;
  });
}
