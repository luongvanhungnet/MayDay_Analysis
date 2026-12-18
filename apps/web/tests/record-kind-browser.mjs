import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
import {recordKindLabel} from '../public/views/record-kind.js';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web = createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise((resolve) => web.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH} : {})});
try {
  for (const width of [1440,390]) {
    const page = await browser.newPage({viewport:{width,height:950}});
    const errors = [];
    const scoreRequests = [];
    page.on('pageerror',(err)=>errors.push(err.message));
    const doctor = {user_id:3,role_id:2,full_name:'Bác sĩ Mẫu',phone:'0900000003',is_active:1};
    const kindOf = {211:'TUY_CHINH',212:'CAP',213:'MAN'};
    const record = (id) => ({record_type:kindOf[id],medical_record_id:Number(id),patient_id:8,patient_name:'Bệnh nhân Mẫu',assigned_doctor_id:3,status:'in_progress'});
    await page.route('**/api/**',async (route) => {
      const u = new URL(route.request().url());
      let data = [];
      if (u.pathname === '/api/health') data = {native_schema:true};
      else if (u.pathname === '/api/auth/login') data = {token:'demo-token',refresh_token:'demo-refresh',user_info:doctor};
      else if (u.pathname === '/api/profile') data = doctor;
      else if (u.pathname === '/api/medical_records/all') data = {items:Object.keys(kindOf).map(record),page:1,total:3,limit:6};
      else if (u.pathname === '/api/medical_records/patients/8') data = Object.keys(kindOf).map(record);
      else if (u.pathname === '/api/medical_records/intake') data = {templates:[{code:'MAU',name:'Mẫu khám'}],can_submit:true,screening:{ma_mau:1,phan:[]}};
      else if (/^\/api\/medical_records\/21[123](?:\/summary)?$/.test(u.pathname)) data = record(u.pathname.split('/')[3]);
      else if (u.pathname.includes('/api/uas7-scores/week/')) {
        scoreRequests.push(u.searchParams.get('medical_record_id'));
        data = {patient_id:8,items:[]};
      }
      await route.fulfill({json:{code:'1000',message:'OK',data}});
    });
    // Login into the mounted project, then use the same role routes as in production.
    await page.goto('http://127.0.0.1:'+web.address().port+'/login');
    await page.fill('#login-phone','0900000003');
    await page.fill('#login-password','Demo@123');
    await page.click('#btn-login-submit');
    await page.waitForURL('**/staff/queue');
    const router = '/'+JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../dist/build-manifest.json',import.meta.url),'utf8')).files.find((f)=>f.endsWith('/router.js'));
    const go = (target) => page.evaluate(([modulePath,target])=>import(modulePath).then((m)=>m.navigate(target)),[router,target]);
    for (const id of [211,212,213]) {
      await go('/records/'+id);
      assert.equal(await page.locator('#rec-record-kind').textContent(),recordKindLabel(kindOf[id]));
      if (width < 820) await page.selectOption('#mob-rec-tab','uas7'); else await page.click('[data-rec-tab="uas7"]');
      await page.waitForSelector('#record-tab-content[data-active-tab="uas7"]');
      if (id === 213) await page.locator('#btn-rec-uas-add').waitFor({state:'visible'});
      else {
        await page.getByText('Nhật ký UAS7 chỉ áp dụng cho hồ sơ loại Mạn tính',{exact:true}).waitFor();
        await page.getByText('Loại hồ sơ hiện tại: '+recordKindLabel(kindOf[id])+'.',{exact:false}).waitFor();
        assert.equal(await page.locator('#btn-rec-uas-add').count(),0);
        if (id === 211 && width === 1440 && process.env.MAYDAY_SCREENSHOT_DIR) {
          await page.screenshot({path:process.env.MAYDAY_SCREENSHOT_DIR+'/MayDay-Loai-Benh-An-UAS7.png'});
        }
      }
    }
    assert(scoreRequests.length > 0 && scoreRequests.every((id)=>id === '213'), 'Only the mạn tính record may request UAS7 data');
    await go('/staff/patients/8');
    await page.click('#btn-doc-new-intake');
    const type = page.getByLabel('Loại bệnh án do bác sĩ chọn',{exact:true});
    await type.selectOption('MAN');
    assert.equal(await type.getAttribute('aria-describedby'),'native-record-type-help');
    assert((await page.locator('#native-record-type-help').textContent()).includes('chỉ loại Mạn tính'));
    assert(await page.locator('#native-template-field').isHidden());
    await type.selectOption('TUY_CHINH');
    assert(await page.locator('#native-template-field').isVisible());
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS '+width+'px: explicit native type, UAS7 gate, and doctor intake type selector.');
  }
} finally {await browser.close();web.close();}
