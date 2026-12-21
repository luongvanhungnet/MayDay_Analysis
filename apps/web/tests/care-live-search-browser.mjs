// Local Chromium, using a contract fixture for direct-order feeds only.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,headless:true});
const records=Array.from({length:12},(_,i)=>({medical_record_id:i+1,patient_name:'Bệnh nhân mô phỏng',status:'completed',template_id:'MAU',assigned_doctor_name:i===11?'Đỗ Mai':'An',exam_date:'2026-12-20'}));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const labs=Array.from({length:10},(_,i)=>({id:i+1,medical_record_id:i+15,lab_request_id:i+77,test_name:i===9?'Đường huyết':i===8?'Chưa biết ngày':'Huyết học '+i,result_value:i===9?'0':null,ordered_on:i===9?'2026-10-09':i===8?null:'2026-12-1'+i}));
const norm=v=>v.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/đ/g,'d');
try{
 for(const width of [1440,390]){
  const pg=await browser.newPage({viewport:{width,height:900}}),errors=[],requests=[];
  pg.setDefaultTimeout(8000);pg.on('pageerror',e=>errors.push(e.message));
  const user={user_id:4,full_name:'Bệnh nhân mô phỏng',role_id:8,phone:'0900000004',is_active:1};
  await pg.route('**/api/**',async rt=>{
   const u=new URL(rt.request().url()),p=u.pathname;let data=[];
   if(p==='/api/auth/login')data={token:'qa',refresh_token:'qa',user_info:user};
   else if(p==='/api/profile')data=user;
   else if(p==='/api/health')data={native_schema:true};
   else if(p==='/api/medical_records/patients/4')data=records;
   else if(p==='/api/medical_records/care-orders'){
    const q=u.searchParams,kind=q.get('kind'),word=q.get('keyword')||'',from=q.get('date_from'),to=q.get('date_to');
    const page=Number(q.get('page')),limit=Number(q.get('limit')),oldest=q.get('sort')==='oldest',status=q.get('status');
    requests.push({kind,word,from,to,page,oldest,status});
    if(word==='old')await pause(750);
    let rows=kind==='labs'?labs.filter(x=>norm(x.test_name).includes(norm(word))&&(!status||(x.result_value!=null)===(status==='ready'))):
      [{prescription_id:word==='new'?92:word==='old'?91:23,medical_record_id:2,doctor_name:'Sơn',prescribed_on:'2026-12-20',items:[{medicine_name:'Thuốc '+(word||'mẫu')}]}];
    const day=x=>x.ordered_on||x.prescribed_on||'';
    if(from||to)rows=rows.filter(x=>day(x)&&(!from||day(x)>=from)&&(!to||day(x)<=to));
    rows=[...rows].sort((a,b)=>!day(a)?(day(b)?1:0):!day(b)?-1:day(a).localeCompare(day(b))*(oldest?1:-1));
    data={items:rows.slice((page-1)*limit,page*limit),total:rows.length,page,limit,has_more:rows.length>page*limit};
   }
   await rt.fulfill({json:{code:'1000',message:'OK',data}}).catch(()=>{});
  });
  await pg.goto(base+'/login');await pg.fill('#login-phone',user.phone);await pg.fill('#login-password','localOnly!1234');await pg.click('#btn-login-submit');
  const nav=path=>pg.locator('[data-nav-path="'+path+'"]').evaluate(el=>el.click());
  await pg.click('#search-fold-pr-toggle');await pg.fill('#pr-search','do mai');
  await pg.locator('[data-rec-card="12"]').waitFor();assert.equal(await pg.locator('#pr-matches [data-rec-card]').count(),1);
  await nav('/care/labs');
  // Patients share the split tracking view and an initially closed search dialog.
  const rows=pg.locator('[data-ot-select]'),tests=()=>rows.first().locator('.dot-row-tests').innerText();
  await rows.first().waitFor();
  assert.equal(await pg.locator('[data-ot-record],#ot-record-list,#ot-record-query,#ot-mine,[data-enter-result]').count(),0);
  const dialog=pg.locator('#ot-order-dialog'), opener=pg.locator('#ot-order-open'), query=pg.locator('#ot-detail-query');
  assert(await dialog.isHidden());
  assert(await query.isHidden());
  assert.equal(await tests(),'Huyết học 7');
  assert.equal(await pg.locator('#ot-detail .dot-title').count(),1);
  await pg.click('#ot-feed-next');await pg.waitForFunction(()=>document.querySelector('#ot-feed-prev:not(:disabled)'));
  await opener.click();
  assert.equal(await opener.getAttribute('aria-expanded'),'true');
  assert(await pg.evaluate(()=>document.activeElement.id==='ot-detail-query'));
  await pg.selectOption('#ot-sort','oldest');
  await pg.waitForFunction(()=>document.querySelector('[data-ot-select] .dot-row-tests')?.innerText==='Đường huyết');
  await pg.fill('#ot-detail-query','duong huyet');
  await pg.locator('#ot-dialog-progress').waitFor();
  assert.equal(await rows.count(),0);
  assert.equal(await pg.locator('#ot-detail .dot-title').count(),0);
  assert.equal(await pg.locator('#ot-status [data-count="all"]').innerText(),'');
  await rows.filter({hasText:'Đường huyết'}).first().waitFor();
  await pg.click('#ot-status [data-status="pending"]');await pg.getByText('Không có kết quả phù hợp với bộ lọc.').waitFor();
  await pg.click('#ot-clear-quick');await rows.filter({hasText:'Huyết học 7'}).first().waitFor();
  assert(await pg.locator('#ot-clear-quick').isHidden());
  await dialog.getByRole('button',{name:'Đóng bộ lọc'}).click();
  await dialog.waitFor({state:'hidden'});
  await pg.waitForFunction(()=>document.activeElement?.id==='ot-order-open');
  await nav('/care/prescriptions');await rows.filter({hasText:'Toa #23'}).first().waitFor();
  assert(await dialog.isHidden());
  assert.equal(await pg.getByRole('navigation',{name:'Phân trang toa thuốc'}).count(),0);
  await opener.press('Enter');
  await pg.fill('#ot-detail-query','old');await pg.waitForRequest(r=>r.url().includes('keyword=old'));
  await pg.fill('#ot-detail-query','new');assert.equal(await rows.count(),0);
  await rows.filter({hasText:'Toa #92'}).first().waitFor();await pause(800);
  assert.equal(await rows.first().locator('.dot-row-top strong').innerText(),'Toa #92');
  assert(await pg.locator('#ot-dialog-progress').isHidden());
  await pg.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await pg.waitForFunction(()=>document.activeElement?.id==='ot-order-open');
  assert.equal(await opener.getAttribute('aria-expanded'),'false');
  assert(await pg.locator('#ot-active-dot').isVisible());
  await opener.click();
  assert.equal(await query.inputValue(),'new');
  await dialog.getByRole('button',{name:'Xem danh sách'}).click();
  await dialog.waitFor({state:'hidden'});
  assert(requests.some(r=>r.kind==='labs'&&r.oldest&&r.page===1));
  assert(requests.some(r=>r.kind==='prescriptions'&&r.word==='new'));
  assert(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);await pg.close();
 }
 console.log('PASS care feed 1440/390: magnifier dialog, keyboard focus, no chart picker, sort before page, reset and stale-search protection.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
