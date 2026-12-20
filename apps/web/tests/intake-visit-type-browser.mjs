import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,
 staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(resolve=>web.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,
 ...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});
const manifest=JSON.parse(await readFile(new URL('../dist/build-manifest.json',import.meta.url),'utf8'));
const router='/'+manifest.files.find(f=>f.endsWith('/router.js'));
const roles=[['doctor',3,2,1440,true,'KHAM_LAN_DAU'],['nurse',4,3,1440,true,'DA_TUNG_KHAM'],
 ['patient',8,4,390,true,'DA_TUNG_KHAM'],['patient',8,4,1440,false,null]];
try{
 for(const [role,user_id,role_id,width,configured,choice] of roles){
  const actor={user_id,role_id,role_key:role,full_name:'Tài khoản mẫu',phone:'090000000'+user_id,is_active:1};
  const page=await browser.newPage({viewport:{width,height:950}});page.setDefaultTimeout(8500);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const posts=[];
  await page.route('**/api/**',async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname;
   let data=[];
   if(path==='/api/health')data={native_schema:true};
   else if(path==='/api/auth/login')data={token:'demo-token',refresh_token:'demo-refresh',user_info:actor};
   else if(path==='/api/profile')data=actor;
   else if(path==='/api/medical_records/intake'){
    if(request.method()==='POST'){posts.push(request.postDataJSON());data={medical_record_id:211,status:'pending'};}
    else if(url.searchParams.has('template_code'))data={id:11,code:'MAU',name:'Mẫu',sections:[{title:'Mẫu',questions:[{question_text:'Mục khám'}]}]};
    else data={can_submit:true,visit_type_configured:configured,templates:[{code:'MAU',name:'Mẫu'}],screening:{ma_mau:99,phan:[
     {tieu_de:'Phiếu tiếp nhận',cau_hoi:[
      ...(configured?[{ma_code:'LOAI_LUOT_KHAM',loai:'CHON_MOT',noi_dung:'Loại lượt khám',bat_buoc:true,
       lua_chon:[{ma_code:'KHAM_LAN_DAU',noi_dung:'Khám lần đầu'},{ma_code:'DA_TUNG_KHAM',noi_dung:'Đã từng khám'}]}]:[]),
      {ma_code:'NOTE',loai:'CHU',noi_dung:'Ghi chú',bat_buoc:true},
     ]},
    ]}};
   }
   else if(path==='/api/medical_records/211')data={medical_record_id:211,patient_id:8,patient_name:'Bệnh nhân mẫu',
    status:'pending',record_type:'TUY_CHINH',visit_type:posts[0]?.visit_type,patient_profile:{}};
   else if(path.endsWith('/211/template'))data={sections:[]};
   await route.fulfill({json:{code:'1000',message:'OK',data}});
  });
  await page.goto('http://127.0.0.1:'+web.address().port+'/login');
  await page.fill('#login-phone',actor.phone);await page.fill('#login-password','Demo@123');await page.click('#btn-login-submit');
  if(role==='patient'){
   await page.waitForURL('**/patient/records');await page.click('#btn-create-intake');
  }else{
   await page.waitForURL('**/staff/queue');
   await page.evaluate(([p,t])=>import(p).then(m=>m.navigate(t)),[router,'/staff/patients/8']);
   await page.click('#btn-doc-new-intake');
   await page.fill('#native-patient-phone','0900000008');
  }
  await page.getByText(/1 câu hỏi \(chỉ xem\)/).first().waitFor();
  await page.getByLabel('Ghi chú',{exact:true}).fill('Ghi chú kiểm thử');
  const visit=page.getByLabel('Loại lượt khám',{exact:true});
  const submit=page.locator('#btn-native-intake-send');
  if(configured){
   assert.equal(await visit.count(),1);
   assert.equal(await visit.inputValue(),'');
   assert.equal(await visit.evaluate(el=>el.validity.valueMissing),true);
   await submit.click();
   assert.equal(posts.length,0);
   await visit.selectOption(choice);
  } else {
   assert.equal(await visit.count(),0);
   assert.equal(await page.getByText(/vẫn có thể gửi phiếu mà không cần chọn lần khám|chưa thể lưu loại lượt khám/i).count(),0);
  }
  await submit.click();
  await page.waitForURL('**/records/211');
  assert.equal(posts.length,1);
  assert.equal(posts[0].visit_type,choice??undefined);
  assert.deepEqual(posts[0].screening_answers,{NOTE:'Ghi chú kiểm thử'});
  if(choice)await page.getByText(choice==='DA_TUNG_KHAM'?'Đã từng khám':'Khám lần đầu',{exact:true}).first().waitFor();
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(`PASS ${role} ${width}px (${configured?'configured + readback':'unconfigured legacy fallback'})`);
 }
}finally{await browser.close();await new Promise(resolve=>web.close(resolve));}
