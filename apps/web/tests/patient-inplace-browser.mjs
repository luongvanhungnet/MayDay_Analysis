// Route-level acceptance with isolated read/write fixtures. No production data.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+VilQAAAAASUVORK5CYII=','base64');
const user={user_id:4,role_id:8,full_name:'Patient fixture',phone:'0900000004',is_active:1};
try{
 for(const width of [1440,390]){
  const pg=await browser.newPage({viewport:{width,height:900}});pg.setDefaultTimeout(7000);
  const errors=[],saves=[],episodes=[{episode_id:21,name:'Đợt đầu',medical_record_id:17,created_at:'2026-12-20'}],
   locations={21:[{lesion_location_id:4,body_part:'Cụm vùng cũ',episode_id:21}]},
   photo=(n)=>({photo_id:n,attachment_id:n,milestone:'start',taken_at:'2026-12-'+String(n+7).padStart(2,'0'),location_id:4}),photos={4:Array.from({length:13},(_,i)=>photo(i+1))};
  let docNav=0,uploads=0,failLink=true,episodeListReads=0,episodeDetailReads=0,galleryReads=0;
  pg.on('pageerror',e=>errors.push(e.message));
  pg.on('request',r=>{if(r.isNavigationRequest()&&r.frame()===pg.mainFrame())docNav++;});
  await pg.route('**/api/**',async rt=>{
    const req=rt.request(),u=new URL(req.url()),p=u.pathname.slice(4),m=req.method(),body=m==='GET'||m==='DELETE'||p==='/image-attachments/upload'?{}:req.postDataJSON();
    let data=[],code=1000;
    if(p==='/auth/login')data={token:'qa',refresh_token:'qa',user_info:user};
    else if(p==='/profile')data=user;
    else if(p==='/health')data={native_schema:true};
    else if(p==='/medical_records/patients/4')data=Array.from({length:20},(_,i)=>({medical_record_id:i+1,record_type:'MAN',status:i===16?'in_progress':i===17?'pending':'completed',template_name:'Phiếu '+(i+1)}));
    else if(p==='/medical_records/18')data={medical_record_id:18,patient_id:4,record_type:'MAN',status:'pending',template_name:'Phiếu 18'};
    else if(p==='/lesion-episodes/my'){episodeListReads++;data=episodes;}
    else if(p==='/lesion-episodes'&&m==='POST'){data={...body,episode_id:22,created_at:'2026-12-21'};episodes.unshift(data);locations[22]=[];}
    else if(p.startsWith('/lesion-episodes/')){if(m==='GET')episodeDetailReads++;data=episodes.find(e=>e.episode_id===+p.split('/').pop());if(m==='PATCH')Object.assign(data,body);}
    else if(p.startsWith('/lesion-locations/episode/'))data=locations[p.split('/').pop()];
    else if(p==='/lesion-locations'&&m==='POST'){data={...body,lesion_location_id:7};locations[body.episode_id].unshift(data);photos[7]=[];saves.push(body);}
    else if(p.startsWith('/lesion-locations/')&&m==='PATCH'){data=Object.values(locations).flat().find(l=>l.lesion_location_id===+p.split('/').pop());Object.assign(data,body);}
    else if(p.startsWith('/lesion-photos/location/')){galleryReads++;data=photos[p.split('/').pop()]||[];}
    else if(p==='/image-attachments/user/4')data=[{attachment_id:98,medical_record_id:6,file_name:'different-record'},{attachment_id:99,medical_record_id:17,file_name:'same-record'}];
    else if(p==='/image-attachments/upload'){uploads++;const multipart=req.postDataBuffer().toString();assert.match(multipart,/name="medical_record_id"\r\n\r\n17/);data={attachment_id:100};}
    else if(p==='/lesion-photos'&&m==='POST'){if(failLink){failLink=false;code=9999;data=null;}else{data={...body,photo_id:55,taken_at:'2026-12-21'};photos[body.location_id].unshift(data);saves.push(body);}}
    else if(p.startsWith('/image-attachments/view/'))return rt.fulfill({contentType:'image/png',body:png}).catch(()=>{});
    await rt.fulfill({json:{code:String(code),message:code===1000?'OK':'Thử lại',data}}).catch(()=>{});
  });
  await pg.goto(origin+'/login');await pg.fill('#login-phone',user.phone);await pg.fill('#login-password','FixtureOnly!1');await pg.click('#btn-login-submit');
  await pg.locator('[data-rec-card="1"]').waitFor();
  assert(await pg.locator('#pr-date-from').isHidden());
  assert(await pg.locator('#pr-search').isHidden());
  const pageControl=await pg.locator('#pr-page-number').boundingBox(), firstRecord=await pg.locator('[data-rec-card="1"]').boundingBox();
  const previousPage=pg.getByRole('button',{name:'Trang trước',exact:true});
  const nextPage=pg.getByRole('button',{name:'Trang sau',exact:true});
  assert(await previousPage.isDisabled());
  assert.equal(await previousPage.innerText(),'Trang trước');
  assert.equal(await nextPage.innerText(),'Trang sau');
  assert((await previousPage.boundingBox()).x < pageControl.x && pageControl.x < (await nextPage.boundingBox()).x);
  assert(pageControl.y<firstRecord.y && (width!==1440 || pageControl.y<900));
  await pg.fill('#pr-page-number','3');await pg.press('#pr-page-number','Enter');await pg.locator('[data-rec-card="13"]').waitFor();
  await pg.fill('#pr-page-number','99');await pg.press('#pr-page-number','Enter');assert.equal(await pg.locator('#pr-page-number').evaluate(e=>e.validity.rangeOverflow),true);assert(await pg.locator('[data-rec-card="13"]').isVisible());
  await pg.press('#pr-page-number','Escape');assert.equal(await pg.inputValue('#pr-page-number'),'3');
  await pg.fill('#pr-page-number','2');await pg.press('#pr-page-number','Enter');await pg.locator('[data-rec-card="7"]').waitFor();
  await pg.locator('#search-fold-pr-toggle').press('Enter');
  assert.equal(await pg.locator('#pr-search').evaluate(el=>el===document.activeElement),true);
  await pg.click('[data-ps-status="pending"]');
  await pg.locator('[data-rec-card="18"]').waitFor();
  await pg.fill('#pr-search','Phieu 18');
  await pg.locator('[data-rec-card="18"]').waitFor();
  await pg.press('#pr-search','Escape');
  assert.equal(await pg.locator('#search-fold-pr-toggle').evaluate(el=>el===document.activeElement),true);
  assert(await pg.locator('#pr-search').isHidden());
  await pg.locator('[data-rec-card="18"] [data-open-rec-btn]').click();
  await pg.waitForURL('**/records/18');
  await pg.locator('#rec-status-badge').waitFor();
  await pg.goBack();
  await pg.waitForURL('**/patient/records');
  await pg.locator('[data-rec-card="18"]').waitFor();
  assert(await pg.locator('#pr-search').isHidden());
  await pg.click('#search-fold-pr-toggle');
  assert.equal(await pg.locator('#pr-search').inputValue(),'Phieu 18');
  assert.equal(await pg.locator('[data-ps-status="pending"]').getAttribute('aria-pressed'),'true');
  assert(!pg.url().includes('Phieu'));
  await pg.selectOption('#pr-sort','name-desc');
  await pg.locator('[data-rec-card="18"]').waitFor();
  await pg.click('#search-fold-pr-toggle');await pg.click('#search-fold-pr-toggle');
  assert.equal(await pg.inputValue('#pr-sort'),'name-desc');
  await pg.fill('#pr-date-from','2026-12-19');
  await pg.locator('#pr-matches .empty-state').waitFor();
  await pg.click('#pr-reset');
  await pg.locator('[data-rec-card="1"]').waitFor();
  assert.equal(await pg.inputValue('#pr-search'),'');
  assert.equal(await pg.inputValue('#pr-date-from'),'');
  assert.equal(await pg.inputValue('#pr-sort'),'default');
  assert.equal(await pg.locator('[data-ps-status="all"]').getAttribute('aria-pressed'),'true');
  await pg.selectOption('#pr-sort','name-desc');
  await pg.locator('[data-rec-card="20"]').first().waitFor();
  assert.equal(await pg.locator('[data-rec-card]').first().getAttribute('data-rec-card'),'20');
  await pg.click('#pr-next');
  assert.equal(await pg.locator('[data-rec-card]').first().getAttribute('data-rec-card'),'14');
  await pg.click('#pr-reset');await pg.locator('[data-rec-card="1"]').waitFor();
  assert.equal(await pg.locator('#btn-go-tracking,#btn-go-lesions').count(),0);
  const initialEpisodeListReads=episodeListReads;
  await pg.locator('[data-nav-path="/patient/tracking/lesions"]').first().evaluate(el=>el.click());
  await pg.locator('[data-open-loc="4"]').waitFor();const navStart=docNav;
  await pg.getByText('Chọn một vùng cơ thể để xem ảnh của vùng đó.').waitFor();
  assert(await pg.locator('#les-episode-from').isHidden());
  await pg.locator('[data-list]').evaluate(el=>{el.dataset.qaPersistent='yes';});
  await pg.click('[data-open-loc="4"]');await pg.locator('[data-lp-view="6"]').waitFor();
  assert.equal(await pg.locator('#lesion-photo-grid img').count(),6);
  const detailReadsBefore=episodeDetailReads,galleryReadsBefore=galleryReads;
  assert(await pg.locator('#les-episode-keyword').isHidden());
  await pg.click('#search-fold-les-episode-toggle');
  await pg.fill('#les-episode-keyword','dot dau');await pg.locator('[data-preview-episode="21"][aria-pressed=true]').waitFor();
  assert(await pg.locator('#les-location-keyword').isHidden());
  await pg.click('#search-fold-les-location-toggle');
  await pg.fill('#les-location-keyword','cum vung');await pg.locator('[data-open-loc="4"][aria-pressed=true]').waitFor();
  await pg.click('#search-fold-les-location-toggle');
  assert(await pg.locator('#les-location-keyword').isHidden());
  await pg.click('#search-fold-les-location-toggle');
  assert.equal(await pg.locator('#les-location-keyword').inputValue(),'cum vung');
  await pg.press('#les-location-keyword','Escape');
  assert(await pg.locator('#les-location-keyword').isHidden());
  await pg.click('#search-fold-les-episode-toggle');
  assert(await pg.locator('#les-episode-keyword').isHidden());
  assert.equal(episodeDetailReads,detailReadsBefore);
  assert.equal(galleryReads,galleryReadsBefore);
  assert.equal(await pg.locator('#lesion-photo-grid img').count(),6);
  await pg.click('#search-fold-les-photo-toggle');
  await pg.selectOption('#les-photo-sort','newest');
  await pg.locator('[data-lp-view="13"]').waitFor();
  assert.equal(await pg.locator('[data-lp-view]').first().getAttribute('data-lp-view'),'13');
  await pg.fill('#les-photo-from','2026-12-19');await pg.locator('[data-lp-view="12"]').waitFor();
  assert.equal(await pg.locator('[data-lp-view]').count(),2);
  await pg.click('#les-photo-reset');await pg.locator('[data-lp-view="1"]').waitFor();
  assert.equal(await pg.inputValue('#les-photo-sort'),'default');
  assert.equal(await pg.inputValue('#les-photo-from'),'');
  assert.equal(await pg.locator('[data-lp-view]').count(),6);
  await pg.click('#search-fold-les-photo-toggle');
  await pg.click('#pt-lesion-photos-next');await pg.locator('[data-lp-view="12"]').waitFor();await pg.click('#pt-lesion-photos-next');assert.equal(await pg.locator('#lesion-photo-grid img').count(),1);
  await pg.click('#btn-edit-loc');assert.equal(await pg.inputValue('#loc-part'),'Cụm vùng cũ');await pg.keyboard.press('Escape');
  await pg.click('#btn-open-add-ep');await pg.fill('#ep-name','Đợt kiểm thử');await pg.selectOption('#ep-create-part','Cẳng tay trái');await pg.click('#btn-add-ep');
  await pg.locator('#lesion-episode-detail h2').filter({hasText:'Đợt kiểm thử'}).waitFor();
  await pg.locator('h3').filter({hasText:'Cẳng tay trái'}).waitFor();
  // Separate later edits and additional regions are still available.
  await pg.click('#open-add-loc');assert.equal(await pg.locator('#loc-part option').count()>25,true);
  assert.equal(await pg.locator('#loc-part').evaluate(el=>el.tagName),'SELECT');
  await pg.keyboard.press('Escape');
  assert.deepEqual(saves.at(-1),{episode_id:22,body_part:'Cẳng tay trái'});
  await pg.click('#open-add-photo');await pg.locator('#lp-img option[value="99"]').waitFor({state:'attached'});assert.equal(await pg.locator('#lp-img option[value="98"]').count(),0);
  await pg.setInputFiles('#lp-file',{name:'lesion.png',mimeType:'image/png',buffer:png});await pg.selectOption('#lp-milestone','peak');await pg.fill('#lp-itch','0');
  await pg.click('#btn-save-lp');await pg.getByRole('alert').filter({hasText:'Đã tải ảnh lên nhưng chưa gắn'}).waitFor();
  await pg.click('#btn-save-lp');await pg.locator('[data-lp-view="100"]').waitFor();
  assert.equal(uploads,1);assert.deepEqual(saves.at(-1),{episode_id:22,location_id:7,attachment_id:100,milestone:'peak',itch_score:'0'});
  await pg.click('[data-lp-view="100"]');await pg.getByRole('dialog').locator('img[src^="blob:"]').waitFor();await pg.keyboard.press('Escape');
  assert.equal(docNav,navStart);assert.equal(episodeListReads,initialEpisodeListReads+1);assert.equal(await pg.locator('[data-list]').getAttribute('data-qa-persistent'),'yes');assert.equal(await pg.locator('#btn-les-back,#btn-back-ep-list').count(),0);
  assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);await pg.close();
  console.log('PASS '+width+'px patient records jump/bounds, persistent lesion workspace, zones, 6/6/1 photos, in-place upload retry once, scope and no page/list reload');
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
