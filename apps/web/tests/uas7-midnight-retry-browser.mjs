// Offline browser sequencing regression, backed by a separate SQL/API boundary test.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:850},timezoneId:'America/Los_Angeles'});
  page.setDefaultTimeout(7000);
  await page.clock.setFixedTime(new Date('2026-12-20T17:36:00Z'));
  const patient={user_id:4,role_id:8,full_name:'Bệnh nhân QA',phone:'0900000004'};
  const starts=[];
  await page.route('**/api/**',async route=>{
   const url=new URL(route.request().url());let code='1000',message='OK',data=[];
   if(url.pathname==='/api/health')data={native_schema:true};
   if(url.pathname==='/api/auth/login')data={token:'fixture-access',refresh_token:'fixture-refresh',user_info:patient};
   if(url.pathname==='/api/profile')data=patient;
   if(url.pathname==='/api/uas7-scores/week/4'){
    starts.push(url.searchParams.get('start_date'));
    if(starts.length===1){code='1004';message='Tuần chưa tải được';}
    else data={items:[{score_date:'2026-12-21',iss7:'0',hss7:'2',daily_score:'2'}]};
   }
   await route.fulfill({json:{code,message,data}});
  });
  await page.goto('http://127.0.0.1:'+web.address().port+'/patient/tracking/uas7');
  await page.fill('#login-phone',patient.phone);await page.fill('#login-password','FixtureOnly!1');
  await page.click('#btn-login-submit');
  const warning=page.getByRole('alert').filter({hasText:'Chưa tải được biểu đồ tuần.'});
  await warning.waitFor();
  assert.match(await warning.innerText(),/Mã 1004/);
  assert.doesNotMatch(await warning.innerText(),/\bOK\b/);
  await page.locator('#uas-load-retry').click();
  await page.locator('#uas-week-results .day-card:not(.missing)').getByText('2026-12-21',{exact:true}).waitFor();
  assert.deepEqual(starts,['2026-12-21','2026-12-21']);
  await page.close();
 }
 console.log('PASS UAS7 UTC+7 Monday, accurate error instead of OK, retry renders 7-day view (1440/390 px).');
}finally{await browser.close();await new Promise(r=>web.close(r));}
