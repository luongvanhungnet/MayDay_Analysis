import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,headless:true});
const wait=t=>new Promise(r=>setTimeout(r,t));
const record=n=>({medical_record_id:n,patient_name:'Bệnh nhân mô phỏng',patient_id:9,template_id:'MAU',assigned_doctor_name:'Đỗ An',status:'in_progress'});
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(6000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const user={user_id:3,role_id:2,full_name:'Bác sĩ mẫu',phone:'0900000003',is_active:1};
  await page.route('**/api/**',async rt=>{
    const u=new URL(rt.request().url()); const q=u.searchParams.get('keyword'); let data=[];
    if(u.pathname==='/api/auth/login')data={token:'qa',refresh_token:'qa',user_info:user};
    if(u.pathname==='/api/profile')data=user;
    if(u.pathname==='/api/health')data={native_schema:true};
    if(u.pathname==='/api/medical_records/all'){
      if(q==='old')await wait(800);
      data={items:[record(q==='HS-217'?217:q==='old'?72:1)],total:1,page:1,limit:6};
    }
    if(u.pathname==='/api/doctor/patients'){
      if(q==='error') return await rt.fulfill({json:{code:'9999',message:'Lỗi thử nghiệm',data:null}}).catch(()=>{});
      data={items:[{patient_id:9,full_name:'Đỗ An',year_of_birth:1994,gender:'female',phone_masked:'••••0009'}],total:1};
    }
    if(u.pathname==='/api/medical_records/patients/9')data=[record(8),record(217)];
    await rt.fulfill({json:{code:'1000',message:'OK',data}}).catch(()=>{});
  });
  await page.goto(base+'/login');
  await page.fill('#login-phone',user.phone);await page.fill('#login-password','localOnly!1234');await page.click('#btn-login-submit');
  await page.locator('[data-open-record-btn="1"]:visible').waitFor();
  await page.fill('#q-filter-patient','old');
  await page.waitForRequest(r=>r.url().includes('keyword=old'));
  await page.fill('#q-filter-patient','HS-217');
  await page.locator('#q-results .initial-orbit').waitFor();
  assert.equal(await page.locator('[data-open-record-btn]').count(),0);
  await page.locator('[data-open-record-btn="217"]:visible').waitFor();
  await wait(850);
  assert.equal(await page.locator('[data-open-record-btn="72"]').count(),0);
  assert.equal(await page.locator('#q-filter-patient').evaluate(e=>e===document.activeElement),true);
  await page.click('#btn-open-patient-search');
  await page.fill('#ps-keyword','do ');
  assert.equal(await page.locator('#ps-results .initial-orbit').count(),1);
  await page.locator('[data-open-pat-history]').waitFor();
  assert.equal(await page.locator('#ps-keyword').inputValue(),'do ');
  await page.fill('#ps-keyword','error');
  assert.equal(await page.locator('[data-open-pat-history]').count(),0);
  await page.locator('#ps-retry').waitFor();
  await page.fill('#ps-keyword','HIS-001');
  await page.locator('[data-open-pat-history]').click();
  await page.locator('#ph-search').fill('HS-217');
  await page.locator('#ph-results .initial-orbit').waitFor();
  await page.locator('[data-open-hist-rec="217"]').waitFor();
  assert.equal(await page.locator('[data-open-hist-rec="8"]').count(),0);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('PASS staff live search: queue response race, error recovery, desktop/mobile focus, and patient history.');
} finally {await browser.close();await new Promise(r=>server.close(r));}
