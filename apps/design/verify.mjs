import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createDesignServer } from './server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

const DEFAULT_PW_MODULE = '/home/devadmin/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs';
const DEFAULT_CHROMIUM =
  '/home/devadmin/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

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
      // fallback next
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

/* --- Color Contrast Utilities (WCAG 2.1) --- */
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
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/* --- 1. Static Artifact & 100-Row Matrix Verification --- */
function verifyArtifactsAndMarkdownMatrix() {
  const requiredFiles = [
    'index.html',
    'tokens.css',
    'styles.css',
    'app.js',
    'server.mjs',
    'data/matrix-data.js',
    'data/screens-data.js',
    'DESIGN_SPEC.md',
    'STATE_CATALOGUE.md',
    'API_UI_MATRIX.md',
    'DESIGN_REVIEW_REPORT.md',
  ];
  for (const rel of requiredFiles) {
    assert(fs.existsSync(path.join(__dirname, rel)), `Missing required deliverable: apps/design/${rel}`);
  }

  const screenFlowPath = path.join(REPO_ROOT, 'docs/SCREEN_FLOW.md');
  const screenFlowMd = fs.readFileSync(screenFlowPath, 'utf8');
  const matrixSection = screenFlowMd.split('## Ma trận màn hình và API')[1].split('## Điểm cuối vận hành ngoài điều hướng')[0];
  const sfMatches = [...matrixSection.matchAll(/\|\s*\[`([A-Z]+)\s+(\/api\/[^`]+)`\]/g)];
  const sfEndpoints = sfMatches.map((m) => `${m[1]} ${m[2]}`);
  assert(sfEndpoints.length === 100, `Expected 100 endpoints in SCREEN_FLOW.md, found ${sfEndpoints.length}`);

  const designMatrixMd = fs.readFileSync(path.join(__dirname, 'API_UI_MATRIX.md'), 'utf8');
  const businessPart = designMatrixMd.split('## 11. Ngoài phạm vi 100 thao tác')[0];
  const opPart = designMatrixMd.split('## 11. Ngoài phạm vi 100 thao tác')[1] || '';
  const mdMatches = [...businessPart.matchAll(/^\|\s*(\d+)\s*\|\s*`([A-Z]+)\s+(\/api\/[^`]+)`/gm)];
  assert(mdMatches.length === 100, `Expected 100 rows in API_UI_MATRIX.md, found ${mdMatches.length}`);

  const mdEndpoints = mdMatches.map((m) => `${m[2]} ${m[3]}`);
  for (let i = 0; i < 100; i++) {
    assert(
      mdEndpoints[i] === sfEndpoints[i],
      `Row #${i + 1} mismatch between API_UI_MATRIX.md (${mdEndpoints[i]}) and SCREEN_FLOW.md (${sfEndpoints[i]})`
    );
  }
  assert(!mdEndpoints.some((e) => e.includes('/api/health')), 'Operational /api/health must not be in the 100 business rows');
  assert(!mdEndpoints.some((e) => e.includes('/api/testing/identity')), 'Operational /api/testing/identity must not be in the 100 business rows');
  assert(opPart.includes('GET /api/health') && opPart.includes('/api/testing/identity'), 'Operational endpoints must be documented separately in section 11');

  return sfEndpoints;
}

async function checkNoHorizontalOverflow(page, label) {
  const m = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  assert(m.scrollW <= m.innerW + 2, `${label}: Horizontal overflow (${m.scrollW} > ${m.innerW})`);
}

async function checkHeaderBoundingBoxes(page, viewportWidth, label) {
  const report = await page.evaluate((vw) => {
    const header = document.getElementById('app-header');
    const hRect = header.getBoundingClientRect();
    const selectors = ['#btn-mobile-menu', '.brand-mark', '.brand-title', '.role-lens-label', '#role-lens-select'];
    const items = [];
    for (const sel of selectors) {
      const el = header.querySelector(sel);
      if (!el) continue;
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      items.push({
        sel,
        left: r.left,
        right: r.right,
        top: r.top,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      });
    }
    return {
      vw,
      headerRect: { left: hRect.left, right: hRect.right, scrollW: header.scrollWidth, clientW: header.clientWidth },
      items,
    };
  }, viewportWidth);

  assert(
    report.headerRect.left >= -1 && report.headerRect.right <= viewportWidth + 1,
    `${label}: Header exceeds viewport (${JSON.stringify(report.headerRect)})`
  );
  assert(
    report.headerRect.scrollW <= report.headerRect.clientW + 1,
    `${label}: Header internal overflow (scrollW=${report.headerRect.scrollW} > clientW=${report.headerRect.clientW})`
  );

  for (const it of report.items) {
    assert(
      it.left >= -1 && it.right <= viewportWidth + 1,
      `${label}: Header child ${it.sel} clipped outside viewport [0..${viewportWidth}]: left=${it.left.toFixed(1)}, right=${it.right.toFixed(1)}`
    );
    if (viewportWidth <= 820 && (it.sel === '#btn-mobile-menu' || it.sel === '#role-lens-select')) {
      assert(
        it.height >= 44 && it.width >= 44,
        `${label}: Mobile touch target ${it.sel} below 44×44px (${it.width.toFixed(1)}×${it.height.toFixed(1)})`
      );
    }
  }

  // Pairwise non-overlap check among independent header siblings (skip parent .brand-mark vs child .brand-title)
  const peers = report.items.filter((i) => i.sel !== '.brand-title');
  for (let i = 0; i < peers.length; i++) {
    for (let j = i + 1; j < peers.length; j++) {
      const a = peers[i];
      const b = peers[j];
      const overlapX = a.right > b.left + 1 && a.left < b.right - 1;
      const overlapY = a.bottom > b.top + 1 && a.top < b.bottom - 1;
      assert(
        !(overlapX && overlapY),
        `${label}: Header elements overlap: ${a.sel} (${JSON.stringify(a)}) vs ${b.sel} (${JSON.stringify(b)})`
      );
    }
  }
}

async function checkAccessibleNames(page, label) {
  const issues = await page.evaluate(() => {
    const bad = [];
    const controls = document.querySelectorAll('button, a[href], input, select, textarea, [role="dialog"]');
    for (const el of controls) {
      if (el.closest('[hidden]') || el.closest('[inert]') || el.getAttribute('aria-hidden') === 'true') continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;

      let name = (el.getAttribute('aria-label') || '').trim();
      if (!name && el.getAttribute('aria-labelledby')) {
        const ref = document.getElementById(el.getAttribute('aria-labelledby'));
        if (ref) name = (ref.textContent || '').trim();
      }
      if (!name && (el.tagName === 'BUTTON' || el.tagName === 'A')) {
        name = (el.textContent || '').trim();
      }
      if (!name && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) {
        if (el.id) {
          const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
          if (lbl) name = (lbl.textContent || '').trim();
        }
        if (!name && el.closest('label')) {
          name = (el.closest('label').textContent || '').trim();
        }
      }
      if (!name) {
        bad.push(`${el.tagName.toLowerCase()}#${el.id || '(no-id)'}.${el.className || ''}`);
      }
    }
    return bad;
  });
  assert(issues.length === 0, `${label}: Missing accessible names on visible controls: ${issues.join(', ')}`);
}

async function main() {
  const results = [];
  const runCheck = async (name, fn) => {
    const t0 = Date.now();
    await fn();
    const ms = Date.now() - t0;
    results.push({ name, status: 'PASS', ms });
    console.log(`  [PASS] ${name} (${ms}ms)`);
  };

  console.log('=== DrMayDay Step 2 Design Verification ===');

  let sfEndpoints = [];
  await runCheck('1. Static artifacts & 100-row API_UI_MATRIX.md vs SCREEN_FLOW.md', async () => {
    sfEndpoints = verifyArtifactsAndMarkdownMatrix();
  });

  const server = createDesignServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/`;

  const playwright = await loadPlaywright();
  const executablePath = resolveExecutablePath();
  const browser = await playwright.chromium.launch({
    headless: true,
    executablePath,
  });

  const ALL_ROUTES = [
    'hs01', 'tokens', 'states', 'matrix',
    'group-1', 'group-2', 'group-3', 'group-4', 'group-5',
    'group-6', 'group-7', 'group-8', 'group-9', 'group-10',
  ];

  try {
    // 2. Direct file:// open check
    await runCheck('2. Direct file:// HTML open without server', async () => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const fileUrl = pathToFileURL(path.join(__dirname, 'index.html')).href;
      await page.goto(fileUrl, { waitUntil: 'load' });
      const count = await page.evaluate(() => window.DRMAYDAY_DESIGN_DATA.MATRIX_ROWS.length);
      assert(count === 100, `file:// expected 100 matrix rows, got ${count}`);
      assert(errors.length === 0, `file:// pageerror: ${errors.join('; ')}`);
      await ctx.close();
    });

    // 3. Desktop 1440x900 full audit
    const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dPage = await desktopCtx.newPage();
    const dErrors = [];
    dPage.on('pageerror', (e) => dErrors.push(e.message));
    await dPage.goto(baseUrl, { waitUntil: 'networkidle' });

    await runCheck('3. Runtime matrix-data.js exact 100 rows, 10 groups & A1-A10 counts', async () => {
      const info = await dPage.evaluate(() => ({
        rows: window.DRMAYDAY_DESIGN_DATA.MATRIX_ROWS.map((r) => ({
          stt: r.stt,
          groupId: r.groupId,
          scenario: r.scenario,
          api: `${r.method} ${r.path}`,
        })),
        groups: window.DRMAYDAY_DESIGN_DATA.GROUPS,
        ops: window.DRMAYDAY_DESIGN_DATA.OPERATIONAL_ENDPOINTS,
        statesCount: window.DRMAYDAY_DESIGN_DATA.STATE_CATALOGUE.length,
      }));

      assert(info.rows.length === 100, `Expected 100 runtime rows, got ${info.rows.length}`);
      assert(info.groups.length === 10, `Expected 10 groups, got ${info.groups.length}`);
      assert(info.statesCount === 11, `Expected 11 states, got ${info.statesCount}`);
      assert(info.ops.length === 2, `Expected 2 separate operational endpoint entries, got ${info.ops.length}`);

      const expectedGroupCounts = [10, 15, 15, 15, 4, 3, 9, 14, 4, 11];
      info.groups.forEach((g, idx) => {
        const actual = info.rows.filter((r) => r.groupId === g.id).length;
        assert(actual === expectedGroupCounts[idx], `Group ${g.id} expected ${expectedGroupCounts[idx]}, got ${actual}`);
      });

      const expectedScenarioCounts = { A1: 10, A2: 15, A3: 15, A4: 11, A5: 15, A6: 9, A7: 4, A8: 14, A9: 3, A10: 4 };
      for (const [sc, exp] of Object.entries(expectedScenarioCounts)) {
        const actual = info.rows.filter((r) => r.scenario === sc).length;
        assert(actual === exp, `Scenario ${sc} expected ${exp}, got ${actual}`);
      }

      for (let i = 0; i < 100; i++) {
        assert(info.rows[i].api === sfEndpoints[i], `Runtime row #${i + 1} (${info.rows[i].api}) != SCREEN_FLOW (${sfEndpoints[i]})`);
      }
    });

    await runCheck('4. WCAG 2.1 AA contrast check across 14 primary token pairs', async () => {
      const pairs = await dPage.evaluate(() => {
        const cs = window.getComputedStyle(document.documentElement);
        return window.DRMAYDAY_DESIGN_DATA.CONTRAST_PAIRS.map((p) => ({
          name: p.name,
          minRatio: p.minRatio,
          fgHex: cs.getPropertyValue(p.fg).trim(),
          bgHex: cs.getPropertyValue(p.bg).trim(),
        }));
      });
      for (const p of pairs) {
        const ratio = contrastRatio(p.fgHex, p.bgHex);
        assert(
          ratio >= p.minRatio,
          `Contrast FAIL "${p.name}": ${p.fgHex} on ${p.bgHex} = ${ratio.toFixed(2)}:1 (min ${p.minRatio}:1)`
        );
      }
      console.log(`     Verified ${pairs.length} token pairs (lowest ratio: ${Math.min(...pairs.map((p) => contrastRatio(p.fgHex, p.bgHex))).toFixed(2)}:1)`);
    });

    await runCheck('5. Desktop 1440×900 all 14 views, header bounds, no overflow & accessible names', async () => {
      await checkHeaderBoundingBoxes(dPage, 1440, 'desktop-1440');
      for (const route of ALL_ROUTES) {
        await dPage.click(`[data-nav="${route}"]`);
        await dPage.waitForTimeout(30);
        await checkNoHorizontalOverflow(dPage, `desktop/${route}`);
        await checkAccessibleNames(dPage, `desktop/${route}`);
      }
      await dPage.click('[data-nav="matrix"]');
      await dPage.waitForTimeout(30);
      assert((await dPage.locator('#matrix-table tbody tr').count()) === 100, 'Expected 100 rendered matrix rows');
      await dPage.selectOption('#mx-scenario', 'A5');
      assert((await dPage.locator('#matrix-table tbody tr').count()) === 15, 'Filter A5 should show 15 rows');
      await dPage.selectOption('#mx-scenario', 'ALL');
      assert((await dPage.locator('#matrix-table tbody tr').count()) === 100, 'Reset filter should show 100 rows');
    });

    await runCheck('6. Desktop keyboard navigation, overlay focus trap, Escape & State Catalogue focus/Arrow keys', async () => {
      // Skip-link keyboard navigation
      await dPage.goto(baseUrl, { waitUntil: 'networkidle' });
      await dPage.keyboard.press('Tab');
      const skipFocused = await dPage.evaluate(() => document.activeElement?.classList.contains('skip-link'));
      assert(skipFocused, 'First Tab stop must focus skip-link');
      await dPage.keyboard.press('Enter');
      const mainFocused = await dPage.evaluate(() => document.activeElement?.id === 'main-content' || window.location.hash === '#main-content');
      assert(mainFocused, 'Activating skip-link must move focus/target to #main-content');

      // Group 2 modal focus trap + Escape return
      await dPage.click('[data-nav="group-2"]');
      const opener = dPage.locator('[data-open-overlay="revoke-perm"]').first();
      await opener.focus();
      await dPage.keyboard.press('Enter');
      await dPage.waitForSelector('#overlay-root:not([hidden]) [role="dialog"]');

      const insideOnOpen = await dPage.evaluate(() => {
        const dlg = document.querySelector('#overlay-root [role="dialog"]');
        return Boolean(dlg && dlg.contains(document.activeElement));
      });
      assert(insideOnOpen, 'Focus did not move into opened modal dialog');

      for (let i = 0; i < 6; i++) {
        await dPage.keyboard.press('Tab');
        const stillInside = await dPage.evaluate(() => {
          const dlg = document.querySelector('#overlay-root [role="dialog"]');
          return Boolean(dlg && dlg.contains(document.activeElement));
        });
        assert(stillInside, `Focus escaped modal dialog on Tab #${i + 1}`);
      }

      await dPage.keyboard.press('Escape');
      await dPage.waitForSelector('#overlay-root', { state: 'hidden' });
      assert(await opener.evaluate((el) => document.activeElement === el), 'Focus did not return to opener button after Escape');

      // Bug 3 regression: State Catalogue desktop ArrowLeft/ArrowRight wrapping, Enter focus retention, aria-controls/tabpanel
      await dPage.click('[data-nav="states"]');
      const firstStateTab = dPage.locator('#state-tab-loading');
      assert((await firstStateTab.getAttribute('aria-controls')) === 'state-live-preview', 'State tab missing aria-controls');
      assert((await dPage.locator('#state-live-preview').getAttribute('aria-labelledby')) === 'state-tab-loading', 'Tabpanel aria-labelledby mismatch');
      await firstStateTab.focus();
      await dPage.keyboard.press('Enter');
      assert((await dPage.evaluate(() => document.activeElement?.id)) === 'state-tab-loading', 'Enter on desktop state tab must retain focus');

      await dPage.keyboard.press('ArrowRight');
      assert((await dPage.evaluate(() => document.activeElement?.id)) === 'state-tab-empty', 'ArrowRight on state tablist must focus next tab');
      assert((await dPage.locator('#state-tab-empty').getAttribute('aria-selected')) === 'true', 'ArrowRight must select next state tab');
      assert((await dPage.locator('#state-live-preview').getAttribute('aria-labelledby')) === 'state-tab-empty', 'Tabpanel aria-labelledby must update');

      // Wrap backwards from index 1 -> index 0 -> index 10 (accept-conflict)
      await dPage.keyboard.press('ArrowLeft');
      assert((await dPage.evaluate(() => document.activeElement?.id)) === 'state-tab-loading', 'ArrowLeft back to first tab');
      await dPage.keyboard.press('ArrowLeft');
      assert((await dPage.evaluate(() => document.activeElement?.id)) === 'state-tab-accept-conflict', 'ArrowLeft must wrap to last state tab');

      // Group 4 ArrowRight keyboard tab switch
      await dPage.click('[data-nav="group-4"]');
      const firstTab = dPage.locator('[data-demo-tablist] [role="tab"]').first();
      await firstTab.focus();
      await dPage.keyboard.press('ArrowRight');
      assert((await dPage.locator('[data-demo-tablist] [role="tab"]').nth(1).getAttribute('aria-selected')) === 'true', 'ArrowRight did not activate second tab');
    });

    await runCheck('7. Interactive behaviors & Bug 4 regressions (matrix quotes/IME/cursor/no-URL & plain-text escaping)', async () => {
      // Group 2: Facility cascade
      await dPage.click('[data-nav="group-2"]');
      await dPage.selectOption('#cascade-branch', 'b2');
      assert((await dPage.locator('#cascade-dept').inputValue()) === '', 'Changing Branch must clear Dept selection');
      assert((await dPage.locator('#cascade-room').inputValue()) === '', 'Changing Branch must clear Room selection');

      // Group 4: Birth-year range validation, dependent question hide/show, and HTML escaping regression
      await dPage.click('[data-nav="group-4"]');
      await dPage.check('#toggle-year-range');
      assert(await dPage.locator('#year-range-wrap').isVisible(), 'Range inputs should appear');
      await dPage.fill('#bs-year-min', '2002');
      await dPage.fill('#bs-year-max', '1994');
      await dPage.click('#btn-run-year-search');
      assert(await dPage.locator('#year-range-error').isVisible(), 'Invalid year range min > max should show inline error');

      const specialText = '<img src=x onerror=alert(1)> & "ngứa <3>"';
      await dPage.fill('#cond-q2-input', specialText);
      const condCheck = await dPage.evaluate(() => {
        const el = document.getElementById('cond-review-summary');
        return { text: el.textContent, imgCount: el.querySelectorAll('img').length };
      });
      assert(condCheck.imgCount === 0, 'Dependent question preview must not parse user input as HTML');
      assert(condCheck.text.includes(specialText), `Dependent question preview must preserve literal special chars, got: ${condCheck.text}`);

      await dPage.check('#cond-q1-no');
      assert(await dPage.locator('#cond-q2-wrap').isHidden(), 'Child question Q1.1 must hide when parent Q1=No');
      await dPage.check('#cond-q1-yes');
      assert(await dPage.locator('#cond-q2-wrap').isVisible(), 'Child question Q1.1 must reappear when parent Q1=Yes');

      // Group 6: Dynamic prescription & lab rows
      await dPage.click('[data-nav="group-6"]');
      await dPage.click('#btn-add-rx-row');
      assert((await dPage.locator('[data-rx-row]').count()) === 2, 'Should add second prescription row');
      await dPage.click('#btn-add-lab-row');
      assert((await dPage.locator('[data-lab-row]').count()) === 2, 'Should add second lab row');

      // Bug 4 regression: Matrix search with quotes, cursor position, IME composition & no keyword in URL
      await dPage.click('[data-nav="matrix"]');
      const searchInput = dPage.locator('#mx-search');
      await searchInput.focus();
      const quotedQuery = 'Tiếp nhận "HS-01"';
      await searchInput.type(quotedQuery);
      assert((await searchInput.inputValue()) === quotedQuery, `Matrix search truncated quoted string: got "${await searchInput.inputValue()}"`);
      assert((await dPage.evaluate(() => document.activeElement?.id)) === 'mx-search', 'Matrix search lost focus while typing');

      // Cursor preservation when inserting in the middle
      await dPage.evaluate(() => {
        const inp = document.getElementById('mx-search');
        inp.setSelectionRange(4, 4);
      });
      await dPage.keyboard.type('X');
      const midState = await dPage.evaluate(() => {
        const inp = document.getElementById('mx-search');
        return { val: inp.value, selStart: inp.selectionStart, activeId: document.activeElement?.id, href: window.location.href };
      });
      assert(midState.selStart === 5, `Cursor jumped unexpectedly during mid-string edit (expected 5, got ${midState.selStart})`);
      assert(midState.activeId === 'mx-search', 'Focus lost during mid-string edit');
      assert(!decodeURIComponent(midState.href).includes('HS-01') && !decodeURIComponent(midState.href).includes('Tiếp'), `Matrix search leaked keyword into URL: ${midState.href}`);

      // Simulated Vietnamese IME composition sequence
      const imeOk = await dPage.evaluate(() => {
        const inp = document.getElementById('mx-search');
        inp.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        inp.value = 'Tiếp nhậ';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.value = 'Tiếp nhận';
        inp.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'Tiếp nhận' }));
        return {
          val: inp.value,
          focused: document.activeElement === inp,
          rowCount: document.querySelectorAll('#matrix-table tbody tr').length,
        };
      });
      assert(imeOk.focused && imeOk.val === 'Tiếp nhận' && imeOk.rowCount >= 1, `IME composition failed: ${JSON.stringify(imeOk)}`);

      // Clear search and restore 100 rows
      await searchInput.fill('');
      assert((await dPage.locator('#matrix-table tbody tr').count()) === 100, 'Clearing matrix search should restore all 100 rows');
    });

    assert(dErrors.length === 0, `Desktop pageerrors: ${dErrors.join('; ')}`);
    await desktopCtx.close();

    // 4. Mobile 390x844 full audit + Bug 1/2/3 mobile regressions + Desktop resize recovery
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mobileCtx.newPage();
    const mErrors = [];
    mPage.on('pageerror', (e) => mErrors.push(e.message));
    await mPage.goto(baseUrl, { waitUntil: 'networkidle' });

    await runCheck('8. Mobile 390×844 header boxes, closed/open drawer focus trap, resize restore, mobile state select & zero overflow', async () => {
      // Bug 1 regression at 390×844
      await checkHeaderBoundingBoxes(mPage, 390, 'mobile-390x844');

      // Bug 2 regression: closed drawer must be inert, aria-hidden, and unreachable via Tab
      const closedState = await mPage.evaluate(() => {
        const sb = document.getElementById('sidebar-nav');
        return {
          inert: sb.inert === true,
          ariaHidden: sb.getAttribute('aria-hidden'),
          visibility: window.getComputedStyle(sb).visibility,
        };
      });
      assert(closedState.inert && closedState.ariaHidden === 'true' && closedState.visibility === 'hidden', `Closed mobile drawer must be inert & hidden: ${JSON.stringify(closedState)}`);

      for (let i = 0; i < 12; i++) {
        await mPage.keyboard.press('Tab');
        const inClosedDrawer = await mPage.evaluate(() => document.getElementById('sidebar-nav').contains(document.activeElement));
        assert(!inClosedDrawer, `Tab #${i + 1} entered closed mobile drawer!`);
      }

      // Open drawer: verify role=dialog, aria-modal, background inert, Tab/Shift+Tab cycle inside drawer
      await mPage.click('#btn-mobile-menu');
      await mPage.waitForSelector('#sidebar-nav.open');
      const openDrawerMeta = await mPage.evaluate(() => {
        const sb = document.getElementById('sidebar-nav');
        const hdr = document.getElementById('app-header');
        const main = document.getElementById('main-content');
        return {
          role: sb.getAttribute('role'),
          modal: sb.getAttribute('aria-modal'),
          labelledBy: sb.getAttribute('aria-labelledby'),
          hdrInert: hdr.inert === true,
          mainInert: main.inert === true,
          activeId: document.activeElement?.id,
        };
      });
      assert(
        openDrawerMeta.role === 'dialog' && openDrawerMeta.modal === 'true' && openDrawerMeta.labelledBy === 'sidebar-drawer-title' &&
        openDrawerMeta.hdrInert && openDrawerMeta.mainInert && openDrawerMeta.activeId === 'btn-close-mobile-menu',
        `Open mobile drawer ARIA/focus mismatch: ${JSON.stringify(openDrawerMeta)}`
      );

      // Shift+Tab from first item wraps to last item inside drawer
      await mPage.keyboard.press('Shift+Tab');
      const wrappedToLast = await mPage.evaluate(() => {
        const sb = document.getElementById('sidebar-nav');
        return sb.contains(document.activeElement) && document.activeElement.getAttribute('data-nav') === 'group-10';
      });
      assert(wrappedToLast, 'Shift+Tab from first drawer control must wrap to last drawer control (group-10)');

      // Tab from last wraps back to first (#btn-close-mobile-menu), and stays trapped for 22 Tabs
      for (let i = 0; i < 22; i++) {
        await mPage.keyboard.press('Tab');
        const inside = await mPage.evaluate(() => document.getElementById('sidebar-nav').contains(document.activeElement));
        assert(inside, `Tab #${i + 1} escaped open mobile drawer!`);
      }

      // Escape returns focus to #btn-mobile-menu
      await mPage.keyboard.press('Escape');
      assert(await mPage.locator('#btn-mobile-menu').evaluate((el) => document.activeElement === el), 'Escape on drawer must return focus to Menu button');

      // Close button returns focus to #btn-mobile-menu
      await mPage.click('#btn-mobile-menu');
      await mPage.waitForSelector('#sidebar-nav.open');
      await mPage.click('#btn-close-mobile-menu');
      assert(await mPage.locator('#btn-mobile-menu').evaluate((el) => document.activeElement === el), 'Close button on drawer must return focus to Menu button');

      // Selecting a nav item in drawer moves focus to new view's h1
      await mPage.click('#btn-mobile-menu');
      await mPage.waitForSelector('#sidebar-nav.open');
      await mPage.click('#sidebar-nav [data-nav="group-3"]');
      const h1Focused = await mPage.evaluate(() => document.activeElement?.tagName === 'H1');
      assert(h1Focused, 'Selecting nav item from mobile drawer must move focus to new view h1');

      // Resize mobile -> desktop restores sidebar out of inert/hidden
      await mPage.setViewportSize({ width: 1440, height: 900 });
      await mPage.waitForTimeout(60);
      const desktopRestored = await mPage.evaluate(() => {
        const sb = document.getElementById('sidebar-nav');
        return {
          inert: sb.inert === true,
          ariaHidden: sb.getAttribute('aria-hidden'),
          role: sb.getAttribute('role'),
          visibility: window.getComputedStyle(sb).visibility,
        };
      });
      assert(
        !desktopRestored.inert && !desktopRestored.ariaHidden && !desktopRestored.role && desktopRestored.visibility === 'visible',
        `Resizing mobile -> desktop did not restore sidebar: ${JSON.stringify(desktopRestored)}`
      );

      // Resize back to 390×844 restores closed mobile drawer inert state
      await mPage.setViewportSize({ width: 390, height: 844 });
      await mPage.waitForTimeout(60);
      assert(await mPage.evaluate(() => document.getElementById('sidebar-nav').inert === true), 'Resizing back to mobile must re-inert closed drawer');

      // Visit all 14 routes on mobile 390×844
      for (const route of ALL_ROUTES) {
        await mPage.click('#btn-mobile-menu');
        await mPage.waitForSelector('#sidebar-nav.open');
        await mPage.click(`#sidebar-nav [data-nav="${route}"]`);
        await mPage.waitForTimeout(30);
        await checkNoHorizontalOverflow(mPage, `mobile/${route}`);
        await checkAccessibleNames(mPage, `mobile/${route}`);
      }

      // Bug 3 mobile regression: State Catalogue mobile <select> preserves focus on change
      await mPage.click('#btn-mobile-menu');
      await mPage.click('#sidebar-nav [data-nav="states"]');
      const mStateSel = mPage.locator('#mobile-state-select');
      await mStateSel.focus();
      await mStateSel.selectOption('uas7-missing');
      assert((await mPage.evaluate(() => document.activeElement?.id)) === 'mobile-state-select', 'Mobile state select lost focus on change');
      assert((await mPage.locator('#state-live-preview').textContent()).includes('4/7 ngày đã ghi'), 'Mobile state select did not update preview');

      // Group 4 mobile specifics
      await mPage.click('#btn-mobile-menu');
      await mPage.click('#sidebar-nav [data-nav="group-4"]');
      assert(await mPage.locator('.desktop-table-only').first().isHidden(), 'Desktop table must be hidden on 390px mobile');
      assert(await mPage.locator('.mobile-cards-only').first().isVisible(), 'Mobile cards must be visible on 390px mobile');
      assert(await mPage.locator('#g4-mobile-tab-select').isVisible(), 'Mobile tab select must be visible on 390px mobile');

      const filterBtn = mPage.locator('[data-open-overlay="mobile-filter-sheet"]').first();
      await filterBtn.click();
      await mPage.waitForSelector('#overlay-root:not([hidden]) [role="dialog"]');
      await mPage.keyboard.press('Escape');
      await mPage.waitForSelector('#overlay-root', { state: 'hidden' });
      assert(await filterBtn.evaluate((el) => document.activeElement === el), 'Closing mobile filter sheet must return focus to trigger');
    });

    assert(mErrors.length === 0, `Mobile pageerrors: ${mErrors.join('; ')}`);
    await mobileCtx.close();

    // 5. Compact 320px width + Short-Viewport 390x460 (simulated virtual keyboard)
    const kbCtx = await browser.newContext({ viewport: { width: 390, height: 460 } });
    const kbPage = await kbCtx.newPage();
    const kbErrors = [];
    kbPage.on('pageerror', (e) => kbErrors.push(e.message));
    await kbPage.goto(baseUrl, { waitUntil: 'networkidle' });

    await runCheck('9. Mobile short-viewport 390×460 & compact 320×568: header boxes, no overflow, visible input & action area', async () => {
      // Bug 1 regression at 390×460
      await checkHeaderBoundingBoxes(kbPage, 390, 'kb-390x460');

      const formRoutes = [
        { route: 'group-1', inputSel: '#g1-otp', actionSel: '.mock-frame .btn-primary' },
        { route: 'group-5', inputSel: '#g5-note', actionSel: '.mock-frame .btn-primary' },
        { route: 'group-6', inputSel: '#rx-name-1', actionSel: '#btn-add-rx-row' },
      ];

      for (const item of formRoutes) {
        await kbPage.goto(`${baseUrl}#${item.route}`, { waitUntil: 'networkidle' });
        await kbPage.waitForTimeout(30);
        await checkNoHorizontalOverflow(kbPage, `kb-390x460/${item.route}`);

        const headerPos = await kbPage.locator('.app-header').evaluate((el) => window.getComputedStyle(el).position);
        assert(headerPos === 'static', `Header should unstick (position:static) on 390×460, got ${headerPos}`);

        const inp = kbPage.locator(item.inputSel);
        await inp.scrollIntoViewIfNeeded();
        await inp.focus();
        const inpRect = await inp.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, height: r.height };
        });
        assert(
          inpRect.top >= 0 && inpRect.bottom <= 460,
          `Focused input ${item.inputSel} clipped on 390×460 (top=${inpRect.top}, bottom=${inpRect.bottom})`
        );

        const act = kbPage.locator(item.actionSel).first();
        await act.scrollIntoViewIfNeeded();
        const actRect = await act.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, height: r.height };
        });
        assert(
          actRect.top >= 0 && actRect.bottom <= 460 && actRect.height >= 44,
          `Action control ${item.actionSel} not comfortably reachable (>=44px) on 390×460 (rect=${JSON.stringify(actRect)})`
        );
      }

      // Bug 1 extra compact check at 320×568
      await kbPage.setViewportSize({ width: 320, height: 568 });
      await kbPage.goto(`${baseUrl}#hs01`, { waitUntil: 'networkidle' });
      await kbPage.waitForTimeout(40);
      await checkNoHorizontalOverflow(kbPage, 'mobile-320x568/hs01');
      await checkHeaderBoundingBoxes(kbPage, 320, 'mobile-320x568');
    });

    assert(kbErrors.length === 0, `Short-viewport pageerrors: ${kbErrors.join('; ')}`);
    await kbCtx.close();

    console.log(`\nSUMMARY: ${results.length}/${results.length} checks PASSED (Desktop 1440×900, Mobile 390×844, Short-Viewport 390×460, Compact 320×568 & direct file://).`);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error('\nVERIFICATION FAILED:', err.message);
  process.exit(1);
});
