// End-to-end UI checks against synthetic responses; never touch a live record.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dist=new URL('../dist/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('build-manifest.json',dist),'utf8'));
const router='/'+manifest.files.find(f=>f.endsWith('/router.js'));
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(resolve=>web.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,
  ...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});
const base='http://127.0.0.1:'+web.address().port;
const guidance='Theo dõi thay đổi và liên hệ phòng khám.';
const sections=[{title:'Nhận xét',questions:[
  {question_id:'NOTE',question_text:'Ghi chú bổ sung',type_question:'text',is_required:'0',options:[]},
  {question_id:'REQUIRED',question_text:'Nhận xét bắt buộc',type_question:'text',is_required:'1',options:[]},
  {question_id:'NUMBER',question_text:'Điểm đánh giá',type_question:'number',is_required:'0',options:[]},
]}];
try {
  for (const [width,native] of [[1440,true],[390,true],[1440,false]]) {
    const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(8500);
    const doctor={user_id:3,role_id:2,full_name:'Bác sĩ mẫu',phone:'0900000003',is_active:1};
    const states=Object.fromEntries([211,212,213].map(id=>[id,{
      medical_record_id:id,patient_id:8,patient_name:'Bệnh nhân mẫu',record_type:'CAP',
      assigned_doctor_id:3,template_id:'DEMO',status:'in_progress',
    }]));
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const saves=[];
    await page.route('**/api/**',async route=>{
      const request=route.request(),path=new URL(request.url()).pathname;
      let data=[],code='1000';
      if(path==='/api/health')data={native_schema:native};
      else if(path==='/api/auth/login')data={token:'demo-token',refresh_token:'demo-refresh',user_info:doctor};
      else if(path==='/api/profile')data=doctor;
      else if(path.endsWith('/template')||path==='/api/templates/DEMO')data={sections};
      else if(path.endsWith('/answers'))data=native?[]:sections[0].questions.map(q=>({
        question_id:q.question_id,answer_id:q.question_id,
      }));
      else if(path.startsWith('/api/medical_records/')){
        const key=path.split('/')[3],record=states[key];
        if(record){
          if(request.method()==='PUT'){
            const payload=request.postDataJSON();
            saves.push(payload);
            if (key==='213'){
              code='1004';data={missing_required_questions:[sections[0].questions[1]]};
            } else {
              record.status=payload.status;
              record.instructions=payload.instructions??null;
              data=record;
            }
          } else data=record;
        }
      }
      await route.fulfill({json:{code,message:'OK',data}});
    });
    await page.goto(base+'/login');
    await page.fill('#login-phone',doctor.phone);
    await page.fill('#login-password','Example@123');
    await page.click('#btn-login-submit');
    await page.waitForURL('**/staff/queue');
    const go=id=>page.evaluate(async ([path,id])=>(await import(path)).navigate('/records/'+id),[router,id]);

    await go(211);
    await page.locator('#btn-rec-complete').click();
    const field=page.getByRole('textbox',{name:'Hướng dẫn sau khám'});
    const opacity=input=>input.evaluate(el=>getComputedStyle(el,'::placeholder').opacity);
    assert.equal(await field.inputValue(),'');
    assert.equal(await field.getAttribute('placeholder'),'Không có');
    assert.equal(await opacity(field),'1');
    await field.focus();
    assert.equal(await opacity(field),'0');
    await field.press('Tab');
    assert.equal(await opacity(field),'1');
    await page.getByRole('button',{name:'Xác nhận hoàn tất'}).click();
    await page.locator('.rec-instructions').waitFor();
    assert.equal(await page.locator('.rec-instructions').innerText(),'Không có');
    assert.deepEqual(saves[0],{status:'completed'});

    await go(212);
    await page.locator('#btn-rec-complete').click();
    await field.fill(guidance);
    await page.getByRole('button',{name:'Xác nhận hoàn tất'}).click();
    await page.locator('.rec-instructions').waitFor();
    assert.equal(await page.locator('.rec-instructions').innerText(),guidance);
    assert.deepEqual(saves[1],{status:'completed',instructions:guidance});

    await go(213);
    await page.locator('#btn-rec-complete').click();
    await page.getByRole('button',{name:'Xác nhận hoàn tất'}).click();
    const missing=page.getByRole('button',{name:'Điền câu trả lời bắt buộc'});
    await missing.waitFor();
    assert.match(await page.locator('#cmp-err').innerText(),/Nhận xét bắt buộc/);
    await missing.click();
    const optional=page.locator('#ea-NOTE');
    await optional.waitFor();
    assert.equal(await optional.getAttribute('placeholder'),'Không có');
    assert.equal(await optional.inputValue(),'');
    assert.equal(await page.locator('#ea-REQUIRED').getAttribute('placeholder'),null);
    assert.equal(await page.locator('#ea-NUMBER').getAttribute('placeholder'),null);
    assert.equal(await states[213].status,'in_progress');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS '+width+'px '+(native?'native':'compatibility')+': placeholder, optional and actual guidance, required questions.');
  }
} finally {
  await browser.close();
  await new Promise(resolve=>web.close(resolve));
}
