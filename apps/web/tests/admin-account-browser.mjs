// Drive the real desktop/mobile route with synthetic API fixtures. No real accounts or writes.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,headless:true});
const roles=[{id:1,name:'admin'},{id:2,name:'doctor'},{id:8,name:'patient'}];
const profile={user_id:1,role_id:1,phone:'0900000001',full_name:'Quản trị mẫu',is_active:1};
const rows=Array.from({length:19},(_,i)=>({user_id:i+1,role_id:i%2===0?8:2,phone:'090000'+String(i+1).padStart(4,'0'),full_name:(i<8?'Tài khoản':'Hồ sơ Minh')+' mẫu '+(i+1),is_active:1}));
try {
  for (const width of process.argv.includes('--desktop-only') ? [1440] : [1440,390]){
    const page=await browser.newPage({viewport:{width,height:940}});
    page.setDefaultTimeout(5000);
    const errors=[],details=[],searches=[];let posts=0,failDuplicate=true;
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/api/**',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      let data=[],code='1000',total,sort_applied;
      if(path==='/api/health') data={native_schema:true};
      if(path==='/api/auth/login')data={token:'fixture',refresh_token:'fixture-refresh',user_info:profile};
      if(path==='/api/profile')data=profile;
      if(path==='/api/roles')data=roles;
      if(path==='/api/admin/users'&&req.method()==='GET'){
        const pageNumber=Number(url.searchParams.get('page')),keyword=url.searchParams.get('keyword')||'',role=url.searchParams.get('role_id');
        const match=rows.filter(r=>(!role||Number(role)===r.role_id)&&(!keyword||r.phone.includes(keyword)||r.full_name.toLowerCase().includes(keyword.toLowerCase())));
        const sort=url.searchParams.get('sort');
        if(sort==='newest')match.reverse();
        if(sort==='name_asc')match.sort((a,b)=>a.full_name.localeCompare(b.full_name,'vi')||a.user_id-b.user_id);
        if(sort!=='oldest')sort_applied=sort||undefined; // Simulate older server omitting acknowledgement.
        searches.push({pageNumber,keyword,role,sort});total=match.length;data=match.slice((pageNumber-1)*8,pageNumber*8);
        if(keyword==='fixture-error')code='9999';
        if(keyword)await new Promise(r=>setTimeout(r,100));
      }
      if(/^\/api\/admin\/users\/\d+$/.test(path)){details.push(path);data=rows.find(r=>r.user_id===Number(path.split('/').at(-1)));}
      if(path==='/api/admin/users'&&req.method()==='POST'){
        posts++;
        const body=req.postDataJSON();
        assert.equal(body.full_name,'Nguyễn Mẫu');assert.equal(body.role_id,8);
        if(failDuplicate)code='9996';else data={user_id:21};
      }
      await route.fulfill({json:{code,message:'test',total,data,sort_applied}});
    });
    await page.goto('http://127.0.0.1:'+server.address().port+'/login');
    await page.fill('#login-phone',profile.phone);await page.fill('#login-password','Example@123');await page.click('#btn-login-submit');
    await page.click('#nav-links [data-nav-path="/admin/users"]');
    // Facebook-style: the search box is always visible; role/status/sort live in a small filter popup.
    const search=page.locator('#u-filter-toggle');
    const searchPanel=page.locator('#u-filter-pop');
    await page.locator('#u-keyword').waitFor();
    assert(await searchPanel.isHidden());
    assert.equal(await search.getAttribute('aria-expanded'),'false');
    assert.equal(await page.locator('#u-list-title').textContent(),'Danh sách tài khoản');
    assert.equal(await page.locator('.acc-search-glyph svg').count(),1);
    assert.equal(await page.getByText('Đang bảo vệ vai trò').count(),0);
    assert.equal(await page.locator('.admin-account-mobile-arrow svg').count(),8);
    assert.equal(await page.locator('#u-results').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),width===1440?2:1);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    const resultText=()=>page.locator('#u-results .pagination').innerText();
    assert.match(await resultText(),/Trang 1\/3/);
    assert.equal(await searchPanel.locator('button[type=submit]').count(),0);
    assert.equal(await page.locator('#u-total').getAttribute('role'),'status');
    await page.fill('#u-keyword','fixture-error');
    await page.press('#u-keyword','Enter');
    await page.locator('#u-results [role=alert]').waitFor();
    assert.equal(await page.locator('#u-results .pagination').count(),0);
    assert.equal(await page.inputValue('#u-keyword'),'fixture-error');
    assert.equal(await page.locator('#u-keyword').isEnabled(),true);
    await page.fill('#u-keyword','minh');
    await page.locator('#u-results .live-search-progress').waitFor();assert.equal(await page.locator('[data-select-user]').count(),0);
    assert.match(await resultText(),/Trang 1\/2 \(Tổng 11\)/);
    await page.fill('#u-page-number','2');await page.press('#u-page-number','Enter');
    await page.waitForFunction(()=>document.querySelector('#u-results .pagination')?.textContent.includes('Trang 2/2'));
    assert.equal(await page.inputValue('#u-keyword'),'minh');
    await search.click();assert.equal(await search.getAttribute('aria-expanded'),'true');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'u-filter-role');
    await page.selectOption('#u-sort','newest');
    await page.locator('[data-select-user="19"]').waitFor();
    assert.match(await resultText(),/Trang 1\/2/);
    assert.match(await page.locator('#u-chips').innerText(),/Tài khoản mới nhất/);
    assert.equal(await page.locator('[data-select-user]').first().getAttribute('data-select-user'),'19');
    assert.equal(searches.at(-1).sort,'newest');
    await page.selectOption('#u-sort','oldest');
    await page.locator('#u-list-body [role=alert]').getByText(/Máy chủ chưa hỗ trợ cách sắp xếp/).waitFor();
    assert.equal(await search.getAttribute('aria-expanded'),'false');
    await page.locator('#u-list-body').getByRole('button',{name:'Về mặc định'}).click();
    await page.locator('[data-select-user="9"]').waitFor();
    assert.equal(await page.inputValue('#u-sort'),'');
    assert.doesNotMatch(await page.locator('#u-chips').innerText(),/Sắp xếp/);
    await search.click();
    await page.selectOption('#u-sort','newest');
    await page.locator('[data-select-user="19"]').waitFor();
    await page.selectOption('#u-filter-role','8');await page.waitForFunction(()=>document.querySelector('#u-results .pagination')?.textContent.includes('Tổng 6'));
    await page.fill('#u-keyword','0019');
    await page.waitForFunction(()=>document.querySelector('#u-results .pagination')?.textContent.includes('Tổng 1)'));
    assert.equal(details.length,0);assert(!((await page.locator('#u-results').innerText()).includes('0900000019')));
    assert.match(await page.locator('#u-results').innerText(),/••••0019/);
    const filteredRequestCount=searches.length;
    await search.click();if(!(await searchPanel.isHidden()))await search.click();assert(await searchPanel.isHidden());
    assert.match(await resultText(),/Tổng 1/);
    await search.click();assert(await searchPanel.isVisible());
    assert.equal(await page.inputValue('#u-keyword'),'0019');
    assert.equal(await page.inputValue('#u-filter-role'),'8');
    assert.equal(await page.inputValue('#u-sort'),'newest');
    await page.press('#u-filter-role','Escape');
    assert(await searchPanel.isHidden());
    assert(await search.evaluate(el=>el===document.activeElement));
    assert.equal(await page.locator('#u-filter-count').innerText(),'2');
    assert.equal(searches.length,filteredRequestCount,'toggle must not refresh or reset filters');
    await page.evaluate(()=>{window.originalList=document.getElementById('u-list-body');window.originalFilter=document.getElementById('u-filter');});
    const listRequests=searches.length;
    await page.locator('[data-select-user="19"]:visible').click();await page.locator('#btn-edit-user').waitFor();
    assert.equal(details.at(-1),'/api/admin/users/19');
    assert.equal(searches.length,listRequests);
    assert(await page.evaluate(()=>window.originalList===document.getElementById('u-list-body')&&window.originalFilter===document.getElementById('u-filter')));

    assert.equal(await page.locator('[data-select-user="19"]').getAttribute('aria-pressed'),'true');
    assert.match(await page.locator('#user-detail-panel').innerText(),/0900 000 019/);
    await page.click('#btn-edit-user');
    const edit=page.getByRole('dialog');
    assert.match(await edit.getByRole('heading').innerText(),/Sửa tài khoản/);
    assert.equal(await edit.locator('#eu-role').count(),0);
    await page.keyboard.press('Escape');
    await edit.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>document.activeElement.id),'btn-edit-user');
    await search.click();await page.click('#u-clear');await page.click('#u-filter-done');await page.waitForFunction(()=>document.querySelector('#u-results .pagination')?.textContent.includes('Tổng 19'));
    assert.equal(await page.inputValue('#u-keyword'),'');assert.equal(await page.inputValue('#u-filter-role'),'all');
    assert.equal(await page.inputValue('#u-sort'),'');assert.match(await resultText(),/Trang 1\/3/);
    await page.click('#btn-add-user');const dialog=page.getByRole('dialog'),save=dialog.getByRole('button',{name:'Tạo tài khoản',exact:true});
    assert.equal(await dialog.getByRole('heading').innerText(),'Thêm tài khoản');
    await save.click();assert.equal(posts,0);
    assert.equal(await dialog.locator('[aria-invalid="true"]').count(),4);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'au-name');
    if(width===1440 && process.env.MAYDAY_ACCOUNT_SCREENSHOT)await page.screenshot({path:process.env.MAYDAY_ACCOUNT_SCREENSHOT});
    await page.fill('#au-name','Nguyễn Mẫu');await page.fill('#au-phone','1234');await page.selectOption('#au-role','8');await page.fill('#au-pwd','ầ'.repeat(30));
    await dialog.locator('#au-name').press('Enter');assert.equal(posts,0);assert.equal(await page.evaluate(()=>document.activeElement.id),'au-phone');
    assert.match(await page.locator('#au-phone-error').innerText(),/10 chữ số/);
    assert.match(await page.locator('#au-pwd-error').innerText(),/72 byte/);
    await page.fill('#au-phone','0900000101');await page.fill('#au-pwd','TestOnly-01');await save.click();
    await page.locator('#au-phone[aria-invalid=true]').waitFor();assert.equal(posts,1);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'au-phone');assert.equal(await page.inputValue('#au-name'),'Nguyễn Mẫu');
    assert.equal(await page.inputValue('#au-role'),'8');assert.equal(await page.inputValue('#au-pwd'),'TestOnly-01');assert(!((await dialog.innerText()).includes('TestOnly-01')));
    failDuplicate=false;await page.fill('#au-phone','0900000102');await save.click();await dialog.waitFor({state:'hidden'});
    assert.equal(posts,2);assert(!await page.locator('#au-pwd').count());assert.deepEqual(errors,[]);
    assert(searches.some(x=>x.pageNumber===2&&x.keyword==='minh'));await page.close();
    console.log('PASS '+width+'px: keyword/role/pages, masked list, explicit detail, empty validation, Enter, phone format, Unicode byte limit, duplicate correction, successful save.');
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
