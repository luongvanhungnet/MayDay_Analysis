// Synthetic fixtures only. Tests typing into the actual routed views, including
// an older request arriving last and a result beyond the original first page.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,headless:true});
const records=Array.from({length:12},(_,i)=>({medical_record_id:i+1,patient_name:'Bệnh nhân mô phỏng',status:'completed',template_id:'MAU',assigned_doctor_name:i===11?'Đỗ Mai':'An',exam_date:'2026-12-20'}));
const wait=t=>new Promise(r=>setTimeout(r,t));
try{
  for(const width of [1440,390]){
    const errors=[],rxCalls=[];
    const pg=await browser.newPage({viewport:{width,height:900}});pg.setDefaultTimeout(6000);
    pg.on('pageerror',e=>errors.push(e.message));
    const user={user_id:4,full_name:'Bệnh nhân mô phỏng',role_id:8,phone:'0900000004',is_active:1};
    await pg.route('**/api/**',async rt=>{
      const u=new URL(rt.request().url());let data=[];
      if(u.pathname==='/api/auth/login')data={token:'qa',refresh_token:'qa',user_info:user};
      else if(u.pathname==='/api/profile')data=user;
      else if(u.pathname==='/api/health')data={native_schema:true};
      else if(u.pathname==='/api/medical_records/patients/4')data=records;
      else if(u.pathname.startsWith('/api/lab-results/'))data=Array.from({length:10},(_,i)=>({id:i+1,lab_request_id:77+i,test_name:i===9?'Đường huyết':i===8?'Chưa biết ngày':'Huyết học '+i,result_value:i===9?'3.9':null,ordered_on:i===9?'2026-10-09':i===8?null:'2026-12-1'+i}));
      else if(u.pathname.startsWith('/api/prescriptions/')){
        const q=u.searchParams.get('keyword')||'';rxCalls.push(q);
        const from=u.searchParams.get('date_from'),to=u.searchParams.get('date_to');
        if(q==='old'||from==='2026-11-01')await wait(800);
        const items=from||to ? [
          {prescription_id:32,tracking_date:'2026-12-20',created_at:'2026-12-19T18:00:00Z'},
          {prescription_id:31,prescribed_on:'2026-11-01'},
        ].filter(r=>{const day=r.prescribed_on||r.tracking_date;return (!from||day>=from)&&(!to||day<=to);}) :
          [{prescription_id:q==='new'?92:q==='old'?91:23,doctor_name:'Sơn',items:[{medicine_name:'Thuốc '+q}]}];
        data={items,has_more:false};
      }
      await rt.fulfill({json:{code:'1000',message:'OK',data}}).catch(()=>{});
    });
    await pg.goto(base+'/login');
    await pg.fill('#login-phone',user.phone);await pg.fill('#login-password','localOnly!1234');await pg.click('#btn-login-submit');
    const path=async p=>pg.locator('[data-nav-path="'+p+'"]').first().evaluate(e=>e.click());
    await pg.locator('#pr-search').waitFor();
    assert.equal(await pg.locator('#pr-matches [data-rec-card]').count(),6);
    await pg.fill('#pr-search','do mai');await pg.locator('#pr-matches .initial-orbit').waitFor();
    assert.equal(await pg.locator('#pr-matches [data-rec-card]').count(),0);
    await pg.locator('[data-rec-card="12"]').waitFor();assert.equal(await pg.locator('#pr-matches [data-rec-card]').count(),1);
    assert.equal(await pg.locator('#pr-search').evaluate(el=>el===document.activeElement),true);
    await path('/care/labs');await pg.locator('#ot-labs-next').waitFor({state:'attached'});
    assert(await pg.locator('#ot-detail-query').isHidden());assert(await pg.locator('#ot-record-query').isHidden());
    const orderBtn=pg.locator('#ot-order-open'),listBtn=pg.locator('#ot-list-open');
    await orderBtn.click();assert(await pg.locator('#ot-detail-query').evaluate(el=>el===document.activeElement));
    await pg.fill('#ot-detail-query','duong huyet');await pg.locator('#ot-payload .initial-orbit').waitFor();
    assert.equal(await pg.locator('#ot-payload .ot-order').count(),0);
    await pg.locator('.ot-order h3',{hasText:'Đường huyết'}).waitFor();
    await pg.selectOption('#ot-lab-filter','pending');await pg.getByText('Chưa có xét nghiệm phù hợp.').waitFor();
    await pg.selectOption('#ot-lab-filter','all');
    await pg.fill('#ot-detail-query','');
    await pg.fill('#ot-date-from','2026-10-09');await pg.fill('#ot-date-to','2026-10-09');
    assert.equal(await pg.locator('#ot-payload .ot-order').count(),0);
    await pg.locator('#ot-payload .initial-orbit').waitFor();
    await pg.getByText('Ngày chỉ định: 09/10/2026',{exact:true}).waitFor();
    assert.deepEqual(await pg.locator('.ot-order h3').allTextContents(),['Đường huyết']);
    await pg.fill('#ot-date-from','2026-12-20');await pg.locator('#ot-payload').getByText('Ngày bắt đầu không được sau ngày kết thúc.').waitFor();
    assert.equal(await pg.locator('#ot-payload .ot-order').count(),0);
    await pg.click('#ot-date-clear');await pg.locator('.ot-order h3',{hasText:'Huyết học 7'}).waitFor();
    assert.equal(await pg.locator('.ot-order h3').first().innerText(),'Huyết học 7');
    await pg.keyboard.press('Escape');assert.equal(await orderBtn.getAttribute('aria-expanded'),'false');
    assert(await orderBtn.evaluate(el=>el===document.activeElement));
    await pg.click('#ot-labs-next');await pg.getByText('Ngày chỉ định: Chưa ghi nhận',{exact:true}).waitFor();
    assert.deepEqual(await pg.locator('.ot-order h3').allTextContents(),['Đường huyết','Chưa biết ngày']);
    await listBtn.click();await pg.fill('#ot-record-query','HS-12');await pg.locator('#ot-record-list .initial-orbit').waitFor();
    assert.equal(await pg.locator('#ot-detail .ot-order').count(),0);
    await pg.locator('[data-ot-record="12"]').waitFor();assert.equal(await pg.locator('[data-ot-record]').count(),1);
    await pg.locator('#ot-list-dialog [data-close]').last().click();assert.equal(await listBtn.getAttribute('aria-label'),'Tìm và lọc hồ sơ (1 bộ lọc đang dùng)');
    await path('/care/prescriptions');await pg.locator('.ot-order h3',{hasText:'Toa #23'}).waitFor();
    await orderBtn.click();await pg.fill('#ot-detail-query','old');await pg.waitForRequest(r=>r.url().includes('keyword=old'));
    await pg.fill('#ot-detail-query','new');assert.equal(await pg.locator('.ot-order').count(),0);
    await pg.locator('.ot-order h3',{hasText:'Toa #92'}).waitFor();await wait(850);
    assert.equal(await pg.locator('.ot-order h3').innerText(),'Toa #92');assert(rxCalls.includes('old'));
    await pg.fill('#ot-detail-query','');
    await pg.fill('#ot-date-from','2026-11-01');
    await pg.waitForRequest(r=>r.url().includes('date_from=2026-11-01'));
    await pg.fill('#ot-date-from','2026-12-20');await pg.fill('#ot-date-to','2026-12-20');
    assert.equal(await pg.locator('#ot-payload .ot-order').count(),0);
    await pg.getByText('Ngày ghi nhận: 20/12/2026',{exact:true}).waitFor();await wait(850);
    assert.deepEqual(await pg.locator('.ot-order h3').allTextContents(),['Toa #32']);
    await pg.click('#ot-date-clear');await pg.locator('.ot-order h3',{hasText:'Toa #23'}).waitFor();
    assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    assert.deepEqual(errors,[]);await pg.close();
  }
  console.log('PASS care live search: desktop/mobile patient history, labs + statuses, record picker, prescription response race.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
