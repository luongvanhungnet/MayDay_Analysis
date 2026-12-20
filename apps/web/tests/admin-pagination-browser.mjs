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
    await route.fulfill({json:{code:'1000',message:'OK',data,sort_applied:path==='/api/templates/all'?url.searchParams.get('sort')||undefined:undefined}});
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
      assert.equal(await page.locator('.facility-stat-icon svg').count(),3);
      await page.waitForFunction(()=>[...document.querySelectorAll('img.admin-nav-icon')]
        .every((img)=>img.complete&&img.naturalWidth>0&&img.src.includes('/mayday-assets/')));
      if(process.env.MAYDAY_FACILITY_SCREENSHOT)await page.screenshot({path:`${process.env.MAYDAY_FACILITY_SCREENSHOT}-${width}.png`,animations:'disabled'});
      const facilitySearch=page.locator('#search-fold-admin-facilities-toggle');
      const facilitySearchPanel=page.locator('#search-fold-admin-facilities-panel');
      assert(await facilitySearchPanel.isHidden());
      assert.equal(await facilitySearch.getAttribute('aria-expanded'),'false');
      await facilitySearch.click();
      await page.selectOption('#admin-facilities-sort','name_desc');
      assert.equal(await page.locator('[data-select-branch]').first().getAttribute('data-select-branch'),'17');
      await page.click('#fac-br-next');
      assert.equal(await page.locator('[data-select-branch]').first().getAttribute('data-select-branch'),'9');
      const directory=page.getByRole('searchbox',{name:/Tìm chi nhánh/});await directory.fill('phong 17');
      await page.locator('[data-search-results] .live-search-progress').waitFor();
      assert.equal(await page.locator('[data-select-branch]:visible').count(),0);
      await directory.press('Escape');assert(await facilitySearchPanel.isHidden());
      await page.locator('[data-result]').filter({hasText:'Phòng 17'}).waitFor();
      await facilitySearch.click();assert.equal(await directory.inputValue(),'phong 17');
      await page.click('#admin-facilities-reset');
      assert.equal(await directory.inputValue(),'');assert.equal(await page.inputValue('#admin-facilities-sort'),'');
      assert.equal(await page.locator('[data-select-branch]').first().getAttribute('data-select-branch'),'1');
      await directory.fill('phong 17');
      await facilitySearch.click();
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
      assert.equal(await matrix.locator('tbody tr:first-child .admin-matrix-tick svg').count(),1);
      await matrix.locator('#ar-matrix-next').click();
      assert.match(await matrix.locator('tbody tr:first-child').innerText(),/Quyền 7/);
      await matrix.locator('#ar-matrix-prev').click();
      const roleSearchFold=page.locator('#search-fold-admin-roles-toggle');
      const roleSearchPanel=page.locator('#search-fold-admin-roles-panel');
      assert(await roleSearchPanel.isHidden());
      await roleSearchFold.click();
      await page.selectOption('#admin-roles-sort','name_desc');
      assert.match(await matrix.locator('tbody tr:first-child').innerText(),/Quyền 25/);
      const roleSearch=page.getByRole('searchbox',{name:/Tìm vai trò/});await roleSearch.fill('quyen 25');
      await page.locator('[data-result]').filter({hasText:'Quyền 25'}).waitFor();
      await page.click('#admin-roles-reset');
      assert.equal(await roleSearch.inputValue(),'');assert.equal(await page.inputValue('#admin-roles-sort'),'');
      assert.match(await matrix.locator('tbody tr:first-child').innerText(),/Quyền 1\b/);
      await roleSearch.fill('quyen 25');
      await page.locator('[data-result]').filter({hasText:'Quyền 25'}).waitFor();
      await roleSearchFold.click();assert(await roleSearchPanel.isHidden());
      assert(await page.locator('[data-result]').filter({hasText:'Quyền 25'}).isVisible());
      await roleSearchFold.click();assert.equal(await roleSearch.inputValue(),'quyen 25');
      await roleSearch.press('Escape');assert(await roleSearchPanel.isHidden());
      await page.locator('[data-result]').filter({hasText:'Quyền 25'}).click();
      assert.equal(await page.locator('#ar-tab-catalog').getAttribute('aria-selected'),'true');
      assert.equal(await page.locator('[data-edit-perm="25"]').evaluate(b=>b===document.activeElement),true);
      await page.fill('#ar-perms-page-number','1');await page.press('#ar-perms-page-number','Enter');
      await page.press('#ar-tab-catalog','Home');
      assert.equal(await page.locator('#ar-tab-matrix').evaluate(b=>b===document.activeElement),true);
      await page.press('#ar-tab-matrix','ArrowRight');
      assert.equal(await page.locator('[role=tabpanel]:visible').count(),1);
      assert.equal(await page.locator('#ar-tab-assignment').getAttribute('aria-selected'),'true');
      assert.equal(await page.locator('#grant-perm-sel').count(),0);
      await page.click('[data-pick-role="1"]');
      const grantDialog=page.getByRole('dialog');
      await grantDialog.locator('#grant-perm-sel').selectOption('24');
      await grantDialog.locator('#ar-grants-next').click();assert.equal(await grantDialog.locator('#grant-perm-sel').inputValue(),'24');
      await page.keyboard.press('Escape');await page.click('#ar-roles-next');
      await page.press('#ar-tab-assignment','End');await page.click('#ar-perms-next');
      await page.press('#ar-tab-catalog','ArrowLeft');
      assert.equal(await page.locator('[data-pick-role]').first().getAttribute('data-pick-role'),'9');
      assert.equal(await page.locator('[data-edit-perm]').first().getAttribute('data-edit-perm'),'9');
      await page.press('[data-pick-role="12"]','Enter');await grantDialog.locator('#grant-perm-sel').waitFor();assert(queries.includes('/api/role_permissions/role/12'));await page.keyboard.press('Escape');
      await go('/admin/templates');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      assert.equal(await page.locator('#tpl-search').count(),0);await page.click('#tpl-search-open');await page.fill('#tpl-search','missing');await page.locator('#tpl-list-results .live-search-progress').waitFor();
      assert.equal(await page.locator('[data-open-tpl]').count(),0);
      await page.locator('#tpl-list-results').getByText('Không tìm thấy mẫu phù hợp.').waitFor();
      await page.fill('#tpl-search','QA_TEMPLATE');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      assert.equal(await page.evaluate(()=>document.activeElement.id),'tpl-search');
      await page.selectOption('#tpl-search-sort','newest');
      await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      assert(queries.some(q=>q.startsWith('/api/templates/all')&&q.includes('sort=newest')));
      await page.click('#tpl-search-reset');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      assert.equal(await page.inputValue('#tpl-search'),'');
      assert.equal(await page.inputValue('#tpl-search-sort'),'');
      assert(!queries.filter(q=>q.startsWith('/api/templates/all')).at(-1).includes('sort='));
      await page.getByRole('dialog').getByRole('button',{name:'Đóng hộp thoại'}).click();
      await go('/admin/templates/QA_TEMPLATE');await page.fill('[data-pv-q="Q_1_1"]','Réponse de test');
      const geometry=await page.evaluate(()=>{
        const heading=document.querySelector('#pv-section-1');
        heading.scrollIntoView({block:'start'});
        const box=document.querySelector('.admin-preview-jump').getBoundingClientRect(),
          cards=document.querySelector('.tws-preview').getBoundingClientRect(),
          header=document.querySelector('#app-header').getBoundingClientRect();
        return {adjacent:cards.right<=box.left+1, belowHeader:box.top>=header.bottom-1,
          visible:box.top>=0&&box.bottom<innerHeight, inline:box.bottom<=cards.top+1};
      });
      if(width===1440)assert(geometry.adjacent&&geometry.belowHeader&&geometry.visible,JSON.stringify(geometry));
      else assert(geometry.inline);
      await page.selectOption('#pv-jump-section','8');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'pv-section-8');
      assert.match(await page.locator('.admin-preview-jump small').innerText(),/Trang 3\/3/);
      assert.equal(await page.locator('.admin-preview-jump').evaluate(el=>getComputedStyle(el).position),width===1440?'sticky':'static');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.selectOption('#pv-jump-section','0');assert.equal(await page.locator('[data-pv-q="Q_1_1"]').inputValue(),'Réponse de test');
      await page.click('#pv-qs-0-next');await page.click('#pv-qs-0-next');
      await page.locator('[data-pv-q="Q_1_17"]').waitFor();assert(await page.locator('#pv-qs-0-next').isDisabled());
      await page.click('#pv-sections-next');await page.click('#pv-sections-prev');await page.locator('[data-pv-q="Q_1_17"]').waitFor();
      await page.click('#pv-qs-0-prev');await page.click('#pv-qs-0-prev');assert.equal(await page.locator('[data-pv-q="Q_1_1"]').inputValue(),'Réponse de test');
      await end();
    }
    {
      const {page,go,end}=await session(width,1,true);
      let allowAdminDraft=false, saved=null, holdGrant=null; const ids=new Set([1]), audit=[];
      await page.route('**/api/role_permissions**',async route=>{
        const r=route.request(), path=new URL(r.url()).pathname;
        if(path==='/api/role_permissions'&&r.method()==='POST'){if(holdGrant)await holdGrant;ids.add(r.postDataJSON().permissions[0]);audit.push('grant');}
        if(path==='/api/role_permissions/role/1/permission/2'&&r.method()==='DELETE'){ids.delete(2);audit.push('revoke');}
        await route.fulfill({json:{code:'1000',data:[...ids].map(n=>({permission_id:n,name:'Quyền '+n}))}});
      });
      await go('/admin/roles');await page.click('#ar-tab-assignment');await page.click('[data-pick-role="1"]');
      let dlg=page.getByRole('dialog');await dlg.locator('#grant-perm-sel').selectOption('2');await dlg.locator('#btn-grant-perm').click();
      await dlg.locator('[data-revoke="2"]').waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('[data-pick-role="1"]').evaluate(b=>b===document.activeElement),true);
      const matrixCell=page.locator('.admin-role-matrix tbody tr').nth(1).locator('td').first();
      await page.click('#ar-tab-matrix');
      assert.equal((await matrixCell.innerText()).trim(),'Đã cấp');
      await page.click('#ar-tab-assignment');await page.click('[data-pick-role="1"]');
      await dlg.locator('[data-revoke="2"]').click();await dlg.getByRole('button',{name:'Xác nhận thu hồi'}).click();
      await dlg.getByRole('heading',{name:'Đã cấp (1)'}).waitFor();await page.keyboard.press('Escape');
      assert.deepEqual(audit,['grant','revoke']);assert.equal(await page.locator('[data-pick-role="1"]').evaluate(b=>b===document.activeElement),true);
      await page.click('#ar-tab-matrix');
      assert.match(await matrixCell.innerText(),/Chưa cấp/);
      // The user may close the dialog after clicking Save but before the readback.
      let releaseGrant;
      holdGrant=new Promise(resolve=>releaseGrant=resolve);
      await page.click('#ar-tab-assignment');await page.click('[data-pick-role="1"]');
      await dlg.locator('#grant-perm-sel').selectOption('2');
      const posted=page.waitForRequest(req=>new URL(req.url()).pathname==='/api/role_permissions'&&req.method()==='POST');
      await dlg.locator('#btn-grant-perm').click();await posted;await page.keyboard.press('Escape');
      await page.click('#ar-tab-matrix');releaseGrant();
      await matrixCell.getByText('Đã cấp',{exact:true}).waitFor({state:'attached'});
      await page.route('**/api/templates/studio**',async route=>{
        const r=route.request(), path=new URL(r.url()).pathname;
        if(r.method()==='POST'){
          if(!allowAdminDraft)return route.fulfill({json:{code:'1009',data:{reason:'admin_template_create_restricted'}}});
          saved={id:54,version:1,status:'NHAP',sections:[],...r.postDataJSON()};
        }
        await route.fulfill({json:{code:'1000',data:path==='/api/templates/studio'&&r.method()==='GET'?[saved]:saved}});
      });
      await go('/admin/templates');await page.click('#btn-create-tpl');dlg=page.getByRole('dialog');
      await dlg.locator('[name=name]').fill('Mẫu quản trị');await dlg.locator('[name=code]').fill('ADMIN_NEW');
      await dlg.getByRole('button',{name:'Tạo mẫu',exact:true}).click();await dlg.getByRole('alert').getByText(/từ chối tạo mẫu/).waitFor();
      assert.equal(await dlg.locator('[name=name]').inputValue(),'Mẫu quản trị');await page.keyboard.press('Escape');
      await page.click('#btn-create-tpl');assert.equal(await dlg.locator('[name=code]').inputValue(),'ADMIN_NEW');allowAdminDraft=true;
      await dlg.getByRole('button',{name:'Tạo mẫu',exact:true}).click();await page.getByRole('heading',{name:'Mẫu quản trị'}).waitFor();
      assert.equal(saved.code,'ADMIN_NEW');await page.click('#studio-back');await page.locator('#btn-create-tpl').waitFor();
      // A late response from the template must not replace another admin route.
      let hold, started;
      const ready=new Promise(resolve=>started=resolve), release=new Promise(resolve=>hold=resolve);
      await page.route('**/api/templates/QA_TEMPLATE',async route=>{
        started();await release;await route.fulfill({json:{code:'1000',message:'OK',data:template}});
      });
      const stale=go('/admin/templates/QA_TEMPLATE');await ready;
      await go('/admin/overview');hold();await stale;
      assert.equal(new URL(page.url()).pathname,'/admin/overview');
      await page.getByRole('heading',{name:'Tổng quan vận hành',exact:true}).waitFor();
      assert.equal(await page.locator('[data-pv-q="Q_1_1"]').count(),0);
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
      await go('/staff/templates');await page.click('#studio-open-create');await page.fill('#studio-new [name=name]','Mẫu chưa lưu');await page.keyboard.press('Escape');await page.click('#studio-search-open');
      await page.fill('#studio-search','no-such-template');
      await page.locator('#studio-list').getByText('Không tìm thấy mẫu phù hợp.').waitFor();
      await page.fill('#studio-search','kiem thu');await page.locator('[data-studio-open="42"]').waitFor();
      await page.keyboard.press('Escape');await page.click('#studio-open-create');assert.equal(await page.inputValue('#studio-new [name=name]'),'Mẫu chưa lưu');await page.keyboard.press('Escape');
      await page.click('[data-studio-open="42"]');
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
