import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createWebServer } from './server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

const DEFAULT_PW_MODULE = '/home/devadmin/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';
const DEFAULT_CHROMIUM =
  '/home/devadmin/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';

// Minimal valid 1x1 PNG buffer for UI image viewer smoke
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, DEFAULT_PW_MODULE, 'playwright'].filter(Boolean);
  for (const modPath of candidates) {
    try {
      if (path.isAbsolute(modPath) || modPath.startsWith('.')) {
        if (!fs.existsSync(modPath)) continue;
        const mod = await import(pathToFileURL(modPath).href);
        return mod.default || mod;
      }
      const mod = await import(modPath);
      return mod.default || mod;
    } catch {
      // try next
    }
  }
  throw new Error('Cannot locate Playwright module.');
}

function resolveExecutablePath() {
  const envPath = process.env.CHROMIUM_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;
  if (fs.existsSync(DEFAULT_CHROMIUM)) return DEFAULT_CHROMIUM;
  return undefined;
}

function parseHex(hex) {
  const clean = hex.trim().replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(parseHex(hexA));
  const l2 = relativeLuminance(parseHex(hexB));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// 1. Static check: INTEGRATION_MATRIX.md exact 100 rows vs docs/SCREEN_FLOW.md
function verifyMatrixAlignment() {
  const sfPath = path.join(REPO_ROOT, 'docs/SCREEN_FLOW.md');
  const sfMd = fs.readFileSync(sfPath, 'utf8');
  const sfMatrix = sfMd.split('## Ma trận màn hình và API')[1].split('## Điểm cuối vận hành ngoài điều hướng')[0];
  const sfEndpoints = [...sfMatrix.matchAll(/\|\s*\[`([A-Z]+)\s+(\/api\/[^`]+)`\]/g)].map((m) => `${m[1]} ${m[2]}`);
  assert(sfEndpoints.length === 100, `Expected 100 endpoints in SCREEN_FLOW.md, found ${sfEndpoints.length}`);

  const webMatrixPath = path.join(__dirname, 'INTEGRATION_MATRIX.md');
  const webMd = fs.readFileSync(webMatrixPath, 'utf8');
  const bizPart = webMd.split('## 11. Ngoài phạm vi 100 thao tác')[0];
  const opPart = webMd.split('## 11. Ngoài phạm vi 100 thao tác')[1] || '';

  const rows = [...bizPart.matchAll(/^\|\s*(\d+)\s*\|\s*`([A-Z]+)\s+(\/api\/[^`]+)`\s*\|\s*(A\d+)\s*\|/gm)];
  assert(rows.length === 100, `Expected 100 rows in apps/web/INTEGRATION_MATRIX.md, found ${rows.length}`);

  for (let i = 0; i < 100; i += 1) {
    const stt = Number(rows[i][1]);
    const api = `${rows[i][2]} ${rows[i][3]}`;
    assert(stt === i + 1, `Row STT sequence mismatch at index ${i}: got ${stt}`);
    assert(api === sfEndpoints[i], `Row #${i + 1} mismatch: web (${api}) != SCREEN_FLOW (${sfEndpoints[i]})`);
  }

  const scenarioCounts = {};
  for (const r of rows) scenarioCounts[r[4]] = (scenarioCounts[r[4]] || 0) + 1;
  const expectedScenarios = { A1: 10, A2: 15, A3: 15, A4: 11, A5: 15, A6: 9, A7: 4, A8: 14, A9: 3, A10: 4 };
  for (const [k, exp] of Object.entries(expectedScenarios)) {
    assert(scenarioCounts[k] === exp, `Scenario ${k} expected ${exp}, got ${scenarioCounts[k]}`);
  }
  assert(opPart.includes('GET /api/health') && opPart.includes('/api/testing/identity'), 'Operational endpoints must be documented in Section 11');
  assert(fs.existsSync(path.join(__dirname, 'README.md')), 'Missing apps/web/README.md');
}

// Local UI-smoke contract harness (STRICTLY for UI rendering/responsive/a11y/refresh smoke; NOT a real backend integration test!)
function createUiSmokeHarness() {
  let refreshCount = 0;
  let refreshDelayMs = 0;
  let accessTokenGen = 1;
  let forceExpireTokens = new Set();
  let lastSeenTestKeyHeader = null;

  const usersByPhone = {
    '0900000001': { user_id: 1, role_id: 1, full_name: 'QT Mai', phone: '0900000001', gender: 'female', is_active: 1 },
    '0900000002': { user_id: 2, role_id: 3, full_name: 'ĐD Linh', phone: '0900000002', gender: 'female', is_active: 1, branch_id: 1, department_id: 1, room_id: 1 },
    '0900000003': { user_id: 3, role_id: 2, full_name: 'BS Minh', phone: '0900000003', gender: 'male', is_active: 1, branch_id: 1, department_id: 1, room_id: 1 },
    '0900000123': { user_id: 8, role_id: 4, role_key: 'patient', full_name: 'Nguyễn Mẫu An', phone: '0900000123', gender: 'female', year_of_birth: 1994, is_active: 1 },
    '0900000124': { user_id: 9, role_id: 8, role_key: 'technician', full_name: 'Kỹ thuật viên mẫu', phone: '0900000124', is_active: 1 },
  };
  const usersById = Object.fromEntries(Object.values(usersByPhone).map((u) => [u.user_id, u]));
  const activeTokens = new Map();

  const send = (res, payload) => {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(payload));
  };

  const server = http.createServer(async (req, res) => {
    if (req.headers['x-mayday-test-key']) {
      lastSeenTestKeyHeader = req.headers['x-mayday-test-key'];
    }
    const u = new URL(req.url, 'http://127.0.0.1');
    const p = u.pathname.replace(/^\/api/, '').replace(/\/+$/, '');
    const m = req.method;

    let body = {};
    if (['POST', 'PUT', 'PATCH'].includes(m) && (req.headers['content-type'] || '').includes('application/json')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { body = {}; }
    }

    if (p === '/health') return send(res, { code: '1000', message: 'OK', data: { ok: true } });

    if (p === '/auth/login' && m === 'POST') {
      const user = usersByPhone[body.phone];
      if (!user || body.password !== 'Smoke@123') return send(res, { code: '9995', message: 'User is not validated', data: {} });
      const tok = `tok_${user.user_id}_${accessTokenGen++}`;
      const ref = `ref_${user.user_id}_${accessTokenGen}`;
      activeTokens.set(tok, user);
      return send(res, {
        code: '1000',
        message: 'OK',
        data: { token: tok, expired: '3600', refresh_token: ref, user_info: { user_id: user.user_id, full_name: user.full_name, phone: user.phone, role_id: user.role_id } },
      });
    }

    if (p === '/auth/refresh-token' && m === 'POST') {
      refreshCount += 1;
      if (refreshDelayMs > 0) {
        await new Promise((r) => setTimeout(r, refreshDelayMs));
      }
      const uid = Number(String(body.refresh_token || '').split('_')[1] || 8);
      const user = usersById[uid] || usersById[8];
      const tok = `tok_${user.user_id}_${accessTokenGen++}`;
      const ref = `ref_${user.user_id}_${accessTokenGen}`;
      activeTokens.set(tok, user);
      return send(res, { code: '1000', message: 'OK', data: { token: tok, expired: '3600', refresh_token: ref } });
    }

    if (p === '/auth/logout' && m === 'POST') {
      return send(res, { code: '1000', message: 'OK', data: {} });
    }

    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const actor = activeTokens.get(token);
    if (!actor || forceExpireTokens.has(token)) {
      return send(res, { code: '9998', message: 'Token is invalid', data: {} });
    }

    if (p === '/profile' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: actor });
    if (p === '/notifications' && m === 'GET') {
      return send(res, {
        code: '1000',
        message: 'OK',
        data: [
          { id: '1', user_id: String(actor.user_id), type: 'lab_request', title: 'Chỉ định xét nghiệm', body: 'Vui lòng xem hồ sơ khám.', data: { medical_record_id: 1 }, is_read: '0', created_at: new Date().toISOString() },
        ],
      });
    }
    if (p === '/branches' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [{ id: 1, name: 'Chi nhánh Mẫu', phone: '0280000101', address: 'Số 10 Đường Mẫu' }] });
    if (p === '/branches/1' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: { id: 1, name: 'Chi nhánh Mẫu', phone: '0280000101', address: 'Số 10 Đường Mẫu' } });
    if (p === '/departments' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [{ id: 1, branch_id: 1, name: 'Khoa Da liễu', description: 'Mẫu' }] });
    if (p === '/departments/1' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: { id: 1, branch_id: 1, name: 'Khoa Da liễu', description: 'Mẫu' } });
    if (p === '/rooms' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [{ id: 1, department_id: 1, name: 'Phòng A', description: 'Mẫu' }] });
    if (p === '/rooms/1' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: { id: 1, department_id: 1, name: 'Phòng A', description: 'Mẫu' } });
    if (p === '/roles' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [{ id: 1, name: 'admin' }, { id: 2, name: 'doctor' }, { id: 3, name: 'nurse' }, { id: 8, name: 'patient' }] });
    if (p === '/permissions' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [{ id: 1, name: 'manage_roles', description: 'Quản trị vai trò' }] });
    if (p.startsWith('/role_permissions/role/') && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [{ role_permission_id: 1, permission_id: 1, name: 'manage_roles', description: 'Quản trị vai trò', assigned_at: new Date().toISOString() }] });
    if (p === '/admin/users' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: Object.values(usersByPhone), total: 4 });
    if (p.startsWith('/admin/users/') && m === 'GET') return send(res, { code: '1000', message: 'OK', data: usersById[Number(p.split('/').pop())] || usersById[1] });
    if (p === '/templates/all' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [{ code_template: 'MAU_DA_LIEU', name: 'Phiếu Da liễu', version: '1.0', is_active: '1', record_type: 'MAN' }], total: 1 });
    if (p === '/templates/MAU_DA_LIEU' && m === 'GET') {
      return send(res, {
        code: '1000',
        message: 'OK',
        data: {
          code_template: 'MAU_DA_LIEU', name: 'Phiếu Da liễu', version: '1.0', is_active: '1', record_type: 'MAN',
          sections: [
            { section_id: 1, title: 'Nhóm 1', order: 1, is_required: '1', filled_by: 'patient', questions: [{ question_id: 'Q_SYMPTOM', question_text: 'Triệu chứng mẫu', type_question: 'text', order: 1, is_required: '1', allow_image: '1', options: [] }] },
          ],
        },
      });
    }
    if (p === '/medical_records/care-orders' && m === 'GET') {
      const kind=u.searchParams.get('kind'), status=u.searchParams.get('status');
      const page=Number(u.searchParams.get('page')||1), limit=Number(u.searchParams.get('limit')||8);
      const items=kind==='prescriptions'?
        [{prescription_id:12,medical_record_id:1,record_status:'completed',prescription_status:'DANG_DIEU_TRI',prescribed_on:'2026-12-18',items:[{medicine_name:'Thuốc mẫu A'}]},
         {prescription_id:3,medical_record_id:2,record_status:'in_progress',prescribed_on:'2026-12-17',items:[{medicine_name:'Thuốc mẫu B'}]}]:
        [{id:12,medical_record_id:1,lab_request_id:2,test_name:'XN Đã trả',result_value:0,unit:'đv',ordered_on:'2026-12-18'},
         {id:13,medical_record_id:2,lab_request_id:3,test_name:'XN Mẫu',result_value:null,ordered_on:'2026-12-16'}].filter(x=>!status || status==='all' || (x.result_value!=null)===(status==='ready'));
      return send(res,{code:'1000',message:'OK',data:{items:items.slice((page-1)*limit,page*limit),total:items.length,page,limit,has_more:items.length>page*limit}});
    }
    if (m === 'GET' && (p === '/medical_records/all' || p.startsWith('/medical_records/patients/'))) {
      const items = [{ medical_record_id: 1, patient_id: 8, patient_name: 'Nguyễn Mẫu An', template_id: 'MAU_DA_LIEU', status: 'in_progress', assigned_doctor_id: 3, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }];
      const data = p === '/medical_records/all' ? {items,total:1,page:1,limit:6} : items;
      return send(res, {code:'1000',message:'OK',data});
    }
    if ((p === '/medical_records/1' || p === '/medical_records/1/summary') && m === 'GET') {
      return send(res, { code: '1000', message: 'OK', data: { medical_record_id: 1, patient_id: 8, patient_name: 'Nguyễn Mẫu An', template_id: 'MAU_DA_LIEU', status: 'in_progress', assigned_doctor_id: 3, created_at: new Date().toISOString(), updated_at: '2026-12-17T17:05:07Z', instructions: null } });
    }
    if (p === '/medical_records/1/answers' && m === 'GET') {
      return send(res, { code: '1000', message: 'OK', data: [{ id: 1, answer_id: 1, medical_record_id: 1, question_id: 'Q_SYMPTOM', answer_text: 'Ngứa mẫu' }] });
    }
    if (p === '/answer-images/1' && m === 'GET') {
      return send(res, { code: '1000', message: 'OK', data: [{ id: '1', answer_id: '1', attachment_id: '1', file_url: '/api/image-attachments/view/1' }] });
    }
    if (p === '/image-attachments/view/1' && m === 'GET') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(TINY_PNG);
      return;
    }
    if (p === '/uas7-scores/eligibility' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: { eligible: 'true', medical_record_id: '1' } });
    if (p.startsWith('/uas7-scores/patient/') && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [] });
    if (p.startsWith('/uas7-scores/week/') && m === 'GET') return send(res, { code: '1000', message: 'OK', data: { patient_id: '8', week_score: '9', severity_label: 'Nhẹ', completed_days: '3', items: [] } });
    if (p === '/prescriptions/1' && m === 'GET') {
      const page = Number(u.searchParams.get('page') || '1');
      const rx = {prescription_id: page === 1 ? 12 : 3, doctor_name:'BS Minh', created_at:'2026-12-18T03:05:00Z',
        prescription_status:page === 1 ? 'DANG_DIEU_TRI' : 'HOAN_THANH',
        items:[{medicine_name:page === 1 ? 'Thuốc mẫu A' : 'Thuốc mẫu B',dosage:'Liều mẫu',duration:'Thời gian mẫu'}]};
      return send(res, { code:'1000', message:'OK', data:u.searchParams.get('history') === '1'
        ? {items:[rx], page, has_more:page === 1} : rx });
    }
    if (p === '/lab-results/1' && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [
      {id:1,test_name:'XN Mẫu',lab_request_id:1,result_value:null,unit:null,reference_range:null,note:'Chỉ định mẫu'},
      {id:2,test_name:'XN Đã trả',lab_request_id:2,result_value:'0',unit:'đv',reference_range:'0–4',note:'Kết quả mẫu'},
    ] });
    if (p.startsWith('/lesion-episodes') && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [] });
    if (p.startsWith('/image-attachments/user/') && m === 'GET') return send(res, { code: '1000', message: 'OK', data: [] });

    return send(res, { code: '1000', message: 'OK', data: {} });
  });

  server.expireAllCurrentTokens = () => {
    for (const k of activeTokens.keys()) forceExpireTokens.add(k);
  };
  server.setRefreshDelayMs = (ms) => { refreshDelayMs = ms; };
  server.getRefreshCount = () => refreshCount;
  server.resetRefreshCount = () => { refreshCount = 0; };
  server.getLastSeenTestKeyHeader = () => lastSeenTestKeyHeader;
  return server;
}

async function checkNoOverflow(page, tag) {
  const m = await page.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth }));
  assert(m.scrollW <= m.innerW + 2, `${tag}: Horizontal overflow (${m.scrollW} > ${m.innerW})`);
}

async function checkPrivacyHygiene(page, tag) {
  const snap = await page.evaluate(() => ({
    href: window.location.href,
    lsLen: window.localStorage.length,
    ssLen: window.sessionStorage.length,
  }));
  assert(snap.lsLen === 0, `${tag}: localStorage must be empty (found ${snap.lsLen})`);
  assert(snap.ssLen === 0, `${tag}: sessionStorage must be empty (found ${snap.ssLen})`);
  for (const s of ['0900000123', 'Nguyễn Mẫu An', 'Smoke@123']) {
    assert(!decodeURIComponent(snap.href).includes(s), `${tag}: PII "${s}" leaked in URL ${snap.href}`);
  }
}

async function checkAccessibleNames(page, tag) {
  const bad = await page.evaluate(() => {
    const out = [];
    const controls = document.querySelectorAll('button, a[href], input, select, textarea');
    for (const el of controls) {
      if (el.closest('[hidden]') || el.closest('[inert]') || el.getAttribute('aria-hidden') === 'true') continue;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      let name = (el.getAttribute('aria-label') || '').trim();
      if (!name && (el.tagName === 'BUTTON' || el.tagName === 'A')) name = (el.textContent || '').trim();
      if (!name && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) {
        if (el.id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (lbl) name = (lbl.textContent || '').trim();
        }
        if (!name && el.closest('label')) name = (el.closest('label').textContent || '').trim();
      }
      if (!name) out.push(`${el.tagName.toLowerCase()}#${el.id || '(no-id)'}`);
    }
    return out;
  });
  assert(bad.length === 0, `${tag}: Missing accessible names on: ${bad.join(', ')}`);
}

async function main() {
  console.log('=== DrMayDay Step 3 Web Verification (Static + UI Smoke) ===');

  verifyMatrixAlignment();
  console.log('  [PASS] 1. INTEGRATION_MATRIX.md aligns 100/100 rows with docs/SCREEN_FLOW.md + Section 11 ops');

  const harness = createUiSmokeHarness();
  await new Promise((ok) => harness.listen(0, '127.0.0.1', ok));
  const harnessPort = harness.address().port;

  const webServer = createWebServer({
    apiUrl: `http://127.0.0.1:${harnessPort}`,
    fixtureMode: true,
  });
  await new Promise((ok) => webServer.listen(0, '127.0.0.1', ok));
  const webPort = webServer.address().port;
  const baseUrl = `http://127.0.0.1:${webPort}`;

  const playwright = await loadPlaywright();
  const browser = await playwright.chromium.launch({
    headless: true,
    executablePath: resolveExecutablePath(),
  });

  try {
    // 2. Desktop 1440x900 smoke + WCAG contrast + single-flight refresh + privacy
    const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await dCtx.newPage();
    const dErrors = [];
    dPage.on('pageerror', (e) => dErrors.push(e.message));

    await dPage.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });

    const tokenPairs = [
      ['--color-text', '--color-surface', 4.5],
      ['--color-text-muted', '--color-surface', 4.5],
      ['--color-text-inverse', '--color-primary', 4.5],
      ['--color-primary-ink', '--color-primary-soft', 4.5],
      ['--color-danger-ink', '--color-danger-soft', 4.5],
      ['--color-warning-ink', '--color-warning-soft', 4.5],
      ['--color-success-ink', '--color-success-soft', 4.5],
      ['--color-info-ink', '--color-info-soft', 4.5],
      ['--color-border-strong', '--color-surface', 3.0],
      ['--color-focus-ring', '--color-surface', 3.0],
    ];
    const resolvedTokens = await dPage.evaluate((pairs) => {
      const cs = window.getComputedStyle(document.documentElement);
      return pairs.map(([fg, bg, min]) => ({
        fg, bg, min,
        fgHex: cs.getPropertyValue(fg).trim(),
        bgHex: cs.getPropertyValue(bg).trim(),
      }));
    }, tokenPairs);
    for (const p of resolvedTokens) {
      const ratio = contrastRatio(p.fgHex, p.bgHex);
      assert(ratio >= p.min, `Contrast fail ${p.fg}/${p.bg}: ${ratio.toFixed(2)} < ${p.min}`);
    }
    console.log(`  [PASS] 2. WCAG 2.1 AA contrast verified across ${resolvedTokens.length} core token pairs`);

    await checkNoOverflow(dPage, 'desktop/login');
    await checkAccessibleNames(dPage, 'desktop/login');

    // Login as BS Minh -> Queue -> Record detail -> Authenticated Image Viewer -> Shared Refresh test
    await dPage.fill('#login-phone', '0900000003');
    await dPage.fill('#login-password', 'Smoke@123');
    await dPage.click('#btn-login-submit');
    await dPage.waitForSelector('#btn-queue-reload');
    await checkNoOverflow(dPage, 'desktop/queue');
    await checkAccessibleNames(dPage, 'desktop/queue');

    // Verify single-flight shared refresh on concurrent 9998 calls!
    harness.expireAllCurrentTokens();
    harness.resetRefreshCount();
    await dPage.locator('[data-open-record-btn="1"]:visible').first().click();
    await dPage.waitForSelector('#rec-status-badge');
    assert(harness.getRefreshCount() === 1, `Expected single-flight refreshCount === 1, got ${harness.getRefreshCount()}`);
    console.log('  [PASS] 3. Single-flight shared token refresh verified across concurrent record API requests');

    // Bug 1a + 1b + 1c regression tests directly against public/api.js inside browser context:
    // Case 1b: Two requests sent with old token T1 receive staggered 9998 (Req 2 arrives AFTER Refresh 1 rotated T1->T2) => ONLY 1 refresh!
    harness.resetRefreshCount();
    harness.setRefreshDelayMs(0);
    const staggeredRes = await dPage.evaluate(async () => {
      const api = await import('/api.js');
      api.setAuthTokens({ token: 'tok_old_stagger', refresh_token: 'ref_3_stagger' });
      const origFetch = window.fetch.bind(window);
      let refreshCalls = 0;
      let firstDone = false;
      window.fetch = async (url, init) => {
        const u = String(url);
        if (u.includes('/api/auth/refresh-token')) {
          refreshCalls += 1;
          return new Response(
            JSON.stringify({ code: '1000', message: 'OK', data: { token: 'tok_new_stagger', refresh_token: 'ref_3_new' } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const auth = init?.headers?.Authorization || init?.headers?.authorization || '';
        if (u.includes('/api/stagger-slow')) {
          // Wait until first request has finished refreshing so 9998 arrives AFTER rotation!
          while (!firstDone) await new Promise((r) => setTimeout(r, 15));
          if (auth === 'Bearer tok_old_stagger') {
            return new Response(JSON.stringify({ code: '9998', message: 'Token is invalid', data: {} }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response(JSON.stringify({ code: '1000', message: 'OK', data: { ok: 'slow', auth } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (u.includes('/api/stagger-fast')) {
          if (auth === 'Bearer tok_old_stagger') {
            return new Response(JSON.stringify({ code: '9998', message: 'Token is invalid', data: {} }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          firstDone = true;
          return new Response(JSON.stringify({ code: '1000', message: 'OK', data: { ok: 'fast', auth } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return origFetch(url, init);
      };
      try {
        const [r1, r2] = await Promise.all([api.apiRequest('/api/stagger-fast'), api.apiRequest('/api/stagger-slow')]);
        return { r1, r2, refreshCalls };
      } finally {
        window.fetch = origFetch;
      }
    });
    assert(staggeredRes.r1.ok && staggeredRes.r2.ok, `Staggered 9998 requests must both succeed: ${JSON.stringify(staggeredRes)}`);
    assert(staggeredRes.refreshCalls === 1, `Staggered 9998 must trigger ONLY 1 refresh, got ${staggeredRes.refreshCalls}`);
    assert(
      staggeredRes.r1.data?.auth === 'Bearer tok_new_stagger' && staggeredRes.r2.data?.auth === 'Bearer tok_new_stagger',
      `Both retried requests must use rotated token: ${JSON.stringify(staggeredRes)}`
    );

    // Case 1c: Image fetch + JSON fetch staggered 9998 -> ONLY 1 refresh and image loads with rotated token!
    const imgStaggerRes = await dPage.evaluate(async () => {
      const api = await import('/api.js');
      api.setAuthTokens({ token: 'tok_img_old', refresh_token: 'ref_img_old' });
      const origFetch = window.fetch.bind(window);
      let refreshCalls = 0;
      let jsonDone = false;
      const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      window.fetch = async (url, init) => {
        const u = String(url);
        if (u.includes('/api/auth/refresh-token')) {
          refreshCalls += 1;
          return new Response(
            JSON.stringify({ code: '1000', message: 'OK', data: { token: 'tok_img_new', refresh_token: 'ref_img_new' } }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const auth = init?.headers?.Authorization || init?.headers?.authorization || '';
        if (u.includes('/api/img-race-json')) {
          if (auth === 'Bearer tok_img_old') {
            return new Response(JSON.stringify({ code: '9998', message: 'Token is invalid', data: {} }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          jsonDone = true;
          return new Response(JSON.stringify({ code: '1000', message: 'OK', data: { ok: true } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (u.includes('/api/image-attachments/view/777')) {
          while (!jsonDone) await new Promise((r) => setTimeout(r, 15));
          if (auth === 'Bearer tok_img_old') {
            return new Response(JSON.stringify({ code: '9998', message: 'Token is invalid', data: {} }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } });
        }
        return origFetch(url, init);
      };
      try {
        const [jr, imgUrl] = await Promise.all([api.apiRequest('/api/img-race-json'), api.fetchAuthorizedImageBlobUrl(777)]);
        api.releaseBlobUrl(imgUrl);
        return { okJson: jr.ok, okImg: Boolean(imgUrl && imgUrl.startsWith('blob:')), refreshCalls };
      } finally {
        window.fetch = origFetch;
      }
    });
    assert(imgStaggerRes.okJson && imgStaggerRes.okImg && imgStaggerRes.refreshCalls === 1, `Image+JSON staggered 9998 must refresh once: ${JSON.stringify(imgStaggerRes)}`);

    // Case 1a: Refresh starts -> clearAuthTokens() (logout) -> mock refresh resolves 1000 => MUST NOT resurrect auth!
    const logoutRaceRes = await dPage.evaluate(async () => {
      const api = await import('/api.js');
      api.setAuthTokens({ token: 'tok_before_logout', refresh_token: 'ref_before_logout' });
      const origFetch = window.fetch.bind(window);
      let resolveRefresh;
      let sentAuthAfter = null;
      const refreshStarted = new Promise((res) => {
        window.__markRefreshStart = res;
      });
      window.fetch = async (url, init) => {
        const u = String(url);
        if (u.includes('/api/auth/refresh-token')) {
          window.__markRefreshStart();
          return new Promise((res) => {
            resolveRefresh = () =>
              res(
                new Response(
                  JSON.stringify({ code: '1000', message: 'OK', data: { token: 'tok_zombie', refresh_token: 'ref_zombie' } }),
                  { status: 200, headers: { 'Content-Type': 'application/json' } }
                )
              );
          });
        }
        if (u.includes('/api/race-endpoint')) {
          return new Response(JSON.stringify({ code: '9998', message: 'Token is invalid', data: {} }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (u.includes('/api/check-after-logout')) {
          sentAuthAfter = init?.headers?.Authorization || init?.headers?.authorization || null;
          return new Response(JSON.stringify({ code: '9998', message: 'Token is invalid', data: {} }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return origFetch(url, init);
      };
      try {
        const reqPromise = api.apiRequest('/api/race-endpoint');
        await refreshStarted;
        // User logs out while refresh is in-flight!
        api.clearAuthTokens();
        resolveRefresh();
        const res = await reqPromise;
        await api.apiRequest('/api/check-after-logout', { auth: true });
        return { ok: res.ok, code: res.code, hasAuthAfter: api.hasActiveTokens(), sentAuthAfter };
      } finally {
        delete window.__markRefreshStart;
        window.fetch = origFetch;
      }
    });
    assert(!logoutRaceRes.hasAuthAfter && logoutRaceRes.sentAuthAfter === null, `Logout during refresh MUST NOT resurrect session: ${JSON.stringify(logoutRaceRes)}`);
    assert(!logoutRaceRes.ok && logoutRaceRes.code === 9998, `Stale in-flight request after logout must fail 9998: ${JSON.stringify(logoutRaceRes)}`);
    console.log('  [PASS] 3b. Auth refresh race fixes verified (logout-during-refresh cannot resurrect; staggered 9998 refreshes once)');

    // Re-login BS Minh cleanly to continue UI smoke
    await dPage.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
    await dPage.fill('#login-phone', '0900000003');
    await dPage.fill('#login-password', 'Smoke@123');
    await dPage.click('#btn-login-submit');
    await dPage.waitForSelector('#btn-queue-reload');
    await dPage.locator('[data-open-record-btn="1"]:visible').first().click();
    await dPage.waitForSelector('#rec-status-badge');

    // Open Image Viewer & verify Escape returns focus
    await dPage.click('[data-rec-tab="images"]');
    await dPage.waitForSelector('[data-view-img="1"]');
    await dPage.click('[data-view-img="1"]');
    await dPage.waitForSelector('#img-viewer-box img');
    await dPage.keyboard.press('Escape');
    await dPage.waitForSelector('#dialog-root', { state: 'hidden' });
    const focusedImg = await dPage.evaluate(() => document.activeElement?.getAttribute('data-view-img'));
    assert(focusedImg === '1', 'Closing Image Viewer must restore focus to thumbnail button');

    // Test Doctor Patient Search (isolated fixture) keeps PII out of URL
    await dPage.locator('#nav-links [data-nav-path="/staff/patients"]').click();
    await dPage.click('#search-fold-patient-directory-toggle');
    await dPage.waitForSelector('#ps-keyword');
    await dPage.fill('#ps-keyword', 'Nguyễn Mẫu An');
    await dPage.locator('[data-pick-patient]').filter({hasText:'Nguyễn Mẫu An'}).first().waitFor();
    await checkPrivacyHygiene(dPage, 'desktop/patient-search');

    // Two tracking tabs must be read-only in scoped records and paginate/filter independently.
    assert(await dPage.locator('[data-nav-path="/library"]').count() === 0, 'Library must leave the header');
    await dPage.locator('[data-nav-path="/care/prescriptions"]').click();
    await dPage.locator('#ot-payload').getByText('Thuốc mẫu A',{ exact:true }).waitFor();
    await dPage.locator('#ot-payload').getByText('Thuốc mẫu B',{ exact:true }).waitFor();
    await dPage.locator('#ot-payload').getByText('Hồ sơ: Đã hoàn tất',{exact:true}).waitFor();
    assert(await dPage.locator('[data-ot-record],#ot-record-list').count()===0, 'Direct prescriptions must not show a chart picker');
    await dPage.locator('[data-nav-path="/care/labs"]').click();
    await dPage.locator('#ot-payload').getByText('XN Đã trả',{ exact:true }).waitFor();
    const careDialog = dPage.locator('#ot-order-dialog');
    const careMagnifier = dPage.locator('#ot-order-open');
    assert(await careMagnifier.isVisible() && !(await careDialog.isVisible()), 'Care filters must start behind the magnifier');
    await careMagnifier.click();
    await careDialog.waitFor({state:'visible'});
    await dPage.click('#ot-status [data-status="pending"]');
    await dPage.locator('#ot-payload').getByText('XN Mẫu',{ exact:true }).waitFor();
    assert(await dPage.locator('#ot-payload').getByText('XN Đã trả',{ exact:true }).isHidden(), 'Filter must hide returned results');
    await dPage.click('#ot-status [data-status="ready"]');
    await dPage.locator('#ot-detail').getByText('0 đv',{ exact:true }).waitFor();
    await careDialog.getByRole('button',{name:'Đóng bộ lọc',exact:true}).click();
    await careDialog.waitFor({state:'hidden'});
    assert(await dPage.locator('[data-ot-record],#ot-record-list').count()===0, 'Direct lab results must not show a chart picker');
    await dPage.locator('[data-nav-path="/staff/queue"]').click();
    await dPage.locator('[data-open-record-btn="1"]:visible').first().click();
    await dPage.locator('[data-rec-tab="overview"]').click();
    await dPage.locator('.rec-milestones').getByText('18/12/2026 00:05:07',{exact:true}).waitFor();

    // Header popovers preserve the current route, and close by focus/Escape/outside click.
    const navGeometry = await dPage.locator('#nav-links .nav-item').evaluateAll(items => items.map(it => {
      const {left,top,width}=it.getBoundingClientRect();return {left,top,width};
    }));
    assert(navGeometry.length > 1 && navGeometry.every(({left,top},i) => Math.abs(top-navGeometry[0].top)<=1 && (!i || left >= navGeometry[i-1].left+navGeometry[i-1].width-1)), 'Desktop role navigation must have distinct horizontal targets in one row');
    assert(await dPage.locator('#nav-links').evaluate(nav=>{
      const header=nav.closest('#app-header');
      return !!header && Math.abs(header.getBoundingClientRect().left)<1 &&
        nav.getBoundingClientRect().top>=header.getBoundingClientRect().top &&
        !document.querySelector('.workspace-navigation,.admin-sidebar-brand');
    }),'Navigation must be inside the full-width common header with no left sidebar');
    const beforeBell = dPage.url();
    await dPage.click('#btn-header-notifications');
    await dPage.waitForSelector('#md-notification-preview [data-open-notification]');
    assert(dPage.url() === beforeBell, 'Bell must not navigate');
    await dPage.locator('#md-notification-preview').getByText('Chỉ định xét nghiệm',{exact:true}).waitFor();
    await dPage.keyboard.press('Escape');
    assert(await dPage.locator('#md-notification-popup').isHidden(), 'Escape must close notification popup');
    assert((await dPage.evaluate(() => document.activeElement?.id)) === 'btn-header-notifications', 'Escape must restore bell focus');
    await dPage.click('#btn-header-profile');
    await dPage.waitForSelector('#md-account-popup:not([hidden])');
    assert(dPage.url() === beforeBell, 'Account button must not navigate');
    await dPage.locator('#view-root h1').first().click();
    assert(await dPage.locator('#md-account-popup').isHidden(), 'Outside click must close account popup');
    await dPage.click('#btn-header-profile');
    await dPage.click('#btn-view-profile');
    await dPage.waitForURL('**/profile');
    // Logout clears tokens & redirects to /login.
    await dPage.click('#btn-header-profile');
    if (!await dPage.locator('#btn-logout').isVisible()) await dPage.click('#btn-header-profile');
    await dPage.click('#btn-logout');
    await dPage.waitForSelector('#login-form');
    await checkPrivacyHygiene(dPage, 'desktop/after-logout');
    assert(dErrors.length === 0, `Desktop pageerrors: ${dErrors.join('; ')}`);
    await dCtx.close();
    console.log('  [PASS] 4. Desktop 1440×900 UI smoke, image viewer focus trap, patient search & privacy hygiene & popovers');

    // 3. Mobile 390x844 header navigation + cards + short-viewport 390x460 keyboard check
    const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mCtx.newPage();
    const mErrors = [];
    mPage.on('pageerror', (e) => mErrors.push(e.message));

    await mPage.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
    await mPage.fill('#login-phone', '0900000123');
    await mPage.fill('#login-password', 'Smoke@123');
    await mPage.click('#btn-login-submit');
    await mPage.waitForURL('**/patient/records');
    await mPage.waitForSelector('#btn-create-intake');
    await checkNoOverflow(mPage, 'mobile/patient-records');
    await checkAccessibleNames(mPage, 'mobile/patient-records');

    const mobileNav = mPage.locator('#nav-links');
    const navPaths = await mobileNav.locator('[data-nav-path]').evaluateAll(items => items.map(it=>it.dataset.navPath));
    const requiredPaths = ['/patient/overview','/patient/records','/patient/tracking/uas7','/patient/tracking/lesions','/care/prescriptions','/care/labs'];
    assert(requiredPaths.every(path=>navPaths.includes(path)), 'Mobile navigation must retain every supported patient tool');
    assert(await mobileNav.evaluate(el=>getComputedStyle(el).flexDirection)==='row', 'Mobile tools must be in a horizontal touch nav, not a fixed desktop rail');
    await mPage.click('#btn-header-notifications');
    await mPage.waitForSelector('#md-notification-preview [data-open-notification]');
    await checkNoOverflow(mPage, 'mobile/notification-popup');
    await mPage.click('#btn-header-profile');
    assert(await mPage.locator('#md-notification-popup').isHidden(), 'Only one popup may be open');
    await mPage.keyboard.press('Escape');
    assert(await mPage.locator('#md-account-popup').isHidden(), 'Escape must close account popup');
    assert((await mPage.evaluate(() => document.activeElement?.id)) === 'btn-header-profile', 'Escape must restore account focus');

    await mPage.locator('[data-nav-path="/care/prescriptions"]').click();
    await mPage.locator('#ot-detail').getByText('Thuốc mẫu A',{ exact:true }).waitFor();
    await checkNoOverflow(mPage, 'mobile/prescription-tracking');
    assert(await mPage.locator('#ot-filter').count() === 0, 'Patients must not have a staff patient-ID field');
    await mPage.locator('[data-nav-path="/care/labs"]').click();
    await mPage.locator('#ot-detail').getByText('XN Đã trả',{ exact:true }).waitFor();
    await checkNoOverflow(mPage, 'mobile/lab-tracking');

    // Short viewport 390x460 (virtual keyboard simulation): header unsticks, zero overflow
    await mPage.setViewportSize({ width: 390, height: 460 });
    await mPage.waitForTimeout(40);
    const headerPos = await mPage.locator('#app-header').evaluate((el) => window.getComputedStyle(el).position);
    assert(headerPos === 'static', `Header must unstick (position:static) at 390×460, got ${headerPos}`);
    await checkNoOverflow(mPage, 'mobile-390x460');
    await checkPrivacyHygiene(mPage, 'mobile/final');
    await mPage.goto(`${baseUrl}/login`);
    await mPage.fill('#login-phone', '0900000124');
    await mPage.fill('#login-password', 'Smoke@123');
    await mPage.click('#btn-login-submit');
    await mPage.waitForURL('**/profile');
    await mPage.waitForSelector('#view-root h1');
    assert(mErrors.length === 0, `Mobile pageerrors: ${mErrors.join('; ')}`);
    await mCtx.close();
    console.log('  [PASS] 5. Mobile 390×844 header popovers & short-viewport 390×460 keyboard layout');

    // 6. Bug 4 Security check: Proxy origin pinning, header stripping, fixture admin key & opt-in fixture disable
    const badProxyRes = await fetch(`${baseUrl}/api//evil.example/steal`);
    assert(badProxyRes.status === 400, `Proxy must reject // path override with 400, got ${badProxyRes.status}`);

    await fetch(`${baseUrl}/api/health`, { headers: { 'x-mayday-test-key': 'SHOULD_NOT_FORWARD' } });
    assert(harness.getLastSeenTestKeyHeader() === null, 'Proxy MUST strip x-mayday-test-key header by default');

    const unauthReset = await fetch(`${baseUrl}/api/web-fixtures/reset`, { method: 'POST' });
    assert(unauthReset.status === 403, `Fixture reset without admin key must return 403, got ${unauthReset.status}`);

    const unauthSync = await fetch(`${baseUrl}/api/web-fixtures/sync-patients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patients: [] }),
    });
    assert(unauthSync.status === 403, `Fixture sync without admin key must return 403, got ${unauthSync.status}`);

    const authReset = await fetch(`${baseUrl}/api/web-fixtures/reset`, {
      method: 'POST',
      headers: { 'x-web-fixture-admin-key': webServer.fixtureAdminKey },
    });
    assert(authReset.status === 200, `Fixture reset with valid admin key must return 200, got ${authReset.status}`);

    // Verify default/production server has fixtureMode OFF
    const prodLikeServer = createWebServer({ apiUrl: `http://127.0.0.1:${harnessPort}`, fixtureMode: false });
    await new Promise((ok) => prodLikeServer.listen(0, '127.0.0.1', ok));
    try {
      const prodPort = prodLikeServer.address().port;
      const cfgRes = await fetch(`http://127.0.0.1:${prodPort}/api/web-fixtures/config`).then((r) => r.json());
      assert(cfgRes.data?.fixtureMode === false, `Non-fixture server must report fixtureMode=false: ${JSON.stringify(cfgRes)}`);
      const blockedFx = await fetch(`http://127.0.0.1:${prodPort}/api/web-fixtures/doctor/patients`);
      assert(blockedFx.status === 404, `Non-fixture server must return 404 for fixture routes, got ${blockedFx.status}`);
    } finally {
      await new Promise((ok) => prodLikeServer.close(ok));
    }
    console.log('  [PASS] 6. Proxy origin pinning, header stripping, fixture admin key & opt-in disable verified');

    console.log('\nSUMMARY: 7/7 static, security & UI-smoke checks PASSED.');
    console.log('NOTE: UI smoke above used a local contract harness (NOT real PostgreSQL/NestJS). Run `node apps/web/test-local.mjs` with local PostgreSQL for real end-to-end backend verification.');
  } finally {
    await browser.close();
    await new Promise((ok) => webServer.close(ok));
    await new Promise((ok) => harness.close(ok));
  }
}

main().catch((err) => {
  console.error('\nVERIFY FAILED:', err.message);
  process.exit(1);
});
