// Local Chromium fixture tests for the record picker, not the detail order filter.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,headless:true});
const rows=Array.from({length:12},(_,n)=>({
  medical_record_id:n+1,patient_name:'Bệnh nhân mô phỏng',patient_id:4,status:'completed',
  exam_date:'2026-12-20',created_at:'2026-12-20T00:00:00Z',
  intake_submitted_at:n<8?'2026-12-23T00:00:00Z':n===8?'2026-12-20T16:59:59Z':n===9?'2026-12-19T17:00:00Z':n===10?'2026-12-19T16:59:59Z':null,
}));
const pickerDay=r=>r.intake_submitted_at?new Date(Date.parse(r.intake_submitted_at)+7*3600*1000).toISOString().slice(0,10):'';
try {
  for(const width of [1440,390]) for(const patient of [true,false]){
    const pg=await browser.newPage({viewport:{width,height:900},timezoneId:'America/Los_Angeles'});
    pg.setDefaultTimeout(6500);
    const errors=[], listCalls=[];let oldBackend=false;
    pg.on('pageerror',err=>errors.push(err.message));
    const user={user_id:patient?4:2,full_name:'Tài khoản mẫu',role_id:patient?8:3,phone:patient?'0900000004':'0900000002',is_active:1};
    await pg.route('**/api/**',async rt=>{
      const {pathname:path,searchParams:q}=new URL(rt.request().url());let data=[];
      if(path==='/api/auth/login')data={token:'qa',refresh_token:'qa',user_info:user};
      else if(path==='/api/profile')data=user;
      else if(path==='/api/health')data={native_schema:true};
      else if(path.startsWith('/api/medical_records/patients/')){
        assert(patient && path.endsWith('/4'));listCalls.push({mode:'own'});data=rows;
      } else if(path==='/api/medical_records/all'){
        assert(!patient);
        const from=q.get('submitted_from'),to=q.get('submitted_to'),page=Number(q.get('page')||1),limit=Number(q.get('limit')||20);
        listCalls.push({mode:'staff',from,to,page});
        const hits=rows.filter(r=>(!from||pickerDay(r)>=from)&&(!to||pickerDay(r)&&pickerDay(r)<=to));
        data=oldBackend ? {total:rows.length,items:rows.slice(0,limit)} : {total:hits.length,items:hits.slice((page-1)*limit,page*limit),...(from||to?{submitted_range_applied:true}:{})};
      } else if(path.startsWith('/api/prescriptions/')) data={items:[{prescription_id:100+Number(path.split('/').at(-1)),prescribed_on:'2026-11-02',items:[]}],has_more:false};
      else if(path.startsWith('/api/lab-results/'))data=[{test_name:'Xét nghiệm mẫu',ordered_on:'2026-11-02'}];
      await rt.fulfill({json:{code:'1000',message:'OK',data}}).catch(()=>{});
    });
    await pg.goto(base+'/login');await pg.fill('#login-phone',user.phone);await pg.fill('#login-password','LocalOnly!1234');await pg.click('#btn-login-submit');
    for(const kind of ['labs','prescriptions']){
      await pg.locator('[data-nav-path="/care/'+kind+'"]').first().evaluate(el=>el.click());
      const picker=pg.locator('#ot-record-list'), rowsShown=()=>picker.locator('[data-ot-record]').evaluateAll(els=>els.map(el=>el.dataset.otRecord));
      await picker.locator('[data-ot-record="8"]').waitFor();assert.equal(await picker.locator('[data-ot-record="9"]').count(),0);
      assert(await pg.locator('#ot-submitted-from').isHidden());await pg.click('#ot-list-open');
      await pg.locator('#ot-submitted-from').fill('2026-12-20');
      await picker.locator('.initial-orbit').waitFor();
      await pg.locator('#ot-submitted-to').fill('2026-12-20');
      assert.equal(await picker.locator('[data-ot-record]').count(),0);
      await picker.locator('[data-ot-record="10"]').waitFor();
      assert.deepEqual(await rowsShown(),['9','10']);assert.match(await picker.innerText(),/Gửi phiếu: 20\/12\/2026/);
      // Picking a record and refining details must not change the record date range.
      await pg.locator('#ot-list-dialog [data-close]').first().click();
      await picker.locator('[data-ot-record="10"]').click();
      await pg.locator('#ot-payload .ot-order').waitFor();await pg.click('#ot-order-open');await pg.fill('#ot-date-from','2026-11-02');await pg.fill('#ot-date-to','2026-11-02');
      await pg.locator('#ot-payload .ot-order').waitFor();
      assert.equal(await picker.locator('[data-ot-record="10"]').getAttribute('aria-pressed'),'true');
      assert.deepEqual(await rowsShown(),['9','10']);
      await pg.keyboard.press('Escape');await pg.click('#ot-list-open');
      await pg.fill('#ot-submitted-from','2026-12-21');await picker.locator('[role=alert]').waitFor();assert.deepEqual(await rowsShown(),[]);
      assert.equal(await pg.locator('#ot-submitted-from').getAttribute('aria-invalid'),'true');
      await pg.fill('#ot-submitted-from','');await picker.locator('[data-ot-record="11"]').waitFor();
      assert.deepEqual(await rowsShown(),['9','10','11']);assert.equal(await picker.locator('[data-ot-record="10"]').getAttribute('aria-pressed'),'true');
      await pg.click('#ot-submitted-clear');await picker.locator('[data-ot-record="1"]').waitFor();
      await pg.keyboard.press('Escape');await pg.click('#ot-records-next');await picker.locator('[data-ot-record="12"]').waitFor();
      assert.match(await picker.locator('[data-ot-record="12"]').innerText(),/Gửi phiếu: Chưa ghi nhận/);
      if(!patient){
        await pg.click('#ot-list-open');oldBackend=true;await pg.fill('#ot-submitted-to','2026-12-20');
        await picker.getByText(/Máy chủ chưa hỗ trợ lọc hồ sơ/).waitFor();assert.deepEqual(await rowsShown(),[]);
        await pg.keyboard.press('Escape');oldBackend=false;
      }
      assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    }
    if(!patient)assert(listCalls.some(c=>c.mode==='staff'&&c.from==='2026-12-20'&&c.to==='2026-12-20'&&c.page===1));
    assert.deepEqual(errors,[]);await pg.close();
  }
  console.log('PASS: care record picker filters on both routes, scoped staff requests + full patient list, distinct order/exam dates, VN midnight, invalid/one-sided/clear, pagination and selected record at 1440 and 390.');
} finally {await browser.close();await new Promise(r=>server.close(r));}
