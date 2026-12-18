import {Context,check,fail,one} from './core';

const unavailable={available:false,editable:false,fields:{},revision:0};
const response=(row:any,editable:boolean)=>({available:true,editable,fields:row?.fields??{},revision:row?.revision??0});

export async function readOrSaveClinicalNote(c:Context,rid:number, encounterKey:number, status:string, requiresEncounter=false){
 // Caller must authorize the record and assigned doctor before invoking.
 c.res.set('Cache-Control','private, no-store');
 if(!(await one("select to_regclass('public.mayday_clinical_note') is not null as present")).present)
  return c.method==='GET'?unavailable:fail(9994);
 const editable=status==='in_progress'&&(!requiresEncounter||encounterKey>0);
 if(c.method==='GET'){
  return response(await one('select fields,revision from public.mayday_clinical_note where record_id=$1 and encounter_key=$2',[rid,encounterKey]),editable);
 }
 check(c.method==='PUT',9992);
 check(editable,1010);
 const {fields,revision}=c.body;
 check(Number.isSafeInteger(revision)&&revision>=0,1003);
 check(fields&&typeof fields==='object'&&!Array.isArray(fields),1003);
 const pairs=Object.entries(fields);
 check(pairs.length<=120);
 const data:Record<string,string>=Object.create(null);
 for(const [key,val] of pairs){
  check(/^[a-z][a-z0-9_]{0,63}$/.test(key)&&!['constructor','prototype'].includes(key));
  check(typeof val==='string'&&val.length<=2000&&!val.includes('\0'));
  if(val.trim()) data[key]=val.trim();
 }
 const serialized=JSON.stringify(data);
 check(Buffer.byteLength(serialized)<=60*1024);
 const updated=revision===0
  ? await one(`insert into public.mayday_clinical_note (record_id,encounter_key,fields,revision)
     values ($1,$2,$3::jsonb,1) on conflict do nothing returning fields,revision`,[rid,encounterKey,serialized])
  : await one(`update public.mayday_clinical_note set fields=$3::jsonb,revision=revision+1,updated_at=now()
     where record_id=$1 and encounter_key=$2 and revision=$4 returning fields,revision`,[rid,encounterKey,serialized,revision]);
 check(updated,1010);
 return response(updated,true);
}
