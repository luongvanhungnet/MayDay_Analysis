import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+web.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
const widths=process.argv.includes('--desktop-only') ? [1440] : [1440,390];
const fixture={patient_id:12,patient_name:'Nguyễn Mẫu An',template_id:'MAU',status:'pending',intake_submitted_at:'2026-12-15T17:30:00Z'};
try {
for (const width of widths) {
  const page=await browser.newPage({viewport:{width,height:900},timezoneId:'America/Los_Angeles',reducedMotion:'reduce'});
  page.setDefaultTimeout(7000);
  const queries=[],errors=[];
  let nextFailure=false,missingSupport=false,hold=null,reply=null;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',async route=>{
    const u=new URL(route.request().url()), path=u.pathname;
    const actor={user_id:2,role_id:3,full_name:'Điều dưỡng mẫu',phone:'0900000002',is_active:1};
    let data=path==='/api/health'?{native_schema:true}:path==='/api/auth/login'?
      {token:'fixture',refresh_token:'fixture-refresh',user_info:actor}:path==='/api/profile'?actor:[];
    if(path==='/api/medical_records/all'){
      const params=Object.fromEntries(u.searchParams);queries.push(params);
      if(hold){const started=hold;hold=null;await new Promise(r=>{reply=r;started()});}
      if(nextFailure){nextFailure=false;return route.fulfill({json:{code:'1004',message:'Lỗi thử nghiệm'}}).catch(()=>{});}
      const total=params.status==='completed'?0:13;
      const items=Array.from({length:total},(_,i)=>({...fixture,medical_record_id:i+1}));
      if (params.sort==='oldest') items.reverse();
      const offset=(Number(params.page)-1)*6;
      data={items:items.slice(offset,offset+6),total,page:Number(params.page),limit:6,
        ...(params.sort?{sort_applied:params.sort}:{}),...(!missingSupport&&(params.submitted_from||params.submitted_to)?{submitted_range_applied:true}:{})};
    } else if(path==='/api/medical_records/13') data={...fixture,medical_record_id:13,patient_profile:{}};
    await route.fulfill({json:{code:'1000',data}}).catch(()=>{});
  });
  const ready=()=>page.getByRole('heading',{name:'Danh sách tiếp nhận'}).waitFor();
  await page.goto(base+'/login');await page.fill('#login-phone','0900000002');await page.fill('#login-password','Fixture!123');
  await page.click('#btn-login-submit');await ready();
  const fold=page.locator('#search-fold-queue-toggle');
  assert.equal(await fold.getAttribute('aria-expanded'),'false');
  assert(await page.locator('#q-filter-form').isHidden());
  await fold.click();
  assert(await page.locator('#q-filter-form').isVisible());
  assert.equal(await page.getByRole('button',{name:'Xóa khoảng ngày',exact:true}).count(),0);
  const status=page.getByRole('combobox',{name:'Trạng thái'}),dates=page.getByRole('group',{name:'Ngày gửi phiếu'});
  const from=dates.getByLabel('Từ ngày'),to=dates.getByLabel('Đến ngày');
  assert.equal(await status.count(),1);assert.equal(await status.locator('option').count(),6);
  assert.equal(await page.getByRole('button',{name:'Chờ tiếp nhận',exact:true}).count(),0);
  await status.selectOption('pending');await page.getByLabel('Tìm hồ sơ',{exact:true}).fill('Mẫu');
  await from.fill('2026-12-16');await to.fill('2026-12-17');
  await page.locator('#q-results .initial-orbit').waitFor();
  assert.equal(await page.locator('[data-open-record-btn]').count(),0);
  await ready();
  const params={page:'1',limit:'6',status:'pending',keyword:'Mẫu',submitted_from:'2026-12-16',submitted_to:'2026-12-17'};
  assert.deepEqual(queries.at(-1),params);
  assert.equal(await page.locator('#q-results').getByText(/16\/12\/2026 00:30:00/).first().count(),1);
  await page.getByLabel('Trang hiện tại').fill('3');await page.getByLabel('Trang hiện tại').press('Enter');await ready();
  assert.deepEqual(queries.at(-1),{...params,page:'3'});
  await page.locator('[data-open-record-btn="13"]:visible').click();await page.waitForURL('**/records/13');
  await page.getByRole('button',{name:/Quay lại hàng đợi/}).first().click();await ready();
  assert.equal(await fold.getAttribute('aria-expanded'),'false');
  await fold.click();
  assert.equal(await status.inputValue(),'pending');assert.equal(await from.inputValue(),'2026-12-16');
  assert.equal(await to.inputValue(),'2026-12-17');assert.deepEqual(queries.at(-1),{...params,page:'3'});
  // The previous request may arrive after validation has hidden it.
  const started=new Promise(r=>{hold=r});await page.locator('#btn-queue-reload').click();await started;
  const count=queries.length;await from.fill('2026-12-18');
  await page.getByRole('alert').filter({hasText:'Ngày bắt đầu không được sau ngày kết thúc'}).waitFor();
  assert.equal(await from.getAttribute('aria-invalid'),'true');reply();
  await page.getByLabel('Tìm hồ sơ',{exact:true}).fill('mới');await page.waitForTimeout(310);
  assert.equal(queries.length,count);assert.equal(await page.locator('[data-open-record-btn]').count(),0);
  await page.locator('#btn-q-clear').click();await ready();
  assert.deepEqual(queries.at(-1),{page:'1',limit:'6'});
  assert.equal(await from.getAttribute('aria-invalid'),null);
  assert.equal(await to.inputValue(),'');
  await from.fill('2026-12-16');await ready();assert.equal(queries.at(-1).submitted_from,'2026-12-16');assert.ok(!('submitted_to' in queries.at(-1)));
  await page.locator('#q-filter-sort').selectOption('oldest');await ready();
  assert.equal(queries.at(-1).sort,'oldest');assert.equal(queries.at(-1).page,'1');
  assert.equal(await page.locator('[data-open-record-btn="13"]:visible').count(),1);
  await fold.click();
  assert.equal(await fold.getAttribute('aria-expanded'),'false');assert.equal(await page.locator('[data-open-record-btn="13"]:visible').count(),1);
  await fold.click();assert.equal(await page.inputValue('#q-filter-sort'),'oldest');
  await page.locator('#btn-q-clear').click();await ready();assert.deepEqual(queries.at(-1),{page:'1',limit:'6'});
  assert.equal(await page.inputValue('#q-filter-sort'),'newest');assert.equal(await from.inputValue(),'');
  await to.fill('2026-12-17');await ready();assert.equal(queries.at(-1).submitted_to,'2026-12-17');assert.ok(!('submitted_from' in queries.at(-1)));
  missingSupport=true;await page.locator('#btn-queue-reload').click();
  await page.getByRole('alert').filter({hasText:'Máy chủ chưa hỗ trợ lọc theo ngày gửi phiếu'}).waitFor();
  assert.equal(await page.locator('[data-open-record-btn]').count(),0);
  missingSupport=false;await page.getByRole('button',{name:'Thử lại',exact:true}).click();await ready();
  await status.selectOption('completed');await ready();await page.getByText('Không có hồ sơ nào khớp bộ lọc hiện tại.').waitFor();
  nextFailure=true;await page.locator('#btn-queue-reload').click();
  await page.getByRole('button',{name:'Thử lại',exact:true}).click();await ready();
  assert.deepEqual(queries.at(-1),{page:'1',limit:'6',status:'completed',submitted_to:'2026-12-17'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if(width===1440&&process.env.MAYDAY_QUEUE_SCREENSHOT){await page.locator('#btn-q-clear').click();await ready();await page.screenshot({path:process.env.MAYDAY_QUEUE_SCREENSHOT});}
  assert.deepEqual(errors,[]);await page.close();
  console.log('PASS nurse queue at',width,'px: single status, date boundaries/focus, errors, cancellation, paging + return');
}
for (const width of widths) {
  const page=await browser.newPage({viewport:{width,height:900},timezoneId:'Asia/Ho_Chi_Minh'});
  page.setDefaultTimeout(7000);
  const queries=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const actor={user_id:3,role_key:'admin',role_id:1,full_name:'Quản trị mẫu',phone:'0900000003',is_active:1};
  let historyReads=0;
  const waiting={...fixture,medical_record_id:13,template_name:'Phiếu khám mẫu',created_at:'2026-12-16T10:00:00Z'};
  const completed={...waiting,medical_record_id:14,status:'completed',created_at:'2026-12-14T10:00:00Z',
    exam_date:'2026-12-20',assigned_doctor_name:'Bác sĩ mẫu',record_type:'CAP',visit_number:1};
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url());
    const path=url.pathname;
    let data=[];
    if(path==='/api/health') data={native_schema:true};
    if(path==='/api/auth/login') data={token:'fixture',refresh_token:'fixture-refresh',user_info:actor};
    if(path==='/api/profile') data=actor;
    if(path==='/api/medical_records/all'){
      const params=Object.fromEntries(url.searchParams);
      queries.push(params);
      const items=!params.status?[waiting,completed]:params.status==='completed'?[completed]:params.status==='pending'?[waiting]:[];
      data={items,total:items.length,page:Number(params.page),submitted_range_applied:true};
    }
    if(path==='/api/medical_records/14') data={...completed,patient_profile:{city_address:'Hà Nội'}};
    if(path==='/api/medical_records/patients/12'){
      historyReads++;
      data=[completed,waiting];
    }
    await route.fulfill({json:{code:'1000',data}}).catch(()=>{});
  });
  await page.goto(base+'/login');
  await page.fill('#login-phone',actor.phone);
  await page.fill('#login-password','Fixture!123');
  await page.click('#btn-login-submit');
  await page.getByRole('button',{name:'Hàng đợi khám',exact:true}).click();
  await page.getByRole('heading',{name:'Chờ tiếp nhận',exact:true}).waitFor();
  assert.deepEqual(queries.at(-1),{page:'1',limit:'10',status:'pending'});
  assert.equal(await page.getByRole('button',{name:'Chờ tiếp nhận',exact:true}).getAttribute('aria-pressed'),'true');
  assert.deepEqual((await page.locator('[data-queue-status]').allTextContents()).map(label=>label.trim()),
    ['Tất cả (trừ đã hủy)','Chờ tiếp nhận','Đang khám','Đã hoàn tất','Đã hủy','Bản nháp']);
  await page.getByRole('button',{name:'Tất cả (trừ đã hủy)',exact:true}).click();
  await page.getByRole('heading',{name:'Tất cả (trừ đã hủy)',exact:true}).waitFor();
  assert.deepEqual(queries.at(-1),{page:'1',limit:'10'});
  await page.getByRole('button',{name:'Chờ tiếp nhận',exact:true}).click();
  await page.getByRole('heading',{name:'Chờ tiếp nhận',exact:true}).waitFor();
  await page.getByRole('button',{name:'Ngày gửi phiếu',exact:true}).click();
  const dateFilter=page.getByRole('group',{name:'Khoảng ngày gửi phiếu'});
  await dateFilter.getByLabel('Từ ngày').fill('2026-12-16');
  await page.getByRole('heading',{name:'Chờ tiếp nhận',exact:true}).waitFor();
  assert.equal(queries.at(-1).submitted_from,'2026-12-16');
  await page.getByRole('button',{name:'Ngày gửi phiếu',exact:true}).click();
  await page.getByText('Ngày gửi phiếu từ 16/12/2026',{exact:true}).waitFor();

  await page.getByRole('button',{name:'Đã hoàn tất',exact:true}).click();
  const open=page.getByRole('button',{name:'Mở hồ sơ HS-14'});
  await open.waitFor();
  assert.equal(await page.getByText('Xem nhanh',{exact:true}).count(),0);
  await page.getByLabel('Tìm hồ sơ',{exact:true}).fill('Mẫu');
  await open.waitFor();
  assert.equal(queries.at(-1).keyword,'Mẫu');
  await open.click();
  await page.waitForURL('**/records/14');
  if (width===390) await page.locator('#mob-rec-tab').waitFor();
  else await page.getByRole('tab',{name:'Phiếu bệnh án'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Tiếp nhận',exact:true}).count(),0);
  assert.equal(await page.getByRole('heading',{name:'Hướng dẫn sau khám',exact:true}).count(),0);
  await page.getByText('Hồ sơ hành chính',{exact:true}).click();
  await page.getByText('Hà Nội',{exact:true}).waitFor();
  assert.equal(historyReads,0);
  await page.getByRole('button',{name:/Quay lại hàng đợi/}).first().click();
  await open.waitFor();
  assert.equal(await page.getByLabel('Tìm hồ sơ',{exact:true}).inputValue(),'Mẫu');
  assert.equal(queries.at(-1).status,'completed');
  assert.equal(queries.at(-1).submitted_from,'2026-12-16');

  await page.getByRole('button',{name:'Lịch sử khám của Nguyễn Mẫu An'}).click();
  await page.waitForURL('**/staff/patients/12');
  await page.getByRole('heading',{name:'Lịch sử khám · Nguyễn Mẫu An'}).waitFor();
  assert.equal(historyReads,1);
  assert.deepEqual(await page.locator('[data-open-hist-rec]').evaluateAll(buttons=>buttons.map(b=>b.dataset.openHistRec)),['13','14']);
  await page.locator('.list-card [data-open-hist-rec="14"]').click();
  await page.waitForURL('**/records/14');
  await page.getByRole('button',{name:/Quay lại lịch sử bệnh nhân/}).click();
  await page.getByRole('heading',{name:'Lịch sử khám · Nguyễn Mẫu An'}).waitFor();
  await page.getByRole('button',{name:/Quay lại hàng đợi/}).first().click();
  await open.waitFor();
  await page.getByRole('button',{name:'Đã hủy',exact:true}).click();
  await page.getByText('Không có hồ sơ phù hợp.',{exact:true}).waitFor();
  assert.equal(queries.at(-1).status,'cancelled');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  if(process.env.MAYDAY_ADMIN_QUEUE_SCREENSHOT){
    await page.getByRole('button',{name:'Chờ tiếp nhận',exact:true}).click();
    await page.getByRole('button',{name:'Mở hồ sơ HS-13'}).waitFor();
    await page.getByRole('button',{name:'Ngày gửi phiếu',exact:true}).click();
    await page.screenshot({path:`${process.env.MAYDAY_ADMIN_QUEUE_SCREENSHOT}-${width}.png`});
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS admin queue at',width,'px: status, direct record and history, retained search, empty list');
}
} finally{await browser.close();await new Promise(r=>web.close(r))}
