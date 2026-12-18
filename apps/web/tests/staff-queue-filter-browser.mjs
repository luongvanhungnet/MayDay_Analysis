import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+web.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
let checks=0;
const fixture={patient_id:12,patient_name:'Nguyễn Mẫu An',medical_record_id:1,template_id:'MAU_DA_LIEU',status:'pending',patient_gender:'female',patient_year_of_birth:1994,visit_number:2,created_at:'2026-12-16T13:10:00Z',assigned_doctor_id:null};
const screenshot=process.env.MAYDAY_QUEUE_SCREENSHOT;
try {
for (const width of [1440,390]) {
  const page=await browser.newPage({viewport:{width,height:960},reducedMotion:'reduce'});
  page.setDefaultTimeout(7000);
  const qs=[], errors=[];
  let hold, release, nextStatus;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname;
    const actor={user_id:2,role_id:3,full_name:'ĐD Linh (mẫu)',phone:'0900000002',is_active:1};
    const data=path==='/api/health'?{native_schema:true}:path==='/api/auth/login'?
      {token:'fixture',refresh_token:'fixture-refresh',user_info:actor}:path==='/api/profile'?actor:[];
    return route.fulfill({json:{code:'1000',data}});
  });
  await page.route('**/api/medical_records/all?*',async route=>{
    const params=Object.fromEntries(new URL(route.request().url()).searchParams);
    qs.push(params);
    if (hold) { hold(); hold=null; await new Promise(r=>{release=r}); }
    if (nextStatus) {
      const code=nextStatus; nextStatus=null;
      return route.fulfill({json:{code,message:'Không tải được dữ liệu mẫu',data:null}});
    }
    const total=params.status==='completed'?0:13;
    const items=total?Array.from({length:Math.min(6,total-(+params.page-1)*6)},(_,i)=>({...fixture,medical_record_id:i+1,assigned_doctor_id:i%2===0?null:3,assigned_doctor_name:i%2===0?null:'Bác sĩ Mẫu',status:params.status||(i%3===0?'in_progress':'pending')})):[];
    return route.fulfill({json:{code:'1000',data:{items,total,page:+params.page,limit:6}}});
  });
  await page.goto(base+'/login');
  await page.fill('#login-phone','0900000002');await page.fill('#login-password','Smoke@123');await page.click('#btn-login-submit');
  const ready=()=>page.getByRole('heading',{name:/Danh sách hồ sơ · \d+ kết quả/}).waitFor();
  await ready(); const count=qs.length;
  const desktop=width>600;
  const search=desktop?'#q-filter-patient':'#mob-q-pat';
  const filter=desktop?'#q-filter-status':'#mob-q-status';
  const edit=async()=>{if(!desktop)await page.locator('#btn-mobile-filter').click()};
  await edit();await page.selectOption(filter,'in_progress');await page.fill(search,'abc');
  const submit=()=>page.getByRole('button',{name:'Áp dụng bộ lọc',exact:true}).click();
  await submit();assert.equal(qs.length,count);
  assert.equal(await page.locator(search).evaluate(node=>node.validity.patternMismatch),true);
  await page.fill(search,'12');
  assert.equal(qs.length,count);
  await page.locator(search).press('Enter');await ready();
  assert.deepEqual(qs.at(-1),{page:'1',limit:'6',status:'in_progress',patient_id:'12'});
  assert.match(await page.locator('.card-header').filter({hasText:'Đang lọc'}).innerText(),/Đang khám · BN #12/);checks+=2;
  await page.locator('#q-next').click();await ready();
  assert.deepEqual(qs.at(-1),{page:'2',limit:'6',status:'in_progress',patient_id:'12'});checks++;
  await page.locator('#btn-q-pending').click();await ready();
  assert.deepEqual(qs.at(-1),{page:'1',limit:'6',status:'pending',patient_id:'12'});
  assert.match(await page.locator('.care-panel').innerText(),/Trong 6 hồ sơ trên trang này/);
  assert.match(await page.locator('.care-panel').innerText(),/3\s+đang chờ phân công/);checks++;
  if(desktop&&screenshot) await page.screenshot({path:screenshot});
  await edit();await page.getByRole('button',{name:'Xóa bộ lọc',exact:true}).filter({visible:true}).click();await ready();
  assert.deepEqual(qs.at(-1),{page:'1',limit:'6'});
  await edit();await page.selectOption(filter,'completed');await submit();await ready();
  await page.getByText('Không có hồ sơ nào khớp bộ lọc hiện tại.').waitFor();checks+=2;
  nextStatus=1004;
  await page.locator('#btn-queue-reload').click();
  await page.getByRole('button',{name:'Thử lại',exact:true}).waitFor();
  assert.equal(await page.getByText('Đã tải lại hàng đợi khám',{exact:true}).count(),0);
  await page.getByRole('button',{name:'Thử lại',exact:true}).click();await ready();checks++;
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if (desktop) {
    const waiting=new Promise(r=>{hold=r});
    await page.locator('#btn-queue-reload').click();await waiting;
    await page.locator('[data-nav-path="/care/prescriptions"]').click();
    await page.waitForURL('**/care/prescriptions');
    release();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.getByRole('heading',{name:'Hàng đợi khám',exact:true}).count(),0);checks++;
  }
  assert.deepEqual(errors,[]);checks++;
  console.log('queue',width,'passed',qs.length,'requests');
  await page.close();
}
console.log(checks+' queue checks passed');
}finally{await browser.close();await new Promise(r=>web.close(r))}
