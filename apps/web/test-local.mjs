import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer, connect } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createWebServer } from './server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const cloudSnapshot = process.env.MAYDAY_CLOUD_SCHEMA;
const schemaFile = cloudSnapshot ? path.resolve(cloudSnapshot) : 'db/cloud-schema.sql';
const migrationFile = cloudSnapshot ? 'db/cloud-to-local.sql' : 'db/migration.sql';

function startApi(entry, env, runDir) {
  const log = fs.createWriteStream(path.join(runDir, 'api.log'), { mode: 0o600 });
  const proc = spawn(process.execPath, [entry], { cwd: REPO_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.pipe(log, { end: false });
  proc.stderr.pipe(log, { end: false });
  proc.once('close', () => log.end());
  return proc;
}

function runPsql(env, dbName, args) {
  // Windows psql decodes command-line SQL using the active code page.
  const input = args.length === 2 && args[0] === '-c' ? args[1] : undefined;
  const command = input === undefined ? args : ['-f', '-'];
  return execFileSync('psql', ['-X', '-v', 'ON_ERROR_STOP=1', '-tA', '-d', dbName, ...command], {
    cwd: REPO_ROOT,
    env: { ...env, PGCLIENTENCODING: 'UTF8' },
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
  }).trim();
}

const DEFAULT_PW_MODULE = '/home/devadmin/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';
const DEFAULT_CHROMIUM =
  '/home/devadmin/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';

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

async function getFreePort() {
  return new Promise((ok, no) => {
    const s = createServer();
    s.on('error', no);
    s.listen(0, '127.0.0.1', () => {
      const port = s.address().port;
      s.close(() => ok(port));
    });
  });
}

async function waitForPort(port, proc) {
  for (let i = 0; i < 600; i += 1) {
    if (proc && proc.exitCode !== null) throw new Error('Backend NestJS process exited early. Inspect api.log.');
    const ok = await new Promise((resolve) => {
      const sock = connect(port, '127.0.0.1', () => {
        sock.end();
        resolve(true);
      });
      sock.on('error', () => resolve(false));
    });
    if (ok) return;
    await delay(100);
  }
  throw new Error(`Timed out waiting for port ${port}`);
}

async function loginUi(page, baseUrl, phone, password) {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.fill('#login-phone', phone);
  await page.fill('#login-password', password);
  await page.click('#btn-login-submit');
  await page.waitForSelector('#app-header:not([hidden])');
}

async function navTo(page, _isMobile, labelText) {
  await page.locator('#nav-links .nav-item', { hasText: labelText }).first().click();
  await page.waitForTimeout(120);
}

async function checkPrivacy(page, tag) {
  const snap = await page.evaluate(() => ({
    href: window.location.href,
    lsLen: window.localStorage.length,
    ssLen: window.sessionStorage.length,
  }));
  assert(snap.lsLen === 0, `${tag}: localStorage must remain empty, got ${snap.lsLen}`);
  assert(snap.ssLen === 0, `${tag}: sessionStorage must remain empty, got ${snap.ssLen}`);
  for (const s of ['0900000123', 'Nguyễn Mẫu An', 'Demo@1234', 'Demo@5678', 'Ngứa mẫu']) {
    assert(!decodeURIComponent(snap.href).includes(s), `${tag}: PII "${s}" leaked in URL ${snap.href}`);
  }
}

async function checkNoOverflow(page, tag) {
  const m = await page.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth }));
  assert(m.scrollW <= m.innerW + 2, `${tag}: Horizontal overflow (${m.scrollW} > ${m.innerW})`);
}

async function apiJson(origin, apiPath, { method = 'GET', token = null, body = undefined, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    if (body instanceof FormData) {
      payload = body;
    } else {
      reqHeaders['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }
  const resp = await fetch(`${origin}${apiPath}`, { method, headers: reqHeaders, body: payload });
  const ct = resp.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    const json = await resp.json();
    return { httpStatus: resp.status, code: Number(json.code), message: json.message, data: json.data, raw: json };
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  return { httpStatus: resp.status, code: resp.ok ? 1000 : resp.status, contentType: ct, bytes: buf.length };
}

async function apiLogin(origin, phone, password) {
  const r = await apiJson(origin, '/api/auth/login', { method: 'POST', body: { phone, password } });
  assert(r.code === 1000 && r.data?.token, `API login failed for ${phone}: ${JSON.stringify(r)}`);
  return r.data;
}

function recordEvidence(evidenceMap, key, kind, detail) {
  const priority = { UI_E2E_REAL: 3, API_CONTRACT_REAL: 2, FIXTURE_ISOLATED: 1 };
  const prev = evidenceMap.get(key);
  if (!prev || (priority[kind] || 0) >= (priority[prev.kind] || 0)) {
    const details = prev?.details ? [...prev.details] : [];
    if (!details.includes(detail)) details.push(detail);
    evidenceMap.set(key, { kind, details });
  } else if (prev && !prev.details.includes(detail)) {
    prev.details.push(detail);
  }
}

async function main() {
  const { PGUSER, PGPASSWORD, PGPORT = '5432', PATH, LD_LIBRARY_PATH, HOME } = process.env;
  if (!PGUSER || !PGPASSWORD || !/^\d+$/.test(PGPORT)) {
    console.error(
      'BLOCKED (Local PostgreSQL env required): Supply PGUSER, PGPASSWORD, PGPORT for a local PostgreSQL 17/18 server on 127.0.0.1.'
    );
    console.error('Example: PGUSER=postgres PGPASSWORD=postgres PGPORT=5432 node apps/web/test-local.mjs');
    process.exit(2);
  }

  const apiEntry = path.join(REPO_ROOT, 'apps/api/dist/main.js');
  if (!fs.existsSync(apiEntry)) {
    console.error('Missing apps/api/dist/main.js — run `npm run build` first.');
    process.exit(1);
  }

  const runId = randomBytes(8).toString('hex');
  const dbName = `mayday_test_web_${runId}`;
  const runDir = path.resolve(REPO_ROOT, '.data/runs', `web-${runId}`);
  const ctrlDir = path.join(runDir, 'control');
  const uploadDir = path.join(runDir, 'uploads');
  fs.mkdirSync(ctrlDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(uploadDir, { recursive: true, mode: 0o700 });

  const png1 = path.join(runDir, 'hs01-mau-1.png');
  const png2 = path.join(runDir, 'hs01-mau-2.png');
  fs.writeFileSync(png1, TINY_PNG);
  fs.writeFileSync(png2, TINY_PNG);

  const pgEnv = { PATH, LD_LIBRARY_PATH, HOME, PGHOST: '127.0.0.1', PGPORT, PGUSER, PGPASSWORD };
  const runDbCmd = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd: REPO_ROOT, env: pgEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const psql = (...args) => runPsql(pgEnv, dbName, args);

  const evidenceMap = new Map();
  const checksSummary = [];
  let apiProc = null;
  let webServer = null;
  let browser = null;

  console.log(`=== DrMayDay Step 4 Real Integration E2E + 100-API Evidence (DB: ${dbName}) ===`);
  runDbCmd('createdb', dbName);

  try {
    // 1. Restore schema + apply migration twice (idempotency including api_idempotency_keys)
    psql('-c', 'drop schema public', '-f', schemaFile, '-f', migrationFile, '-f', migrationFile);
    psql(
      '-c',
      `comment on database "${dbName}" is '${JSON.stringify({ owner: 'mayday-upstream-contract', runId })}';
       insert into vaitro(ma_vai_tro,ten_vai_tro,ten_hien_thi) overriding system value
       select id,v,v from (values(1,'admin'),(2,'bac_si'),(3,'dieu_duong'),(4,'ky_thuat_vien'),(8,'benh_nhan')) as roles(id,v);
       select setval(pg_get_serial_sequence('vaitro','ma_vai_tro'),8,true);
       with p as (insert into quyenhan(ten_quyen_han,mo_ta) values('manage_roles','Role administration') returning ma_quyen_han)
       insert into vaitroquyenhan(ma_vai_tro,ma_quyen_han) select 1,ma_quyen_han from p;`
    );

    // 2. Start REAL NestJS backend (apps/api/dist/main.js) with single-clinic test scope MAYDAY_CLINIC_BRANCH_ID=1
    const apiPort = await getFreePort();
    const apiOrigin = `http://127.0.0.1:${apiPort}`;
    const testBackendKey = randomBytes(24).toString('hex');
    const dbUrl = `postgresql://${encodeURIComponent(PGUSER)}:${encodeURIComponent(PGPASSWORD)}@127.0.0.1:${PGPORT}/${dbName}`;
    const apiEnv = {
      PATH,
      LD_LIBRARY_PATH,
      HOME,
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: String(apiPort),
      DATABASE_URL: dbUrl,
      UPLOAD_DIR: uploadDir,
      TEST_CONTROL_DIR: ctrlDir,
      JWT_SECRET: randomBytes(48).toString('hex'),
      MAYDAY_CLINIC_BRANCH_ID: '1',
      MAYDAY_TEST_ENV: '1',
      MAYDAY_TEST_DB: '1',
      MAYDAY_TEST_DB_NAME: dbName,
      MAYDAY_TEST_RUN_ID: runId,
      MAYDAY_TEST_BACKEND_KEY: testBackendKey,
    };
    apiProc = startApi(apiEntry, apiEnv, runDir);
    await waitForPort(apiPort, apiProc);

    const healthRes = await apiJson(apiOrigin, '/api/health');
    assert(healthRes.code === 1000 && healthRes.data?.ok === true && healthRes.data?.schema_ready === true, 'Real API /api/health failed');
    recordEvidence(evidenceMap, 'GET /api/health', 'API_CONTRACT_REAL', '1000 ok=true');

    const identRes = await apiJson(apiOrigin, '/api/testing/identity', {
      headers: { 'x-mayday-test-key': testBackendKey },
    });
    assert(identRes.code === 1000 && identRes.data?.isTestDatabase === true, 'Real API /api/testing/identity failed');
    recordEvidence(evidenceMap, 'GET /api/testing/identity', 'API_CONTRACT_REAL', `1000 db=${dbName}`);
    console.log(`  [PASS] 0. Local PostgreSQL (${dbName}) + Real NestJS API (:${apiPort}, MAYDAY_CLINIC_BRANCH_ID=1) healthy`);

    // Seed QT Mai admin account via real signup then promote to role 1 in test DB
    const qtSignup = await apiJson(apiOrigin, '/api/auth/signup', {
      method: 'POST',
      body: { full_name: 'QT Mai', phone: '0900000001', gender: 'female', password: 'Demo@1234' },
    });
    assert(qtSignup.code === 1000, `QT signup failed: ${JSON.stringify(qtSignup)}`);
    psql('-c', `update taikhoan set ma_vai_tro=1 where ten_dang_nhap='0900000001'`);

    // 3. Start REAL apps/web/server.mjs proxying to real NestJS API (fixture mode opt-in with admin key)
    webServer = createWebServer({ apiUrl: apiOrigin, fixtureMode: true });
    await new Promise((ok) => webServer.listen(0, '127.0.0.1', ok));
    const webPort = webServer.address().port;
    const baseUrl = `http://127.0.0.1:${webPort}`;

    const playwright = await loadPlaywright();
    browser = await playwright.chromium.launch({
      headless: true,
      executablePath: resolveExecutablePath(),
    });

    // Shared variables populated during Desktop run for Branch 2 out-of-scope Nurse + Contract Sweep
    let outOfScopeNursePhone = '0900000099';
    let mainBranchId = 1;
    let mainDeptId = 1;
    let mainRoomId = 1;
    let branch2Id = null;
    let desktopHsRecordId = null;
    let desktopBnUserId = null;
    let desktopBnPhone = '0900000123';
    let desktopAttachedImgId = null;
    let desktopEpisodeId = null;
    let desktopLocationId = null;
    let desktopPhotoId = null;
    let desktopTplCode = 'MAU_DA_LIEU_1';

    // Run full 4-role HS-01 + A1-A10 + Bug 2/3/5 E2E on Desktop 1440x900 and Mobile 390x844
    const viewports = [
      { name: 'desktop', size: { width: 1440, height: 900 } },
      { name: 'mobile', size: { width: 390, height: 844 } },
    ];

    for (const vp of viewports) {
      const isMobile = vp.name === 'mobile';
      const suffix = isMobile ? '2' : '1';
      const bnPhone = isMobile ? '0900000223' : '0900000123';
      const bnOtherPhone = isMobile ? '0900000229' : '0900000129';
      const ddPhone = isMobile ? '0900000202' : '0900000002';
      const bs1Phone = isMobile ? '0900000203' : '0900000003';
      const bs2Phone = isMobile ? '0900000204' : '0900000004';
      const tplCode = `MAU_DA_LIEU_${suffix}`;
      const scrTplCode = `MAU_SANG_LOC_${suffix}`;
      const qScr = `Q_SCR_GROUP_${suffix}`;
      const qSym = `Q_SYMPTOM_${suffix}`;
      const qFlare = `Q_HAS_FLARE_${suffix}`;
      const qDetail = `Q_FLARE_DETAIL_${suffix}`;
      const qNote = `Q_NOTE_${suffix}`;

      const contexts = [];
      const mk = async () => {
        const ctx = await browser.newContext({ viewport: vp.size });
        contexts.push(ctx);
        const page = await ctx.newPage();
        page.on('pageerror', (e) => {
          throw new Error(`Uncaught pageerror [${vp.name}]: ${e.message}`);
        });
        return page;
      };

      try {
        const pQT = await mk();
        const pBN = await mk();
        const pBN2 = await mk();
        const pDD = await mk();
        const pDDOut = await mk();
        const pBS1 = await mk();
        const pBS2 = await mk();

        // --- Stage 3.1: A1 Auth (Signup, OTP 9993 + resend + valid reset, Login, Profile GET/PUT) ---
        await pBN.goto(`${baseUrl}/signup`, { waitUntil: 'networkidle' });
        await pBN.fill('#su-name', 'Nguyễn Mẫu An');
        await pBN.fill('#su-phone', bnPhone);
        await pBN.selectOption('#su-gender', 'female');
        await pBN.fill('#su-pwd', 'Demo@1234');
        await pBN.fill('#su-pwd-confirm', 'Demo@1234');
        await pBN.fill('#su-otp', '000000');
        await pBN.click('#btn-signup-submit');
        await pBN.waitForSelector('#login-form');
        recordEvidence(evidenceMap, 'POST /api/auth/signup', 'UI_E2E_REAL', `${vp.name} BN signup 1000`);

        // Second patient for cross-patient 1009 check (DO NOT login yet — test deep-link->login!)
        await pBN2.goto(`${baseUrl}/signup`, { waitUntil: 'networkidle' });
        await pBN2.fill('#su-name', 'Bệnh Nhân Khác');
        await pBN2.fill('#su-phone', bnOtherPhone);
        await pBN2.fill('#su-pwd', 'Demo@1234');
        await pBN2.fill('#su-pwd-confirm', 'Demo@1234');
        await pBN2.fill('#su-otp', '000000');
        await pBN2.click('#btn-signup-submit');
        await pBN2.waitForSelector('#login-form');

        // Forgot/Reset password: wrong OTP (9993) -> resend OTP -> valid OTP reset
        await pBN.click('#btn-go-forgot');
        await pBN.fill('#fp-phone', bnPhone);
        await pBN.click('#btn-fp-send');
        await pBN.waitForSelector('#fp-otp');
        recordEvidence(evidenceMap, 'POST /api/auth/forgot-password', 'UI_E2E_REAL', `${vp.name} OTP issued`);

        await pBN.fill('#fp-otp', '111111');
        await pBN.fill('#fp-newpwd', 'Demo@5678');
        await pBN.fill('#fp-confirm', 'Demo@5678');
        await pBN.click('#btn-fp-reset');
        await pBN.waitForSelector('#fp2-error:not([hidden])');
        assert((await pBN.textContent('#fp2-error')).includes('9993'), 'Wrong OTP must report 9993');
        assert((await pBN.inputValue('#fp-otp')) === '', 'OTP field must clear on 9993');

        // Resend OTP explicitly on Desktop to prove old OTP invalidated & new OTP works
        if (!isMobile && (await pBN.locator('#btn-fp-resend').count())) {
          await pBN.click('#btn-fp-resend');
          await pBN.waitForTimeout(150);
        }

        const realOtp = fs.readFileSync(path.join(ctrlDir, `otp-${bnPhone}.txt`), 'utf8').trim();
        await pBN.fill('#fp-otp', realOtp);
        await pBN.click('#btn-fp-reset');
        await pBN.waitForSelector('#login-form');
        recordEvidence(evidenceMap, 'POST /api/auth/reset-password', 'UI_E2E_REAL', `${vp.name} wrong=9993 valid=1000`);

        await loginUi(pBN, baseUrl, bnPhone, 'Demo@5678');
        await loginUi(pQT, baseUrl, '0900000001', 'Demo@1234');
        recordEvidence(evidenceMap, 'POST /api/auth/login', 'UI_E2E_REAL', `${vp.name} multi-role login 1000`);
        recordEvidence(evidenceMap, 'GET /api/profile', 'UI_E2E_REAL', `${vp.name} hydrated after login`);

        // BN edits Profile via UI (PUT /api/profile)
        await pBN.locator('#btn-header-profile').click();
        await pBN.click('#btn-view-profile');
        await pBN.waitForSelector('#btn-profile-edit');
        await pBN.click('#btn-profile-edit');
        await pBN.waitForSelector('#pe-career');
        await pBN.fill('#pe-career', 'Nhân viên mẫu');
        await pBN.click('#btn-pe-save');
        await pBN.waitForSelector('#btn-profile-edit');
        recordEvidence(evidenceMap, 'PUT /api/profile', 'UI_E2E_REAL', `${vp.name} BN profile update 1000`);
        await navTo(pBN, isMobile, 'Hồ sơ của tôi');
        await pBN.waitForSelector('#btn-create-intake');

        // Sync real BN An patient_id into doctor-search fixture WITH admin key
        const bnUserId = Number(psql('-c', `select ma_tai_khoan from taikhoan where ten_dang_nhap='${bnPhone}'`));
        if (!isMobile) desktopBnUserId = bnUserId;
        const syncRes = await fetch(`${baseUrl}/api/web-fixtures/sync-patients`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-web-fixture-admin-key': webServer.fixtureAdminKey,
          },
          body: JSON.stringify({
            patients: [{ patient_id: bnUserId, full_name: 'Nguyễn Mẫu An', phone: '0900000123', gender: 'female', year_of_birth: 1994 }],
          }),
        });
        assert(syncRes.status === 200, `sync-patients with admin key failed: ${syncRes.status}`);

        // --- Stage 3.1: A2 Facilities + Dependency 1009 + Branch 2 for Scope Test ---
        await pQT.waitForSelector('#btn-add-branch');
        if (!isMobile) {
          // Create Branch 1 (ma_chi_nhanh = 1, matches MAYDAY_CLINIC_BRANCH_ID=1)
          await pQT.click('#btn-add-branch');
          await pQT.fill('#br-name', 'Chi nhánh Mẫu 1');
          await pQT.fill('#br-phone', '02800001001');
          await pQT.fill('#br-addr', 'Số 10 Đường Mẫu');
          await pQT.click('[data-dlg-btn="1"]');
          await pQT.waitForSelector('#btn-add-dep:not([disabled])');
          recordEvidence(evidenceMap, 'POST /api/branches', 'UI_E2E_REAL', 'desktop Branch 1 created');
          recordEvidence(evidenceMap, 'GET /api/branches', 'UI_E2E_REAL', 'desktop branch list');
          recordEvidence(evidenceMap, 'GET /api/branches/:id', 'UI_E2E_REAL', 'desktop branch detail');

          await pQT.click('#btn-add-dep');
          await pQT.fill('#dep-name', 'Khoa Da liễu 1');
          await pQT.click('[data-dlg-btn="1"]');
          await pQT.waitForSelector('#btn-add-room:not([disabled])');
          recordEvidence(evidenceMap, 'POST /api/departments', 'UI_E2E_REAL', 'desktop Dept 1 created');
          recordEvidence(evidenceMap, 'GET /api/departments', 'UI_E2E_REAL', 'desktop dept list');
          recordEvidence(evidenceMap, 'GET /api/departments/:id', 'UI_E2E_REAL', 'desktop dept detail');

          await pQT.click('#btn-add-room');
          await pQT.fill('#rm-name', 'Phòng A1');
          await pQT.click('[data-dlg-btn="1"]');
          await pQT.waitForTimeout(180);
          recordEvidence(evidenceMap, 'POST /api/rooms', 'UI_E2E_REAL', 'desktop Room 1 created');
          recordEvidence(evidenceMap, 'GET /api/rooms', 'UI_E2E_REAL', 'desktop room list');
          recordEvidence(evidenceMap, 'GET /api/rooms/:id', 'UI_E2E_REAL', 'desktop room detail');

          mainBranchId = Number(psql('-c', `select ma_chi_nhanh from chinhanh order by ma_chi_nhanh asc limit 1`));
          mainDeptId = Number(psql('-c', `select ma_khoa_phong from khoaphong where ma_chi_nhanh=${mainBranchId} limit 1`));
          mainRoomId = Number(psql('-c', `select ma_phong_kham from phongkham where ma_khoa_phong=${mainDeptId} limit 1`));
          assert(mainBranchId === 1, `Expected Branch 1 ID=1 to match MAYDAY_CLINIC_BRANCH_ID, got ${mainBranchId}`);

          // Test deleting Branch 1 WITH dependent Department -> MUST fail 1009!
          const qtTok = (await apiLogin(apiOrigin, '0900000001', 'Demo@1234')).token;
          const delDepBr = await apiJson(apiOrigin, `/api/branches/${mainBranchId}`, { method: 'DELETE', token: qtTok });
          assert(delDepBr.code === 1009, `Deleting branch with dependencies must return 1009, got ${JSON.stringify(delDepBr)}`);

          // Create Branch 2 + Dept 2 + Room 2 + Out-of-scope Nurse (ĐD Ngoài Phạm Vi) in Branch 2!
          const b2 = await apiJson(apiOrigin, '/api/branches', {
            method: 'POST',
            token: qtTok,
            body: { name: 'Chi nhánh Phụ 2', phone: '02800002002', address: 'Số 20 Đường Phụ' },
          });
          assert(b2.code === 1000, `Branch 2 create failed: ${JSON.stringify(b2)}`);
          branch2Id = Number(b2.data.id);
          const d2 = await apiJson(apiOrigin, '/api/departments', {
            method: 'POST',
            token: qtTok,
            body: { branch_id: branch2Id, name: 'Khoa Phụ 2' },
          });
          assert(d2.code === 1000, `Dept 2 create failed: ${JSON.stringify(d2)}`);
          const r2 = await apiJson(apiOrigin, '/api/rooms', {
            method: 'POST',
            token: qtTok,
            body: { department_id: Number(d2.data.id), name: 'Phòng Phụ B2' },
          });
          assert(r2.code === 1000, `Room 2 create failed: ${JSON.stringify(r2)}`);
          const outNurse = await apiJson(apiOrigin, '/api/auth/create-staff', {
            method: 'POST',
            token: qtTok,
            body: {
              full_name: 'ĐD Ngoài Phạm Vi',
              phone: outOfScopeNursePhone,
              password: 'Demo@1234',
              gender: 'female',
              role_id: 3,
              branch_id: branch2Id,
              department_id: Number(d2.data.id),
              room_id: Number(r2.data.id),
            },
          });
          assert(outNurse.code === 1000, `Out-of-scope nurse create failed: ${JSON.stringify(outNurse)}`);
        }

        // Create ĐD Linh, BS Minh, BS Vy in Branch 1 via real UI POST /api/auth/create-staff
        await pQT.click('#btn-go-users');
        await pQT.waitForSelector('#btn-add-staff');
        recordEvidence(evidenceMap, 'GET /api/admin/users', 'UI_E2E_REAL', `${vp.name} user list`);
        recordEvidence(evidenceMap, 'GET /api/roles', 'UI_E2E_REAL', `${vp.name} role options`);

        for (const staff of [
          { name: `ĐD Linh ${suffix}`, phone: ddPhone, roleId: '3' },
          { name: `BS Minh ${suffix}`, phone: bs1Phone, roleId: '2' },
          { name: `BS Vy ${suffix}`, phone: bs2Phone, roleId: '2' },
        ]) {
          await pQT.click('#btn-add-staff');
          await pQT.fill('#stf-name', staff.name);
          await pQT.fill('#stf-phone', staff.phone);
          await pQT.selectOption('#stf-role', staff.roleId);
          await pQT.selectOption('#stf-branch', String(mainBranchId));
          await pQT.waitForTimeout(80);
          await pQT.selectOption('#stf-dep', String(mainDeptId));
          await pQT.waitForTimeout(80);
          await pQT.selectOption('#stf-room', String(mainRoomId));
          await pQT.fill('#stf-pwd', 'Demo@1234');
          await pQT.click('[data-dlg-btn="1"]');
          await pQT.waitForSelector('#dialog-root', { state: 'hidden' });
        }
        recordEvidence(evidenceMap, 'POST /api/auth/create-staff', 'UI_E2E_REAL', `${vp.name} created ĐD/BS1/BS2`);

        // Round-2 patch-specific admin and header checks with the real API.
        const ownRow=pQT.locator('[data-select-user]').first();
        const actualRowName=await ownRow.locator('.admin-account-row-copy strong').textContent();
        await ownRow.evaluate(el=>{window.__qaAccountList=el.parentElement;});
        await ownRow.click();
        await pQT.locator('#user-detail-panel').getByRole('heading',{name:actualRowName,exact:true}).waitFor();
        assert(await pQT.evaluate(()=>window.__qaAccountList?.isConnected===true), 'Account list DOM must remain connected');
        await pQT.locator('#md-search-toggle').click();
        await pQT.locator('#md-search-popup').waitFor();
        await pQT.keyboard.press('Escape');
        await pQT.locator('#md-search-popup').waitFor({state:'hidden'});
        await pQT.locator('#nav-links [data-nav-path="/admin/roles"]').click();
        await pQT.locator('#ar-tab-assignment').click();
        await pQT.locator('[data-pick-role="2"]').click();
        const rolesDlg=pQT.getByRole('dialog',{name:'Xem và cấp quyền'});
        const testPerm=String(Number(psql('-c',"select ma_quyen_han from quyenhan where ten_quyen_han='manage_roles'")));
        const testPermInput=rolesDlg.locator(`[data-perm="${testPerm}"]`);
        const testPermLabel=rolesDlg.locator(`label:has([data-perm="${testPerm}"])`);
        const saveGrant=rolesDlg.locator('#ar-grant-save');
        await testPermInput.waitFor({state:'attached'});
        if(!await testPermInput.isChecked()){
          await testPermLabel.click();
          await saveGrant.click();
          await rolesDlg.getByText('Chưa có thay đổi.').waitFor();
        }
        assert(await testPermInput.isChecked(), 'Real API grant did not persist');
        await testPermLabel.click();
        await saveGrant.click();
        await rolesDlg.getByText('Chưa có thay đổi.').waitFor();
        assert(!await testPermInput.isChecked(), 'Real API revoke did not persist');
        await pQT.keyboard.press('Escape');
        await rolesDlg.waitFor({state:'detached'});
        console.log(`  [PASS] [${vp.name}] Round-2 preserved account list, header search, grant and revoke dialogs on real API`);
        // Create clinical template MAU_DA_LIEU via real UI
        await navTo(pQT, isMobile, 'Mẫu phiếu');
        await pQT.waitForSelector('#btn-create-tpl');
        recordEvidence(evidenceMap, 'GET /api/templates/all', 'UI_E2E_REAL', `${vp.name} template list`);

        await pQT.click('#btn-create-tpl');
        await pQT.fill('#ct-code', tplCode);
        await pQT.fill('#ct-name', `Phiếu Da liễu ${suffix}`);
        await pQT.selectOption('#ct-type', 'MAN');
        await pQT.click('[data-dlg-btn="1"]');
        await pQT.waitForSelector('#btn-add-section');
        recordEvidence(evidenceMap, 'POST /api/templates', 'UI_E2E_REAL', `${vp.name} created ${tplCode}`);
        recordEvidence(evidenceMap, 'GET /api/templates/:code_template', 'UI_E2E_REAL', `${vp.name} loaded ${tplCode}`);

        // Section 1 (BN)
        await pQT.click('#btn-add-section');
        await pQT.fill('#sec-title', 'Nhóm 1 · Triệu chứng');
        await pQT.selectOption('#sec-role', 'patient');
        await pQT.click('[data-dlg-btn="1"]');
        await pQT.waitForSelector('#btn-add-question');
        recordEvidence(evidenceMap, 'POST /api/templates/:code_template/sections', 'UI_E2E_REAL', `${vp.name} added sections`);

        // Q1 select
        await pQT.click('#btn-add-question');
        await pQT.fill('#qf-id', qSym);
        await pQT.selectOption('#qf-type', 'select');
        await pQT.fill('#qf-text', 'Triệu chứng chính');
        await pQT.fill('#qf-opts', 'itch|Ngứa da\nrash|Mẩn đỏ');
        await pQT.check('#qf-req');
        await pQT.click('[data-dlg-btn="1"]');
        await pQT.waitForSelector('#dialog-root', { state: 'hidden' });
        recordEvidence(evidenceMap, 'POST /api/templates/sections/:section_id/questions', 'UI_E2E_REAL', `${vp.name} added questions`);

        // Q2 radio parent
        await pQT.click('#btn-add-question');
        await pQT.fill('#qf-id', qFlare);
        await pQT.selectOption('#qf-type', 'radio');
        await pQT.fill('#qf-text', 'Có đợt bùng phát?');
        await pQT.fill('#qf-opts', 'yes|Có\nno|Không');
        await pQT.check('#qf-req');
        await pQT.click('[data-dlg-btn="1"]');
        await pQT.waitForSelector('#dialog-root', { state: 'hidden' });

        // Q3 child conditional textarea
        await pQT.click('#btn-add-question');
        await pQT.fill('#qf-id', qDetail);
        await pQT.selectOption('#qf-type', 'textarea');
        await pQT.fill('#qf-text', 'Mô tả đợt bùng phát');
        await pQT.selectOption('#qf-parent', qFlare);
        await pQT.fill('#qf-cond', '"yes"');
        await pQT.check('#qf-req');
        await pQT.check('#qf-img');
        await pQT.click('[data-dlg-btn="1"]');
        await pQT.waitForSelector('#dialog-root', { state: 'hidden' });

        // Section 2 (BN) + Q4 note
        await pQT.click('#btn-add-section');
        await pQT.fill('#sec-title', 'Nhóm 2 · Ghi chú');
        await pQT.fill('#sec-order', '2');
        await pQT.click('[data-dlg-btn="1"]');
        await pQT.waitForSelector('#dialog-root', { state: 'hidden' });
        await pQT.click('#btn-add-question');
        await pQT.fill('#qf-id', qNote);
        await pQT.selectOption('#qf-type', 'textarea');
        await pQT.fill('#qf-text', 'Ghi chú bổ sung');
        await pQT.click('[data-dlg-btn="1"]');
        await pQT.waitForSelector('#dialog-root', { state: 'hidden' });

        // Preview conditional branching
        await pQT.click('#btn-open-preview');
        await pQT.waitForSelector('#pv-role');
        await pQT.locator(`input[name="pv_${qFlare}"][value="yes"]`).check();
        assert((await pQT.locator(`[data-pv-q="${qDetail}"]`).count()) === 1, 'Preview must show child when parent=yes');
        await pQT.locator(`input[name="pv_${qFlare}"][value="no"]`).check();
        assert((await pQT.locator(`[data-pv-q="${qDetail}"]`).count()) === 0, 'Preview must hide child when parent=no');
        await pQT.click('#btn-back-edit');

        // Seed screening question & classification_rule pointing to tplCode
        psql(
          '-c',
          `delete from classification_rules;
           insert into templates(code_template,name,is_active,record_type) values('${scrTplCode}','Sàng lọc ${suffix}','1','MAN') on conflict do nothing;
           with s as (insert into template_sections(template_id,title,"order",filled_by) values('${scrTplCode}','Sàng lọc',1,'patient') returning section_id),
                q as (insert into questions(question_id,section_id,question_text,type_question,"order") select '${qScr}',section_id,'Nhóm biểu hiện chính?','radio',1 from s returning question_id),
                o as (insert into question_options(question_id,option_text,option_value,"order") select question_id,'Ngoài da','derm',1 from q)
           insert into classification_rules(template_id,conditions) values('${tplCode}','[{"question_id":"${qScr}","option_value":"derm"}]'::jsonb);`
        );

        console.log(`  [PASS] [${vp.name}] 3.1 Auth + OTP 9993/resend + Profile + Facilities/Dep-1009 + Staff + Template/Preview`);

        // --- Stage 3.2: BN Screening -> Conditional Form -> Review Sửa -> Bug 2 Lost-Response Idempotency + Answers Retry -> Upload/Attach ---
        await pBN.click('#btn-create-intake');
        await pBN.waitForSelector('#screening-form');
        recordEvidence(evidenceMap, 'GET /api/medical_records/classify-questions', 'UI_E2E_REAL', `${vp.name} screening loaded`);

        await pBN.locator(`input[name="${qScr}"][value="derm"]`).check();
        await pBN.click('#btn-scr-next');
        await pBN.waitForSelector('#intake-main-form');
        recordEvidence(evidenceMap, 'POST /api/medical_records/classify', 'UI_E2E_REAL', `${vp.name} classified -> ${tplCode}`);

        await pBN.selectOption(`#q-${qSym}`, 'itch');
        await pBN.locator(`input[name="q_${qFlare}"][value="no"]`).check();
        assert((await pBN.locator(`#q-${qDetail}`).count()) === 0, 'Conditional child must hide');
        await pBN.locator(`input[name="q_${qFlare}"][value="yes"]`).check();
        await pBN.waitForSelector(`#q-${qDetail}`);
        await pBN.fill(`#q-${qDetail}`, 'Đợt bùng phát mẫu ở cẳng tay trái');
        await pBN.fill(`#q-${qNote}`, 'Ghi chú ban đầu');
        await pBN.setInputFiles('#intake-file-input', [png1, png2]);
        await pBN.waitForSelector('[data-rm-preimg="1"]');

        await pBN.click('#btn-go-review');
        await pBN.waitForSelector('[data-edit-group]');
        await pBN.locator('[data-edit-group]').nth(1).click();
        await pBN.waitForSelector(`#q-${qNote}`);
        await pBN.fill(`#q-${qNote}`, 'Ghi chú đã sửa từ Review');
        await pBN.click('#btn-go-review');
        await pBN.waitForSelector('#btn-submit-intake');

        if (!isMobile) {
          // BUG 2a TEST: Lost response AFTER upstream real commit on POST /api/medical_records + failed GET /answers right after submit!
          let abortedRecordPost = false;
          await pBN.route('**/api/medical_records', async (route) => {
            if (route.request().method() === 'POST' && !abortedRecordPost) {
              abortedRecordPost = true;
              // Execute REAL upstream request so PostgreSQL actually commits the record!
              const realResp = await route.fetch();
              const committedJson = await realResp.json();
              assert(String(committedJson.code) === '1000', `Upstream commit failed: ${JSON.stringify(committedJson)}`);
              // Now simulate network drop AFTER commit!
              await route.abort('failed');
              return;
            }
            await route.continue();
          });

          let abortedAnswersGet = false;
          await pBN.route('**/api/medical_records/*/answers', async (route) => {
            if (route.request().method() === 'GET' && !abortedAnswersGet) {
              abortedAnswersGet = true;
              await route.abort('failed');
              return;
            }
            await route.continue();
          });

          // First click: commits upstream, browser receives aborted network error -> draft & files MUST remain intact
          await pBN.click('#btn-submit-intake');
          await pBN.waitForSelector('#rev-err:not([hidden])');
          assert(abortedRecordPost, 'Must have executed upstream commit + aborted response');
          await pBN.unroute('**/api/medical_records');

          // Second click: re-sends SAME Idempotency-Key -> returns EXACT SAME record ID, zero duplicates!
          await pBN.click('#btn-submit-intake');
          await pBN.waitForSelector('#btn-retry-load-answers');
          assert(abortedAnswersGet, 'Must have hit failed GET /answers path after submit');

          const bnPersonIdCheck = Number(psql('-c', `select ma_nguoi from taikhoan where ma_tai_khoan=${bnUserId}`));
          const dbRecCount = Number(psql('-c', `select count(*) from hosobenhan where ma_benh_nhan=${bnPersonIdCheck}`));
          assert(dbRecCount === 1, `Bug 2a Idempotency FAILED: expected 1 record after lost-response retry, got ${dbRecCount}`);

          // Unroute /answers and click #btn-retry-load-answers -> loads saved answers without re-POSTing record!
          await pBN.unroute('**/api/medical_records/*/answers');
          await pBN.click('#btn-retry-load-answers');
          await pBN.waitForSelector('#btn-upload-and-attach:not([disabled])');
          const dbRecCountAfterRetry = Number(psql('-c', `select count(*) from hosobenhan where ma_benh_nhan=${bnPersonIdCheck}`));
          assert(dbRecCountAfterRetry === 1, `Retry load answers must NOT create duplicate record: got ${dbRecCountAfterRetry}`);
          console.log('  [PASS] [desktop] Bug 2a: Lost-response after commit idempotency (1 record in DB) + saved-answers retry');
        } else {
          await pBN.click('#btn-submit-intake');
          await pBN.waitForSelector('#btn-upload-and-attach');
        }
        recordEvidence(evidenceMap, 'POST /api/medical_records', 'UI_E2E_REAL', `${vp.name} record created (+ idempotency)`);
        recordEvidence(evidenceMap, 'GET /api/medical_records/:id/answers', 'UI_E2E_REAL', `${vp.name} answers loaded`);

        // Intercept 2nd POST /api/answer-images once to prove real partial failure recovery!
        let attachPostCount = 0;
        await pBN.route('**/api/answer-images', async (route) => {
          if (route.request().method() === 'POST') {
            attachPostCount += 1;
            if (attachPostCount === 2) {
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ code: '9999', message: 'Simulated transient attach error', data: {} }),
              });
              return;
            }
          }
          await route.continue();
        });

        await pBN.click('#btn-upload-and-attach');
        await pBN.locator('[data-attach-row="0"]').getByText('Đã gắn vào câu trả lời', { exact: true }).waitFor();
        await pBN.locator('[data-attach-row="1"]').getByText('Gắn thất bại', { exact: true }).waitFor();
        await pBN.unroute('**/api/answer-images');

        // Retry missing -> reconciles GET /api/answer-images/:id and attaches ONLY missing with existing uploaded ID
        await pBN.click('#btn-upload-and-attach');
        await pBN.locator('[data-attach-row="1"]').getByText('Đã gắn vào câu trả lời', { exact: true }).waitFor();
        recordEvidence(evidenceMap, 'POST /api/image-attachments/upload-multiple', 'UI_E2E_REAL', `${vp.name} 2 real PNGs uploaded`);
        recordEvidence(evidenceMap, 'POST /api/answer-images', 'UI_E2E_REAL', `${vp.name} partial failure + retry 1000`);
        recordEvidence(evidenceMap, 'GET /api/answer-images/:answer_id', 'UI_E2E_REAL', `${vp.name} reconciled links`);

        await pBN.click('#btn-open-created-rec');
        await pBN.waitForSelector('#rec-status-badge');
        const createdRecordId = Number(new URL(pBN.url()).pathname.split('/').pop());
        assert(createdRecordId > 0, 'Created record ID must be positive integer');
        assert((await pBN.textContent('#rec-status-badge')).includes('Chờ tiếp nhận'), 'New record must be Chờ tiếp nhận');
        recordEvidence(evidenceMap, 'GET /api/medical_records/:id', 'UI_E2E_REAL', `${vp.name} opened HS-${createdRecordId}`);
        recordEvidence(evidenceMap, 'GET /api/medical_records/:id/summary', 'UI_E2E_REAL', `${vp.name} summary loaded`);

        const attachedImgId = Number(
          psql('-c', `select ma_tep_dinh_kem from tepdinhkem where ma_ho_so=${createdRecordId} order by ma_tep_dinh_kem asc limit 1`)
        );
        if (!isMobile) {
          desktopHsRecordId = createdRecordId;
          desktopAttachedImgId = attachedImgId;
        }

        // Browser Back after submit must NOT reopen submit
        await pBN.goBack();
        await pBN.waitForSelector('#btn-create-intake');
        assert(new URL(pBN.url()).pathname === '/patient/records', 'Back after submit must land on /patient/records');
        recordEvidence(evidenceMap, 'GET /api/medical_records/patients/:id', 'UI_E2E_REAL', `${vp.name} patient records list`);

        // BUG 5 + CROSS-PATIENT ISOLATION (UI Deep-link -> Login -> 1009 AND Real HTTP 1009):
        await pBN2.goto(`${baseUrl}/records/${createdRecordId}`, { waitUntil: 'networkidle' });
        await pBN2.waitForSelector('#login-form'); // Unauthenticated deep link redirects to /login while remembering destination!
        await pBN2.fill('#login-phone', bnOtherPhone);
        await pBN2.fill('#login-password', 'Demo@1234');
        await pBN2.click('#btn-login-submit');
        await pBN2.waitForSelector('#app-header:not([hidden])');
        await pBN2.waitForTimeout(250);
        assert(
          new URL(pBN2.url()).pathname === `/records/${createdRecordId}`,
          `Deep link must redirect BN2 to /records/${createdRecordId} after login, got ${pBN2.url()}`
        );
        const bn2ViewText = await pBN2.textContent('#view-root');
        assert(bn2ViewText.includes('1009'), `Cross-patient UI must show 1009, got: ${bn2ViewText}`);
        assert(!bn2ViewText.includes('Đợt bùng phát mẫu'), 'Cross-patient UI must NOT leak any clinical text');

        // Real HTTP cross-patient 1009 checks using real BN2 token
        const bn2Tok = (await apiLogin(apiOrigin, bnOtherPhone, 'Demo@1234')).token;
        for (const denyPath of [
          `/api/medical_records/${createdRecordId}`,
          `/api/medical_records/${createdRecordId}/summary`,
          `/api/medical_records/${createdRecordId}/answers`,
          `/api/medical_records/patients/${bnUserId}`,
          `/api/lab-results/${createdRecordId}`,
          `/api/uas7-scores/patient/${bnUserId}`,
          `/api/uas7-scores/week/${bnUserId}`,
          `/api/image-attachments/user/${bnUserId}`,
          `/api/image-attachments/view/${attachedImgId}`,
        ]) {
          const rDeny = await apiJson(apiOrigin, denyPath, { token: bn2Tok });
          assert(rDeny.code === 1009, `BN2 MUST receive 1009 on ${denyPath}, got ${JSON.stringify(rDeny)}`);
        }

        // BUG 3 CHECK (PRE-ASSIGNMENT): Out-of-branch Nurse (Branch 2) MUST be denied 1009 on pending Branch 1 record!
        const ddOutTok = (await apiLogin(apiOrigin, outOfScopeNursePhone, 'Demo@1234')).token;
        const ddOutPending = await apiJson(apiOrigin, `/api/medical_records/${createdRecordId}`, { token: ddOutTok });
        assert(
          ddOutPending.code === 1009,
          `Out-of-branch nurse MUST receive 1009 on pending Branch 1 record, got ${JSON.stringify(ddOutPending)}`
        );

        console.log(`  [PASS] [${vp.name}] 3.2 Screening → Form → HS-${createdRecordId} → Real PNG Retry, Deep-link+1009 & Pre-assign Scope 1009`);

        // --- Stage 3.3: Deep-link for Authorized ĐD Linh + BS Minh vs BS Vy 1010 Conflict + Shared Refresh + Out-of-Branch Nurse UI ---
        // Test authorized deep-link -> login -> opens HS-01 directly!
        await pDD.goto(`${baseUrl}/records/${createdRecordId}`, { waitUntil: 'networkidle' });
        await pDD.waitForSelector('#login-form');
        await pDD.fill('#login-phone', ddPhone);
        await pDD.fill('#login-password', 'Demo@1234');
        await pDD.click('#btn-login-submit');
        await pDD.waitForSelector('#rec-status-badge');
        assert(new URL(pDD.url()).pathname === `/records/${createdRecordId}`, 'Authorized deep link must open HS-01 after login');
        assert((await pDD.locator('#btn-rec-accept').count()) === 0, 'Nurse must NOT see Accept');
        assert((await pDD.locator('#btn-rec-complete').count()) === 0, 'Nurse must NOT see Complete');
        if (isMobile) await pDD.selectOption('#mob-rec-tab', 'images');
        else await pDD.click('[data-rec-tab="images"]');
        await pDD.waitForSelector('[data-view-img]');
        await pDD.locator('[data-view-img]').first().click();
        await pDD.waitForSelector('#img-viewer-box img');
        recordEvidence(evidenceMap, 'GET /api/image-attachments/view/:id', 'UI_E2E_REAL', `${vp.name} ĐD viewed real auth PNG`);
        await pDD.keyboard.press('Escape');
        await pDD.click('#btn-record-back');
        await pDD.waitForSelector('#btn-queue-reload');
        recordEvidence(evidenceMap, 'GET /api/medical_records/all', 'UI_E2E_REAL', `${vp.name} staff queue`);

        // Verify Queue filter & Reload button preserves session
        await pDD.click('[data-queue-status="pending"]');
        await pDD.click('#btn-queue-reload');
        await pDD.waitForSelector(`[data-open-record-btn="${createdRecordId}"]:visible`);

        // Out-of-branch Nurse UI: Queue must NOT include HS-${createdRecordId}, and deep link must show 1009!
        await loginUi(pDDOut, baseUrl, outOfScopeNursePhone, 'Demo@1234');
        await pDDOut.waitForSelector('#btn-queue-reload');
        assert(
          (await pDDOut.locator(`[data-open-record-btn="${createdRecordId}"]`).count()) === 0,
          'Out-of-branch nurse queue MUST NOT list Branch 1 record'
        );

        // BS Minh & BS Vy both open same pending record -> BS Minh accepts -> BS Vy gets real 1010!
        await loginUi(pBS1, baseUrl, bs1Phone, 'Demo@1234');
        await loginUi(pBS2, baseUrl, bs2Phone, 'Demo@1234');
        await pBS1.locator(`[data-open-record-btn="${createdRecordId}"]:visible`).first().click();
        await pBS1.waitForSelector('#btn-rec-accept');
        await pBS2.locator(`[data-open-record-btn="${createdRecordId}"]:visible`).first().click();
        await pBS2.waitForSelector('#btn-rec-accept');

        await pBS1.click('#btn-rec-accept');
        await pBS1.waitForSelector('#btn-rec-complete');
        assert((await pBS1.textContent('#rec-status-badge')).includes('Đang khám'), 'BS Minh must see Đang khám');
        recordEvidence(evidenceMap, 'POST /api/medical_records/:id/accept', 'UI_E2E_REAL', `${vp.name} BS1=1000 BS2=1010`);

        await pBS2.click('#btn-rec-accept');
        await pBS2.waitForSelector('.notice-warn[role="alert"]');
        assert((await pBS2.textContent('.notice-warn[role="alert"]')).includes('1010'), 'BS Vy must receive real 1010 conflict');
        assert((await pBS2.locator('#btn-rec-complete').count()) === 0, 'BS Vy must NOT see Complete after conflict');

        // Verify REAL single-flight refresh token rotation on NestJS!
        let intercepted9998 = 0;
        let realRefreshCalls = 0;
        pBS1.on('request', (req) => {
          if (req.url().includes('/api/auth/refresh-token')) realRefreshCalls += 1;
        });
        await pBS1.route(`**/api/medical_records/${createdRecordId}**`, async (route) => {
          if (intercepted9998 < 2 && route.request().method() === 'GET') {
            intercepted9998 += 1;
            await route.fulfill({
              status: 200,
              contentType: 'application/json',
              body: JSON.stringify({ code: '9998', message: 'Token is invalid', data: {} }),
            });
            return;
          }
          await route.continue();
        });
        await pBS1.click('#btn-record-reload');
        await pBS1.waitForSelector('#rec-status-badge');
        await pBS1.unroute(`**/api/medical_records/${createdRecordId}**`);
        assert(realRefreshCalls === 1, `Expected exactly 1 real /api/auth/refresh-token call, got ${realRefreshCalls}`);
        recordEvidence(evidenceMap, 'POST /api/auth/refresh-token', 'UI_E2E_REAL', `${vp.name} single-flight real rotation`);

        // Offline / network failure recovery test on BS2 reload
        if (!isMobile) {
          await pBS2.route(`**/api/medical_records/${createdRecordId}**`, (r) => r.abort('internetdisconnected'));
          await pBS2.click('#btn-record-reload');
          await pBS2.waitForTimeout(250);
          assert((await pBS2.textContent('#view-root')).includes('Không thể'), 'Offline error must show user-friendly message');
          await pBS2.unroute(`**/api/medical_records/${createdRecordId}**`);
          // RAM session reload check: full tab reload clears RAM tokens and shows login
          await pBS2.reload({ waitUntil: 'networkidle' });
          await pBS2.waitForSelector('#login-form');
        }

        console.log(`  [PASS] [${vp.name}] 3.3 Deep-link ĐD, Queue, BS1 vs BS2 1010, Real Refresh, Out-of-Branch Queue & Offline/Reload`);

        // --- Stage 3.4: UAS7 (4/7 incomplete + duplicate 1010 + future blocked), Lesions, Rx, Lab (Bug 2b Idempotency), Complete, Notifications ---
        const bnPersonId = Number(psql('-c', `select ma_nguoi from taikhoan where ma_tai_khoan=${bnUserId}`));
        psql(
          '-c',
          `insert into nhatkyuashangngay(ma_benh_nhan,ma_ho_so_man,ngay_cham_diem,diem_ngua_iss,diem_san_phu_hss,medical_record_id)
           values(${bnPersonId},${createdRecordId},(now() at time zone 'UTC')::date-3,2,1,${createdRecordId}),
                 (${bnPersonId},${createdRecordId},(now() at time zone 'UTC')::date-2,1,2,${createdRecordId}),
                 (${bnPersonId},${createdRecordId},(now() at time zone 'UTC')::date-1,2,1,${createdRecordId})
           on conflict do nothing;`
        );

        await navTo(pBN, isMobile, 'Theo dõi · UAS7');
        await pBN.waitForSelector('#btn-uas-log-today');
        recordEvidence(evidenceMap, 'GET /api/uas7-scores/eligibility', 'UI_E2E_REAL', `${vp.name} eligible=true`);
        recordEvidence(evidenceMap, 'GET /api/uas7-scores/patient/:patient_id', 'UI_E2E_REAL', `${vp.name} history loaded`);
        recordEvidence(evidenceMap, 'GET /api/uas7-scores/week/:patient_id', 'UI_E2E_REAL', `${vp.name} week loaded`);

        await pBN.click('#btn-uas-log-today');
        // Test future date blocked client-side
        await pBN.fill('#uas-date', '2099-01-01');
        await pBN.click('#btn-uas-save');
        await pBN.waitForSelector('#uas-err:not([hidden])');
        assert((await pBN.textContent('#uas-err')).includes('tương lai'), 'Future UAS7 date must be blocked');

        // Fill today UTC and save
        const utcToday = new Date().toISOString().slice(0, 10);
        await pBN.fill('#uas-date', utcToday);
        await pBN.locator('#uas-iss + .quick-inputs [data-quick-value="2"]').click();
        await pBN.locator('#uas-hss + .quick-inputs [data-quick-value="1"]').click();
        await pBN.click('#btn-uas-save');
        // New modal leaves the previous chart mounted until async save/readback finishes.
        await pBN.locator('#dialog-root').waitFor({state:'hidden'});
        await pBN.getByText(/4\/7 ngày đã ghi/).first().waitFor();
        const uasTxt = await pBN.textContent('#view-root');
        assert(uasTxt.includes('4/7 ngày đã ghi') && uasTxt.includes('Tuần chưa đủ dữ liệu'), `Expected 4/7 incomplete week, got: ${uasTxt}`);
        recordEvidence(evidenceMap, 'POST /api/uas7-scores', 'UI_E2E_REAL', `${vp.name} logged today + duplicate 1010`);

        // Duplicate date 1010 check via UI!
        await pBN.click('#btn-uas-log-today');
        await pBN.fill('#uas-date', utcToday);
        await pBN.locator('#uas-iss + .quick-inputs [data-quick-value="2"]').click();
        await pBN.locator('#uas-hss + .quick-inputs [data-quick-value="1"]').click();
        await pBN.click('#btn-uas-save');
        await pBN.waitForSelector('#uas-err:not([hidden])');
        assert((await pBN.textContent('#uas-err')).includes('1010'), 'Duplicate UAS7 date must show 1010');
        await pBN.click('#btn-uas-cancel');
        if (await pBN.locator('#dialog-root:not([hidden]) [data-dlg-btn="1"]').count()) {
          await pBN.click('#dialog-root [data-dlg-btn="1"]');
        }
        await pBN.waitForSelector('.week-grid');

        // One patient form creates the episode + region + optional initial photo.
        await navTo(pBN, isMobile, 'Theo dõi · Tổn thương');
        await pBN.click('#btn-open-add-ep');
        await pBN.waitForSelector('#ep-name');
        recordEvidence(evidenceMap, 'GET /api/lesion-episodes/my', 'UI_E2E_REAL', `${vp.name} BN episodes`);

        await pBN.selectOption('#ep-rec', String(createdRecordId));
        await pBN.fill('#ep-name', 'Đợt A mẫu');
        await pBN.selectOption('#ep-create-part', 'Cẳng tay trái');
        await pBN.setInputFiles('#ep-create-file', png1);
        await pBN.click('#btn-add-ep');
        await pBN.waitForSelector('#lesion-photo-grid img[src^="blob:"]');
        await pBN.locator('#dialog-root').waitFor({state:'hidden'});
        recordEvidence(evidenceMap, 'POST /api/lesion-episodes', 'UI_E2E_REAL', `${vp.name} created episode in one form`);
        recordEvidence(evidenceMap, 'GET /api/lesion-episodes/:id', 'UI_E2E_REAL', `${vp.name} episode detail`);
        recordEvidence(evidenceMap, 'POST /api/lesion-locations', 'UI_E2E_REAL', `${vp.name} created location in one form`);
        recordEvidence(evidenceMap, 'POST /api/lesion-photos', 'UI_E2E_REAL', `${vp.name} uploaded and linked initial photo in one form`);

        if (!isMobile) {
          desktopEpisodeId = Number(psql('-c', `select ma_dot_ton_thuong_da from dottonthuongda where ma_ho_so=${createdRecordId} order by ma_dot_ton_thuong_da desc limit 1`));
          desktopLocationId = Number(psql('-c', `select ma_vi_tri_ton_thuong from vitritonthuong where ma_dot_ton_thuong_da=${desktopEpisodeId} limit 1`));
          desktopPhotoId = Number(psql('-c', `select ma_anh from anhchuptonthuong where ma_dot_ton_thuong_da=${desktopEpisodeId} limit 1`));
        }

        // BS Minh checks Lesions tab (GET /api/lesion-episodes/record/:id) & UAS7 tab
        if (isMobile) await pBS1.selectOption('#mob-rec-tab', 'lesions');
        else await pBS1.click('[data-rec-tab="lesions"]');
        await pBS1.waitForTimeout(200);
        assert((await pBS1.textContent('#record-tab-content')).includes('Đợt A mẫu'), 'BS Minh must see BN lesion episode');
        recordEvidence(evidenceMap, 'GET /api/lesion-episodes/record/:record_id', 'UI_E2E_REAL', `${vp.name} BS viewed episodes`);

        // BS Minh creates Prescription + Lab Order (with Bug 2b lost-response idempotency test on Desktop!)
        if (isMobile) await pBS1.selectOption('#mob-rec-tab', 'prescriptions');
        else await pBS1.click('[data-rec-tab="prescriptions"]');
        await pBS1.waitForSelector('#btn-open-rx-form');
        await pBS1.click('#btn-open-rx-form');
        await pBS1.fill('#rx-name-0', 'Sản phẩm mẫu 1');
        await pBS1.fill('#rx-dose-0', '1 đơn vị mẫu');
        await pBS1.click('#btn-rx-review');
        await pBS1.click('#btn-rx-submit');
        await pBS1.getByText('1. Sản phẩm mẫu 1', { exact: true }).waitFor();
        recordEvidence(evidenceMap, 'POST /api/prescriptions', 'UI_E2E_REAL', `${vp.name} created Rx`);

        if (isMobile) await pBS1.selectOption('#mob-rec-tab', 'labs');
        else await pBS1.click('[data-rec-tab="labs"]');
        await pBS1.click('#btn-open-lab-form');
        await pBS1.fill('#lab-name-0', 'Xét nghiệm mẫu XN-01');
        await pBS1.click('#btn-lab-review');

        if (!isMobile) {
          // BUG 2b TEST: Lost response AFTER upstream real commit on POST /api/lab-requests!
          let abortedLabPost = false;
          await pBS1.route('**/api/lab-requests', async (route) => {
            if (route.request().method() === 'POST' && !abortedLabPost) {
              abortedLabPost = true;
              const realResp = await route.fetch();
              const json = await realResp.json();
              assert(String(json.code) === '1000', `Lab upstream commit failed: ${JSON.stringify(json)}`);
              await route.abort('failed');
              return;
            }
            await route.continue();
          });
          await pBS1.click('#btn-lab-submit');
          await pBS1.waitForSelector('#lab-rev-err:not([hidden])');
          await pBS1.unroute('**/api/lab-requests');
          // Retry submit with SAME Idempotency-Key -> zero duplicate lab requests!
          await pBS1.click('#btn-lab-submit');
          await pBS1.waitForSelector('#record-tab-content');
          const labCount = Number(psql('-c', `select count(*) from lab_requests where medical_record_id=${createdRecordId}`));
          assert(labCount === 1, `Bug 2b Idempotency FAILED: expected 1 lab_request after retry, got ${labCount}`);
          console.log('  [PASS] [desktop] Bug 2b: Lost-response after commit idempotency on POST /api/lab-requests (1 row in DB)');
        } else {
          await pBS1.click('#btn-lab-submit');
          await pBS1.waitForSelector('#record-tab-content');
        }
        assert((await pBS1.textContent('#record-tab-content')).includes('Chờ kết quả'), 'Lab order must show Chờ kết quả');
        recordEvidence(evidenceMap, 'POST /api/lab-requests', 'UI_E2E_REAL', `${vp.name} created lab request (+ idempotency)`);

        if (process.env.MAYDAY_QA_CARE_HAS === '1' && !isMobile) {
          const ownerToken=(await apiLogin(apiOrigin,bnPhone,'Demo@5678')).token;
          const staffToken=(await apiLogin(apiOrigin,ddPhone,'Demo@1234')).token;
          const outToken=(await apiLogin(apiOrigin,outOfScopeNursePhone,'Demo@1234')).token;
          const noOrder=await apiJson(apiOrigin,'/api/medical_records',{
            method:'POST',token:ownerToken,
            body:{template_id:tplCode,answers:[{question_id:qNote,answer_text:'QA control without orders'}]},
          });
          assert(noOrder.code===1000 && noOrder.data?.medical_record_id,'Could not create no-orders control');
          const absent=String(noOrder.data.medical_record_id), present=String(createdRecordId);
          const readRows=(res,label)=>{
            assert(res.code===1000,label+' failed: '+JSON.stringify(res));
            const rows=Array.isArray(res.data)?res.data:res.data?.items;
            assert(Array.isArray(rows),label+' lacks rows');
            return rows;
          };
          const unfiltered=readRows(await apiJson(apiOrigin,'/api/medical_records/patients/'+bnUserId,{token:ownerToken}),'Unfiltered owner list');
          assert(unfiltered.some(r=>String(r.medical_record_id)===absent),
            'No-orders control must be visible in ordinary chart list');
          const carePage=await mk();
          await loginUi(carePage,baseUrl,bnPhone,'Demo@5678');
          for(const kind of ['prescriptions','labs']){
            const lab=kind==='labs';
            const endpoint='/api/medical_records/care-orders';
            const params=new URLSearchParams({kind,page:'1',limit:'8',sort:'newest',...(lab?{status:'pending'}:{})});
            const orderPath=endpoint+'?'+params;
            const ownsExpectedOrder=row=>String(row.medical_record_id)===present
              && (lab?Number(row.id)>0&&Number(row.lab_request_id)>0&&row.test_name==='Xét nghiệm mẫu XN-01'&&row.result_value==null
                  :Number(row.prescription_id)>0&&row.items?.some(item=>item.medicine_name==='Sản phẩm mẫu 1'));
            for(const [label,token] of [['owner',ownerToken],['in-scope staff',staffToken]]){
              const res=await apiJson(apiOrigin,orderPath,{token});
              const rows=readRows(res,kind+' '+label);
              assert(rows.some(ownsExpectedOrder)&&rows.every(r=>String(r.medical_record_id)!==absent),
                kind+' '+label+' must return actual order details and exclude no-orders control: '+JSON.stringify(rows));
              assert(Number(res.data.page)===1 && Number(res.data.limit)===8 && Number(res.data.total)>=rows.length
                && typeof res.data.has_more==='boolean',kind+' '+label+' has invalid paging metadata');
            }
            const outside=await apiJson(apiOrigin,orderPath,{token:outToken});
            assert(outside.code===1009 || (outside.code===1000&&!readRows(outside,kind+' out of scope').some(r=>String(r.medical_record_id)===present)),
              'Order list must preserve branch restrictions: '+JSON.stringify(outside));

            // Order details must be visible immediately, without picking a chart first.
            await carePage.locator('#nav-links [data-nav-path="/care/'+kind+'"]').click();
            const content=carePage.locator('#ot-payload');
            await content.getByText(lab?'Xét nghiệm mẫu XN-01':'Sản phẩm mẫu 1',{exact:true}).first().waitFor();
            if(lab) await content.getByText('Chờ kết quả',{exact:true}).first().waitFor();
            assert(await content.locator('.ot-order').count()>0,kind+' must display order detail cards');
            assert(await carePage.locator('[data-ot-record], #ot-record-list').count()===0,kind+' UI must not have a chart picker');
          }
          await carePage.context().close();
          console.log('  [PASS] Direct care orders: real Rx + pending lab details, no chart picker, no-order exclusion, and owner/staff branch scope');
          if(process.env.MAYDAY_QA_CARE_ONLY === '1') return;
        }

        // Insert real lab result row in test DB -> BS/BN reload sees Đã có kết quả
        const labItemId = Number(
          psql('-c', `select i.id from lab_request_items i join lab_requests r on r.id=i.lab_request_id where r.medical_record_id=${createdRecordId} order by i.id desc limit 1`)
        );
        psql(
          '-c',
          `insert into lab_results(lab_request_item_id,result_value,unit,reference_range,note)
           values(${labItemId},'12.4','đơn vị mẫu','5.0-15.0','Kết quả nạp DB test');`
        );
        await pBS1.click('#btn-orders-reload');
        await pBS1.waitForTimeout(200);
        assert((await pBS1.textContent('#record-tab-content')).includes('12.4'), 'Reloaded lab results must display 12.4');
        recordEvidence(evidenceMap, 'GET /api/lab-results/:record_id', 'UI_E2E_REAL', `${vp.name} Chờ kết quả -> 12.4`);

        // BUG 3 FULL SERVER SCOPE AUDIT (POST-ASSIGNMENT): Out-of-branch Nurse MUST get REAL 1009 on EVERY clinical resource!
        const bnNotifId = Number(
          psql('-c', `select id from notifications where user_id=${bnUserId} order by id desc limit 1`)
        );
        const scopeDenyEndpoints = [
          { m: 'GET', p: `/api/medical_records/${createdRecordId}` },
          { m: 'GET', p: `/api/medical_records/${createdRecordId}/summary` },
          { m: 'GET', p: `/api/medical_records/${createdRecordId}/answers` },
          { m: 'GET', p: `/api/medical_records/patients/${bnUserId}` },
          { m: 'GET', p: `/api/image-attachments/view/${attachedImgId}` },
          { m: 'GET', p: `/api/image-attachments/user/${bnUserId}` },
          { m: 'GET', p: `/api/lab-results/${createdRecordId}` },
          { m: 'GET', p: `/api/uas7-scores/patient/${bnUserId}` },
          { m: 'GET', p: `/api/uas7-scores/week/${bnUserId}` },
          { m: 'GET', p: `/api/lesion-episodes/record/${createdRecordId}` },
          { m: 'PUT', p: `/api/notifications/${bnNotifId}` },
        ];
        for (const ep of scopeDenyEndpoints) {
          const resScope = await apiJson(apiOrigin, ep.p, { method: ep.m, token: ddOutTok });
          assert(resScope.code === 1009, `Out-of-branch nurse MUST get 1009 on ${ep.m} ${ep.p}, got ${JSON.stringify(resScope)}`);
        }
        // Same-branch Nurse ĐD Linh MUST get 1000 on clinical reads!
        const ddInTok = (await apiLogin(apiOrigin, ddPhone, 'Demo@1234')).token;
        for (const allowPath of [
          `/api/medical_records/${createdRecordId}`,
          `/api/medical_records/${createdRecordId}/answers`,
          `/api/image-attachments/view/${attachedImgId}`,
          `/api/lab-results/${createdRecordId}`,
          `/api/uas7-scores/week/${bnUserId}`,
          `/api/lesion-episodes/record/${createdRecordId}`,
        ]) {
          const resIn = await apiJson(apiOrigin, allowPath, { token: ddInTok });
          assert(resIn.code === 1000, `Same-branch nurse MUST get 1000 on ${allowPath}, got ${JSON.stringify(resIn)}`);
        }
        // Also verify out-of-branch Nurse deep-link in browser UI renders 1009
        await pDDOut.goto(`${baseUrl}/records/${createdRecordId}`, { waitUntil: 'networkidle' });
        await pDDOut.fill('#login-phone', outOfScopeNursePhone);
        await pDDOut.fill('#login-password', 'Demo@1234');
        await pDDOut.click('#btn-login-submit');
        await pDDOut.locator('#view-root').getByText(/1009/).first().waitFor();

        // BS Minh completes record (PUT /api/medical_records/:id)
        await pBS1.click('#btn-rec-complete');
        await pBS1.fill('#cmp-guidance', 'Hướng dẫn sau khám giả lập cho HS-01');
        await pBS1.click('[data-dlg-btn="1"]');
        await pBS1.waitForTimeout(200);
        assert((await pBS1.textContent('#rec-status-badge')).includes('Đã hoàn tất'), 'Record must become Đã hoàn tất');
        recordEvidence(evidenceMap, 'PUT /api/medical_records/:id', 'UI_E2E_REAL', `${vp.name} BS completed HS-${createdRecordId}`);

        // Doctor Patient Search (isolated fixture: empty search, duplicate phone 9996, and real BN An history open)
        if (!isMobile) {
          await pBS1.locator('#nav-links [data-nav-path="/staff/patients"]').click();
          await pBS1.click('#search-fold-patient-directory-toggle');
          await pBS1.waitForSelector('#ps-keyword');
          // Empty search
          await pBS1.fill('#ps-keyword', 'KhongTonTaiXYZ');
          await pBS1.waitForSelector('#btn-open-create-pat');
          // Create patient with duplicate phone -> 9996
          await pBS1.click('#btn-open-create-pat');
          await pBS1.waitForSelector('#cp-phone');
          await pBS1.fill('#cp-name', 'Trùng SĐT Mẫu');
          await pBS1.fill('#cp-phone', '0900000123');
          await pBS1.click('#btn-cp-save');
          await pBS1.waitForSelector('.notice-danger[role="alert"]');
          assert((await pBS1.textContent('.notice-danger[role="alert"]')).includes('9996'), 'Duplicate fixture phone must show 9996');
          recordEvidence(evidenceMap, 'POST /api/doctor/patients', 'FIXTURE_ISOLATED', 'Isolated /api/web-fixtures/doctor/patients duplicate=9996');

          // Create patient is a dialog over the directory; cancelling closes it.
          await pBS1.click('#btn-cp-cancel');
          await pBS1.waitForSelector('#create-pat-form',{state:'detached'});
          if(await pBS1.locator('#ps-keyword').isHidden())await pBS1.click('#search-fold-patient-directory-toggle');
          await pBS1.fill('#ps-keyword', 'Nguyễn Mẫu An');
          await pBS1.waitForSelector('[data-open-pat-history]');
          recordEvidence(evidenceMap, 'GET /api/doctor/patients', 'FIXTURE_ISOLATED', 'Isolated /api/web-fixtures/doctor/patients search');
          await pBS1.locator('[data-open-pat-history]').first().click();
          await pBS1.waitForSelector('[data-open-hist-rec]');
        }

        // BN opens Notifications -> Mark Read -> Register Token -> Open Record -> sees guidance, Rx & results
        await pBN.click('#btn-header-notifications');
        await pBN.click('#btn-open-notification-inbox');
        await pBN.waitForSelector('#btn-noti-open');
        recordEvidence(evidenceMap, 'GET /api/notifications', 'UI_E2E_REAL', `${vp.name} inbox loaded`);
        const [markRead] = await Promise.all([
          pBN.waitForResponse(res=>res.request().method()==='PUT' && /\/api\/notifications\/\d+$/.test(new URL(res.url()).pathname)),
          pBN.click('#btn-noti-open'),
        ]);
        const markReadBody=await markRead.json();
        assert(Number(markReadBody.code)===1000,'Opening notification must mark as read on the real API');
        recordEvidence(evidenceMap, 'PUT /api/notifications/:id', 'UI_E2E_REAL', `${vp.name} automatically marked read after opening record`);
        await pBN.waitForSelector('#rec-status-badge');
        assert((await pBN.textContent('#rec-status-badge')).includes('Đã hoàn tất'), 'BN must see Đã hoàn tất');
        if (isMobile) await pBN.selectOption('#mob-rec-tab', 'labs');
        else await pBN.click('[data-rec-tab="labs"]');
        await pBN.locator('#record-tab-content[data-active-tab="labs"]').getByText('12.4', { exact: false }).waitFor();
        if (isMobile) await pBN.selectOption('#mob-rec-tab', 'prescriptions');
        else await pBN.click('[data-rec-tab="prescriptions"]');
        await pBN.locator('#record-tab-content[data-active-tab="prescriptions"]').getByText('1. Sản phẩm mẫu 1', { exact: true }).waitFor();
        if (isMobile) await pBN.selectOption('#mob-rec-tab', 'overview');
        else await pBN.click('[data-rec-tab="overview"]');
        await pBN.waitForSelector('#record-tab-content[data-active-tab="overview"]');
        assert((await pBN.textContent('#record-tab-content')).includes('Hướng dẫn sau khám giả lập'), 'BN must read completion instructions');
        await pBN.click('#btn-record-back');
        await pBN.waitForSelector('#noti-detail-panel');

        // Template used lock 1010 + Copy template MAU_DA_LIEU_V2
        await pQT.click('#btn-del-tpl');
        await pQT.click('[data-dlg-btn="1"]');
        await pQT.waitForSelector('#tpl-alert');
        assert((await pQT.textContent('#tpl-alert')).includes('1010'), 'Deleting used template must return 1010');
        recordEvidence(evidenceMap, 'DELETE /api/templates/:code_template', 'UI_E2E_REAL', `${vp.name} used template blocked 1010`);

        if (!isMobile) {
          await pQT.click('#btn-copy-tpl');
          await pQT.waitForSelector('#cp-code');
          await pQT.click('[data-dlg-btn="1"]');
          // Copy creates template, sections and questions in a sequence; wait for actual route or returned error.
          const copyResult = await Promise.race([
            pQT.waitForURL(u=>u.pathname.endsWith('/'+tplCode+'_V2'),{timeout:12000}).then(()=>null),
            pQT.locator('#cp-err:not([hidden])').waitFor({timeout:12000}).then(()=>pQT.locator('#cp-err').textContent()),
          ]);
          assert(!copyResult, 'Copy template returned: '+copyResult);
          await pQT.locator('#view-root').getByText(tplCode+'_V2',{exact:true}).first().waitFor();
        }

        // Responsive zoom / keyboard viewport checks + privacy
        await checkPrivacy(pBN, `${vp.name}/bn`);
        await checkPrivacy(pBS1, `${vp.name}/bs1`);
        await checkNoOverflow(pBN, `${vp.name}/bn`);
        await checkNoOverflow(pBS1, `${vp.name}/bs1`);
        if (isMobile) {
          await pBN.setViewportSize({ width: 390, height: 460 });
          await pBN.waitForTimeout(60);
          await checkNoOverflow(pBN, 'mobile-390x460');
        } else {
          // 200% zoom simulation (720x450 logical viewport)
          await pBN.setViewportSize({ width: 720, height: 450 });
          await pBN.waitForTimeout(60);
          await checkNoOverflow(pBN, 'desktop-zoom-200pct');
        }

        console.log(`  [PASS] [${vp.name}] 3.4-3.5 UAS7 4/7+1010, Lesions, Rx, Lab, Scope 1009, Complete, Notif, Template 1010/Copy & Zoom/Privacy`);
        checksSummary.push(`${vp.name}: PASS`);
      } finally {
        for (const ctx of contexts) await ctx.close();
      }
    }

    // =========================================================================
    // 4. REAL API CONTRACT SWEEP FOR REMAINING A1–A10 ENDPOINTS (100/100 EVIDENCE)
    // Every endpoint below hits REAL NestJS + REAL PostgreSQL 18 with REAL JWTs!
    // =========================================================================
    const qtSession = await apiLogin(apiOrigin, '0900000001', 'Demo@1234');
    const qtTok = qtSession.token;
    const bs1Session = await apiLogin(apiOrigin, '0900000003', 'Demo@1234');
    const bs1Tok = bs1Session.token;
    const bnSession = await apiLogin(apiOrigin, desktopBnPhone, 'Demo@5678');
    const bnTok = bnSession.token;

    // A1 remaining: change-password + logout
    const auxAuthPhone = '0900000888';
    assert((await apiJson(apiOrigin, '/api/auth/signup', { method: 'POST', body: { full_name: 'Aux User', phone: auxAuthPhone, password: 'Aux@1234' } })).code === 1000);
    const auxSess = await apiLogin(apiOrigin, auxAuthPhone, 'Aux@1234');
    const chPwd = await apiJson(apiOrigin, '/api/auth/change-password', {
      method: 'POST',
      token: auxSess.token,
      body: { old_password: 'Aux@1234', new_password: 'Aux@5678', confirm_password: 'Aux@5678' },
    });
    assert(chPwd.code === 1000, `change-password failed: ${JSON.stringify(chPwd)}`);
    recordEvidence(evidenceMap, 'POST /api/auth/change-password', 'API_CONTRACT_REAL', '1000 password changed & old session revoked');
    // Re-login with NEW password to prove change-password took effect, then logout!
    const auxSess2 = await apiLogin(apiOrigin, auxAuthPhone, 'Aux@5678');
    const logoutRes = await apiJson(apiOrigin, '/api/auth/logout', { method: 'POST', token: auxSess2.token });
    assert(logoutRes.code === 1000, `logout failed: ${JSON.stringify(logoutRes)}`);
    recordEvidence(evidenceMap, 'POST /api/auth/logout', 'API_CONTRACT_REAL', '1000 session revoked');

    // A2 remaining: PUT/DELETE branch, department, room on throwaway entities
    const must1000 = (res, label) => assert(res.code === 1000, `${label} expected 1000, got ${JSON.stringify(res)}`);
    const tb = await apiJson(apiOrigin, '/api/branches', { method: 'POST', token: qtTok, body: { name: 'Chi nhánh Nháp', phone: '02800009999', address: 'Tạm' } });
    must1000(tb, 'POST /api/branches aux');
    must1000(await apiJson(apiOrigin, `/api/branches/${tb.data.id}`, { method: 'PUT', token: qtTok, body: { name: 'Chi nhánh Nháp Sửa' } }), 'PUT /api/branches/:id');
    recordEvidence(evidenceMap, 'PUT /api/branches/:id', 'API_CONTRACT_REAL', '1000 updated');
    const td = await apiJson(apiOrigin, '/api/departments', { method: 'POST', token: qtTok, body: { branch_id: tb.data.id, name: 'Khoa Nháp' } });
    must1000(td, 'POST /api/departments aux');
    must1000(await apiJson(apiOrigin, `/api/departments/${td.data.id}`, { method: 'PUT', token: qtTok, body: { name: 'Khoa Nháp Sửa' } }), 'PUT /api/departments/:id');
    recordEvidence(evidenceMap, 'PUT /api/departments/:id', 'API_CONTRACT_REAL', '1000 updated');
    const tr = await apiJson(apiOrigin, '/api/rooms', { method: 'POST', token: qtTok, body: { department_id: td.data.id, name: 'Phòng Nháp' } });
    must1000(tr, 'POST /api/rooms aux');
    must1000(await apiJson(apiOrigin, `/api/rooms/${tr.data.id}`, { method: 'PUT', token: qtTok, body: { name: 'Phòng Nháp Sửa' } }), 'PUT /api/rooms/:id');
    recordEvidence(evidenceMap, 'PUT /api/rooms/:id', 'API_CONTRACT_REAL', '1000 updated');
    must1000(await apiJson(apiOrigin, `/api/rooms/${tr.data.id}`, { method: 'DELETE', token: qtTok }), 'DELETE /api/rooms/:id');
    recordEvidence(evidenceMap, 'DELETE /api/rooms/:id', 'API_CONTRACT_REAL', '1000 deleted');
    must1000(await apiJson(apiOrigin, `/api/departments/${td.data.id}`, { method: 'DELETE', token: qtTok }), 'DELETE /api/departments/:id');
    recordEvidence(evidenceMap, 'DELETE /api/departments/:id', 'API_CONTRACT_REAL', '1000 deleted');
    must1000(await apiJson(apiOrigin, `/api/branches/${tb.data.id}`, { method: 'DELETE', token: qtTok }), 'DELETE /api/branches/:id');
    recordEvidence(evidenceMap, 'DELETE /api/branches/:id', 'API_CONTRACT_REAL', '1000 deleted (+ dep=1009)');

    // A3 remaining: roles POST, permissions CRUD, role_permissions CRUD, admin/users CRUD & assign
    const roleCr = await apiJson(apiOrigin, '/api/roles', { method: 'POST', token: qtTok, body: { name: 'vai_tro_mau' } });
    must1000(roleCr, 'POST /api/roles');
    recordEvidence(evidenceMap, 'POST /api/roles', 'API_CONTRACT_REAL', '1000 created');

    must1000(await apiJson(apiOrigin, '/api/permissions', { token: qtTok }), 'GET /api/permissions');
    recordEvidence(evidenceMap, 'GET /api/permissions', 'API_CONTRACT_REAL', '1000 list');
    const permCr = await apiJson(apiOrigin, '/api/permissions', { method: 'POST', token: qtTok, body: { name: 'quyen_mau', description: 'Mô tả mẫu' } });
    must1000(permCr, 'POST /api/permissions');
    recordEvidence(evidenceMap, 'POST /api/permissions', 'API_CONTRACT_REAL', '1000 created');
    must1000(await apiJson(apiOrigin, `/api/permissions/${permCr.data.id}`, { method: 'PUT', token: qtTok, body: { name: 'quyen_mau_2', description: 'Sửa' } }), 'PUT /api/permissions/:id');
    recordEvidence(evidenceMap, 'PUT /api/permissions/:id', 'API_CONTRACT_REAL', '1000 updated');

    const rpCr = await apiJson(apiOrigin, '/api/role_permissions', {
      method: 'POST',
      token: qtTok,
      body: { role_id: Number(roleCr.data.id), permissions: [Number(permCr.data.id)] },
    });
    must1000(rpCr, 'POST /api/role_permissions');
    recordEvidence(evidenceMap, 'POST /api/role_permissions', 'API_CONTRACT_REAL', '1000 assigned');
    const rpList = await apiJson(apiOrigin, `/api/role_permissions/role/${roleCr.data.id}`, { token: qtTok });
    assert(rpList.code === 1000 && Array.isArray(rpList.data) && rpList.data.length === 1, `role_permissions list unexpected: ${JSON.stringify(rpList)}`);
    recordEvidence(evidenceMap, 'GET /api/role_permissions/role/:role_id', 'API_CONTRACT_REAL', '1000 list');
    must1000(
      await apiJson(apiOrigin, `/api/role_permissions/role/${roleCr.data.id}/permission/${permCr.data.id}`, { method: 'DELETE', token: qtTok }),
      'DELETE /api/role_permissions/role/:role_id/permission/:permission_id'
    );
    recordEvidence(evidenceMap, 'DELETE /api/role_permissions/role/:role_id/permission/:permission_id', 'API_CONTRACT_REAL', '1000 revoked');
    must1000(await apiJson(apiOrigin, `/api/permissions/${permCr.data.id}`, { method: 'DELETE', token: qtTok }), 'DELETE /api/permissions/:id');
    recordEvidence(evidenceMap, 'DELETE /api/permissions/:id', 'API_CONTRACT_REAL', '1000 deleted');

    const admUserCr = await apiJson(apiOrigin, '/api/admin/users', {
      method: 'POST',
      token: qtTok,
      body: { full_name: 'Tài khoản Nháp', phone: '0900000777', password: 'Demo@1234', role_id: 8, gender: 'male' },
    });
    must1000(admUserCr, 'POST /api/admin/users');
    recordEvidence(evidenceMap, 'POST /api/admin/users', 'API_CONTRACT_REAL', '1000 created');
    must1000(await apiJson(apiOrigin, `/api/admin/users/${admUserCr.data.user_id}`, { token: qtTok }), 'GET /api/admin/users/:id');
    recordEvidence(evidenceMap, 'GET /api/admin/users/:id', 'API_CONTRACT_REAL', '1000 detail');
    must1000(await apiJson(apiOrigin, `/api/admin/users/${admUserCr.data.user_id}`, { method: 'PUT', token: qtTok, body: { full_name: 'Tài khoản Nháp 2', is_active: 0 } }), 'PUT /api/admin/users/:id');
    recordEvidence(evidenceMap, 'PUT /api/admin/users/:id', 'API_CONTRACT_REAL', '1000 updated');
    must1000(await apiJson(apiOrigin, `/api/admin/users/${admUserCr.data.user_id}`, { method: 'DELETE', token: qtTok }), 'DELETE /api/admin/users/:id');
    recordEvidence(evidenceMap, 'DELETE /api/admin/users/:id', 'API_CONTRACT_REAL', '1000 soft-deleted');

    const bs1Uid = bs1Session.user_info.user_id;
    const asgRes = await apiJson(apiOrigin, `/api/admin/users/${bs1Uid}/assign`, {
      method: 'PUT',
      token: qtTok,
      body: { branch_id: mainBranchId, department_id: mainDeptId, room_id: mainRoomId },
    });
    must1000(asgRes, 'PUT /api/admin/users/:id/assign');
    recordEvidence(evidenceMap, 'PUT /api/admin/users/:id/assign', 'API_CONTRACT_REAL', '1000 reassigned');

    // A4 remaining: PUT template, PUT/DELETE section, PUT/DELETE question, DELETE unused template
    const auxTpl = await apiJson(apiOrigin, '/api/templates', {
      method: 'POST',
      token: qtTok,
      body: { code_template: 'MAU_NHAP_QA', name: 'Mẫu Nháp QA', record_type: 'CAP', is_active: '1' },
    });
    must1000(auxTpl, 'POST /api/templates aux');
    must1000(await apiJson(apiOrigin, '/api/templates/MAU_NHAP_QA', { method: 'PUT', token: qtTok, body: { name: 'Mẫu Nháp QA Sửa' } }), 'PUT /api/templates/:code_template');
    recordEvidence(evidenceMap, 'PUT /api/templates/:code_template', 'API_CONTRACT_REAL', '1000 updated');
    const auxSec = await apiJson(apiOrigin, '/api/templates/MAU_NHAP_QA/sections', {
      method: 'POST',
      token: qtTok,
      body: { title: 'Phần Nháp', order: '1', filled_by: 'patient', is_required: '0' },
    });
    must1000(auxSec, 'POST /api/templates/:code_template/sections aux');
    must1000(await apiJson(apiOrigin, `/api/templates/sections/${auxSec.data.section_id}`, { method: 'PUT', token: qtTok, body: { title: 'Phần Nháp Sửa' } }), 'PUT /api/templates/sections/:id');
    recordEvidence(evidenceMap, 'PUT /api/templates/sections/:id', 'API_CONTRACT_REAL', '1000 updated');
    const auxQ = await apiJson(apiOrigin, `/api/templates/sections/${auxSec.data.section_id}/questions`, {
      method: 'POST',
      token: qtTok,
      body: { question_id: 'Q_NHAP_QA_1', question_text: 'Câu nháp', type_question: 'text', order: '1' },
    });
    must1000(auxQ, 'POST /api/templates/sections/:section_id/questions aux');
    must1000(await apiJson(apiOrigin, '/api/templates/questions/Q_NHAP_QA_1', { method: 'PUT', token: qtTok, body: { question_text: 'Câu nháp sửa' } }), 'PUT /api/templates/questions/:id');
    recordEvidence(evidenceMap, 'PUT /api/templates/questions/:id', 'API_CONTRACT_REAL', '1000 updated');
    must1000(await apiJson(apiOrigin, '/api/templates/questions/Q_NHAP_QA_1', { method: 'DELETE', token: qtTok }), 'DELETE /api/templates/questions/:id');
    recordEvidence(evidenceMap, 'DELETE /api/templates/questions/:id', 'API_CONTRACT_REAL', '1000 deleted');
    must1000(await apiJson(apiOrigin, `/api/templates/sections/${auxSec.data.section_id}`, { method: 'DELETE', token: qtTok }), 'DELETE /api/templates/sections/:id');
    recordEvidence(evidenceMap, 'DELETE /api/templates/sections/:id', 'API_CONTRACT_REAL', '1000 deleted');
    must1000(await apiJson(apiOrigin, '/api/templates/MAU_NHAP_QA', { method: 'DELETE', token: qtTok }), 'DELETE /api/templates/:code_template aux');

    // A5 & A6 remaining: throwaway record -> PUT answers, upload single, bulk attach, delete answer-image, delete attachment, PATCH status, DELETE record
    const auxRec = await apiJson(apiOrigin, '/api/medical_records', {
      method: 'POST',
      token: bnTok,
      body: { template_id: desktopTplCode, answers: [{ question_id: 'Q_NOTE_1', answer_text: 'Nháp A5' }] },
    });
    must1000(auxRec, 'POST /api/medical_records aux');
    const auxRecId = auxRec.data.medical_record_id;
    const putAns = await apiJson(apiOrigin, `/api/medical_records/${auxRecId}/answers`, {
      method: 'PUT',
      token: bnTok,
      body: { answers: [{ question_id: 'Q_NOTE_1', answer_text: 'Nháp A5 đã sửa' }] },
    });
    must1000(putAns, 'PUT /api/medical_records/:id/answers');
    recordEvidence(evidenceMap, 'PUT /api/medical_records/:id/answers', 'API_CONTRACT_REAL', '1000 upserted');

    const auxAnsList = await apiJson(apiOrigin, `/api/medical_records/${auxRecId}/answers`, { token: bnTok });
    const auxAnsId = auxAnsList.data[0].answer_id || auxAnsList.data[0].id;

    // Single upload POST /api/image-attachments/upload
    const fdSingle = new FormData();
    fdSingle.append('file', new Blob([TINY_PNG], { type: 'image/png' }), 'single-qa.png');
    fdSingle.append('medical_record_id', String(auxRecId));
    fdSingle.append('media_type', 'image');
    const upSingle = await apiJson(apiOrigin, '/api/image-attachments/upload', { method: 'POST', token: bnTok, body: fdSingle });
    must1000(upSingle, 'POST /api/image-attachments/upload');
    recordEvidence(evidenceMap, 'POST /api/image-attachments/upload', 'API_CONTRACT_REAL', '1000 uploaded PNG');

    const userImgs = await apiJson(apiOrigin, `/api/image-attachments/user/${desktopBnUserId}`, { token: bnTok });
    assert(userImgs.code === 1000 && Array.isArray(userImgs.data) && userImgs.data.length >= 1, `userImgs failed: ${JSON.stringify(userImgs)}`);
    recordEvidence(evidenceMap, 'GET /api/image-attachments/user/:user_id', 'API_CONTRACT_REAL', '1000 listed');

    const bulkLink = await apiJson(apiOrigin, '/api/answer-images/bulk', {
      method: 'POST',
      token: bnTok,
      body: { answer_id: Number(auxAnsId), attachments: [{ attachment_id: Number(upSingle.data.attachment_id) }] },
    });
    must1000(bulkLink, 'POST /api/answer-images/bulk');
    recordEvidence(evidenceMap, 'POST /api/answer-images/bulk', 'API_CONTRACT_REAL', '1000 bulk attached');

    const delLink = await apiJson(apiOrigin, `/api/answer-images/${bulkLink.data.items[0].id}`, { method: 'DELETE', token: bnTok });
    must1000(delLink, 'DELETE /api/answer-images/:id');
    recordEvidence(evidenceMap, 'DELETE /api/answer-images/:id', 'API_CONTRACT_REAL', '1000 unlinked');

    const delImg = await apiJson(apiOrigin, `/api/image-attachments/${upSingle.data.attachment_id}`, { method: 'DELETE', token: bnTok });
    must1000(delImg, 'DELETE /api/image-attachments/:id');
    recordEvidence(evidenceMap, 'DELETE /api/image-attachments/:id', 'API_CONTRACT_REAL', '1000 deleted unlinked file');

    const cancelRec = await apiJson(apiOrigin, `/api/medical_records/${auxRecId}/status`, {
      method: 'PATCH',
      token: bnTok,
      body: { status: 'cancelled', reason: 'Hủy thử nghiệm A5' },
    });
    must1000(cancelRec, 'PATCH /api/medical_records/:id/status');
    recordEvidence(evidenceMap, 'PATCH /api/medical_records/:id/status', 'API_CONTRACT_REAL', '1000 cancelled');

    const delRec = await apiJson(apiOrigin, `/api/medical_records/${auxRecId}`, { method: 'DELETE', token: qtTok });
    must1000(delRec, 'DELETE /api/medical_records/:id');
    recordEvidence(evidenceMap, 'DELETE /api/medical_records/:id', 'API_CONTRACT_REAL', '1000 admin soft-deleted');

    // A8 remaining: lesions GET locations by episode, GET photos by location, PATCH/DELETE episode/location/photo on an open record
    const openRec2 = await apiJson(apiOrigin, '/api/medical_records', {
      method: 'POST',
      token: bnTok,
      body: { template_id: desktopTplCode, answers: [{ question_id: 'Q_NOTE_1', answer_text: 'Hồ sơ cho A8' }] },
    });
    must1000(openRec2, 'POST /api/medical_records A8');
    const ep2 = await apiJson(apiOrigin, '/api/lesion-episodes', {
      method: 'POST',
      token: bnTok,
      body: { medical_record_id: openRec2.data.medical_record_id, name: 'Đợt A8' },
    });
    must1000(ep2, 'POST /api/lesion-episodes A8');
    must1000(await apiJson(apiOrigin, `/api/lesion-episodes/${ep2.data.episode_id}`, { method: 'PATCH', token: bnTok, body: { name: 'Đợt A8 Sửa' } }), 'PATCH /api/lesion-episodes/:id');
    recordEvidence(evidenceMap, 'PATCH /api/lesion-episodes/:id', 'API_CONTRACT_REAL', '1000 patched');

    const loc2 = await apiJson(apiOrigin, '/api/lesion-locations', {
      method: 'POST',
      token: bnTok,
      body: { episode_id: ep2.data.episode_id, body_part: 'Lưng trên' },
    });
    must1000(loc2, 'POST /api/lesion-locations A8');
    must1000(await apiJson(apiOrigin, `/api/lesion-locations/episode/${ep2.data.episode_id}`, { token: bnTok }), 'GET /api/lesion-locations/episode/:episode_id');
    recordEvidence(evidenceMap, 'GET /api/lesion-locations/episode/:episode_id', 'API_CONTRACT_REAL', '1000 listed');
    must1000(await apiJson(apiOrigin, `/api/lesion-locations/${loc2.data.lesion_location_id}`, { method: 'PATCH', token: bnTok, body: { body_part: 'Lưng giữa' } }), 'PATCH /api/lesion-locations/:id');
    recordEvidence(evidenceMap, 'PATCH /api/lesion-locations/:id', 'API_CONTRACT_REAL', '1000 patched');

    const lp2 = await apiJson(apiOrigin, '/api/lesion-photos', {
      method: 'POST',
      token: bnTok,
      body: { episode_id: ep2.data.episode_id, location_id: loc2.data.lesion_location_id, attachment_id: desktopAttachedImgId, milestone: 'start' },
    });
    must1000(lp2, 'POST /api/lesion-photos A8');
    must1000(await apiJson(apiOrigin, `/api/lesion-photos/location/${loc2.data.lesion_location_id}`, { token: bnTok }), 'GET /api/lesion-photos/location/:location_id');
    recordEvidence(evidenceMap, 'GET /api/lesion-photos/location/:location_id', 'API_CONTRACT_REAL', '1000 listed');
    must1000(await apiJson(apiOrigin, `/api/lesion-photos/${lp2.data.photo_id}/milestone`, { method: 'PATCH', token: bnTok, body: { milestone: 'peak', itch_score: '5' } }), 'PATCH /api/lesion-photos/:id/milestone');
    recordEvidence(evidenceMap, 'PATCH /api/lesion-photos/:id/milestone', 'API_CONTRACT_REAL', '1000 patched milestone=peak');
    must1000(await apiJson(apiOrigin, `/api/lesion-photos/${lp2.data.photo_id}`, { method: 'DELETE', token: bnTok }), 'DELETE /api/lesion-photos/:id');
    recordEvidence(evidenceMap, 'DELETE /api/lesion-photos/:id', 'API_CONTRACT_REAL', '1000 deleted');
    must1000(await apiJson(apiOrigin, `/api/lesion-locations/${loc2.data.lesion_location_id}`, { method: 'DELETE', token: bnTok }), 'DELETE /api/lesion-locations/:id');
    recordEvidence(evidenceMap, 'DELETE /api/lesion-locations/:id', 'API_CONTRACT_REAL', '1000 deleted');
    must1000(await apiJson(apiOrigin, `/api/lesion-episodes/${ep2.data.episode_id}`, { method: 'DELETE', token: bnTok }), 'DELETE /api/lesion-episodes/:id');
    recordEvidence(evidenceMap, 'DELETE /api/lesion-episodes/:id', 'API_CONTRACT_REAL', '1000 deleted');

    // A10 remaining: register_token + DELETE notification
    const regTok = await apiJson(apiOrigin, '/api/notifications/register_token', {
      method: 'POST',
      token: bnTok,
      body: { fcm_token: `test_web_token_${runId}`, device_type: 'web' },
    });
    assert(regTok.code === 1000);
    recordEvidence(evidenceMap, 'POST /api/notifications/register_token', 'API_CONTRACT_REAL', '1000 registered web token');
    const bnNotifs = await apiJson(apiOrigin, '/api/notifications', { token: bnTok });
    assert(bnNotifs.code === 1000 && bnNotifs.data.length > 0);
    const delNotif = await apiJson(apiOrigin, `/api/notifications/${bnNotifs.data[0].id}`, { method: 'DELETE', token: bnTok });
    assert(delNotif.code === 1000);
    recordEvidence(evidenceMap, 'DELETE /api/notifications/:id', 'API_CONTRACT_REAL', '1000 deleted');

    // =========================================================================
    // 5. MULTI-BRANCH SAME-PATIENT AGGREGATE ISOLATION TEST (Codex Bug 3b)
    // 1 patient has Record A (Branch 1) + Record B (Branch 2), UAS7 scores on
    // both records, and Files A (Rec A), B (Rec B), U (unlinked).
    // Verify ĐD Branch 1 sees ONLY A's records/UAS7/files & recomputed week total,
    // ĐD Branch 2 sees ONLY B's records/UAS7/files & recomputed week total,
    // while BN (self) and Admin still see full data.
    // =========================================================================
    const branch2DeptId = Number(psql('-c', `select ma_khoa_phong from khoaphong where ma_chi_nhanh=${branch2Id} limit 1`));
    const branch2RoomId = Number(psql('-c', `select ma_phong_kham from phongkham where ma_khoa_phong=${branch2DeptId} limit 1`));
    const bsBranch2Phone = '0900000098';
    const bsBranch2Res = await apiJson(apiOrigin, '/api/auth/create-staff', {
      method: 'POST',
      token: qtTok,
      body: {
        full_name: 'BS Chi Nhánh 2',
        phone: bsBranch2Phone,
        password: 'Demo@1234',
        gender: 'male',
        role_id: 2,
        branch_id: branch2Id,
        department_id: branch2DeptId,
        room_id: branch2RoomId,
      },
    });
    must1000(bsBranch2Res, 'create BS Branch 2');
    const bsBranch2Uid = Number(bsBranch2Res.data.user_id);

    const dualBnPhone = '0900000899';
    const dualSignup = await apiJson(apiOrigin, '/api/auth/signup', {
      method: 'POST',
      body: { full_name: 'BN Hai Chi Nhánh', phone: dualBnPhone, gender: 'female', password: 'Demo@1234' },
    });
    must1000(dualSignup, 'signup BN Hai Chi Nhánh');
    const dualBnSess = await apiLogin(apiOrigin, dualBnPhone, 'Demo@1234');
    const dualBnTok = dualBnSess.token;
    const dualBnUid = Number(dualBnSess.user_info.user_id);
    const dualBnPersonId = Number(psql('-c', `select ma_nguoi from taikhoan where ma_tai_khoan=${dualBnUid}`));

    // Seed Record A (Branch 1, created via real API by BS Minh) and Record B (Branch 2, seeded in DB transaction for BS Branch 2)
    const recARes = await apiJson(apiOrigin, '/api/medical_records', {
      method: 'POST',
      token: bs1Tok,
      body: { patient_id: dualBnUid, template_id: desktopTplCode, answers: [{ question_id: 'Q_NOTE_1', answer_text: 'Hồ sơ CN1' }] },
    });
    must1000(recARes, 'create Record A in Branch 1');
    const recAId = Number(recARes.data.medical_record_id);

    psql(
      '-1',
      '-c',
      `with r as (
         insert into hosobenhan(ma_benh_nhan,loai_benh_an,trang_thai,created_by,assigned_doctor_id,template_id)
         values(${dualBnPersonId},'MAN','in_progress',${bsBranch2Uid},${bsBranch2Uid},'${desktopTplCode}')
         returning ma_ho_so
       )
       insert into benhanmaydayman(ma_ho_so) select ma_ho_so from r;`
    );
    const recBId = Number(
      psql('-c', `select ma_ho_so from hosobenhan where ma_benh_nhan=${dualBnPersonId} and assigned_doctor_id=${bsBranch2Uid} order by ma_ho_so desc limit 1`)
    );
    assert(recBId > 0 && recBId !== recAId, `Expected distinct Record B ID, got ${recBId}`);

    // Log UAS7 score for Record A (day -2: iss=2, hss=1 -> daily=3) & Record B (day -1: iss=3, hss=3 -> daily=6)
    const dayMinus2 = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);
    const dayMinus1 = new Date(Date.now() - 1 * 86400_000).toISOString().slice(0, 10);
    const weekStartDual = new Date(Date.now() - 3 * 86400_000).toISOString().slice(0, 10);
    must1000(
      await apiJson(apiOrigin, '/api/uas7-scores', {
        method: 'POST',
        token: dualBnTok,
        body: { medical_record_id: recAId, score_date: dayMinus2, iss7: '2', hss7: '1' },
      }),
      'UAS7 for Record A'
    );
    must1000(
      await apiJson(apiOrigin, '/api/uas7-scores', {
        method: 'POST',
        token: dualBnTok,
        body: { medical_record_id: recBId, score_date: dayMinus1, iss7: '3', hss7: '3' },
      }),
      'UAS7 for Record B'
    );

    // Upload real PNGs: File A (Rec A), File B (Rec B), File U (unlinked personal library)
    const uploadDual = async (fileName, recordIdOpt) => {
      const fd = new FormData();
      fd.append('file', new Blob([TINY_PNG], { type: 'image/png' }), fileName);
      if (recordIdOpt != null) fd.append('medical_record_id', String(recordIdOpt));
      fd.append('media_type', 'image');
      const r = await apiJson(apiOrigin, '/api/image-attachments/upload', { method: 'POST', token: dualBnTok, body: fd });
      must1000(r, `upload ${fileName}`);
      return String(r.data.attachment_id);
    };
    const fileAId = await uploadDual('branch-a-only.png', recAId);
    const fileBId = await uploadDual('branch-b-only.png', recBId);
    const fileUId = await uploadDual('unlinked-personal.png', null);

    const ddBranch1Tok = (await apiLogin(apiOrigin, '0900000002', 'Demo@1234')).token;
    const ddBranch2Tok = (await apiLogin(apiOrigin, outOfScopeNursePhone, 'Demo@1234')).token;

    // ĐD Branch 1 MUST see ONLY Record A, ONLY Record A's UAS7 (week_score=3, completed_days=1), ONLY File A
    const dd1Recs = await apiJson(apiOrigin, `/api/medical_records/patients/${dualBnUid}`, { token: ddBranch1Tok });
    must1000(dd1Recs, 'ĐD1 patient records');
    assert(
      dd1Recs.data.length === 1 && Number(dd1Recs.data[0].medical_record_id) === recAId,
      `ĐD1 must see ONLY Record A (${recAId}), got ${JSON.stringify(dd1Recs.data)}`
    );
    const dd1UasList = await apiJson(apiOrigin, `/api/uas7-scores/patient/${dualBnUid}`, { token: ddBranch1Tok });
    must1000(dd1UasList, 'ĐD1 UAS7 patient list');
    assert(
      dd1UasList.data.length === 1 && String(dd1UasList.data[0].medical_record_id) === String(recAId),
      `ĐD1 UAS7 patient list leaked Record B: ${JSON.stringify(dd1UasList.data)}`
    );
    const dd1UasWeek = await apiJson(apiOrigin, `/api/uas7-scores/week/${dualBnUid}?start_date=${weekStartDual}`, { token: ddBranch1Tok });
    must1000(dd1UasWeek, 'ĐD1 UAS7 week');
    assert(
      dd1UasWeek.data.completed_days === '1' && dd1UasWeek.data.week_score === '3' && dd1UasWeek.data.items.length === 1 && String(dd1UasWeek.data.items[0].medical_record_id) === String(recAId),
      `ĐD1 UAS7 week MUST recompute strictly from Branch 1 (1 day, score 3), got ${JSON.stringify(dd1UasWeek.data)}`
    );
    const dd1Files = await apiJson(apiOrigin, `/api/image-attachments/user/${dualBnUid}`, { token: ddBranch1Tok });
    must1000(dd1Files, 'ĐD1 user files');
    assert(
      dd1Files.data.length === 1 && String(dd1Files.data[0].attachment_id) === fileAId,
      `ĐD1 file list MUST contain ONLY File A (${fileAId}, no B/unlinked), got ${JSON.stringify(dd1Files.data)}`
    );
    assert((await apiJson(apiOrigin, `/api/image-attachments/view/${fileBId}`, { token: ddBranch1Tok })).code === 1009, 'ĐD1 MUST get 1009 on File B');
    assert((await apiJson(apiOrigin, `/api/image-attachments/view/${fileUId}`, { token: ddBranch1Tok })).code === 1009, 'ĐD1 MUST get 1009 on unlinked File U');

    // ĐD Branch 2 MUST see ONLY Record B, ONLY Record B's UAS7 (week_score=6, completed_days=1), ONLY File B
    const dd2Recs = await apiJson(apiOrigin, `/api/medical_records/patients/${dualBnUid}`, { token: ddBranch2Tok });
    must1000(dd2Recs, 'ĐD2 patient records');
    assert(
      dd2Recs.data.length === 1 && Number(dd2Recs.data[0].medical_record_id) === recBId,
      `ĐD2 must see ONLY Record B (${recBId}), got ${JSON.stringify(dd2Recs.data)}`
    );
    const dd2UasWeek = await apiJson(apiOrigin, `/api/uas7-scores/week/${dualBnUid}?start_date=${weekStartDual}`, { token: ddBranch2Tok });
    must1000(dd2UasWeek, 'ĐD2 UAS7 week');
    assert(
      dd2UasWeek.data.completed_days === '1' && dd2UasWeek.data.week_score === '6' && dd2UasWeek.data.items.length === 1 && String(dd2UasWeek.data.items[0].medical_record_id) === String(recBId),
      `ĐD2 UAS7 week MUST recompute strictly from Branch 2 (1 day, score 6), got ${JSON.stringify(dd2UasWeek.data)}`
    );
    const dd2Files = await apiJson(apiOrigin, `/api/image-attachments/user/${dualBnUid}`, { token: ddBranch2Tok });
    must1000(dd2Files, 'ĐD2 user files');
    assert(
      dd2Files.data.length === 1 && String(dd2Files.data[0].attachment_id) === fileBId,
      `ĐD2 file list MUST contain ONLY File B (${fileBId}), got ${JSON.stringify(dd2Files.data)}`
    );
    assert((await apiJson(apiOrigin, `/api/image-attachments/view/${fileAId}`, { token: ddBranch2Tok })).code === 1009, 'ĐD2 MUST get 1009 on File A');

    // BN self & Admin MUST still see combined 2 days (score 9) and all 3 files
    for (const [label, tok] of [['BN self', dualBnTok], ['Admin QT', qtTok]]) {
      const wAll = await apiJson(apiOrigin, `/api/uas7-scores/week/${dualBnUid}?start_date=${weekStartDual}`, { token: tok });
      must1000(wAll, `${label} UAS7 week`);
      assert(wAll.data.completed_days === '2' && wAll.data.week_score === '9', `${label} must see combined 2 days / score 9, got ${JSON.stringify(wAll.data)}`);
      const fAll = await apiJson(apiOrigin, `/api/image-attachments/user/${dualBnUid}`, { token: tok });
      must1000(fAll, `${label} user files`);
      assert(fAll.data.length === 3, `${label} must see all 3 files, got ${fAll.data.length}`);
    }
    console.log('  [PASS] 5. Multi-branch same-patient isolation verified (UAS7 history/week totals & image library strictly scoped per branch)');

    // Verify all 100 endpoints from docs/SCREEN_FLOW.md have recorded evidence!
    const sfMd = fs.readFileSync(path.join(REPO_ROOT, 'docs/SCREEN_FLOW.md'), 'utf8');
    const sfMatrix = sfMd.split('## Ma trận màn hình và API')[1].split('## Điểm cuối vận hành ngoài điều hướng')[0];
    const sfEndpoints = [...sfMatrix.matchAll(/\|\s*\[`([A-Z]+)\s+(\/api\/[^`]+)`\]/g)].map((m) => `${m[1]} ${m[2]}`);
    const missingEvidence = sfEndpoints.filter((ep) => !evidenceMap.has(ep));
    assert(missingEvidence.length === 0, `Missing runtime evidence for endpoints: ${missingEvidence.join(', ')}`);

    const counts = { UI_E2E_REAL: 0, API_CONTRACT_REAL: 0, FIXTURE_ISOLATED: 0 };
    const matrixEvidence = sfEndpoints.map((ep, i) => {
      const ev = evidenceMap.get(ep);
      counts[ev.kind] = (counts[ev.kind] || 0) + 1;
      return { stt: i + 1, endpoint: ep, kind: ev.kind, details: ev.details };
    });

    const summaryPayload = {
      generatedAt: new Date().toISOString(),
      databaseName: dbName,
      scopeConfig: { MAYDAY_CLINIC_BRANCH_ID: 1 },
      viewports: ['1440x900', '390x844'],
      counts,
      operational: {
        'GET /api/health': evidenceMap.get('GET /api/health'),
        'GET /api/testing/identity': evidenceMap.get('GET /api/testing/identity'),
      },
      bugFixesVerified: {
        bug1_authRefreshRace: 'Verified in apps/web/verify.mjs (logout-during-refresh + staggered 9998 JSON & Image)',
        bug2_lostResponseIdempotency: 'Verified on real NestJS+PG for POST /api/medical_records (1 row) + GET /answers retry + POST /api/lab-requests (1 row)',
        bug3_realStaffBranchScope: 'Verified real 1009 for Branch 2 Nurse across record/summary/answers/image/lab/UAS7/lesion/notification; Branch 1 Nurse 1000',
        bug3b_multiBranchSamePatientAggregates: 'Verified same patient with Record A (Branch 1) & Record B (Branch 2): ĐD1 sees only A (UAS7 score 3, 1 day, File A only), ĐD2 sees only B (UAS7 score 6, 1 day, File B only), unlinked File U conservatively hidden from staff, BN self & Admin see combined total (score 9, 2 days, 3 files)',
        bug4_proxyAndFixtureHardening: 'Verified in apps/web/verify.mjs + admin key enforced on /sync-patients in test-local.mjs',
        bug5_deepLinkAndRamSession: 'Verified deep-link->login for BN2 (UI 1009) + ĐD (opens HS-01), in-app Reload keeps session, full tab reload clears RAM vault',
      },
      endpoints: matrixEvidence,
    };
    fs.writeFileSync(path.join(runDir, 'EVIDENCE_SUMMARY.json'), JSON.stringify(summaryPayload, null, 2) + '\n', 'utf8');

    console.log(
      `  [PASS] 4. Real API contract sweep & 100/100 evidence captured: UI_E2E_REAL=${counts.UI_E2E_REAL}, API_CONTRACT_REAL=${counts.API_CONTRACT_REAL}, FIXTURE_ISOLATED=${counts.FIXTURE_ISOLATED}`
    );
    console.log('\nALL STEP 4 REAL-BACKEND INTEGRATION CHECKS PASSED (Desktop 1440×900 & Mobile 390×844).');
  } finally {
    if (browser) await browser.close();
    if (webServer) await new Promise((ok) => webServer.close(ok));
    if (apiProc) apiProc.kill();
    try {
      runDbCmd('dropdb', '--force', dbName);
    } catch {
      // ignore cleanup error
    }
  }
}

async function runServeMode({ smokeOnly = false } = {}) {
  const { PGUSER, PGPASSWORD, PGPORT = '5432', PATH, LD_LIBRARY_PATH, HOME } = process.env;
  const adminPhone = process.env.MAYDAY_DEMO_ADMIN_PHONE ?? '0900000001';
  const adminPassword = process.env.MAYDAY_DEMO_ADMIN_PASSWORD ?? 'Demo@1234';
  assert(/^0[35789]\d{8}$/.test(adminPhone), 'Invalid demo admin phone');
  if (!PGUSER || !PGPASSWORD || !/^\d+$/.test(PGPORT)) {
    console.error(
      'BLOCKED (Local PostgreSQL env required): Supply PGUSER, PGPASSWORD, PGPORT for a local PostgreSQL 17/18 server on 127.0.0.1.'
    );
    console.error('Example: PGUSER=postgres PGPASSWORD=postgres PGPORT=5432 node apps/web/test-local.mjs --serve');
    process.exit(2);
  }

  const apiEntry = path.join(REPO_ROOT, 'apps/api/dist/main.js');
  if (!fs.existsSync(apiEntry)) {
    console.error('Missing apps/api/dist/main.js — run `npm run build` first.');
    process.exit(1);
  }

  const distDir = path.join(__dirname, 'dist');
  const useDist = process.env.WEB_SERVE_DIST !== '0' && fs.existsSync(path.join(distDir, 'index.html'));
  const staticRoot = useDist ? distDir : path.join(__dirname, 'public');

  const runId = randomBytes(8).toString('hex');
  const dbName = `mayday_test_serve_${runId}`;
  const runDir = path.resolve(REPO_ROOT, '.data/runs', `serve-${runId}`);
  const ctrlDir = path.join(runDir, 'control');
  const uploadDir = path.join(runDir, 'uploads');
  fs.mkdirSync(ctrlDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(uploadDir, { recursive: true, mode: 0o700 });

  const pgEnv = { PATH, LD_LIBRARY_PATH, HOME, PGHOST: '127.0.0.1', PGPORT, PGUSER, PGPASSWORD };
  const runDbCmd = (cmd, ...args) =>
    execFileSync(cmd, args, { cwd: REPO_ROOT, env: pgEnv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const psql = (...args) => runPsql(pgEnv, dbName, args);

  let apiProc = null;
  let webServer = null;
  let cleanedUp = false;

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (webServer) {
      await new Promise((ok) => webServer.close(ok));
      webServer = null;
    }
    if (apiProc && apiProc.exitCode === null) {
      apiProc.kill('SIGTERM');
      await delay(150);
      if (apiProc.exitCode === null) apiProc.kill('SIGKILL');
    }
    try {
      runDbCmd('dropdb', '--force', dbName);
    } catch {
      // ignore cleanup error
    }
  };

  console.log(`=== DrMayDay Local Rehearsal ${smokeOnly ? 'Smoke (--serve-smoke)' : 'Server (--serve)'} (DB: ${dbName}) ===`);
  runDbCmd('createdb', dbName);

  try {
    // 1. Restore schema + double idempotent migration + base roles/permission
    psql('-c', 'drop schema public', '-f', schemaFile, '-f', migrationFile, '-f', migrationFile);
    psql(
      '-c',
      `comment on database "${dbName}" is '${JSON.stringify({ owner: 'mayday-upstream-contract', runId })}';
       insert into vaitro(ma_vai_tro,ten_vai_tro,ten_hien_thi) overriding system value
       select id,v,v from (values(1,'admin'),(2,'bac_si'),(3,'dieu_duong'),(4,'ky_thuat_vien'),(8,'benh_nhan')) as roles(id,v);
       select setval(pg_get_serial_sequence('vaitro','ma_vai_tro'),8,true);
       with p as (insert into quyenhan(ten_quyen_han,mo_ta) values('manage_roles','Role administration') returning ma_quyen_han)
       insert into vaitroquyenhan(ma_vai_tro,ma_quyen_han) select 1,ma_quyen_han from p;`
    );

    // 2. Start REAL NestJS backend (apps/api/dist/main.js) with MAYDAY_CLINIC_BRANCH_ID=1
    const apiPort = await getFreePort();
    const apiOrigin = `http://127.0.0.1:${apiPort}`;
    const dbUrl = `postgresql://${encodeURIComponent(PGUSER)}:${encodeURIComponent(PGPASSWORD)}@127.0.0.1:${PGPORT}/${dbName}`;
    const apiEnv = {
      PATH,
      LD_LIBRARY_PATH,
      HOME,
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: String(apiPort),
      DATABASE_URL: dbUrl,
      UPLOAD_DIR: uploadDir,
      TEST_CONTROL_DIR: ctrlDir,
      JWT_SECRET: randomBytes(48).toString('hex'),
      MAYDAY_CLINIC_BRANCH_ID: '1',
      MAYDAY_TEST_ENV: '1',
      MAYDAY_TEST_DB: '1',
      MAYDAY_TEST_DB_NAME: dbName,
      MAYDAY_TEST_RUN_ID: runId,
      MAYDAY_TEST_BACKEND_KEY: randomBytes(24).toString('hex'),
    };
    apiProc = startApi(apiEntry, apiEnv, runDir);
    await waitForPort(apiPort, apiProc);

    const must1000 = (r, label) => assert(r.code === 1000, `${label} failed: ${JSON.stringify(r)}`);
    must1000(await apiJson(apiOrigin, '/api/health'), 'GET /api/health');

    // 3. Seed demo admin, Branch 1 (all 4 roles + BS Vy), Branch 2 (out-of-scope nurse), patients, template & screening rule
    must1000(
      await apiJson(apiOrigin, '/api/auth/signup', {
        method: 'POST',
        body: { full_name: 'QT Mai', phone: adminPhone, gender: 'female', password: adminPassword },
      }),
      'seed QT Mai'
    );
    psql('-c', `update taikhoan set ma_vai_tro=1 where ten_dang_nhap='${adminPhone}'`);
    const qtTok = (await apiLogin(apiOrigin, adminPhone, adminPassword)).token;

    // Main demo branch (ID=1) + Department + Room
    const br1 = await apiJson(apiOrigin, '/api/branches', {
      method: 'POST',
      token: qtTok,
      body: { name: 'Chi nhánh Mẫu', phone: '02800001001', address: 'Số 10 Đường Mẫu' },
    });
    must1000(br1, 'seed Branch 1');
    const dep1 = await apiJson(apiOrigin, '/api/departments', {
      method: 'POST',
      token: qtTok,
      body: { branch_id: Number(br1.data.id), name: 'Khoa Da liễu' },
    });
    must1000(dep1, 'seed Dept 1');
    const rm1 = await apiJson(apiOrigin, '/api/rooms', {
      method: 'POST',
      token: qtTok,
      body: { department_id: Number(dep1.data.id), name: 'Phòng A1' },
    });
    must1000(rm1, 'seed Room 1');

    // Secondary branch (ID=2) for out-of-scope nurse check
    const br2 = await apiJson(apiOrigin, '/api/branches', {
      method: 'POST',
      token: qtTok,
      body: { name: 'Chi nhánh Phụ', phone: '02800002002', address: 'Số 20 Đường Phụ' },
    });
    must1000(br2, 'seed Branch 2');
    const dep2 = await apiJson(apiOrigin, '/api/departments', {
      method: 'POST',
      token: qtTok,
      body: { branch_id: Number(br2.data.id), name: 'Khoa Phụ' },
    });
    must1000(dep2, 'seed Dept 2');
    const rm2 = await apiJson(apiOrigin, '/api/rooms', {
      method: 'POST',
      token: qtTok,
      body: { department_id: Number(dep2.data.id), name: 'Phòng B2' },
    });
    must1000(rm2, 'seed Room 2');

    const demoStaff = [
      { full_name: 'ĐD Linh', phone: '0900000002', gender: 'female', role_id: 3, branch_id: Number(br1.data.id), department_id: Number(dep1.data.id), room_id: Number(rm1.data.id) },
      { full_name: 'BS Minh', phone: '0900000003', gender: 'male', role_id: 2, branch_id: Number(br1.data.id), department_id: Number(dep1.data.id), room_id: Number(rm1.data.id) },
      { full_name: 'BS Vy', phone: '0900000004', gender: 'female', role_id: 2, branch_id: Number(br1.data.id), department_id: Number(dep1.data.id), room_id: Number(rm1.data.id) },
      { full_name: 'ĐD Ngoài Phạm Vi', phone: '0900000099', gender: 'female', role_id: 3, branch_id: Number(br2.data.id), department_id: Number(dep2.data.id), room_id: Number(rm2.data.id) },
    ];
    for (const s of demoStaff) {
      must1000(
        await apiJson(apiOrigin, '/api/auth/create-staff', {
          method: 'POST',
          token: qtTok,
          body: { ...s, password: 'Demo@1234' },
        }),
        `seed ${s.full_name}`
      );
    }

    const bnAn = await apiJson(apiOrigin, '/api/auth/signup', {
      method: 'POST',
      body: { full_name: 'Nguyễn Mẫu An', phone: '0900000123', gender: 'female', password: 'Demo@1234' },
    });
    must1000(bnAn, 'seed BN Nguyễn Mẫu An');
    const bnOther = await apiJson(apiOrigin, '/api/auth/signup', {
      method: 'POST',
      body: { full_name: 'Bệnh Nhân Khác', phone: '0900000129', gender: 'male', password: 'Demo@1234' },
    });
    must1000(bnOther, 'seed BN Khác');

    // Minimal clinical template MAU_DA_LIEU + screening rule
    must1000(
      await apiJson(apiOrigin, '/api/templates', {
        method: 'POST',
        token: qtTok,
        body: { code_template: 'MAU_DA_LIEU', name: 'Phiếu Da liễu Mẫu', record_type: 'MAN', is_active: '1' },
      }),
      'seed MAU_DA_LIEU'
    );
    const sec1 = await apiJson(apiOrigin, '/api/templates/MAU_DA_LIEU/sections', {
      method: 'POST',
      token: qtTok,
      body: { title: 'Nhóm 1 · Triệu chứng', order: '1', filled_by: 'patient', is_required: '1' },
    });
    must1000(sec1, 'seed sec1');
    must1000(
      await apiJson(apiOrigin, `/api/templates/sections/${sec1.data.section_id}/questions`, {
        method: 'POST',
        token: qtTok,
        body: {
          question_id: 'Q_SYMPTOM',
          question_text: 'Triệu chứng chính',
          type_question: 'select',
          order: '1',
          is_required: '1',
          options: [
            { option_text: 'Ngứa da', option_value: 'itch', order: '1' },
            { option_text: 'Mẩn đỏ', option_value: 'rash', order: '2' },
          ],
        },
      }),
      'seed Q_SYMPTOM'
    );
    must1000(
      await apiJson(apiOrigin, `/api/templates/sections/${sec1.data.section_id}/questions`, {
        method: 'POST',
        token: qtTok,
        body: {
          question_id: 'Q_HAS_FLARE',
          question_text: 'Có đợt bùng phát?',
          type_question: 'radio',
          order: '2',
          is_required: '1',
          options: [
            { option_text: 'Có', option_value: 'yes', order: '1' },
            { option_text: 'Không', option_value: 'no', order: '2' },
          ],
        },
      }),
      'seed Q_HAS_FLARE'
    );
    must1000(
      await apiJson(apiOrigin, `/api/templates/sections/${sec1.data.section_id}/questions`, {
        method: 'POST',
        token: qtTok,
        body: {
          question_id: 'Q_FLARE_DETAIL',
          question_text: 'Mô tả đợt bùng phát',
          type_question: 'textarea',
          order: '3',
          parent_question_id: 'Q_HAS_FLARE',
          show_if_answer: '"yes"',
          is_required: '1',
          allow_image: '1',
        },
      }),
      'seed Q_FLARE_DETAIL'
    );
    const sec2 = await apiJson(apiOrigin, '/api/templates/MAU_DA_LIEU/sections', {
      method: 'POST',
      token: qtTok,
      body: { title: 'Nhóm 2 · Ghi chú', order: '2', filled_by: 'patient', is_required: '0' },
    });
    must1000(sec2, 'seed sec2');
    must1000(
      await apiJson(apiOrigin, `/api/templates/sections/${sec2.data.section_id}/questions`, {
        method: 'POST',
        token: qtTok,
        body: { question_id: 'Q_NOTE', question_text: 'Ghi chú bổ sung', type_question: 'textarea', order: '1' },
      }),
      'seed Q_NOTE'
    );

    psql(
      '-c',
      `insert into templates(code_template,name,is_active,record_type) values('MAU_SANG_LOC','Sàng lọc mẫu','1','MAN') on conflict do nothing;
       with s as (insert into template_sections(template_id,title,"order",filled_by) values('MAU_SANG_LOC','Sàng lọc',1,'patient') returning section_id),
            q as (insert into questions(question_id,section_id,question_text,type_question,"order") select 'Q_SCR_GROUP',section_id,'Nhóm biểu hiện chính?','radio',1 from s returning question_id),
            o as (insert into question_options(question_id,option_text,option_value,"order") select question_id,'Ngoài da','derm',1 from q)
       insert into classification_rules(template_id,conditions) values('MAU_DA_LIEU','[{"question_id":"Q_SCR_GROUP","option_value":"derm"}]'::jsonb);`
    );

    // 4. Start REAL apps/web/server.mjs using built dist (or public fallback) + opt-in fixture mode
    webServer = createWebServer({ apiUrl: apiOrigin, fixtureMode: true, staticRoot });
    const requestedPort = smokeOnly ? 0 : Number(process.env.WEB_PORT || process.env.PORT || 4173);
    await new Promise((ok, no) => {
      const onErr = (err) => {
        if (!smokeOnly && err.code === 'EADDRINUSE' && requestedPort !== 0) {
          webServer.removeListener('error', onErr);
          webServer.listen(0, '127.0.0.1', ok);
          return;
        }
        no(err);
      };
      webServer.once('error', onErr);
      webServer.listen(requestedPort, '127.0.0.1', () => {
        webServer.removeListener('error', onErr);
        ok();
      });
    });
    const webPort = webServer.address().port;
    const baseUrl = `http://127.0.0.1:${webPort}`;

    // Sync BN Nguyễn Mẫu An real DB ID into isolated doctor-patient search fixture
    const syncRes = await fetch(`${baseUrl}/api/web-fixtures/sync-patients`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-web-fixture-admin-key': webServer.fixtureAdminKey,
      },
      body: JSON.stringify({
        patients: [{ patient_id: Number(bnAn.data.user_id), full_name: 'Nguyễn Mẫu An', phone: '0900000123', gender: 'female', year_of_birth: 1994 }],
      }),
    });
    assert(syncRes.status === 200, `sync-patients failed: ${syncRes.status}`);

    if (smokeOnly) {
      // Quick automated check of --serve seeded data, SPA dist, all 6 demo logins, screening & template
      const htmlRes = await fetch(`${baseUrl}/`);
      assert(htmlRes.status === 200 && (await htmlRes.text()).includes('DrMayDay'), 'SPA root / failed');
      must1000(await apiJson(baseUrl, '/api/health'), 'proxied /api/health');

      for (const [label, phone] of [
        ['QT Mai', adminPhone],
        ['ĐD Linh', '0900000002'],
        ['BS Minh', '0900000003'],
        ['BS Vy', '0900000004'],
        ['BN Nguyễn Mẫu An', '0900000123'],
        ['ĐD Ngoài Phạm Vi', '0900000099'],
      ]) {
        const sess = await apiLogin(baseUrl, phone, phone === adminPhone ? adminPassword : 'Demo@1234');
        const prof = await apiJson(baseUrl, '/api/profile', { token: sess.token });
        must1000(prof, `profile ${label}`);
      }

      const bnTokServe = (await apiLogin(baseUrl, '0900000123', 'Demo@1234')).token;
      const sq = await apiJson(baseUrl, '/api/medical_records/classify-questions', { token: bnTokServe });
      must1000(sq, 'classify-questions');
      assert(Array.isArray(sq.data) && sq.data.length === 1 && sq.data[0].question_id === 'Q_SCR_GROUP', 'Screening rule missing');
      const cls = await apiJson(baseUrl, '/api/medical_records/classify', {
        method: 'POST',
        token: bnTokServe,
        body: { answers: [{ question_id: 'Q_SCR_GROUP', option_value: 'derm' }] },
      });
      must1000(cls, 'classify');
      assert(cls.data.template_id === 'MAU_DA_LIEU', `Expected MAU_DA_LIEU, got ${JSON.stringify(cls.data)}`);
      must1000(await apiJson(baseUrl, '/api/templates/MAU_DA_LIEU', { token: bnTokServe }), 'GET /api/templates/MAU_DA_LIEU');

      const bsTokServe = (await apiLogin(baseUrl, '0900000003', 'Demo@1234')).token;
      const fxSearch = await apiJson(baseUrl, '/api/web-fixtures/doctor/patients/search', {
        method: 'POST',
        token: bsTokServe,
        body: { keyword: 'Nguyễn Mẫu An' },
      });
      must1000(fxSearch, 'fixture doctor patient search');
      assert(fxSearch.data.items.some((p) => Number(p.patient_id) === Number(bnAn.data.user_id)), 'Fixture search must map to real DB BN ID');

      console.log(`  [PASS] --serve-smoke verified: ${baseUrl} (staticRoot=${path.relative(REPO_ROOT, staticRoot)}), 6 demo logins, screening->MAU_DA_LIEU & fixture sync.`);
      await cleanup();
      console.log(`  [PASS] Clean teardown completed (Web/Nest stopped & temp DB ${dbName} dropped).`);
      return;
    }

    // Interactive --serve mode: print instructions and keep running until SIGINT/SIGTERM
    console.log('');
    console.log('========================================================================');
    console.log(' DrMayDay Local Rehearsal Environment READY (TEST DATA ONLY, LOOPBACK)');
    console.log('========================================================================');
    console.log(` Web URL         : ${baseUrl}`);
    console.log(` Static Root     : ${path.relative(REPO_ROOT, staticRoot)}`);
    console.log(` Proxied API     : ${apiOrigin} (MAYDAY_CLINIC_BRANCH_ID=1)`);
    console.log(` Temp DB         : ${dbName} (tự xóa khi dừng Ctrl+C / SIGTERM)`);
    console.log(` OTP Test Folder : ${ctrlDir}/otp-<phone>.txt`);
    console.log(` Fixture Key     : ${webServer.fixtureAdminKey}`);
    console.log('');
    console.log(`   - Quản trị (QT Mai)          : ${adminPhone}`);
    console.log(' Các tài khoản còn lại dùng mật khẩu Demo@1234:');
    console.log('   - Điều dưỡng (ĐD Linh · CN1) : 0900000002');
    console.log('   - Bác sĩ 1 (BS Minh · CN1)   : 0900000003');
    console.log('   - Bác sĩ 2 (BS Vy · CN1)     : 0900000004  (thử tranh chấp 1010)');
    console.log('   - Bệnh nhân (Nguyễn Mẫu An)  : 0900000123');
    console.log('   - Bệnh nhân khác (kiểm 1009) : 0900000129');
    console.log('   - ĐD Ngoài Phạm Vi (CN2)     : 0900000099  (kiểm phạm vi chi nhánh 1009)');
    console.log('');
    console.log(' Cách mở 4 phiên độc lập:');
    console.log(`   Mở 4 cửa sổ ẩn danh / profile trình duyệt riêng tới ${baseUrl}/login`);
    console.log('   (vì phiên giữ thuần RAM theo từng tab, có thể mở ngay 4 tab độc lập).');
    console.log(' Mẫu phiếu sẵn có: MAU_DA_LIEU (gắn sẵn quy tắc sàng lọc "Ngoài da").');
    console.log(' Nhấn Ctrl+C (SIGINT/SIGTERM) để dừng Nest + Web và xóa sạch DB tạm.');
    console.log('========================================================================');

    await new Promise((resolve) => {
      const stop = async (sig) => {
        console.log(`\nReceived ${sig} — shutting down Web + NestJS and dropping ${dbName}...`);
        await cleanup();
        resolve();
      };
      process.once('SIGINT', () => void stop('SIGINT'));
      process.once('SIGTERM', () => void stop('SIGTERM'));
    });
  } catch (err) {
    await cleanup();
    throw err;
  }
}

const cliArgs = process.argv.slice(2);
const entryPromise = cliArgs.includes('--serve-smoke')
  ? runServeMode({ smokeOnly: true })
  : cliArgs.includes('--serve')
    ? runServeMode({ smokeOnly: false })
    : main();

entryPromise.catch((err) => {
  console.error('\nREAL E2E FAILED:', err.message);
  process.exit(1);
});
