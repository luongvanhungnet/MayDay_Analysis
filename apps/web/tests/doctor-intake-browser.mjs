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
const doctor={user_id:3,role_key:'doctor',role_id:2,full_name:'Bác sĩ Mẫu',phone:'0900000003',is_active:1};
const nurse={user_id:4,role_key:'nurse',role_id:3,full_name:'Điều dưỡng Mẫu',phone:'0900000004',is_active:1};
const patient={user_id:8,role_key:'patient',role_id:4,full_name:'Bệnh nhân Mẫu',phone:'0900000008',is_active:1};
try {
 for(const [actor,width] of [[doctor,1440],[doctor,390],[nurse,1440],[patient,390]]){
  const page=await browser.newPage({viewport:{width,height:950}});
  const kind=width===1440?'CAP':'MAN';
  const problems=[], intakePosts=[], clinicalPosts=[];
  page.on('pageerror',err=>problems.push(err.message));
  const keepTemplate=actor===doctor&&width===1440;
  let accepted=false, saved=false, conflict=keepTemplate, rejectEncounter=keepTemplate;
  let resultingKind=kind;
  const sections=[{section_id:1,title:'Phần chuyên môn',questions:[
    {question_id:'Q_CLINICAL',question_text:'Ghi chú bác sĩ',type_question:'text',is_required:true,options:[]},
  ]}];
  const record=()=>({record_type:resultingKind,medical_record_id:211,patient_id:8,patient_name:'Bệnh nhân Mẫu',
    assigned_doctor_id:accepted?3:null,status:accepted?'in_progress':'pending',template_id:resultingKind==='TUY_CHINH'?'MAU_KHAC':null});
  await page.route('**/api/**',async route=>{
   const u=new URL(route.request().url()), method=route.request().method();
   let data=[], code='1000';
   if(u.pathname==='/api/health') data={native_schema:true};
   else if(u.pathname==='/api/auth/login') data={token:'demo-token',refresh_token:'demo-refresh',user_info:actor};
   else if(u.pathname==='/api/profile') data=actor;
   else if(u.pathname==='/api/medical_records/intake'){
    if(method==='POST'){
     const body=route.request().postDataJSON();
     intakePosts.push(body);
     if(conflict){
      conflict=false;code='1010';
      data={intake_conflict:'pending_intake',existing_medical_record_id:211};
     }else if(rejectEncounter){
      rejectEncounter=false;code='1004';
      data={intake_issue:'encounter_start_rejected'};
     }else{
      accepted=body.accept_and_edit===true;
      resultingKind=body.record_type;
      data={medical_record_id:211,status:accepted?'in_progress':'pending'};
     }
    }else if(u.searchParams.has('template_code')){
      const code=u.searchParams.get('template_code');
      data={id:code==='MAU_KHAC'?103:102,code,name:'Mẫu khám',sections};
    }else data={templates:[{code:'MAU',name:'Mẫu khám'},{code:'MAU_KHAC',name:'Mẫu khác'}],can_submit:true,
      screening:{ma_mau:9,phan:[{tieu_de:'Tiếp nhận',cau_hoi:[{ma_code:'Q_INTAKE',noi_dung:'Câu tiếp nhận',loai:'CHU',bat_buoc:true}]}]}};
   }else if(u.pathname==='/api/medical_records/211'||u.pathname==='/api/medical_records/211/summary') data=record();
   else if(u.pathname==='/api/medical_records/211/template') data={sections};
   else if(u.pathname==='/api/medical_records/211/answers'){
    if(method==='PUT'){clinicalPosts.push(route.request().postDataJSON());saved=true;data={count:1};}
    else data=[
      {id:1,question_id:'Q_INTAKE',question_text:'Câu tiếp nhận',answer_text:'Khai báo',form_type:'PHAN_LOAI'},
      ...(saved?[{id:2,question_id:'Q_CLINICAL',question_text:'Ghi chú bác sĩ',answer_text:'Đã ghi chuyên môn',form_type:'BENH_AN'}]:[]),
    ];
   }
   await route.fulfill({json:{code,message:'OK',data}});
  });
  await page.goto('http://127.0.0.1:'+web.address().port+'/login');
  await page.fill('#login-phone',actor.phone);
  await page.fill('#login-password','Demo@123');
  await page.click('#btn-login-submit');
  if(actor===patient){
   await page.waitForURL('**/patient/records');
   await page.click('#btn-create-intake');
  }else{
   await page.waitForURL('**/staff/queue');
   await page.evaluate(([modulePath,target])=>import(modulePath).then(m=>m.navigate(target)),[router,'/staff/patients/8']);
   await page.click('#btn-doc-new-intake');
   await page.fill('#native-patient-phone','0900000008');
  }
  await page.getByLabel('Câu tiếp nhận',{exact:true}).fill('Khai báo');
  const quickAccept=page.getByLabel('Tiếp nhận và điền phần chuyên môn',{exact:true});
  if(actor===doctor){
   assert(!await quickAccept.isChecked(),'classic flow is the default');
   await page.locator(`[name="native-record-type"][value="${kind}"]`).locator('..').click();
   assert(await page.locator('#native-template-field').isHidden());
   await page.locator('label[for=native-intake-accept]').click();
   await page.selectOption('#native-visit-type','DA_TUNG_KHAM');
   await page.selectOption('#native-intake-template','MAU_KHAC');
   await page.getByText(/Đã tải mẫu · 1 câu hỏi/).waitFor();
   await page.locator('#ni-classified-quick-choice').waitFor();
   assert(await page.locator('#btn-native-intake-send').isDisabled(),'incompatible shortcut cannot submit');
   assert.deepEqual(intakePosts,[]);
   if(!keepTemplate){
    await page.getByRole('button',{name:'Giữ loại bệnh án, gửi vào hàng đợi'}).click();
    assert(!await quickAccept.isChecked());
    assert(await page.locator(`[name="native-record-type"][value="${kind}"]`).isChecked());
    assert(await page.locator('#native-template-field').isHidden());
    assert.equal(await page.getByLabel('Câu tiếp nhận',{exact:true}).inputValue(),'Khai báo');
    assert.deepEqual(intakePosts,[],'choosing a fallback does not immediately write');
    await page.getByRole('button',{name:'Gửi phiếu tiếp nhận'}).click();
    await page.waitForURL('**/records/211');
    assert.deepEqual(intakePosts,[{patient_id:8,patient_phone:'0900000008',record_type:kind,
      screening_version:9,screening_answers:{Q_INTAKE:'Khai báo'}}]);
    assert.deepEqual(clinicalPosts,[]);
   }else{
   await page.getByRole('button',{name:'Giữ mẫu, chuyển sang Theo mẫu khám'}).click();
   assert(await quickAccept.isChecked());
   assert(await page.locator('[name="native-record-type"][value="TUY_CHINH"]').isChecked());
   assert.equal(await page.locator('#native-intake-template').inputValue(),'MAU_KHAC');
   assert.deepEqual(intakePosts,[],'choosing a fallback does not immediately write');
   await page.getByRole('button',{name:'Tạo, tiếp nhận và điền phiếu'}).click();
   const alert=page.locator('#native-intake-error');
   await alert.waitFor();
   assert.match(await alert.textContent(),/Bệnh nhân này đã có phiếu khám đang chờ tiếp nhận/);
   assert.doesNotMatch(await alert.textContent(),/1010|1004/);
   await page.getByRole('button',{name:'Mở phiếu chờ tiếp nhận HS-211'}).waitFor();
   assert.match(page.url(),/\/intake/);
   assert.equal(await page.getByLabel('Câu tiếp nhận',{exact:true}).inputValue(),'Khai báo');
   await page.getByRole('button',{name:'Tạo, tiếp nhận và điền phiếu'}).click();
   await alert.waitFor();
   assert.match(await alert.textContent(),/Chưa thể mở phiên khám ngay và chưa tạo phiếu/);
   assert(await page.locator('#native-intake-resume').isHidden(),'no stale link on a validation error');
   await page.getByRole('button',{name:'Tạo, tiếp nhận và điền phiếu'}).click();
   await page.waitForURL('**/records/211');
   await page.locator('#edit-ans-form').waitFor();
   assert.equal(await page.locator('#ea-Q_INTAKE').count(),0,'screening field is not part of clinical editor');
   await page.locator('#ea-Q_CLINICAL').fill('Đã ghi chuyên môn');
   await page.getByRole('button',{name:'Lưu câu trả lời theo mẫu'}).click();
   await page.getByText('Đã ghi chuyên môn',{exact:true}).waitFor();
   const expected={patient_id:8,patient_phone:'0900000008',record_type:'TUY_CHINH',template_id:'MAU_KHAC',template_version:103,
    screening_version:9,screening_answers:{Q_INTAKE:'Khai báo'},visit_type:'DA_TUNG_KHAM',accept_and_edit:true};
   assert.deepEqual(intakePosts,[expected,expected,expected]);
   assert.deepEqual(clinicalPosts,[{answers:[{question_id:'Q_CLINICAL',answer_text:'Đã ghi chuyên môn'}]}]);
   }
  }else{
   assert.equal(await quickAccept.count(),0);
   await page.selectOption('#native-intake-template','MAU');
   await page.getByRole('button',{name:'Gửi phiếu tiếp nhận'}).click();
   await page.waitForURL('**/records/211');
   assert.equal(await page.locator('#edit-ans-form').count(),0);
   assert(!Object.hasOwn(intakePosts[0],'accept_and_edit'));
  }
  assert.deepEqual(problems,[]);
  console.log('PASS '+actor.role_key+' '+width+'px: explicit classified-intake choice or unchanged classic intake.');
  await page.close();
 }
} finally {await browser.close();web.close();}
