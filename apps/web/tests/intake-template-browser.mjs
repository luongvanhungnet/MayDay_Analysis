import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web = createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,
  staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(resolve=>web.listen(0,'127.0.0.1',resolve));
const browser = await chromium.launch({headless:true,
  ...(process.env.CHROMIUM_EXECUTABLE_PATH ? {executablePath:process.env.CHROMIUM_EXECUTABLE_PATH} : {})});
const router = '/'+JSON.parse(await readFile(new URL('../dist/build-manifest.json',import.meta.url),'utf8')).files.find(f=>f.endsWith('/router.js'));
const doctor = {user_id:3,role_id:2,full_name:'Bác sĩ Mẫu',phone:'0900000003',is_active:1};
const patient = {user_id:8,role_key:'patient',role_id:4,full_name:'Bệnh nhân Mẫu',phone:'0900000008',is_active:1};
const templates = [{code:'456',name:'456'},{code:'KHAM_MAY_DAY_DEMO',name:'KHAM_MAY_DAY_DEMO'},{code:'MOT',name:'Mẫu Một'},{code:'HAI',name:'Mẫu Hai'}];
const payloads = [];
try {
  for (const [width, actor] of [[1440,doctor],[390,doctor],[1440,patient],[390,patient]]) {
    const page = await browser.newPage({viewport:{width,height:950}});
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    let lagNext=false, release, failNext=false, nextId=102, conflict=true;
    await page.route('**/api/**',async route=>{
      const u=new URL(route.request().url()), code=u.searchParams.get('template_code');
      let data=[], result='1000';
      if(u.pathname==='/api/health') data={native_schema:true};
      if(u.pathname==='/api/auth/login') data={token:'demo-token',refresh_token:'demo-refresh',user_info:actor};
      if(u.pathname==='/api/profile') data=actor;
      if(u.pathname==='/api/medical_records/intake'){
        if(route.request().method()==='POST'){
          payloads.push(route.request().postDataJSON());
          if(conflict){conflict=false;nextId=103;result='1010';}
          else {result='1004';}
        }else if(code){
          const delayed=lagNext && code==='MOT';
          if(delayed){lagNext=false;await new Promise(r=>{release=r;});}
          if(failNext){failNext=false;result='9992';}
          else data={code,id:code==='MOT'?101:nextId,name:templates.find(t=>t.code===code).name,
            sections:[{section_id:1,title:'Nội dung khám',questions:[{question_id:'TRUNG_MA',question_text:'Câu '+code,is_required:true},
              ...(code==='MOT'?Array.from({length:337},(_,i)=>({question_id:'Q'+i,question_text:'Nội dung '+(i+2)})):[])]}]};
        }else data={templates,default_template_code:"MOT",can_submit:true,screening:{ma_mau:9,phan:[{tieu_de:'Tiếp nhận mẫu',cau_hoi:[
          {ma_code:'TRUNG_MA',noi_dung:'Câu tiếp nhận',loai:'CHU',bat_buoc:true}
        ]}]}};
      }
      await route.fulfill({json:{code:result,message:result==='1000'?'OK':'Lỗi kiểm thử',data}});
    });
    await page.goto('http://127.0.0.1:'+web.address().port+'/login');
    await page.fill('#login-phone',actor.phone);
    await page.fill('#login-password','Demo@123');
    await page.click('#btn-login-submit');
    if (actor === doctor) {
      await page.waitForURL('**/staff/queue');
      await page.evaluate(([modulePath,target])=>import(modulePath).then(m=>m.navigate(target)),[router,'/staff/patients/8']);
      await page.click('#btn-doc-new-intake');
    } else {
      await page.waitForURL('**/patient/records');
      await page.click('#btn-create-intake');
    }
    const select=page.locator('#native-intake-template');
    const preview=page.locator('#native-template-preview');
    const send=page.locator('#btn-native-intake-send');
    assert.equal(await select.inputValue(),'MOT','published explicit default, not first option');
    assert(!/456|KHAM_MAY_DAY_DEMO/.test((await select.locator('option').allTextContents()).join(' ')));
    const detail=page.locator('#native-selected-template'), summary=detail.locator(':scope > summary');
    await page.getByText(/338 câu hỏi \(chỉ xem\)/).waitFor();
    assert.equal(await detail.evaluate(el=>el.open),false);
    assert.equal(await preview.locator('li').count(),0,'render only on demand');
    assert(await send.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('#native-selected-template')) & Node.DOCUMENT_POSITION_FOLLOWING)),
      'submit precedes the 338-question clinical appendix');
    assert.equal(await page.evaluate(p=>import(p).then(m=>m.isFormDirty()),router),false);
    await summary.click();
    await preview.locator('li').first().waitFor();
    assert.equal(await preview.locator('li').count(),338);
    assert.equal(await page.evaluate(p=>import(p).then(m=>m.isFormDirty()),router),false,'expanding preview must not mark the form dirty');
    await preview.getByText('Câu MOT',{exact:true}).waitFor();
    if (actor === doctor) await page.fill('#native-patient-phone','0900000008');
    await page.getByLabel('Câu tiếp nhận',{exact:true}).fill('Đáp án tiếp nhận');
    await select.selectOption('HAI');
    await preview.getByText('Câu HAI',{exact:true}).waitFor();
    assert(!await preview.getByText('Câu MOT',{exact:true}).count());
    lagNext=true;
    await select.selectOption('MOT');
    await page.waitForFunction(()=>document.querySelector('#native-template-preview').getAttribute('aria-busy')==='true');
    assert(await send.isDisabled());
    assert.equal(await preview.getByText('Câu HAI',{exact:true}).count(),0);
    while(!release) await new Promise(r=>setTimeout(r,10));
    await select.selectOption('HAI');
    await preview.getByText('Câu HAI',{exact:true}).waitFor();
    const arrived=page.waitForResponse(r=>r.url().includes("template_code=MOT"));
    release(); await arrived;
    assert(!await preview.getByText('Câu MOT',{exact:true}).count());
    failNext=true;
    await select.selectOption('MOT');
    await page.getByText('Không tải được câu hỏi của mẫu đã chọn.',{exact:true}).waitFor();
    assert(await send.isDisabled());
    await page.click('#native-template-retry');
    await preview.getByText('Câu MOT',{exact:true}).waitFor();
    await select.selectOption('HAI');
    await preview.getByText('Câu HAI',{exact:true}).waitFor();
    await send.click();
    await page.locator('#native-intake-error').waitFor({state:'visible'});
    await preview.getByText('Câu HAI',{exact:true}).waitFor();
    assert.equal(payloads.at(-1).template_id,'HAI');
    assert.equal(payloads.at(-1).template_version,102);
    await send.click();
    await page.locator('#native-intake-error').waitFor({state:'visible'});
    assert.equal(payloads.at(-1).template_version,103);
    assert.deepEqual(payloads.at(-1).screening_answers,{TRUNG_MA:'Đáp án tiếp nhận'});
    if (actor === doctor) {
      await page.check('[name=\"native-record-type\"][value=\"MAN\"]');
      assert(await page.locator('#native-selected-template').isHidden());
      assert(await send.isEnabled());
      await send.click();
      await page.locator('#native-intake-error').waitFor({state:'visible'});
      assert.equal(payloads.at(-1).record_type,'MAN');
      assert(!Object.hasOwn(payloads.at(-1),'template_id'));
    } else {
      assert(!Object.hasOwn(payloads.at(-1),'patient_id'));
      assert(!Object.hasOwn(payloads.at(-1),'patient_phone'));
    }
    assert.equal(await page.getByLabel('Câu tiếp nhận',{exact:true}).inputValue(),'Đáp án tiếp nhận');
    if(actor===patient) {
      await select.selectOption('456');
      await page.getByText('Câu 456',{exact:true}).waitFor();
      assert(await send.isEnabled(),'a published legacy template stays explicitly selectable');
    }
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS '+actor.full_name+' '+width+'px: đổi mẫu, phản hồi cũ, lỗi/tải lại, phiên bản và lưu riêng phiếu tiếp nhận.');
  }
} finally {await browser.close();web.close();}
