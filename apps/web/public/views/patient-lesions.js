import {bodyZoneOptions} from './body-zones.js';
// A persistent master/detail workspace. Only the selected episode or gallery
// is replaced while loading; asynchronous responses are scoped to its host.
import {apiRequest,escapeHtml as h,formatRecordCode,formatTime,milestoneLabel,MILESTONE_LABELS,openDialog,confirmDialog,showToast,renderSkeleton,fetchAuthorizedImageBlobUrl,releaseBlobUrl,statusLabel} from '../api.js';
import {appState,clearDirtyGuard} from '../router.js';
import {icon} from '../ui-kit.js';
import {dateRangeMarkup,bindDateRange,dateInRange,dateRangeError} from '../date-range.js';
import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from '../live-search.js';
import {mountQuickInputs} from '../quick-inputs.js';
import {listPage,listPageControls,attachListPagination,openAuthImageViewer,clinicDateKey,displayDate} from './patient.js';

const eq=(a,b)=>String(a)===String(b), enc=encodeURIComponent;
const req=(path,method,body)=>apiRequest(path,{method,body});
const button=(id,label,primary=false)=>`<button type="button" class="btn ${primary?'btn-primary':'btn-outline'} btn-sm" id="${id}">${h(label)}</button>`;
const note=msg=>`<p class="empty-state">${h(msg)}</p>`;
const warn=msg=>`<p class="inline-notice notice-danger" role="alert">${h(msg)}</p>`;
const options=(values,current)=>values.map(([value,label])=>`<option value="${h(value)}" ${eq(value,current)?'selected':''}>${h(label)}</option>`).join('');
function submitDialog({title,body,save='Lưu',id,focus,opener,onMount,submit}) {
  openDialog({title,opener,initialFocus:focus,size:'lesion',
    bodyHtml:`<p data-error role="alert" class="inline-notice notice-danger" hidden></p><form class="form-stack">${body}<button hidden type="submit" tabindex="-1">Lưu</button></form>`,
    footerButtons:[{label:'Hủy',variant:'btn-outline'},{label:save,variant:'btn-primary',onClick:async dialog=>{
      const form=dialog.querySelector('form'),err=dialog.querySelector('[data-error]');
      if(!form.reportValidity())return true;
      err.hidden=true;
      try{const msg=await submit(form);if(msg&&form.isConnected){err.textContent=msg;err.hidden=false;return true;}}
      catch{if(form.isConnected){err.textContent='Chưa thể lưu. Hãy thử lại.';err.hidden=false;}return true;}
    }}],
    onMount:dialog=>{const form=dialog.querySelector('form'),saveButton=dialog.querySelector('[data-dlg-btn="1"]');if(id)saveButton.id=id;
      form.onsubmit=event=>{event.preventDefault();saveButton.click();};onMount?.(form);}
  });
}
function connectFilters(box,{prefix,range,setRange,keyword,setKeyword,render,pending}) {
  const results=box.querySelector('#'+prefix+'-results');
  const live=createLiveSearch({delay:140,pending:()=>{pending?.();results.innerHTML=searchSpinner();results.setAttribute('aria-busy','true');},
    run:()=>{if(box.isConnected){results.removeAttribute('aria-busy');render();}}});
  const error=()=>dateRangeError(range());
  bindDateRange(box,prefix,(r,msg)=>{setRange(r);if(msg){live.cancel();pending?.();results.innerHTML=warn(msg);results.removeAttribute('aria-busy');}else void live.schedule();});
  if(keyword)bindSearchInput(box.querySelector(keyword),term=>{setKeyword(term);if(!error())void live.schedule();});
}
export async function renderPatientLesionsView(root) {
  clearDirtyGuard();const owner=appState.user,cache=appState.viewCache.lesions;
  root.innerHTML='<section class="ps-lesion-workbench"><header class="page-header"><div><span class="ps-kicker">Theo dõi triệu chứng</span><h1 class="page-title">Theo dõi tổn thương</h1><p class="page-subtitle">Chọn một đợt để xem vị trí và ảnh tổn thương ngay trên trang này.</p></div><div data-actions></div></header><div data-content></div></section>';
  const shell=root.firstElementChild, content=shell.querySelector('[data-content]'), alive=()=>shell.isConnected&&owner===appState.user;
  let records=[],episodes=[],episodeKey='',locationKey='',episodeVersion=0,photoVersion=0,episodePage=cache.episodePage||1,
    locationPage=1,photoPage=1,epKeyword='',epRange=cache.episodeRange||{},locKeyword='',locRange={},photoRange={},selected=null,locations=[],photos=[];
  let list,detail,locBox,gallery;
  const previews=new Set();
  const releasePreviews=()=>{for(const url of previews)releaseBlobUrl(url);previews.clear();};
  const canWrite=id=>records.some(r=>eq(r.medical_record_id,id)&&!['completed','cancelled'].includes(r.status));
  const writeRecords=()=>records.filter(r=>canWrite(r.medical_record_id));
  const showError=(target,msg,retry)=>{target.innerHTML=warn(msg)+(retry?button('les-retry','Thử lại'):'');if(retry)target.querySelector('button').onclick=retry;};
  const act=(scope,id,fn)=>{const b=scope.querySelector('#'+id);if(b)b.onclick=ev=>fn(ev.currentTarget);};
  const episodeForm=(opener,e=null)=>submitDialog({title:e?'Sửa đợt tổn thương':'Thêm ghi nhận',opener,focus:'#ep-name',id:'btn-add-ep',save:'Lưu ghi nhận',
    body:`${e?'':`<div class="field"><label for="ep-rec">Hồ sơ liên quan *</label><select id="ep-rec" required>${options(writeRecords().map(r=>[r.medical_record_id,formatRecordCode(r.medical_record_id)+' · '+statusLabel(r.status)]))}</select></div>`}
      <div class="field"><label for="ep-name">Tên đợt *</label><input required id="ep-name" maxlength="100" value="${h(e?.name)}"></div>
      ${e?'':`<div class="field"><label for="ep-date">Ngày xuất hiện</label><input id="ep-date" type="date" max="${clinicDateKey()}"></div>`}
      <div class="field"><label for="ep-desc">Ghi chú</label><textarea id="ep-desc" maxlength="1000" rows="3">${h(e?.description)}</textarea></div>`,
    submit:async f=>{const name=f.querySelector('#ep-name').value.trim();if(!name)return 'Nhập tên đợt tổn thương.';
      const date=f.querySelector('#ep-date')?.value;
      const body={name,description:f.querySelector('#ep-desc').value.trim()||null};
      if(!e){body.medical_record_id=Number(f.querySelector('#ep-rec').value);if(date)body.occurred_at=date+' 00:00:00';}
      const res=await req('/api/lesion-episodes'+(e?'/'+enc(e.episode_id):''),e?'PATCH':'POST',body);
      if(!res.ok)return res.message;if(!alive())return;
      const saved={...e,...body,...res.data};if(e)episodes=episodes.map(x=>eq(x.episode_id,e.episode_id)?saved:x);else episodes.unshift(saved);
      if(!e){epKeyword='';epRange={};cache.episodeRange={};episodePage=1;drawListFilters();}
      episodeKey=String(saved.episode_id);paintEpisodes();await openEpisode(episodeKey);showToast('Đã lưu ghi nhận','success');
    }});
  async function deleteEpisode(opener,e){
    if(!await confirmDialog({title:'Xóa đợt tổn thương?',message:'Các vị trí cơ thể và mục ảnh trong đợt này sẽ bị gỡ khỏi dòng thời gian.',confirmLabel:'Xóa đợt',danger:true,opener}))return;
    const res=await req('/api/lesion-episodes/'+enc(e.episode_id),'DELETE');if(!alive())return;
    if(!res.ok)return showToast(res.message,'error');episodes=episodes.filter(x=>!eq(x.episode_id,e.episode_id));episodeKey='';resetDetail();paintEpisodes();showToast('Đã xóa đợt','success');
  }
  function resetDetail(){releasePreviews();episodeVersion++;photoVersion++;episodeKey='';locationKey='';selected=null;detail.innerHTML=note('Chọn một đợt để xem chi tiết.');}
  const init=async()=>{
    content.innerHTML=renderSkeleton('Đang tải theo dõi tổn thương…');
    const [ep,rec]=await Promise.all([apiRequest('/api/lesion-episodes/my'),apiRequest('/api/medical_records/patients/'+enc(owner.id))]);if(!alive())return;
    if(!ep.ok||!rec.ok){showError(content,(!ep.ok?ep:rec).message,init);return;}
    episodes=Array.isArray(ep.data)?ep.data:[];records=(Array.isArray(rec.data)?rec.data:[]).filter(r=>!appState.nativeSchema||r.record_type==='MAN');
    const actions=shell.querySelector('[data-actions]');actions.innerHTML=writeRecords().length?button('btn-open-add-ep','Thêm ghi nhận',true):'';
    act(actions,'btn-open-add-ep',b=>episodeForm(b));content.innerHTML=`${writeRecords().length?'':note('Bạn có thể xem lịch sử. Muốn thêm ghi nhận, cần có hồ sơ đang mở đủ điều kiện.')}
    <div class="lesion-workspace"><section class="card" data-list aria-label="Danh sách đợt"></section><section class="card" id="lesion-episode-detail" aria-label="Chi tiết tổn thương"></section></div>`;
    list=content.querySelector('[data-list]');detail=content.querySelector('#lesion-episode-detail');drawListFilters();resetDetail();paintEpisodes();
  };
  function drawListFilters(){
    list.innerHTML=`<h2 class="card-title">Các đợt tổn thương</h2><div class="field"><label for="les-episode-keyword">Tìm tên đợt, mô tả hoặc mã hồ sơ</label><input type="search" id="les-episode-keyword" value="${h(epKeyword)}" maxlength="100"></div>
      ${dateRangeMarkup('les-episode',epRange,'Ngày tạo đợt')}<div id="les-episode-results"></div>`;
    connectFilters(list,{prefix:'les-episode',range:()=>epRange,setRange:r=>{cache.episodeRange=epRange=r;episodePage=1;},keyword:'#les-episode-keyword',setKeyword:v=>{epKeyword=v;episodePage=1;},render:paintEpisodes,pending:resetDetail});
  }
  function paintEpisodes(){
    const filtered=episodes.filter(e=>dateInRange(e.created_at,epRange)&&matchesSearch(epKeyword,e.name,e.description,formatRecordCode(e.medical_record_id))),page=listPage(filtered,episodePage,8);cache.episodePage=episodePage=page.current;
    const box=list.querySelector('#les-episode-results');box.innerHTML=(page.items.length?`<div class="card-list">${page.items.map(e=>`<button type="button" data-preview-episode="${h(e.episode_id)}" class="lesion-list-item" aria-pressed="${eq(e.episode_id,episodeKey)}" aria-controls="lesion-episode-detail"><span class="ps-lesion-icon">${icon('photos')}</span><strong>${h(e.name)}</strong><small>${h(formatRecordCode(e.medical_record_id))} · ${h(displayDate(String(e.occurred_at||e.created_at||'').slice(0,10)))}</small></button>`).join('')}</div>`:note('Không có đợt tổn thương phù hợp.'))+listPageControls(page,'les-page','Phân trang đợt tổn thương');
    for(const b of box.querySelectorAll('[data-preview-episode]'))b.onclick=()=>openEpisode(b.dataset.previewEpisode);
    attachListPagination(box,'les-page',d=>{episodePage+=d;},()=>{resetDetail();paintEpisodes();});
    if(!page.items.length){resetDetail();return;}
    if(!page.items.some(e=>eq(e.episode_id,episodeKey)))void openEpisode(page.items[0].episode_id);
  }
  async function openEpisode(id){
    releasePreviews();const ticket=++episodeVersion;photoVersion++;episodeKey=String(id);locationKey='';locKeyword='';locRange={};locationPage=1;selected=null;
    for(const b of list.querySelectorAll('[data-preview-episode]'))b.setAttribute('aria-pressed',String(eq(b.dataset.previewEpisode,id)));
    detail.innerHTML=searchSpinner('Đang tải chi tiết đợt…'); detail.setAttribute('aria-busy','true');
    const ep=await apiRequest('/api/lesion-episodes/'+enc(id));
    if(!alive()||ticket!==episodeVersion)return;
    // Native detail already includes the locations. Older snapshots can omit them.
    const ls=ep.ok&&!Array.isArray(ep.data?.locations)
      ?await apiRequest('/api/lesion-locations/episode/'+enc(id)):{ok:ep.ok,data:ep.data?.locations,message:ep.message};
    if(!alive()||ticket!==episodeVersion)return;detail.removeAttribute('aria-busy');
    if(!ep.ok||!ls.ok){showError(detail,(!ep.ok?ep:ls).message,()=>openEpisode(id));return;}
    selected=ep.data?.episode_id?ep.data:episodes.find(e=>eq(e.episode_id,id));if(!selected){resetDetail();return;}
    locations=Array.isArray(ls.data)?ls.data:[]; const e=selected,write=canWrite(e.medical_record_id);
    detail.innerHTML=`<header><span class="ps-kicker">Chi tiết tổn thương · ${h(formatRecordCode(e.medical_record_id))}</span><h2 class="card-title">${h(e.name)}</h2>
      <p class="muted">${e.occurred_at?h(displayDate(String(e.occurred_at).slice(0,10)))+' · ':''}${h(e.description||'Chưa có ghi chú')}</p>
      ${write?`<div class="page-actions">${button('btn-edit-ep','Sửa đợt')}${button('btn-del-ep','Xóa đợt')}</div>`:note('Hồ sơ chỉ đọc.')}</header>
      <section class="les-section" data-locations></section><section class="les-section" data-gallery></section>`;
    act(detail,'btn-edit-ep',b=>episodeForm(b,e));act(detail,'btn-del-ep',b=>deleteEpisode(b,e));locBox=detail.querySelector('[data-locations]');gallery=detail.querySelector('[data-gallery]');drawLocations();
  }
  function drawLocations(){
    locBox.innerHTML=`<div class="card-header"><h3 class="card-title">Vị trí cơ thể</h3>${canWrite(selected.medical_record_id)?button('open-add-loc','Thêm vị trí',true):''}</div>
      <div class="field"><label for="les-location-keyword">Tìm vùng cơ thể hoặc mô tả</label><input type="search" id="les-location-keyword" value="${h(locKeyword)}"></div>
      ${dateRangeMarkup('les-location',locRange,'Ngày thêm vị trí')}<div id="les-location-results"></div>`;
    act(locBox,'open-add-loc',b=>locationForm(b));connectFilters(locBox,{prefix:'les-location',range:()=>locRange,setRange:r=>{locRange=r;locationPage=1;},keyword:'#les-location-keyword',setKeyword:v=>{locKeyword=v;locationPage=1;},render:paintLocations,pending:clearGallery});paintLocations();
  }
  function clearGallery(){releasePreviews();photoVersion++;locationKey='';gallery.replaceChildren();}
  function paintLocations(){
    const page=listPage(locations.filter(l=>dateInRange(l.created_at,locRange)&&matchesSearch(locKeyword,l.body_part,l.description)),locationPage,8);locationPage=page.current;
    const box=locBox.querySelector('#les-location-results');box.innerHTML=(page.items.length?`<div class="ps-status-tabs lesion-regions">${page.items.map(l=>`<button type="button" data-open-loc="${h(l.lesion_location_id)}" aria-pressed="${eq(locationKey,l.lesion_location_id)}">${h(l.body_part)}</button>`).join('')}</div>`:note('Không có vị trí phù hợp.'))+listPageControls(page,'pt-lesion-locations','Phân trang vị trí');
    for(const b of box.querySelectorAll('[data-open-loc]'))b.onclick=()=>openGallery(b.dataset.openLoc,true);
    attachListPagination(box,'pt-lesion-locations',d=>{locationPage+=d;},()=>{clearGallery();paintLocations();});
    if(!page.items.some(l=>eq(l.lesion_location_id,locationKey)))clearGallery();
  }
  function locationForm(opener,loc=null){
    const ep=episodeKey;
    submitDialog({title:loc?'Sửa vị trí tổn thương':'Thêm vị trí cơ thể',opener,id:'btn-add-loc',focus:'#loc-part',save:'Lưu vị trí',
      body:`<div class="field"><label for="loc-part">Vùng cơ thể *</label><select required id="loc-part">${bodyZoneOptions(loc?.body_part)}</select></div>${appState.nativeSchema?'':`<div class="field"><label for="loc-desc">Ghi chú</label><input id="loc-desc" value="${h(loc?.description)}" maxlength="255"></div>`}`,
      submit:async f=>{const body={body_part:f.querySelector('#loc-part').value};if(!loc)body.episode_id=Number(ep);
        if(!appState.nativeSchema)body.description=f.querySelector('#loc-desc').value.trim()||null;
        const r=await req('/api/lesion-locations'+(loc?'/'+enc(loc.lesion_location_id):''),loc?'PATCH':'POST',body);if(!r.ok)return r.message;
        if(!alive()||!eq(ep,episodeKey))return;const saved={...loc,...body,...r.data};
        if(loc)locations=locations.map(x=>eq(x.lesion_location_id,loc.lesion_location_id)?saved:x);
        else {locations.unshift(saved);locKeyword='';locRange={};locationPage=1;}
        drawLocations();await openGallery(saved.lesion_location_id,true);showToast('Đã lưu vị trí cơ thể','success');
      }});
  }
  async function openGallery(id,reset=false){
    const eid=episodeKey, ticket=++photoVersion;
    const loc=locations.find(l=>eq(l.lesion_location_id,id));if(!loc)return;
    releasePreviews();locationKey=String(id);if(reset){photoRange={};photoPage=1;}
    for(const b of locBox.querySelectorAll('[data-open-loc]'))b.setAttribute('aria-pressed',String(eq(b.dataset.openLoc,id)));
    gallery.innerHTML=searchSpinner('Đang tải ảnh tổn thương…');
    const r=await apiRequest('/api/lesion-photos/location/'+enc(id));
    if(!alive()||ticket!==photoVersion||!eq(eid,episodeKey))return;
    if(!r.ok){showError(gallery,r.message,()=>openGallery(id));return;}
    photos=Array.isArray(r.data)?r.data:[];
    const write=canWrite(selected.medical_record_id);
    gallery.innerHTML=`<div class="card-header"><div><span class="ps-kicker">Ảnh tổn thương</span><h3 class="card-title">${h(loc.body_part)}</h3></div>${write?button('open-add-photo','Thêm ảnh',true):''}</div>
      ${loc.description?`<p>${h(loc.description)}</p>`:''}${write?`<div class="page-actions">${button('btn-edit-loc','Sửa vị trí')}${button('btn-del-loc','Xóa vị trí')}</div>`:''}
      ${dateRangeMarkup('les-photo',photoRange,'Ngày chụp')}<div id="les-photo-results"></div>`;
    act(gallery,'open-add-photo',b=>photoForm(b,selected,loc));
    act(gallery,'btn-edit-loc',b=>locationForm(b,loc));
    act(gallery,'btn-del-loc',async b=>{
      if(!await confirmDialog({title:'Xóa vị trí tổn thương?',message:'Các mục ảnh tại vị trí này sẽ bị gỡ khỏi dòng thời gian.',confirmLabel:'Xóa vị trí',danger:true,opener:b}))return;
      const r=await req('/api/lesion-locations/'+enc(id),'DELETE');if(!alive()||!eq(eid,episodeKey))return;if(!r.ok)return showToast(r.message,'error');
      locations=locations.filter(l=>!eq(l.lesion_location_id,id));clearGallery();paintLocations();showToast('Đã xóa vị trí','success');
    });
    const entry=gallery.querySelector('#les-photo-results');
    function paintPhotos(){
      releasePreviews();
      const filtered=photos.filter(p=>dateInRange(p.taken_at,photoRange)),page=listPage(filtered,photoPage,6);photoPage=page.current;
      entry.innerHTML=`<p class="muted">${filtered.length} ảnh</p>`+(page.items.length?`<div class="image-grid lesion-photo-grid" id="lesion-photo-grid">${page.items.map(p=>`<article class="image-tile">
        <button type="button" class="image-thumb-btn" data-lp-view="${h(p.attachment_id)}" aria-label="Mở ảnh ${h(milestoneLabel(p.milestone))}"><img data-auth-img="${h(p.attachment_id)}" alt="${h(milestoneLabel(p.milestone))}" /></button>
        <div class="image-tile-body"><strong>${h(milestoneLabel(p.milestone))}</strong><small>${h(formatTime(p.taken_at))}</small>${write?`<div class="page-actions"><button class="btn btn-outline btn-sm" data-lp-edit="${h(p.photo_id)}">Đổi mốc</button><button class="btn btn-danger-soft btn-sm" data-lp-del="${h(p.photo_id)}">Gỡ ảnh</button></div>`:''}</div></article>`).join('')}</div>`:note('Chưa có ảnh trong khoảng đang xem.'))+listPageControls(page,'pt-lesion-photos','Phân trang ảnh tổn thương');
      attachListPagination(entry,'pt-lesion-photos',d=>{photoPage+=d;},paintPhotos);
      for(const img of entry.querySelectorAll('img[data-auth-img]')){
        const attachment=img.dataset.authImg;
        void fetchAuthorizedImageBlobUrl(attachment).then(url=>{if(img.isConnected){previews.add(url);img.src=url;}else releaseBlobUrl(url);}).catch(()=>{if(img.isConnected)img.alt='Không tải được ảnh';});
      }
      for(const b of entry.querySelectorAll('[data-lp-view]'))b.onclick=()=>openAuthImageViewer(b.dataset.lpView,b.querySelector('img').alt,b);
      for(const b of entry.querySelectorAll('[data-lp-edit]'))b.onclick=()=>{const p=photos.find(x=>eq(x.photo_id,b.dataset.lpEdit));if(!p)return;
        submitDialog({title:'Đổi mốc ảnh',opener:b,focus:'#ms-sel',body:`<div class="field"><label for="ms-sel">Mốc tiến triển</label><select id="ms-sel">${options(Object.entries(MILESTONE_LABELS),p.milestone)}</select></div>`,
          submit:async form=>{const milestone=form.querySelector('select').value,r=await req('/api/lesion-photos/'+enc(p.photo_id)+'/milestone','PATCH',{milestone});if(!r.ok)return r.message;if(!entry.isConnected)return;p.milestone=milestone;paintPhotos();showToast('Đã đổi mốc','success');}});
      };
      for(const b of entry.querySelectorAll('[data-lp-del]'))b.onclick=async()=>{
        const id=b.dataset.lpDel;if(!await confirmDialog({title:'Gỡ ảnh khỏi dòng thời gian?',message:'Tệp gốc trong thư viện vẫn được giữ.',danger:true,confirmLabel:'Gỡ ảnh',opener:b}))return;
        const r=await req('/api/lesion-photos/'+enc(id),'DELETE');if(!entry.isConnected)return;if(!r.ok)return showToast(r.message,'error');
        photos=photos.filter(p=>!eq(p.photo_id,id));paintPhotos();showToast('Đã gỡ ảnh','success');
      };
    }
    connectFilters(gallery,{prefix:'les-photo',range:()=>photoRange,setRange:r=>{photoRange=r;photoPage=1;},pending:releasePreviews,render:paintPhotos});paintPhotos();
  }
  function photoForm(opener,ep,loc){
    const eid=ep.episode_id,lid=loc.lesion_location_id,record=ep.medical_record_id;
    let uploaded=null, uploadedFile=null;
    // Link with the existing two API steps. Keep the returned attachment when linking
    // fails so a retry does not upload the same photo a second time.
    submitDialog({title:'Thêm ảnh tổn thương',opener,id:'btn-save-lp',focus:'#lp-file',save:'Lưu ảnh',
      body:`<p class="field-help">${h(loc.body_part)} · ${h(formatRecordCode(record))}</p><div class="field"><label for="lp-file">Tải ảnh mới</label><input id="lp-file" type="file" accept="image/jpeg,image/png,image/webp"><small>JPEG, PNG hoặc WebP, tối đa 10 MiB.</small></div>
        <div class="field"><label for="lp-img">Hoặc chọn ảnh đã tải lên</label><select id="lp-img" disabled><option value="">Đang tải…</option></select><small data-file-status aria-live="polite"></small></div>
        <div class="field"><label for="lp-milestone">Mốc tiến triển *</label><select required id="lp-milestone">${options(Object.entries(MILESTONE_LABELS))}</select></div><div class="field"><label for="lp-itch">Điểm ngứa (0–10, tùy chọn)</label><input id="lp-itch" type="number" min="0" max="10" step="1"></div>`,
      onMount:f=>{
        const select=f.querySelector('#lp-img'), file=f.querySelector('#lp-file'),msg=f.querySelector('[data-file-status]');
        file.onchange=()=>{uploaded=null;uploadedFile=null;if(file.files.length)select.value='';};
        select.onchange=()=>{if(select.value){file.value='';uploaded=null;uploadedFile=null;}};
        mountQuickInputs(f,'#lp-milestone,#lp-itch');
        void apiRequest('/api/image-attachments/user/'+enc(owner.id)).then(r=>{if(!f.isConnected)return;
          const eligible=r.ok&&Array.isArray(r.data)?r.data.filter(x=>!appState.nativeSchema||eq(x.medical_record_id,record)):[];
          select.innerHTML='<option value="">Chọn ảnh đã tải</option>'+options(eligible.map(x=>[x.attachment_id,x.file_name||'Ảnh '+x.attachment_id]));
          select.disabled=!eligible.length;msg.textContent=!r.ok?'Không tải được danh sách ảnh. Bạn vẫn có thể chọn tệp mới.':eligible.length?'':'Hồ sơ chưa có ảnh để chọn.';
        });
      },
      submit:async f=>{
        const file=f.querySelector('#lp-file').files[0], select=f.querySelector('#lp-img');let id=select.value;
        if(file){
          if(file.size===0||file.size>10*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))return 'Chọn ảnh JPEG, PNG hoặc WebP không rỗng, tối đa 10 MiB.';
          if(!uploaded||uploadedFile!==file){const fd=new FormData();fd.append('file',file,file.name);fd.append('media_type','image');fd.append('medical_record_id',String(record));
            const saved=await req('/api/image-attachments/upload','POST',fd);if(!saved.ok)return saved.message;
            uploaded=saved.data?.attachment_id;uploadedFile=file;
            if(!uploaded)return 'Đã gửi ảnh nhưng chưa nhận được mã tệp. Đóng rồi mở lại để kiểm tra thư viện.';}
          id=uploaded;
        }
        if(!id)return 'Chọn một ảnh mới hoặc một tệp đã tải.';
        if(!f.isConnected||!alive())return;
        const body={episode_id:Number(eid),location_id:Number(lid),attachment_id:Number(id),milestone:f.querySelector('#lp-milestone').value};
        const itch=f.querySelector('#lp-itch').value;if(itch!=='')body.itch_score=itch;
        const r=await req('/api/lesion-photos','POST',body);
        if(!r.ok)return (uploaded?'Đã tải ảnh lên nhưng chưa gắn được. ':'')+r.message;
        if(alive()&&eq(eid,episodeKey)&&eq(lid,locationKey)){await openGallery(lid,true);showToast('Đã thêm ảnh','success');}
      }});
  }
  await init();
}
