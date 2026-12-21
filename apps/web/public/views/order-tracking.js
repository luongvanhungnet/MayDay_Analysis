import {bindPageJump, paginationControls} from '../page-jump.js';
import {bindDateRange,clinicDay,dateRangeMarkup} from '../date-range.js';
import {bindSearchInput,createLiveSearch,searchSpinner} from '../live-search.js';
import {apiRequest, escapeHtml, formatRecordCode} from '../api.js';
import {appState, clearDirtyGuard, focusHeadingOrMain, navigate} from '../router.js';
import {icon} from '../ui-kit.js';
import {renderDoctorOrderTracking} from './doctor-order-tracking.js';
import {careRecordState,prescriptionState} from './prescription-status.js';

const e = escapeHtml;
const present = (value) => value != null && String(value).trim() !== '';
const readableDay = date => date ? date.split('-').reverse().join('/') : 'Chưa ghi nhận';
const rxDay = row => clinicDay(row.prescribed_on) || clinicDay(row.tracking_date) || clinicDay(row.created_at);
const labDay = row => clinicDay(row.ordered_on);
const size = 8;
const byKind = {
  prescriptions: {path:'/care/prescriptions', label:'Theo dõi toa thuốc', section:'Toa thuốc', tab:'prescriptions', glyph:'record'},
  labs: {path:'/care/labs', label:'Theo dõi xét nghiệm', section:'Xét nghiệm', tab:'labs', glyph:'chart'},
};
export const ORDER_TRACKING_NAV = Object.values(byKind).map(({path,label}) => ({path,label}));
const resultReady = (item) => item.result_status === 'CO_KET_QUA' || present(item.result_value);
const labState = (item) => resultReady(item) ? 'Đã có kết quả' : 'Chờ kết quả';
const orderKey = (row,rx) => String((rx?row.prescription_id:row.id) ?? '');
const orderTitle = (row,rx) => rx?`Toa #${row.prescription_id}`:row.test_name || 'Xét nghiệm';

function orderBadge(row,rx) {
  const record=rx?careRecordState(row.record_status):null;
  const label=record?'Hồ sơ: '+record.label:labState(row);
  const tone=record?.tone ?? (resultReady(row)?'ok':'warn');
  return `<span class="badge badge-${tone}">${e(label)}</span>`;
}

function orderDate(row,rx) {
  if(!rx)return `Ngày chỉ định: ${readableDay(labDay(row))}`;
  return `${clinicDay(row.prescribed_on)?'Ngày kê':'Ngày ghi nhận'}: ${readableDay(rxDay(row))}`;
}

function recordContext(row,isPatient) {
  return [row.medical_record_id?formatRecordCode(row.medical_record_id):'',!isPatient?row.patient_name:'']
    .filter(Boolean).map(e).join(' · ');
}

function prescriptionCards(items,isPatient) {
  if (!items.length) return '<p class="empty-state">Hồ sơ này chưa có toa thuốc.</p>';
  return items.map((row) => {
    const medicines = Array.isArray(row.items) ? row.items : [];
    return `<article class="ot-order" data-order-id="${e(row.prescription_id)}">
      <div class="ot-order-heading"><div><h3>Toa #${e(row.prescription_id)}</h3>
      <p>${recordContext(row,isPatient)}</p>
      <p>${orderDate(row,true)}${present(row.doctor_name) ? ' · Người kê: '+e(row.doctor_name) : ''}</p></div>
      ${orderBadge(row,true)}</div>
      <p class="muted">Trạng thái toa thuốc: ${e(prescriptionState(row.prescription_status).label)}</p>
      ${medicines.length ? `<div class="ot-table-wrap"><table class="ot-table"><caption class="sr-only">Thuốc trong toa ${e(row.prescription_id)}</caption><thead><tr><th scope="col">Tên thuốc</th><th scope="col">Liều dùng</th><th scope="col">Thời gian</th></tr></thead>
      <tbody>${medicines.map((item) => `<tr><th scope="row">${e(item.medicine_name || 'Chưa ghi nhận')}${present(item.instruction) ? `<small>${e(item.instruction)}</small>` : ''}</th>
        <td>${e(item.dosage ?? '—')}${present(item.frequency) ? `<small>${e(item.frequency)}</small>` : ''}</td><td>${e(item.duration ?? '—')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Toa này chưa có chi tiết thuốc.</p>'}
      ${present(row.note) ? `<p class="ot-note"><strong>Ghi chú:</strong> ${e(row.note)}</p>` : ''}
    </article>`;
  }).join('');
}

function labCards(items,isPatient) {
  if (!items.length) return '<p class="empty-state">Chưa có xét nghiệm phù hợp.</p>';
  return items.map((row) => `<article class="ot-order" data-order-id="${e(row.id)}">
    <div class="ot-order-heading"><div><h3>${e(row.test_name || 'Xét nghiệm')}</h3><p>${recordContext(row,isPatient)}</p>${present(row.lab_request_id) ? `<p>Chỉ định #${e(row.lab_request_id)}</p>` : ''}<p>${orderDate(row,false)}</p></div>
    ${orderBadge(row,false)}</div>
    ${present(row.result_value) ? `<div class="ot-result"><div><small>Kết quả</small><strong>${e(row.result_value)}${present(row.unit) ? ' '+e(row.unit) : ''}</strong></div>
    ${present(row.reference_range) ? `<div><small>Khoảng tham chiếu</small><span>${e(row.reference_range)}</span></div>` : ''}</div>` : ''}
    ${present(row.note) ? `<p class="ot-note"><strong>Ghi chú:</strong> ${e(row.note)}</p>` : ''}
  </article>`).join('');
}

export async function renderOrderTracking(root, kind) {
  if(['doctor','nurse','patient'].includes(appState.user?.role))return renderDoctorOrderTracking(root, kind);
  clearDirtyGuard();
  const cfg=byKind[kind], user=appState.user, rx=kind==='prescriptions';
  const isPatient=user.role==='patient';
  const split=user.role==='doctor';
  const cache=split?(appState.viewCache.doctorOrderTracking[kind]??={}):{};
  let range=cache.range||{}, dateError='', page=cache.page||1, selected=cache.selected||'';
  const keywordLabel=rx?'Tên thuốc, mã toa hoặc người kê':'Tên xét nghiệm hoặc mã chỉ định';
  const filterLabel=`Tìm và lọc ${cfg.section.toLocaleLowerCase('vi')}`;
  const searchInput=`<input type="search" id="ot-detail-query" maxlength="100" aria-controls="ot-payload"
    autocomplete="off" aria-label="${e(keywordLabel)}" value="${e(cache.keyword||'')}"
    placeholder="${rx?'Tên thuốc, mã toa hoặc người kê':'Tên xét nghiệm hoặc mã chỉ định'}">`;
  const filterButton=`<button type="button" class="btn btn-outline btn-sm ot-filter-button" id="ot-order-open"
    title="${e(filterLabel)}" aria-label="${e(filterLabel)}" aria-haspopup="dialog" aria-expanded="false" aria-controls="ot-order-dialog">${split?'Bộ lọc':icon('search')}</button>`;
  const resetButton='<button type="button" class="btn btn-outline btn-sm" id="ot-clear-quick" hidden>Đặt lại bộ lọc</button>';
  const feed=`<section class="card ot-feed" aria-labelledby="ot-feed-title">
    ${split?`<div class="ot-split-tools">
      <form id="ot-inline-search" role="search" aria-label="${e(filterLabel)}"><label for="ot-detail-query">Tìm ${rx?'toa thuốc':'xét nghiệm'}</label>
        <div class="ot-inline-search-row">${searchInput}${filterButton}</div></form>
      <div class="ot-applied"><span id="ot-filter-summary"></span>${resetButton}</div>
    </div>`:''}
    <div class="ot-panel-heading"><h2 class="card-title" id="ot-feed-title">${rx?'Các toa thuốc':split?'Danh sách xét nghiệm':'Chi tiết xét nghiệm'}</h2><span class="muted" id="ot-count"></span></div>
    <div id="ot-payload" aria-live="polite"></div>
  </section>`;
  root.innerHTML=`<div class="page-header ot-header"><div class="page-header-left">
    ${split?'':`<div class="ot-kicker">${icon(cfg.glyph)} Chăm sóc &amp; theo dõi</div>`}
    <h1 class="page-title">${cfg.label}</h1>
    <p class="page-subtitle">${rx?'Xem thuốc, liều dùng và hướng dẫn trong các toa đã kê.':'Xem chỉ định đang chờ hoặc kết quả đã trả.'}</p>
  </div>${split?'':`<div class="page-actions">${filterButton}${resetButton}</div>`}</div>
  <dialog class="md-dialog ot-filter-dialog" id="ot-order-dialog" aria-labelledby="ot-order-title">
    <div class="md-dialog-head"><h2 id="ot-order-title">Tìm và lọc ${e(cfg.section.toLocaleLowerCase('vi'))}</h2><button type="button" class="btn btn-outline btn-sm" data-ot-close aria-label="Đóng bộ lọc">×</button></div>
    <form id="ot-form" class="ot-filter form-stack" role="search" aria-label="Lọc ${e(cfg.section.toLocaleLowerCase('vi'))}">
      ${split?'':`<label for="ot-detail-query">${e(keywordLabel)}</label><div>${searchInput}</div>`}
      ${rx?'':'<label for="ot-lab-filter">Trạng thái kết quả</label><select id="ot-lab-filter"><option value="all">Tất cả</option><option value="pending">Chờ kết quả</option><option value="ready">Đã có kết quả</option></select>'}
      ${dateRangeMarkup('ot-date',range,rx?'Ngày kê toa':'Ngày chỉ định')}
      <label for="ot-sort">Sắp xếp theo ngày</label><select id="ot-sort"><option value="newest">Mới nhất trước</option><option value="oldest">Cũ nhất trước</option></select>
      <p class="muted" id="ot-feedback" role="status"></p>
      <div class="ot-panel-actions"><button type="button" class="btn btn-outline btn-sm" id="ot-clear">Đặt lại bộ lọc</button><button type="button" class="btn btn-primary btn-sm" data-ot-close>Xem danh sách</button></div>
    </form>
  </dialog>
  ${split?`<div class="ot-split">${feed}<section class="card ot-detail-panel" id="ot-detail"
    aria-label="Chi tiết ${e(cfg.section.toLocaleLowerCase('vi'))}" aria-live="polite"></section></div>`:feed}`;

  const byId=id=>root.querySelector('#'+id);
  const box=byId('ot-payload'),dialog=byId('ot-order-dialog'),opener=byId('ot-order-open'),
    input=byId('ot-detail-query'),state=byId('ot-lab-filter'),sort=byId('ot-sort'),quick=byId('ot-clear-quick'),
    summary=byId('ot-count'),feedback=byId('ot-feedback'),detail=byId('ot-detail');
  if(state)state.value=cache.status||'all';
  sort.value=cache.sort||'newest';
  const validView=()=>box.isConnected && appState.user===user && window.location.pathname===cfg.path;
  const read=()=>({keyword:input.value.trim(),status:state?.value||'all',sort:sort.value,range:{...range},error:dateError});
  const active=q=>q.keyword||q.status!=='all'||q.sort!=='newest'||q.range.from||q.range.to||q.error;
  function showFeedback(message){
    if(feedback.textContent!==message)feedback.textContent=message;
  }
  function drawDetail(row, message){
    if(!detail)return;
    if(!row){
      detail.innerHTML=`<div class="ot-detail-empty"><h2 class="card-title">Chi tiết ${e(cfg.section.toLocaleLowerCase('vi'))}</h2>
        <p class="muted">${e(message || (rx?'Chọn một toa thuốc để xem danh sách thuốc và hướng dẫn.':'Chọn một mục xét nghiệm để xem chỉ định và kết quả.'))}</p></div>`;
      return;
    }
    detail.innerHTML=`<div class="ot-selected-title"><h2 class="card-title">Chi tiết ${e(cfg.section.toLocaleLowerCase('vi'))}</h2>
      ${present(row.medical_record_id)?'<button type="button" id="ot-open-chart" class="btn btn-outline btn-sm">Mở bệnh án</button>':''}</div>
      ${rx?prescriptionCards([row],false):labCards([row],false)}
      ${!rx&&!resultReady(row)?'<p class="muted ot-pending-note">Chưa có kết quả được trả về cho mục xét nghiệm này.</p>':''}`;
    byId('ot-open-chart')?.addEventListener('click',()=>{
      const recordId=String(row.medical_record_id);
      const itemId=String((rx?row.prescription_id:row.lab_request_id)??'');
      void navigate(`/records/${encodeURIComponent(recordId)}?tab=${cfg.tab}`,{
        origin:{type:'order-tracking',path:cfg.path,label:'Quay lại '+cfg.label.toLocaleLowerCase('vi'),
          related:{recordId,tab:cfg.tab,itemId}},
      });
    });
  }

  function orderChoices(rows){
    return `<ul class="ot-order-choices" role="list">${rows.map(row=>{
      const key=orderKey(row,rx);
      return `<li><button type="button" class="ot-order-choice" data-ot-select="${e(key)}"
        aria-pressed="${key===selected}" aria-controls="ot-detail">
        <span class="ot-choice-content"><strong>${e(orderTitle(row,rx))}</strong>
          <span class="ot-choice-context">${recordContext(row,false)}</span>
          <span class="ot-choice-date">${orderDate(row,rx)}</span>
        </span>${orderBadge(row,rx)}
      </button></li>`;
    }).join('')}</ul>`;
  }

  function bindChoices(rows){
    const current=rows.find(row=>orderKey(row,rx)===selected);
    selected=cache.selected=current?selected:'';
    const choices=box.querySelectorAll('[data-ot-select]');
    for(const choice of choices) {
      choice.setAttribute('aria-pressed',String(choice.dataset.otSelect===selected));
      choice.addEventListener('click',()=>{
        const row=rows.find(item=>orderKey(item,rx)===choice.dataset.otSelect);
        if(!row)return;
        selected=cache.selected=orderKey(row,rx);
        for(const button of choices)button.setAttribute('aria-pressed',String(button===choice));
        drawDetail(row);
      });
    }
    drawDetail(current,rows.length?'':'Chưa có mục nào trong kết quả hiện tại.');
  }

  const live=createLiveSearch({
    pending(){
      box.setAttribute('aria-busy','true');box.innerHTML=searchSpinner(rx?'Đang tìm toa thuốc…':'Đang tìm xét nghiệm…');
      summary.textContent='';showFeedback('Đang tìm, kết quả sẽ cập nhật tự động.');
      drawDetail(null,'Đang cập nhật danh sách…');
    },
    async run({p,q,focusPager},{signal,isCurrent}){
      if(!validView()||!isCurrent())return;
      if(q.error){
        box.setAttribute('aria-busy','false');
        showFeedback(q.error);
        box.innerHTML=`<p class="inline-notice notice-danger" role="alert">${e(q.error)}</p>`;
        drawDetail(null,'Hãy kiểm tra lại khoảng ngày lọc.');
        return;
      }
      const params=new URLSearchParams({kind,page:String(p),limit:String(size),sort:q.sort});
      if(q.keyword)params.set('keyword',q.keyword);
      if(!rx&&q.status!=='all')params.set('status',q.status);
      if(q.range.from)params.set('date_from',q.range.from);
      if(q.range.to)params.set('date_to',q.range.to);
      const res=await apiRequest('/api/medical_records/care-orders?'+params,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])}).catch(()=>({ok:false}));
      if(!validView()||!isCurrent())return;
      box.setAttribute('aria-busy','false');
      const total=Number(res.data?.total);
      if(!res.ok||!Array.isArray(res.data?.items)||!Number.isSafeInteger(total)||total<0||Number(res.data.page)!==p){
        const message=res.code===9992||res.code===1003||(res.ok&&!Array.isArray(res.data?.items))
          ?'Máy chủ chưa hỗ trợ danh sách chi tiết này. Vui lòng cập nhật hoặc thử lại.':'Không tải được danh sách. Vui lòng thử lại.';
        showFeedback(message);
        box.innerHTML=`<p class="inline-notice notice-danger" role="alert">${e(message)}</p><button type="button" class="btn btn-outline btn-sm">Thử lại</button>`;
        drawDetail(null,'Hãy tải lại danh sách để xem chi tiết.');
        box.querySelector('button').onclick=()=>schedule(p,true);
        return;
      }
      const last=Math.max(1,Math.ceil(total/size));
      if(p>last){schedule(last,true,focusPager);return;}
      page=p;
      if(split)cache.page=page;
      const unit=rx?'toa thuốc':'mục xét nghiệm';
      summary.textContent=total===0?'0 '+unit:`${(page-1)*size+1}–${Math.min(total,page*size)} / ${total} ${unit}`;
      showFeedback(total+' '+unit+' phù hợp.');
      const rows=res.data.items;
      box.innerHTML=(rows.length?split?orderChoices(rows):'<div class="ot-orders">'+(rx?prescriptionCards(rows,isPatient):labCards(rows,isPatient))+'</div>':
        `<p class="empty-state">${active(q)?'Không có kết quả phù hợp với bộ lọc.':rx?'Chưa có toa thuốc để theo dõi.':'Chưa có xét nghiệm để theo dõi.'}</p>`)
        +(last>1?`<nav class="pagination ot-pager" aria-label="Phân trang ${unit}"><span>Trang ${page}/${last}</span>
          ${paginationControls('ot-feed',page,last)}</nav>`:'');
      bindPageJump(box,'ot-feed',target=>schedule(target,true,true));
      if(split)bindChoices(rows);
      byId('ot-feed-prev')?.addEventListener('click',()=>schedule(page-1,true,true));
      byId('ot-feed-next')?.addEventListener('click',()=>schedule(page+1,true,true));
      if(focusPager)(box.querySelector('input:not(:disabled)')||opener).focus({preventScroll:true});
    },
  });
  function schedule(p=1,immediate=false,focusPager=false){
    const q=read();
    quick.hidden=!active(q);
    if(split){
      const {from,to}=q.range;
      const filters=[];
      if(q.status!=='all')filters.push(state.selectedOptions[0].textContent);
      if(q.sort==='oldest')filters.push('Cũ nhất trước');
      if(!q.error && (from || to))filters.push([from?`Từ ${readableDay(from)}`:'',to?`đến ${readableDay(to)}`:''].filter(Boolean).join(' '));
      byId('ot-filter-summary').textContent=filters.join(' · ');
      Object.assign(cache,{keyword:q.keyword,status:q.status,sort:q.sort,page:p});
      if(!q.error)cache.range={from,to};
    }
    return live.schedule({p,q,focusPager},{immediate});
  }
  opener.addEventListener('click',()=>{
    if(dialog.open)return;
    dialog.showModal();opener.setAttribute('aria-expanded','true');
    (split?(state||byId('ot-date-from')):input).focus({preventScroll:true});
  });
  dialog.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&!event.isComposing&&event.keyCode!==229){
      event.preventDefault();event.stopPropagation();dialog.close();
    }
  });
  dialog.addEventListener('close',()=>{
    opener.setAttribute('aria-expanded','false');if(opener.isConnected)opener.focus({preventScroll:true});
  });
  for(const b of dialog.querySelectorAll('[data-ot-close]'))b.onclick=()=>dialog.close();
  byId('ot-form').onsubmit=event=>{event.preventDefault();schedule(1,true);};
  if(split)byId('ot-inline-search').onsubmit=event=>{event.preventDefault();schedule(1,true);};
  bindSearchInput(input,()=>schedule());
  state?.addEventListener('change',()=>schedule(1,true));
  sort.addEventListener('change',()=>schedule(1,true));
  bindDateRange(root,'ot-date',(value,error)=>{range=value;dateError=error;schedule();});
  function reset(){
    input.value='';input.dispatchEvent(new Event('live-search-reset'));
    if(state)state.value='all';sort.value='newest';
    byId('ot-date-clear').click();
    (dialog.open?(split?(state||byId('ot-date-from')):input):split?input:opener).focus({preventScroll:true});
  }
  quick.onclick=reset;
  byId('ot-clear').onclick=reset;
  focusHeadingOrMain();
  await schedule(page,true);
}
