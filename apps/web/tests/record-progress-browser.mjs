// Isolated UI exercise; no requests to or writes on deployment.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createWebServer} from '../server.mjs';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dist=new URL('../dist/',import.meta.url), assets=JSON.parse(await fs.readFile(new URL('build-manifest.json',dist),'utf8'));
const router='/'+assets.files.find(x=>x.endsWith('/router.js'));
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL("../dist",import.meta.url))});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+web.address().port;
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{}),headless:true});
const questions=Array.from({length:51},(_,i)=>({question_id:'Q'+(i+1),question_text:'Câu số '+(i+1),options:[],type_question:i===0?'boolean':'text',is_required:i%2===0?'1':'0'}));
questions.push({question_id:'CONDITIONAL',question_text:'Câu có điều kiện',options:[],type_question:'text',parent_question_id:'Q1',visibility:{gia_tri:['true']}});
const sections=[{title:'Nhóm A',questions:questions.slice(0,17)},{title:'Nhóm B',questions:questions.slice(17,34)},{title:'Nhóm C',questions:questions.slice(34)}];
try{
  const desktop=[[1440,'doctor'],[1440,'nurse']];
  for(const [width,role] of process.argv.includes('--desktop-only')?desktop:[...desktop,[390,'doctor']]){
    const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(6500);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));const edits=[];
    const demo={user_id:3,role_id:role==='doctor'?2:3,full_name:'Nhân viên mẫu',phone:'0900000003',is_active:1};
    const record={medical_record_id:238,patient_id:4,patient_name:'Dữ liệu mẫu',assigned_doctor_id:3,template_id:'DEMO',record_type:'CAP',status:'in_progress'};
    const answers=Array.from({length:4},(_,i)=>({answer_id:100+i,question_id:'Q'+(i+1),form_type:'PHAN_LOAI',answer_text:'Có'}));
    await page.route('**/api/**',async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      let data=[];
      if(path==='/api/health')data={native_schema:true};
      else if(path==='/api/auth/login')data={token:'demo-token',refresh_token:'demo-refresh',user_info:demo};
      else if(path==='/api/profile')data=demo;
      else if(path==='/api/medical_records/238'||path==='/api/medical_records/238/summary')data=record;
      else if(path==='/api/medical_records/238/template')data={sections};
      else if(path==='/api/medical_records/238/answers'){
        if(req.method()==='PUT'){
          const arr=req.postDataJSON().answers;edits.push(...arr);
          for(const [i,x] of arr.entries())answers.push({...x,form_type:'BENH_AN',answer_id:200+i});
        }
        data=answers;
      }
      await route.fulfill({json:{code:'1000',message:'OK',data}});
    });
    await page.goto(base+'/login');await page.fill('#login-phone',demo.phone);await page.fill('#login-password','Example@123');await page.click('#btn-login-submit');
    await page.waitForURL(u=>!u.pathname.endsWith('/login'));
    await page.evaluate(async path=>(await import(path)).navigate('/records/238'),router);
    if(width===1440)await page.locator('#rec-tab-answers').click();
    else await page.locator('#mob-rec-tab').selectOption('answers');
    const panel=page.getByRole('region',{name:'Câu hỏi bệnh án'});
    await panel.waitFor();
    assert.equal(await panel.locator('[data-record-question]:visible').count(),51);
    assert.equal(await panel.getByRole('heading',{level:3}).count(),3);
    assert.equal(await panel.locator('details').count(),0);
    assert.doesNotMatch(await panel.innerText(),/câu đã điền|Còn 51|Mở từng phần|chưa áp dụng|Phụ thuộc:/i);
    assert.equal(await panel.getByText('Câu có điều kiện',{exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    if (width === 1440 && role === 'doctor' && process.env.MAYDAY_PROGRESS_SCREENSHOT) {
      await page.screenshot({path:process.env.MAYDAY_PROGRESS_SCREENSHOT});
    }
    if(role==='doctor'){
      await panel.getByRole('button',{name:'Câu số 51',exact:true}).click();
      assert(await page.locator('#ea-Q51').evaluate(el=>el===document.activeElement));
      assert(await page.locator('#ea-CONDITIONAL').isHidden());
      assert.equal(await page.locator('#edit-ans-form [data-encounter-input]:visible').count(),51);
      assert.equal(await page.getByText(/Tất cả các mục nằm trên cùng một trang/).count(),0);
      await page.locator('#ea-Q51').fill('Kiểm thử tổng hợp');
      await page.locator('#btn-ea-save').click();
      await page.getByRole('heading',{name:'Câu trả lời đã lưu (5)'}).waitFor();
      assert.deepEqual(edits,[{question_id:'Q51',answer_text:'Kiểm thử tổng hợp'}]);
      assert.equal(await panel.locator('[data-record-question]:visible').count(),51);
      await panel.getByRole('button',{name:'Câu số 1',exact:true}).click();
      await page.locator('#ea-Q1').selectOption('true');
      const child=page.locator('[data-encounter-q="CONDITIONAL"]');assert.equal(await child.evaluate(el=>el.hidden),false);
    }else{assert.equal(await panel.locator('[data-edit-question]').count(),0);assert.deepEqual(edits,[]);}
    assert.deepEqual(errors,[]);await page.close();console.log('PASS '+role+' '+width+'px');
  }
}finally{await browser.close();await new Promise(r=>web.close(r));}
