// Exercise authorized image viewing through real record thumbnails; only local synthetic data.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(resolve=>web.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+web.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
try{
  for(const width of [1440,390]){
    const handset=width===390;
    const page=await browser.newPage({viewport:{width,height:handset?844:900},hasTouch:handset,isMobile:handset});page.setDefaultTimeout(6500);
    const user={user_id:handset?5:3,role_id:handset?8:2,phone:handset?'0900000005':'0900000003',full_name:'Tài khoản mẫu'};
    const record={medical_record_id:238,patient_id:5,assigned_doctor_id:3,status:'in_progress',record_type:'MAN',template_id:'MAU_TEST'};
    const images=[1,2,3].map(id=>({attachment_id:id,file_name:'Ảnh mẫu '+id}));
    const errors=[],network=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(base+'/'))network.push(r.url());});
    await page.addInitScript(()=>{
      window.revokedImageUrls=[];
      const revoke=URL.revokeObjectURL;
      URL.revokeObjectURL=url=>{window.revokedImageUrls.push(url);revoke.call(URL,url);};
    });
    const png=Buffer.from(await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=860;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#6080a0';ctx.fillRect(0,0,1200,860);
      ctx.fillStyle='#fff';ctx.fillRect(300,100,600,220);
      return canvas.toDataURL('image/png').split(',')[1];
    }),'base64');
    const views=new Map();
    let lateGate=null,releaseLate=null;
    await page.route('**/api/**',async route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      let data=[];
      if(path==='/api/health')data={native_schema:true};
      else if(path==='/api/auth/login')data={token:'qa-token',refresh_token:'qa-refresh',user_info:user};
      else if(path==='/api/profile')data=user;
      else if(/^\/api\/medical_records\/238(?:\/summary)?$/.test(path))data=record;
      else if(path==='/api/medical_records/238/template')data={sections:[]};
      else if(path==='/api/image-attachments/record/238')data=images;
      else if(path.startsWith('/api/image-attachments/view/')){
        const id=Number(path.split('/').at(-1));
        const count=(views.get(id)||0)+1;views.set(id,count);
        assert.equal(req.headers().authorization,'Bearer qa-token');
        if(id===2)return route.fulfill({status:403,json:{code:'1009',message:'Không có quyền tải ảnh'}});
        if(id===3&&count>1&&lateGate)await lateGate;
        return route.fulfill({contentType:'image/png',body:png});
      }
      return route.fulfill({json:{code:'1000',message:'OK',data}});
    });
    await page.goto(base+'/records/238?tab=images');
    await page.fill('#login-phone',user.phone);await page.fill('#login-password','LocalFixture123');
    await page.click('#btn-login-submit');
    const thumbnail=id=>page.locator(`[data-view-img="${id}"]`).first();
    await thumbnail(1).waitFor();await thumbnail(1).click();
    const dlg=page.getByRole('dialog'), image=page.locator('#img-viewer-box img');
    const stage=page.locator('#img-viewer-box'), slider=dlg.getByRole('slider'), read=dlg.locator('#iv-value');
    await image.waitFor();assert.equal(await image.getAttribute('alt'),'Ảnh mẫu 1');
    const imageURL=await image.getAttribute('src');assert(imageURL.startsWith('blob:'));
    const rect=await dlg.boundingBox(), view=page.viewportSize();
    for(const [name,want] of Object.entries({x:0,y:0,width:view.width,height:view.height}))
      assert.ok(Math.abs(rect[name]-want)<=1,`${name}: ${rect[name]} vs ${want}`);
    assert(await page.evaluate(()=>document.getElementById('app-shell').inert&&document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await read.innerText(),'100%');
    const plus=dlg.getByRole('button',{name:'Phóng to',exact:true});
    await plus.click();assert.equal(await read.innerText(),'125%');
    const minus=dlg.getByRole('button',{name:'Thu nhỏ',exact:true});
    await minus.click();assert.equal(await read.innerText(),'100%');
    await minus.click();assert.equal(await read.innerText(),'80%');
    await slider.focus();await slider.press('Home');assert.equal(await read.innerText(),'25%');
    await slider.press('End');assert.equal(await read.innerText(),'800%');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await dlg.getByRole('button',{name:'Vừa khung',exact:true}).click();assert.equal(await read.innerText(),'100%');
    const matrix=()=>image.evaluate(el=>{const m=new DOMMatrix(getComputedStyle(el).transform);return {x:m.m41,zoom:m.a};});
    const box=await stage.boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2;
    if(handset){
      const session=await page.context().newCDPSession(page);
      const touches=d=>[cx-d,cx+d].map((x,id)=>({x,y:cy,id}));
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touches(40)});
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touches(95)});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      assert((await matrix()).zoom>1.5,'pinch must change zoom');
      await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx,y:cy,id:0}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx+75,y:cy,id:0}]});
      await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      assert((await matrix()).x>0,'touch drag must pan a magnified image');
      await session.detach();
    }else{
      await page.mouse.move(cx,cy);await page.mouse.wheel(0,-500);
      await page.waitForFunction(()=>Number(document.getElementById('iv-zoom').value)>250);
      await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+115,cy+30,{steps:3});await page.mouse.up();
      assert((await matrix()).x>100,'mouse drag must pan a magnified image');
    }
    await stage.focus();const last=await matrix();await stage.press('ArrowRight');
    assert((await matrix()).x<last.x,'keyboard arrow must pan');
    await stage.press('0');assert.deepEqual(await matrix(),{x:0,zoom:1});
    await stage.press('Tab');assert(await dlg.locator('[data-dlg-close]').evaluate(el=>el===document.activeElement));
    await page.keyboard.press('Escape');await dlg.waitFor({state:'hidden'});
    assert(await thumbnail(1).evaluate(el=>el===document.activeElement));
    assert(await page.evaluate(url=>window.revokedImageUrls.includes(url),imageURL));
    await thumbnail(1).click();await image.waitFor();assert.equal(await read.innerText(),'100%');
    await dlg.getByRole('button',{name:'Đóng hộp thoại'}).click();
    await thumbnail(2).click();await dlg.getByRole('alert').waitFor();assert(await slider.isDisabled());
    await page.keyboard.press('Escape');assert(await thumbnail(2).evaluate(el=>el===document.activeElement));
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-view-img="3"] img')].some(i=>i.src.startsWith('blob:')));
    lateGate=new Promise(r=>releaseLate=r);
    const pending=page.waitForRequest(r=>r.url().endsWith('/api/image-attachments/view/3'));
    const before=await page.evaluate(()=>window.revokedImageUrls.length);
    await thumbnail(3).click();await pending;await page.keyboard.press('Escape');
    releaseLate();
    await page.waitForFunction(n=>window.revokedImageUrls.length>n,before);
    await dlg.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
    await page.close();
    console.log('PASS fullscreen image',width,handset?'patient touch':'doctor mouse', 'zoom/pan/reset, escape, authorized close/late cleanup');
  }
}finally{await browser.close();await new Promise(resolve=>web.close(resolve));}
