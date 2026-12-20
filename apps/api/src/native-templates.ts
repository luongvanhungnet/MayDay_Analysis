// Spec endpoints tmpl01–05, sec01–03 and ques01–03 on the native form tables
// (maubieu, phanmau, cauhoi, luachon). The schema is used as it is: database
// triggers keep published versions read-only and clinical (BENH_AN) templates
// writable by their doctor author only, so administrators manage screening
// (PHAN_LOAI) templates and view clinical ones.
import {randomUUID} from 'node:crypto';
import {Context, check, fail, id, one, required, sql, str, tx} from './core';
import {nativeTemplateSections} from './native-template-studio';

const codePattern = /^[A-Z][A-Z0-9_]{2,49}$/;
const optionPattern = /^[A-Z0-9][A-Z0-9_]{0,49}$/;
const typeIn: Record<string, string> = {text:'CHU', textarea:'CHU', number:'SO', date:'NGAY', boolean:'CO_KHONG',
  radio:'CHON_MOT', select:'CHON_MOT', checkbox:'CHON_NHIEU'};
const choice = (type: string) => type === 'CHON_MOT' || type === 'CHON_NHIEU';
const branchable = (type: string) => choice(type) || type === 'CO_KHONG';

const summary = `m.ma_mau AS id, m.ma_code AS code_template, m.ma_code AS template_id, m.ten_mau AS name,
  m.mo_ta AS description, m.phien_ban::text AS version, (m.trang_thai='DANG_DUNG')::int::text AS is_active,
  m.trang_thai AS status, m.loai_mau AS record_type, m.pham_vi_chia_se='CONG_KHAI' AS shared,
  m.thoi_diem_tao AS created_at, m.thoi_diem_cap_nhat AS updated_at, m.thoi_diem_phat_hanh AS published_at`;
const scope = `($2::boolean OR m.ma_nguoi_tao=$3 OR (m.trang_thai='DANG_DUNG' AND m.pham_vi_chia_se='CONG_KHAI'))`;

function code(value: unknown, pattern = codePattern) {
  check(typeof value === 'string', 1003);
  check(pattern.test(value));
  return value;
}
function flag(value: unknown) {
  check(['0', '1', 0, 1, true, false].includes(value as any), 1004);
  return value === '1' || value === 1 || value === true;
}
function position(value: unknown) {
  if (value == null || value === '') return null;
  check(/^\d{1,4}$/.test(String(value)) && Number(value) >= 1, 1004);
  return Number(value);
}
function optional(value: unknown, max: number) {
  return value == null || value === '' ? null : str(value, max);
}
function decimal(value: unknown) {
  if (value == null || value === '') return null;
  check(/^-?\d{1,12}(\.\d{1,6})?$/.test(String(value)), 1004);
  return String(value);
}
function hasFields(body: any, fields: string[]) {
  check(body && typeof body === 'object' && fields.some(f => Object.hasOwn(body, f)), 1002);
}
function versionQuery(c: Context) {
  const v = c.query.version;
  return v == null || v === '' ? null : id(v);
}
const editBlock = (t: any, admin: boolean) =>
  !admin || t.record_type === 'BENH_AN' ? 'doctor_authored' : t.status !== 'NHAP' ? 'published' : null;

/** Rewrite the 1-based order of one sibling list, placing `moved` at `at`. */
async function place(table: 'phanmau' | 'cauhoi', key: string, scopeCol: string, scopeId: number, moved: number | null, at: number | null) {
  const ids = (await sql(`SELECT ${key} AS id FROM ${table} WHERE ${scopeCol}=$1 ORDER BY thu_tu, ${key}`, [scopeId]))
    .map(r => Number(r.id)).filter(r => r !== moved);
  if (moved != null) ids.splice(at == null ? ids.length : Math.min(at - 1, ids.length), 0, moved);
  for (const [index, row] of ids.entries())
    await sql(`UPDATE ${table} SET thu_tu=$2 WHERE ${key}=$1 AND thu_tu<>$2`, [row, index + 1]);
}

async function template(codeValue: string, version: number | null, lock = false) {
  return one(`SELECT ${summary} FROM maubieu m WHERE m.ma_code=$1 AND ($2::int IS NULL OR m.phien_ban=$2)
    ORDER BY m.phien_ban DESC LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`, [codeValue, version]);
}

/** Lock a template for a structural edit: screening drafts only. */
function assertDraft(t: any) {
  check(t, 9992);
  if (t.record_type === 'BENH_AN') fail(1009, {reason:'doctor_authored'});
  if (t.status !== 'NHAP') fail(1010, {reason:'published'});
  return t;
}

export async function nativeTemplateDetail(c: Context, codeValue: string) {
  const admin = c.actor.role === 'admin';
  const versions = await sql(`SELECT m.ma_mau AS id, m.phien_ban::text AS version, m.trang_thai AS status
    FROM maubieu m WHERE m.ma_code=$1 AND ${scope} ORDER BY m.phien_ban DESC`, [codeValue, admin, c.actor.person]);
  check(versions.length, 9992);
  const wanted = versionQuery(c);
  const picked = wanted == null ? versions[0] : versions.find(v => Number(v.version) === wanted);
  check(picked, 9992);
  const t = await one(`SELECT ${summary}, (SELECT count(*) FROM phieutraloi p WHERE p.ma_mau=m.ma_mau)::int AS answer_count
    FROM maubieu m WHERE m.ma_mau=$1`, [picked.id]);
  const sections = (await nativeTemplateSections(t.id)).map((s: any) => ({
    ...s, template_id: t.code_template,
    filled_by: t.record_type === 'PHAN_LOAI' ? 'patient' : 'doctor',
    is_required: s.questions.some((q: any) => q.is_required === '1') ? '1' : '0',
    questions: s.questions.map((q: any) => ({...q,
      show_if_answer: Array.isArray(q.visibility?.gia_tri) ? JSON.stringify(q.visibility.gia_tri) : null})),
  }));
  const block = editBlock(t, admin);
  return {...t, sections, versions, latest: picked === versions[0], can_edit: block === null, edit_block: block,
    has_draft: versions.some(v => v.status === 'NHAP')};
}

async function createTemplate(c: Context) {
  const {body, actor} = c;
  required(body, 'code_template', 'name');
  const key = code(body.code_template);
  if (body.version != null) check(['1', '1.0', 1].includes(body.version), 1004);
  check(!await one('SELECT 1 FROM maubieu WHERE ma_code=$1', [key]), 9996);
  // A new template always starts as a draft; it is published once it has questions.
  return one(`INSERT INTO maubieu(ma_code, loai_mau, ten_mau, mo_ta, ma_nguoi_tao) VALUES ($1,'PHAN_LOAI',$2,$3,$4)
    RETURNING ${summary.replaceAll('m.', '')}`, [key, str(body.name, 200), optional(body.description, 1000), actor.person]);
}

async function updateTemplate(c: Context, codeValue: string) {
  const {body} = c;
  hasFields(body, ['name', 'description', 'version', 'is_active']);
  const t = await template(codeValue, versionQuery(c), true);
  check(t, 9992);
  if (t.record_type === 'BENH_AN') fail(1009, {reason:'doctor_authored'});
  if (body.version != null) check(String(body.version).replace(/\.0$/, '') === t.version, 1004);
  if (body.name !== undefined || body.description !== undefined) {
    if (t.status !== 'NHAP') fail(1010, {reason:'published'});
    await sql('UPDATE maubieu SET ten_mau=$2, mo_ta=$3 WHERE ma_mau=$1', [t.id,
      body.name === undefined ? t.name : str(body.name, 200),
      body.description === undefined ? t.description : optional(body.description, 1000)]);
  }
  if (body.is_active !== undefined) {
    const active = flag(body.is_active);
    if (active && t.status === 'NHAP') {
      if (!await one('SELECT 1 FROM cauhoi WHERE ma_mau=$1 LIMIT 1', [t.id])) fail(1004, {reason:'empty_template'});
      await sql('SELECT fn_phat_hanh_mau($1)', [t.id]);
    } else if (active && t.status === 'NGUNG_DUNG') {
      // Same rule as fn_phat_hanh_mau: one active version per code, one active screening set.
      await sql(`UPDATE maubieu SET trang_thai='NGUNG_DUNG' WHERE trang_thai='DANG_DUNG' AND ma_mau<>$1
        AND (ma_code=$2 OR loai_mau='PHAN_LOAI')`, [t.id, t.code_template]);
      await sql(`UPDATE maubieu SET trang_thai='DANG_DUNG' WHERE ma_mau=$1`, [t.id]);
    } else if (!active && t.status === 'DANG_DUNG') {
      await sql(`UPDATE maubieu SET trang_thai='NGUNG_DUNG' WHERE ma_mau=$1`, [t.id]);
    } else if (!active && t.status === 'NHAP') fail(1010, {reason:'draft'});
  }
  return one(`SELECT ${summary} FROM maubieu m WHERE m.ma_mau=$1`, [t.id]);
}

async function deleteTemplate(c: Context, codeValue: string) {
  const t = await template(codeValue, versionQuery(c), true);
  check(t, 9992);
  if (t.record_type === 'BENH_AN') fail(1009, {reason:'doctor_authored'});
  if (await one('SELECT 1 FROM phieutraloi WHERE ma_mau=$1 LIMIT 1', [t.id])) fail(1009, {reason:'in_use'});
  if (t.status !== 'NHAP') fail(1010, {reason:'published'});
  await sql('DELETE FROM maubieu WHERE ma_mau=$1', [t.id]);
  return {};
}

/** Copy a screening template into the next draft version, as fn_sao_chep_mau_benh_an does for clinical ones. */
async function newVersion(c: Context, codeValue: string) {
  const t = await template(codeValue, versionQuery(c), true);
  check(t, 9992);
  if (t.record_type === 'BENH_AN') fail(1009, {reason:'doctor_authored'});
  if (t.status === 'NHAP' || await one(`SELECT 1 FROM maubieu WHERE ma_code=$1 AND trang_thai='NHAP'`, [t.code_template]))
    fail(1010, {reason:'draft_exists'});
  const next = await one(`INSERT INTO maubieu(ma_code, phien_ban, loai_mau, ten_mau, mo_ta, ma_nguoi_tao)
    SELECT ma_code, (SELECT max(phien_ban)+1 FROM maubieu WHERE ma_code=$2), loai_mau, ten_mau, mo_ta, $3
    FROM maubieu WHERE ma_mau=$1 RETURNING ma_mau`, [t.id, t.code_template, c.actor.person]);
  const target = next.ma_mau;
  await sql(`INSERT INTO phanmau(ma_mau, tieu_de, mo_ta, thu_tu) SELECT $2, tieu_de, mo_ta, thu_tu FROM phanmau WHERE ma_mau=$1`, [t.id, target]);
  await sql(`INSERT INTO cauhoi(ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu, don_vi, gia_tri_nho_nhat, gia_tri_lon_nhat)
    SELECT $2, d.ma_phan, q.ma_code, q.noi_dung, q.loai_cau_hoi, q.bat_buoc, q.thu_tu, q.don_vi, q.gia_tri_nho_nhat, q.gia_tri_lon_nhat
    FROM cauhoi q JOIN phanmau s ON s.ma_phan=q.ma_phan JOIN phanmau d ON d.ma_mau=$2 AND d.thu_tu=s.thu_tu
    WHERE q.ma_mau=$1`, [t.id, target]);
  await sql(`UPDATE cauhoi d SET ma_cau_hoi_cha=parent.ma_cau_hoi, dieu_kien_hien_thi=q.dieu_kien_hien_thi
    FROM cauhoi q JOIN cauhoi g ON g.ma_cau_hoi=q.ma_cau_hoi_cha
    JOIN cauhoi parent ON parent.ma_mau=$2 AND parent.ma_code=g.ma_code
    WHERE d.ma_mau=$2 AND q.ma_mau=$1 AND d.ma_code=q.ma_code`, [t.id, target]);
  await sql(`INSERT INTO luachon(ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu)
    SELECT d.ma_cau_hoi, l.loai_cau_hoi, l.ma_code, l.noi_dung, l.thu_tu
    FROM luachon l JOIN cauhoi q ON q.ma_cau_hoi=l.ma_cau_hoi JOIN cauhoi d ON d.ma_mau=$2 AND d.ma_code=q.ma_code
    WHERE q.ma_mau=$1`, [t.id, target]);
  return one(`SELECT ${summary} FROM maubieu m WHERE m.ma_mau=$1`, [target]);
}

async function sectionOwner(sectionId: number) {
  const row = await one(`SELECT s.ma_phan, s.ma_mau, s.thu_tu, s.tieu_de, s.mo_ta FROM phanmau s WHERE s.ma_phan=$1`, [sectionId]);
  check(row, 9992);
  assertDraft(await one(`SELECT ${summary} FROM maubieu m WHERE m.ma_mau=$1 FOR UPDATE`, [row.ma_mau]));
  return row;
}
async function sectionOut(sectionId: number) {
  return one(`SELECT s.ma_phan AS section_id, m.ma_code AS template_id, s.tieu_de AS title, s.mo_ta AS description,
    s.thu_tu AS "order", 'patient' AS filled_by,
    CASE WHEN EXISTS (SELECT 1 FROM cauhoi q WHERE q.ma_phan=s.ma_phan AND q.bat_buoc) THEN '1' ELSE '0' END AS is_required
    FROM phanmau s JOIN maubieu m USING (ma_mau) WHERE s.ma_phan=$1`, [sectionId]);
}

async function mutateSection(c: Context, sectionKey: string | null, templateCode: string | null) {
  const {method, body} = c;
  // Native writes here are for screening drafts. Actor is fixed by the template type,
  // so only the matching compatibility value can be accepted.
  const validateAudience = () => {
    if (Object.hasOwn(body, 'filled_by')) {
      check(typeof body.filled_by === 'string', 1003);
      if (body.filled_by !== 'patient') fail(1004, {reason:'section_audience_fixed', filled_by:'patient'});
    }
  };
  if (method === 'POST') {
    const t = assertDraft(await template(templateCode!, null, true));
    required(body, 'title');
    validateAudience();
    const created = await one(`INSERT INTO phanmau(ma_mau, tieu_de, mo_ta, thu_tu)
      SELECT $1, $2, $3, coalesce(max(thu_tu),0)+1 FROM phanmau WHERE ma_mau=$1 RETURNING ma_phan`,
      [t.id, str(body.title, 200), optional(body.description, 1000)]);
    const at = position(body.order);
    if (at != null) await place('phanmau', 'ma_phan', 'ma_mau', t.id, Number(created.ma_phan), at);
    return sectionOut(created.ma_phan);
  }
  const section = await sectionOwner(id(sectionKey));
  if (method === 'DELETE') {
    await sql('DELETE FROM phanmau WHERE ma_phan=$1', [section.ma_phan]);
    await place('phanmau', 'ma_phan', 'ma_mau', section.ma_mau, null, null);
    return {};
  }
  hasFields(body, ['title', 'order', 'description', 'is_required', 'filled_by']);
  validateAudience();
  await sql('UPDATE phanmau SET tieu_de=$2, mo_ta=$3 WHERE ma_phan=$1', [section.ma_phan,
    body.title === undefined ? section.tieu_de : str(body.title, 200),
    body.description === undefined ? section.mo_ta : optional(body.description, 1000)]);
  const at = position(body.order);
  if (at != null) await place('phanmau', 'ma_phan', 'ma_mau', section.ma_mau, Number(section.ma_phan), at);
  return sectionOut(section.ma_phan);
}

type OptionRow = {id: number | null, text: string, value: string};
function readOptions(raw: unknown): OptionRow[] {
  check(Array.isArray(raw), 1003);
  const list = raw as any[];
  check(list.length >= 1 && list.length <= 50, 1004);
  const values = new Set<string>(), ids = new Set<number>();
  const rows = list.map((o, index) => {
    check(o && typeof o === 'object' && !Array.isArray(o), 1003);
    const text = str(o.option_text, 200);
    const value = o.option_value == null || o.option_value === '' ? `LC_${index + 1}` : code(o.option_value, optionPattern);
    check(!values.has(value), 1004);
    values.add(value);
    const key = o.id == null || o.id === '' ? null : id(o.id);
    if (key != null) { check(!ids.has(key), 1004); ids.add(key); }
    return {id: key, text, value, order: position(o.order) ?? index + 1};
  });
  return rows.sort((a, b) => a.order - b.order).map(({id: key, text, value}) => ({id: key, text, value}));
}

async function saveOptions(questionId: number, type: string, options: OptionRow[]) {
  const previous = await sql('SELECT ma_lua_chon AS id FROM luachon WHERE ma_cau_hoi=$1', [questionId]);
  const known = new Set(previous.map(r => Number(r.id)));
  for (const o of options) if (o.id != null) check(known.has(o.id), 9992);
  const kept = new Set(options.filter(o => o.id != null).map(o => o.id));
  for (const key of known) if (!kept.has(key)) await sql('DELETE FROM luachon WHERE ma_lua_chon=$1', [key]);
  // Codes are unique per question and not deferrable: park kept rows on temporary codes first.
  for (const key of kept) await sql(`UPDATE luachon SET ma_code='TMP_'||ma_lua_chon, thu_tu=thu_tu+1000 WHERE ma_lua_chon=$1`, [key]);
  for (const [index, o] of options.entries()) {
    if (o.id != null) await sql('UPDATE luachon SET ma_code=$2, noi_dung=$3, thu_tu=$4 WHERE ma_lua_chon=$1', [o.id, o.value, o.text, index + 1]);
    else await sql('INSERT INTO luachon(ma_cau_hoi, loai_cau_hoi, ma_code, noi_dung, thu_tu) VALUES ($1,$2,$3,$4,$5)',
      [questionId, type, o.value, o.text, index + 1]);
  }
}

/** Resolve parent_question_id (a question code) and show_if_answer (JSON string) into stored columns. */
async function branching(templateId: number, questionId: number | null, parentRaw: unknown, showRaw: unknown) {
  if (parentRaw == null || parentRaw === '') {
    check(showRaw == null || showRaw === '', 1004);
    return {parent: null, rule: null};
  }
  const parent = await one(`SELECT ma_cau_hoi, loai_cau_hoi FROM cauhoi WHERE ma_mau=$1 AND ma_code=$2`, [templateId, code(parentRaw)]);
  check(parent, 9992);
  check(branchable(parent.loai_cau_hoi), 1004);
  if (questionId != null) {
    const cycle = await one(`WITH RECURSIVE up AS (SELECT ma_cau_hoi, ma_cau_hoi_cha FROM cauhoi WHERE ma_cau_hoi=$1
      UNION SELECT q.ma_cau_hoi, q.ma_cau_hoi_cha FROM cauhoi q JOIN up ON q.ma_cau_hoi=up.ma_cau_hoi_cha)
      SELECT 1 FROM up WHERE ma_cau_hoi=$2`, [parent.ma_cau_hoi, questionId]);
    check(!cycle, 1004);
  }
  if (showRaw == null || showRaw === '') return {parent: parent.ma_cau_hoi, rule: null};
  check(typeof showRaw === 'string', 1003);
  let parsed: any;
  try { parsed = JSON.parse(showRaw as string); } catch { fail(1004); }
  const values = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.gia_tri) ? parsed.gia_tri : [parsed];
  check(values.length >= 1 && values.length <= 50 && values.every((v: unknown) => typeof v === 'string' || typeof v === 'boolean'), 1004);
  const allowed = parent.loai_cau_hoi === 'CO_KHONG' ? ['true', 'false'] :
    (await sql('SELECT ma_code FROM luachon WHERE ma_cau_hoi=$1', [parent.ma_cau_hoi])).map(r => r.ma_code);
  const picked = [...new Set(values.map(String))];
  check(picked.every(v => allowed.includes(v)), 1004);
  return {parent: parent.ma_cau_hoi, rule: JSON.stringify({gia_tri: picked})};
}

async function questionOut(questionId: number) {
  const q = await one('SELECT ma_mau, ma_phan FROM cauhoi WHERE ma_cau_hoi=$1', [questionId]);
  const sections = await nativeTemplateSections(q.ma_mau);
  const found = sections.flatMap((s: any) => s.questions.map((x: any) => ({...x, section_id: s.section_id})))
    .find((x: any) => Number(x.id) === Number(questionId));
  return {...found, show_if_answer: Array.isArray(found?.visibility?.gia_tri) ? JSON.stringify(found.visibility.gia_tri) : null};
}

async function mutateQuestion(c: Context, key: string, creating: boolean) {
  const {method, body} = c;
  if (creating) {
    const section = await sectionOwner(id(key));
    required(body, 'question_text', 'type_question');
    check(typeof body.type_question === 'string' && Object.hasOwn(typeIn, body.type_question), 1004);
    const type = typeIn[body.type_question];
    const questionCode = body.question_id == null || body.question_id === ''
      ? 'Q_' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase() : code(body.question_id);
    const number = type === 'SO';
    const min = number ? decimal(body.min) : (check(body.min == null && body.max == null && !body.unit, 1004), null);
    const max = number ? decimal(body.max) : null;
    if (min != null && max != null) check(Number(min) <= Number(max), 1004);
    const options = choice(type) ? readOptions(body.options) : (check(body.options == null || (Array.isArray(body.options) && !body.options.length), 1004), []);
    const rule = await branching(section.ma_mau, null, body.parent_question_id, body.show_if_answer);
    const created = await one(`INSERT INTO cauhoi(ma_mau, ma_phan, ma_code, noi_dung, loai_cau_hoi, bat_buoc, thu_tu,
        don_vi, gia_tri_nho_nhat, gia_tri_lon_nhat, ma_cau_hoi_cha, dieu_kien_hien_thi)
      SELECT $1,$2,$3,$4,$5,$6, coalesce(max(thu_tu),0)+1, $7,$8,$9,$10,$11::jsonb FROM cauhoi WHERE ma_phan=$2
      RETURNING ma_cau_hoi`, [section.ma_mau, section.ma_phan, questionCode, str(body.question_text, 1000), type,
      body.is_required == null ? false : flag(body.is_required), number ? optional(body.unit, 50) : null, min, max, rule.parent, rule.rule]);
    const qid = Number(created.ma_cau_hoi);
    if (options.length) await saveOptions(qid, type, options);
    const at = position(body.order);
    if (at != null) await place('cauhoi', 'ma_cau_hoi', 'ma_phan', section.ma_phan, qid, at);
    return questionOut(qid);
  }
  const old = await one('SELECT * FROM cauhoi WHERE ma_cau_hoi=$1', [id(key)]);
  check(old, 9992);
  assertDraft(await one(`SELECT ${summary} FROM maubieu m WHERE m.ma_mau=$1 FOR UPDATE`, [old.ma_mau]));
  const qid = Number(old.ma_cau_hoi);
  if (method === 'DELETE') {
    const removed = await one(`WITH RECURSIVE down AS (SELECT ma_cau_hoi FROM cauhoi WHERE ma_cau_hoi_cha=$1
      UNION SELECT q.ma_cau_hoi FROM cauhoi q JOIN down ON q.ma_cau_hoi_cha=down.ma_cau_hoi) SELECT count(*)::int AS n FROM down`, [qid]);
    await sql('DELETE FROM cauhoi WHERE ma_cau_hoi=$1', [qid]);
    await place('cauhoi', 'ma_cau_hoi', 'ma_phan', old.ma_phan, null, null);
    return {deleted_children: removed.n};
  }
  hasFields(body, ['question_text', 'type_question', 'order', 'is_required', 'parent_question_id', 'show_if_answer',
    'options', 'min', 'max', 'unit', 'placeholder', 'help_text']);
  let type = old.loai_cau_hoi;
  if (body.type_question !== undefined) {
    check(typeof body.type_question === 'string' && Object.hasOwn(typeIn, body.type_question), 1004);
    type = typeIn[body.type_question];
  }
  if (type !== old.loai_cau_hoi) {
    // A changed answer type would invalidate the conditions of dependent questions.
    if (await one('SELECT 1 FROM cauhoi WHERE ma_cau_hoi_cha=$1 LIMIT 1', [qid])) fail(1010, {reason:'has_children'});
    if (choice(old.loai_cau_hoi) && !choice(type)) await sql('DELETE FROM luachon WHERE ma_cau_hoi=$1', [qid]);
    if (choice(type) && !choice(old.loai_cau_hoi)) check(body.options !== undefined, 1002);
  }
  const number = type === 'SO';
  const pick = (field: string, current: any, read: (v: any) => any) => body[field] === undefined ? current : read(body[field]);
  const min = number ? pick('min', old.gia_tri_nho_nhat, decimal) : null;
  const max = number ? pick('max', old.gia_tri_lon_nhat, decimal) : null;
  const unit = number ? pick('unit', old.don_vi, v => optional(v, 50)) : null;
  if (!number) check(body.min == null && body.max == null && !body.unit, 1004);
  if (min != null && max != null) check(Number(min) <= Number(max), 1004);
  const touchesRule = body.parent_question_id !== undefined || body.show_if_answer !== undefined;
  const rule = touchesRule ? await branching(old.ma_mau, qid, body.parent_question_id, body.show_if_answer)
    : {parent: old.ma_cau_hoi_cha, rule: old.dieu_kien_hien_thi == null ? null : JSON.stringify(old.dieu_kien_hien_thi)};
  await sql(`UPDATE cauhoi SET noi_dung=$2, loai_cau_hoi=$3, bat_buoc=$4, don_vi=$5, gia_tri_nho_nhat=$6, gia_tri_lon_nhat=$7,
      ma_cau_hoi_cha=$8, dieu_kien_hien_thi=$9::jsonb WHERE ma_cau_hoi=$1`,
    [qid, pick('question_text', old.noi_dung, v => str(v, 1000)), type, pick('is_required', old.bat_buoc, flag),
      unit, min, max, rule.parent, rule.rule]);
  if (choice(type) && body.options !== undefined) await saveOptions(qid, type, readOptions(body.options));
  else if (!choice(type)) check(body.options == null || (Array.isArray(body.options) && !body.options.length), 1004);
  const at = position(body.order);
  if (at != null) await place('cauhoi', 'ma_cau_hoi', 'ma_phan', old.ma_phan, qid, at);
  return questionOut(qid);
}

/** Native routing for every mutating /templates request. Callers have already required the admin role. */
export async function nativeTemplateMutation(c: Context): Promise<any> {
  const {method, parts: p} = c;
  return tx(async () => {
    await sql("SELECT set_config('mayday.ma_nguoi',$1,true)", [String(c.actor.person)]);
    if (method === 'POST' && p.length === 1) return createTemplate(c);
    if (p.length === 2 && codePattern.test(p[1])) {
      if (method === 'PUT') return updateTemplate(c, p[1]);
      if (method === 'DELETE') return deleteTemplate(c, p[1]);
    }
    if (method === 'POST' && p.length === 3 && codePattern.test(p[1])) {
      if (p[2] === 'sections') return mutateSection(c, null, p[1]);
      if (p[2] === 'versions') return newVersion(c, p[1]);
    }
    if (p[1] === 'sections' && p.length === 3 && (method === 'PUT' || method === 'DELETE')) return mutateSection(c, p[2], null);
    if (p[1] === 'sections' && p.length === 4 && p[3] === 'questions' && method === 'POST') return mutateQuestion(c, p[2], true);
    if (p[1] === 'questions' && p.length === 3 && (method === 'PUT' || method === 'DELETE')) return mutateQuestion(c, p[2], false);
    fail(9992);
  });
}
