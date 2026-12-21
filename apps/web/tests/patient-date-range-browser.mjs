// Real routed UI against isolated synthetic data; no requests to production.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
const date=(i,n)=>i===n?'2026-12-18T17:00:00Z':'2026-12-18T16:59:59Z';
const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i+1));
const make=(kind)=>seq(16,i=>({id:i,score_date:i===16?'2026-12-19':'2026-12-18',daily_score:i,record_type:'MAN',status:'in_progress',
  episode_id:i,name:'Đợt '+i,lesion_location_id:i,body_part:'Vùng cơ thể '+i,photo_id:i,attachment_id:i,milestone:'onset',
  created_at:date(i,16),taken_at:date(i,1),medical_record_id:kind==='rec'?i:1,exam_date:i===16?'2026-12-19':'2026-12-18'}));
const patient={user_id:4,role_id:8,full_name:'Bệnh nhân mô phỏng',phone:'0900000004',is_active:1};
try{
 for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:960},timezoneId:'America/Los_Angeles'});
   page.setDefaultTimeout(8000);
   const errs=[];page.on('pageerror',e=>errs.push(e.message));
   const first='2026-12-10', latest='2026-12-11';
   await page.route('**/api/**',async rt=>{
     const u=new URL(rt.request().url()),p=u.pathname;
     let data=[];
     if(p==='/api/auth/login')data={token:'qa',refresh_token:'qa',user_info:patient};
     else if(p==='/api/profile')data=patient;
     else if(p==='/api/health')data={native_schema:true};
     else if(p=== '/api/medical_records/patients/4')data=make('rec').reverse().map(r=>({...r,
       created_at:r.medical_record_id===16?null:r.medical_record_id===1?'2026-12-30T00:00:00Z':r.created_at,
       intake_submitted_at:r.medical_record_id===16?null:r.created_at,
       template_name:r.medical_record_id===1?'A. Mẫu đầu':'Z. Mẫu cuối',
     }));
     else if(p.startsWith('/api/uas7-scores/patient/'))data=make('score');
     else if(p.startsWith('/api/uas7-scores/week/')){
       const key=u.searchParams.get('start_date');
       if(key===first)await new Promise(r=>setTimeout(r,720));
       data={start_date:key,days:[]};
     }else if(p==='/api/lesion-episodes/my')data=make('episode');
     else if(p==='/api/lesion-episodes/16')data={...make('episode').at(-1),locations:make('location')};
     else if(p==='/api/lesion-locations/episode/16')data=make('location');
     else if(p==='/api/lesion-photos/location/16')data=make('photo');
     else if(p==='/api/image-attachments/user/4')data=[{attachment_id:1,file_name:'QA'}];
     else if(p.startsWith('/api/image-attachments/view/'))return rt.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+VilQAAAAASUVORK5CYII=','base64')}).catch(()=>{});
     await rt.fulfill({json:{code:'1000',message:'OK',data}}).catch(()=>{});
   });
   await page.goto(base+'/login');
   await page.fill('#login-phone',patient.phone);await page.fill('#login-password','FixtureOnly!1');await page.click('#btn-login-submit');
   await page.locator('[data-rec-card="16"]').waitFor();
   assert.equal(await page.locator('[data-rec-card]').first().getAttribute('data-rec-card'),'16');
   async function dateFilter(prefix,zone,old,newItem){
     const toggle=page.locator('#search-fold-'+(prefix==='pr-date'?'pr':prefix)+'-toggle');
     const field=page.locator('#'+prefix+'-from');
     await toggle.waitFor();
     assert(await field.isHidden());
     await toggle.click();
     await field.fill('2026-12-19');
     assert.equal(await page.locator(zone+' .initial-orbit').count(),1);
     assert.equal(await page.locator(zone+' '+old).count(),0);
     await page.locator(zone+' '+newItem).waitFor();
     assert.equal(await page.locator(zone+' '+old).count(),0);
     assert.equal(await toggle.getAttribute('aria-expanded'),'true');
     await toggle.click();
     assert(await field.isHidden());
     assert.equal(await page.locator(zone+' '+newItem).count(),1);
     await toggle.click();
     assert.equal(await field.inputValue(),'2026-12-19');
   }
   await page.click('#pr-next');
   assert.equal(await page.locator('[data-rec-card]').first().getAttribute('data-rec-card'),'10');
   await page.click('#pr-prev');
   assert.equal(await page.locator('[data-rec-card]').first().getAttribute('data-rec-card'),'16');
   await page.click('#search-fold-pr-toggle');
   await page.selectOption('#pr-sort','oldest');
   await page.locator('[data-rec-card="15"]').waitFor();
   assert.notEqual(await page.locator('[data-rec-card]').first().getAttribute('data-rec-card'),'16');
   await page.selectOption('#pr-sort','name-asc');
   await page.locator('[data-rec-card="1"]').waitFor();
   assert.equal(await page.locator('[data-rec-card]').first().getAttribute('data-rec-card'),'1');
   await page.selectOption('#pr-sort','default');
   await page.locator('[data-rec-card="16"]').waitFor();
   await page.click('#search-fold-pr-toggle');
   await dateFilter('pr-date','#pr-matches','[data-rec-card="1"]','[data-rec-card="16"]');
   await page.click('[data-preview-rec="16"]');
   await page.getByRole('button',{name:'Mở hồ sơ đầy đủ'}).waitFor();
   await page.keyboard.press('Escape');
   assert.equal(await page.locator('#btn-go-tracking,#btn-go-lesions').count(),0);
   await page.locator('[data-nav-path="/patient/tracking/uas7"]').first().evaluate(el=>el.click());
   await page.locator('#uas-week-start').waitFor();
   const req=page.waitForRequest(r=>r.url().includes('start_date='+first));
   await page.fill('#uas-week-start',first);await req;
   await page.fill('#uas-week-start',latest);
   await page.locator('#uas-week-results .initial-orbit').waitFor();
   await page.locator('#uas-week-results .uas-day').first().waitFor();
   assert.equal(await page.locator('#uas-week-results .uas-day').first().getAttribute('data-date'),latest);
   await new Promise(r=>setTimeout(r,750));
   assert.equal(await page.locator('#uas-week-results .uas-day').first().getAttribute('data-date'),latest);
   if(width===390)await page.selectOption('#mob-uas-tab','history');else await page.click('[data-uas-tab=history]');
   const uasRows=page.locator('#uas-history-results tbody tr');
   assert.equal(await uasRows.first().getAttribute('data-total'),'16');
   // UAS7 history filters sit inline (no fold), like the shared tracking toolbars.
   await page.fill('#uas-history-from','2026-12-19');
   await page.locator('#uas-history-results tr[data-total="16"]').waitFor();
   assert.equal(await page.locator('#uas-history-results tr[data-total="1"]').count(),0);
   assert.match(await page.getByRole('navigation',{name:'Phân trang lịch sử UAS7'}).innerText(),/Trang 1\/1/);
   assert(await page.locator('#uas-page-next').isDisabled());
   await page.fill('#uas-history-to','2026-12-18');await page.getByText('Ngày bắt đầu không được sau ngày kết thúc.').waitFor();
   assert.equal(await uasRows.count(),0);
   await page.click('#uas-history-reset');await uasRows.first().waitFor();
   assert.equal(await page.inputValue('#uas-history-from'),'');assert.equal(await page.inputValue('#uas-history-to'),'');
   await page.selectOption('#uas-history-sort','oldest');
   assert.equal(await uasRows.first().getAttribute('data-total'),'1');
   await page.click('#uas-history-reset');await uasRows.first().waitFor();
   assert.equal(await page.inputValue('#uas-history-sort'),'default');
   assert.equal(await uasRows.first().getAttribute('data-total'),'16');
   assert.match(await page.getByRole('navigation',{name:'Phân trang lịch sử UAS7'}).innerText(),/Trang 1\/2/);
   await page.click('#uas-page-next');
   assert.equal(await uasRows.count(),2);
   await page.locator('[data-nav-path="/patient/tracking/lesions"]').first().evaluate(el=>el.click());
   assert.equal(await page.locator('[data-preview-episode]').first().getAttribute('data-preview-episode'),'16');
   await dateFilter('les-episode','#les-episode-results','[data-preview-episode="1"]','[data-preview-episode="16"]');
   await page.click('#btn-open-add-ep');
   await page.fill('#ep-name','Nháp đợt');
   await page.locator('#ep-date').waitFor();
   await page.keyboard.press('Escape');
   await page.click('[data-preview-episode="16"]');
   await page.click('#open-add-loc');await page.selectOption('#loc-part','Cẳng tay trái');await page.keyboard.press('Escape');
   assert.equal(await page.locator('#search-fold-les-location-toggle').count(),0);
   assert.equal(await page.locator('#loc-part').count(),0);
   assert.equal(await page.locator('[data-open-loc]').first().getAttribute('data-open-loc'),'16');
   await page.click('[data-open-loc="16"]');await page.locator('#open-add-photo').waitFor();
   assert.equal(await page.locator('#search-fold-les-photo-toggle').count(),0);
   assert.equal(await page.locator('#lesion-photo-grid [data-lp-view]').count(),6);
   assert.equal(await page.locator('[data-lp-view]').first().getAttribute('data-lp-view'),'16');
   assert.equal(await page.locator('#lesion-episode-detail').count(),1);
   assert.deepEqual(errs,[]);
   await page.close();
   console.log('PASS '+width+'px: exam dates, UAS7 auto-week + dates, lesion episode date range and unfiltered photo pagination, preserve drafts.');
 }
} finally {await browser.close();await new Promise(r=>server.close(r));}
