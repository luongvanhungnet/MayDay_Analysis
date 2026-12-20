import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import {Server} from 'node:net';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';

const self=fileURLToPath(import.meta.url), require=createRequire(import.meta.url);
const cookieName='mayday_web_refresh';
const authHeaders={'X-Mayday-Web-Session':'1','Content-Type':'application/json'};
const password='Fixture!123';

if(process.argv[2]==='serve'){
  const {pool}=require('../../api/dist/core.js');
  const db=new (require(process.env.MAYDAY_TEST_PGLITE).PGlite)();
  const {hash}=createRequire(new URL('../../api/package.json',import.meta.url))('bcryptjs');
  const dump=readFileSync(new URL('../../../db/cloud-schema.sql',import.meta.url),'utf8').replaceAll('\r','');
  const capture=(regex)=>{const x=dump.match(regex);assert.ok(x,String(regex));return x[0];};
  const functions=['fn_tao_phien_dang_nhap','fn_lam_moi_refresh_token','fn_phien_con_hieu_luc','fn_kiem_tra_quyen_thu_hoi','fn_thu_hoi_phien'];
  const tables=['phiendangnhap','refreshtoken'];
  await db.exec(`
    create table nguoi(ma_nguoi bigint primary key,ho_ten text,so_dien_thoai text,gioi_tinh text,ngay_sinh date,
      dia_chi_so_nha_thon_pho text,dia_chi_xa_phuong text,dia_chi_tinh_tp text);
    create table vaitro(ma_vai_tro bigint primary key,ten_vai_tro text,thoi_han_refresh_token interval,han_tuyet_doi_phien interval);
    create table taikhoan(ma_tai_khoan bigint primary key,ma_nguoi bigint,ma_vai_tro bigint,trang_thai_hoat_dong boolean,
      ten_dang_nhap text,mat_khau_ma_hoa text,thoi_diem_tao timestamp default now(),thoi_diem_cap_nhat timestamp default now());
    create table benhnhan(ma_benh_nhan bigint,nghe_nghiep text,dan_toc text,bhyt_so_the text,bhyt_gia_tri_den date,
      nguoi_nha_ho_ten_dia_chi text,nguoi_nha_so_dien_thoai text);
    create table nhanvien(ma_nhan_vien bigint,ma_chi_nhanh bigint);
    insert into vaitro values(2,'bac_si','30 days','90 days');
    insert into nguoi(ma_nguoi,ho_ten,so_dien_thoai) values(3,'Bác sĩ kiểm thử','0900000003');
  `);
  for(const table of tables){
    await db.exec(capture(new RegExp('CREATE TABLE public\\.'+table+' \\([\\s\\S]*?\\n\\);')));
    await db.exec(capture(new RegExp('ALTER TABLE public\\.'+table+' ALTER COLUMN [\\s\\S]*?\\n\\);')));
  }
  for(const name of functions)await db.exec(capture(new RegExp('CREATE FUNCTION public\\.'+name+'\\([\\s\\S]*?\\$\\$;')));
  await db.exec(capture(/CREATE UNIQUE INDEX uq_refresh_token_chua_su_dung[^;]+;/));
  await db.query("insert into taikhoan(ma_tai_khoan,ma_nguoi,ma_vai_tro,trang_thai_hoat_dong,ten_dang_nhap,mat_khau_ma_hoa) values(3,3,2,true,'0900000003',$1)",[await hash(password,4)]);
  pool.query=(...args)=>db.query(...args);
  pool.connect=async()=>({query:pool.query,release(){}});
  const listen=Server.prototype.listen;
  Server.prototype.listen=function(...args){
    this.once('listening',()=>process.send(this.address().port));
    return listen.apply(this,args);
  };
  require('../../api/dist/main.js');
} else {
  assert(process.env.MAYDAY_TEST_PGLITE,'Set MAYDAY_TEST_PGLITE to the local PGlite module path.');
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
  const child=fork(self,['serve'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',
    DATABASE_URL:'postgres://unused:unused@127.0.0.1/isolated_browser_session',JWT_SECRET:'isolated-browser-session-regression'},
    stdio:['ignore','ignore','inherit','ipc']});
  let browser,web;
  try {
    const port=await Promise.race([once(child,'message').then(([p])=>p),once(child,'exit').then(()=>{throw new Error('Fixture backend failed');})]);
    web=createWebServer({apiUrl:'http://127.0.0.1:'+port,fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
    await new Promise(r=>web.listen(0,'127.0.0.1',r));
    const base='http://127.0.0.1:'+web.address().port;
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
    const context=await browser.newContext({viewport:{width:1440,height:900}});
    for(const [route,data] of [['health',{native_schema:true}],['notifications**',{items:[],total:0}],['medical_records/all**',{items:[],total:0}]])
      await context.route('**/api/'+route,matched=>matched.fulfill({json:{code:'1000',data}}));
    const post=async(path,body,headers={})=>{
      const res=await fetch(base+'/api/auth/'+path,{method:'POST',headers:{...authHeaders,...headers},body:JSON.stringify(body)});
      return {body:await res.json(),cookie:res.headers.get('set-cookie')};
    };
    const page=await context.newPage(), second=await context.newPage();
    const ready=tab=>tab.getByRole('heading',{name:'Chờ tiếp nhận',exact:true}).waitFor({timeout:10000});
    const queue=base+'/staff/queue';
    await page.goto(queue);
    await page.fill('#login-phone','0900000003');
    await page.fill('#login-password',password);
    const login=page.waitForResponse(res=>res.url().endsWith('/api/auth/login'));
    await page.click('#btn-login-submit');await ready(page);
    const initial=(await (await login).json()).data;
    assert.ok(initial.token&&initial.browser_session&&!initial.refresh_token);
    const readCookie=async()=>(await context.cookies()).find(item=>item.name===cookieName);
    const first=await readCookie();
    assert.deepEqual([first.path,first.httpOnly,first.secure,first.sameSite],['/api/auth',true,true,'Strict']);
    assert.equal(await page.evaluate(()=>[document.cookie,localStorage.length,sessionStorage.length].join('/')),'/0/0');
    await Promise.all([page.reload(),second.goto(queue)]);
    await Promise.all([ready(page),ready(second)]);
    await Promise.all([page.reload(),second.reload()]);
    await Promise.all([ready(page),ready(second)]);
    assert.equal(page.url(),queue);assert.equal(second.url(),queue);
    const profileFailure=(route)=>route.fulfill({status:503,json:{code:'9999',message:'Temporary fixture outage'}});
    await page.route('**/api/profile',profileFailure,{times:1});
    await page.reload();
    await page.locator('#session-restore-retry').waitFor();
    assert.equal(page.url(),queue);
    assert.equal(await page.locator('#login-form').count(),0);
    await page.locator('#session-restore-retry').click();
    await ready(page);
    const current=await readCookie();assert.notEqual(current.value,first.value);
    const cookie=cookieName+'='+current.value;
    const bad=await post('refresh-token',{}, {'Sec-Fetch-Site':'cross-site',Cookie:cookie});
    assert.equal(bad.body.code,'1009');assert.equal(bad.cookie,null);
    const mismatch=await post('refresh-token',{session_id:String(Number(initial.browser_session)+1)}, {Cookie:cookie});
    assert.equal(mismatch.body.code,'9998');assert.equal(mismatch.cookie,null);
    const revokeMismatch=await post('logout',{session_id:String(Number(initial.browser_session)+1)}, {Cookie:cookie});
    assert.equal(revokeMismatch.cookie,null);
    await page.locator('#btn-header-profile').click();
    await page.locator('#btn-logout').click();
    await page.locator('#login-form').waitFor();
    assert.equal(await readCookie(),undefined);
    await second.reload();await second.locator('#login-form').waitFor();
    assert.equal((await post('refresh-token',{}, {Cookie:cookie})).body.code,'9998');
    const oldClient=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({phone:'0900000003',password})});
    assert.equal(oldClient.headers.get('set-cookie'),null);
    const legacy=(await oldClient.json()).data;
    assert.ok(legacy.token&&legacy.refresh_token&&!legacy.browser_session);
    const legacyRefresh=await fetch(base+'/api/auth/refresh-token',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({refresh_token:legacy.refresh_token})});
    assert.equal((await legacyRefresh.json()).code,'1000');
    console.log('PASS: actual NestJS + PGlite auth functions + Chromium desktop: direct-link reload, concurrent tabs, scoped HttpOnly rotating cookie, cross-site and wrong-session rejection, logout/revocation, and legacy bearer client.');
  } finally {
    await browser?.close();
    if(web)await new Promise(r=>web.close(r));
    if(child.exitCode===null){const done=once(child,'exit');child.kill();await done;}
  }
}
