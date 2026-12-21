import {Context,check,required,fail,id,int,one,sql,str,hasColumn} from './core'
import {facilities} from './facilities'

const timestamps='thoi_diem_tao created_at, thoi_diem_cap_nhat updated_at'
const branchCols=`ma_chi_nhanh id,ten_chi_nhanh name,dia_chi address,so_dien_thoai phone,
 (to_jsonb(chinhanh)->>'thoi_diem_tao')::timestamptz created_at,
 (to_jsonb(chinhanh)->>'thoi_diem_cap_nhat')::timestamptz updated_at`
const permCols='ma_quyen_han id,ten_quyen_han name,mo_ta description,'+timestamps
const roleCols=`ma_vai_tro id,case ten_vai_tro when 'bac_si' then 'doctor' when 'benh_nhan' then 'patient' when 'dieu_duong' then 'nurse' when 'ky_thuat_vien' then 'technician' else ten_vai_tro end name, mo_ta_vai_tro description,(to_jsonb(vaitro)->>'parent_role_id')::bigint parent_role_id,`+timestamps
async function branches({method:m,parts:p,body:b}:Context){
 const target=p.length>1?id(p[1]):null;
 if(m==='GET'){
 const list=await sql('select '+branchCols+' from chinhanh where ($1::bigint is null or ma_chi_nhanh=$1) order by created_at desc nulls last,id desc',[target])
 return target?list[0]??fail(9992):list;
 }
 if(m==='DELETE'&&target){
 try {check(await one('delete from chinhanh where ma_chi_nhanh=$1 returning ma_chi_nhanh',[target]),9992)}
 catch(e:any){if(['23503','23001'].includes(e.code))fail(1009);throw e}
 return {}
 }
 if(m==='POST'&&!target)required(b,'name','phone','address')
 else {check(m==='PUT'&&target,9992);check(['name','address','phone'].some(k=>k in b),1002)}
 const name=b.name===undefined?null:str(b.name,100),address=b.address===undefined?null:str(b.address),phone=b.phone===undefined?null:str(b.phone,20)
 if(phone)check(/^0(?:[35789]\d{8}|2\d{9})$/.test(phone));
 // Spec branch01/04: a branch name already in use answers 9996 (no unique index exists to rely on).
 if(name)check(!await one('select 1 from chinhanh where lower(btrim(ten_chi_nhanh))=lower($1) and ($2::bigint is null or ma_chi_nhanh<>$2) limit 1',[name,target]),9996);
 if(target){
  const timestamp=await hasColumn('chinhanh','thoi_diem_cap_nhat')?',thoi_diem_cap_nhat=clock_timestamp()':'';
  return await one('update chinhanh set ten_chi_nhanh=coalesce($1,ten_chi_nhanh),dia_chi=coalesce($2,dia_chi),so_dien_thoai=coalesce($3,so_dien_thoai)'+timestamp+' where ma_chi_nhanh=$4 returning '+branchCols,[name,address,phone,target])??fail(9992)
 }
 return one('insert into chinhanh(ten_chi_nhanh,dia_chi,so_dien_thoai) values($1,$2,$3) returning '+branchCols,[name,address,phone]);
}
function nameOf(value:any,limit:number){
 const name=str(value,limit); check(/^[a-z][a-z0-9_]*$/.test(name));return name
}
async function rights({method:m,parts:p,body:b,actor:a}:Context){
 if(m==='POST'&&p.length===1){
 required(b,'role_id','permissions');const role=int(b.role_id)
 check(Array.isArray(b.permissions),1003);check(b.permissions.length>0&&b.permissions.length<=100);
 const perms=b.permissions.map(int)
 await sql('insert into vaitroquyenhan(ma_vai_tro,ma_quyen_han,ma_nguoi_gan) select $1,unnest($2::bigint[]),$3 on conflict(ma_vai_tro,ma_quyen_han) do nothing',[role,perms,a.person])
 return {}
 }
 check(p[1]==='role',9992);
 const role=id(p[2]);
 const r=await one('select ten_vai_tro from vaitro where ma_vai_tro=$1',[role]);check(r,9992)
 if(m==='GET'&&p.length===3)return sql(`select (to_jsonb(vaitroquyenhan)->>'role_permission_id')::bigint role_permission_id,ma_quyen_han permission_id,ten_quyen_han name,mo_ta description,thoi_diem_gan assigned_at from vaitroquyenhan join quyenhan using(ma_quyen_han) where ma_vai_tro=$1 order by assigned_at desc nulls last,permission_id desc`,[role]);
 check(m==='DELETE'&&p[3]==='permission',9992)
 const perm=id(p[4]);check(r.ten_vai_tro!=='admin',1009)
 check(await one('delete from vaitroquyenhan where ma_vai_tro=$1 and ma_quyen_han=$2 returning ma_quyen_han',[role,perm]),9992)
 return {}
}
export async function organization(c:Context):Promise<any>{
 const {parts:p,method:m,body:b,actor:a}=c
 if(['departments','rooms'].includes(p[0]))return facilities(c)
 if(p[0]==='branches'&&m==='GET')return branches(c)
 check(a.role==='admin',1009)
 if(p[0]==='branches')return branches(c)
 if(p[0]==='role_permissions')return rights(c)
 if(p[0]==='roles'){
 // Spec role01 parent_role_id needs the column; the fixed native schema may not have it (no DDL allowed).
 const tree=await hasColumn('vaitro','parent_role_id')
 if(m==='GET'){c.extra.role_tree=tree;return sql('select '+roleCols+' from vaitro order by created_at desc nulls last,id desc')}
 check(m==='POST',9992);required(b,'name')
 const name=nameOf(b.name,50),description=b.description==null?null:str(b.description,500),parent=b.parent_role_id==null?null:int(b.parent_role_id)
 check(!['doctor','patient','admin','nurse','technician'].includes(name),9996)
 if(parent!==null){
  if(!tree)fail(1004,{reason:'role_tree_unavailable'})
  check(await one('select 1 from vaitro where ma_vai_tro=$1',[parent]),9992)
 }
 if(parent===null)return one('insert into vaitro(ten_vai_tro,ten_hien_thi,mo_ta_vai_tro) values($1,$1,$2) returning '+roleCols,[name,description])
 return one('insert into vaitro(ten_vai_tro,ten_hien_thi,mo_ta_vai_tro,parent_role_id) values($1,$1,$2,$3) returning '+roleCols,[name,description,parent])
 }
 if(m==='GET')return sql('select '+permCols+' from quyenhan order by created_at desc nulls last,id desc')
 if(m==='POST'){
 required(b,'name')
 return one('insert into quyenhan(ten_quyen_han,mo_ta) values($1,$2) returning '+permCols,[nameOf(b.name,255),b.description==null?null:str(b.description,500)])
 }
 const perm=id(p[1])
 if(m==='DELETE'){
 check(await one('delete from quyenhan where ma_quyen_han=$1 returning ma_quyen_han',[perm]),9992);return {}
 }
 check(m==='PUT',9992);check('name'in b||'description'in b,1002)
 return await one('update quyenhan set ten_quyen_han=coalesce($1,ten_quyen_han),mo_ta=case when $2 then $3 else mo_ta end where ma_quyen_han=$4 returning '+permCols,[b.name===undefined?null:nameOf(b.name,255),'description'in b,b.description==null?null:str(b.description,500),perm])??fail(9992)
}
