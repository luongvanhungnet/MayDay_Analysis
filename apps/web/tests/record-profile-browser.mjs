// Real public entry point and navigation; simulated API traffic only, no production database.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const staticRoot=fileURLToPath(new URL('../dist',import.meta.url));
const routerPath='/'+JSON.parse(await readFile(staticRoot+'/build-manifest.json','utf8')).files.find(n=>n.endsWith('/router.js'));
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
const example='MAYDAY-LOCAL-217-7F4D', primary='HOSPITAL-VERIFY-217';
const patient={user_id:9,role_id:8,full_name:'Nguyễn An Minh (minh họa)',phone:'0900000009',is_active:1};
const testProfile={his_code:' ',phone:'0900 000 009',city_address:'Hà Nội',next_of_kin:'Liên hệ minh họa',ethnicity:null};
const record={medical_record_id:217,patient_id:9,patient_name:patient.full_name,status:'completed',record_type:'CAP',
  patient_profile:testProfile,visit_number:1,exam_date:'2026-12-18',exam_started_at:'2026-12-18T12:19:00Z'};
const origin='http://127.0.0.1:'+web.address().port;
try{
 for(const {width,role} of [{width:1440,role:'patient'},{width:390,role:'patient'},{width:1440,role:'admin'}]){
  const page=await browser.newPage({viewport:{width,height:960},reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  const errors=[],unexpectedWrites=[],requestLeak=[];let projected={...testProfile};
  page.on('pageerror',e=>errors.push(e.message));
  const actor=role==='patient'?patient:{user_id:1,role_id:1,full_name:'Quản trị minh họa',phone:'0900000001',is_active:1};
  const go=p=>page.evaluate(async({routerPath,p})=>(await import(routerPath)).navigate(p),{routerPath,p});
  await page.route('**/api/**',async route=>{
    const request=route.request(),p=new URL(request.url()).pathname;
    if((request.url()+String(request.postData()||'')).includes(example))requestLeak.push(p);
    if(request.method()!=='GET'&&p!=='/api/auth/login')unexpectedWrites.push(p);
    let data=[];if (p==='/api/health')data={native_schema:true};
    else if(p==='/api/auth/login')data={token:'qa-token',refresh_token:'qa-refresh',user_info:actor};
    else if(p==='/api/profile')data=actor;
    else if(p==='/api/medical_records/patients/9')data=[record];
    else if(/^\/api\/medical_records\/\d+$/.test(p))data={...record,patient_profile:projected,medical_record_id:Number(p.split('/').at(-1))};
    else if(p==='/api/medical_records/217/template')data={sections:[]};
    await route.fulfill({json:{code:'1000',message:'OK',data}});
  });
  await page.goto(origin+'/login');await page.fill('#login-phone',actor.phone);await page.fill('#login-password','TestOnly-01');await page.click('#btn-login-submit');
  await page.waitForURL(u=>u.pathname!='/login');await go('/records/217');
  const pane=page.getByRole('region',{name:'Hồ sơ hành chính'});
  if(role==='admin'){
    await page.locator('#rec-title').waitFor();assert.equal(await pane.count(),0);assert(!(await page.locator('main').innerText()).includes(example));
  }else{
    await pane.waitFor();const toggle=pane.locator('.rp-disclosure > summary');
    assert.equal(await pane.locator('.rp-grid').isVisible(),false);
    await toggle.focus();await page.keyboard.press('Enter');
    assert.equal(await pane.locator('.rp-grid').isVisible(),true);const id=pane.locator('.rp-identifier');
    assert.match(await id.innerText(),/Mã HIS nội bộ/);assert.match(await id.innerText(),new RegExp(example));
    assert.doesNotMatch(await pane.innerText(),/Mã mẫu/i);
    for (const title of ['Nhân thân & nghề nghiệp','Liên hệ & địa chỉ thường trú','Bảo hiểm y tế & người nhà','Thông tin lần khám'])
      await pane.getByRole('heading',{name:title}).waitFor();
    const identity=pane.getByRole('region',{name:'Nhân thân & nghề nghiệp'});
    assert.match(await identity.locator('dd').innerText(),/Nguyễn An Minh/);
    // Blank labels are represented once as a disclosure instead of a wall of dummy values.
    const trigger=identity.locator('summary');assert.match(await trigger.innerText(),/6 mục chưa ghi nhận/);
    await trigger.focus();await page.keyboard.press('Enter');assert.equal(await identity.locator('details').getAttribute('open'),'');
    await identity.getByText('Nghề nghiệp',{exact:true}).waitFor();await page.keyboard.press('Enter');
    assert.equal(await identity.locator('details').getAttribute('open'),null);
    assert.match(await pane.innerText(),/18\/12\/2026/);
    assert.equal(await pane.locator('.rp-lead-title').evaluate(el=>getComputedStyle(el).animationName),'none');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(width===1440 && process.env.PROFILE_SCREENSHOT){
      await trigger.blur();await pane.screenshot({path:process.env.PROFILE_SCREENSHOT});
    }
    if(width===1440 && process.env.PROFILE_PAGE_SCREENSHOT){
      await pane.evaluate(el=>window.scrollTo({top:el.getBoundingClientRect().top+window.scrollY-75,behavior:'instant'}));
      await page.screenshot({path:process.env.PROFILE_PAGE_SCREENSHOT});
    }
    projected={...testProfile,his_code:primary};await go('/records/217');await toggle.click();
    assert.equal(await id.locator('strong').innerText(),primary);assert(!((await id.innerText()).includes('nội bộ')));
    projected={...testProfile,hamlet_address:'<Ví dụ> "mẫu" '+('dài '.repeat(60))};
    await go('/records/218');await toggle.click();assert.equal(await id.locator('strong').innerText(),'Chưa ghi nhận');
    assert.equal(await pane.getByText(/<Ví dụ> "mẫu"/).count(),1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    projected=null;await go('/records/217');await page.locator('#rec-title').waitFor();assert.equal(await pane.count(),0);
  }
  assert.deepEqual(requestLeak,[]);assert.deepEqual(errors,[]);assert.deepEqual(unexpectedWrites,[]);await page.close();console.log('PASS administrative profile',role,width);
 }
}finally{await browser.close();await new Promise(r=>web.close(r));}
