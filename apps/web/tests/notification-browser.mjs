import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
import {notificationDisplay,notificationDestination} from '../public/notification-display.js';

const root=new URL('../',import.meta.url);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',staticRoot:fileURLToPath(new URL('./dist',root)),fixtureMode:false});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});
const appURL='http://127.0.0.1:'+web.address().port;
const oldNotice={id:'50000',type:'lab_request',data:{medical_record_id:11}};
assert.equal(notificationDisplay(oldNotice).title,'Chỉ định xét nghiệm');
assert.equal(notificationDisplay(oldNotice).context,'Hồ sơ HS-11');
const historicalResult={type:'KET_QUA_CAN_LAM_SANG',title:'Có kết quả xét nghiệm',data:{medical_record_id:11,lab_request_id:123}};
assert.equal(notificationDisplay(historicalResult).title,'Có kết quả xét nghiệm · Chỉ định #123');
assert.equal(notificationDisplay({...historicalResult,title:'Kết quả xét nghiệm'}).title,'Kết quả xét nghiệm · Chỉ định #123');
assert.equal(notificationDisplay({type:'lab_request',data:{event:'lab_result_ready',medical_record_id:11}}).title,'Có kết quả xét nghiệm');
assert.equal(notificationDisplay({...historicalResult,title:'Chỉ định xét nghiệm'}).title,'Chỉ định xét nghiệm #123');
assert.equal(notificationDestination({type:'DON_THUOC',data:{medical_record_id:'//example.com/',url:'https://example.com/'}}).recordId,null);

try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:920}});page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const user={role_key:'patient',user_id:8,full_name:'Bệnh nhân mẫu',phone:'0900000123',is_active:1};
  const record={medical_record_id:11,patient_id:8,patient_name:'Bệnh nhân mẫu',assigned_doctor_id:3,record_type:'MAN',status:'completed'};
  const rows=[
   {id:'9',type:'KET_QUA_CAN_LAM_SANG',title:'Có kết quả xét nghiệm',body:'Vui lòng xem hồ sơ khám.',data:{medical_record_id:11,lab_request_id:123}},
   {id:'8',type:'DON_THUOC',title:'Đơn thuốc mới',body:'Vui lòng xem hồ sơ khám.',data:{medical_record_id:11,prescription_id:96}},
   {id:'7',type:'lab_request',body:'Mục cũ không có mã chỉ định',data:{medical_record_id:11}},
   {id:'6',type:'lab_request',data:{medical_record_id:99,lab_request_id:234}},
   {id:'5',type:'system',title:'Bảo trì cổng dịch vụ',body:'Thông tin mẫu, không có hồ sơ đích.',data:{}},
   ...Array.from({length:35},(_,i)=>({id:String(100+i),type:'system',title:'Cập nhật '+i,data:{}})),
  ].map(r=>({...r,is_read:'0',created_at:'2026-12-18T06:10:00Z'}));
  let markedAll=0;
  const writes=[];
  const row = id => rows.find(n=>n.id===id);
  const waitForState = async (predicate, max=2000) => {
    for(let dt=0;dt<max;dt+=25){if(predicate())return;await new Promise(r=>setTimeout(r,25));}
    assert(predicate(),'Server fixture state did not update');
  };
  await page.route('**/api/**',async route=>{
   const request=route.request(),url=new URL(request.url()),p=url.pathname,m=request.method();
   let data=[],code=1000;
   if(p==='/api/health')data={native_schema:true};
   else if(p==='/api/auth/login')data={token:'mock-token',refresh_token:'mock-refresh',user_info:user};
   else if(p==='/api/profile')data=user;
   else if(p==='/api/notifications/unread-count')data={unread_count:rows.filter(n=>n.is_read==='0').length};
   else if(p==='/api/notifications'){
    const limit=Number(url.searchParams.get('limit'))||20, current=Number(url.searchParams.get('page'))||1;
    data=rows.slice((current-1)*limit,current*limit);
   }
   else if(p==='/api/notifications/read-all'&&m==='PUT'){
    ++markedAll;rows.forEach(n=>n.is_read='1');data={marked_count:rows.length};
   }
   else if(/^\/api\/notifications\/\d+$/.test(p)&&m==='PUT'){
    const id=p.split('/').at(-1);writes.push(id);data=row(id);data.is_read='1';
   }
   else if(/^\/api\/medical_records\/11(?:\/summary)?$/.test(p))data=record;
   else if(p==='/api/medical_records/99/summary'){code=1009;data={};}
   else if(p==='/api/medical_records/patients/8')data=[record];
   else if(p==='/api/medical_records/11/template')data={sections:[]};
   else if(p==='/api/lab-results/11')data=[
    {id:51,test_name:'Xét nghiệm mẫu khác',lab_request_id:333,ordered_on:'2026-11-30',result_value:null},
    {id:52,test_name:'Xét nghiệm mẫu được nhắc đến',lab_request_id:123,ordered_on:'2026-12-01',result_value:'Dữ liệu mẫu'},
   ];
   else if(p==='/api/prescriptions/11')data=url.searchParams.get('prescription_id')==='96'
    ? {prescription_id:96,doctor_name:'Bác sĩ mẫu',items:[{medicine_name:'Thuốc mẫu thuộc toa 96'}]}
    : {prescription_id:98,doctor_name:'Bác sĩ mẫu',items:[{medicine_name:'Thuốc mẫu thuộc toa 98'}]};
   await route.fulfill({json:{code:String(code),message:code===1000?'OK':'Không có quyền',data}});
  });

  await page.goto(appURL+'/login');
  await page.fill('#login-phone',user.phone);
  await page.fill('#login-password','Test@1234');
  await page.click('#btn-login-submit');
  await page.waitForURL('**/patient/records');
  const bell = page.locator('#btn-header-notifications');
  const popup = page.locator('#md-notification-popup');
  await page.waitForFunction(()=>document.getElementById('header-noti-badge').textContent==='40');
  await bell.click();
  await popup.getByText('Có kết quả xét nghiệm · Chỉ định #123',{exact:true}).waitFor();
  assert.equal(await popup.locator('[data-open-notification]').count(),5);
  assert.equal(await popup.getByText('Chỉ định xét nghiệm #7',{exact:true}).count(),0,'Old notice cannot invent order ID');
  if(width===1440&&process.env.MAYDAY_NOTI_SCREENSHOT) await page.screenshot({path:process.env.MAYDAY_NOTI_SCREENSHOT});
  await popup.getByText('Chỉ định xét nghiệm #234',{exact:true}).click();
  await page.locator('#toast-container').getByText(/Không mở được hồ sơ đích/).waitFor();
  assert.deepEqual(writes,[]);assert.equal(row('6').is_read,'0');
  await popup.getByText('Có kết quả xét nghiệm · Chỉ định #123',{exact:true}).click();
  await page.waitForURL('**/records/11');
  await page.locator('[data-active-tab="labs"] [data-notification-target]').getByText('Chỉ định #123',{exact:true}).waitFor();
  // API creation order should survive even when shown order dates are reversed.
  assert.deepEqual(await page.locator('[data-active-tab="labs"] .list-card strong.md-staff-icon-label').allTextContents(),
    ['Xét nghiệm mẫu khác','Xét nghiệm mẫu được nhắc đến']);
  await waitForState(()=>row('9').is_read==='1');
  assert.deepEqual(writes,['9']);
  await page.waitForFunction(()=>document.getElementById('header-noti-badge').textContent==='39');
  await bell.click();
  await popup.getByText('Toa thuốc #96',{exact:true}).click();
  await page.locator('[data-active-tab="prescriptions"] [data-notification-target]').getByText('Toa #96',{exact:true}).waitFor();
  assert.equal(await page.getByText('Thuốc mẫu thuộc toa 98',{exact:true}).count(),0);
  await waitForState(()=>row('8').is_read==='1');
  await page.waitForFunction(()=>document.getElementById('header-noti-badge').textContent==='38');
  await bell.click();
  await popup.getByText('Bảo trì cổng dịch vụ',{exact:true}).click();
  await page.waitForURL('**/notifications');
  await page.locator('#noti-detail-panel').getByText('Bảo trì cổng dịch vụ',{exact:true}).waitFor();
  await waitForState(()=>row('5').is_read==='1');
  await page.locator('#noti-detail-panel').getByText('Đã đọc',{exact:true}).waitFor();
  await bell.click();
  await popup.getByRole('button',{name:'Đánh dấu tất cả đã đọc'}).click();
  await waitForState(()=>markedAll===1);
  await page.locator('#header-noti-badge').waitFor({state:'hidden'});
  assert.equal(rows.filter(n=>n.is_read==='0').length,0);
  assert.deepEqual(writes,['9','8','5']);
  assert.deepEqual(errors,[]);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log('PASS '+width+'px: verified target, old Rx, denied route, system detail, auto-read, and all-page read.');
  await page.close();
 }
}finally{await browser.close();await new Promise(r=>web.close(r));}
