// Regression for clinic-date filters on the direct order feed for all authorized UI roles.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createWebServer} from '../server.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const web=createWebServer({apiUrl:'http://127.0.0.1:1',fixtureMode:false,staticRoot:fileURLToPath(new URL('../dist',import.meta.url))});
await new Promise(r=>web.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+web.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH,headless:true});
try{
 for(const [width,role] of process.argv.includes('--desktop-only')?[[1440,2],[1440,3],[1440,8]]:[[1440,2],[390,3],[390,8]]){
  const pg=await browser.newPage({viewport:{width,height:900},timezoneId:'America/Los_Angeles'});
  pg.setDefaultTimeout(8000);
  const actor={user_id:4,role_id:role,full_name:'Tài khoản mẫu',phone:'0900000004',is_active:1};
  const requestLog=[],errors=[];let returnOld=false;
  pg.on('pageerror',err=>errors.push(err.message));
  await pg.route('**/api/**',async rt=>{
   const u=new URL(rt.request().url()),q=u.searchParams,p=u.pathname;let data=[],code='1000';
   if(p==='/api/auth/login')data={token:'qa',refresh_token:'qa',user_info:actor};
   else if(p==='/api/profile')data=actor;
   else if(p==='/api/health')data={native_schema:true};
   else if(p==='/api/medical_records/care-orders'){
    requestLog.push(Object.fromEntries(q));
    const kind=q.get('kind'),from=q.get('date_from'),to=q.get('date_to');
    const rows=kind==='labs'?[{id:34,medical_record_id:5,patient_name:'Bệnh nhân minh họa',lab_request_id:12,test_name:'Xét nghiệm mẫu',ordered_on:'2026-12-20',result_value:null},
      {id:35,medical_record_id:5,patient_name:'Bệnh nhân minh họa',lab_request_id:12,test_name:'Ngày chưa ghi',result_value:0,unit:'g/L',reference_range:'0–2'}]:
      [{prescription_id:32,medical_record_id:5,patient_name:'Bệnh nhân minh họa',prescribed_on:'2026-12-20',doctor_name:'Bác sĩ mẫu',
        record_status:'completed',prescription_status:'DANG_DIEU_TRI',
        note:'Ghi chú minh họa',items:[{medicine_name:'Tên thuốc mẫu',dosage:'1 đơn vị',duration:'3 ngày',frequency:'Hằng ngày',instruction:'Hướng dẫn mẫu'}]},
       {prescription_id:33,medical_record_id:6,patient_name:'Bệnh nhân thử',record_status:null,prescription_status:null,items:[]}];
    const word=q.get('keyword')||'';
    const items=rows.filter(x=>{const day=x.ordered_on??x.prescribed_on;return (!from||day>=from)&&(!to||day<=to)
      && (!word||[x.test_name,x.prescription_id,...(x.items||[]).map(i=>i.medicine_name)].some(value=>String(value??'').includes(word)));});
    if(returnOld)code='9992';else data={items,total:items.length,page:+q.get('page'),limit:+q.get('limit'),has_more:false};
   }
   else if(p==='/api/medical_records/5'||p==='/api/medical_records/5/summary')
    data={medical_record_id:5,patient_id:4,patient_name:'Bệnh nhân minh họa',record_type:'CAP',status:'completed',assigned_doctor_id:4};
   else if(p==='/api/prescriptions/5') data={prescription_id:32,items:[]};
   await rt.fulfill({json:{code,message:'OK',data}}).catch(()=>{});
  });
  await pg.goto(base+'/login');await pg.fill('#login-phone',actor.phone);await pg.fill('#login-password','LocalOnly!1234');await pg.click('#btn-login-submit');
  for(const kind of ['labs','prescriptions']){
   await pg.locator('[data-nav-path="/care/'+kind+'"]').first().evaluate(el=>el.click());
   // Doctors, nurses and patients all use the split tracking view now.
   const split=true, rows=pg.locator(split?'[data-ot-select]':'.ot-order');
   await rows.nth(1).waitFor();
   assert.equal(await rows.count(),2);
   if(split){
    assert.equal(await pg.locator('#ot-payload .ot-order').count(),0);
    const listBox=await pg.locator('.ot-feed').boundingBox(),detailBox=await pg.locator('#ot-detail').boundingBox();
    if(width===1440)assert(listBox.x+listBox.width<detailBox.x&&Math.abs(listBox.y-detailBox.y)<1);
    await rows.nth(1).click();
    if(kind==='labs') {
      await pg.locator('#ot-detail').getByText('0 g/L',{exact:true}).waitFor();
      await pg.locator('#ot-detail').getByText('0–2',{exact:true}).waitFor();
    } else {
      const details=pg.locator('#ot-detail');
      await details.getByText('Toa #33',{exact:true}).waitFor();
      await details.getByText('Hồ sơ: Chưa ghi nhận',{exact:true}).waitFor();
      await details.locator('.dot-meta > div').filter({has:pg.getByText('Trạng thái toa thuốc',{exact:true})})
        .getByText('Chưa ghi nhận',{exact:true}).waitFor();
      assert.equal(await details.getByText('Đang điều trị',{exact:true}).count(),0);
      await rows.nth(0).click();
      await details.getByText('Hồ sơ: Đã hoàn tất',{exact:true}).waitFor();
      await details.locator('.dot-meta > div').filter({has:pg.getByText('Trạng thái toa thuốc',{exact:true})})
        .getByText('Đang điều trị',{exact:true}).waitFor();
      assert.equal(await rows.nth(0).locator('.badge').innerText(),'Hồ sơ: Đã hoàn tất');
      assert.equal(await rows.nth(1).locator('.badge').innerText(),'Hồ sơ: Chưa ghi nhận');
      await rows.nth(1).click();
    }
    assert.equal(await rows.nth(1).getAttribute('aria-pressed'),'true');
    assert.equal(await pg.locator('.ot-order').count(),1);
   }
   const dialog=pg.locator('#ot-order-dialog'), opener=pg.locator('#ot-order-open');
   assert(await dialog.isHidden());
   await opener.click();
   assert(await dialog.isVisible());
   assert.equal(await pg.locator('#ot-mine').count(),role===2?1:0);
   const bounds=await dialog.evaluate(el=>({outer:el.clientWidth,inner:el.scrollWidth}));
   assert(bounds.inner<=bounds.outer+1,`Filter dialog must not scroll horizontally: ${width}px (${JSON.stringify(bounds)})`);
   await pg.fill('#ot-date-from','2026-12-20');await pg.fill('#ot-date-to','2026-12-20');
   await pg.waitForFunction(selector=>document.querySelectorAll(selector).length===1,split?'[data-ot-select]':'.ot-order');
   if(split)assert.equal(await pg.locator('#ot-payload .ot-order').count(),0);
   await pg.locator('#ot-payload').getByText(/20\/12\/2026/).first().waitFor();
   await pg.fill('#ot-date-from','2026-12-21');
   await pg.locator('#ot-payload').getByText('Ngày bắt đầu không được sau ngày kết thúc.').waitFor();
   await pg.fill('#ot-date-from','');
   await rows.first().waitFor();
   assert(requestLog.some(q=>q.kind===kind&&q.date_from==='2026-12-20'&&q.date_to==='2026-12-20'&&q.page==='1'));
   await pg.click('#ot-clear-quick');
   await rows.nth(1).waitFor();
   if(split){
    await pg.fill('#ot-detail-query',kind==='labs'?'Xét nghiệm mẫu':'Tên thuốc mẫu');
    const first=pg.locator(`[data-ot-select="${kind==='labs'?'34':'32'}"]`);
    await dialog.getByRole('button',{name:'Xem danh sách'}).click();
    await dialog.waitFor({state:'hidden'});
    await first.click();
    assert.equal(await first.getAttribute('aria-pressed'),'true');
    if(kind==='labs')await pg.locator('#ot-detail').getByText('Chưa có kết quả được trả về cho mục xét nghiệm này.',{exact:true}).waitFor();
    else await pg.locator('#ot-detail').getByText('Hướng dẫn mẫu',{exact:true}).waitFor();
    await pg.getByRole('button',{name:role===8?'Mở hồ sơ khám':'Mở bệnh án',exact:true}).click();
    await pg.waitForURL(`**/records/5?tab=${kind}`);
    await pg.getByRole('button',{name:/Quay lại theo dõi/}).click();
    await pg.waitForURL(`**/care/${kind}`);
    await first.waitFor();
    assert.equal(await first.getAttribute('aria-pressed'),'true');
    assert(await dialog.isHidden());
    await opener.click();
    assert.equal(await pg.locator('#ot-detail-query').inputValue(),kind==='labs'?'Xét nghiệm mẫu':'Tên thuốc mẫu');
    await pg.locator('#ot-detail .ot-order').waitFor();
    await pg.click('#ot-clear-quick');
    await rows.nth(1).waitFor();
    await dialog.getByRole('button',{name:'Đóng bộ lọc'}).click();
    await dialog.waitFor({state:'hidden'});
    await first.click();
    if(process.env.MAYDAY_CARE_SCREENSHOTS)await pg.screenshot({path:`${process.env.MAYDAY_CARE_SCREENSHOTS}/Theo-Doi-${kind}-${width}.png`});
   }
   if(kind==='labs')await pg.locator('.ot-order').first().getByText('Chờ kết quả',{exact:true}).waitFor();
  }
  returnOld=true;
  await pg.locator('[data-nav-path="/care/labs"]').first().evaluate(el=>el.click());
  await pg.locator('#ot-payload').getByRole('alert').getByText(/Máy chủ chưa hỗ trợ danh sách/).waitFor();
  assert.equal(await pg.locator('#ot-payload .ot-order').count(),0);
  assert.deepEqual(errors,[]);await pg.close();
 }
 console.log('PASS care feed dates: desktop/mobile & authorized roles, no-date rows, ranges, pending labs, reset and incompatible old API.');
}finally{await browser.close();await new Promise(r=>web.close(r));}
