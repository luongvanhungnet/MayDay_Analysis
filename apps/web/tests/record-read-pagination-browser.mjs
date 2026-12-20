// npm run build -w @mayday/web first. Exercises real UI against synthetic, local-only data.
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
const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i+1));
try {
 for(const [width,native] of [[1440,true],[390,false]]){
  const page=await browser.newPage({viewport:{width,height:950}});page.setDefaultTimeout(5000);
  const doctor={user_id:3,role_id:2,phone:'0900000003',full_name:'Bác sĩ minh họa'};
  const record={medical_record_id:211,patient_id:5,patient_name:'Bệnh nhân minh họa',status:'in_progress',assigned_doctor_id:3,record_type:'MAN',template_id:'TMP'};
  const qs=seq(25,i=>({question_id:'Q'+i,question_text:'Câu '+i,type_question:'text',options:[]}));
  const answers=qs.map((q,i)=>({...q,form_type:'BENH_AN',id:i+1,answer_text:'Trả lời '+(i+1)}));
  let nLabs=25;
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()),p=url.pathname;
    let data=[];
    if(p==='/api/health')data={native_schema:native};
    else if(p==='/api/auth/login')data={token:'qa',refresh_token:'refresh',user_info:doctor};
    else if(p==='/api/profile')data=doctor;
    else if(p==='/api/medical_records/211'||p==='/api/medical_records/211/summary')data=record;
    else if(p==='/api/templates/TMP'||p==='/api/medical_records/211/template')data={sections:[{section_id:1,title:'Phần mẫu',questions:qs}]};
    else if(p==='/api/medical_records/211/answers')data=answers;
    else if(p==='/api/answer-images/1')data=seq(8,i=>({id:i,attachment_id:i,option_value:'Ảnh '+i}));
    else if(p==='/api/image-attachments/record/211')data=seq(25,i=>({attachment_id:i,file_name:'Ảnh hồ sơ '+i}));
    else if(p==='/api/lab-results/211')data=seq(nLabs,i=>({id:i,test_name:'Xét nghiệm '+i,lab_request_id:100+i,...(nLabs===8?{ordered_on:'2026-12-'+String(i).padStart(2,'0')}:{})}));
    else if(p.startsWith('/api/uas7-scores/week/'))data={items:[]};
    else if(p==='/api/lesion-episodes/record/211')data=seq(6,i=>({episode_id:i,name:'Đợt '+i}));
    else if(/^\/api\/lesion-episodes\/\d+$/.test(p)){
      const ep=Number(p.split('/').pop());
      data={episode_id:ep,name:'Đợt '+ep,created_at:ep===6?'2026-12-18T17:00:00Z':'2026-12-18T16:59:59Z',locations:ep===6?seq(5,i=>({lesion_location_id:i,body_part:'Vị trí '+i,photos:i===5?seq(7,j=>({attachment_id:j,milestone:'start'})):[]})):[]};
    }
    else if(p==='/api/medical_records/all')data={items:[record],total:1,page:1};
    else if(p.startsWith('/api/image-attachments/')&&/view|content/.test(p))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==','base64')});
    await route.fulfill({json:{code:'1000',message:'OK',data}});
  });
  await page.goto('http://127.0.0.1:'+web.address().port+'/login');
  await page.fill('#login-phone',doctor.phone);await page.fill('#login-password','Example@123');await page.click('#btn-login-submit');
  await page.waitForURL(url=>url.pathname!=='/login');
  await page.evaluate(async p=>{
    const router=await import(p);router.appState.viewCache.recordTabs['211']='labs';
    await router.navigate('/records/211',{origin:{type:'notifications',label:'Thông báo',path:'/notifications',related:{tab:'labs',itemId:'125',recordId:'211'}}});
  },routerPath);
  const panel=page.locator('#record-tab-content');
  const tab=async name=>{
    const nav=page.locator('[data-rec-tab="'+name+'"]');
    if(await nav.isVisible())await nav.click();else await page.locator('#mob-rec-tab').selectOption(name);
    await page.locator('#record-tab-content[data-active-tab="'+name+'"]').waitFor();
  };
  const next=k=>page.click('#rec-list-'+k+'-next');
  const prev=k=>page.click('#rec-list-'+k+'-prev');
  await panel.getByText('Xét nghiệm 25',{exact:true}).waitFor();
  assert.equal(await panel.locator('.list-card').count(),1);
  await prev('labs');
  assert.equal(await panel.locator('.list-card').count(),8);
  await next('labs');
  assert(await page.locator('#rec-list-labs-next').isDisabled());
  assert(await page.locator('#rec-list-labs-prev').evaluate(el=>el===document.activeElement));
  nLabs=8;await page.click('#btn-orders-reload');await panel.getByText('Xét nghiệm 1',{exact:true}).waitFor();
  assert.equal(await panel.locator('.list-card').count(),8);assert(await page.locator('#rec-list-labs-next').isDisabled());
  await panel.locator('.list-card').first().getByText('Xét nghiệm 8',{exact:true}).waitFor();
  await tab('answers');
  assert.equal(await panel.locator('.rec-answer-list dt').count(),10);
  if(!native){assert.equal(await panel.locator('.image-tile').count(),6);await next('answer-images-1');assert.equal(await panel.locator('.image-tile').count(),2);}
  await next('answers');await next('answers');
  assert.equal(await panel.locator('.rec-answer-list dt').count(),5);await panel.locator('.rec-answer-list').getByText('Câu 25',{exact:true}).waitFor();
  await page.click('#btn-start-edit-answers');await page.locator('#edit-ans-form').waitFor();
  assert.equal(await page.locator(native?'[data-encounter-input]':'[data-ea-qid]').count(),25);
  await page.click('#btn-ea-cancel');await panel.locator('.rec-answer-list').getByText('Câu 25',{exact:true}).waitFor();
  await tab('images');assert.equal(await panel.locator('.image-tile').count(),12);
  await next('images');await next('images');assert.equal(await panel.locator('.image-tile').count(),1);await panel.locator('[data-view-img="25"]').waitFor();
  await tab('lesions');assert.equal(await panel.locator('.list-card').count(),5);
  await panel.locator('.list-card').first().getByText('Đợt 6',{exact:true}).waitFor();
  await panel.locator('[data-rec-location-add="6"]').click();
  const locationDialog=page.getByRole('dialog');
  await locationDialog.locator('select[name="body_part"]').selectOption({label:'Bàn chân trái'});
  assert.equal(await locationDialog.locator('select[name="body_part"]').inputValue(),'Bàn chân trái');
  await page.keyboard.press('Escape');await locationDialog.waitFor({state:'hidden'});
  await next('locations-6');assert.equal(await panel.locator('.image-tile').count(),6);
  await next('photos-5');assert.equal(await panel.locator('.image-tile').count(),1);await panel.locator('[data-view-img="7"]').waitFor();
  assert(await page.locator('#rec-lesion-from').isHidden());
  await page.click('#search-fold-rec-lesions-toggle');
  assert.equal(await page.inputValue('#rec-lesion-sort'),'newest');
  await page.selectOption('#rec-lesion-sort','oldest');
  await panel.locator('.list-card').first().getByText('Đợt 1',{exact:true}).waitFor();
  await page.click('#search-fold-rec-lesions-toggle');
  await page.click('#rec-lesion-reset');
  await panel.locator('.list-card').first().getByText('Đợt 6',{exact:true}).waitFor();
  await page.click('#search-fold-rec-lesions-toggle');
  await page.fill('#rec-lesion-from','2026-12-19');
  assert.equal(await panel.locator('#rec-lesion-results .initial-orbit').count(),1);
  await panel.getByText('Đợt 6',{exact:true}).waitFor();
  assert.equal(await panel.locator('.list-card').count(),1);
  await tab('uas7');
  const weekRequest=page.waitForRequest(r=>r.url().includes('start_date=2026-12-11')&&r.url().includes('medical_record_id=211'));
  await page.fill('#rec-uas-start','2026-12-11');
  assert.equal(await panel.locator('#rec-uas-results .initial-orbit').count(),1);
  await weekRequest;await panel.locator('#rec-uas-results .day-card').first().waitFor();
  assert.equal(await panel.locator('.day-card strong').first().textContent(),'2026-12-11');
  assert.deepEqual(errors,[]);console.log('PASS record read lists',width,native?'native':'compatibility');
  await page.close();
 }
}finally{await browser.close();await new Promise(r=>web.close(r));}
