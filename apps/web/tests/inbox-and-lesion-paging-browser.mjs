// Build first. Uses local UI + synthetic responses; write actions mutate only test fixtures.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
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
 for (const [width,legacy] of [[1440,false],[390,true]]){
  const page=await browser.newPage({viewport:{width,height:960}});
  page.setDefaultTimeout(6500);
  const notices=make(20,i=>({id:i,title:'Thông báo mẫu '+i,is_read:'0',created_at:'2026-12-18T09:00:00Z'}));
  const errors=[];
  const probes=[];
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
    else if(p==='/api/image-attachments/user/5')data=[{attachment_id:1,file_name:'Ảnh mẫu'}];
    else if(p==='/api/notifications'){
      const page=+u.searchParams.get('page')||1,limit=+u.searchParams.get('limit')||20;
      const rows=notices.slice((page-1)*limit,page*limit);
      if(limit===1)probes.push(page);
      data=!legacy&&u.searchParams.get('pagination')==='1'?{items:rows,has_more:page*limit<notices.length}:rows;
    }else if(p.startsWith('/api/notifications/')&&req.method()==='DELETE'){
      const index=notices.findIndex(n=>n.id===Number(p.split('/').at(-1)));
      if(index>=0)notices.splice(index,1);
      data={};
    }
    await route.fulfill({json:{code:'1000',message:'OK',data}});
  });
  await page.goto(origin+'/login');
  await page.fill('#login-phone',patient.phone);await page.fill('#login-password','Example@123');await page.click('#btn-login-submit');
  await page.waitForURL(u=>u.pathname!=='/login');
  await page.locator('[data-rec-card]').first().waitFor();
  const go=p=>page.evaluate(async({routerPath,p})=>(await import(routerPath)).navigate(p),{routerPath,p});
  const heading=(n,k)=>page.getByText(`Danh sách (Trang ${n} · ${k} mục)`,{exact:true}).waitFor();
  await go('/notifications');await heading(1,10);
  await page.click('#noti-next');await heading(2,10);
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

  await go('/patient/tracking/lesions');await page.click('[data-open-ep="41"]');
  await page.locator('[data-open-loc="1"]').waitFor();
  assert.equal(await page.locator('[data-open-loc]').count(),8);
  await page.fill('#loc-part','Vùng chưa lưu');await page.click('#pt-lesion-locations-next');
  assert.equal(await page.locator('[data-open-loc]').count(),3);
  assert.equal(await page.inputValue('#loc-part'),'Vùng chưa lưu');
  await page.click('[data-open-loc="9"]');await page.locator('[data-lp-view="1"]').waitFor();
  assert.equal(await page.locator('[data-lp-view]').count(),12);
  await page.fill('#lp-itch','4');await page.click('#pt-lesion-photos-next');
  assert.equal(await page.locator('[data-lp-view]').count(),3);
  assert.equal(await page.inputValue('#lp-itch'),'4');
  assert(await page.locator('[data-lp-view="15"]').isVisible());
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
     const rows=url.searchParams.get('status')==='pending'?[{medical_record_id:701,status:'pending'}]:records;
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
 await staffPage.selectOption('#lib-record-status','pending');
 await staffPage.locator('#lib-record option[value="701"]').waitFor({state:'attached'});
 assert(await staffPage.locator('#lib-record-next').isDisabled());
 console.log('PASS staff upload record picker: pages, status filter, keep selected file and draft');
 await staffPage.close();
}finally{await browser.close();await new Promise(r=>web.close(r));}
