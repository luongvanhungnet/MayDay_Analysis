// Production frontend + isolated HTTP contract fixture. Does not require live clinical data.
import assert from 'node:assert/strict';
import {createWebServer} from '../server.mjs';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const chromiumPath=process.env.CHROMIUM_EXECUTABLE_PATH;
const browser=await chromium.launch({...(chromiumPath?{executablePath:chromiumPath}:{}),headless:true});
try {
 for(const width of process.argv.includes('--desktop-only')?[1440]:[1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});page.setDefaultTimeout(5500);
  const writes=[];let template;
  const doctor={user_id:3,role_id:2,full_name:'Bác sĩ mẫu',phone:'0900000003',is_active:1};
  await page.route('**/api/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   let data={},code=1000;
   if(path==='/api/health') data={native_schema:true};
   if(path==='/api/auth/login') data={token:'demo-token',refresh_token:'demo-refresh',user_info:doctor};
   if(path==='/api/profile') data=doctor;
   if(path==='/api/notifications') data=[];
   if(path==='/api/templates/studio'){
    if(req.method()==='GET') data=template?[template]:[];
    else {
     const body=req.postDataJSON();writes.push(body);
     if(body.code==='TRUNG_MA') code=9996;
     else {template={...body,id:55,version:1,status:'NHAP',can_edit:true,sections:[]};data=template;}
    }
   } else if(path==='/api/templates/studio/55') data=template;
   else if(path==='/api/templates/studio/55/sections'){
    const body=req.postDataJSON();writes.push(body);
    template.sections.push({section_id:1,title:body.title,questions:[]});data={id:1};
   }
   else if(path==='/api/templates/studio/55/questions'){
    const body=req.postDataJSON();writes.push(body);data={id:22};
    template.sections[0].questions.push({id:22,question_id:'Q_TRIEU_CHUNG',question_text:body.text,type_question:'radio',
     options:body.options.map(option=>({option_value:option.code,option_text:option.text}))});
   }
   await route.fulfill({json:{code:String(code),message:code===1000?'OK':'Value already in use',data}});
  });
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+web.address().port+'/staff/templates');
  await page.fill('#login-phone',doctor.phone);await page.fill('#login-password','Example@123');
  await page.click('#btn-login-submit');
  if(!await page.locator('#studio-open-create').isVisible()) await page.locator('[data-nav-path="/staff/templates"]').click();
  await page.click('#studio-open-create');
  const form=page.getByRole('dialog').locator('#studio-new');
  await form.locator('[name="name"]').fill('Khám mày đay');
  await form.locator('[name="code"]').fill('khám 1');
  await form.getByRole('button',{name:'Tạo mẫu',exact:true}).click();
  assert.equal(writes.length,0);
  assert.match(await form.locator('[aria-live="polite"]').innerText(),/3–50.*Ví dụ: KHAM_DA_LIEU/);
  assert(await form.locator('[name="code"]').evaluate(el=>el===document.activeElement));
  await form.locator('[name="code"]').fill('TRUNG_MA');
  await form.getByRole('button',{name:'Tạo mẫu',exact:true}).click();
  await form.getByText(/Mã mẫu đã được sử dụng/).waitFor();
  assert.equal(await form.locator('[name="name"]').inputValue(),'Khám mày đay');
  await form.locator('[name="code"]').fill('');await form.getByRole('button',{name:'Gợi ý mã từ tên'}).click();
  assert.equal(await form.locator('[name="code"]').inputValue(),'KHAM_MAY_DAY');
  await form.getByRole('button',{name:'Tạo mẫu',exact:true}).click();
  await page.getByRole('heading',{name:'Khám mày đay'}).waitFor();
  assert.equal(writes.at(-1).name,'Khám mày đay');
  assert(await page.locator('[data-studio-action="publish"]').isDisabled());
  assert.equal(await page.locator('#studio-panel .pagination').count(),0);
  await page.fill('#studio-new-section [name=title]','Triệu chứng và diễn biến');
  await page.locator('#studio-new-section button[type=submit]').click();
  await page.getByRole('heading',{name:'Triệu chứng và diễn biến'}).waitFor();
  const q=page.locator('#studio-new-question-1');
  await q.waitFor();
  assert.equal(await q.locator('[data-quiz-option-text]').count(),2);
  await q.locator('[name="type"]').selectOption('CHU');
  assert(await q.locator('[data-quiz-options]').isHidden());
  await q.locator('[name="type"]').selectOption('CHON_MOT');
  assert.equal(await q.locator('[name="code"]').count(),0);
  assert(await q.locator('[data-quiz-option-code]').first().isHidden());
  await q.getByText('Hiện mã đáp án',{exact:true}).click();
  assert(await q.locator('[data-quiz-option-code]').first().isVisible());
  await q.getByText('Hiện mã đáp án',{exact:true}).click();
  await q.locator('[name="text"]').fill('Bạn có bị ngứa không?');
  await q.getByRole('button',{name:'Thêm câu hỏi',exact:true}).click();
  assert.equal(writes.length,3);
  assert.match(await q.locator('[aria-live="polite"]').innerText(),/ít nhất/);
  assert(await q.locator('[data-quiz-option-text]').first().evaluate(field=>document.activeElement===field));
  await q.getByRole('textbox',{name:'Đáp án 1',exact:true}).fill('Có');
  await q.getByRole('textbox',{name:'Đáp án 2',exact:true}).fill('Không');
  await q.getByRole('button',{name:'Thêm đáp án',exact:true}).click();
  await q.getByRole('textbox',{name:'Đáp án 3',exact:true}).fill('Chưa rõ');
  await q.getByRole('button',{name:'Xóa đáp án 3',exact:true}).click();
  await page.getByRole('tab',{name:'Xem trước'}).click();
  await page.getByRole('tab',{name:'Cấu trúc'}).click();
  assert.equal(await q.getByRole('textbox',{name:'Đáp án 1',exact:true}).inputValue(),'Có');
  if(width===1440 && process.env.STUDIO_SCREENSHOT){
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:process.env.STUDIO_SCREENSHOT,style:'#toast-container { visibility: hidden; }'});
  }
  await q.getByRole('button',{name:'Thêm câu hỏi',exact:true}).click();
  await q.waitFor({state:'hidden'});
  assert.equal(Object.hasOwn(writes[3],'code'),false);
  assert.deepEqual(writes[3].options,[{code:'LUA_CHON_1',text:'Có'},{code:'LUA_CHON_2',text:'Không'}]);
  await page.locator('.tw-q-text',{hasText:'Bạn có bị ngứa không?'}).waitFor();
  assert(await page.locator('[data-studio-action="publish"]').isEnabled());
  await page.getByRole('tab',{name:'Xem trước'}).click();
  await page.locator('[data-pv-q="Q_TRIEU_CHUNG"][value="LUA_CHON_1"]').check();
  assert.equal(writes.length,4);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS '+width+'px: invalid code and options, duplicate code, accessible field focus, suggested code and valid writes.');
 }
} finally {await browser.close();await new Promise(r=>web.close(r));}
