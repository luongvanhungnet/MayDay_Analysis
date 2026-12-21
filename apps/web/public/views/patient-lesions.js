import {newestCreatedRows} from '../list-order.js';
import {searchFoldButton,searchFoldPanel,bindSearchFold} from '../search-fold.js';
import {bodyZoneOptions} from './body-zones.js';
// A persistent master/detail workspace. Only the selected episode or gallery
// is replaced while loading; asynchronous responses are scoped to its host.
import {apiRequest,escapeHtml as h,formatRecordCode,formatTime,milestoneLabel,MILESTONE_LABELS,openDialog,confirmDialog,showToast,renderSkeleton,fetchAuthorizedImageBlobUrl,releaseBlobUrl,statusLabel} from '../api.js';
import {appState,clearDirtyGuard} from '../router.js';
import {icon} from '../ui-kit.js';
import {dateRangeMarkup,bindDateRange,dateInRange,dateRangeError} from '../date-range.js';
import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from '../live-search.js';
import {mountQuickInputs} from '../quick-inputs.js';
import {listPage,listPageControls,attachListPagination,openAuthImageViewer,clinicDateKey,displayDate,sortPatientRows,patientSortMarkup,resetPatientKeyword} from './patient.js';

const eq=(a,b)=>String(a)===String(b), enc=encodeURIComponent;
const req=(path,method,body)=>apiRequest(path,{method,body});
const lesionRequest=(path,method='GET',body=null)=>apiRequest(path,{method,body,signal:AbortSignal.timeout(20000)});
const safeId=value=>/^\d+$/.test(String(value??''))&&Number.isSafeInteger(Number(value))&&Number(value)>0;
const ambiguousResult=result=>result.ok||result.networkError||result.status>=500||result.code===9999||/JSON response/i.test(result.rawMessage||'');
const fileProblem=file=>file&&(file.size===0||file.size>10*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type));
const chosenDate=value=>value?value+' 00:00:00':undefined;
const createStepNames={episode:'đợt tổn thương',location:'vị trí cơ thể',attachment:'tệp ảnh',photo:'liên kết ảnh'};

// Spec: an episode records its trigger context and the medicine taken around onset; DB keeps one context value.
const CONTEXTS=['Sau ăn','Sau vận động','Sau dùng thuốc','Khi trời nóng','Khi trời lạnh','Khi căng thẳng','Chiều tối','Ban đêm'];
const TIME_UNITS=[['hour','giờ'],['day','ngày'],['week','tuần'],['month','tháng'],['minute','phút']];
const unitLabel=u=>(TIME_UNITS.find(([v])=>v===u)||[,u||''])[1];
function contextOf(row){
  let tag=row?.context_tags;
  try{const parsed=typeof tag==='string'?JSON.parse(tag):tag;tag=Array.isArray(parsed)?parsed[0]:parsed;}catch{}
  // Older rows may hold the label itself wrapped as JSON text.
  try{const inner=typeof tag==='string'&&tag.startsWith('[')?JSON.parse(tag):null;if(Array.isArray(inner))tag=inner[0];}catch{}
  if(tag==='other'||tag==='Khac')return {tag:'other',other:row?.context_other||''};
  return {tag:tag?String(tag):'',other:''};
}
function contextText(row){const c=contextOf(row);return c.tag==='other'?c.other:c.tag;}
function medicationText(row){
  if(!row?.medication_name)return '';
  return row.medication_name+(row.medication_taken_ago?` · dùng ${row.medication_taken_ago} ${unitLabel(row.medication_unit)} trước khi xuất hiện`:'');
}
function contextFields(row={}){
  const c=contextOf(row),known=!c.tag||c.tag==='other'||CONTEXTS.includes(c.tag);
  const choices=[['','Không rõ / không ghi'],...CONTEXTS.map(x=>[x,x]),...(known?[]:[[c.tag,c.tag]]),['other','Khác (ghi rõ)']];
  return `<fieldset class="les-context"><legend>Hoàn cảnh và thuốc liên quan (tùy chọn)</legend>
    <div class="field"><label for="ep-context">Hoàn cảnh xuất hiện</label><select id="ep-context">${options(choices,c.tag)}</select></div>
    <div class="field" data-context-other ${c.tag==='other'?'':'hidden'}><label for="ep-context-other">Ghi rõ hoàn cảnh *</label><input id="ep-context-other" maxlength="255" value="${h(c.other)}"></div>
    <div class="field"><label for="ep-med">Thuốc đã dùng gần thời điểm xuất hiện</label><input id="ep-med" maxlength="100" value="${h(row.medication_name)}" placeholder="Tên thuốc, nếu có"></div>
    <div class="field les-med-ago"><label for="ep-med-ago">Dùng thuốc bao lâu trước khi xuất hiện</label>
      <div><input id="ep-med-ago" type="number" min="0" max="9999" step="1" inputmode="numeric" value="${h(row.medication_taken_ago)}" aria-describedby="ep-med-ago-help">
      <select id="ep-med-unit" aria-label="Đơn vị thời gian">${options(TIME_UNITS,row.medication_unit||'hour')}</select></div>
      <small id="ep-med-ago-help">Bỏ trống nếu không nhớ.</small></div>
  </fieldset>`;
}
function bindContextFields(form){
  const sel=form.querySelector('#ep-context'),box=form.querySelector('[data-context-other]'),other=form.querySelector('#ep-context-other');
  const sync=()=>{box.hidden=sel.value!=='other';other.required=sel.value==='other';};
  sel.addEventListener('change',sync);sync();
}
// Returns [body fields, error message].
function readContextFields(form){
  const tag=form.querySelector('#ep-context').value,other=form.querySelector('#ep-context-other').value.trim();
  const med=form.querySelector('#ep-med').value.trim(),ago=form.querySelector('#ep-med-ago').value.trim(),unit=form.querySelector('#ep-med-unit').value;
  if(tag==='other'&&!other)return [null,'Ghi rõ hoàn cảnh xuất hiện.'];
  if(ago&&!/^\d{1,4}$/.test(ago))return [null,'Thời gian dùng thuốc phải là số nguyên không âm.'];
  if(ago&&!med)return [null,'Nhập tên thuốc trước khi ghi thời gian dùng thuốc.'];
  if([other,med].some(v=>/[<>]/.test(v)))return [null,'Không dùng ký tự < hoặc > trong hoàn cảnh hoặc tên thuốc.'];
  return [{context_tags:tag?JSON.stringify([tag]):null,context_other:tag==='other'?other:null,
    medication_name:med||null,medication_taken_ago:ago||null,medication_unit:ago?unit:null},''];
}
const SCORE_FIELDS=[['itch_score','lp-itch','Ngứa',10],['pain_score','lp-pain','Đau',10],['burn_score','lp-burn','Bỏng rát',10],['hives_count','lp-hives','Số nốt sẩn',500]];
function scoreFields(photo={}){
  return `<fieldset class="les-scores"><legend>Điểm lâm sàng (tùy chọn)</legend><div class="les-score-grid">${SCORE_FIELDS.map(([key,id,label,max])=>
    `<div class="field"><label for="${id}">${label} ${max===10?'(0–10)':'(số nốt)'}</label><input id="${id}" type="number" min="0" max="${max}" step="1" inputmode="numeric" value="${h(photo[key])}"></div>`).join('')}</div></fieldset>`;
}
function readScores(form){
  const body={};
  for(const [key,id,label,max] of SCORE_FIELDS){
    const v=form.querySelector('#'+id).value.trim();
    if(v==='')continue;
    if(!/^\d+$/.test(v)||Number(v)>max)return [null,`${label} phải là số nguyên từ 0 đến ${max}.`];
    body[key]=String(Number(v));
  }
  return [body,''];
}
const scoreText=p=>SCORE_FIELDS.filter(([key])=>p[key]!=null&&p[key]!=='').map(([key,,label])=>`${label} ${p[key]}`).join(' · ');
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
function connectFilters(box,{prefix,range,setRange,keyword,setKeyword,setSort,render,pending}) {
  const results=box.querySelector('#'+prefix+'-results');
  const live=createLiveSearch({delay:140,pending:()=>{pending?.();results.innerHTML=searchSpinner();results.setAttribute('aria-busy','true');},
    run:()=>{if(box.isConnected){results.removeAttribute('aria-busy');render();}}});
  const error=()=>dateRangeError(range());
  bindDateRange(box,prefix,(r,msg)=>{setRange(r);if(msg){live.cancel();pending?.();results.innerHTML=warn(msg);results.removeAttribute('aria-busy');}else void live.schedule();});
  const input=keyword?box.querySelector(keyword):null;
  if(input)bindSearchInput(input,term=>{setKeyword(term);if(!error())void live.schedule();});
  const sort=box.querySelector('#'+prefix+'-sort');
  sort.addEventListener('change',()=>{
    setSort(sort.value);
    if(!error())void live.schedule(null,{immediate:true});
  });
  box.querySelector('#'+prefix+'-reset').onclick=()=>{
    if(input){resetPatientKeyword(input);setKeyword('');}
    sort.value='newest';setSort('newest');
    box.querySelector('#'+prefix+'-clear').click();
  };
}
export async function renderPatientLesionsView(root) {
  clearDirtyGuard();const owner=appState.user,cache=appState.viewCache.lesions;
  root.innerHTML='<section class="ps-lesion-workbench"><header class="page-header"><div><span class="ps-kicker">Theo dõi triệu chứng</span><h1 class="page-title">Theo dõi tổn thương</h1><p class="page-subtitle">Chọn một đợt để xem vị trí và ảnh tổn thương ngay trên trang này.</p></div><div data-actions></div></header><div data-content></div></section>';
  const shell=root.firstElementChild, content=shell.querySelector('[data-content]'), alive=()=>shell.isConnected&&owner===appState.user;
  let records=[],episodes=[],episodeKey='',locationKey='',episodeVersion=0,photoVersion=0,episodePage=cache.episodePage||1,
    locationPage=1,photoPage=1,epKeyword='',epRange=cache.episodeRange||{},selected=null,locations=[],photos=[];
  let epSort=cache.episodeSort||'newest';
  let list,detail,locBox,gallery;
  const previews=new Set();
  const releasePreviews=()=>{for(const url of previews)releaseBlobUrl(url);previews.clear();};
  const canWrite=id=>records.some(r=>eq(r.medical_record_id,id)&&!['completed','cancelled'].includes(r.status));
  const writeRecords=()=>records.filter(r=>canWrite(r.medical_record_id));
  const showError=(target,msg,retry)=>{target.innerHTML=warn(msg)+(retry?button('les-retry','Thử lại'):'');if(retry)target.querySelector('button').onclick=retry;};
  const act=(scope,id,fn)=>{const b=scope.querySelector('#'+id);if(b)b.onclick=ev=>fn(ev.currentTarget);};
  const episodeForm=(opener,e)=>submitDialog({title:'Sửa đợt tổn thương',opener,focus:'#ep-name',id:'btn-add-ep',save:'Lưu thay đổi',
    body:`<div class="field"><label for="ep-name">Tên đợt *</label><input required id="ep-name" maxlength="100" value="${h(e.name)}"></div>
      <div class="field"><label for="ep-desc">Ghi chú</label><textarea id="ep-desc" maxlength="1000" rows="3">${h(e.description)}</textarea></div>
      ${appState.nativeSchema?contextFields(e):''}`,
    onMount:f=>{if(appState.nativeSchema)bindContextFields(f);},
    submit:async f=>{
      const name=f.querySelector('#ep-name').value.trim();if(!name)return 'Nhập tên đợt tổn thương.';
      const body={name,description:f.querySelector('#ep-desc').value.trim()||null};
      if(appState.nativeSchema){const [extra,error]=readContextFields(f);if(error)return error;Object.assign(body,extra);}
      const res=await req('/api/lesion-episodes/'+enc(e.episode_id),'PATCH',body);
      if(!res.ok)return res.message;if(!alive())return;
      episodes=episodes.map(x=>eq(x.episode_id,e.episode_id)?{...e,...body,...res.data}:x);
      paintEpisodes();if(eq(episodeKey,e.episode_id))await openEpisode(e.episode_id);
      showToast('Đã lưu ghi nhận','success');
    }});

  const sameSession=()=>appState.viewCache.lesions===cache&&eq(appState.user?.id,owner.id);
  const createAction=shell.querySelector('[data-actions]');
  function paintCreateAction(){
    if(!alive())return;
    const draft=cache.createDraft;
    createAction.innerHTML=writeRecords().length||draft?button('btn-open-add-ep',draft?'Tiếp tục ghi nhận':'Ghi nhận tổn thương',true):'';
    act(createAction,'btn-open-add-ep',openCreate);
  }
  function rememberEpisode(item){
    const existing=episodes.findIndex(x=>eq(x.episode_id,item.episode_id));
    if(existing<0)episodes.unshift(item);
    else episodes[existing]={...episodes[existing],...item};
  }
  async function checkCreated(draft,step){
    const values=draft.values;
    if(step==='attachment')return null; // No unique attachment ID to reconcile a lost upload response safely.
    let response,matches,idKey;
    if(step==='episode'){
      // Never match an earlier episode with the same title. Only consider exactly one
      // new row for this record with the same form values.
      response=await lesionRequest('/api/lesion-episodes/my?medical_record_id='+enc(values.record));
      idKey='episode_id';
      matches=row=>!draft.knownEpisodes.has(String(row.episode_id))&&eq(row.medical_record_id,values.record)&&
        row.name===values.name&&(row.description||'')===values.description&&
        (!values.date||String(row.occurred_at||'').slice(0,10)===values.date);
    }else if(step==='location'){
      response=await lesionRequest('/api/lesion-locations/episode/'+enc(draft.episode.episode_id));
      idKey='lesion_location_id';
      matches=row=>eq(row.episode_id,draft.episode.episode_id)&&row.body_part===values.part;
    }else{
      response=await lesionRequest('/api/lesion-photos/location/'+enc(draft.location.lesion_location_id));
      idKey='photo_id';
      matches=row=>eq(row.attachment_id,draft.attachment.attachment_id);
    }
    const rows=response.ok&&Array.isArray(response.data)?response.data.filter(row=>safeId(row[idKey])&&matches(row)):[];
    return rows.length===1?rows[0]:null;
  }
  async function saveCreateStep(draft,step,path,payload,idKey){
    if(draft[step])return '';
    if(draft.uncertain===step){
      const verified=await checkCreated(draft,step);
      if(!sameSession())return 'Phiên làm việc đã thay đổi.';
      if(!verified)return step==='attachment'
        ? 'Chưa xác định được tệp đã tải lên hay chưa. Không tải lại để tránh trùng. Bạn có thể hoàn tất không ảnh rồi kiểm tra Thư viện ảnh.'
        : `Chưa xác nhận được ${createStepNames[step]} đã lưu. Bấm “Kiểm tra đã lưu” sau khi kết nối ổn định; hệ thống không gửi lại để tránh tạo trùng.`;
      draft[step]=verified;draft.uncertain='';return '';
    }
    const result=await lesionRequest(path,'POST',payload);
    if(!sameSession())return 'Phiên làm việc đã thay đổi.';
    if(result.ok&&safeId(result.data?.[idKey])){draft[step]=result.data;return '';}
    if(ambiguousResult(result)){
      draft.uncertain=step;
      // Link requests have a unique location + attachment and can be read back now.
      if(step==='photo'){
        const verified=await checkCreated(draft,step);
        if(!sameSession())return 'Phiên làm việc đã thay đổi.';
        if(verified){draft.photo=verified;draft.uncertain='';return '';}
      }
      return `Chưa nhận được xác nhận cho ${createStepNames[step]}. `+(step==='attachment'
        ? 'Kiểm tra Thư viện ảnh hoặc hoàn tất không ảnh; hệ thống không tự tải lại tệp.'
        : 'Bấm “Kiểm tra đã lưu” trước khi tiếp tục; hệ thống không gửi lại để tránh tạo trùng.');
    }
    return result.message||`Chưa lưu được ${createStepNames[step]}. Hãy thử lại.`;
  }
  function openCreate(opener){
    const prior=cache.createDraft;
    if(prior?.busy){showToast('Đang lưu ghi nhận. Vui lòng đợi phản hồi.');return;}
    const draft=prior||{values:{record:String(writeRecords()[0]?.medical_record_id??''),name:'',date:'',desc:'',part:'',taken:'',milestone:'start',extra:null},file:null,skipPhoto:false,
      knownEpisodes:new Set(episodes.map(row=>String(row.episode_id))),episode:null,location:null,attachment:null,photo:null,uncertain:'',busy:false,error:''};
    const v=draft.values;
    const owned=writeRecords();
    const recordChoices=owned.map(r=>[r.medical_record_id,formatRecordCode(r.medical_record_id)+' · '+statusLabel(r.status)]);
    if(safeId(v.record)&&!recordChoices.some(([value])=>eq(value,v.record)))recordChoices.push([v.record,formatRecordCode(v.record)+' · Không còn được ghi']);
    let mountedForm;
    const completed=()=> [
      draft.episode&&'đợt tổn thương',draft.location&&'vị trí cơ thể',draft.photo?'ảnh đã gắn':draft.attachment&&'tệp ảnh đã tải'
    ].filter(Boolean);
    openDialog({title:'Ghi nhận tổn thương',description:'Lưu đợt và vị trí cơ thể cùng lúc. Có thể kèm một ảnh ban đầu.',opener,initialFocus:'#ep-name',size:'lesion',
      bodyHtml:`<p id="les-create-progress" role="status" aria-live="polite" class="field-help" tabindex="-1"></p>
        <p id="les-create-error" class="inline-notice notice-danger" role="alert" hidden></p>
        <form id="les-create-form" class="form-stack">
          <div class="field"><label for="ep-rec">Hồ sơ liên quan *</label><select id="ep-rec" required>${options(recordChoices,v.record)}</select></div>
          <div class="field"><label for="ep-name">Tên đợt *</label><input id="ep-name" required maxlength="100" value="${h(v.name)}"></div>
          <div class="field"><label for="ep-create-part">Vùng cơ thể *</label><select id="ep-create-part" required>${bodyZoneOptions(v.part)}</select></div>
          <div class="field"><label for="ep-date">Ngày xuất hiện (tùy chọn)</label><input id="ep-date" type="date" max="${clinicDateKey()}" value="${h(v.date)}"></div>
          <div class="field"><label for="ep-desc">Ghi chú (tùy chọn)</label><textarea id="ep-desc" maxlength="1000" rows="2">${h(v.desc)}</textarea></div>
          ${appState.nativeSchema?contextFields(v.extra||{}):''}
          <div class="field"><label for="ep-create-file">Ảnh ban đầu (tùy chọn)</label><input id="ep-create-file" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="ep-create-file-help">
            <small id="ep-create-file-help">JPEG, PNG hoặc WebP, tối đa 10 MiB.</small><small data-file-note></small></div>
          <div class="form-stack" data-photo-meta hidden>
            <div class="field"><label for="ep-photo-date">Ngày chụp (tùy chọn)</label><input id="ep-photo-date" type="date" max="${clinicDateKey()}" value="${h(v.taken)}"><small>Bỏ trống để ghi thời điểm lưu.</small></div>
            <div class="field"><label for="ep-milestone">Mốc tiến triển</label><select id="ep-milestone">${options(Object.entries(MILESTONE_LABELS),v.milestone)}</select></div>
          </div>
          <button class="btn btn-outline btn-sm" type="button" id="ep-skip-photo" hidden>Bỏ ảnh khỏi ghi nhận này</button>
          <button hidden type="submit" tabindex="-1">Lưu ghi nhận</button>
        </form>`,
      footerButtons:[{label:'Đóng',variant:'btn-outline'},{label:'Lưu ghi nhận',variant:'btn-primary',onClick:async dialog=>{
        const form=dialog.querySelector('#les-create-form');
        if(!form.reportValidity())return true;
        function fail(message){
          draft.error=message;paintControls();return true;
        }
        snapshot(form);
        if(!canWrite(v.record))return fail('Hồ sơ này không còn cho phép ghi nhận. Chọn một hồ sơ đang mở.');
        if(!v.name||/[<>]/.test(v.name))return fail('Nhập tên đợt hợp lệ, không dùng ký tự < hoặc >.');
        let extra={};
        if(appState.nativeSchema&&!draft.episode){const [fields,error]=readContextFields(form);if(error)return fail(error);extra=fields;v.extra=fields;}
        if(!draft.skipPhoto&&fileProblem(draft.file))return fail('Chọn ảnh JPEG, PNG hoặc WebP không rỗng, tối đa 10 MiB.');
        cache.createDraft=draft;draft.busy=true;draft.error='';paintControls();
        const escapeGuard=new AbortController();
        window.addEventListener('keydown',event=>{
          if(form.isConnected&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();}
        },{capture:true,signal:escapeGuard.signal});
        const canContinue=()=>alive()&&form.isConnected&&sameSession();
        try{
          let error=await saveCreateStep(draft,'episode','/api/lesion-episodes',{
            medical_record_id:Number(v.record),name:v.name,description:v.desc||null,occurred_at:chosenDate(v.date),...extra
          },'episode_id');
          if(!sameSession())return true;
          if(draft.episode)rememberEpisode(draft.episode);
          if(error)return fail(error);
          if(!canContinue())return true;
          paintControls();
          error=await saveCreateStep(draft,'location','/api/lesion-locations',{episode_id:Number(draft.episode.episode_id),body_part:v.part},'lesion_location_id');
          if(!sameSession())return true;
          if(error)return fail(error);
          if(!canContinue())return true;
          if(draft.file&&!draft.skipPhoto){
            paintControls();
            const fd=new FormData();fd.append('file',draft.file,draft.file.name);fd.append('media_type','image');fd.append('medical_record_id',v.record);
            error=await saveCreateStep(draft,'attachment','/api/image-attachments/upload',fd,'attachment_id');
            if(!sameSession())return true;
            if(error)return fail(error);
            if(!canContinue())return true;
            paintControls();
            error=await saveCreateStep(draft,'photo','/api/lesion-photos',{
              episode_id:Number(draft.episode.episode_id),location_id:Number(draft.location.lesion_location_id),
              attachment_id:Number(draft.attachment.attachment_id),milestone:v.milestone,taken_at:chosenDate(v.taken)
            },'photo_id');
            if(!sameSession())return true;
            if(error)return fail(error);
            if(!canContinue())return true;
          }
          delete cache.createDraft;
          const id=draft.episode.episode_id, locId=draft.location.lesion_location_id;
          epKeyword='';epRange={};cache.episodeRange={};epSort=cache.episodeSort='default';episodePage=1;
          episodeKey=String(id);drawListFilters();paintEpisodes();paintCreateAction();
          await openEpisode(id);
          if(alive()&&eq(episodeKey,id)&&locations.some(x=>eq(x.lesion_location_id,locId)))await openGallery(locId,true);
          if(alive())showToast(draft.photo?'Đã lưu đợt, vị trí và ảnh.':'Đã lưu đợt và vị trí cơ thể.','success');
          return false;
        }catch{ return fail('Gián đoạn khi lưu. Phần đã xác nhận vẫn được giữ trong phiên này.'); }
        finally{escapeGuard.abort();draft.busy=false;paintControls();if(cache.createDraft)paintCreateAction();}
      }}],
      onMount:dialog=>{
        const form=mountedForm=dialog.querySelector('#les-create-form'),file=form.querySelector('#ep-create-file');
        if(appState.nativeSchema)bindContextFields(form);
        const save=dialog.querySelector('[data-dlg-btn="1"]');save.id='btn-add-ep';
        const skip=form.querySelector('#ep-skip-photo');
        form.addEventListener('input',()=>snapshot(form));
        form.addEventListener('change',()=>snapshot(form));
        file.addEventListener('change',()=>{draft.file=file.files[0]||null;draft.skipPhoto=false;paintControls();});
        skip.onclick=()=>{
          draft.file=null;draft.skipPhoto=true;
          if(draft.uncertain==='attachment')draft.uncertain='';
          file.value='';draft.error='';paintControls();
          (file.disabled?save:file).focus({preventScroll:true});
        };
        form.onsubmit=event=>{event.preventDefault();if(!draft.busy)save.click();};
        paintControls();
      }
    });
    function snapshot(form){
      const read=id=>form.querySelector('#'+id).value;
      Object.assign(v,{record:read('ep-rec'),name:read('ep-name').trim(),part:read('ep-create-part'),date:read('ep-date'),
        desc:read('ep-desc').trim(),taken:read('ep-photo-date'),milestone:read('ep-milestone')});
      // readback compares against the JSON sent by the POST.
      v.description=v.desc;
    }
    function paintControls(){
      const form=mountedForm;if(!form?.isConnected)return;
      const dialog=form.closest('.modal-card'), current=dialog?.querySelector('#les-create-error');if(!current)return;
      const lockEpisode=draft.busy||Boolean(draft.episode)||draft.uncertain==='episode';
      const lockLocation=draft.busy||Boolean(draft.location)||draft.uncertain==='location';
      const lockImage=draft.busy||Boolean(draft.attachment)||['attachment','photo'].includes(draft.uncertain);
      const withPhoto=Boolean(draft.file)&&!draft.skipPhoto;
      const showProgress=completed();
      const progress=dialog.querySelector('#les-create-progress');
      progress.textContent=
        (showProgress.length?'Đã lưu: '+showProgress.join(', ')+'. ':'')+
        (draft.busy?'Đang lưu ghi nhận…':cache.createDraft===draft?'Có thể đóng và tiếp tục trong phiên hiện tại.':'');
      current.textContent=draft.error;current.hidden=!draft.error;
      for(const id of ['ep-rec','ep-name','ep-date','ep-desc','ep-context','ep-context-other','ep-med','ep-med-ago','ep-med-unit'])
        {const field=form.querySelector('#'+id);if(field)field.disabled=lockEpisode;}
      form.querySelector('#ep-create-part').disabled=lockLocation;
      form.querySelector('#ep-create-file').disabled=lockImage;
      form.querySelector('[data-photo-meta]').hidden=!withPhoto;
      for(const id of ['ep-photo-date','ep-milestone'])form.querySelector('#'+id).disabled=!withPhoto||draft.busy||draft.uncertain==='photo';
      form.querySelector('[data-file-note]').textContent=withPhoto?'Tệp đã chọn: '+draft.file.name:
        draft.attachment?'Bản đã tải vẫn nằm trong Thư viện ảnh.':'';
      const skip=form.querySelector('#ep-skip-photo');skip.hidden=!withPhoto||draft.uncertain==='photo'||draft.photo;skip.disabled=draft.busy;
      dialog.querySelector('[data-dlg-close]').disabled=draft.busy;
      dialog.querySelector('[data-dlg-btn="0"]').disabled=draft.busy;
      const save=dialog.querySelector('[data-dlg-btn="1"]');
      save.disabled=draft.busy||draft.uncertain==='attachment';
      save.textContent=draft.busy?'Đang lưu…':draft.uncertain?'Kiểm tra đã lưu':cache.createDraft===draft?'Tiếp tục lưu':'Lưu ghi nhận';
      // Disabling the clicked Save can move focus back to document.body. Keep
      // keyboard focus inside the modal so its saving-time Escape lock applies.
      if(draft.busy&&(!dialog.contains(document.activeElement)||document.activeElement?.matches(':disabled')))progress.focus({preventScroll:true});
    }
  }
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
    paintCreateAction();content.innerHTML=`${writeRecords().length?'':note('Bạn có thể xem lịch sử. Muốn thêm ghi nhận, cần có hồ sơ đang mở đủ điều kiện.')}
    <div class="lesion-workspace"><section class="card" data-list aria-label="Danh sách đợt"></section><section class="card" id="lesion-episode-detail" aria-label="Chi tiết tổn thương"></section></div>`;
    list=content.querySelector('[data-list]');detail=content.querySelector('#lesion-episode-detail');drawListFilters();resetDetail();paintEpisodes();
  };
  function drawListFilters(){
    list.innerHTML=`<div class="card-header ps-search-heading"><h2 class="card-title">Các đợt tổn thương</h2>${searchFoldButton('les-episode','Tìm và lọc đợt tổn thương')}</div>
      ${searchFoldPanel('les-episode',`<div class="field"><label for="les-episode-keyword">Tìm tên đợt, mô tả hoặc mã hồ sơ</label><input type="search" id="les-episode-keyword" value="${h(epKeyword)}" maxlength="100"></div>
        ${dateRangeMarkup('les-episode',epRange,'Ngày tạo đợt')}${patientSortMarkup('les-episode',epSort,{dateLabel:'Ngày tạo đợt',names:true})}`)}<div id="les-episode-results" aria-live="polite"></div>`;
    bindSearchFold(list,'les-episode');
    connectFilters(list,{prefix:'les-episode',range:()=>epRange,setRange:r=>{cache.episodeRange=epRange=r;episodePage=1;},keyword:'#les-episode-keyword',setKeyword:v=>{epKeyword=v;episodePage=1;},setSort:v=>{cache.episodeSort=epSort=v;episodePage=1;},render:paintEpisodes});
  }
  function paintEpisodes(){
    const matching=episodes.filter(e=>dateInRange(e.created_at,epRange)&&matchesSearch(epKeyword,e.name,e.description,formatRecordCode(e.medical_record_id)));
    const filtered=epSort==='newest'||epSort==='default'?newestCreatedRows(matching,e=>e.created_at,e=>e.episode_id):sortPatientRows(matching,epSort,e=>e.created_at,e=>e.name);
    const page=listPage(filtered,episodePage,8);cache.episodePage=episodePage=page.current;
    const box=list.querySelector('#les-episode-results');box.innerHTML=(page.items.length?`<div class="card-list">${page.items.map(e=>`<button type="button" data-preview-episode="${h(e.episode_id)}" class="lesion-list-item" aria-pressed="${eq(e.episode_id,episodeKey)}" aria-controls="lesion-episode-detail"><span class="ps-lesion-icon">${icon('photos')}</span><strong>${h(e.name)}</strong><small>${h(formatRecordCode(e.medical_record_id))} · ${h(displayDate(String(e.occurred_at||e.created_at||'').slice(0,10)))}</small></button>`).join('')}</div>`:note('Không có đợt tổn thương phù hợp.'))+listPageControls(page,'les-page','Phân trang đợt tổn thương');
    for(const b of box.querySelectorAll('[data-preview-episode]'))b.onclick=()=>openEpisode(b.dataset.previewEpisode);
    attachListPagination(box,'les-page',d=>{episodePage+=d;},()=>{resetDetail();paintEpisodes();});
    if(!page.items.length){resetDetail();return;}
    if(!page.items.some(e=>eq(e.episode_id,episodeKey)))void openEpisode(page.items[0].episode_id);
  }
  async function openEpisode(id){
    releasePreviews();const ticket=++episodeVersion;photoVersion++;episodeKey=String(id);locationKey='';locationPage=1;selected=null;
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
      ${contextText(e)||medicationText(e)?`<dl class="les-facts">${contextText(e)?`<div><dt>Hoàn cảnh xuất hiện</dt><dd>${h(contextText(e))}</dd></div>`:''}${medicationText(e)?`<div><dt>Thuốc liên quan</dt><dd>${h(medicationText(e))}</dd></div>`:''}</dl>`:''}
      ${write?`<div class="page-actions">${button('btn-edit-ep','Sửa đợt')}${button('btn-del-ep','Xóa đợt')}</div>`:note('Hồ sơ chỉ đọc.')}</header>
      <section class="les-section" data-locations></section><section class="les-section" data-gallery></section>`;
    act(detail,'btn-edit-ep',b=>episodeForm(b,e));act(detail,'btn-del-ep',b=>deleteEpisode(b,e));locBox=detail.querySelector('[data-locations]');gallery=detail.querySelector('[data-gallery]');drawLocations();
  }
  function drawLocations(){
    locBox.innerHTML=`<div class="card-header ps-search-heading"><h3 class="card-title">Vị trí cơ thể</h3><div class="ps-search-actions">${canWrite(selected.medical_record_id)?button('open-add-loc','Thêm vị trí',true):''}</div></div>
      <div id="les-location-results" aria-live="polite"></div>`;
    act(locBox,'open-add-loc',b=>locationForm(b));
    paintLocations();
  }
  function clearGallery(){
    releasePreviews();photoVersion++;locationKey='';
    gallery.innerHTML=`<div class="ps-gallery-guide"><span class="ps-lesion-icon" aria-hidden="true">${icon('photos')}</span><div><h3 class="card-title">Ảnh tổn thương</h3><p>${locations.length ? 'Chọn một vùng cơ thể để xem ảnh của vùng đó.' : 'Ảnh sẽ xuất hiện ở đây sau khi bạn thêm vị trí cơ thể và ảnh.'}</p></div></div>`;
  }
  function paintLocations(){
    const rows=newestCreatedRows(locations,l=>l.created_at,l=>l.lesion_location_id);
    const page=listPage(rows,locationPage,8);locationPage=page.current;
    const box=locBox.querySelector('#les-location-results');box.innerHTML=(page.items.length?`<div class="ps-status-tabs lesion-regions">${page.items.map(l=>`<button type="button" data-open-loc="${h(l.lesion_location_id)}" aria-pressed="${eq(locationKey,l.lesion_location_id)}">${h(l.body_part)}</button>`).join('')}</div>`:note('Chưa có vị trí cơ thể.'))+listPageControls(page,'pt-lesion-locations','Phân trang vị trí');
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
        else {locations.unshift(saved);locationPage=1;}
        drawLocations();await openGallery(saved.lesion_location_id,true);showToast('Đã lưu vị trí cơ thể','success');
      }});
  }
  async function openGallery(id,reset=false){
    const eid=episodeKey, ticket=++photoVersion;
    const loc=locations.find(l=>eq(l.lesion_location_id,id));if(!loc)return;
    releasePreviews();locationKey=String(id);if(reset)photoPage=1;
    for(const b of locBox.querySelectorAll('[data-open-loc]'))b.setAttribute('aria-pressed',String(eq(b.dataset.openLoc,id)));
    gallery.innerHTML=searchSpinner('Đang tải ảnh tổn thương…');
    const r=await apiRequest('/api/lesion-photos/location/'+enc(id));
    if(!alive()||ticket!==photoVersion||!eq(eid,episodeKey))return;
    if(!r.ok){showError(gallery,r.message,()=>openGallery(id));return;}
    photos=Array.isArray(r.data)?r.data:[];
    const write=canWrite(selected.medical_record_id);
    gallery.innerHTML=`<div class="card-header ps-search-heading"><div><span class="ps-kicker">Ảnh tổn thương</span><h3 class="card-title">${h(loc.body_part)}</h3></div><div class="ps-search-actions">${write?button('open-add-photo','Thêm ảnh',true):''}</div></div>
      ${loc.description?`<p>${h(loc.description)}</p>`:''}${write?`<div class="page-actions">${button('btn-edit-loc','Sửa vị trí')}${button('btn-del-loc','Xóa vị trí')}</div>`:''}
      <div id="les-photo-results" aria-live="polite"></div>`;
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
      const page=listPage(newestCreatedRows(photos,p=>p.created_at,p=>p.photo_id),photoPage,6);photoPage=page.current;
      entry.innerHTML=`<p class="muted">${photos.length} ảnh</p>`+(page.items.length?`<div class="image-grid lesion-photo-grid" id="lesion-photo-grid">${page.items.map(p=>`<article class="image-tile">
        <button type="button" class="image-thumb-btn" data-lp-view="${h(p.attachment_id)}" aria-label="Mở ảnh ${h(milestoneLabel(p.milestone))}"><img data-auth-img="${h(p.attachment_id)}" alt="${h(milestoneLabel(p.milestone))}" /></button>
        <div class="image-tile-body"><strong>${h(milestoneLabel(p.milestone))}</strong><small>${h(formatTime(p.taken_at))}</small>${scoreText(p)?`<small class="les-photo-scores">${h(scoreText(p))}</small>`:''}${write?`<div class="page-actions"><button class="btn btn-outline btn-sm" data-lp-edit="${h(p.photo_id)}">Sửa mốc &amp; điểm</button><button class="btn btn-danger-soft btn-sm" data-lp-del="${h(p.photo_id)}">Gỡ ảnh</button></div>`:''}</div></article>`).join('')}</div>`:note('Chưa có ảnh ở vị trí này.'))+listPageControls(page,'pt-lesion-photos','Phân trang ảnh tổn thương');
      attachListPagination(entry,'pt-lesion-photos',d=>{photoPage+=d;},paintPhotos);
      for(const img of entry.querySelectorAll('img[data-auth-img]')){
        const attachment=img.dataset.authImg;
        void fetchAuthorizedImageBlobUrl(attachment).then(url=>{if(img.isConnected){previews.add(url);img.src=url;}else releaseBlobUrl(url);}).catch(()=>{if(img.isConnected)img.alt='Không tải được ảnh';});
      }
      for(const b of entry.querySelectorAll('[data-lp-view]'))b.onclick=()=>openAuthImageViewer(b.dataset.lpView,b.querySelector('img').alt,b);
      for(const b of entry.querySelectorAll('[data-lp-edit]'))b.onclick=()=>{const p=photos.find(x=>eq(x.photo_id,b.dataset.lpEdit));if(!p)return;
        submitDialog({title:'Sửa mốc và điểm ảnh',opener:b,focus:'#ms-sel',body:`<div class="field"><label for="ms-sel">Mốc tiến triển</label><select id="ms-sel">${options(Object.entries(MILESTONE_LABELS),p.milestone)}</select></div>${scoreFields(p)}`,
          submit:async form=>{const milestone=form.querySelector('#ms-sel').value;const [scores,error]=readScores(form);if(error)return error;
            const r=await req('/api/lesion-photos/'+enc(p.photo_id)+'/milestone','PATCH',{milestone,...scores});if(!r.ok)return r.message;if(!entry.isConnected)return;
            Object.assign(p,{milestone,...scores},r.data&&typeof r.data==='object'?r.data:{});paintPhotos();showToast('Đã lưu mốc và điểm','success');}});
      };
      for(const b of entry.querySelectorAll('[data-lp-del]'))b.onclick=async()=>{
        const id=b.dataset.lpDel;if(!await confirmDialog({title:'Gỡ ảnh khỏi dòng thời gian?',message:'Tệp gốc trong thư viện vẫn được giữ.',danger:true,confirmLabel:'Gỡ ảnh',opener:b}))return;
        const r=await req('/api/lesion-photos/'+enc(id),'DELETE');if(!entry.isConnected)return;if(!r.ok)return showToast(r.message,'error');
        photos=photos.filter(p=>!eq(p.photo_id,id));paintPhotos();showToast('Đã gỡ ảnh','success');
      };
    }
    paintPhotos();
  }
  function photoForm(opener,ep,loc){
    const eid=ep.episode_id,lid=loc.lesion_location_id,record=ep.medical_record_id;
    let uploaded=null, uploadedFile=null;
    // Link with the existing two API steps. Keep the returned attachment when linking
    // fails so a retry does not upload the same photo a second time.
    submitDialog({title:'Thêm ảnh tổn thương',opener,id:'btn-save-lp',focus:'#lp-file',save:'Lưu ảnh',
      body:`<p class="field-help">${h(loc.body_part)} · ${h(formatRecordCode(record))}</p><div class="field"><label for="lp-file">Tải ảnh mới</label><input id="lp-file" type="file" accept="image/jpeg,image/png,image/webp"><small>JPEG, PNG hoặc WebP, tối đa 10 MiB.</small></div>
        <div class="field"><label for="lp-img">Hoặc chọn ảnh đã tải lên</label><select id="lp-img" disabled><option value="">Đang tải…</option></select><small data-file-status aria-live="polite"></small></div>
        <div class="field"><label for="lp-milestone">Mốc tiến triển *</label><select required id="lp-milestone">${options(Object.entries(MILESTONE_LABELS))}</select></div>${scoreFields()}`,
      onMount:f=>{
        const select=f.querySelector('#lp-img'), file=f.querySelector('#lp-file'),msg=f.querySelector('[data-file-status]');
        file.onchange=()=>{uploaded=null;uploadedFile=null;if(file.files.length)select.value='';};
        select.onchange=()=>{if(select.value){file.value='';uploaded=null;uploadedFile=null;}};
        mountQuickInputs(f,'#lp-milestone');
        void apiRequest('/api/image-attachments/user/'+enc(owner.id)).then(r=>{if(!f.isConnected)return;
          const eligible=r.ok&&Array.isArray(r.data)?r.data.filter(x=>!appState.nativeSchema||eq(x.medical_record_id,record)):[];
          select.innerHTML='<option value="">Chọn ảnh đã tải</option>'+options(eligible.map(x=>[x.attachment_id,x.file_name||'Ảnh '+x.attachment_id]));
          select.disabled=!eligible.length;msg.textContent=!r.ok?'Không tải được danh sách ảnh. Bạn vẫn có thể chọn tệp mới.':eligible.length?'':'Hồ sơ chưa có ảnh để chọn.';
        });
      },
      submit:async f=>{
        // Validate scores before uploading so a typo never leaves an orphan file.
        const [scores,scoreError]=readScores(f);if(scoreError)return scoreError;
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
        Object.assign(body,scores);
        const r=await req('/api/lesion-photos','POST',body);
        if(!r.ok)return (uploaded?'Đã tải ảnh lên nhưng chưa gắn được. ':'')+r.message;
        if(alive()&&eq(eid,episodeKey)&&eq(lid,locationKey)){await openGallery(lid,true);showToast('Đã thêm ảnh','success');}
      }});
  }
  await init();
}
