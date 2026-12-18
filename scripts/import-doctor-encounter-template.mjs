import { readFile } from 'node:fs/promises';
import { Client } from 'pg';

const code = 'KHAM_MAY_DAY_CHUYEN_MON';
const sourceCode = 'KHAM_MAY_DAY_DEMO';
const sections = JSON.parse(await readFile(new URL('../db/doctor-encounter-template.json', import.meta.url), 'utf8'));
const rows = sections.flatMap((section, sectionIndex) => section.questions.map((question, questionIndex) => ({
  ...question,
  section: sectionIndex + 1,
  position: questionIndex + 1,
})));
const connectionString = process.argv.includes('--cloud') ? process.env.CONNECTION_STRING : process.env.DATABASE_URL;
if (!connectionString) throw new Error('Set DATABASE_URL, or set CONNECTION_STRING and pass --cloud.');
const client = new Client({ connectionString, connectionTimeoutMillis: 10000 });

try {
  await client.connect();
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1512))', [code]);
  const existing = (await client.query(`SELECT ma_mau, trang_thai FROM maubieu
    WHERE ma_code=$1 AND loai_mau='BENH_AN' ORDER BY phien_ban DESC LIMIT 1`, [code])).rows[0];
  if (existing) {
    console.log(`Template ${code} already exists (ID ${existing.ma_mau}, ${existing.trang_thai}).`);
  } else {
    const owner = (await client.query(`SELECT ma_nguoi_tao FROM maubieu
      WHERE ma_code=$1 AND loai_mau='BENH_AN' AND trang_thai='DANG_DUNG'`, [sourceCode])).rows[0]?.ma_nguoi_tao;
    if (!owner) throw new Error(`Missing active source template ${sourceCode}.`);
    await client.query("SELECT set_config('mayday.ma_nguoi',$1,true)", [String(owner)]);
    const template = (await client.query(`INSERT INTO maubieu
      (ma_code, loai_mau, ten_mau, mo_ta, ma_nguoi_tao, pham_vi_chia_se)
      VALUES ($1,'BENH_AN','Phiếu khám mề đay – Chuyên môn',
        'Phiếu khám theo 13 mục chuyên môn của giao_dien_bac_si.html.', $2,'CONG_KHAI')
      RETURNING ma_mau`, [code, owner])).rows[0].ma_mau;

    await client.query(`INSERT INTO phanmau (ma_mau,tieu_de,thu_tu)
      SELECT $1,title,position FROM jsonb_array_elements_text($2) WITH ORDINALITY AS s(title,position)`,
      [template, JSON.stringify(sections.map((section) => section.title))]);
    const questions = JSON.stringify(rows);
    await client.query(`INSERT INTO cauhoi
      (ma_mau,ma_phan,ma_code,noi_dung,loai_cau_hoi,bat_buoc,thu_tu,don_vi,gia_tri_nho_nhat,gia_tri_lon_nhat)
      SELECT $1,s.ma_phan,q.code,q.text,q.type,false,q.position,q.unit,q.min,q.max
      FROM jsonb_to_recordset($2) AS q(code text,text text,type text,section int,position int,unit text,min numeric,max numeric)
      JOIN phanmau s ON s.ma_mau=$1 AND s.thu_tu=q.section`, [template, questions]);
    await client.query(`INSERT INTO luachon (ma_cau_hoi,loai_cau_hoi,ma_code,noi_dung,thu_tu)
      SELECT q.ma_cau_hoi,q.loai_cau_hoi,o.value->>0,o.value->>1,o.position
      FROM jsonb_to_recordset($2) AS f(code text,options jsonb)
      JOIN cauhoi q ON q.ma_mau=$1 AND q.ma_code=f.code
      CROSS JOIN LATERAL jsonb_array_elements(f.options) WITH ORDINALITY AS o(value,position)`, [template, questions]);
    const conditions = await client.query(`UPDATE cauhoi q
      SET ma_cau_hoi_cha=parent.ma_cau_hoi,
          dieu_kien_hien_thi=jsonb_build_object('gia_tri',f.conditions->0->1,'conditions',f.conditions)
      FROM jsonb_to_recordset($2) AS f(code text,conditions jsonb)
      JOIN cauhoi parent ON parent.ma_mau=$1 AND parent.ma_code=f.conditions->0->>0
      WHERE q.ma_mau=$1 AND q.ma_code=f.code`, [template, questions]);
    if (conditions.rowCount !== rows.filter((question) => question.conditions).length) {
      throw new Error('Some question conditions could not be linked.');
    }
    const counts = (await client.query(`SELECT
      (SELECT count(*)::int FROM phanmau WHERE ma_mau=$1) AS sections,
      (SELECT count(*)::int FROM cauhoi WHERE ma_mau=$1) AS questions`, [template])).rows[0];
    if (counts.sections !== sections.length || counts.questions !== rows.length) throw new Error('Template import is incomplete.');
    await client.query('SELECT fn_phat_hanh_mau($1)', [template]);
    console.log(`Published ${code} (ID ${template}) with ${counts.questions} questions in ${counts.sections} sections.`);
  }
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
