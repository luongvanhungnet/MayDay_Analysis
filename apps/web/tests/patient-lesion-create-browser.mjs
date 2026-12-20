// Banner, dialog, authorization-scoped contract and success/partial retry. No production.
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
  const pg=await browser.newPage({viewport:{width,height:900}});pg.setDefaultTimeout(8500);
  await pg.clock.setFixedTime(new Date('2026-12-21T11:00:00Z'));
  const errors=[],episodes=[],locations=[],photos=[],writes={episode:[],location:[],upload:[],photo:[]};
  let releaseEpisode;
  const episodeGate=new Promise(resolve=>{releaseEpisode=resolve;});
  pg.on('pageerror',e=>errors.push(e.message));
  await pg.route('**/api/**',async rt=>{
    const req=rt.request(),u=new URL(req.url()),path=u.pathname.slice(4),m=req.method(),post=m==='POST';
    const body=(!post||path==='/image-attachments/upload')?undefined:req.postDataJSON();
    let data=[],code=1000;
    if(path==='/auth/login')data={token:'qa',refresh_token:'qa',user_info:user};
    else if(path==='/profile')data=user;
    else if(path==='/health')data={native_schema:true};
    else if(path==='/medical_records/patients/4')data=[
      {medical_record_id:17,record_type:'MAN',status:'in_progress'},
      {medical_record_id:6,record_type:'MAN',status:'completed'},
      {medical_record_id:40,record_type:'ACUTE',status:'in_progress'},
    ];
    else if(path==='/lesion-episodes/my')data=episodes;
    else if(path==='/lesion-episodes'&&post){
      writes.episode.push(body);data={...body,episode_id:21+episodes.length,created_at:'2026-12-21'};episodes.unshift(data);
      if(writes.episode.length===1)await episodeGate;
    }
    else if(path.startsWith('/lesion-episodes/')){
      const ep=episodes.find(e=>e.episode_id===+path.split('/').pop());
      data={...ep,locations:locations.filter(x=>x.episode_id===ep?.episode_id)};
    }
    else if(path==='/lesion-locations'&&post){
      writes.location.push(body);
      if(writes.location.length===1){code=1004;data=null;}
      else {data={...body,lesion_location_id:7+locations.length};locations.unshift(data);}
    }
    else if(path==='/image-attachments/upload'&&post){
      writes.upload.push(req.postDataBuffer().toString());
      assert.match(writes.upload.at(-1),/name="medical_record_id"\r\n\r\n17/);data={attachment_id:100};
    }
    else if(path==='/lesion-photos'&&post){
      writes.photo.push(body);
      if(writes.photo.length===1){code=1004;data=null;}
      else{
        data={...body,photo_id:55};
        photos.push(data);
        // Simulate a committed write followed by a lost HTTP response.
        await rt.abort('connectionreset').catch(()=>{});
        return;
      }
    }
    else if(path.startsWith('/lesion-photos/location/'))data=photos.filter(x=>x.location_id===+path.split('/').pop());
    else if(path.startsWith('/image-attachments/view/'))return rt.fulfill({contentType:'image/png',body:png}).catch(()=>{});
    await rt.fulfill({json:{code:String(code),message:code===1000?'OK':'Không lưu được bước này.',data}}).catch(()=>{});
  });
  await pg.goto(origin+'/login');await pg.fill('#login-phone',user.phone);await pg.fill('#login-password','FixtureOnly!1');await pg.click('#btn-login-submit');
  await pg.locator('[data-nav-path="/patient/tracking/lesions"]').first().evaluate(el=>el.click());
  await pg.click('#btn-open-add-ep');
  const dialog=pg.getByRole('dialog');
  assert.deepEqual(await pg.locator('#ep-rec option').evaluateAll(opts=>opts.map(o=>o.value)),['17']);
  await pg.fill('#ep-name','Đợt gộp ban đầu');
  await pg.click('#btn-add-ep');
  assert.equal(writes.episode.length,0,'an unselected body zone prevents all writes');
  await pg.selectOption('#ep-create-part','Cẳng tay trái');
  await pg.fill('#ep-date','2026-12-19');
  await pg.fill('#ep-desc','Ghi chú kiểm thử');
  await pg.setInputFiles('#ep-create-file',{name:'lesion.png',mimeType:'image/png',buffer:png});
  assert.equal(await pg.locator('#ep-milestone').inputValue(),'start');
  await pg.selectOption('#ep-milestone','peak');
  await pg.fill('#ep-photo-date','2026-12-20');
  await pg.click('#btn-add-ep');
  await pg.getByRole('status').filter({hasText:'Đang lưu ghi nhận'}).waitFor();
  await pg.keyboard.press('Escape');
  assert(await dialog.isVisible(),'do not close through Escape during an in-flight chain');
  releaseEpisode();
  await pg.locator('#les-create-error').waitFor();
  assert.match(await pg.locator('#les-create-progress').innerText(),/Đã lưu: đợt tổn thương/);
  assert.equal(writes.episode.length,1);
  assert.equal(writes.upload.length,0);
  // Reopening retains both the acknowledged step and the selected File in this session.
  await pg.getByRole('button',{name:'Đóng hộp thoại'}).click();
  await pg.getByRole('button',{name:'Tiếp tục ghi nhận'}).click();
  assert.equal(await pg.inputValue('#ep-name'),'Đợt gộp ban đầu');
  assert(await pg.locator('#ep-name').isDisabled());
  assert.match(await pg.locator('[data-file-note]').innerText(),/lesion\.png/);
  await pg.click('#btn-add-ep');
  await pg.locator('#les-create-error').waitFor();
  assert.match(await pg.locator('#les-create-progress').innerText(),/vị trí cơ thể, tệp ảnh đã tải/);
  await pg.click('#btn-add-ep');
  await pg.locator('[data-lp-view="100"]').waitFor();
  await dialog.waitFor({state:'hidden'});
  assert.deepEqual(writes.episode,[{medical_record_id:17,name:'Đợt gộp ban đầu',description:'Ghi chú kiểm thử',occurred_at:'2026-12-19 00:00:00'}]);
  assert.deepEqual(writes.location,[{episode_id:21,body_part:'Cẳng tay trái'},{episode_id:21,body_part:'Cẳng tay trái'}]);
  assert.equal(writes.upload.length,1);
  assert.deepEqual(writes.photo,[0,1].map(()=>({episode_id:21,location_id:7,attachment_id:100,milestone:'peak',taken_at:'2026-12-20 00:00:00'})));
  assert.equal(episodes.length,1);assert.equal(locations.length,1);assert.equal(photos.length,1);
  await pg.click('#btn-open-add-ep');
  await pg.fill('#ep-name','Đợt không ảnh');
  await pg.selectOption('#ep-create-part','Cẳng chân phải');
  await pg.click('#btn-add-ep');
  await pg.locator('#lesion-episode-detail h2').filter({hasText:'Đợt không ảnh'}).waitFor();
  await pg.locator('#lesion-episode-detail [data-open-loc="8"][aria-pressed=true]').waitFor();
  await dialog.waitFor({state:'hidden'});
  assert.equal(episodes.length,2);assert.equal(locations.length,2);assert.equal(writes.upload.length,1);
  assert.deepEqual(errors,[]);assert(!await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1));
  console.log(`PASS ${width}px: required region and record scope, one-form save with and without image, partial/resume retained, lost response reconciled without duplicate writes.`);
  await pg.close();
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
