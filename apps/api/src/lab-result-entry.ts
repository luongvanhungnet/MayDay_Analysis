import {Context, check, fail, id, one, sql, str, tx} from './core';
import {nativeRecord, setNativeClinician} from './native';

type Kind = 'number' | 'text' | 'binary' | 'qualitative';
type Field = {key:string; label:string; kind:Kind; options?:{value:string;label:string}[]; max_length?:number};
const BASE='ketquacanlamsang', ACUTE='ketquacanlamsangcap', CHRONIC='ketquacanlamsangman';
const columns:Record<string,Record<string,[string,Kind]>> = {
  [BASE]: {wbc:['WBC (bạch cầu)','number'],crp:['CRP','number'],ige_toan_phan:['IgE toàn phần','number'],
    xet_nghiem_khac:['Kết quả xét nghiệm khác','text'],can_lam_sang_khac_ghi_chu:['Ghi chú cận lâm sàng','text']},
  [ACUTE]: {lym:['Lymphocyte (LYM)','number'],neu:['Neutrophil (NEU)','number'],plt:['Tiểu cầu (PLT)','number'],
    tryptase_cap:['Tryptase cấp','number'],tryptase_nen:['Tryptase nền','number']},
  [CHRONIC]: {test_huyet_thanh_tu_than:['Test huyết thanh tự thân','qualitative'],ige_khang_tpo_ket_qua:['IgE kháng TPO','qualitative'],
    bat_ket_qua:['BAT','qualitative'],ige_khang_il24_ket_qua:['IgE kháng IL-24','qualitative'],asst_duong_kinh_mm:['Đường kính ASST (mm)','number'],
    eo:['Bạch cầu ái toan (EO)','number'],ba_bach_cau:['Bạch cầu ái kiềm','number'],anti_tpo:['Anti-TPO','number'],tsh:['TSH','number'],
    ft4:['FT4','number'],ft3:['FT3','number'],mau_lang_1h:['Máu lắng 1 giờ','number'],mau_lang_2h:['Máu lắng 2 giờ','number'],
    ana_hep2:['ANA HEp-2','binary'],sieu_am_tuyen_giap:['Kết quả siêu âm tuyến giáp','text']},
};
const options=[{value:'Duong tinh',label:'Dương tính'},{value:'Am tinh',label:'Âm tính'},{value:'Chua lam',label:'Chưa làm'}];
const resultNoteKey=BASE+'.can_lam_sang_khac_ghi_chu';

function nativeFields(raw:unknown,subtype:string) {
  if(!Array.isArray(raw))return [];
  const allowed=new Set([BASE,subtype]);
  return [...new Set(raw)].flatMap((key):Field[]=>{
    if(typeof key!=='string')return [];
    const [table,col,extra]=key.split('.');
    if(extra!==undefined||!allowed.has(table)||!Object.hasOwn(columns[table],col))return [];
    const [label,kind]=columns[table][col];
    return [{key,label,kind,...(kind==='text'?{max_length:1000}:kind==='binary'||kind==='qualitative'?{options:options.slice(0,kind==='binary'?2:3)}:{})}];
  });
}

// Read-side twin of nativeFields: turns the stored result row into labelled
// values for display. Numbers keep their stored value; codes get their label.
export function labResultValues(raw:unknown,stored:any){
  if(!Array.isArray(raw)||!stored)return [];
  return [...new Set(raw)].flatMap((key):{key:string;label:string;value:string}[]=>{
    if(typeof key!=='string')return [];
    const [table,col,extra]=key.split('.');
    if(extra!==undefined||!Object.hasOwn(columns,table)||!Object.hasOwn(columns[table],col))return [];
    const value=stored[table]?.[col];
    if(value==null||String(value).trim()==='')return [];
    const [label,kind]=columns[table][col];
    const text=kind==='number'?String(Number(value)).replace('.',','):
      (options.find(o=>o.value===value)?.label??String(value));
    return [{key,label,value:text}];
  });
}

// Replaces the raw stored columns on a lab item row with labelled values.
export function labResultRow({result_columns,result_stored,...row}:any){
  const results=labResultValues(result_columns,result_stored);
  const ready=row.result_status==='CO_KET_QUA';
  return {...row,results,result_value:ready?(results.map(r=>`${r.label}: ${r.value}`).join(', ')||'Đã có kết quả'):null};
}

function submitted(body:any,fields:Field[],mustContain?:string) {
  const values=body?.values;
  check(values&&typeof values==='object'&&!Array.isArray(values),1003);
  const byKey=new Map(fields.map(f=>[f.key,f]));
  const clean=new Map<string,string>();
  for(const [key,value] of Object.entries(values)){
    const f=byKey.get(key);
    check(f,1004);
    if(value==='')continue;
    check(typeof value==='string',1003);
    if(!value.trim())continue;
    if(f.kind==='number'){
      // NUMERIC(12,4), exactly as stored; never round or reinterpret a result.
      const normalized=value.trim().replace(',','.');
      if(!/^\d{1,8}(?:\.\d{1,4})?$/.test(normalized))fail(1004,{field:key});
      clean.set(key,normalized);
    }else if(f.options){
      if(!f.options.some(o=>o.value===value))fail(1004,{field:key});
      clean.set(key,value);
    }else clean.set(key,str(value,f.max_length??1000));
  }
  // Notes alone must not mark a pending test complete, unless free text is its configured result.
  check(mustContain?clean.has(mustContain):[...clean].some(([key,val])=>val!=='Chua lam'&&(key!==resultNoteKey||fields.length===1)),1002);
  if(clean.has(CHRONIC+'.asst_duong_kinh_mm')&&clean.get(CHRONIC+'.test_huyet_thanh_tu_than')!=='Duong tinh')
    fail(1004,{field:CHRONIC+'.asst_duong_kinh_mm',require_positive_asst:true});
  return clean;
}

function mapped(clean:Map<string,string>,table:string){
  return [...clean].filter(([key])=>key.startsWith(table+'.')).map(([key,value])=>[key.split('.')[1],value]);
}
const placeholders=(length:number,offset:number)=>Array.from({length},(_,i)=>'$'+(i+offset)).join(',');

export async function nativeLabResultEntry(c:Context) {
  const {parts:[,key,itemKey],actor,body,method}=c;
  check(c.parts.length===3&&['GET','PUT'].includes(method),9992);
  check(actor.role==='doctor',1009);
  const recordId=id(key), itemId=id(itemKey);
  const save=method==='PUT';
  const run=async()=>{
    const record=await nativeRecord(actor,recordId,save);
    check(record.assigned_doctor_id===actor.id,1009);
    check(['in_progress','completed'].includes(record.trang_thai),9994);
    const item=await one(`select i.ma_chi_tiet as id,d.ten as test_name,d.cot_ket_qua,i.ma_chi_dinh,
        p.ma_phien_kham,p.loai_benh_an,p.ma_bac_si,i.ma_ket_qua_can_lam_sang,i.trang_thai
      from chitietchidinhcanlamsang i join chidinhcanlamsang dct using(ma_chi_dinh)
      join phienkham p using(ma_phien_kham) join danhmuccanlamsang d using(ma_can_lam_sang)
      where p.ma_ho_so=$1 and i.ma_chi_tiet=$2 and i.trang_thai<>'HUY' and dct.trang_thai<>'HUY'
      ${save?'for update of i,dct':''}`,[recordId,itemId]);
    check(item,9992);
    check(item.ma_bac_si===actor.person,1009);
    check(!item.ma_ket_qua_can_lam_sang&&item.trang_thai!=='CO_KET_QUA',1010);
    const subtype=item.loai_benh_an==='CAP'?ACUTE:item.loai_benh_an==='MAN'?CHRONIC:null;
    const fields=subtype?nativeFields(item.cot_ket_qua,subtype):[];
    if(!fields.length)fail(1004,{unsupported_lab_result:true});
    if(!save)return {test_name:item.test_name,fields};
    const clean=submitted(body,fields);
    const common=mapped(clean,BASE), specific=mapped(clean,subtype!);
    await setNativeClinician(actor);
    // Identifiers below come exclusively from the static allowlist, never client input.
    const result=await one(`insert into ketquacanlamsang(ma_phien_kham,loai_ket_qua_can_lam_sang${common.map(([col])=>','+col).join('')})
      values($1,$2${common.length?','+placeholders(common.length,3):''}) returning ma_ket_qua_can_lam_sang`,
    [item.ma_phien_kham,item.loai_benh_an,...common.map(([,v])=>v)]);
    await sql(`insert into ${subtype}(ma_ket_qua_can_lam_sang${specific.map(([col])=>','+col).join('')})
      values(${placeholders(specific.length+1,1)})`,[result.ma_ket_qua_can_lam_sang,...specific.map(([,v])=>v)]);
    await sql(`update chitietchidinhcanlamsang set ma_ket_qua_can_lam_sang=$2,trang_thai='CO_KET_QUA',thoi_diem_co_ket_qua=now() where ma_chi_tiet=$1`,
      [itemId,result.ma_ket_qua_can_lam_sang]);
    // The patient is told a result is ready; the inbox shows only generic text.
    await sql(`insert into thongbao(ma_tai_khoan,ma_loai_thong_bao,tieu_de,noi_dung,du_lieu)
      select $1,ma_loai_thong_bao,'Có kết quả xét nghiệm','Vui lòng xem hồ sơ khám.',$2
      from danhmucloaithongbao where ma_loai_thong_bao='KET_QUA_CAN_LAM_SANG'`,
      [record.owner,{event:'lab_result_ready',medical_record_id:recordId,lab_request_id:item.ma_chi_dinh,lab_item_id:itemId}]);
    return {id:itemId,result_status:'CO_KET_QUA'};
  };
  return save?tx(run):run();
}

const legacyFields:Field[]=[
  {key:'result_value',label:'Giá trị kết quả',kind:'text',max_length:1000},
  {key:'unit',label:'Đơn vị',kind:'text',max_length:50},
  {key:'reference_range',label:'Khoảng tham chiếu',kind:'text',max_length:150},
  {key:'note',label:'Ghi chú kết quả',kind:'text',max_length:1000},
];
export async function compatibleLabResultEntry(c:Context, getRecord:()=>Promise<any>) {
  const {parts:[,key,itemKey],actor,method}=c;
  check(c.parts.length===3&&['GET','PUT'].includes(method),9992);
  check(actor.role==='doctor',1009);
  const recordId=id(key),itemId=id(itemKey),save=method==='PUT';
  const run=async()=>{
    if(save)await one('select ma_ho_so from hosobenhan where ma_ho_so=$1 for update',[recordId]);
    const record=await getRecord();
    check(record.assigned_doctor_id===actor.id,1009);
    check(['in_progress','completed'].includes(record.trang_thai),9994);
    const item=await one(`select i.test_name,i.lab_request_id from lab_request_items i join lab_requests p on p.id=i.lab_request_id
      where i.id=$1 and p.medical_record_id=$2 and p.created_by=$3${save?' for update of i':''}`,[itemId,recordId,actor.id]);
    check(item,9992);
    check(!await one('select id from lab_results where lab_request_item_id=$1',[itemId]),1010);
    if(!save)return {...item,fields:legacyFields};
    const values=submitted(c.body,legacyFields,'result_value');
    await sql('insert into lab_results(lab_request_item_id,result_value,unit,reference_range,note) values($1,$2,$3,$4,$5)',
      [itemId,...legacyFields.map(f=>values.get(f.key)??null)]);
    if(record.owner!=null)await sql('insert into notifications(user_id,type,title,body,data) values($1,$2,$3,$4,$5)',
      [record.owner,'lab_request','Có kết quả xét nghiệm','Vui lòng xem hồ sơ khám.',{event:'lab_result_ready',medical_record_id:recordId,lab_request_id:item.lab_request_id,lab_item_id:itemId}]);
    return {id:itemId,result_status:'CO_KET_QUA'};
  };
  return save?tx(run):run();
}
