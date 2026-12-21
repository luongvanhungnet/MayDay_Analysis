// Record 237 is a synthetic fixture; never calls a deployment or writes clinical data.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const staticRoot=fileURLToPath(new URL('../dist',import.meta.url));
const router='/'+JSON.parse(await readFile(staticRoot+'/build-manifest.json','utf8')).files.find(f=>f.endsWith('/router.js'));
const host=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot});
await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+host.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
const questions=Array.from({length:3},(_,i)=>({question_id:'Q'+i,question_text:'Câu chuyên môn '+(i+1),type_question:'text',options:[]}));
const answers=[...questions.map(q=>({...q,form_type:'BENH_AN'})),...Array.from({length:4},(_,i)=>({question_id:'I'+i,question_text:'Câu tiếp nhận '+(i+1),form_type:'PHAN_LOAI'}))].map((q,i)=>({...q,answer_id:i+1,answer_text:'Dữ liệu minh họa'}));
const record={medical_record_id:237,patient_id:9,assigned_doctor_id:3,assigned_doctor_name:'Bác sĩ minh họa',patient_name:'Người bệnh minh họa',
  patient_profile:{city_address:'Hà Nội',date_of_birth:'1993-07-21',phone:'0900000009'},patient_year_of_birth:1993,patient_age:33,patient_gender:'Nu',
  status:'completed',record_type:'CAP',template_id:'TEST',template_name:'Phiếu khám mẫu',visit_number:1,exam_date:'2026-12-19',
  created_at:'2026-12-18T10:05:00Z',updated_at:'2026-12-19T08:10:00Z',completed_at:'2026-12-19T08:10:00Z',
  instructions:'Hướng dẫn minh họa sau khám',follow_up_date:'2027-01-08'};
try{
 const desktop=[[1440,'patient'],[1440,'doctor'],[1440,'nurse'],[1440,'admin']];
 for(const [width,role] of process.argv.includes('--desktop-only')?desktop:[...desktop,[390,'doctor'],[390,'admin']]){
  const ctx=await browser.newContext({viewport:{width,height:960},permissions:['clipboard-read','clipboard-write'],reducedMotion:'reduce'});
  const page=await ctx.newPage();page.setDefaultTimeout(6500);
  const user={user_id:{patient:9,doctor:3,nurse:7,admin:1}[role],role_id:{patient:8,doctor:2,nurse:3,admin:1}[role],phone:'0900000001',full_name:'Người dùng minh họa',is_active:1};
  const errors=[],writes=[],requests=[];page.on('pageerror',e=>errors.push(e.message));let failingRx=false,status='completed';
  await page.route('**/api/**',async r=>{
    const path=new URL(r.request().url()).pathname;requests.push(path);
    if(r.request().method()!=='GET'&&path!=='/api/auth/login')writes.push(path);
    let data=[],code=1000;
    if(path==='/api/health')data={native_schema:true};
    else if(path==='/api/auth/login')data={token:'fixture-access',refresh_token:'fixture-refresh',user_info:user};
    else if(path==='/api/profile')data=user;
    else if(path==='/api/medical_records/237'||path==='/api/medical_records/237/summary')data={...record,status,record_type:status==='in_progress'?'MAN':'CAP'};
    else if(path==='/api/medical_records/237/answers')data=answers;
    else if(path==='/api/medical_records/237/template')data={sections:[{title:'Phiếu thử',questions}]};
    else if(path==='/api/prescriptions/237'){data=status==='in_progress'?{prescription_id:501,doctor_name:'Bác sĩ minh họa',items:[{medicine_name:'Thuốc minh họa'}]}:{};if(failingRx)code=9999;}
    else if(path==='/api/lab-results/237'&&status==='in_progress')data=[{id:900,lab_request_id:80,test_name:'Xét nghiệm minh họa',result_value:'0'}];
    else if(path==='/api/lesion-episodes/record/237')data=[{episode_id:77,name:'Đợt thử nghiệm'}];
    else if(path==='/api/lesion-episodes/77')data={episode_id:77,name:'Đợt thử nghiệm',locations:[{lesion_location_id:78,body_part:'Cẳng tay trái',photos:[]}]};
    else if(path==='/api/uas7-scores/week/9')data={week_score:'5',completed_days:'1',items:[{score_date:new URL(r.request().url()).searchParams.get('start_date'),iss7:'3',hss7:'2',daily_score:'5'}]};
    else if(path==='/api/medical_records/all')data={items:[record],total:1,page:1,limit:6};
    await r.fulfill({json:{code,message:code===1000?'OK':'Lỗi đọc dữ liệu',data}});
  });
  await page.goto(origin+'/login');await page.fill('#login-phone',user.phone);await page.fill('#login-password','Local-test-only');await page.click('#btn-login-submit');await page.waitForURL(u=>u.pathname!='/login');
  const go=(path,opts)=>page.evaluate(async({router,path,opts})=>(await import(router)).navigate(path,opts),{router,path,opts});
  const select=async tab=>{
    if(width===390)await page.locator('#mob-rec-tab').selectOption(tab);
    else await page.locator('#rec-tab-'+tab).click();
    await page.locator('#record-tab-content[data-active-tab="'+tab+'"]').waitFor();
  };
  await go('/records/237',{origin:{path:role==='patient'?'/patient/records':'/staff/queue',label:'Về danh sách đã lọc',type:'caller'}});
  await page.locator('#record-tab-content[data-active-tab="overview"]').waitFor();
  if(role==='admin'){
    assert.equal(await page.locator('[data-rec-tab]').count(),7);
    assert.equal(await page.locator('#btn-rec-admin-del,#btn-rec-cancel').count(),0);
    for(const path of ['/api/medical_records/237/template','/api/medical_records/237/answers','/api/prescriptions/237','/api/lab-results/237','/api/image-attachments/record/237']){
      assert(requests.includes(path),'admin should read '+path);
    }
  }
  {
    const overview=page.locator('#record-tab-content'),profile=page.locator('.rp-disclosure');
    await overview.getByText('Hướng dẫn minh họa sau khám',{exact:true}).waitFor();
    assert.match(await overview.locator('.rec-follow-up').innerText(),/08\/01\/2027/);
    assert.match(await page.locator('.rec-key-facts').innerText(),/19\/12\/2026/);
    assert.equal(await page.locator('#rec-assigned-doctor').getAttribute('href'),'/records/237/doctor');
    assert(await overview.getByRole('heading',{name:'Dòng thời gian'}).isVisible());
    if(role==='doctor' && width===1440){
      const administrative=await profile.boundingBox();
      const context=await overview.locator('.rec-overview-context').boundingBox();
      assert(administrative && context && administrative.x+administrative.width<context.x);
      assert.equal(await page.locator('#btn-rec-complete,[data-edit-question]').count(),0);
      if(process.env.RECORD_DETAIL_SCREENSHOT)await page.screenshot({path:process.env.RECORD_DETAIL_SCREENSHOT});
    }
    assert.equal(await overview.locator('[data-record-question], [data-open-clinical-form]').count(),0);
    assert.doesNotMatch(await overview.innerText(),/câu chuyên môn đã (điền|lưu)/i);
    assert.equal(await profile.getAttribute('open'),'');
    assert(await profile.locator('.rp-grid').isVisible());
    if(role==='doctor' && width===1440 && process.env.RECORD_PROFILE_SCREENSHOT){
      await profile.screenshot({path:process.env.RECORD_PROFILE_SCREENSHOT});
    }
    for(const tab of ['images','labs','prescriptions','lesions'])assert.equal(await page.locator('#rec-tab-'+tab+' .rec-progress').count(),0);
    for(const tab of ['uas7','lesions'])assert.match(await page.locator('#rec-tab-'+tab).textContent(),/Không áp dụng/);
    assert.equal(requests.some(x=>x.includes('/uas7-scores/')||x.includes('/lesion-episodes/')),false);
    await select('uas7');await overview.getByRole('button',{name:'Về tổng quan hồ sơ'}).click();await overview.getByText('Hướng dẫn minh họa sau khám',{exact:true}).waitFor();
    await select('answers');
    await overview.getByRole('heading',{name:'Câu trả lời đã lưu (7)'}).waitFor();assert.doesNotMatch(await overview.innerText(),/câu chuyên môn đã (điền|lưu)/i);
    assert.equal(await overview.locator('[data-record-question]:visible').count(),3);
    assert.doesNotMatch(await overview.innerText(),/Tổng 7 câu đã lưu:|Tiến độ của phiếu chỉ tính/);
    assert.equal(new URL(page.url()).search,'?tab=answers');await page.locator('#btn-rec-copy').click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),origin+'/records/237?tab=answers');
    // Credentials are held in memory; a fresh page may legitimately require sign-in again.
    await page.reload();
    await page.locator('#login-phone, #record-tab-content').first().waitFor();
    if(await page.locator('#login-phone').count()){
      await page.fill('#login-phone',user.phone);await page.fill('#login-password','Local-test-only');await page.click('#btn-login-submit');
    }
    await page.locator('#record-tab-content[data-active-tab="answers"]').waitFor();
    failingRx=true;await select('prescriptions');await overview.locator('[role="alert"]').waitFor();
    assert(!/Chưa có toa thuốc/.test(await overview.innerText()));
    await select('labs');assert.match(await overview.innerText(),/Chưa có chỉ định xét nghiệm/);
    assert.equal(await overview.locator('[role="alert"]').count(),0,'Failure reading Rx must not mark the labs request as failed.');
    const last=requests.length;await page.locator('#btn-orders-reload').click();await page.waitForFunction(()=>document.querySelector('#btn-orders-reload'));
    assert(!requests.slice(last).includes('/api/prescriptions/237'),'Lab reload should be scoped to labs.');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  if(role==='admin'){
    failingRx=false;status='in_progress';await page.locator('#btn-record-reload').click();
    await page.locator('.rec-admin-menu > summary').click();
    assert.equal(await page.getByRole('button',{name:'Xóa hồ sơ',exact:true}).count(),0);
    await page.getByRole('button',{name:'Hủy hồ sơ',exact:true}).click();
    const dlg=page.getByRole('dialog');
    await dlg.getByRole('button',{name:'Xác nhận hủy',exact:true}).waitFor();
    assert(await dlg.getByLabel('Lý do hủy (không bắt buộc)').isVisible());
    await page.keyboard.press('Escape');await dlg.waitFor({state:'hidden'});
    await select('images');await page.locator('#btn-record-image-upload').waitFor();
    await select('labs');await page.getByText('Xét nghiệm minh họa',{exact:true}).waitFor();assert.equal(await page.locator('[data-enter-lab-result],#btn-open-lab-form').count(),0);
    await select('prescriptions');await page.getByText('1. Thuốc minh họa',{exact:true}).waitFor();assert.equal(await page.locator('#btn-open-rx-form').count(),0);
    await select('lesions');await page.getByText('Vị trí: Cẳng tay trái',{exact:true}).waitFor();
    await select('uas7');assert.match(await page.locator('#rec-uas-results').innerText(),/1\/7 ngày đã ghi/);
    assert.equal(await page.locator('#btn-rec-uas-add').count(),0);
    await select('overview');assert.equal(await page.locator('#btn-rec-complete,#btn-rec-accept').count(),0);
  }
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await ctx.close();console.log('PASS record audit '+role+' '+width+'px');
 }
}finally{await browser.close();await new Promise(r=>host.close(r));}
