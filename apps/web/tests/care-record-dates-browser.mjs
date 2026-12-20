// Regression for clinic-date filters on the direct order feed for all authorized UI roles.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+web.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,headless:true});
try{
 for(const [width,role] of [[1440,2],[390,3],[390,8]]){
  const pg=await browser.newPage({viewport:{width,height:900},timezoneId:'America/Los_Angeles'});
  pg.setDefaultTimeout(8000);
  const actor={user_id:4,role_id:role,full_name:'Tài khoản mẫu',phone:'0900000004',is_active:1};
  const requestLog=[],errors=[];let returnOld=false;
  pg.on('pageerror',err=>errors.push(err.message));
  await pg.route('**/api/**',async rt=>{
   const u=new URL(rt.request().url()),q=u.searchParams,p=u.pathname;let data=[],code='1000';
   if(p==='/api/auth/login')data={token:'qa',refresh_token:'qa',user_info:actor};
   else if(p==='/api/profile')data=actor;
   else if(p==='/api/health')data={native_schema:true};
   else if(p==='/api/medical_records/care-orders'){
    requestLog.push(Object.fromEntries(q));
    const kind=q.get('kind'),from=q.get('date_from'),to=q.get('date_to');
    const rows=kind==='labs'?[{id:34,medical_record_id:5,test_name:'Xét nghiệm mẫu',ordered_on:'2026-12-20',result_value:null},
      {id:35,medical_record_id:6,test_name:'Ngày chưa ghi'}]:
      [{prescription_id:32,medical_record_id:5,prescribed_on:'2026-12-20',items:[{medicine_name:'Tên thuốc mẫu'}]},
       {prescription_id:33,medical_record_id:6,items:[]}];
    const items=rows.filter(x=>{const day=x.ordered_on??x.prescribed_on;return (!from||day>=from)&&(!to||day<=to);});
    if(returnOld)code='9992';else data={items,total:items.length,page:+q.get('page'),limit:+q.get('limit'),has_more:false};
   }
   await rt.fulfill({json:{code,message:'OK',data}}).catch(()=>{});
  });
  await pg.goto(base+'/login');await pg.fill('#login-phone',actor.phone);await pg.fill('#login-password','LocalOnly!1234');await pg.click('#btn-login-submit');
  for(const kind of ['labs','prescriptions']){
   await pg.locator('[data-nav-path="/care/'+kind+'"]').first().evaluate(el=>el.click());
   await pg.locator('.ot-order').first().waitFor();
   assert.equal(await pg.locator('.ot-order').count(),2);
   await pg.click('#ot-order-open');
   await pg.fill('#ot-date-from','2026-12-20');await pg.fill('#ot-date-to','2026-12-20');
   await pg.locator('.ot-order').first().waitFor();
   assert.equal(await pg.locator('.ot-order').count(),1);
   await pg.locator('#ot-payload').getByText(/20\/12\/2026/).first().waitFor();
   await pg.fill('#ot-date-from','2026-12-21');
   await pg.locator('#ot-payload').getByText('Ngày bắt đầu không được sau ngày kết thúc.').waitFor();
   await pg.fill('#ot-date-from','');
   await pg.locator('.ot-order').first().waitFor();
   assert(requestLog.some(q=>q.kind===kind&&q.date_from==='2026-12-20'&&q.date_to==='2026-12-20'&&q.page==='1'));
   await pg.keyboard.press('Escape');await pg.click('#ot-clear-quick');
   await pg.locator('.ot-order').nth(1).waitFor();
   if(kind==='labs')await pg.locator('.ot-order').first().getByText('Chờ kết quả',{exact:true}).waitFor();
  }
  returnOld=true;
  await pg.locator('[data-nav-path="/care/labs"]').first().evaluate(el=>el.click());
  await pg.locator('#ot-payload').getByRole('alert').getByText(/Máy chủ chưa hỗ trợ danh sách/).waitFor();
  assert.equal(await pg.locator('.ot-order').count(),0);
  assert.deepEqual(errors,[]);await pg.close();
 }
 console.log('PASS care feed dates: desktop/mobile & authorized roles, no-date rows, ranges, pending labs, reset and incompatible old API.');
}finally{await browser.close();await new Promise(r=>web.close(r));}
