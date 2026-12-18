// Browser regression with synthetic HTTP fixtures. Run after npm run build.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const staticRoot=fileURLToPath(new URL('../dist',import.meta.url));
const routerPath='/'+JSON.parse(await readFile(staticRoot+'/build-manifest.json','utf8')).files.find(n=>n.endsWith('/router.js'));
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.CHROMIUM_EXECUTABLE_PATH}:{})});
try{
 for(const [width,userId,roleId] of [[1440,3,2],[390,3,2],[1440,13,2],[1440,4,3],[1440,5,8]]){
  const page=await browser.newPage({viewport:{width,height:980}});
  page.setDefaultTimeout(6000);
  const errors=[],writes=[];
  page.on('pageerror',e=>errors.push(e.message));
  const user={user_id:userId,role_id:roleId,full_name:'Tài khoản xét nghiệm QA',phone:'0900000003',is_active:1};
  const record={medical_record_id:211,patient_id:5,patient_name:'Bệnh nhân minh họa',status:'completed',assigned_doctor_id:3,record_type:'CAP'};
  const lab={id:57,test_name:'Tổng phân tích tế bào máu ngoại vi',lab_request_id:123};
  const wbc='ketquacanlamsang.wbc', lym='ketquacanlamsangcap.lym';
  let saved=false;
  await page.route('**/api/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname;
   let data=[],code=1000;
   if(path==='/api/health') data={native_schema:true};
   else if(path==='/api/auth/login') data={token:'qa-token',refresh_token:'qa-refresh',user_info:user};
   else if(path==='/api/profile') data=user;
   else if(path==='/api/medical_records/211') data=record;
   else if(path==='/api/medical_records/211/template') data={sections:[]};
   else if(path==='/api/medical_records/all') data={items:[record],page:1,total:1,limit:10};
   else if(path==='/api/lab-results/211') data=[{...lab,...(saved?{result_status:'CO_KET_QUA',result_value:'wbc: 0, lym: 6.2500'}:{})}];
   else if(path==='/api/lab-results/211/57'){
    if(req.method()==='GET') data={test_name:lab.test_name,fields:[
      {key:wbc,label:'WBC (bạch cầu)',kind:'number'},{key:lym,label:'Lymphocyte (LYM)',kind:'number'}]};
    if(req.method()==='PUT'){
     const values=req.postDataJSON().values;
     writes.push(values);
     if(!values[wbc]&&!values[lym])code=1002;
     else if(values[wbc]==='-1'){code=1004;data={field:wbc};}
     else {saved=true;data={id:57,result_status:'CO_KET_QUA'};}
    }
   }
   await route.fulfill({json:{code:String(code),message:code===1000?'OK':'Kiểm tra dữ liệu',data}});
  });
  await page.goto('http://127.0.0.1:'+web.address().port+'/login');
  await page.fill('#login-phone',user.phone);await page.fill('#login-password','Example@123');await page.click('#btn-login-submit');
  await page.waitForURL(u=>!u.pathname.endsWith('/login'));
  await page.evaluate(async p=>(await import(p)).navigate('/records/211'),routerPath);
  await page.locator('#record-tab-content').waitFor();
  if(await page.locator('[data-rec-tab=labs]').isVisible())await page.locator('[data-rec-tab=labs]').click();
  else await page.locator('#mob-rec-tab').selectOption('labs');
  await page.getByText(lab.test_name,{exact:true}).waitFor();
  const open=page.locator('[data-enter-lab-result="57"]');
  if(userId!==3){
   assert.equal(await open.count(),0);
  }else{
   assert.equal(await page.locator('#btn-open-lab-form').count(),0,'completed chart still cannot place a new order');
   await open.click();
   const save=page.getByRole('button',{name:'Lưu kết quả'});
   const wbcInput=page.getByLabel('WBC (bạch cầu)');
   const lymInput=page.getByLabel('Lymphocyte (LYM)');
   await save.click();
   await page.getByText('Nhập ít nhất một giá trị kết quả thực tế trước khi lưu.').waitFor();
   await wbcInput.fill('-1');await save.click();
   await page.getByText(/nhập số không âm/).waitFor();
   assert(await wbcInput.evaluate(el=>el===document.activeElement));
   await wbcInput.fill('0');await lymInput.fill('6,25');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
   if(width===1440&&process.env.MAYDAY_LAB_SCREENSHOT)await page.screenshot({path:process.env.MAYDAY_LAB_SCREENSHOT});
   await save.click();
   await page.getByText('Đã có kết quả',{exact:true}).waitFor();
   await page.getByText(/wbc: 0, lym: 6.2500/).waitFor();
   assert.equal(await open.count(),0);
   assert.deepEqual(writes.at(-1),{[wbc]:'0',[lym]:'6,25'});
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS browser lab result',width,userId);
 }
}finally{await browser.close();await new Promise(r=>web.close(r));}
