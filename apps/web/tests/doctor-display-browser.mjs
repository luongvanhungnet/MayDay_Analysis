// Build first. Uses the real patient pages against synthetic HTTP fixtures.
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
try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:960}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const patient={user_id:5,role_id:8,full_name:'Bệnh nhân minh họa',phone:'0900000005',is_active:1};
  const record={medical_record_id:211,patient_id:5,patient_name:patient.full_name,status:'completed',record_type:'CAP'};
  const doctors=[
   {...record,assigned_doctor_name:'Nguyễn Minh An',assigned_doctor_id:null,has_assigned_doctor:true},
   {...record,medical_record_id:212,assigned_doctor_name:'   ',assigned_doctor_id:3},
   {...record,medical_record_id:213,assigned_doctor_id:null},
  ];
  await page.route('**/api/**',async route=>{
    const p=new URL(route.request().url()).pathname;
    const rec=/^\/api\/medical_records\/(\d+)$/.exec(p);
    let data=[];
    if(p==='/api/health')data={native_schema:true};
    else if(p==='/api/auth/login')data={token:'qa-token',refresh_token:'qa-refresh',user_info:patient};
    else if(p==='/api/profile')data=patient;
    else if(p==='/api/medical_records/patients/5')data=doctors;
    else if(rec)data=doctors.find(d=>d.medical_record_id===Number(rec[1]));
    else if(p==='/api/medical_records/211/doctor')data={name:'Nguyễn Minh An',branch:'Cơ sở mẫu'};
    await route.fulfill({json:{code:'1000',message:'OK',data}});
  });
  await page.goto('http://127.0.0.1:'+web.address().port+'/login');
  await page.fill('#login-phone',patient.phone);await page.fill('#login-password','Example@123');await page.click('#btn-login-submit');
  const label=(id)=>page.locator(`[data-rec-card="${id}"]`);
  await label(211).getByText(/Nguyễn Minh An/).waitFor();
  assert.match(await label(212).innerText(),/Chưa có thông tin tên bác sĩ/);
  assert.match(await label(213).innerText(),/Chưa phân công bác sĩ/);
  assert.doesNotMatch(await page.locator('main').innerText(),/Bác sĩ[^\n]*#3/i);
  const go=p=>page.evaluate(async({routerPath,p})=>(await import(routerPath)).navigate(p),{routerPath,p});
  await go('/records/211');
  await page.getByRole('link',{name:'Nguyễn Minh An'}).waitFor();
  if(width===1440&&process.env.MAYDAY_DOCTOR_SCREENSHOT)await page.screenshot({path:process.env.MAYDAY_DOCTOR_SCREENSHOT});
  await page.getByRole('link',{name:'Nguyễn Minh An'}).click();
  await page.getByRole('heading',{name:'Nguyễn Minh An'}).waitFor();
  await go('/records/212');await page.getByText('Chưa có thông tin tên bác sĩ',{exact:true}).waitFor();
  assert.equal(await page.locator('#rec-assigned-doctor').count(),0);
  assert.doesNotMatch(await page.locator('main').innerText(),/Bác sĩ[^\n]*#3/i);
  await go('/records/213');await page.getByText('Chưa phân công bác sĩ',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  await page.close();console.log('PASS doctor display',width);
 }
}finally{await browser.close();await new Promise(r=>web.close(r));}
