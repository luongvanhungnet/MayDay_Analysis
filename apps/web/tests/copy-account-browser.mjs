// Render real bundled screens against in-memory API fixtures; never use a live patient account.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',staticRoot:fileURLToPath(new URL('../dist',import.meta.url)),fixtureMode:false});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
try {
  for (const width of [1440,390]) {
    const page=await browser.newPage({viewport:{width,height:900}});
    page.setDefaultTimeout(6000);
    let readAllCalls=0, profileWrites=0, allRead=false;
    const errors=[];page.on('pageerror',err=>errors.push(err.message));
    const person={role_key:'patient',user_id:8,full_name:'Người dùng thử',phone:'0900000123',is_active:1,ethnic:'Kinh',year_of_birth:1998,health_insurance_validate:'2027-06-30'};
    const notice={id:91,type:'system',title:'Hướng dẫn tài khoản',body:'Vui lòng kiểm tra thông tin liên hệ.',created_at:'2026-12-20T06:00:00Z'};
    await page.route('**/api/**',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      let data=[];
      if(path==='/api/health')data={native_schema:true};
      if(path==='/api/auth/login')data={token:'fixture',refresh_token:'fixture-r',user_info:person};
      if(path==='/api/profile'){if(req.method()==='PUT')profileWrites++;data=person;}
      if(path==='/api/notifications/unread-count')data={unread_count:allRead?0:1};
      if(path==='/api/notifications/read-all'){assert.equal(req.method(),'PUT');allRead=true;readAllCalls++;data={};}
      if(path==='/api/notifications'){
        const rows=allRead&&url.searchParams.get('read')==='unread'?[]:[{...notice,is_read:allRead?'1':'0'}];
        data=url.searchParams.has('pagination')?{items:rows,search_applied:true,has_more:false}:rows;
      }
      await route.fulfill({json:{code:'1000',message:'OK',data}});
    });
    await page.goto(origin+'/signup');
    const reveal=page.locator('button[aria-controls="su-pwd"]');
    await reveal.click();assert.equal(await page.locator('#su-pwd').getAttribute('type'),'text');
    assert.equal(await page.locator('#su-pwd-confirm').getAttribute('type'),'password');
    await reveal.click();assert.equal(await page.locator('#su-pwd').getAttribute('type'),'password');
    await page.click('#btn-back-login');
    await page.fill('#login-phone',person.phone);await page.fill('#login-password','testing-only');await page.click('#btn-login-submit');
    await page.waitForURL(url=>!url.pathname.endsWith('/login'));
    await page.click('#btn-header-profile');await page.click('#btn-view-profile');
    await page.locator('.md-person-page').waitFor();
    const masked=page.locator('#md-private-phone');assert(!((await masked.textContent()).includes(person.phone)));
    await page.click('#md-phone-reveal');assert.equal(await masked.textContent(),person.phone);
    await page.click('#md-phone-reveal');assert(!((await masked.textContent()).includes(person.phone)));
    await page.getByText('30/06/2027',{exact:true}).waitFor();
    if(process.env.MAYDAY_COPY_SCREENSHOT_DIR)await page.screenshot({path:process.env.MAYDAY_COPY_SCREENSHOT_DIR+'/profile-'+width+'.png'});
    await page.click('#btn-profile-edit');assert.equal(await page.inputValue('#pe-ethnic'),'Kinh');
    await page.click('#btn-header-notifications');await page.click('#btn-open-notification-inbox');
    await page.waitForURL('**/notifications');
    await page.locator('[data-noti-select="91"]').waitFor();
    await page.click('#noti-quick-unread');await page.locator('[data-noti-select="91"]').waitFor();
    assert.equal(await page.locator('#noti-read-filter').inputValue(),'unread');
    assert.equal(await page.locator('#noti-quick-unread').getAttribute('aria-pressed'),'true');
    await page.click('#noti-mark-all');await page.getByText('Không có thông báo phù hợp.').waitFor();
    assert.equal(readAllCalls,1);assert.equal(profileWrites,0);
    assert(await page.locator('#noti-mark-all').isDisabled());
    await page.click('#noti-quick-all');await page.locator('[data-noti-select="91"][data-read-state="read"]').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    assert.deepEqual(errors,[]);
    console.log('PASS '+width+'px: password visibility isolation, reveal/mask profile phone, optional fields retained, inbox filters & bulk mark-read.');
    await page.close();
  }
} finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
