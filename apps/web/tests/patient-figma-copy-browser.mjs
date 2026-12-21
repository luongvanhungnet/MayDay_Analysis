// Actual portal pages with a miniature, deterministic API (no production credentials or writes).
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
const patient={user_id:4,role_id:8,full_name:'An mô phỏng',phone:'0900000004',is_active:1};
try {
 for(const width of [1440,390]){
  const pg=await browser.newPage({viewport:{width,height:900},timezoneId:'America/Los_Angeles'}), errors=[],missing=[];
  pg.setDefaultTimeout(6500);
  // Still Sunday in Los Angeles and UTC, but Monday 21/12 in the clinic.
  await pg.clock.setFixedTime(new Date('2026-12-20T17:30:00Z'));
  pg.on('pageerror',e=>errors.push(e.message));
  pg.on('response',r=>{if(new URL(r.url()).pathname.includes('/figma-ui/') && r.status()>=400)missing.push(r.url());});
  const records=[{medical_record_id:17,template_name:'Tái khám A',status:'in_progress',exam_date:'2026-01-01',assigned_doctor_name:'Bác sĩ Ngân'},{medical_record_id:16,template_name:'Hồ sơ trước',status:'completed',exam_date:'2025-12-01'}];
  let state='partial',posted=null;const starts=[];
  await pg.route('**/api/**',async rt=>{
   const u=new URL(rt.request().url());let data=[],code='1000';
   switch(u.pathname){
   case '/api/auth/login':data={token:'synthetic',refresh_token:'synthetic',user_info:patient};break;
   case '/api/profile': data=patient;break;
   case '/api/health':data={native_schema:true};break;
   case '/api/medical_records/patients/4':data=records;break;
   case '/api/uas7-scores/eligibility':data={eligible:true,medical_record_id:17};break;
   case '/api/uas7-scores/week/4':{
    const start=u.searchParams.get('start_date');starts.push(start);
    data=state==='empty'?{items:[],completed_days:'0',week_score:'0'}:{items:[{score_date:'2026-12-21',iss7:'0',hss7:'0',daily_score:'0'}],completed_days:'1',week_score:'0'};
    if(state==='error'){data=null;code='9999';}break;
   }
   case '/api/uas7-scores':if(rt.request().method()==='POST')posted=rt.request().postDataJSON();break;
   }
   await rt.fulfill({json:{code,message:code==='1000'?'OK':'Fixture unavailable',data}}).catch(()=>{});
  });
  await pg.goto(base+'/login');await pg.fill('#login-phone',patient.phone);await pg.fill('#login-password','fixtureOnly!1');await pg.click('#btn-login-submit');
  await pg.locator('#search-fold-pr-toggle').waitFor();await pg.click('#search-fold-pr-toggle');await pg.click('[data-ps-status=completed]');
  await pg.locator('[data-rec-card="16"]').waitFor();assert.equal(await pg.locator('[data-rec-card]').count(),1);
  const go=path=>pg.locator('[data-nav-path="'+path+'"]').first().evaluate(el=>el.click());
  await go('/patient/overview');await pg.locator('.ps-dashboard').waitFor();assert.equal(await pg.locator('.ps-week-day').count(),7);
  assert.match(await pg.locator('.ps-week h2').innerText(),/7 ngày gần nhất/);
  assert.equal(starts[0],'2026-12-15');
  assert.deepEqual(await pg.locator('.ps-week-day').evaluateAll(days=>days.map(day=>day.dataset.date)),
    ['2026-12-15','2026-12-16','2026-12-17','2026-12-18','2026-12-19','2026-12-20','2026-12-21']);
  assert.equal(await pg.locator('.ps-week-day[data-date="2026-12-21"] .ps-chart-score').innerText(),'0');
  assert.equal(await pg.locator('.ps-week-day[data-date="2026-12-20"] .ps-chart-score').innerText(),'—');
  assert.equal(await pg.locator('.ps-week-day[data-recorded=true]').count(),1);assert.match(await pg.locator('.ps-week').innerText(),/0\s+điểm đã ghi/);assert.match(await pg.locator('.ps-week').innerText(),/1\/7/);
  assert.equal(await pg.locator('.ps-orbit img').count(),5);
  assert(await pg.locator('.ps-orbit img').evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode()));return imgs.every(i=>i.naturalWidth>0);}));
  assert.match(await pg.locator('.ps-recent tbody tr').first().innerText(),/Tái khám A/);
  assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  if(process.env.QA_SCREEN_DIR)await pg.screenshot({path:process.env.QA_SCREEN_DIR+'/patient-overview-'+width+'.png'});
  state='empty';await go('/patient/records');await pg.locator('#search-fold-pr-toggle').waitFor();await go('/patient/overview');await pg.locator('.ps-week').waitFor();assert.match(await pg.locator('.ps-week').innerText(),/Chưa có điểm/);
  state='error';await go('/patient/records');await pg.locator('#search-fold-pr-toggle').waitFor();await go('/patient/overview');await pg.getByText('Chưa tải được nhật ký 7 ngày gần nhất.').waitFor();
  state='partial';await pg.click('[data-ps-retry]');await pg.locator('.ps-week-day').first().waitFor();
  await pg.click('[data-ps-route=uas]');await pg.locator('.uas-chart').waitFor();assert.equal(await pg.inputValue('#uas-week-start'),'2026-12-21');await pg.click('#btn-uas-log-today');
  assert(await pg.getByRole('dialog').isVisible());assert.equal(await pg.locator('#uas-week-start').count(),1);
  await pg.locator('#uas-iss + .quick-inputs [data-quick-value="0"]').click();assert.equal(await pg.locator('#ps-daily-total').innerText(),'— / 6');
  await pg.locator('#uas-hss + .quick-inputs [data-quick-value="3"]').click();assert.equal(await pg.locator('#ps-daily-total').innerText(),'3 / 6');
  assert.equal(await pg.locator('#uas-note').count(),0,'native API has no notes');
  if(process.env.QA_SCREEN_DIR)await pg.screenshot({path:process.env.QA_SCREEN_DIR+'/patient-journal-'+width+'.png'});
  assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await pg.click('#btn-uas-save');await pg.locator('#uas-week-start').waitFor();
  assert.deepEqual([posted.iss7,posted.hss7,posted.medical_record_id],['0','3',17]);
  assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);await pg.close();
  console.log('PASS patient Figma Copy '+width+'px: records filters, overview summary/empty/error/retry/art, UAS7 accessible choices, score and unchanged API payload.');
 }
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
