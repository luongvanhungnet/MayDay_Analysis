// Build first. Uses local UI + synthetic responses; write actions mutate only test fixtures.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
import {dateInRange} from '../public/date-range.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const staticRoot=fileURLToPath(new URL('../dist',import.meta.url));
const routerPath='/'+JSON.parse(await readFile(staticRoot+'/build-manifest.json','utf8')).files.find(x=>x.endsWith('/router.js'));
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
const origin='http://127.0.0.1:'+web.address().port;
const make=(n,fn)=>Array.from({length:n},(_,i)=>fn(i+1));
const patient={user_id:5,role_id:8,full_name:'Bệnh nhân mẫu',phone:'0900000005',is_active:1};
const episode={episode_id:41,medical_record_id:211,name:'Đợt mẫu'};
const locations=make(11,i=>({lesion_location_id:i,body_part:'Vị trí mẫu '+i,photos:[]}));
const photos=make(15,i=>({photo_id:i,attachment_id:i,milestone:'onset',taken_at:'2026-12-18T09:00:00Z'}));
try{
 for (const [width,legacy] of [[1440,false],[390,false],[390,true]]){
  const page=await browser.newPage({viewport:{width,height:960},timezoneId:'America/Los_Angeles'});
  page.setDefaultTimeout(6500);
  const notices=make(20,i=>({id:i,title:'Thông báo mẫu '+i,is_read:'0',created_at:'2026-12-18T09:00:00Z'}));
  notices[3].title='Lịch hẹn sáng';
  notices[3].is_read='1';
  notices[7].title='Lịch hẹn chiều';
  const errors=[];
  const probes=[];
  const keywords=[];
  const dateQueries=[];
  let slowResponseSettled = false;
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname;
    let data=[];
    if(p.startsWith('/api/image-attachments/')&&!p.endsWith('/user/5'))
      return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+VilQAAAAASUVORK5CYII=','base64')});
    if(p==='/api/health')data={native_schema:true};
    else if(p==='/api/auth/login')data={token:'qa-token',refresh_token:'qa-refresh',user_info:patient};
    else if(p==='/api/profile')data=patient;
    else if(p==='/api/medical_records/patients/5')data=[{medical_record_id:211,patient_id:5,record_type:'MAN',status:'in_progress'}];
    else if(p==='/api/lesion-episodes/my')data=[episode];
    else if(p==='/api/lesion-episodes/41')data={...episode,locations};
    else if(p==='/api/lesion-locations/episode/41')data=locations;
    else if(p==='/api/lesion-photos/location/9')data=photos;
    else if(p==='/api/lesion-photos/location/10')data=photos.slice(0,1);
    else if(p==='/api/image-attachments/user/5')data=[{attachment_id:1,file_name:'Ảnh mẫu'}];
    else if(p==='/api/notifications'){
      const page=+u.searchParams.get('page')||1,limit=+u.searchParams.get('limit')||20;
      const keyword=u.searchParams.get('keyword')||'';
      const read=u.searchParams.get('read')||'all';
      const sort=u.searchParams.get('sort');
      const from=u.searchParams.get('date_from')||'';
      const to=u.searchParams.get('date_to')||'';
      const dateRange=Boolean(from||to);
      const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
      let filtered=notices;
      if(!legacy && (keyword||read!=='all'||dateRange)){
        keywords.push(keyword);
        if(dateRange)dateQueries.push({from,to,page});
        if(keyword==='sang')await new Promise(r=>setTimeout(r,750));
        filtered=notices.filter(n=>norm(n.title).includes(norm(keyword))&&(read==='all'||(n.is_read==='1')===(read==='read'))&&dateInRange(n.created_at,{from,to}));
      }
      if(!legacy&&sort==='oldest')filtered=[...filtered].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||b.id-a.id);
      const rows=filtered.slice((page-1)*limit,page*limit);
      if(limit===1)probes.push(page);
      data=!legacy&&u.searchParams.get('pagination')==='1'?{items:rows,has_more:page*limit<filtered.length,...(keyword||read!=='all'||dateRange?{search_applied:true}:{}),...(dateRange?{date_range_applied:true}:{}),...(sort?{sort_applied:sort}:{})}:rows;
    }else if(p.startsWith('/api/notifications/')&&req.method()==='DELETE'){
      const index=notices.findIndex(n=>n.id===Number(p.split('/').at(-1)));
      if(index>=0)notices.splice(index,1);
      data={};
    }
    try {await route.fulfill({json:{code:'1000',message:'OK',data}});}
    catch(error){if(u.searchParams.get('keyword')!=='sang')throw error;}
    finally {if(u.searchParams.get('keyword')==='sang')slowResponseSettled=true;}
  });
  await page.goto(origin+'/login');
  await page.fill('#login-phone',patient.phone);await page.fill('#login-password','Example@123');await page.click('#btn-login-submit');
  await page.waitForURL(u=>u.pathname!=='/login');
  await page.locator('[data-rec-card]').first().waitFor();
  const go=p=>page.evaluate(async({routerPath,p})=>(await import(routerPath)).navigate(p),{routerPath,p});
  const heading=(n,k)=>page.getByText(`Danh sách (Trang ${n} · ${k} mục)`,{exact:true}).waitFor();
  await go('/notifications');await heading(1,10);
  const styleOf=selector=>page.locator(selector).evaluate(el=>({weight:Number(getComputedStyle(el.querySelector('strong')).fontWeight),bg:getComputedStyle(el).backgroundColor}));
  const unreadStyle=await styleOf('[data-noti-select="2"]'),readStyle=await styleOf('[data-noti-select="4"]');
  assert(unreadStyle.weight>readStyle.weight);
  assert.notEqual(unreadStyle.bg,readStyle.bg);
  await page.fill('#noti-page-number','2');await page.press('#noti-page-number','Enter');await heading(2,10);
  assert(await page.locator('#noti-next').isDisabled());
  if(width===1440&&process.env.MAYDAY_INBOX_SCREENSHOT)await page.screenshot({path:process.env.MAYDAY_INBOX_SCREENSHOT});
  await page.click('#noti-prev');await heading(1,10);
  notices.splice(11);await page.click('#btn-noti-reload');await heading(1,10);
  await page.click('#noti-next');await heading(2,1);
  await page.locator('#btn-noti-delete').click();
  await page.getByRole('button',{name:'Xóa thông báo',exact:true}).click();
  await heading(1,10);
  assert(await page.locator('#noti-next').isDisabled());
  if(legacy)assert(probes.includes(11)&&probes.includes(21));
  else assert.deepEqual(probes,[]);
  const search=page.locator('#noti-keyword');
  const inboxSearchToggle=page.locator('#search-fold-inbox-toggle');
  assert(await search.isHidden());
  await inboxSearchToggle.click();
  assert(await search.isVisible());
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'noti-keyword');
  const initialSearch=legacy?null:page.waitForRequest(req=>new URL(req.url()).searchParams.get('keyword')==='sang');
  await search.fill('sang');
  assert.equal(await page.locator('[data-noti-select]').count(),0);
  assert(await page.locator('#noti-results .initial-orbit').isVisible());
  assert.equal(await page.locator('#noti-detail-panel').count(),0);
  if(legacy){
    await page.getByText('Cần cập nhật máy chủ để tìm trong hộp thư.').waitFor();
    assert.equal(await page.locator('[data-noti-select]').count(),0);
  }else{
    await initialSearch;
    for(let i=0;i<50&&!keywords.length;i++)await new Promise(r=>setTimeout(r,5));
    assert.deepEqual(keywords,['sang']);
    await search.fill('chieu');
    await page.locator('[data-noti-select="8"]').waitFor();
    assert.equal(await page.locator('[data-noti-select]').count(),1);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'noti-keyword');
    for(let i=0;i<50&&!slowResponseSettled;i++)await new Promise(r=>setTimeout(r,30));
    assert(slowResponseSettled);
    assert.equal(await page.locator('[data-noti-select="8"]').count(),1);
    assert.equal(await page.locator('[data-noti-select="4"]').count(),0);
    await page.selectOption('#noti-read-filter','read');
    await page.getByText('Không có thông báo phù hợp.').waitFor();
  }
  await inboxSearchToggle.click();
  assert(await search.isHidden());
  assert.equal(await inboxSearchToggle.getAttribute('aria-expanded'),'false');
  assert.equal((await search.inputValue()),legacy?'sang':'chieu');
  await inboxSearchToggle.click();
  await page.click('#noti-clear');await heading(1,10);
  if(!legacy){
    const request=page.waitForRequest(req=>new URL(req.url()).searchParams.get('sort')==='oldest');
    await page.selectOption('#noti-sort','oldest');
    await request;await heading(1,10);
    assert.equal(await page.locator('[data-noti-select]').first().getAttribute('data-noti-select'),String(Math.max(...notices.map(n=>n.id))));
    await inboxSearchToggle.click();
    await page.click('#noti-quick-clear');
    await heading(1,10);
    assert.equal(await page.locator('[data-noti-select]').first().getAttribute('data-noti-select'),'1');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'search-fold-inbox-toggle');
    await inboxSearchToggle.click();
    assert.equal(await page.locator('#noti-sort').inputValue(),'newest');
  }
  assert.equal(await search.inputValue(),'');
  notices[1].created_at='2026-12-18T16:59:59.999Z';
  notices[7].created_at='2026-12-18T17:00:00Z';
  await page.fill('#noti-sent-from','2026-12-19');
  assert.equal(await page.locator('[data-noti-select]').count(),0);
  assert(await page.locator('#noti-results .initial-orbit').isVisible());
  if(legacy)await page.getByText('Cần cập nhật máy chủ để tìm trong hộp thư.').waitFor();
  else {
    await page.locator('[data-noti-select="8"]').waitFor();
    assert.equal(await page.locator('[data-noti-select]').count(),1);
    assert(await page.locator('[data-noti-select="8"]').getByText(/19\/12\/2026/).isVisible());
    assert.deepEqual(dateQueries.at(-1),{from:'2026-12-19',to:'',page:1});
    await page.fill('#noti-sent-to','2026-12-18');
    await page.getByRole('alert').getByText('Ngày bắt đầu không được sau ngày kết thúc.').waitFor();
    assert.equal(await page.locator('[data-noti-select]').count(),0);
    await page.fill('#noti-sent-to','2026-12-19');
    await page.locator('[data-noti-select="8"]').waitFor();
    assert.deepEqual(dateQueries.at(-1),{from:'2026-12-19',to:'2026-12-19',page:1});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  await page.click('#noti-clear');await heading(1,10);
  assert.equal(await page.inputValue('#noti-sent-from'),'');
  assert.equal(await page.inputValue('#noti-sent-to'),'');

  await go('/patient/tracking/lesions');await page.click('[data-preview-episode="41"]');
  await page.locator('[data-open-loc="1"]').waitFor();
  assert.equal(await page.locator('[data-open-loc]').count(),8);
  assert(await page.locator('#search-fold-les-episode-toggle').isVisible());
  assert.match(await page.getByRole('navigation',{name:'Phân trang đợt tổn thương'}).innerText(),/Trang 1\/1/);
  assert(await page.locator('#les-page-prev').isDisabled());
  assert(await page.locator('#les-page-next').isDisabled());
  assert.equal(await page.locator('#les-page-page-number').getAttribute('max'),'1');
  assert.equal(await page.locator('#search-fold-les-location-toggle').count(),0);
  for (const prefix of ['les-page','pt-lesion-locations']) {
    const prev=page.locator('#'+prefix+'-prev'),next=page.locator('#'+prefix+'-next');
    const steps=prev.locator('..');
    const rect=await steps.boundingBox(),a=await prev.boundingBox(),b=await next.boundingBox();
    assert(Math.abs(a.y-b.y)<1 && a.x+a.width<=b.x, prefix+' buttons must stay side by side');
    const nav=prev.locator('xpath=ancestor::nav');
    const bounds=await nav.boundingBox();
    assert(rect.x>=bounds.x-1 && rect.x+rect.width<=bounds.x+bounds.width+1);
    const input=await page.locator('#'+prefix+'-page-number').boundingBox();
    assert(input.width<=55 && input.width>=42, 'compact, usable page-number field');
  }
  // Force the narrow-card breakpoint without changing the page's layout elsewhere.
  const episodeNav=page.locator('#les-page-prev').locator('xpath=ancestor::nav');
  await episodeNav.evaluate(el=>{el.style.maxInlineSize='240px';});
  const narrowBefore=await page.locator('#les-page-prev').boundingBox();
  const narrowAfter=await page.locator('#les-page-next').boundingBox();
  assert(Math.abs(narrowBefore.y-narrowAfter.y)<1 && narrowAfter.x>narrowBefore.x);
  assert(await episodeNav.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await episodeNav.evaluate(el=>{el.style.removeProperty('max-inline-size');});
  await page.click('#pt-lesion-locations-next');
  assert.equal(await page.locator('[data-open-loc]').count(),3);
  assert.equal(await page.locator('#loc-part').count(),0);
  await page.click('[data-open-loc="9"]');await page.locator('[data-lp-view="1"]').waitFor();
  assert.equal(await page.locator('[data-lp-view]').count(),6);
  assert.equal(await page.locator('#search-fold-les-photo-toggle').count(),0);
  await page.click('#pt-lesion-photos-next');
  assert.equal(await page.locator('[data-lp-view]').count(),6);await page.click('#pt-lesion-photos-next');
  assert.equal(await page.locator('[data-lp-view]').count(),3);
  assert.equal(await page.locator('#lp-itch').count(),0);
  assert(await page.locator('[data-lp-view="15"]').isVisible());
  await page.click('[data-open-loc="10"]');await page.locator('[data-lp-view="1"]').waitFor();
  assert.match(await page.getByRole('navigation',{name:'Phân trang ảnh tổn thương'}).innerText(),/Trang 1\/1/);
  assert(await page.locator('#pt-lesion-photos-next').isDisabled());
  assert.deepEqual(errors,[]);
  await page.close();console.log('PASS inbox and patient lesion pagination',width,legacy?'legacy API':'paged API');
 }
 const staffPage=await browser.newPage({viewport:{width:1440,height:960}});
 const staff={...patient,role_id:2,user_id:3};
 const records=make(24,i=>({medical_record_id:600+i,patient_id:i,record_type:'MAN',status:'in_progress'}));
 await staffPage.route('**/api/**',async route=>{
   const url=new URL(route.request().url());
   let data=[];
   if(url.pathname==='/api/auth/login')data={token:'qa-token',refresh_token:'qa-refresh',user_info:staff};
   if(url.pathname==='/api/profile')data=staff;
   if(url.pathname==='/api/health')data={native_schema:true};
   if(url.pathname==='/api/medical_records/all'){
     const size=Number(url.searchParams.get('limit'))||20;
     const page=Number(url.searchParams.get('page'))||1;
     const keyword=url.searchParams.get('keyword');
     const rows=(url.searchParams.get('status')==='pending'?[{medical_record_id:701,status:'pending'}]:records).filter(r=>!keyword||keyword===`HS-${r.medical_record_id}`);
     data={items:rows.slice((page-1)*size,page*size),total:rows.length};
   }
   await route.fulfill({json:{code:'1000',message:'OK',data}});
 });
 await staffPage.goto(origin+'/login');
 await staffPage.fill('#login-phone',staff.phone);await staffPage.fill('#login-password','Example@123');await staffPage.click('#btn-login-submit');
 await staffPage.waitForURL(u=>u.pathname!=='/login');
 await staffPage.evaluate(async routerPath=>(await import(routerPath)).navigate('/library'),routerPath);
 await staffPage.locator('#lib-record option[value="620"]').waitFor({state:'attached'});
 assert.equal(await staffPage.locator('#lib-record option[value="624"]').count(),0);
 await staffPage.setInputFiles('#lib-file-input',{name:'qa.png',mimeType:'image/png',buffer:Buffer.from('synthetic; not uploading')});
 await staffPage.fill('#lib-desc','Nháp mô tả');
 await staffPage.click('#lib-record-next');
 await staffPage.locator('#lib-record option[value="624"]').waitFor({state:'attached'});
 assert.equal(await staffPage.locator('#lib-record option[value="620"]').count(),0);
 assert.equal(await staffPage.locator('#lib-file-input').evaluate(el=>el.files.length),1);
 assert.equal(await staffPage.inputValue('#lib-desc'),'Nháp mô tả');
 assert(await staffPage.locator('#lib-record-search').isHidden());
 assert(await staffPage.locator('#lib-record').isVisible(),'Required record picker remains available');
 await staffPage.click('#search-fold-lib-record-toggle');
 await staffPage.fill('#lib-record-search','HS-624');
 await staffPage.locator('#lib-record-message .initial-orbit').waitFor();
 assert.equal(await staffPage.locator('#lib-record option[value="624"]').count(),0);
 await staffPage.locator('#lib-record option[value="624"]').waitFor({state:'attached'});
 assert.equal(await staffPage.locator('#lib-file-input').evaluate(el=>el.files.length),1);
 await staffPage.fill('#lib-record-search','');
 await staffPage.selectOption('#lib-record-status','pending');
 await staffPage.locator('#lib-record option[value="701"]').waitFor({state:'attached'});
 assert(await staffPage.locator('#lib-record-next').isDisabled());
 await staffPage.click('#lib-record-reset');
 await staffPage.locator('#lib-record option[value="620"]').waitFor({state:'attached'});
 assert.equal(await staffPage.inputValue('#lib-record-status'),'in_progress');
 assert.equal(await staffPage.inputValue('#lib-record-search'),'');
 assert.equal(await staffPage.locator('#lib-file-input').evaluate(el=>el.files.length),1);
 console.log('PASS staff upload record picker: pages, status filter, keep selected file and draft');
 await staffPage.close();
}finally{await browser.close();await new Promise(r=>web.close(r));}
