import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createPrototypeServer } from './server.mjs';

const DEFAULT_PW_MODULE = '/home/devadmin/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';
const DEFAULT_CHROMIUM =
  '/home/devadmin/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';

async function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, DEFAULT_PW_MODULE, 'playwright'].filter(Boolean);
  for (const modPath of candidates) {
    try {
      if (modPath.startsWith('/') || modPath.startsWith('.')) {
        if (!fs.existsSync(modPath)) continue;
        const mod = await import(pathToFileURL(modPath).href);
        return mod.default || mod;
      }
      const mod = await import(modPath);
      return mod.default || mod;
    } catch {
      // try next candidate
    }
  }
  throw new Error('Cannot locate Playwright module. Set PLAYWRIGHT_MODULE or install playwright.');
}

function resolveExecutablePath() {
  const envPath = process.env.CHROMIUM_EXECUTABLE_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;
  if (fs.existsSync(DEFAULT_CHROMIUM)) return DEFAULT_CHROMIUM;
  return undefined;
}

function assert(cond, message) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${message}`);
}

async function loginAs(page, baseUrl, phone, password = 'demo') {
  await page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
  await page.fill('#login-phone', phone);
  await page.fill('#login-password', password);
  await page.click('#btn-login-submit');
  await page.waitForSelector('#app-header:not([hidden])');
}

async function navTo(page, isMobile, labelText) {
  if (isMobile) {
    await page.click('#btn-mobile-menu');
    await page.waitForSelector('#sidebar-nav.open');
  }
  await page.locator('#nav-links .nav-item', { hasText: labelText }).first().click();
  await page.waitForTimeout(120);
}

async function checkNoHorizontalOverflow(page, tag) {
  const metrics = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  assert(
    metrics.scrollW <= metrics.innerW + 2,
    `${tag}: Horizontal overflow detected (scrollWidth=${metrics.scrollW} > innerWidth=${metrics.innerW})`
  );
}

async function checkPrivacyHygiene(page, tag) {
  const snap = await page.evaluate(() => ({
    href: window.location.href,
    lsKeys: Object.keys(window.localStorage),
    ssEntries: Object.entries(window.sessionStorage),
  }));
  const forbidden = ['0900000123', 'Nguyễn Mẫu An', 'demo', 'Ngứa da'];
  for (const s of forbidden) {
    assert(!decodeURIComponent(snap.href).includes(s), `${tag}: Sensitive string "${s}" leaked in URL ${snap.href}`);
  }
  assert(snap.lsKeys.length === 0, `${tag}: localStorage should remain empty, found ${snap.lsKeys.join(',')}`);
  for (const [k, v] of snap.ssEntries) {
    assert(k === 'proto_sid', `${tag}: Unexpected sessionStorage key "${k}"`);
    assert(v.startsWith('sid_'), `${tag}: sessionStorage value must be opaque sid, got "${v}"`);
  }
}

async function runSuiteForViewport(browser, baseUrl, modeName, viewport) {
  const isMobile = modeName === 'mobile';
  const results = [];
  const step = async (name, fn) => {
    const t0 = Date.now();
    try {
      await fn();
      results.push({ mode: modeName, step: name, status: 'PASS', ms: Date.now() - t0 });
      console.log(`  [PASS] [${modeName}] ${name} (${Date.now() - t0}ms)`);
    } catch (err) {
      results.push({ mode: modeName, step: name, status: 'FAIL', error: err.message, ms: Date.now() - t0 });
      console.error(`  [FAIL] [${modeName}] ${name}: ${err.message}`);
      throw err;
    }
  };

  // Reset server state cleanly before each viewport run
  const resetRes = await fetch(`${baseUrl}/api/proto/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ preset: 'default' }),
  });
  const resetJson = await resetRes.json();
  assert(resetJson.code === 1000, 'Reset server failed');
  const today = resetJson.data.today;

  const contexts = [];
  const makeSession = async () => {
    const ctx = await browser.newContext({ viewport });
    contexts.push(ctx);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => {
      throw new Error(`Uncaught pageerror in ${modeName}: ${e.message}`);
    });
    return { ctx, page };
  };

  try {
    const sAux = await makeSession();
    const sQT = await makeSession();
    const sBN = await makeSession();
    const sDD = await makeSession();
    const sBS1 = await makeSession();
    const sBS2 = await makeSession();

    // T1: Signup, Forgot Password (expired OTP 9993 + valid reset) & 5 Separate Role Sessions + Profile
    await step('T1 · Auth, OTP 9993, 5 phiên độc lập & Hồ sơ cá nhân', async () => {
      await sAux.page.goto(`${baseUrl}/login`, { waitUntil: 'networkidle' });
      await sAux.page.click('#btn-go-signup');
      await sAux.page.fill('#su-name', 'BN Thử Nghiệm');
      await sAux.page.fill('#su-phone', '0900009998');
      await sAux.page.fill('#su-pwd', 'demo123');
      await sAux.page.click('#btn-signup-submit');
      await sAux.page.waitForSelector('#login-form');

      // Forgot password with expired OTP 000000 -> 9993 keeps phone & clears OTP
      await sAux.page.click('#btn-go-forgot');
      await sAux.page.fill('#fp-phone', '0900009998');
      await sAux.page.click('#btn-fp-send');
      await sAux.page.waitForSelector('#fp-otp');
      await sAux.page.fill('#fp-otp', '000000');
      await sAux.page.fill('#fp-newpwd', 'newpass1');
      await sAux.page.fill('#fp-confirm', 'newpass1');
      await sAux.page.click('#btn-fp-reset');
      await sAux.page.waitForSelector('#fp2-error:not([hidden])');
      const errTxt = await sAux.page.textContent('#fp2-error');
      assert(errTxt.includes('9993'), `Expected 9993 on expired OTP, got: ${errTxt}`);
      assert((await sAux.page.inputValue('#fp-otp')) === '', 'OTP field should clear after 9993');

      await sAux.page.click('#btn-fp-resend');
      await sAux.page.waitForSelector('#fp2-status:not([hidden])');
      await sAux.page.fill('#fp-otp', '123456');
      await sAux.page.click('#btn-fp-reset');
      await sAux.page.waitForSelector('#login-form');

      // Login 5 independent sessions simultaneously
      await loginAs(sQT.page, baseUrl, '0900000001');
      await loginAs(sBN.page, baseUrl, '0900000123');
      await loginAs(sDD.page, baseUrl, '0900000002');
      await loginAs(sBS1.page, baseUrl, '0900000003');
      await loginAs(sBS2.page, baseUrl, '0900000004');

      assert(new URL(sQT.page.url()).pathname === '/admin/facilities', 'QT should land on /admin/facilities');
      assert(new URL(sBN.page.url()).pathname === '/patient/records', 'BN should land on /patient/records');
      assert(new URL(sDD.page.url()).pathname === '/staff/queue', 'DD should land on /staff/queue');
      assert(new URL(sBS1.page.url()).pathname === '/staff/queue', 'BS Minh should land on /staff/queue');
      assert(new URL(sBS2.page.url()).pathname === '/staff/queue', 'BS Vy should land on /staff/queue');

      // Profile edit + Back returns to caller
      await navTo(sBN.page, isMobile, 'Hồ sơ cá nhân');
      await sBN.page.waitForSelector('#btn-profile-edit');
      await sBN.page.click('#btn-profile-edit');
      await sBN.page.fill('#pe-name', 'Nguyễn Mẫu An');
      await sBN.page.click('#btn-pe-save');
      await sBN.page.waitForSelector('#btn-profile-back');
      await sBN.page.click('#btn-profile-back');
      await sBN.page.waitForSelector('#btn-create-intake');
      await checkNoHorizontalOverflow(sBN.page, `${modeName}:patient-records`);
    });

    // T2: QT Facilities -> Accounts/Cascading Assign -> Roles -> Templates Preview & Screening Rule
    await step('T2 · QT Cơ sở → Tài khoản/Phân công → Quyền → Mẫu phiếu & Xem trước', async () => {
      // Dependency delete guard on Chi nhánh Mẫu
      await sQT.page.click('[data-del-branch="br-1"]');
      await sQT.page.waitForSelector('[data-dlg-btn="1"]');
      await sQT.page.click('[data-dlg-btn="1"]');
      await sQT.page.waitForTimeout(150);
      assert((await sQT.page.locator('[data-select-branch="br-1"]').count()) === 1, 'Branch with children must not be deleted');

      // Navigate to Users & test cascading Branch -> Department -> Room reset
      await sQT.page.click('#btn-go-users');
      await sQT.page.waitForSelector('#u-filter-role');
      await sQT.page.selectOption('#u-filter-role', 'nurse');
      await sQT.page.waitForSelector('#asg-branch');
      await sQT.page.selectOption('#asg-branch', 'br-2');
      assert((await sQT.page.inputValue('#asg-dep')) === '', 'Changing branch must clear department');
      assert((await sQT.page.inputValue('#asg-room')) === '', 'Changing branch must clear room');
      await sQT.page.selectOption('#asg-branch', 'br-1');
      await sQT.page.selectOption('#asg-dep', 'dep-1');
      await sQT.page.selectOption('#asg-room', 'rm-1');
      await sQT.page.click('#btn-save-assign');
      await sQT.page.waitForTimeout(120);

      // Roles & Permissions revoke dialog names role & permission
      await navTo(sQT.page, isMobile, 'Vai trò & Quyền');
      await sQT.page.waitForSelector('[data-revoke-perm]');
      await sQT.page.locator('[data-revoke-perm]').first().click();
      await sQT.page.waitForSelector('#dlg-body');
      const dlgText = await sQT.page.textContent('#dlg-body');
      assert(dlgText.includes('Bác sĩ'), `Revoke dialog must name role, got: ${dlgText}`);
      await sQT.page.click('[data-dlg-btn="0"]');

      // Templates: MAU-A locked 1010 + Copy to MAU-B; MAU-DA-LIEU Preview + Screening rule
      await navTo(sQT.page, isMobile, 'Mẫu phiếu');
      await sQT.page.waitForSelector('[data-open-tpl="MAU-A"]');
      await sQT.page.click('[data-open-tpl="MAU-A"]');
      await sQT.page.waitForSelector('#btn-try-struct-edit');
      await sQT.page.click('#btn-try-struct-edit');
      await sQT.page.waitForSelector('#tpl-alert');
      assert((await sQT.page.textContent('#tpl-alert')).includes('1010'), 'Used template must show 1010 warning');

      await sQT.page.click('#btn-back-tpl-list');
      await sQT.page.waitForSelector('[data-open-tpl="MAU-DA-LIEU"]');
      await sQT.page.click('[data-open-tpl="MAU-DA-LIEU"]');
      await sQT.page.waitForSelector('#btn-open-preview');
      await sQT.page.click('#btn-open-preview');
      await sQT.page.waitForSelector('#pv-role');
      // Conditional branch toggle in preview
      assert((await sQT.page.locator('[data-pv-q="q_flare_detail"]').count()) === 1, 'Child Q should show when parent=Có');
      await sQT.page.locator('input[name="pv_q_has_flare"][value="Không"]').check();
      assert((await sQT.page.locator('[data-pv-q="q_flare_detail"]').count()) === 0, 'Child Q must hide when parent=Không');
      await sQT.page.selectOption('#pv-role', 'doctor');
      assert((await sQT.page.locator('[data-pv-q="q_doc_obs"]').count()) === 1, 'Doctor section should appear in BS preview');
      await sQT.page.click('#btn-back-edit');
      await sQT.page.waitForSelector('#btn-save-rule');
      await sQT.page.click('#btn-save-rule');
      await checkNoHorizontalOverflow(sQT.page, `${modeName}:admin-template`);
    });

    // T3: BN Screening -> Conditional Form -> Unsaved Guard -> Review "Sửa" -> Submit HS-01 -> Partial Attach Retry
    await step('T3 · BN Sàng lọc → Phiếu khám → Sửa đúng nhóm → Gửi HS-01 → Gắn ảnh lỗi/thử lại', async () => {
      await sBN.page.click('#btn-create-intake');
      await sBN.page.waitForSelector('#screening-form');
      await sBN.page.locator('input[name="sq_group"][value="Biểu hiện ngoài da (mẫu)"]').check();
      await sBN.page.locator('input[name="sq_recent"][value="Cần khám trong ngày (mẫu)"]').check();

      // Test unsaved-changes guard on Cancel
      await sBN.page.click('#btn-scr-cancel');
      await sBN.page.waitForSelector('#dlg-title');
      assert((await sBN.page.textContent('#dlg-title')).includes('chưa lưu'), 'Unsaved changes dialog expected');
      await sBN.page.click('[data-dlg-btn="0"]'); // Tiếp tục chỉnh sửa
      await sBN.page.waitForSelector('#btn-scr-next');

      // Proceed to intake form (MAU-DA-LIEU)
      await sBN.page.click('#btn-scr-next');
      await sBN.page.waitForSelector('#intake-main-form');
      await sBN.page.selectOption('#q-q_symptom', 'Ngứa da (mẫu)');
      // Check conditional parent/child
      await sBN.page.locator('input[name="q_q_has_flare"][value="Không"]').check();
      assert((await sBN.page.locator('#q-q_flare_detail').count()) === 0, 'Hidden child must not render');
      await sBN.page.locator('input[name="q_q_has_flare"][value="Có"]').check();
      await sBN.page.waitForSelector('#q-q_flare_detail');
      await sBN.page.fill('#q-q_flare_detail', 'Vùng cẳng tay trái, mô tả mẫu HS-01');
      await sBN.page.selectOption('#q-q_duration', '1–4 tuần (mẫu)');
      await sBN.page.fill('#q-q_note', 'Ghi chú ban đầu mẫu');

      // Add 2 preview images
      await sBN.page.click('#btn-add-mock-photo');
      await sBN.page.click('#btn-add-mock-photo');

      // Review -> Browser Back step-by-step: Review -> Form (draft kept, no dialog) -> Screening (answers kept, no dialog) -> Leave (unsaved dialog!)
      await sBN.page.click('#btn-go-review');
      await sBN.page.waitForSelector('[data-edit-group="sec-2"]');
      assert(new URL(sBN.page.url()).pathname === '/patient/intake/review', 'Review step should be at /patient/intake/review');

      await sBN.page.goBack();
      await sBN.page.waitForSelector('#intake-main-form');
      assert(new URL(sBN.page.url()).pathname === '/patient/intake/form', 'Browser Back from Review must go to Form');
      assert((await sBN.page.locator('#dlg-title').count()) === 0, 'Browser Back from Review to Form must NOT show unsaved dialog');
      assert(
        (await sBN.page.inputValue('#q-q_flare_detail')) === 'Vùng cẳng tay trái, mô tả mẫu HS-01',
        'Browser Back from Review to Form must preserve answers'
      );
      assert((await sBN.page.locator('[data-rm-preimg]').count()) === 2, 'Browser Back from Review to Form must preserve 2 selected images');

      await sBN.page.goBack();
      await sBN.page.waitForSelector('#screening-form');
      assert(new URL(sBN.page.url()).pathname === '/patient/intake', 'Browser Back from Form must go to Screening');
      assert((await sBN.page.locator('#dlg-title').count()) === 0, 'Browser Back from Form to Screening must NOT show unsaved dialog');
      assert(
        await sBN.page.locator('input[name="sq_group"][value="Biểu hiện ngoài da (mẫu)"]').isChecked(),
        'Browser Back to Screening must preserve screening choice'
      );

      // Browser Back actually leaving the intake flow MUST show unsaved-changes confirmation!
      await sBN.page.goBack();
      await sBN.page.waitForSelector('#dlg-title');
      assert((await sBN.page.textContent('#dlg-title')).includes('chưa lưu'), 'Leaving intake via Browser Back must prompt unsaved confirmation');
      await sBN.page.click('[data-dlg-btn="0"]'); // Tiếp tục chỉnh sửa
      await sBN.page.waitForSelector('#screening-form');
      assert(
        await sBN.page.locator('input[name="sq_group"][value="Biểu hiện ngoài da (mẫu)"]').isChecked(),
        'Staying after Browser Back cancel must keep screening answers'
      );

      // Re-enter Form -> Review -> click Sửa on section 2 -> must return to form focused on section 2 & preserve data
      await sBN.page.click('#btn-scr-next');
      await sBN.page.waitForSelector('#intake-main-form');
      assert((await sBN.page.inputValue('#q-q_flare_detail')) === 'Vùng cẳng tay trái, mô tả mẫu HS-01', 'Re-entering Form must preserve draft');
      await sBN.page.click('#btn-go-review');
      await sBN.page.waitForSelector('[data-edit-group="sec-2"]');
      await sBN.page.click('[data-edit-group="sec-2"]');
      await sBN.page.waitForSelector('#section-sec-2');
      assert(
        (await sBN.page.inputValue('#q-q_flare_detail')) === 'Vùng cẳng tay trái, mô tả mẫu HS-01',
        'Draft data must be preserved after clicking Sửa'
      );
      await sBN.page.fill('#q-q_note', 'Ghi chú đã sửa qua nút Sửa ở trang Xem lại');
      await sBN.page.click('#btn-go-review');
      await sBN.page.waitForSelector('#btn-submit-intake');

      // Mock business error on POST /api/proto/records ONCE -> verify no pageerror, visible error, button re-enabled, draft+images preserved, retry succeeds!
      let intakeFailOnce = true;
      await sBN.page.route('**/api/proto/records', async (route) => {
        if (route.request().method() === 'POST' && intakeFailOnce) {
          intakeFailOnce = false;
          await route.fulfill({
            status: 200,
            contentType: 'application/json; charset=utf-8',
            body: JSON.stringify({
              code: 1010,
              message: 'Mô phỏng lỗi nghiệp vụ khi gửi phiếu (1010)',
              data: null,
            }),
          });
          return;
        }
        await route.continue();
      });

      await sBN.page.click('#btn-submit-intake');
      await sBN.page.waitForSelector('#rev-err:not([hidden])');
      const revErrTxt = await sBN.page.textContent('#rev-err');
      assert(revErrTxt.includes('1010'), `Review error banner must show mocked error, got: ${revErrTxt}`);
      assert(!(await sBN.page.locator('#btn-submit-intake').isDisabled()), 'Submit intake button must be re-enabled after error');
      const revBodyAfterErr = await sBN.page.textContent('#view-root');
      assert(
        revBodyAfterErr.includes('Ghi chú đã sửa qua nút Sửa') && revBodyAfterErr.includes('hs01-anh-mau-1.png') && revBodyAfterErr.includes('hs01-anh-mau-2.png'),
        'Answers and selected images must remain intact on Review after submit error'
      );

      // Retry submit -> succeeds and creates HS-01
      await sBN.page.click('#btn-submit-intake');
      await sBN.page.unroute('**/api/proto/records');

      // Attach Images step: simulate partial failure on image 2, then retry missing
      await sBN.page.waitForSelector('#btn-upload-and-attach');
      const attachTitle = await sBN.page.textContent('h1');
      assert(attachTitle.includes('HS-01'), `Created record must be HS-01, got: ${attachTitle}`);
      await sBN.page.check('#chk-sim-fail');
      await sBN.page.click('#btn-upload-and-attach');
      await sBN.page.waitForTimeout(200);
      const row0 = await sBN.page.textContent('[data-attach-row="0"]');
      const row1 = await sBN.page.textContent('[data-attach-row="1"]');
      assert(row0.includes('Đã tải lên') && row0.includes('Đã gắn vào câu trả lời'), `Row 0 expected uploaded+attached: ${row0}`);
      assert(row1.includes('Đã tải lên') && row1.includes('Gắn thất bại'), `Row 1 expected uploaded+failed: ${row1}`);

      // Retry missing using SAME uploaded file ID
      await sBN.page.click('#btn-upload-and-attach');
      await sBN.page.waitForTimeout(200);
      const row1After = await sBN.page.textContent('[data-attach-row="1"]');
      assert(row1After.includes('Đã gắn vào câu trả lời'), `Row 1 should succeed on retry: ${row1After}`);

      await sBN.page.click('#btn-open-created-rec');
      await sBN.page.waitForSelector('#rec-status-badge');
      assert((await sBN.page.textContent('#rec-status-badge')).includes('Chờ tiếp nhận'), 'HS-01 should be Chờ tiếp nhận');

      // After successful submit, Browser Back MUST NOT reopen Review/Form/Submit steps -> lands on /patient/records
      await sBN.page.goBack();
      await sBN.page.waitForSelector('#btn-create-intake');
      assert(new URL(sBN.page.url()).pathname === '/patient/records', 'Browser Back after submit must land on /patient/records, not intake');
      assert((await sBN.page.locator('#btn-submit-intake').count()) === 0, 'Submit step must not reopen on Browser Back');
      await checkNoHorizontalOverflow(sBN.page, `${modeName}:bn-hs01`);
    });

    // T4: ĐD Queue filter -> HS-01 Overview/Answers/Images + Viewer focus + Back restores filter + Scope 1009
    await step('T4 · ĐD rà HS-01 (tổng quan/câu trả lời/ảnh), khôi phục lọc & chặn ngoài phạm vi', async () => {
      if (isMobile) {
        await sDD.page.click('#btn-mobile-filter');
        await sDD.page.waitForSelector('#mob-q-status');
        await sDD.page.selectOption('#mob-q-status', 'pending');
        await sDD.page.click('[data-dlg-btn="1"]'); // Áp dụng
      } else {
        await sDD.page.selectOption('#q-filter-status', 'pending');
      }
      await sDD.page.locator('[data-open-record-btn="HS-01"]:visible').first().waitFor();
      await sDD.page.locator('[data-open-record-btn="HS-01"]:visible').first().click();
      await sDD.page.waitForSelector('#rec-status-badge');

      // Nurse must NOT have Accept/Order/Complete buttons
      assert((await sDD.page.locator('#btn-rec-accept').count()) === 0, 'Nurse must not see Tiếp nhận');
      assert((await sDD.page.locator('#btn-rec-complete').count()) === 0, 'Nurse must not see Hoàn tất');

      // Switch to Answers and Images
      if (isMobile) {
        await sDD.page.selectOption('#mob-rec-tab', 'answers');
      } else {
        await sDD.page.click('[data-rec-tab="answers"]');
      }
      await sDD.page.waitForSelector('#record-tab-content');
      assert(
        (await sDD.page.textContent('#record-tab-content')).includes('Ghi chú đã sửa qua nút Sửa'),
        'Nurse must see BN An updated answer'
      );

      if (isMobile) {
        await sDD.page.selectOption('#mob-rec-tab', 'images');
      } else {
        await sDD.page.click('[data-rec-tab="images"]');
      }
      await sDD.page.waitForSelector('[data-view-img]');
      const firstThumb = sDD.page.locator('[data-view-img]').first();
      await firstThumb.click();
      await sDD.page.waitForSelector('#img-viewer-box img');
      await sDD.page.click('[data-dlg-btn="0"]'); // Đóng ảnh
      await sDD.page.waitForTimeout(100);
      const focusedAttr = await sDD.page.evaluate(() => document.activeElement?.getAttribute('data-view-img'));
      assert(Boolean(focusedAttr), 'Closing Image Viewer must restore focus to thumbnail button');

      // Back to Queue restores filter 'Chờ tiếp nhận'
      await sDD.page.click('#btn-record-back');
      await sDD.page.waitForSelector('#btn-queue-reload');
      const queueHeaderText = await sDD.page.textContent('#view-root');
      assert(queueHeaderText.includes('Chờ tiếp nhận'), 'Back to Queue must restore Chờ tiếp nhận filter');

      // Direct open out-of-scope HS-06 -> 1009 denied
      await sDD.page.goto(`${baseUrl}/records/HS-06`, { waitUntil: 'networkidle' });
      const deniedText = await sDD.page.textContent('#view-root');
      assert(deniedText.includes('1009'), 'Nurse opening out-of-scope HS-06 must be denied with 1009');
      await sDD.page.click('#btn-rec-back-err');
      await sDD.page.waitForSelector('#btn-queue-reload');
      await checkNoHorizontalOverflow(sDD.page, `${modeName}:dd-queue`);
    });

    // T5: BS Patient Search (duplicate names + empty->Create + 9996) -> History -> HS-01 + Concurrency (BS Minh vs BS Vy) + ĐD Reload!
    await step('T5 · BS Tìm BN → Lịch sử → Tiếp nhận tranh chấp (BS Minh vs BS Vy) & ĐD tải lại', async () => {
      await sBS1.page.click('#btn-open-patient-search');
      await sBS1.page.waitForSelector('#ps-keyword');

      // Empty search -> Create Patient -> Duplicate phone 9996 -> Back to search
      await sBS1.page.fill('#ps-keyword', 'KhongCoNguoiNay');
      await sBS1.page.click('#btn-ps-submit');
      await sBS1.page.waitForSelector('#btn-open-create-pat');
      await sBS1.page.click('#btn-open-create-pat');
      await sBS1.page.fill('#cp-name', 'Người Trùng Số');
      await sBS1.page.fill('#cp-phone', '0900000123');
      await sBS1.page.click('#btn-cp-save');
      await sBS1.page.waitForSelector('#btn-dup-back-search');
      assert((await sBS1.page.textContent('#view-root')).includes('9996'), 'Duplicate phone must report 9996');
      await sBS1.page.click('#btn-dup-back-search');

      // Search Nguyễn Mẫu An -> 2 results with different masked phones
      await sBS1.page.fill('#ps-keyword', 'Nguyễn Mẫu An');
      await sBS1.page.click('#btn-ps-submit');
      await sBS1.page.waitForSelector('[data-open-pat-history="usr-bn-an"]');
      const searchText = await sBS1.page.textContent('#view-root');
      assert(searchText.includes('••••0123') && searchText.includes('••••0456'), 'Both duplicate-name patients must appear with distinct masked phones');
      await checkPrivacyHygiene(sBS1.page, `${modeName}:bs-search`);

      // Open BN An History -> verify Doctor "Tạo phiếu khám" entry preserves Patient History origin -> Open HS-01 -> Back to History -> Back to Search restores keyword!
      await sBS1.page.click('[data-open-pat-history="usr-bn-an"]');
      await sBS1.page.waitForSelector('#btn-doc-new-intake');
      await sBS1.page.click('#btn-doc-new-intake');
      await sBS1.page.waitForSelector('#screening-form');
      await sBS1.page.click('#btn-intake-cancel');
      await sBS1.page.waitForSelector('[data-open-hist-rec="HS-01"]');
      assert((await sBS1.page.textContent('#btn-ph-back')).includes('Quay lại kết quả'), 'Returning from Doctor intake to History must preserve Search parent origin');

      await sBS1.page.click('[data-open-hist-rec="HS-01"]');
      await sBS1.page.waitForSelector('#btn-record-back');
      assert((await sBS1.page.textContent('#btn-record-back')).includes('Quay lại lịch sử bệnh nhân'), 'Back label must reflect Patient History origin');
      await sBS1.page.click('#btn-record-back');
      await sBS1.page.waitForSelector('#btn-ph-back');
      assert((await sBS1.page.textContent('#btn-ph-back')).includes('Quay lại kết quả'), 'History Back label must reflect Search origin');
      await sBS1.page.click('#btn-ph-back');
      await sBS1.page.waitForSelector('#ps-keyword');
      assert((await sBS1.page.inputValue('#ps-keyword')) === 'Nguyễn Mẫu An', 'Search keyword must restore after returning from History');

      // Re-open HS-01 for BS Minh AND simultaneously open HS-01 for BS Vy
      await sBS1.page.click('[data-open-pat-history="usr-bn-an"]');
      await sBS1.page.waitForSelector('[data-open-hist-rec="HS-01"]');
      await sBS1.page.click('[data-open-hist-rec="HS-01"]');
      await sBS1.page.waitForSelector('#btn-rec-accept');

      await sBS2.page.click('#btn-queue-reload');
      await sBS2.page.locator('[data-open-record-btn="HS-01"]:visible').first().waitFor();
      await sBS2.page.locator('[data-open-record-btn="HS-01"]:visible').first().click();
      await sBS2.page.waitForSelector('#btn-rec-accept');

      // BS Minh accepts -> Đang khám
      await sBS1.page.click('#btn-rec-accept');
      await sBS1.page.waitForSelector('#btn-rec-complete');
      assert((await sBS1.page.textContent('#rec-status-badge')).includes('Đang khám'), 'BS Minh must see Đang khám');
      assert((await sBS1.page.textContent('#rec-header-doctor')).includes('BS Minh'), 'Assigned doctor must be BS Minh');

      // BS Vy tries to accept from stale open screen -> 1010 conflict, reloads & locks orders/complete
      await sBS2.page.click('#btn-rec-accept');
      await sBS2.page.waitForSelector('.notice-warn[role="alert"]');
      const conflictTxt = await sBS2.page.textContent('.notice-warn[role="alert"]');
      assert(conflictTxt.includes('BS Minh'), `BS Vy must see conflict naming BS Minh, got: ${conflictTxt}`);
      assert((await sBS2.page.locator('#btn-rec-complete').count()) === 0, 'BS Vy must NOT see Hoàn tất');
      if (isMobile) {
        await sBS2.page.selectOption('#mob-rec-tab', 'orders');
      } else {
        await sBS2.page.click('[data-rec-tab="orders"]');
      }
      assert((await sBS2.page.locator('#btn-open-rx-form').count()) === 0, 'BS Vy must NOT see Tạo toa');

      // ĐD Linh reloads browser page -> sees HS-01 updated to Đang khám & BS Minh!
      await sDD.page.reload({ waitUntil: 'networkidle' });
      await sDD.page.waitForSelector('#btn-queue-reload');
      if (isMobile) {
        await sDD.page.click('#btn-mobile-filter');
        await sDD.page.waitForSelector('#mob-q-status');
        await sDD.page.selectOption('#mob-q-status', 'in_progress');
        await sDD.page.click('[data-dlg-btn="1"]');
      } else {
        await sDD.page.selectOption('#q-filter-status', 'in_progress');
      }
      await sDD.page.locator('[data-open-record-btn="HS-01"]:visible').first().waitFor();
      const ddQueueTxt = await sDD.page.textContent('#view-root');
      assert(ddQueueTxt.includes('HS-01') && ddQueueTxt.includes('BS Minh'), 'After reload, DD must see HS-01 assigned to BS Minh in Đang khám');
    });

    // T6: BN UAS7 (4/7 incomplete week + duplicate/future check) & Lesions -> BS/ĐD read in HS-01
    await step('T6 · BN ghi UAS7 (4/7 thiếu ngày) & Tổn thương; BS/ĐD đọc từ HS-01', async () => {
      await navTo(sBN.page, isMobile, 'Theo dõi · UAS7');
      await sBN.page.waitForSelector('#btn-uas-log-today');
      await sBN.page.click('#btn-uas-log-today');
      await sBN.page.waitForSelector('#uas-date');

      // Future date blocked
      await sBN.page.fill('#uas-date', '2099-12-31');
      await sBN.page.click('#btn-uas-save');
      await sBN.page.waitForSelector('#uas-err:not([hidden])');

      // Log today
      await sBN.page.fill('#uas-date', today);
      await sBN.page.selectOption('#uas-iss', '2');
      await sBN.page.selectOption('#uas-hss', '1');
      await sBN.page.click('#btn-uas-save');
      await sBN.page.waitForSelector('.week-grid');
      const weekTxt = await sBN.page.textContent('#view-root');
      assert(weekTxt.includes('4/7 ngày đã ghi'), `Week view must show 4/7 ngày đã ghi, got: ${weekTxt}`);
      assert(weekTxt.includes('Tuần chưa đủ dữ liệu'), 'Week view must warn Tuần chưa đủ dữ liệu');
      assert((await sBN.page.locator('.day-card.missing').count()) === 3, 'Must mark exactly 3 days as Chưa ghi');

      // Duplicate day blocked + Cancel with unsaved guard returns to exact week
      await sBN.page.click('#btn-uas-log-today');
      await sBN.page.fill('#uas-date', today);
      await sBN.page.click('#btn-uas-save');
      await sBN.page.waitForSelector('#uas-err:not([hidden])');
      await sBN.page.click('#btn-uas-cancel');
      await sBN.page.waitForSelector('[data-dlg-btn="1"]');
      await sBN.page.click('[data-dlg-btn="1"]'); // Bỏ thay đổi -> quay về đúng tuần đang xem
      await sBN.page.waitForSelector('.week-grid');

      // Lesions: Episode -> Location -> Photo Timeline
      await navTo(sBN.page, isMobile, 'Theo dõi · Tổn thương');
      await sBN.page.waitForSelector('#ep-name');
      await sBN.page.selectOption('#ep-rec', 'HS-01');
      await sBN.page.fill('#ep-name', 'Đợt A (mẫu)');
      await sBN.page.click('#btn-add-ep');
      await sBN.page.waitForSelector('#loc-part');
      await sBN.page.fill('#loc-part', 'Cẳng tay trái');
      await sBN.page.click('#btn-add-loc');
      await sBN.page.waitForSelector('[data-open-loc]');
      await sBN.page.locator('[data-open-loc]').first().click();
      await sBN.page.waitForSelector('#btn-save-lp');
      await sBN.page.click('#btn-save-lp');
      await sBN.page.waitForSelector('#lesion-photo-grid img');

      // BS Minh reads UAS7 & Lesions directly from HS-01
      if (isMobile) {
        await sBS1.page.selectOption('#mob-rec-tab', 'uas7');
      } else {
        await sBS1.page.click('[data-rec-tab="uas7"]');
      }
      await sBS1.page.waitForSelector('#record-tab-content[data-active-tab="uas7"] .week-grid');
      assert((await sBS1.page.textContent('#record-tab-content')).includes('4/7 ngày đã ghi'), 'BS must read 4/7 UAS7 in HS-01');

      if (isMobile) {
        await sBS1.page.selectOption('#mob-rec-tab', 'lesions');
      } else {
        await sBS1.page.click('[data-rec-tab="lesions"]');
      }
      await sBS1.page.waitForSelector('#record-tab-content[data-active-tab="lesions"]');
      const lesTxt = await sBS1.page.textContent('#record-tab-content');
      assert(lesTxt.includes('Đợt A (mẫu)') && lesTxt.includes('Cẳng tay trái'), 'BS must read BN lesion episode & location in HS-01');
    });

    // T7: Prescription + Lab Order (Chờ kết quả -> Fixture -> Đã có kết quả) + Complete + BN Notifications & History
    await step('T7 · BS kê toa/chỉ định → ĐD xem chờ & kết quả → Hoàn tất → BN mở hộp thư & quay lại', async () => {
      if (isMobile) {
        await sBS1.page.selectOption('#mob-rec-tab', 'orders');
      } else {
        await sBS1.page.click('[data-rec-tab="orders"]');
      }
      await sBS1.page.waitForSelector('#btn-open-rx-form');

      // Prescription: Form -> Review -> Back to edit preserves rows -> Review -> Mock error + retry -> Submit
      await sBS1.page.click('#btn-open-rx-form');
      await sBS1.page.waitForSelector('#rx-form');
      await sBS1.page.fill('#rx-note', 'Ghi chú toa kiểm thử HS-01');
      await sBS1.page.click('#btn-rx-review');
      await sBS1.page.waitForSelector('#btn-rx-back-edit');
      await sBS1.page.click('#btn-rx-back-edit');
      assert((await sBS1.page.inputValue('#rx-note')) === 'Ghi chú toa kiểm thử HS-01', 'Back to edit must preserve prescription draft');
      await sBS1.page.click('#btn-rx-review');

      let rxFailOnce = true;
      await sBS1.page.route('**/api/proto/records/HS-01/prescription', async (route) => {
        if (route.request().method() === 'POST' && rxFailOnce) {
          rxFailOnce = false;
          await route.fulfill({
            status: 200,
            contentType: 'application/json; charset=utf-8',
            body: JSON.stringify({ code: 1010, message: 'Mô phỏng lỗi gửi toa (1010)', data: null }),
          });
          return;
        }
        await route.continue();
      });
      await sBS1.page.click('#btn-rx-submit');
      await sBS1.page.waitForSelector('#rx-rev-err:not([hidden])');
      assert((await sBS1.page.textContent('#rx-rev-err')).includes('1010'), 'Prescription error banner must appear');
      assert(!(await sBS1.page.locator('#btn-rx-submit').isDisabled()), 'Prescription submit button must re-enable after error');
      await sBS1.page.click('#btn-rx-submit');
      await sBS1.page.unroute('**/api/proto/records/HS-01/prescription');
      await sBS1.page.waitForSelector('#btn-open-lab-form');

      // Lab Order: Form -> Review -> Mock error + retry -> Submit (Chờ kết quả)
      await sBS1.page.click('#btn-open-lab-form');
      await sBS1.page.waitForSelector('#lab-form');
      await sBS1.page.click('#btn-lab-review');

      let labFailOnce = true;
      await sBS1.page.route('**/api/proto/records/HS-01/lab-orders', async (route) => {
        if (route.request().method() === 'POST' && labFailOnce) {
          labFailOnce = false;
          await route.fulfill({
            status: 200,
            contentType: 'application/json; charset=utf-8',
            body: JSON.stringify({ code: 1010, message: 'Mô phỏng lỗi gửi chỉ định (1010)', data: null }),
          });
          return;
        }
        await route.continue();
      });
      await sBS1.page.click('#btn-lab-submit');
      await sBS1.page.waitForSelector('#lab-rev-err:not([hidden])');
      assert((await sBS1.page.textContent('#lab-rev-err')).includes('1010'), 'Lab order error banner must appear');
      assert(!(await sBS1.page.locator('#btn-lab-submit').isDisabled()), 'Lab order submit button must re-enable after error');
      await sBS1.page.click('#btn-lab-submit');
      await sBS1.page.unroute('**/api/proto/records/HS-01/lab-orders');
      await sBS1.page.waitForSelector('#record-tab-content');
      assert((await sBS1.page.textContent('#record-tab-content')).includes('Chờ kết quả'), 'Lab order must start as Chờ kết quả');

      // ĐD Linh opens HS-01 -> Orders -> confirms Chờ kết quả
      await sDD.page.locator('[data-open-record-btn="HS-01"]:visible').first().click();
      await sDD.page.waitForSelector('#rec-status-badge');
      if (isMobile) {
        await sDD.page.selectOption('#mob-rec-tab', 'orders');
      } else {
        await sDD.page.click('[data-rec-tab="orders"]');
      }
      await sDD.page.waitForSelector('#btn-orders-reload');
      assert((await sDD.page.textContent('#record-tab-content')).includes('Chờ kết quả'), 'DD must see Chờ kết quả before fixture load');

      // Inject lab result fixture (outside Nurse UI!)
      const labFixRes = await fetch(`${baseUrl}/api/proto/fixtures/lab-result`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recordId: 'HS-01' }),
      });
      assert((await labFixRes.json()).code === 1000, 'Lab result fixture injection failed');

      // ĐD Linh clicks Tải lại -> sees Đã có kết quả!
      await sDD.page.click('#btn-orders-reload');
      await sDD.page.waitForTimeout(150);
      const ddOrdersAfter = await sDD.page.textContent('#record-tab-content');
      assert(ddOrdersAfter.includes('Đã có kết quả') && ddOrdersAfter.includes('12.4'), 'DD must see Đã có kết quả (12.4) after reload');

      // BS Minh completes HS-01 with guidance
      await sBS1.page.click('#btn-rec-complete');
      await sBS1.page.waitForSelector('#cmp-guidance');
      await sBS1.page.click('[data-dlg-btn="1"]'); // Xác nhận hoàn tất
      await sBS1.page.waitForTimeout(150);
      assert((await sBS1.page.textContent('#rec-status-badge')).includes('Đã hoàn tất'), 'HS-01 must become Đã hoàn tất');

      // BN An opens Notifications -> Mark read -> Open HS-01 -> Sees guidance/rx/lab -> Back to Notifications!
      await sBN.page.click('#btn-header-notifications');
      await sBN.page.waitForSelector('#btn-noti-open');
      if (await sBN.page.locator('#btn-noti-read').count()) {
        await sBN.page.click('#btn-noti-read');
        await sBN.page.waitForTimeout(120);
      }
      await sBN.page.click('#btn-noti-open');
      await sBN.page.waitForSelector('#rec-status-badge');
      assert((await sBN.page.textContent('#rec-status-badge')).includes('Đã hoàn tất'), 'BN must see Đã hoàn tất');
      assert((await sBN.page.textContent('#btn-record-back')).includes('Quay lại thông báo'), 'Back button must say Quay lại thông báo');

      if (isMobile) {
        await sBN.page.selectOption('#mob-rec-tab', 'orders');
      } else {
        await sBN.page.click('[data-rec-tab="orders"]');
      }
      const bnOrdersTxt = await sBN.page.textContent('#record-tab-content');
      assert(bnOrdersTxt.includes('Sản phẩm mẫu 1') && bnOrdersTxt.includes('12.4'), 'BN must see prescription & lab result');

      await sBN.page.click('#btn-record-back');
      await sBN.page.waitForSelector('#noti-detail-panel');

      // After completion, UAS7 write must be locked for BN An
      await navTo(sBN.page, isMobile, 'Theo dõi · UAS7');
      await sBN.page.waitForSelector('.week-grid');
      assert((await sBN.page.locator('#btn-uas-log-today').count()) === 0, 'UAS7 write button must be locked after HS-01 completed');
    });

    // T8: Browser Back, Direct URL Open, Fallback Origins, Overflow & Privacy Checks
    await step('T8 · Browser Back, mở trực tiếp /records/HS-01, responsive & kiểm tra riêng tư', async () => {
      // Direct open /records/HS-01 as BS Minh -> fallback Back label must be Quay lại hàng đợi
      await sBS1.page.goto(`${baseUrl}/records/HS-01`, { waitUntil: 'networkidle' });
      await sBS1.page.waitForSelector('#btn-record-back');
      assert((await sBS1.page.textContent('#btn-record-back')).includes('Quay lại hàng đợi'), 'Direct open fallback for BS must be Quay lại hàng đợi');
      await sBS1.page.click('#btn-record-back');
      await sBS1.page.waitForSelector('#btn-queue-reload');

      // Direct open /records/HS-01 as BN An -> fallback Back label must be Quay lại hồ sơ của tôi
      await sBN.page.goto(`${baseUrl}/records/HS-01`, { waitUntil: 'networkidle' });
      await sBN.page.waitForSelector('#btn-record-back');
      assert((await sBN.page.textContent('#btn-record-back')).includes('Quay lại hồ sơ của tôi'), 'Direct open fallback for BN must be Quay lại hồ sơ của tôi');
      await sBN.page.click('#btn-record-back');
      await sBN.page.waitForSelector('#btn-create-intake');

      // Browser Back from HS-01 opened via My Records
      await sBN.page.locator('[data-open-rec-btn="HS-01"]').first().click();
      await sBN.page.waitForSelector('#rec-status-badge');
      await sBN.page.goBack();
      await sBN.page.waitForSelector('#btn-create-intake');

      // Queue page 2 restoration on Back (BS Minh)
      await sBS1.page.click('#q-next');
      await sBS1.page.waitForTimeout(150);
      assert((await sBS1.page.textContent('.pagination')).includes('Trang 2/'), 'Queue should be on page 2');
      await sBS1.page.locator('[data-open-record-btn]:visible').first().click();
      await sBS1.page.waitForSelector('#btn-record-back');
      await sBS1.page.click('#btn-record-back');
      await sBS1.page.waitForSelector('#btn-queue-reload');
      assert((await sBS1.page.textContent('.pagination')).includes('Trang 2/'), 'Back from record must restore Queue page 2');

      await checkNoHorizontalOverflow(sBN.page, `${modeName}:final-bn`);
      await checkNoHorizontalOverflow(sBS1.page, `${modeName}:final-bs`);
      await checkPrivacyHygiene(sBN.page, `${modeName}:final-bn`);
      await checkPrivacyHygiene(sDD.page, `${modeName}:final-dd`);
    });
  } finally {
    for (const ctx of contexts) {
      await ctx.close();
    }
  }

  return results;
}

async function main() {
  const pw = await loadPlaywright();
  const executablePath = resolveExecutablePath();
  const server = createPrototypeServer();

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`Prototype verification server started at ${baseUrl}`);
  console.log(`Chromium executable: ${executablePath || '(Playwright default)'}`);

  let browser;
  const allResults = [];
  try {
    browser = await pw.chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
    });

    console.log('\n=== DESKTOP VERIFICATION (1440x900) ===');
    allResults.push(...(await runSuiteForViewport(browser, baseUrl, 'desktop', { width: 1440, height: 900 })));

    console.log('\n=== MOBILE VERIFICATION (390x844) ===');
    allResults.push(...(await runSuiteForViewport(browser, baseUrl, 'mobile', { width: 390, height: 844 })));

    const passed = allResults.filter((r) => r.status === 'PASS').length;
    console.log(`\nSUMMARY: ${passed}/${allResults.length} test groups PASSED across Desktop & Mobile.`);
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err);
  process.exit(1);
});
