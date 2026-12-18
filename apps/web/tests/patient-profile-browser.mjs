// Build the API and web first. Set MAYDAY_TEST_PGLITE and PLAYWRIGHT_MODULE to
// installed modules. No external database, service, or real patient data is used.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const require=createRequire(import.meta.url);
const {PGlite}=require(process.env.MAYDAY_TEST_PGLITE || '@electric-sql/pglite');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {accounts}=require('../../api/dist/accounts.js'),{pool}=require('../../api/dist/core.js');
const db=new PGlite({parsers:{1082:v=>v}});
const staticRoot=fileURLToPath(new URL('../dist',import.meta.url));
const routerPath='/'+JSON.parse(await readFile(staticRoot+'/build-manifest.json','utf8')).files.find(n=>n.endsWith('/router.js'));
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot});
const origQuery=pool.query,origConnect=pool.connect;
pool.query=(...args)=>db.query(...args);
pool.connect=async()=>({query:pool.query,release(){}});
let browser;
try {
  await db.exec(await readFile(new URL('../../../final_restructured.sql',import.meta.url),'utf8'));
  await db.exec(`insert into nguoi(ho_ten,so_dien_thoai,gioi_tinh,ngay_sinh) values('Bệnh nhân minh họa','0900000041','Nu','1998-06-15'),('Bác sĩ minh họa','0900000042','Nam','1987-01-01');
    insert into taikhoan(ma_nguoi,ma_vai_tro,ten_dang_nhap,mat_khau_ma_hoa) select n.ma_nguoi,v.ma_vai_tro,n.so_dien_thoai,'qa-not-a-password' from nguoi n join vaitro v on v.ten_vai_tro=case when n.so_dien_thoai='0900000041' then 'benh_nhan' else 'bac_si' end;
    insert into benhnhan(ma_benh_nhan,ma_his) select ma_nguoi,'HIS-QA' from nguoi where so_dien_thoai='0900000041';`);
  await new Promise(r=>web.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,headless:true});
  for(const [width,role] of [[1440,'patient'],[390,'patient'],[1440,'doctor']]){
    const phone=role==='patient'?'0900000041':'0900000042';
    const {rows:[actor]}=await db.query('select ma_tai_khoan id, ma_nguoi person, ma_vai_tro as "roleId" from taikhoan where ten_dang_nhap=$1',[phone]);
    actor.role=role;
    if(role==='patient')await db.query("update benhnhan set dan_toc='Kinh', bhyt_gia_tri_den='2027-01-31',nguoi_nha_ho_ten_dia_chi='Người nhà mẫu, Hà Nội',nguoi_nha_so_dien_thoai='0900000012' where ma_benh_nhan=$1",[actor.person]);
    const profile=(method='GET',body={})=>accounts({actor,method,body,path:'/profile',parts:['profile'],query:{},extra:{}});
    const page=await browser.newPage({viewport:{width,height:1000},timezoneId:'America/Los_Angeles'});
    page.setDefaultTimeout(5000);
    const errors=[],writes=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/api/**',async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      let data={},code=1000;
      if(path==='/api/health')data={native_schema:true};
      if(path==='/api/auth/login')data={token:'qa-token',refresh_token:'qa-refresh',user_info:await profile()};
      if(path==='/api/notifications')data=[];
      if(path==='/api/profile'){
        const body=req.method()==='PUT'?req.postDataJSON():{};
        if(req.method()==='PUT')writes.push(body);
        try {data=await profile(req.method(),body);}catch(e){code=e.code||9999;errors.push(String(e));}
      }
      await route.fulfill({json:{code:String(code),message:code===1000?'OK':'Unexpected profile error',data}});
    });
    await page.goto('http://127.0.0.1:'+web.address().port+'/login');
    await page.fill('#login-phone',phone);await page.fill('#login-password','demopass');await page.click('#btn-login-submit');
    await page.waitForURL(url=>url.pathname!=='/login');
    // Use the profile route directly; the independent header smoke test covers
    // its menu, whose initial navbar render may be replaced after login.
    await page.evaluate(async path=>(await import(path)).navigate('/profile'),routerPath);
    await page.click('#btn-profile-edit');
    assert.equal(await page.getByLabel(/Mã HIS|hẹn tái khám|số điện thoại đăng nhập|mật khẩu/i).count(),0);
    if(role==='doctor'){assert.equal(await page.locator('#pe-ethnic,#pe-bhyt-until,#pe-kin-name,#pe-kin-phone').count(),0);await page.close();continue;}
    assert.equal(await page.inputValue('#pe-bhyt-until'),'2027-01-31'); assert.equal(await page.inputValue('#pe-kin-phone'),'0900000012');
    await page.fill('#pe-ethnic','Nùng');await page.fill('#pe-bhyt-until','2028-02-29');await page.fill('#pe-kin-name','Trần An, Đà Nẵng');
    await page.fill('#pe-kin-phone','12345');await page.click('#btn-pe-save');
    assert.equal(writes.length,0);assert.match(await page.locator('#prof-err').innerText(),/10 chữ số/);
    assert(await page.locator('#pe-kin-phone').evaluate(el=>el===document.activeElement));
    await page.fill('#pe-kin-phone','0980000002');await page.click('#btn-pe-save');
    await page.getByText('29/02/2028',{exact:true}).waitFor();await page.getByText('Nùng',{exact:true}).waitFor();
    await page.getByText('Trần An, Đà Nẵng',{exact:true}).waitFor();await page.getByText('0980000002',{exact:true}).waitFor();
    const keys=['ethnic','health_insurance_validate','next_of_kin_name','next_of_kin_phone'];
    const expected=['Nùng','2028-02-29','Trần An, Đà Nẵng','0980000002'];
    assert.deepEqual(Object.keys(writes[0]).sort(),[...keys].sort());
    assert.deepEqual(keys.map(k=>writes[0][k]),expected);
    const saved=await profile();assert.deepEqual(keys.map(k=>saved[k]),expected);
    for(const field of ['phone','password','ma_his','ngay_hen_tai_kham'])assert(!Object.hasOwn(writes[0],field));
    await page.click('#btn-profile-edit');
    if(width===1440&&process.env.MAYDAY_PROFILE_SCREENSHOT){
      await page.locator('#prof-edit-form').scrollIntoViewIfNeeded();
      await page.screenshot({path:process.env.MAYDAY_PROFILE_SCREENSHOT,fullPage:true});
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    for(const [i,selector] of ['#pe-ethnic','#pe-bhyt-until','#pe-kin-name','#pe-kin-phone'].entries()){
      const field=page.locator(selector);
      assert.equal(await field.inputValue(),expected[i]);
      // Simulate the browser input event for a cleared field without relying
      // on desktop keyboard selection shortcuts in mobile emulation.
      await field.evaluate(el=>{
        el.value='';
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
      });
      assert.equal(await field.inputValue(),'',selector+' clears on screen');
    }
    await page.click('#btn-pe-save');await page.locator('#btn-profile-edit').waitFor();
    assert.deepEqual(keys.map(k=>writes[1][k]),Array(4).fill(null));
    const cleared=await profile();assert.deepEqual(keys.map(k=>cleared[k]),Array(4).fill(null));
    assert.equal(cleared.phone,phone);assert.deepEqual(errors,[]);await page.close();
    console.log('PASS '+width+'px: patient prefill, invalid phone blocked, persisted four fields, explicit clearing, other profile data unchanged');
  }
  assert.equal((await db.query('select ma_his from benhnhan')).rows[0].ma_his,'HIS-QA');
  assert.equal((await db.query("select ngay_sinh from nguoi where so_dien_thoai='0900000041'")).rows[0].ngay_sinh,'1998-06-15');
  console.log('PASS: doctor edit excludes patient-only fields; HIS and original birth date unchanged');
} finally {
  await browser?.close();if(web.listening)await new Promise(r=>web.close(r));
  pool.query=origQuery;pool.connect=origConnect;await db.close();
}
