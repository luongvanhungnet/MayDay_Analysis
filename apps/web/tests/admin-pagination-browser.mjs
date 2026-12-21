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
    else if(path==='/api/templates/studio')data=[{...template,can_edit:role===2}];
    else if(path==='/api/templates/all')data=url.searchParams.get('keyword')==='missing'?[]:[template];
    else if(path==='/api/templates/studio/42')data={...template,can_edit:role===2};
    else if(path==='/api/templates/QA_TEMPLATE')data=template;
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
  await page.locator(role===1?'#nav-links [data-nav-path="/admin/facilities"]':'#btn-queue-reload').waitFor({state:'attached'});
  const go=p=>page.evaluate(async({routerPath,p})=>(await import(routerPath)).navigate(p),{routerPath,p});
  const end=async()=>{assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);await page.close();};
  return {page,go,queries,end};
}
try{
  for (const width of process.argv.includes('--desktop-only') ? [1440] : [1440,390]){
    {
      const {page,go,queries,end}=await session(width,1,true);
      await go('/admin/facilities');
      await page.getByRole('heading',{name:'Danh sách cơ sở',exact:true}).waitFor();
      const directoryBox=await page.locator('.facilities-list').boundingBox();
      const detailsBox=await page.locator('#facility-branch-details').boundingBox();
      const departmentsBox=await page.locator('.facility-units').first().boundingBox();
      const roomsBox=await page.locator('.facility-units').last().boundingBox();
      if(width===1440) {
        assert(directoryBox.x+directoryBox.width<detailsBox.x && Math.abs(directoryBox.y-detailsBox.y)<1);
        assert(departmentsBox.x+departmentsBox.width<roomsBox.x && Math.abs(departmentsBox.y-roomsBox.y)<1);
      } else {
        assert(directoryBox.y+directoryBox.height<detailsBox.y);
        assert(departmentsBox.y+departmentsBox.height<roomsBox.y);
      }
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      assert.equal(await page.locator('#nav-links').evaluate((nav)=>
        nav.parentElement?.id==='app-header' && getComputedStyle(nav).flexDirection==='row'),true);
      assert.equal(await page.locator('.facility-stat-icon svg').count(),3);
      await page.waitForFunction(()=>[...document.querySelectorAll('img.admin-nav-icon')]
        .every((img)=>img.complete&&img.naturalWidth>0&&img.src.includes('/mayday-assets/')));
      if(process.env.MAYDAY_FACILITY_SCREENSHOT)await page.screenshot({path:`${process.env.MAYDAY_FACILITY_SCREENSHOT}-${width}.png`,animations:'disabled'});
      const directory=page.getByRole('searchbox',{name:/Tìm cơ sở/});
      assert(await directory.isVisible());assert.equal(await directory.inputValue(),'');
      assert.equal(await page.locator('#search-fold-admin-facilities-toggle, #admin-facilities-sort').count(),0);
      assert.equal(await page.locator('[data-select-branch]').first().getAttribute('data-select-branch'),'17');
      await page.click('#fac-br-next');
      assert.equal(await page.locator('[data-select-branch]').first().getAttribute('data-select-branch'),'9');
      await directory.fill('phong 17');
      await page.locator('.facility-search-results .live-search-progress').waitFor();
      assert.equal(await page.locator('[data-select-branch]:visible').count(),0);
      await page.locator('[data-result]').filter({hasText:'Phòng 17'}).waitFor();
      await directory.press('Escape');assert.equal(await directory.inputValue(),'');
      await page.locator('[data-select-branch]').first().waitFor();
      await directory.fill('phong 17');
      await page.locator('[data-result]').filter({hasText:'Phòng 17'}).click();
      await page.locator('.selected [data-select-room="17"]').waitFor();
      assert(queries.includes('/api/departments?branch_id=17'));
      await page.fill('#fac-br-page-number','3');
      await page.press('#fac-br-page-number','Enter');
      await page.click('[data-select-branch="1"]');
      await page.locator('.selected [data-select-branch="1"]').waitFor();
      await page.click('#fac-br-prev');await page.click('#fac-dep-next');
      await page.fill('#fac-room-page-number','4');await page.press('#fac-room-page-number','Enter');
      assert.equal(await page.locator('#fac-room-page-number').evaluate(input=>input.validity.rangeOverflow),true);
      await page.fill('#fac-room-page-number','3');await page.press('#fac-room-page-number','Enter');
      for(const key of ['branch','dep'])assert.equal(await page.locator('[data-select-'+key+']').count(),8);
      assert.equal(await page.locator('[data-select-room]').count(),1);
      assert(await page.locator('#fac-room-next').isDisabled());
      await page.click('#fac-br-prev');await page.click('[data-select-branch="12"]');await page.locator('.selected [data-select-branch="12"]').waitFor();
      assert(queries.includes('/api/departments?branch_id=12'));assert(await page.locator('#fac-dep-prev').isDisabled());
      await go('/admin/roles');
      const matrix=page.locator('.admin-role-matrix');
      await matrix.waitFor();
      assert.equal(await matrix.locator('tbody tr').count(),8);
      assert.match(await matrix.locator('tbody tr:first-child').innerText(),/Quyền 25/);
      assert.equal(await matrix.locator('tbody tr:first-child .admin-matrix-tick svg').count(),0);
      await matrix.locator('#ar-matrix-next').click();
      assert.match(await matrix.locator('tbody tr:first-child').innerText(),/Quyền 17/);
      await matrix.locator('#ar-matrix-prev').click();
      // The directory is small: no search fold or sort on this page.
      assert.equal(await page.locator('#search-fold-admin-roles-toggle').count(),0);
      assert.match(await page.locator('#ar-tab-catalog').innerText(),/25/);
      await page.press('#ar-tab-matrix','End');
      assert.equal(await page.locator('#ar-tab-catalog').evaluate(b=>b===document.activeElement),true);
      await page.click('#ar-perms-next');assert.equal(await page.locator('[data-edit-perm]').first().getAttribute('data-edit-perm'),'17');
      await page.press('#ar-tab-catalog','Home');
      assert.equal(await page.locator('#ar-tab-matrix').evaluate(b=>b===document.activeElement),true);
      await page.press('#ar-tab-matrix','ArrowRight');
      assert.equal(await page.locator('[role=tabpanel]:visible').count(),1);
      assert.equal(await page.locator('#ar-tab-assignment').getAttribute('aria-selected'),'true');
      // Permissions render only when requested, with focus returned to the opener.
      const grantPane=page.getByRole('dialog',{name:'Xem và cấp quyền'});
      assert.equal(await page.locator('#ar-grant-pane').count(),0);
      assert.equal(await page.locator('[data-pick-role="17"]').getAttribute('aria-haspopup'),'dialog');
      await page.click('[data-pick-role="17"]');
      await grantPane.locator('[data-perm="24"]').waitFor({state:'attached'});
      assert(await grantPane.locator('#ar-grant-save').isDisabled());
      assert.equal(await page.evaluate(()=>document.activeElement.id),'ar-grant-q');
      assert(await grantPane.evaluate(d=>d.matches(':modal') && d.scrollWidth<=d.clientWidth));
      await grantPane.locator('#ar-grant-q').fill('quyen 24');
      await grantPane.locator('[data-perm="1"]').waitFor({state:'detached'});
      await grantPane.locator('label:has([data-perm="24"])').click();
      await grantPane.getByText('Sẽ cấp').waitFor();
      assert(await grantPane.locator('#ar-grant-save').isEnabled());
      await grantPane.locator('#ar-grant-reset').click();assert(await grantPane.locator('#ar-grant-save').isDisabled());
      await page.keyboard.press('Escape');
      await grantPane.waitFor({state:'detached'});
      assert.equal(await page.locator('[data-pick-role="17"]').evaluate(b=>b===document.activeElement),true);
      await page.click('#ar-roles-next');
      assert.equal(await page.locator('[data-pick-role]').first().getAttribute('data-pick-role'),'9');
      await page.press('[data-pick-role="8"]','Enter');
      assert.equal(await grantPane.locator('#ar-grant-title').innerText(),'role_8');
      await grantPane.getByRole('button',{name:'Đóng hộp thoại'}).click();
      await grantPane.waitFor({state:'detached'});
      assert.equal(await page.locator('[data-pick-role="8"]').evaluate(b=>b===document.activeElement),true);
      await page.click('#ar-tab-matrix');
      await matrix.locator('[data-open-role="1"]').click();
      assert.equal(await grantPane.locator('#ar-grant-title').innerText(),'Bác sĩ');
      await page.keyboard.press('Escape');
      await grantPane.waitFor({state:'detached'});
      assert.equal(await matrix.locator('[data-open-role="1"]').evaluate(b=>b===document.activeElement),true);
      assert.equal(await page.locator('#ar-tab-matrix').getAttribute('aria-selected'),'true');
      await go('/admin/templates');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      // The search bar lives on the page: no search popup, no dialog.
      assert.equal(await page.locator('#tpl-search-open').count(),0);
      await page.fill('#tpl-q','missing');await page.locator('#tpl-list-results').getByText('Không có mẫu phù hợp').waitFor();
      assert.equal(await page.locator('[data-open-tpl]').count(),0);
      await page.fill('#tpl-q','QA_TEMPLATE');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      assert.equal(await page.evaluate(()=>document.activeElement.id),'tpl-q');
      await page.selectOption('#tpl-sort','newest');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      assert(queries.some(q=>q.startsWith('/api/templates/all')&&q.includes('sort=newest')));
      await page.click('#tpl-status [data-status="NHAP"]');await page.locator('[data-open-tpl="QA_TEMPLATE"]').waitFor();
      assert(queries.filter(q=>q.startsWith('/api/templates/all')).at(-1).includes('status=NHAP'));
      await page.press('#tpl-q','Escape');assert.equal(await page.inputValue('#tpl-q'),'');
      assert.equal(await page.getByRole('dialog').count(),0);
      // Workspace: structure tab paginates one section, the preview tab keeps trial answers per section.
      await go('/admin/templates/QA_TEMPLATE');await page.locator('#tw-tab-structure[aria-selected="true"]').waitFor();
      assert.equal(await page.locator('.tw-q').count(),10);
      await page.click('#twq-1-next');await page.locator('.tw-q-text',{hasText:'Câu 1.17'}).waitFor();
      await page.click('#tw-tab-preview');await page.fill('[data-pv-q="Q_1_1"]','Réponse de test');
      await page.click('.tw-sec-item[data-sec="8"]');await page.locator('[data-pv-q="Q_8_17"]').waitFor();
      await page.click('.tw-sec-item[data-sec="1"]');assert.equal(await page.locator('[data-pv-q="Q_1_1"]').inputValue(),'Réponse de test');
      assert.match(await page.locator('.tw-sec-item[data-sec="1"] .tw-sec-count').innerText(),/^1\/17$/);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await end();
    }
    {
      const {page,go,end}=await session(width,1,true);
      let allowAdminDraft=false, saved=null, holdGrant=null; const ids=new Set([1]), audit=[];
      // The role/permission edit scenario chooses the relevant rows via their
      // creation timestamps while the previous scenario exercises ID fallback.
      await page.route('**/api/roles',route=>route.fulfill({json:{code:'1000',data:rows(17,i=>({id:i,
        name:i===1?'doctor':'role_'+i,created_at:i<=2?'2026-12-'+(23-i):'2026-01-01'}))}}));
      await page.route('**/api/permissions',route=>route.fulfill({json:{code:'1000',data:mkOrg('Quyền',25).map(r=>({...r,
        created_at:r.id<=2?'2026-12-'+(23-r.id):'2026-01-01'}))}}));

      await page.route('**/api/role_permissions**',async route=>{
        const r=route.request(), path=new URL(r.url()).pathname;
        if(path==='/api/role_permissions'&&r.method()==='POST'){if(holdGrant)await holdGrant;ids.add(r.postDataJSON().permissions[0]);audit.push('grant');}
        if(path==='/api/role_permissions/role/1/permission/2'&&r.method()==='DELETE'){ids.delete(2);audit.push('revoke');}
        await route.fulfill({json:{code:'1000',data:[...ids].map(n=>({permission_id:n,name:'Quyền '+n}))}});
      });
      await go('/admin/roles');await page.click('#ar-tab-assignment');
      const pane=page.locator('#ar-grant-pane'),save=pane.locator('#ar-grant-save');
      const opener=page.locator('[data-pick-role="1"]');
      await opener.click();
      await pane.locator('label:has([data-perm="2"])').click();await save.click();
      await pane.getByText('Chưa có thay đổi.').waitFor();
      const matrixCell=page.locator('.admin-role-matrix tbody tr').nth(1).locator('td').first();
      await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});
      await page.click('#ar-tab-matrix');
      assert.equal((await matrixCell.innerText()).trim(),'Đã cấp');
      await page.click('#ar-tab-assignment');await opener.click();
      await pane.locator('label:has([data-perm="2"])').click();await pane.getByText('Sẽ thu hồi').waitFor();
      await page.keyboard.press('Escape');
      const discard=page.getByRole('dialog',{name:'Bỏ thay đổi chưa lưu?'});
      await discard.getByRole('button',{name:'Tiếp tục chỉnh'}).click();
      await pane.getByText('Sẽ thu hồi').waitFor();
      assert.equal(await opener.getAttribute('aria-expanded'),'true');
      await save.click();await pane.getByText('Chưa có thay đổi.').waitFor();
      assert.deepEqual(audit,['grant','revoke']);
      await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});
      await page.click('#ar-tab-matrix');
      assert.match(await matrixCell.innerText(),/Chưa cấp/);
      // The modal cannot close while a write is in flight. A fresh read updates the matrix.
      let releaseGrant;
      holdGrant=new Promise(resolve=>releaseGrant=resolve);
      await page.click('#ar-tab-assignment');await opener.click();
      await pane.locator('label:has([data-perm="2"])').click();
      const posted=page.waitForRequest(req=>new URL(req.url()).pathname==='/api/role_permissions'&&req.method()==='POST');
      await save.click();await posted;
      assert.equal(await pane.getAttribute('aria-busy'),'true');
      await page.keyboard.press('Escape');assert(await pane.isVisible());
      releaseGrant();
      await pane.getByText('Chưa có thay đổi.').waitFor();
      await page.keyboard.press('Escape');await pane.waitFor({state:'detached'});
      await page.click('#ar-tab-matrix');
      await matrixCell.getByText('Đã cấp',{exact:true}).waitFor({state:'attached'});
      // Explicit discard keeps the saved permission and returns to the matrix cell.
      const matrixOpener=page.locator('[data-open-role="1"]');await matrixOpener.click();
      await pane.locator('label:has([data-perm="2"])').click();
      await pane.getByRole('button',{name:'Đóng hộp thoại'}).click();
      await discard.getByRole('button',{name:'Bỏ thay đổi',exact:true}).click();
      await pane.waitFor({state:'detached'});
      assert.equal(await matrixOpener.evaluate(b=>b===document.activeElement),true);
      assert.deepEqual(audit,['grant','revoke','grant']);
      await matrixCell.getByText('Đã cấp',{exact:true}).waitFor();
      await page.route('**/api/templates',async route=>{
        const r=route.request();
        if(r.method()!=='POST')return route.fallback();
        const body=r.postDataJSON();
        if(!allowAdminDraft)return route.fulfill({json:{code:'9996',message:'Exists',data:{}}});
        saved={...template,code_template:body.code_template,name:body.name,sections:[],record_type:'PHAN_LOAI',can_edit:true,versions:[{id:54,version:'1',status:'NHAP'}]};
        await route.fulfill({json:{code:'1000',data:saved}});
      });
      await go('/admin/templates');await page.click('#btn-create-tpl');const dlg=page.getByRole('dialog');
      await dlg.locator('#tc-name').fill('Mẫu quản trị');assert.equal(await dlg.locator('#tc-code').inputValue(),'MAU_QUAN_TRI');
      await dlg.locator('#tc-code').fill('ADMIN_NEW');
      await dlg.getByRole('button',{name:'Tạo bản nháp',exact:true}).click();await dlg.getByRole('alert').getByText(/đã được dùng/).waitFor();
      assert.equal(await dlg.locator('#tc-name').inputValue(),'Mẫu quản trị');allowAdminDraft=true;
      await page.route('**/api/templates/ADMIN_NEW',route=>route.fulfill({json:{code:'1000',data:saved}}));
      await dlg.getByRole('button',{name:'Tạo bản nháp',exact:true}).click();await page.getByRole('heading',{name:'Mẫu quản trị'}).waitFor();
      assert.equal(saved.code_template,'ADMIN_NEW');
      assert(await page.locator('[data-tw-act="publish"]').isDisabled());
      await page.route('**/api/templates/ADMIN_NEW/sections',async route=>{
        const {title}=route.request().postDataJSON();
        saved.sections.push({section_id:91,title,questions:[]});
        await route.fulfill({json:{code:'1000',data:{section_id:91}}});
      });
      await page.route('**/api/templates/sections/91/questions',async route=>{
        const body=route.request().postDataJSON(), questions=saved.sections[0].questions;
        const values=body.show_if_answer ? JSON.parse(body.show_if_answer) : [];
        const question={...body,id:910+questions.length,question_id:'Q_TEST_'+questions.length,options:[],
          visibility:body.parent_question_id ? {gia_tri:values} : null};
        questions.push(question);
        await route.fulfill({json:{code:'1000',data:question}});
      });
      await page.locator('[data-sec-add]').click();
      await dlg.locator('#tw-new-sec').fill('Sàng lọc triệu chứng');
      await dlg.getByRole('button',{name:'Thêm phần',exact:true}).click();
      await page.getByRole('heading',{name:'Sàng lọc triệu chứng'}).waitFor();
      await page.locator('[data-q-add]').click();
      const composer=page.locator('#qe-form');
      await composer.locator('#qe-text').fill('Có nổi ban không?');
      await composer.locator('#qe-type').selectOption('boolean');
      await page.click('#tw-tab-preview');
      await page.click('#tw-tab-structure');
      assert.equal(await composer.locator('#qe-text').inputValue(),'Có nổi ban không?');
      await composer.getByRole('button',{name:'Thêm câu hỏi',exact:true}).click();
      await page.locator('.tw-q-text',{hasText:'Có nổi ban không?'}).waitFor();
      await page.locator('[data-q-add]').click();
      await composer.locator('#qe-text').fill('Mô tả vị trí nổi ban');
      await composer.locator('#qe-type').selectOption('text');
      await composer.getByText('Cài đặt câu hỏi',{exact:true}).click();
      await composer.locator('#qe-branch-on').check();
      await composer.locator('#qe-parent').selectOption('Q_TEST_0');
      await composer.locator('#qe-v-0').check();
      await composer.getByRole('button',{name:'Thêm câu hỏi',exact:true}).click();
      await page.locator('.tw-branch',{hasText:'Có nổi ban không?'}).waitFor();
      await page.click('#tw-tab-preview');
      assert(await page.locator('[data-pv-q="Q_TEST_1"]').isHidden());
      await page.locator('[data-pv-q="Q_TEST_0"]').selectOption('true');
      await page.locator('[data-pv-q="Q_TEST_1"]').waitFor();
      await page.click('#tw-back');await page.locator('#btn-create-tpl').waitFor();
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
      await go('/staff/templates');await page.click('#studio-open-create');await page.fill('#studio-new [name=name]','Mẫu chưa lưu');await page.keyboard.press('Escape');
      await page.fill('#studio-search','no-such-template');
      await page.locator('#studio-list').getByText('Không tìm thấy mẫu phù hợp.').waitFor();
      await page.fill('#studio-search','kiem thu');await page.locator('[data-studio-open="42"]').waitFor();
      await page.keyboard.press('Escape');await page.click('#studio-open-create');assert.equal(await page.inputValue('#studio-new [name=name]'),'Mẫu chưa lưu');await page.keyboard.press('Escape');
      await page.click('[data-studio-open="42"]');
      await page.click('details:has(#studio-question-101) > summary');
      await page.fill('#studio-question-101 [name=text]','Câu sửa chưa lưu');
      await page.click('#studio-tab-settings');
      await page.fill('#studio-metadata [name=name]','Tên mới');
      await page.click('#studio-tab-structure');
      await page.click('#studio-qs-0-next');await page.click('#studio-qs-0-next');
      assert(await page.locator('#studio-question-117').count());assert(await page.locator('#studio-qs-0-next').isDisabled());
      await page.click('#studio-sections-next');await page.click('#studio-sections-next');await page.locator('[data-studio-section="9"][aria-current="true"]').waitFor();
      await page.click('#studio-sections-prev');await page.click('#studio-sections-prev');assert(await page.locator('#studio-question-117').count());
      await page.click('#studio-qs-0-prev');await page.click('#studio-qs-0-prev');
      assert(await page.locator('#studio-question-101 [name=text]').isVisible());
      assert.equal(await page.locator('#studio-question-101 [name=text]').inputValue(),'Câu sửa chưa lưu');
      await page.click('#studio-tab-settings');
      assert.equal(await page.locator('#studio-metadata [name=name]').inputValue(),'Tên mới');await end();
    }
    console.log('PASS '+width+'px: facilities, roles and permissions, native preview, template manager and Studio paging; selections and unsaved form drafts preserved.');
  }
}finally{await browser.close();await new Promise(r=>server.close(r));}
