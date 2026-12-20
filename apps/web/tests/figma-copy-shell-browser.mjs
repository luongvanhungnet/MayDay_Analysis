// Run after node apps/web/build.mjs. Playwright can be an installed package
// or provided with PLAYWRIGHT_MODULE / CHROMIUM_EXECUTABLE_PATH.
// No production URL, credentials, patient data, or external network access.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const baseline=process.argv.includes('--baseline'); // pre-Figma baseline has no overview
const dist=fileURLToPath(new URL('../dist/',import.meta.url));
const server=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:dist});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
const roles={
  patient:{id:8,home:'/patient/records',routes:['/patient/records','/patient/tracking/uas7','/patient/tracking/lesions','/care/prescriptions','/care/labs',...(baseline?[]:['/patient/overview'])],excluded:['/staff/queue','/admin/users','/admin/overview']},
  doctor:{id:2,home:'/staff/queue',routes:['/staff/queue','/staff/patients','/staff/templates','/care/labs','/care/prescriptions'],excluded:['/admin/users','/admin/overview','/patient/overview']},
  nurse:{id:3,home:'/staff/queue',routes:['/staff/queue','/care/labs','/care/prescriptions'],excluded:['/staff/templates','/admin/users','/admin/overview','/patient/overview']},
  admin:{id:1,home:'/admin/facilities',routes:['/admin/facilities','/admin/users','/admin/roles','/admin/templates','/staff/queue',...(baseline?[]:['/admin/overview'])],excluded:['/patient/overview','/patient/tracking/uas7']}
};
const widths=process.argv.includes('--desktop-only')?[1440]:[390,820,1024,1040,1440];
const shots=process.env.MAYDAY_FIGMA_SHOTS;
if(shots)await mkdir(shots,{recursive:true});
const capture=async(page,name)=>{if(shots){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(shots,name+'.png'),animations:'disabled'});}};
let count=0, menus=0, navs=0;
const ready=page=>page.waitForFunction(()=>document.querySelector('#view-root[aria-busy="false"] h1'));
async function inside(locator, width, note){
  const b=await locator.boundingBox();
  assert(b && b.x>=-1 && b.x+b.width<=width+1 && b.width>20 && b.height>15,note+' outside viewport: '+JSON.stringify(b));
}
async function test(role,{id,home,routes,excluded},width){
  const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  const errors=[],writes=[],external=[];
  // Exercise independently failing reads as well as empty and partially recorded weeks.
  const failWeek=role==='patient'&&width===820, failRecords=role==='patient'&&width===1024;
  const partial=role==='patient'&&width===1040;
  const demo=width===1440;
  const mockNames=['An Minh (mô phỏng)','Ngọc Mai (mô phỏng)','Hải Nam (mô phỏng)'];
  const records=mockNames.map((name,i)=>({medical_record_id:100+i,patient_id:42+i,patient_name:name,patient_year_of_birth:1993+i,patient_gender:i===1?'female':'male',status:['pending','in_progress','completed'][i],record_type:'CAP',visit_number:1,created_at:'2026-12-18T09:00:00+07:00',updated_at:'2026-12-18T10:00:00+07:00',template_id:'MAU_DA_LIEU',template_name:'Phiếu khám da liễu'}));
  const accounts=mockNames.map((name,i)=>({user_id:42+i,full_name:name,role_id:[8,3,2][i],is_active:1,phone:'090000000'+i}));
  page.on('pageerror',err=>errors.push(err.message));
  const actor={user_id:42,role_id:id,role_key:role,full_name:({patient:'Minh An',doctor:'Bác sĩ An',nurse:'Điều dưỡng An',admin:'Quản trị An'})[role],phone:'0900000042',is_active:1};
  await page.route('**/*',r=>{
    const u=new URL(r.request().url()),p=u.pathname,m=r.request().method();
    if(u.origin!==origin){external.push(u.host);return r.abort();}
    if(!p.startsWith('/api/'))return r.continue();
    if(m!=='GET'&&p!=='/api/auth/login')writes.push(m+' '+p);
    const activePath=new URL(page.url()).pathname,onOverview=activePath==='/patient/overview';
    if(activePath==='/admin/overview'&&p==='/api/admin/overview'){
      if(width===1024)return r.fulfill({status:503,json:{code:'9999'}});
      const empty=width===390, n=(v)=>empty?0:v;
      const months=Array.from({length:12},(_,i)=>({month:'2026-'+String(i+1).padStart(2,'0'),encounters:n(i===11?5:0),new_accounts:n(i===11?3:0)}));
      const days=Array.from({length:30},(_,i)=>({day:'2026-12-'+String(i+1).padStart(2,'0'),entries:n(i===29?2:0),avg_score:empty||i!==29?null:3}));
      return r.fulfill({json:{code:'1000',data:{generated_at:'2026-12-21T00:00:00.000Z',
        totals:{accounts:n(33),active_accounts:n(31),new_accounts_month:n(3),new_accounts_prev_month:0,encounters_month:n(5),encounters_prev_month:0,
          prescriptions_30d:n(2),lesion_episodes_30d:n(1),attachments:n(4),branches:n(2),departments:n(1),rooms:n(3),open_records:n(4),pending_records:n(1),
          records:n(6),uas7_entries_30d:n(2),uas7_active_days_30d:n(1),uas7_avg_score_30d:empty?null:3},
        accounts_by_role:empty?[]:[{role_id:4,role_key:'benh_nhan',role_name:'Bệnh nhân',total:30,active:29},{role_id:1,role_key:'admin',role_name:'Quản trị viên',total:3,active:2}],
        records_by_kind_status:empty?[]:[{kind:'MAN',status:'pending',total:1},{kind:'MAN',status:'in_progress',total:3},{kind:'CAP',status:'completed',total:2}],
        monthly:months,uas7_daily:days,branches:empty?[]:[{id:1,name:'Cơ sở <b>chính</b>',is_active:true,departments:1,rooms:3,staff:5,encounters_30d:5}],
        templates_by_kind_status:empty?[]:[{kind:'BENH_AN',status:'DANG_DUNG',total:7}],lab_orders_by_status:[]}}});
    }
    if(onOverview&&((failWeek&&p==='/api/uas7-scores/week/42')||(failRecords&&p==='/api/medical_records/patients/42')))
      return r.fulfill({status:503,json:{code:'9999',message:'Fixture failure'}});
    const weekStart=u.searchParams.get('start_date');
    const scores=onOverview&&weekStart?(partial?[0]:demo?[1,2,0,1]:[]):[];
    const items=scores.map((score,i)=>({score_date:new Date(Date.parse(weekStart+'T00:00:00Z')+i*86400000).toISOString().slice(0,10),iss7:String(score),hss7:'0',daily_score:String(score)}));
    const data=p.startsWith('/api/uas7-scores/week/')?{patient_id:'42',week_score:String(scores.reduce((a,b)=>a+b,0)),completed_days:String(items.length),items}:
      p==='/api/health'?{native_schema:true}:
      p==='/api/auth/login'?{token:'qa-access',refresh_token:'qa-refresh',user_info:actor}:
      p==='/api/profile'?actor:
      p==='/api/medical_records/all'?{items:demo?records:[],page:1,total:demo?records.length:0,limit:6}:
      p==='/api/medical_records/patients/42'&&demo?[records[0]]:
      p==='/api/admin/users'&&demo?accounts:
      /^\/api\/admin\/users\/\d+$/.test(p)&&demo?accounts.find(a=>a.user_id===Number(p.split('/').pop()))||{}:
      p==='/api/notifications/unread-count'?{count:0}:
      p==='/api/roles'?Object.entries(roles).map(([role,{id}])=>({id,name:role})):
      [];
    return r.fulfill({json:{code:'1000',data,...(p==='/api/admin/users'?{total:data.length}:{})}});
  });
  try{
    await page.goto(origin+'/login');
    if(demo&&role==='patient'){await ready(page);await capture(page,'01-login-desktop');}
    await page.fill('#login-phone',actor.phone);
    await page.fill('#login-password','QaTest@2026');
    await page.click('#btn-login-submit');
    await page.waitForURL('**'+home);
    await ready(page);
    for(const path of excluded)assert.equal(await page.locator('[data-nav-path="'+path+'"]').count(),0,role+' nav exposes '+path);
    for(const path of routes){
      const button=page.locator('#nav-links [data-nav-path="'+path+'"]');
      assert.equal(await button.count(),1,role+' nav missing/duplicated: '+path);
      if(!await button.isVisible()){
        const toggle=page.locator('button[aria-controls="nav-links"],button[aria-controls="workspace-navigation"],#btn-sidebar-toggle').filter({visible:true}).first();
        assert(await toggle.count(),role+' missing navigation trigger at '+width);
        await toggle.click();
      }
      await button.click();
      await page.waitForURL('**'+path);await ready(page);
      const title=(await page.locator('#view-root h1').first().innerText()).trim();
      assert(title&&!/Không có quyền truy cập|Không tải được trang này|Không tìm thấy trang/.test(title),role+' '+path+' '+title);
      assert.equal(await button.getAttribute('aria-current'),'page',role+' '+path+' nav not marked active');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,role+' '+path+' horizontal overflow at '+width);
      if(!baseline&&path==='/patient/overview'){
        const dashboard=page.locator('.ps-dashboard');
        await dashboard.waitFor();
        const week=dashboard.locator('.ps-week'), records=dashboard.locator('.ps-recent');
        const weekText=await week.innerText(), recText=await records.innerText();
        if(failWeek)assert.match(weekText,/chưa tải được/i,'failed week presented as empty');
        else{
          assert.equal(await dashboard.locator('.ps-week-day').count(),7,'calendar needs seven actual dates');
          if(demo)assert.match(weekText,/4\s*\/\s*7/i);
          else if(!partial)assert.match(weekText,/0\s*\/\s*7|chưa có điểm/i,'empty week presented as a real score');
          else {assert.match(weekText,/1\s*\/\s*7/i,'actual zero-day entry counted as missing');assert.doesNotMatch(weekText,/0\s*\/\s*42/,'partial week presented as completed');}
        }
        if(failRecords)assert.match(recText,/chưa tải được/i,'failed record list presented as empty');
        else if(demo)assert.equal(await dashboard.locator('[data-ps-record]').count(),1,'recent exam missing');
        else assert.match(recText,/chưa có hồ sơ/i,'expected empty record list');
      }
      if(!baseline&&path==='/admin/overview'){
        const body=page.locator('[data-overview-body]');
        await page.waitForFunction(()=>document.querySelector('[data-overview-body]')?.getAttribute('aria-busy')==='false');
        assert.equal(await page.getByRole('heading',{name:'Truy cập nhanh',exact:true}).count(),0);
        if(width===1024)assert.match(await body.innerText(),/Không tải được số liệu/,'failed overview presented as data');
        else{
          assert.equal(await page.locator('[data-kpi="accounts"] p').innerText(),width===390?'0':'31','active account KPI');
          assert.equal(await page.locator('.ov-chart svg').count(),width===390?0:2,'charts drawn only when there is data');
          if(width!==390)assert.equal(await page.locator('.ov-branch-table th[scope="row"] b').count(),0,'branch name must be escaped');
        }
      }
      if(demo){
        if(path==='/admin/overview')await capture(page,'05-admin-overview-desktop');
        if(path==='/patient/overview')await capture(page,'02-patient-overview-desktop');
        if(role==='doctor'&&path==='/staff/queue')await capture(page,'03-staff-queue-desktop');
        if(role==='admin'&&path==='/admin/users'&&shots){
          await page.locator('[data-select-user="44"]').click();
          await page.locator('#btn-edit-user').waitFor();
          await capture(page,'04-admin-users-desktop');
        }
      }
      if(!baseline&&path==='/admin/users'){
        const searchFold=page.locator('#u-filter-toggle');
        assert(await page.locator('#u-filter-pop').isHidden());
        assert(await page.locator('#u-keyword').isVisible());
        await searchFold.click();
        const select=page.locator('#u-filter-role');
        await select.scrollIntoViewIfNeeded();
        const unobstructed=await select.evaluate(el=>{
          const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
          return (hit===el||el.contains(hit))&&r.width>=65;
        });
        assert(unobstructed,'Role dropdown covered by adjacent account-search button');
        await searchFold.click();
      }
      if(!baseline){
        const layout=await page.locator('#nav-links').evaluate(nav=>{
          const header=nav.closest('#app-header'), hdr=header?.getBoundingClientRect(), rect=nav.getBoundingClientRect();
          const shell=document.querySelector('.shell-body');
          return { direction:getComputedStyle(nav).flexDirection,
            inHeader:nav.parentElement===header && rect.top>=hdr.top && rect.bottom<=hdr.bottom+1,
            fullWidth:Math.abs(hdr.x)<1 && Math.abs(hdr.width-innerWidth)<2 && Math.abs(shell.getBoundingClientRect().x)<1,
            rail:!!document.querySelector('.workspace-navigation,.admin-sidebar-brand') };
        });
        assert.deepEqual(layout,{direction:'row',inHeader:true,fullWidth:true,rail:false},role+' '+path+' common header at '+width);
      }
      navs++;
    }
    for(const [trigger,popup] of [['#btn-header-notifications','#md-notification-popup'],['#btn-header-profile','#md-account-popup']]){
      const btn=page.locator(trigger), panel=page.locator(popup);
      await inside(btn,width,role+' '+trigger);
      await btn.focus();await page.keyboard.press('Enter');
      await panel.waitFor(); assert.equal(await btn.getAttribute('aria-expanded'),'true');
      await inside(panel,width,role+' '+popup);
      // Covers visible bounding boxes occluded by fixed bars/side rails, not just CSS display.
      const tested=await panel.evaluate(el=>{
        const r=el.getBoundingClientRect();
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+Math.min(15,r.height/2));
        return !!hit&&el.contains(hit);
      });assert(tested,role+' '+popup+' intercepted or clipped at '+width);
      await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
      assert.equal(await btn.evaluate(el=>el===document.activeElement),true,'Escape lost trigger focus');
      assert.equal(await btn.getAttribute('aria-expanded'),'false');menus++;
    }
    if(!baseline&&width===1440){
      // Auth lives in memory: navigate via the SPA router, not page.goto/relogin.
      const url=await page.evaluate(()=>performance.getEntriesByType('resource').map(r=>r.name).find(x=>/\/router\.js(?:\?|$)/.test(x)));
      assert(url);
      for(const path of ['/admin/overview','/patient/overview'].filter(path=>excluded.includes(path))){
        await page.evaluate(async({url,path})=>(await import(url)).navigate(path),{url,path});
        await ready(page);assert.match(await page.locator('#view-root h1').first().innerText(),/Không có quyền truy cập/);
      }
    }
    if(!baseline&&width===1440){
      const home=role==='patient'?'/patient/overview':role==='admin'?'/admin/overview':'/staff/queue';
      const brand=page.locator('#md-home-link');
      assert.equal(await brand.getAttribute('href'),home);
      const priorToken=await page.evaluate(()=>{window.__brandNavigationMarker=1;return window.__brandNavigationMarker;});
      await brand.locator('strong').click();
      await page.waitForURL('**'+home);await ready(page);
      assert.equal(await page.evaluate(()=>window.__brandNavigationMarker),priorToken,'Brand must not reload the document');
    }
    assert.deepEqual(errors,[],'uncaught app error');assert.deepEqual(writes,[],'navigation wrote fixture data');
    assert.deepEqual(external,[],'attempted external network requests');count++;
  }catch(e){throw new Error(role+' '+width+'px: '+e.message,{cause:e});}finally{await page.close();}
}
try{
  for(const width of widths)for(const [role,config] of Object.entries(roles))await test(role,config,width);
  console.log('PASS '+count+' role/viewport cases ('+widths.join(', ')+'px), '+navs+' real nav clicks, '+menus+' keyboard popovers; no external requests or unexpected writes.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
