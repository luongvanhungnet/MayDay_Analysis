// Use the built SPA, an isolated contract fixture and a fresh browser context per role.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(resolve=>web.listen(0,'127.0.0.1',resolve));
const address='http://127.0.0.1:'+web.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
try {
 for (const [width, roleId, expectedNav] of [[1440,2,'/staff/queue'],[390,8,'/patient/records']]) {
  const page=await browser.newPage({viewport:{width,height:940}});
  const actor={user_id:roleId,role_id:roleId,full_name:'Minh hoạ UX',phone:'0900000008',is_active:1};
  const record={medical_record_id:237,patient_id:8,patient_name:'Người bệnh mẫu',status:'completed',
    record_type:roleId===2?'MAN':'TUY_CHINH',template_id:'KHM_01',template_name:'Phiếu mề đay',assigned_doctor_id:2};
  const doctorNotices=roleId===2?[{id:'301',title:'Thông báo thử cho bác sĩ',type:'system',
    body:'Thông tin giả lập trong hộp thư.',is_read:'0',created_at:'2026-12-18T06:10:00Z'},
    {id:'302',title:'Cập nhật nhật ký UAS7',type:'uas7_updated',is_read:'0',created_at:'2026-12-20T06:10:00Z',
      data:{event:'uas7_updated',medical_record_id:237,score_date:'2026-12-20'}}]:[];
  const uasRequests=[],noticesRead=[];
  const errors=[];
  let heldRecord=null, notifyRecordHeld;
  const requestHeld=new Promise(resolve=>{notifyRecordHeld=resolve;});
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/api/**',async route=>{
    const {pathname:p}=new URL(route.request().url());
    if(p==='/api/medical_records/237'&&heldRecord){
      const latch=heldRecord;heldRecord=null;notifyRecordHeld();await latch;
    }
    let data=[];
    if(p==='/api/health')data={native_schema:true};
    else if(p==='/api/auth/login')data={token:'mock',refresh_token:'mock2',user_info:actor};
    else if(p==='/api/profile')data=actor;
    else if(p==='/api/notifications/unread-count')data={unread_count:doctorNotices.length-noticesRead.length};
    else if(p==='/api/notifications/302'&&route.request().method()==='PUT'){noticesRead.push('302');data={};}
    else if(p.startsWith('/api/uas7-scores/week/')){uasRequests.push(new URL(route.request().url()).searchParams.get('start_date'));data={items:[]};}
    else if(p==='/api/notifications')data=route.request().url().includes('pagination=1')
      ? {items:doctorNotices,has_more:false}:doctorNotices;
    else if(/^\/api\/medical_records\/237(?:\/summary)?$/.test(p))data=record;
    else if(p==='/api/medical_records/237/template')data={sections:[]};
    else if(p==='/api/medical_records/patients/8')data=[record];
    else if(p==='/api/medical_records/all')data={items:[record],total:1,page:1};
    return route.fulfill({json:{code:'1000',data}});
  });
  // A foreign query must not survive the redirect or become part of a link.
  await page.goto(address+'/records/237?tab=labs&unrelated=fixture-marker');
  await page.waitForURL('**/login');
  await page.fill('#login-phone',actor.phone);await page.fill('#login-password','Fixture@123');
  await page.click('#btn-login-submit');
  await page.waitForURL('**/records/237?tab=labs');
  await page.locator('[data-active-tab=labs]').waitFor();
  assert.equal(await page.locator('#nav-links [aria-current]').getAttribute('data-nav-path'),expectedNav);
  assert(!page.url().includes('fixture-marker'));
  if(width===1440)await page.locator('[data-rec-tab=answers]').click();
  else await page.selectOption('#mob-rec-tab','answers');
  await page.waitForURL('**/records/237?tab=answers');
  await page.locator('[data-active-tab=answers]').waitFor();
  const toggle=page.locator('#md-search-toggle');
  const panel=page.locator('#md-search-popup');
  assert(await panel.isHidden());
  assert.equal(await page.locator('#btn-hard-sync,#md-settings').count(),0);
  const navRow=await page.locator('#nav-links').evaluate(nav=>{const n=nav.getBoundingClientRect(),p=document.getElementById('btn-header-profile').getBoundingClientRect();return Math.abs((n.top+n.bottom-p.top-p.bottom)/2)<2;});
  assert(navRow,'Nav and profile should share a row');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  const command=page.locator('#md-query');
  await command.fill('công cụ không tồn tại 9123');
  await page.locator('#md-tool-status').getByText('Không tìm thấy công cụ phù hợp.').waitFor({state:'attached'});
  await command.fill('toa');
  await page.getByRole('option',{name:'Theo dõi toa thuốc'}).waitFor();
  await command.press('ArrowDown');
  assert.equal(await command.getAttribute('aria-expanded'),'true');
  const selected=await command.getAttribute('aria-activedescendant');
  assert.ok(selected);
  assert.equal(await page.locator('#'+selected).getAttribute('aria-selected'),'true');
  assert.equal(await command.evaluate(node=>document.activeElement===node),true);
  await command.press('Escape');
  assert.equal(await command.getAttribute('aria-expanded'),'false');
  assert.equal(await command.getAttribute('aria-activedescendant'),null);
  assert(await panel.isHidden());
  assert(await toggle.evaluate(node=>document.activeElement===node));
  await page.keyboard.press('/');
  await command.fill('toa');
  await page.getByRole('option',{name:'Theo dõi toa thuốc'}).waitFor();
  await command.press('ArrowDown');
  await command.press('Enter');
  await page.waitForURL('**/care/prescriptions');
  await page.goBack();
  await page.waitForURL('**/records/237?tab=answers');
  await page.locator('[data-active-tab=answers]').waitFor();
  if(roleId===2){
    await page.locator('#btn-header-notifications').click();
    await page.locator('#md-notification-popup').getByText('Thông báo thử cho bác sĩ').waitFor();
    await page.locator('#btn-open-notification-inbox').click();
    await page.waitForURL('**/notifications');
    await page.locator('#view-root').getByText('Thông báo thử cho bác sĩ').first().waitFor();
    await page.locator('#btn-header-notifications').click();
    await page.locator('#md-notification-popup').getByText('Cập nhật nhật ký UAS7',{exact:true}).click();
    await page.locator('[data-active-tab=uas7] #rec-uas-results[data-notification-target]').waitFor();
    await page.waitForFunction(()=>document.querySelector('#rec-uas-start')?.value==='2026-12-14');
    assert(uasRequests.includes('2026-12-14'));
    await page.waitForFunction(()=>document.querySelector('#header-noti-badge')?.textContent==='1');
    assert.deepEqual(noticesRead,['302']);
  }
  // Queue/history must stay visible when an obsolete record request resolves after Back.
  await page.locator('[data-nav-path="'+expectedNav+'"]').click();
  await page.waitForURL('**'+expectedNav);
  let release;
  heldRecord=new Promise(resolve=>{release=resolve;});
  const routerUrl=await page.evaluate(()=>performance.getEntriesByType('resource').find(r=>/\/router\.js$/.test(r.name)).name);
  await page.evaluate(url=>{void import(url).then(m=>m.navigate('/records/237'));},routerUrl);
  await Promise.race([requestHeld,new Promise((_,reject)=>setTimeout(()=>reject(Error('Record request never started')),5000))]);
  await page.locator('[data-nav-path="'+expectedNav+'"]').click();
  await page.waitForURL('**'+expectedNav);
  await page.locator('#route-progress').waitFor({state:'hidden',timeout:5000});
  const expectedHeading=await page.locator('#view-root h1').innerText();
  release();
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('#view-root h1').innerText(),expectedHeading);
  assert.equal(await page.locator('#rec-title').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS dashboard tab links and command combobox',width);
  await page.close();
 }
}finally{await browser.close();await new Promise(resolve=>web.close(resolve));}
