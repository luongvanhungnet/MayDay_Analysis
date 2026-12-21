// Local Chromium only: the same intake contract and admin draft route, no live writes.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,
  staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(resolve=>web.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+web.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || undefined});
const expected={question_id:'LOAI_LUOT_KHAM',question_text:'Loại lượt khám',type_question:'radio',is_required:'1',
  options:[{option_value:'KHAM_LAN_DAU',option_text:'Khám lần đầu',order:'1'},
    {option_value:'DA_TUNG_KHAM',option_text:'Đã từng khám',order:'2'}]};
async function login(page,path,user){
  await page.goto(base+path);
  await page.fill('#login-phone',user.phone);
  await page.fill('#login-password','FixtureOnly!1');
  await page.click('#btn-login-submit');
}
try {
 for(const width of [1440,390]){
  const patient={user_id:8,role_id:4,role_key:'patient',full_name:'Bệnh nhân QA',phone:'0900000008',is_active:1};
  const page=await browser.newPage({viewport:{width,height:850}});page.setDefaultTimeout(7000);
  let clinic='clinic_default_not_configured';
  let configured=false;
  const writes=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/**',async route=>{
    const req=route.request(),u=new URL(req.url());
    let data=[],code='1000';
    if(u.pathname==='/api/health')data={native_schema:true};
    if(u.pathname==='/api/auth/login')data={token:'sample',refresh_token:'sample',user_info:patient};
    if(u.pathname==='/api/profile')data=patient;
    if(u.pathname==='/api/medical_records/intake'){
      if(req.method()==='POST'){
        writes.push(req.postDataJSON());code='1009';data={intake_conflict:'clinic_default_unavailable'};
      }else if(u.searchParams.has('template_code'))data={code:'MAU',id:44,name:'Mẫu',sections:[{title:'Chuyên môn QA',questions:[{question_text:'Câu chuyên môn QA'}]}]};
      else data={can_submit:!clinic,intake_conflict:clinic,visit_type_configured:configured,
        templates:[{code:'MAU',name:'Mẫu'}],screening:{ma_mau:16,phan:[{tieu_de:'Tiếp nhận',cau_hoi:configured?[{
          ma_code:expected.question_id,noi_dung:expected.question_text,loai:'CHON_MOT',bat_buoc:true,
          lua_chon:expected.options.map(o=>({ma_code:o.option_value,noi_dung:o.option_text})),
        }]:[]}]}};
    }
    await route.fulfill({json:{code,message:'Fixture',data}});
  });
  await login(page,'/patient/intake',patient);
  await page.getByRole('alert').filter({hasText:'chưa thiết lập nơi nhận phiếu khám lần đầu'}).waitFor();
  assert.equal(await page.locator('#native-intake-form').count(),0);
  clinic='clinic_default_unavailable';
  await page.click('#btn-native-intake-retry');
  await page.getByRole('alert').filter({hasText:'Chi nhánh mặc định hiện không nhận phiếu'}).waitFor();
  clinic=null;
  await page.click('#btn-native-intake-retry');
  await page.locator('#native-visit-type-unavailable').waitFor();
  assert.equal(await page.locator('#native-visit-type').count(),0);
  assert.deepEqual(writes,[]);
  configured=true;
  // The status is reloaded on a new intake before the patient fills any fields.
  await page.click('#btn-native-intake-back');
  await page.click('#btn-create-intake');
  await page.selectOption('#native-visit-type','KHAM_LAN_DAU');
  await page.click('#btn-native-intake-send');
  await page.getByRole('alert').filter({hasText:'Chi nhánh mặc định hiện không nhận phiếu'}).waitFor();
  assert.equal(writes[0].visit_type,'KHAM_LAN_DAU');
  assert.deepEqual(writes[0].screening_answers,{},'dedicated choice is posted once and server owns persistence');
  assert.deepEqual(errors,[]);
  await page.close();

  const admin={user_id:1,role_id:1,role_key:'admin',full_name:'Quản trị QA',phone:'0900000001',is_active:1};
  const adminPage=await browser.newPage({viewport:{width,height:850}});adminPage.setDefaultTimeout(7000);
  const posted=[];
  let questions=[{id:55,question_id:'GIU_NGUYEN',question_text:'Câu gốc giữ nguyên',type_question:'text',options:[]}];
  let draft=false;
  await adminPage.route('**/api/**',async route=>{
    const req=route.request(),u=new URL(req.url());let data=[];
    if(u.pathname==='/api/health')data={native_schema:true};
    if(u.pathname==='/api/auth/login')data={token:'admin-fixture',refresh_token:'sample',user_info:admin};
    if(u.pathname==='/api/profile')data=admin;
    if(u.pathname==='/api/templates/SCREEN')data={name:'Sàng lọc QA',code_template:'SCREEN',version:draft?'2':'1',
      record_type:'PHAN_LOAI',status:draft?'NHAP':'DANG_DUNG',can_edit:draft,edit_block:draft?null:'published',
      sections:[{section_id:51,title:'Tiếp nhận',filled_by:'patient',questions}]};
    if(req.method()==='POST'&&u.pathname==='/api/templates/SCREEN/versions'){draft=true;data={version:'2'};}
    if(req.method()==='POST'&&u.pathname==='/api/templates/sections/51/questions'){
      const body=req.postDataJSON();posted.push(body);
      questions=[...questions,{id:56,...body}];data=questions.at(-1);
    }
    if(req.method()==='PUT')throw Error('Adding a preset must never publish or edit the active version.');
    await route.fulfill({json:{code:'1000',message:'OK',data}});
  });
  await login(adminPage,'/admin/templates/SCREEN',admin);
  await adminPage.getByRole('heading',{name:'Sàng lọc QA'}).waitFor();
  assert.equal(await adminPage.locator('[data-q-add-visit]').count(),0,'no preset write on published version');
  await adminPage.click('[data-tw-act="version"]');
  await adminPage.getByRole('button',{name:'Tạo bản nháp',exact:true}).click();
  await adminPage.click('[data-q-add-visit]');
  await adminPage.locator('[data-q="56"]').waitFor();
  assert.deepEqual(posted,[expected]);
  assert.equal(await adminPage.locator('[data-q="55"]').count(),1);
  assert.equal(await adminPage.locator('[data-q-add-visit]').count(),0,'no duplicate preset action');
  assert.equal(await adminPage.locator('.tw-head .tw-status').innerText(),'Bản nháp');
  await adminPage.close();
  console.log(`PASS ${width}px: fail-closed first visit, retry, truthful visit field, canonical admin draft preset with no auto-publish.`);
 }
}finally{await browser.close();await new Promise(resolve=>web.close(resolve));}
