// Exercises the production SPA and its built CSS in Chromium with in-memory API fixtures.
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const dist=fileURLToPath(new URL('../dist',import.meta.url));
const manifest=JSON.parse(await readFile(join(dist,'build-manifest.json'),'utf8'));
assert(manifest.files.some(x=>x.endsWith('/workspace-theme.css')));
const router='/'+manifest.files.find(x=>x.endsWith('/router.js'));
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:dist});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined});
const base='http://127.0.0.1:'+web.address().port;
const out=process.env.MAYDAY_THEME_SHOTS;
if(out)await mkdir(out,{recursive:true});
const snap=async(page,name)=>{if(out)await page.screenshot({path:join(out,name+'.png'),animations:'disabled'})};
const lum=h=>{const v=h.match(/[a-f0-9]{2}/gi).map(n=>parseInt(n,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return v[0]*.2126+v[1]*.7152+v[2]*.0722};
const contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
const pairs=[['e0f1f2','174757'],['123f48','d5f1e9'],['143544','ffffff'],['415d6a','dbe9f5'],['153e4b','e2f2e9'],['365664','dbe9f5'],['ffffff','0d695f'],['c1e7d9','113f3e'],['e2f1ec','113f3e'],['284a59','e4f0f1'],['184f4b','dceee8']];
for(const [a,b] of pairs)assert(contrast(a,b)>=4.5,a+'/'+b);
const roles={
 patient:{role_id:8,home:'/patient/records',visits:['/patient/overview','/profile','/notifications','/care/prescriptions','/care/labs','/patient/tracking/uas7','/patient/tracking/lesions','/library']},
 doctor:{role_id:2,home:'/staff/queue',visits:['/staff/patients','/staff/templates','/records/217']},
 nurse:{role_id:3,home:'/staff/queue',visits:['/care/labs']},
 admin:{role_id:1,home:'/admin/facilities',visits:['/admin/users','/admin/roles','/admin/templates']}
};
const users=[{user_id:31,role_id:2,full_name:'Bác sĩ An (minh họa)',phone:'0900000031',is_active:1},{user_id:32,role_id:8,full_name:'Người bệnh Bình (minh họa)',phone:'0900000032',is_active:1}];
const mkRecord=(i)=>({medical_record_id:217+i,patient_id:32,status:i%3===0?'in_progress':i%3===1?'pending':'completed',patient_name:'Người bệnh Bình (minh họa)',assigned_doctor_id:31,assigned_doctor_name:'Bác sĩ An (minh họa)',visit_number:i+1,patient_year_of_birth:1996,patient_gender:'female',template_id:'MAY_DAY',created_at:'2026-12-12T03:00:00Z',updated_at:'2026-12-12T04:00:00Z',record_type:'CAP'});
const records=[0,1,2,3].map(mkRecord);
let count=0;
try {
 for (const width of [1440,390]){
  for (const [role,info] of Object.entries(roles)){
    const page=await browser.newPage({viewport:{width,height:940},reducedMotion:'no-preference'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5000);
    const actor={user_id:role==='patient'?32:role==='doctor'?31:45,role_id:info.role_id,full_name:{patient:'Người bệnh Bình (minh họa)',doctor:'Bác sĩ An (minh họa)',admin:'Quản trị thử nghiệm',nurse:'Điều dưỡng thử nghiệm'}[role],phone:'0900000045',is_active:1};
    await page.route('**/api/**',route=>{
      const u=new URL(route.request().url()),p=u.pathname;
      const data=p==='/api/health'?{native_schema:true}:p==='/api/auth/login'?{token:'qa',refresh_token:'qa-refresh',user_info:actor}:p==='/api/profile'?actor:
       p==='/api/medical_records/all'?{items:records,page:1,total:4,limit:6}:p==='/api/medical_records/patients/32'?records:
       /\/api\/medical_records\/217(?:\/summary)?$/.test(p)?records[0]:
       p==='/api/admin/users'?users:p==='/api/roles'?[{id:1,name:'admin'},{id:2,name:'doctor'},{id:3,name:'nurse'},{id:8,name:'patient'}]:
       p==='/api/branches'?[{id:2,name:'Cơ sở minh họa',address:'Địa chỉ thử nghiệm'}]:p==='/api/branches/2'?{id:2,name:'Cơ sở minh họa',address:'Địa chỉ thử nghiệm'}:[];
      return route.fulfill({json:{code:'1000',data,total:p==='/api/admin/users'?users.length:undefined}});
    });
    const go=path=>page.evaluate(async({r,path})=>(await import(r)).navigate(path),{r:router,path});
    const style=(s,key)=>page.locator(s).first().evaluate((e,k)=>getComputedStyle(e)[k],key);
    const check=async path=>{
      assert.equal(new URL(page.url()).pathname,path);
      await page.waitForFunction(()=>document.querySelector('#view-root h1')&&!/Không tải được trang này|Không có quyền truy cập/.test(document.querySelector('#view-root').textContent));
      if (['/login', '/signup', '/forgot-password'].includes(path)) {
        assert.equal(await style('.auth-panel','backgroundColor'), width > 820 ? 'rgb(17, 63, 62)' : 'rgb(255, 255, 255)');
      } else if(role!=='admin'&&['/care/prescriptions','/care/labs','/library'].includes(path)){
        // No corresponding Figma screen: keep the original page colours, not a second header.
        assert.match(await style('.app-shell','backgroundImage'),/gradient/,path);
        assert.equal(await style('#nav-links','flexDirection'),'row',path+' retained nav');
      } else {
        assert.equal(await style('.app-shell','backgroundColor'),'rgb(245, 248, 250)',path);
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,path+' overflow');
      if (!['/login','/signup','/forgot-password'].includes(path)) {
        assert.equal(await style('#app-header','backgroundColor'),'rgb(255, 255, 255)',path+' unified header surface');
        assert.equal(await page.evaluate(()=>{
          const header=document.querySelector('#app-header'), nav=document.querySelector('#nav-links');
          const head=header.getBoundingClientRect(), menu=nav.getBoundingClientRect();
          return nav.parentElement===header && getComputedStyle(nav).flexDirection==='row' &&
            Math.abs(head.left)<1 && Math.abs(head.width-innerWidth)<2 &&
            menu.y>=head.y && menu.bottom<=head.bottom+1 &&
            !document.querySelector('.workspace-navigation,.admin-sidebar-brand');
        }),true,path+' has no left sidebar');
      }
      const heading = page.locator('#view-root h1').first();
      assert(await heading.isVisible(),path+' heading is not visible');
      const hBox=await heading.boundingBox();
      assert(hBox.width>=60 && hBox.x>=-1 && hBox.x+hBox.width<=width+1,path+' heading clipped');
      count++;
    };
    await page.goto(base+'/login');await check('/login');assert.equal(await style('.auth-panel .display-type','color'),'rgb(255, 255, 255)');
    if(role==='patient'&&width===1440){await snap(page,'MayDay-Dang-Nhap-Desktop');await go('/signup');await check('/signup');await go('/forgot-password');await check('/forgot-password');await go('/login')}
    await page.fill('#login-phone',actor.phone);await page.fill('#login-password','QaTest@2026');await page.click('#btn-login-submit');
    await page.waitForURL('**'+info.home);await check(info.home);
    assert.equal(await style('#app-header','backgroundColor'),'rgb(255, 255, 255)');
    assert.equal(await style('#nav-links','flexDirection'),'row');
    const current=page.locator('#nav-links .nav-item[aria-current="page"]');assert.equal(await current.count(),1);
    const [fg,bg]=await current.evaluate(el=>[getComputedStyle(el).color,getComputedStyle(el).backgroundColor].map(rgb=>{
      const channels=rgb.match(/[0-9.]+/g)?.map(Number);
      if(!channels||channels.length!==3)throw new Error('Expected opaque active navigation colors: '+rgb);
      return channels.map(v=>v.toString(16).padStart(2,'0')).join('');
    }));
    assert(contrast(fg,bg)>=4.5,'Active nav label is too low contrast');
    if(['patient','doctor'].includes(role)&&width===1440)await snap(page,role==='patient'?'MayDay-Benh-Nhan-Desktop':'MayDay-Bac-Si-Desktop');
    for(const path of info.visits){
      await go(path);await check(path);
      if(path==='/admin/users'&&width===1440)await snap(page,'MayDay-Quan-Tri-Desktop');
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('#btn-header-notifications').click();const pop=page.locator('#md-notification-popup');await pop.waitFor();
    assert.equal(await style('#md-notification-popup','animationName'),'none');
    const box=await pop.boundingBox();assert(box.x>=-1&&box.x+box.width<=width+1);
    await page.keyboard.press('Escape');await pop.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);await page.close();
  }
 }
 console.log('PASS: '+count+' route/viewport checks; 4 roles, 1440+390 widths; 11 contrast pairs (minimum '+Math.min(...pairs.map(([a,b])=>contrast(a,b))).toFixed(2)+':1); reduced-motion popovers.')
}finally{await browser.close();await new Promise(r=>web.close(r))}
