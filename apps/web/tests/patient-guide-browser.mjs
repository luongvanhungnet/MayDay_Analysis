// Patient guide acceptance at desktop/mobile sizes, against static production-build assets and isolated account fixtures.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
const cases=[['patient',8,1440],['patient',8,390],['doctor',3,1440],['nurse',2,1440],['admin',1,1440]];
const illustrationKeys=['intake','records','uas7','lesions','prescriptions','labs','account'];
const roleHome={patient:'/patient/records',doctor:'/staff/queue',nurse:'/staff/queue',admin:'/admin/facilities'};
try {
 for(const [role,roleId,width] of cases){
  const context=await browser.newContext({viewport:{width,height:width===390?844:900}});
  const pg=await context.newPage();pg.setDefaultTimeout(7000);
  const user={user_id:42,role_id:roleId,role_key:role,full_name:'Tài khoản minh họa',phone:'0900000042',is_active:1};
  const errors=[],art=[],external=[];
  const guide=pg.getByRole('dialog',{name:'Hướng dẫn sử dụng DrMayDay'});
  const opener=pg.locator('#btn-patient-guide');
  pg.on('pageerror',e=>errors.push(e.message));
  pg.on('response',res=>{if(res.url().includes('/patient-guide/') && res.url().endsWith('.svg'))art.push(res.status());});
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin){external.push(url.origin);return route.abort();}
    if(!url.pathname.startsWith('/api/'))return route.continue();
    const p=url.pathname.slice(4);
    let data=[];
    if(p==='/auth/login') data={token:'synthetic-guide',refresh_token:'synthetic-guide',user_info:user};
    else if(p==='/profile') data=user;
    else if(p==='/health') data={native_schema:true};
    return route.fulfill({json:{code:'1000',message:'OK',data}}).catch(()=>{});
  });
  await pg.goto(origin+'/login');
  assert(await opener.isHidden());
  assert(await guide.isHidden());
  await pg.fill('#login-phone',user.phone);await pg.fill('#login-password','FixtureOnly!1');
  await pg.click('#btn-login-submit');
  await pg.waitForURL(origin+roleHome[role]);
  await pg.locator('#app-header:not([hidden]) #nav-links .nav-item').first().waitFor({state:'attached'});
  if(role!=='patient'){
    assert(await opener.isHidden());assert(await guide.isHidden());assert.equal(art.length,0);
    assert.deepEqual(errors,[]);await context.close();continue;
  }
  await opener.waitFor({state:'visible'});
  if(width===1440) await opener.press('Enter'); else await opener.click();
  await guide.waitFor();
  assert(await guide.evaluate(el=>el.matches(':modal')));
  assert.equal(await pg.evaluate(()=>document.activeElement.id),'patient-guide-close');
  await pg.keyboard.press('/');
  assert(await pg.locator('#md-search-popup').isHidden());
  for(const key of ['Tab','Tab','Shift+Tab','Shift+Tab']){
    await pg.keyboard.press(key);
    assert.equal(await pg.evaluate(()=>!!document.activeElement?.closest('#app-shell')),false);
  }
  await pg.keyboard.press('Escape');
  assert(await guide.isHidden());
  assert.equal(await pg.evaluate(()=>document.activeElement.id),'btn-patient-guide');
  await opener.click();
  const chapters=guide.locator('[data-guide-chapter]');
  const seen=new Set();
  assert.equal(await chapters.count(),7);
  for(const [i,expected] of illustrationKeys.entries()){
    if(i===0) assert.equal(await chapters.nth(0).getAttribute('aria-current'),'true');
    else if(i===1) await guide.getByRole('button',{name:'Tiếp theo',exact:true}).click();
    else await chapters.nth(i).click();
    assert.equal(await chapters.nth(i).getAttribute('aria-current'),'true');
    if(i>0) assert.equal(await pg.evaluate(()=>document.activeElement.tagName),'H3');
    assert.equal(await guide.locator('ol li').count(),3);
    const img=guide.locator('img');
    const {src,alt,loaded}=await img.evaluate(async el=>{await el.decode();return {src:el.src,alt:el.alt,loaded:el.complete&&el.naturalWidth>0};});
    assert.match(new URL(src).pathname,new RegExp('/mayday-assets/[a-f0-9]+/patient-guide/'+expected+'\\.svg$'));
    assert(loaded && new URL(src).origin===origin && alt.length>20);
    seen.add(src);
    assert.equal(await guide.evaluate(el=>el.scrollWidth>el.clientWidth),false);
    assert.equal(await pg.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  }
  assert.equal(seen.size,7);
  assert(art.length>=7 && art.every(status=>status===200));
  await guide.getByRole('button',{name:'Mở hồ sơ cá nhân',exact:true}).click();
  await pg.waitForURL(origin+'/profile');assert(await guide.isHidden());assert(await opener.isVisible());
  await opener.click();
  assert.equal(await chapters.last().getAttribute('aria-current'),'true');
  await guide.getByRole('button',{name:'Trước',exact:true}).click();
  await guide.getByRole('button',{name:'Mở theo dõi xét nghiệm',exact:true}).click();
  await pg.waitForURL(origin+'/care/labs');assert(await guide.isHidden());
  await opener.click();
  await chapters.nth(3).click();await guide.locator('img').evaluate(el=>el.decode());
  if(process.env.GUIDE_SCREENSHOTS){
    await guide.evaluate(el=>{el.scrollTop=0;});
    await pg.screenshot({path:process.env.GUIDE_SCREENSHOTS+'/'+width+'-patient-guide.png'});
  }
  await guide.getByRole('button',{name:'Đóng hướng dẫn'}).click();
  assert.equal(await pg.evaluate(()=>document.activeElement.id),'btn-patient-guide');
  await pg.click('#btn-header-profile');
  await pg.click('#btn-logout');
  await pg.waitForURL(origin+'/login');
  assert(await opener.isHidden());assert(await guide.isHidden());
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  await context.close();
  console.log(`PASS ${width}px patient launcher, focus and Escape, 7 fingerprinted images, chapter navigation, lab/profile links and logout`);
 }
 console.log('PASS role isolation: no guide launcher, open dialog or illustration loads for doctor, nurse or admin');
} finally {await browser.close();await new Promise(r=>server.close(r));}
