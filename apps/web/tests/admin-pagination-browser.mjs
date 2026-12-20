// Browser navigation against the built frontend; all accounts, records and APIs below are synthetic.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const staticRoot=fileURLToPath(new URL('../dist',import.meta.url));
const manifest=JSON.parse(await readFile(staticRoot+'/build-manifest.json','utf8'));
const routerPath='/'+manifest.files.find(f=>f.endsWith('/router.js'));
const server=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || undefined});
const rows=(n,build)=>Array.from({length:n},(_,index)=>build(index+1));
const mkOrg=(name,count)=>rows(count,i=>({id:i,name:name+' '+i}));
const sections=rows(9,s=>({title:'Phần '+s,section_id:s,order:s,filled_by:'patdoc',questions:rows(17,q=>({
  id:s*100+q,question_id:'Q_'+s+'_'+q,order:q,question_text:'Câu '+s+'.'+q,type_question:'text',options:[]
}))}));
const template={id:42,code:'QA_TEMPLATE',code_template:'QA_TEMPLATE',name:'Mẫu kiểm thử',version:1,status:'NHAP',sections};
async function session(width,role,native){
  const page=await browser.newPage({viewport:{width,height:900}});
  page.setDefaultTimeout(4500);
  const errors=[],writes=[],queries=[];
  page.on('pageerror',e=>errors.push(e.message));
  const user={user_id:5,role_id:role,full_name:'Tài khoản mẫu',phone:'0900000005',is_active:1};
  await page.route('**/api/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    let data=[];
    if(path==='/api/health')data={native_schema:native};
    else if(path==='/api/auth/login')data={token:'qa-token',refresh_token:'qa-refresh',user_info:user};
    else if(path==='/api/profile')data=user;
    else if(path==='/api/templates/studio')data=[template];
    else if(path==='/api/templates/all')data=url.searchParams.get('keyword')==='missing'?[]:[template];
    else if(path==='/api/templates/studio/42'||path==='/api/templates/QA_TEMPLATE')data=template;
    else if(path==='/api/branches')data=mkOrg('Chi nhánh',17);
    else if(path==='/api/departments')data=mkOrg('Khoa',17).map(r=>({...r,branch_id:r.id}));
    else if(path==='/api/rooms')data=mkOrg('Phòng',17).map(r=>({...r,department_id:r.id}));
    else if(/^\/api\/(branches|departments|rooms)\/\d+$/.test(path))data={id:Number(path.split('/').at(-1)),name:'Chi tiết '+path.split('/').at(-1)};
    else if(path==='/api/roles')data=rows(17,i=>({id:i,name:i===1?'doctor':'role_'+i}));
    else if(path==='/api/permissions')data=mkOrg('Quyền',25);
    else if(path.startsWith('/api/role_permissions/role/'))data=rows(17,i=>({permission_id:i,name:'Quyền '+i}));
    if(req.method()!=='GET'&&path!=='/api/auth/login')writes.push([req.method(),path]);
    queries.push(path+url.search);
    await route.fulfill({json:{code:'1000',message:'OK',data}});
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/login');
  await page.fill('#login-phone',user.phone);await page.fill('#login-password','Example@123');await page.click('#btn-login-submit');
  await page.waitForURL(url=>url.pathname!=='/login');
  await page.locator(role===1?'#btn-go-users':'#btn-queue-reload').waitFor();
  const go=p=>page.evaluate(async({routerPath,p})=>(await import(routerPath)).navigate(p),{routerPath,p});
  const end=async()=>{assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await page.close();};
  return {page,go,queries,end};
}
try{
  for (const width of [1440,390]){
    {
      const {page,go,queries,end}=await session(width,1,true);
      await go('/admin/facilities');
      await page.getByRole('heading',{name:'Danh sách cơ sở',exact:true}).waitFor();
      assert.equal(await page.locator('#nav-links').evaluate((nav)=>
        nav.parentElement?.id==='app-header' && getComputedStyle(nav).flexDirection==='row'),true);
      await page.waitForFunction(()=>[...document.querySelectorAll('img.admin-nav-icon, .facility-stat-icon img')]
        .every((img)=>img.complete&&img.naturalWidth>0&&img.src.includes('/mayday-assets/')));
      if(process.env.MAYDAY_FACILITY_SCREENSHOT)await page.screenshot({path:`${process.env.MAYDAY_FACILITY_SCREENSHOT}-${width}.png`,animations:'disabled'});
      const directory=page.getByRole('searchbox',{name:/Tìm chi nhánh/});await directory.fill('phong 17');
      await page.locator('[data-search-results] .live-search-progress').waitFor();
      assert.equal(await page.locator('[data-select-branch]:visible').count(),0);
      await page.locator('[data-result]').filter({hasText:'Phòng 17'}).click();
      await page.locator('.selected [data-select-room="17"]').waitFor();
      assert(queries.includes('/api/departments?branch_id=17'));
      await page.fill('#fac-br-page-number','1');
      await page.press('#fac-br-page-number','Enter');
      await page.click('[data-select-branch="1"]');
      await page.locator('.selected [data-select-branch="1"]').waitFor();
      await page.click('#fac-br-next');await page.click('#fac-dep-next');
      await page.fill('#fac-room-page-number','4');await page.click('#fac-room-go-page');
      assert.equal(await page.locator('#fac-room-page-number').evaluate(input=>input.validity.rangeOverflow),true);
      await page.fill('#fac-room-page-number','3');await page.click('#fac-room-go-page');
      for(const key of ['branch','dep'])assert.equal(await page.locator('[data-select-'+key+']').count(),8);
      assert.equal(await page.locator('[data-select-room]').count(),1);
      assert(await page.locator('#fac-room-next').isDisabled());
      await page.click('[data-select-branch="12"]');await page.locator('.selected [data-select-branch="12"]').waitFor();
      assert(queries.includes('/api/departments?branch_id=12'));assert(await page.locator('#fac-dep-prev').isDisabled());
      await go('/admin/roles');
      const matrix=page.locator('.admin-role-matrix');
      await matrix.waitFor();
      assert.equal(await matrix.locator('tbody tr').count(),6);
      assert.equal(await matrix.locator('tbody tr:first-child img[alt="Đã cấp"]').count(),1);
      await matrix.locator('#ar-matrix-next').click();
      assert.match(await matrix.locator('tbody tr:first-child').innerText(),/Quyền 7/);
      await matrix.locator('#ar-matrix-prev').click();
      const roleSearch=page.getByRole('searchbox',{name:/Tìm vai trò/});await roleSearch.fill('quyen 25');
      await page.locator('[data-result]').filter({hasText:'Quyền 25'}).waitFor();
      await roleSearch.fill('');
      await page.locator('#grant-perm-sel').selectOption('24');
      await page.click('#ar-grants-next');await page.click('#ar-roles-next');await page.click('#ar-perms-next');
      assert.equal(await page.locator('#grant-perm-sel').inputValue(),'24');
      assert.equal(await page.locator('[data-pick-role]').first().getAttribute('data-pick-role'),'9');
      assert.equal(await page.locator('[data-edit-perm]').first().getAttribute('data-edit-perm'),'9');
      await page.click('[data-pick-role="12"]');await page.locator('.selected[data-pick-role="12"]').waitFor();assert(queries.includes('/api/role_permissions/role/12'));
      await go('/admin/templates');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      await page.fill('#tpl-search','missing');await page.locator('#tpl-list-results .live-search-progress').waitFor();
      assert.equal(await page.locator('[data-open-tpl]').count(),0);
      await page.locator('#tpl-list-results').getByText('Không tìm thấy mẫu phù hợp.').waitFor();
      await page.fill('#tpl-search','QA_TEMPLATE');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      assert.equal(await page.evaluate(()=>document.activeElement.id),'tpl-search');
      await go('/admin/templates/QA_TEMPLATE');await page.fill('[data-pv-q="Q_1_1"]','Réponse de test');await page.click('#pv-qs-0-next');await page.click('#pv-qs-0-next');
      await page.locator('[data-pv-q="Q_1_17"]').waitFor();assert(await page.locator('#pv-qs-0-next').isDisabled());
      await page.click('#pv-sections-next');await page.click('#pv-sections-prev');await page.locator('[data-pv-q="Q_1_17"]').waitFor();
      await page.click('#pv-qs-0-prev');await page.click('#pv-qs-0-prev');assert.equal(await page.locator('[data-pv-q="Q_1_1"]').inputValue(),'Réponse de test');
      await end();
    }
    {
      const {page,go,end}=await session(width,1,false);
      await go('/admin/templates/QA_TEMPLATE');await page.fill('#tm-name','Tên chưa lưu');
      await page.click('#tm-questions-next');await page.click('#tm-questions-next');
      assert.equal(await page.locator('[data-edit-q]').count(),1);await page.locator('[data-edit-q="Q_1_17"]').waitFor();
      await page.click('#tm-sections-next');await page.click('[data-pick-sec-btn="9"]');await page.locator('[data-edit-q="Q_9_1"]').waitFor();
      assert.equal(await page.locator('#tm-name').inputValue(),'Tên chưa lưu');assert(await page.locator('#tm-questions-prev').isDisabled());
      await end();
    }
    {
      const {page,go,end}=await session(width,2,true);
      await go('/staff/templates');await page.fill('#studio-new [name=name]','Mẫu chưa lưu');
      await page.fill('#studio-search','no-such-template');
      await page.locator('#studio-list').getByText('Không tìm thấy mẫu phù hợp.').waitFor();
      await page.fill('#studio-search','kiem thu');await page.locator('[data-studio-open="42"]').waitFor();
      assert.equal(await page.inputValue('#studio-new [name=name]'),'Mẫu chưa lưu');
      await page.click('[data-studio-open="42"]');await page.getByRole('button',{name:'Bỏ thay đổi',exact:true}).click();
      await page.click('details:has(#studio-question-101) > summary');
      await page.fill('#studio-question-101 [name=text]','Câu sửa chưa lưu');
      await page.fill('#studio-metadata [name=name]','Tên mới');
      await page.click('#studio-qs-0-next');await page.click('#studio-qs-0-next');
      assert(await page.locator('#studio-question-117').count());assert(await page.locator('#studio-qs-0-next').isDisabled());
      await page.click('#studio-sections-next');await page.click('#studio-sections-next');await page.locator('#studio-section-9').waitFor();
      await page.click('#studio-sections-prev');await page.click('#studio-sections-prev');assert(await page.locator('#studio-question-117').count());
      await page.click('#studio-qs-0-prev');await page.click('#studio-qs-0-prev');
      assert(await page.locator('#studio-question-101 [name=text]').isVisible());
      assert.equal(await page.locator('#studio-question-101 [name=text]').inputValue(),'Câu sửa chưa lưu');
      assert.equal(await page.locator('#studio-metadata [name=name]').inputValue(),'Tên mới');await end();
    }
    console.log('PASS '+width+'px: facilities, roles and permissions, native preview, template manager and Studio paging; selections and unsaved form drafts preserved.');
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
