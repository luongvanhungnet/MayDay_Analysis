// Local UI regression; the checked-in catalogue is projected exactly like nativeTemplateSections.
// No accounts, template edits or clinical data are written to a service.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const catalog = JSON.parse(await readFile(new URL('../../../db/doctor-encounter-template.json', import.meta.url)));
const code = 'KHAM_MAY_DAY_CHUYEN_MON';
const types = {CHON_MOT:'radio',CHON_NHIEU:'checkbox',SO:'number',CHU:'text',NGAY:'date',CO_KHONG:'boolean'};
const sections = catalog.map((s, si) => ({section_id:si+1, title:s.title, questions:s.questions.map(q => ({
  question_id:q.code, question_text:q.text,type_question:types[q.type],unit:q.unit,min:q.min,max:q.max,
  visibility:q.conditions ? {conditions:q.conditions,gia_tri:q.conditions[0][1]} : null,
  parent_question_id:q.conditions?.[0][0] ?? null, is_required:'0',
  options:(q.options || []).map(([option_value,option_text], i) => ({id:i+1,option_value,option_text}))
}))}));
const template = {name:'Phiếu khám mề đay – Chuyên môn', code_template:code,record_type:'BENH_AN',status:'DANG_DUNG',version:'1',can_edit:false,edit_block:'doctor_authored',versions:[{id:26,version:'1',status:'DANG_DUNG'}],sections};
const staticRoot=fileURLToPath(new URL('../dist',import.meta.url));
const server=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || undefined});
const base='http://127.0.0.1:'+server.address().port;
try {
  for (const width of process.argv.includes('--desktop-only') ? [1440] : [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:950}}),errors=[],writes=[];
    page.setDefaultTimeout(4000);page.on('pageerror',e=>errors.push(e.message));
    const user={user_id:1,role_id:1,full_name:'Quản trị thử nghiệm',phone:'0900000001',is_active:1};
    await page.route('**/api/**',async route=>{
      const req=route.request(),p=new URL(req.url()).pathname;
      if(req.method()!=='GET'&&p!=='/api/auth/login')writes.push(p);
      const data=p==='/api/health'?{native_schema:true}:p==='/api/auth/login'?
        {token:'local-qa',refresh_token:'local-qa-refresh',user_info:user}:p==='/api/profile'?user:
        p==='/api/templates/'+code?template:p==='/api/templates/all'?[template]:[];
      await route.fulfill({json:{code:'1000',message:'OK',data}});
    });
    await page.goto(base+'/login');
    await page.fill('#login-phone',user.phone);await page.fill('#login-password','LocalExample!123');
    await page.click('#btn-login-submit');await page.locator('#btn-add-branch').waitFor();
    await page.click('[data-nav-path="/admin/templates"]');await page.click('[data-open-tpl="'+code+'"]');
    const name='BIEU_HIEN_QUA_TRINH_BENH', trigger='HOAN_CANH_XUAT_HIEN_SAN_PHU', child='UU_THE_SAN_PHU';
    const field=code=>page.locator('[data-pv-q="'+code+'"]');
    const opt=(code,value)=>page.locator('input[data-pv-q="'+code+'"][value="'+value+'"]');
    // The preview shows one section at a time; branch rows stay in the DOM and toggle `hidden`.
    const checkVisible=async(code,n)=>assert.equal(await page.locator('[data-pv-row="'+code+'"]:not([hidden]) [data-pv-q="'+code+'"]').count(),n);
    const section=async n=>{await page.click('.tw-sec-item[data-sec="'+n+'"]');await page.locator('.tw-sec-item[data-sec="'+n+'"][aria-current="true"]').waitFor();};
    const count=n=>page.locator('.tw-sec-item[data-sec="'+n+'"] .tw-sec-count').innerText();
    await page.click('#tw-tab-preview');await section(2);
    const weeks=field('THOI_GIAN_KHOI_PHAT_TUAN');
    await weeks.waitFor();
    assert.equal(await page.locator('#pv-role').count(),0);
    await checkVisible(name,3);assert.equal(await field(name).first().getAttribute('type'),'checkbox');
    assert.match(await count(3),/\/0$/);
    assert.equal(await weeks.getAttribute('type'),'number');assert.equal(await weeks.getAttribute('min'),'0');
    assert.equal(await weeks.getAttribute('max'),'3000');await weeks.fill('13');
    await opt(name,'CHI_PHU_MACH').check();assert.match(await count(3),/\/0$/);
    await opt(name,'CHI_SAN_PHU').check();assert(await opt(name,'CHI_PHU_MACH').isChecked());assert.doesNotMatch(await count(3),/\/0$/);
    assert(await opt(name,'CHI_SAN_PHU').evaluate(el=>document.activeElement===el));
    await section(3);await checkVisible(trigger,3);await checkVisible(child,0);
    await opt(trigger,'NGAU_NHIEN').check();await checkVisible(child,0);
    await opt(trigger,'CA_HAI').check();await checkVisible(child,4);
    await opt(child,'NGAU_NHIEN').check();await field('UU_THE_NGAU_NHIEN_TUAN').fill('7');
    await opt(child,'KICH_THICH').check();assert(await opt(child,'NGAU_NHIEN').isChecked());
    if(width===1440 && process.env.PREVIEW_SCREENSHOT)await page.screenshot({path:process.env.PREVIEW_SCREENSHOT});
    // Hiding a previously answered parent must also hide every downstream question.
    await section(2);await opt(name,'CHI_SAN_PHU').uncheck();
    await section(3);await checkVisible(trigger,0);await checkVisible(child,0);await checkVisible('UU_THE_NGAU_NHIEN_TUAN',0);
    await section(2);await opt(name,'CHI_SAN_PHU').check();assert.equal(await weeks.inputValue(),'13');
    await section(3);assert(await opt(trigger,'CA_HAI').isChecked());
    assert(await opt(child,'NGAU_NHIEN').isChecked());assert.equal(await field('UU_THE_NGAU_NHIEN_TUAN').inputValue(),'7');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
    console.log('PASS '+width+'px: native route, preview tab, choices, chained multi-condition branches, typing, focus, hidden drafts, section switching; no writes.');
    await page.close();
  }
} finally {await browser.close();await new Promise(r=>server.close(r));}
