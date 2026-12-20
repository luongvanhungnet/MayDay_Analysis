// Regression of the Figma template workspace against deterministic local API fixtures.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(done=>web.listen(0,'127.0.0.1',done));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || undefined});
const sample=(id,status)=>({id,status,name:'Mẫu ' + id,code:'MAU_'+id,version:2,sections:Array.from({length:5},(_,i)=>({
  section_id:i+1,title:'Phần '+(i+1),questions:[{id:i+100,type_question:'radio',question_text:'Câu hỏi '+(i+1),options:[{option_value:'CO',option_text:'Có'}]}]
}))});
try {
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:950}}); page.setDefaultTimeout(5000);
    const errors=[],writes=[], user={user_id:3,role_id:2,full_name:'Bác sĩ thử nghiệm',phone:'0900000003',is_active:1};
    const templates=[sample(41,'DANG_DUNG'),sample(42,'NHAP')];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/api/**',async route=>{
      const req=route.request(),p=new URL(req.url()).pathname;
      assert(req.method()==='GET'||p==='/api/auth/login'||p.includes('/api/templates/studio/'));
      if(req.method()!=='GET' && p!=='/api/auth/login') writes.push(p);
      const data=p==='/api/health'?{native_schema:true}:p==='/api/auth/login'?{token:'local',refresh_token:'local-refresh',user_info:user}
        :p==='/api/profile'?user:p==='/api/templates/studio'?templates:templates.find(t=>p==='/api/templates/studio/'+t.id)||[];
      await route.fulfill({json:{code:'1000',message:'OK',data}});
    });
    await page.goto('http://127.0.0.1:'+web.address().port+'/staff/templates');
    await page.fill('#login-phone',user.phone); await page.fill('#login-password','LocalExample!123'); await page.click('#btn-login-submit');
    if(!await page.locator('#studio-open-create').isVisible())await page.click('[data-nav-path="/staff/templates"]');
    await page.click('#studio-search-open');
    await page.selectOption('#studio-search-sort','name_desc');
    await page.waitForFunction(()=>document.querySelector('.tws-catalog-row')?.dataset.studioOpen==='42');
    await page.fill('#studio-search','MAU_42');
    await page.waitForFunction(()=>document.querySelectorAll('.tws-catalog-row').length===1);
    await page.click('#studio-search-reset');
    await page.waitForFunction(()=>document.querySelectorAll('.tws-catalog-row').length===2);
    assert.equal(await page.locator('.tws-catalog-row').first().getAttribute('data-studio-open'),'41');
    assert.equal(await page.inputValue('#studio-search-sort'),'');
    await page.fill('#studio-search','MAU_41'); await page.waitForFunction(()=>document.querySelectorAll('.tws-catalog-row').length===1);
    await page.keyboard.press('Escape');await page.click('[data-studio-open="41"]');
    await page.getByRole('heading',{name:'Mẫu 41',exact:true}).waitFor();
    assert.equal(await page.locator('.tws-badge').innerText(),'Đang dùng');
    assert.equal(await page.locator('.tws-sections > section').count(),4);
    const columns=await page.locator('.tws-sections').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length);
    assert.equal(columns,width===1440?2:1);
    await page.click('#studio-sections-next'); await page.getByRole('heading',{name:'Phần 5'}).waitFor();
    await page.click('[data-studio-action="archive"]');
    let dialog=page.getByRole('dialog'); await dialog.getByText('Ngừng dùng mẫu khám?').waitFor();
    await dialog.getByText('Mẫu 41').waitFor(); await page.keyboard.press('Escape');
    await page.click('#studio-back'); await page.click('#studio-search-open');
    assert.equal(await page.inputValue('#studio-search'),'MAU_41');await page.fill('#studio-search','');
    await page.locator('[data-studio-open="42"]').waitFor();await page.keyboard.press('Escape');await page.click('[data-studio-open="42"]');
    await page.getByRole('heading',{name:'Thông tin mẫu'}).waitFor();
    await page.click('[data-studio-action="publish"]'); await dialog.getByText('Phát hành mẫu khám?').waitFor();
    await dialog.getByRole('button',{name:'Hủy',exact:true}).click();
    await page.click('[data-studio-action="delete"]'); await dialog.getByText('Xóa bản nháp?',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:'Hủy',exact:true}).click();
    assert.equal(await page.locator('[data-studio-action="delete"]').evaluate(e=>e===document.activeElement),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
    await page.close(); console.log('PASS '+width+'px: search, template identity, adaptive columns, paging, archive/publish/delete confirmation, focus return and no writes on cancel.');
  }
} finally {await browser.close();await new Promise(done=>web.close(done));}
