import { Context, check, fail, id, one, required, sql, str, tx } from './core';
import {nativeTemplateStudio} from './native-template-studio';
import {nativeTemplateDetail, nativeTemplateMutation} from './native-templates';

const codePattern = /^[A-Z][A-Z0-9_]{2,49}$/;
const flags = ['0','1'];
const choices = ['radio','checkbox','select'];

function text(value: unknown, valid: RegExp | string[]): string {
  check(typeof value === 'string', 1003);
  check(Array.isArray(valid) ? valid.includes(value) : valid.test(value));
  return value;
}
function hasFields(body:any, fields:string[]) {
  check(fields.some(f => Object.hasOwn(body,f)),1002);
}
function sortOrder(value:any) {
  check(value != null,1002);
  return Number(text(value,/^\d{1,4}$/));
}
function optionalText(value:any, max:number) {
  return value == null || value === '' ? null : str(value,max);
}

export async function templateDetail(code:string) {
  // One snapshot for the complete tree, including empty sections and option sets.
  const result = await one(`
    SELECT t.*, t.code_template AS template_id, COALESCE((
      SELECT jsonb_agg(to_jsonb(s) || jsonb_build_object('questions', COALESCE((
        SELECT jsonb_agg(to_jsonb(q) || jsonb_build_object('options', COALESCE((
          SELECT jsonb_agg(o ORDER BY o."order", o.id)
          FROM question_options o WHERE o.question_id=q.question_id
        ), '[]'::jsonb)) ORDER BY q."order", q.question_id)
        FROM questions q WHERE q.section_id=s.section_id
      ), '[]'::jsonb)) ORDER BY s."order", s.section_id)
      FROM template_sections s WHERE s.template_id=t.code_template
    ), '[]'::jsonb) AS sections
    FROM templates t WHERE t.code_template=$1`, [code]);
  check(result,9992);
  return result;
}

async function list(c:Context) {
  const page=id(c.query.page ?? 1), limit=id(c.query.limit ?? 100);
  check(limit<=100 && Number.isSafeInteger(page*limit));
  const keyword=c.query.keyword ?? '';
  check(typeof keyword==='string' && keyword.length<=100);
  const norm=(v:any)=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
  const terms=norm(keyword).trim().split(/\s+/).filter(Boolean);
  const legacy=await templatesInstalled();
  const prefix=legacy?"WITH available AS (SELECT *, CASE WHEN is_active::text='1' THEN 'DANG_DUNG' ELSE 'NGUNG_DUNG' END AS status FROM templates)":nativeTemplates;
  const params:any[]=legacy?[]:[c.actor.role==='admin',c.actor.person];
  const idx=params.length+1;
  // A single scoped snapshot supplies the count and page. Match literal, accent-insensitive
  // tokens across metadata. Never enumerate templates from a different visibility scope.
  const source="concat_ws(' ',code_template,name,description,version,record_type,case status when 'DANG_DUNG' then 'Đang dùng' when 'NHAP' then 'Bản nháp' else 'Ngừng dùng' end)";
  const filter=(name:string,valid:string[])=>{const v=c.query[name];if(v==null||v==='')return null;check(typeof v==='string'&&valid.includes(v),1004);return v;};
  const status=filter('status',['NHAP','DANG_DUNG','NGUNG_DUNG']), kind=filter('type',['BENH_AN','PHAN_LOAI','CAP','MAN']), active=filter('is_active',['0','1']);
  const folded=`lower(translate(normalize(${source},NFD),'đĐ\u0300\u0301\u0303\u0309\u0323\u0306\u0302\u031b','dd'))`;
  const sort=c.query.sort??'';
  const foldedName=`lower(translate(normalize(name,NFD),'đĐ\u0300\u0301\u0303\u0309\u0323\u0306\u0302\u031b','dd'))`;
  const codeOrder='code_template COLLATE "C"';
  const updated='coalesce(updated_at,created_at)';
  const creationTie=legacy?codeOrder:`ma_mau DESC,${codeOrder}`;
  const orders:Record<string,string>={'':`coalesce(created_at,updated_at) DESC NULLS LAST,${creationTie}`,
    newest:`${updated} DESC NULLS LAST,${codeOrder}`,oldest:`${updated} ASC NULLS LAST,${codeOrder}`,
    name_asc:`${foldedName} COLLATE "C" ASC NULLS LAST,${codeOrder}`,name_desc:`${foldedName} COLLATE "C" DESC NULLS LAST,${codeOrder}`};
  check(typeof sort==='string'&&Object.hasOwn(orders,sort),1004);
  const order=orders[sort];
  if(sort)c.extra.sort_applied=sort;
  const r=await one(`${prefix}, matched AS (
    SELECT * FROM available WHERE NOT EXISTS (
      SELECT 1 FROM unnest($${idx}::text[]) AS tokens(term) WHERE strpos(${folded},term)=0
    ) AND ($${idx+5}::text IS NULL OR record_type=$${idx+5})
  ), filtered AS (
    SELECT * FROM matched WHERE ($${idx+3}::text IS NULL OR status=$${idx+3}) AND ($${idx+4}::text IS NULL OR is_active::text=$${idx+4})
  ), page_rows AS (
    SELECT * FROM filtered ORDER BY ${order} LIMIT $${idx+1} OFFSET $${idx+2}
  )
  SELECT (SELECT count(*) FROM filtered)::int AS total,
    (SELECT coalesce(json_object_agg(status,n),'{}'::json) FROM (SELECT status,count(*)::int n FROM matched GROUP BY status) x) AS counts,
    coalesce((SELECT json_agg(to_jsonb(page_rows)${legacy?'':" - 'ma_mau'"} ORDER BY ${order}) FROM page_rows),'[]'::json) AS items`,
    [...params,terms,limit,(page-1)*limit,status,active,kind]);
  c.extra.total=r.total;
  c.extra.status_counts=r.counts;
  return r.items;
}

async function templatesInstalled() {
  return (await one(`SELECT to_regclass('templates') IS NOT NULL AS present`)).present;
}

const nativeTemplates=`WITH available AS (
  SELECT DISTINCT ON (m.ma_code) m.ma_mau, m.ma_code AS code_template, m.ten_mau AS name,
    m.mo_ta AS description, m.phien_ban::text AS version, (m.trang_thai='DANG_DUNG')::int::text AS is_active,
    m.trang_thai AS status, m.loai_mau AS record_type, case when m.loai_mau='BENH_AN' then m.ma_mau end as studio_id,
    (SELECT count(*) FROM phanmau s WHERE s.ma_mau=m.ma_mau)::int AS section_count,
    (SELECT count(*) FROM cauhoi q WHERE q.ma_mau=m.ma_mau)::int AS question_count,
    (SELECT max(x.phien_ban) FROM maubieu x WHERE x.ma_code=m.ma_code AND x.trang_thai='DANG_DUNG')::text AS active_version,
    m.thoi_diem_tao AS created_at, m.thoi_diem_cap_nhat AS updated_at
  FROM maubieu m WHERE $1::boolean OR m.ma_nguoi_tao=$2 OR
    (m.trang_thai='DANG_DUNG' AND m.pham_vi_chia_se='CONG_KHAI')
  ORDER BY m.ma_code, m.phien_ban DESC
)`;


// Lock the same template across all structural edits and reject edits once used.
async function editable(code:string) {
  check(await one('SELECT 1 FROM templates WHERE code_template=$1 FOR UPDATE',[code]),9992);
  check(!await one('SELECT 1 FROM hosobenhan WHERE template_id=$1 LIMIT 1',[code]),1010);
}

async function saveTemplate(body:any,code?:string) {
  const creating=code===undefined;
  if(creating) required(body,'code_template','name');
  else hasFields(body,['name','version','is_active','description','record_type']);
  const existing=creating ? {version:'1.0',is_active:'1'} :
    await one('SELECT * FROM templates WHERE code_template=$1 FOR UPDATE',[code]);
  check(existing,9992);
  const data={...existing,...body};
  const params=[code ?? text(data.code_template,codePattern),str(data.name,100),
    optionalText(data.description,500),text(data.version,/^\d+(?:\.\d+){0,2}$/),text(data.is_active,flags), data.record_type==null?null:text(data.record_type,['CAP','MAN'])];
  return one(creating ?
    'INSERT INTO templates(code_template,name,description,version,is_active,record_type) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *' :
    'UPDATE templates SET name=$2,description=$3,version=$4,is_active=$5,record_type=$6,updated_at=now() WHERE code_template=$1 RETURNING *', params);
}

async function mutateSection(c:Context) {
  const {parts,body,method}=c;
  const creating=method==='POST';
  const existing=creating?{template_id:text(parts[1],codePattern),is_required:'0',filled_by:'patient'}:
    await one('SELECT * FROM template_sections WHERE section_id=$1',[id(parts[2])]);
  check(existing,9992);
  await editable(existing.template_id);
  if(method==='DELETE'){
    await sql('DELETE FROM template_sections WHERE section_id=$1',[existing.section_id]);
    return {};
  }
  if(creating) required(body,'title');
  else hasFields(body,['title','order','is_required','filled_by']);
  const d={...existing,...body};
  return one(creating ?
    'INSERT INTO template_sections(template_id,title,"order",is_required,filled_by) VALUES ($1,$2,$3,$4,$5) RETURNING *' :
    'UPDATE template_sections SET title=$2,"order"=$3,is_required=$4,filled_by=$5,updated_at=now() WHERE section_id=$1 RETURNING *',
    [creating?existing.template_id:existing.section_id,str(d.title,200),
      creating||body.order!==undefined?sortOrder(body.order):existing.order,
      text(d.is_required,flags),text(d.filled_by,['doctor','patient','patdoc'])]);
}

async function saveOptions(questionId:string, type:string, options:any) {
  if(options!==undefined){
    check(Array.isArray(options),1003);
    for(const o of options){
      check(o && typeof o==='object' && !Array.isArray(o),1003);
      for(const f of ['option_text','option_value','order']){
        if(o[f]!=null)check(typeof o[f]==='string',1003);
      }
    }
  }
  if(!choices.includes(type)){
    check(options===undefined);
    return [];
  }
  check(options?.length>0 && options.length<=50);
  const keys=new Set<string>(), ids=new Set<number>();
  const rows=options.map((o:any)=>{
    required(o,'option_text','option_value','order');
    const value=str(o.option_value,200);
    check(!keys.has(value));
    keys.add(value);
    if(o.id!=null){
      const key=id(o.id);
      check(!ids.has(key));
      ids.add(key);
    }
    return [questionId,str(o.option_text,200),value,sortOrder(o.order),o.id];
  });
  // Validate ownership before replacing any options. The surrounding transaction
  // rolls back the entire edit if another constraint prevents replacement.
  const previous=await sql('SELECT id FROM question_options WHERE question_id=$1',[questionId]);
  for(const key of ids) check(previous.some(r=>r.id===key),9992);
  await sql('DELETE FROM question_options WHERE question_id=$1',[questionId]);
  for(const row of rows){
    if(row[4]==null)await sql('INSERT INTO question_options(question_id,option_text,option_value,"order") VALUES ($1,$2,$3,$4)',row.slice(0,4));
    else await sql('INSERT INTO question_options(question_id,option_text,option_value,"order",id) VALUES ($1,$2,$3,$4,$5)',row);
  }
  return sql('SELECT * FROM question_options WHERE question_id=$1 ORDER BY "order",id',[questionId]);
}

async function mutateQuestion(c:Context) {
  const {parts,method,body}=c;
  const creating=method==='POST';
  const old=creating?{section_id:id(parts[2]),is_required:'0',allow_image:'0',trigger_image_upload:'0'}:
    await one('SELECT * FROM questions WHERE question_id=$1',[parts[2]]);
  check(old,9992);
  const section=await one('SELECT template_id FROM template_sections WHERE section_id=$1',[old.section_id]);
  check(section,9992);
  await editable(section.template_id);
  if(method==='DELETE'){
    await sql('DELETE FROM questions WHERE question_id=$1',[old.question_id]);
    return {};
  }
  if(creating)required(body,'question_id','question_text','type_question');
  else hasFields(body,['question_text','order','is_required','help_text','placeholder','show_if_answer','parent_question_id','allow_image','trigger_image_upload','options']);
  const d={...old,...body};
  const key=creating?text(body.question_id,codePattern):old.question_id;
  const type=creating?text(body.type_question,['text','textarea','number','date',...choices]):old.type_question;
  if(d.show_if_answer!=null){
    check(typeof d.show_if_answer==='string',1003);
    try{JSON.parse(d.show_if_answer)}catch{fail(1004)}
  }
  if(d.parent_question_id!=null){
    check(typeof d.parent_question_id==='string',1003);
    const parent=await one(`WITH RECURSIVE ancestors AS (
        SELECT question_id,parent_question_id,section_id FROM questions WHERE question_id=$1
        UNION SELECT q.question_id,q.parent_question_id,q.section_id FROM questions q
        JOIN ancestors a ON q.question_id=a.parent_question_id)
      SELECT s.template_id,EXISTS(SELECT 1 FROM ancestors WHERE question_id=$2) AS cycle
      FROM ancestors a JOIN template_sections s USING(section_id) WHERE a.question_id=$1`,[d.parent_question_id,key]);
    check(parent,9992);
    check(!parent.cycle && parent.template_id===section.template_id);
  }
  const args=[key,str(d.question_text,500),creating||body.order!==undefined?sortOrder(body.order):old.order,
    text(d.is_required,flags),text(d.allow_image,flags),text(d.trigger_image_upload,flags),
    optionalText(d.help_text,500),optionalText(d.placeholder,500),d.parent_question_id,d.show_if_answer];
  const result=creating?
    await one(`INSERT INTO questions(question_id,question_text,"order",is_required,allow_image,trigger_image_upload,
      help_text,placeholder,parent_question_id,show_if_answer,section_id,type_question)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,[...args,old.section_id,type]):
    await one(`UPDATE questions SET question_text=$2,"order"=$3,is_required=$4,allow_image=$5,
      trigger_image_upload=$6,help_text=$7,placeholder=$8,parent_question_id=$9,show_if_answer=$10,
      updated_at=now() WHERE question_id=$1 RETURNING *`,args);
  if(creating||body.options!==undefined) result.options=await saveOptions(key,type,body.options);
  return result;
}

export async function templates(c:Context):Promise<any>{
  const {method,parts:p,actor,body}=c;
  if(p[1]==='studio'&&!await templatesInstalled())return nativeTemplateStudio(c);
  if(method!=='GET') check(actor.role==='admin',1009);
  if(method==='GET'&&p.length===2&&p[1]==='all')return list(c);
  if(method!=='GET'&&!await templatesInstalled())return nativeTemplateMutation(c);
  if(p.length===2){
    if(/^\d+$/.test(p[1]))fail(9992);
    const code=text(p[1],codePattern);
    if(method==='GET')return await templatesInstalled()?templateDetail(code):nativeTemplateDetail(c,code);
    if(method==='PUT')return tx(()=>saveTemplate(body,code));
    if(method==='DELETE')return tx(async()=>{
      await editable(code);
      await sql('DELETE FROM templates WHERE code_template=$1',[code]);
      return {};
    });
  }
  if(method==='POST'){
    if(p.length===1)return saveTemplate(body);
    if(p.length===3&&p[2]==='sections')return tx(()=>mutateSection(c));
    if(p.length===4&&p[1]==='sections'&&p[3]==='questions')return tx(()=>mutateQuestion(c));
  }
  if((method==='PUT'||method==='DELETE')&&p.length===3){
    if(p[1]==='sections')return tx(()=>mutateSection(c));
    if(p[1]==='questions')return tx(()=>mutateQuestion(c));
  }
  fail(9992);
}
