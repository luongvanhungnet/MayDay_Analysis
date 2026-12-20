// Build the web app first. This test uses the real web flow and synthetic HTTP responses only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const staticRoot = fileURLToPath(new URL('../dist',import.meta.url));
const routerPath = '/'+JSON.parse(await readFile(staticRoot+'/build-manifest.json','utf8')).files.find(x=>x.endsWith('/router.js'));
const web = createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH} : {})});
try {
  for(const [width,healthOK] of [[1440,true],[390,true],[1440,false]]) {
    const page=await browser.newPage({viewport:{width,height:960}});
    page.setDefaultTimeout(4500);
    const errors=[],posts=[];
    page.on('pageerror',e=>errors.push(e.message));
    const doctor={user_id:3,role_id:2,full_name:'Bác sĩ mẫu',phone:'0900000003',is_active:1};
    const record={medical_record_id:211,patient_id:8,patient_name:'Bệnh nhân minh họa',status:'in_progress',assigned_doctor_id:3,record_type:'CAP'};
    const catalog=[{code:'CBC',name:'Tổng phân tích tế bào máu ngoại vi'},{code:'DUONG',name:'Đường máu'}];
    let catalogMode='error';
    await page.route('**/api/**',async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      let data=[],code='1000';
      if (path==='/api/health') {if(healthOK) data={native_schema:true};else code='9999';}
      else if(path==='/api/auth/login') data={token:'test',refresh_token:'test-refresh',user_info:doctor};
      else if(path==='/api/profile') data=doctor;
      else if(path==='/api/medical_records/211') data=record;
      else if(path==='/api/medical_records/211/template') data={sections:[]};
      else if(path==='/api/medical_records/all') data={items:[record],page:1,total:1,limit:10};
      else if(path==='/api/lab-catalog/211'){if(catalogMode==='error')code='9999';else data=catalogMode==='empty'?[]:catalog;}
      else if(path==='/api/lab-requests' && req.method()==='POST'){posts.push(req.postDataJSON()); data={id:1,items:[]};}
      await route.fulfill({json:{code,message:code==='1000'?'OK':'Không tải được danh mục.',data}});
    });
    await page.goto('http://127.0.0.1:'+web.address().port+'/login');
    await page.fill('#login-phone',doctor.phone); await page.fill('#login-password','Example@123'); await page.click('#btn-login-submit');
    await page.waitForURL(u=>!u.pathname.endsWith('/login'));
    await page.evaluate(async path=>(await import(path)).navigate('/records/211'),routerPath);
    const tabs=page.locator('[data-rec-tab=labs]');
    if(await tabs.isVisible()) await tabs.click(); else await page.locator('#mob-rec-tab').first().selectOption('labs');
    const open=page.locator('#btn-open-lab-form');
    if(!healthOK){
      await open.click();await page.locator('.toast-error').filter({hasText:'Chưa xác nhận được chế độ danh mục'}).waitFor();
      assert.equal(await page.locator('#lab-form').count(),0);assert.deepEqual(posts,[]);assert.deepEqual(errors,[]);
      await page.close();console.log('PASS unknown schema: failed health check never opens a free-text form.');continue;
    }
    await open.click(); await page.locator('.toast-error').first().waitFor();
    assert.equal(await page.locator('#lab-form').count(),0);
    catalogMode='empty';await open.click();await page.locator('.toast-error').filter({hasText:'Hồ sơ này chưa có xét nghiệm phù hợp trong danh mục.'}).first().waitFor();
    assert.equal(await page.locator('#lab-form').count(),0);
    catalogMode='valid';await open.click();
    const search=page.locator('#lab-name-0'),choice=page.locator('#lab-choice-0'),review=page.locator('#btn-lab-review');
    await search.fill('xét nghiệm không có'); await review.click(); assert.match(await page.locator('#lab-err').innerText(),/chọn xét nghiệm/);
    assert(await choice.isDisabled());
    await search.fill(catalog[0].name); await review.click();
    assert(await page.locator('#lab-form').isVisible()); assert.equal(posts.length,0);
    await search.fill('tong mau');
    await page.locator('#lab-status-0').getByText('1 xét nghiệm phù hợp.',{exact:true}).waitFor();
    assert.equal(await choice.locator('option').count(),2);
    await choice.selectOption('CBC');
    await search.fill('duong');
    await page.locator('#lab-status-0').getByText('1 xét nghiệm phù hợp.',{exact:true}).waitFor();
    assert.equal(await choice.inputValue(),''); assert.equal(await choice.locator('option').count(),2);
    await choice.selectOption('DUONG');await page.fill('#lab-desc-0','Ghi chú thử');
    await page.click('#btn-lab-add-row'); await page.selectOption('#lab-choice-1','DUONG'); await review.click();
    assert.match(await page.locator('#lab-err').innerText(),/dòng trước/);assert.equal(posts.length,0);
    await page.fill('#lab-name-1','CBC');await page.selectOption('#lab-choice-1','CBC');await page.fill('#lab-note','Phòng thử');
    if(width===1440 && process.env.LAB_PICKER_SCREENSHOT) {
      await page.locator('#toast-container .toast').first().waitFor({state:'hidden'});
      await page.screenshot({path:process.env.LAB_PICKER_SCREENSHOT,fullPage:true});
    }
    await review.click();await page.locator('#btn-lab-submit').waitFor();
    assert(await page.getByText('1. Đường máu',{exact:true}).isVisible());assert(await page.getByText('2. '+catalog[0].name,{exact:true}).isVisible());
    await page.click('#btn-lab-back-edit');assert.equal(await choice.inputValue(),'DUONG'); assert.equal(await page.locator('#lab-choice-1').inputValue(),'CBC');
    await review.click();await page.click('#btn-lab-submit');await open.waitFor();
    assert.equal(posts.length,1);assert.deepEqual(posts[0],{medical_record_id:211,note:'Phòng thử',items:[{test_name:'DUONG',description:'Ghi chú thử'},{test_name:'CBC'}]});
    assert.deepEqual(errors,[]);await page.close();console.log('PASS '+width+'px: errors + empty catalog, no free text, accent/code lookup, stale/duplicate choices, review/edit, exact code payload.');
  }
} finally {await browser.close();await new Promise(r=>web.close(r));}
