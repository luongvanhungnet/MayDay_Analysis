import {bindPageJump, pageJumpMarkup} from '../page-jump.js';
import {bindDateRange,clinicDay,dateInRange,dateRangeError,dateRangeMarkup} from '../date-range.js';
import {bindSearchInput,createLiveSearch,searchSpinner} from '../live-search.js';
import {matchesCareRecord,matchesCareSearch} from './care-search.js';
import {apiRequest, escapeHtml, formatRecordCode, statusLabel} from '../api.js';
import {appState, clearDirtyGuard, focusHeadingOrMain, navigate} from '../router.js';
import {icon} from '../ui-kit.js';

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
const rxState = {DANG_DIEU_TRI:'Đang điều trị',HOAN_THANH:'Đã hoàn thành'};
const resultReady = (item) => item.result_status === 'CO_KET_QUA' || present(item.result_value);
const labState = (item) => resultReady(item) ? 'Đã có kết quả' : 'Chờ kết quả';

// A real modal keeps keyboard focus in its own search options. The results
// and input nodes otherwise stay mounted across searches and pagination.
function filterButton(scope,label) {
  return `<button type="button" class="btn btn-outline btn-sm ot-filter-button" id="ot-${scope}-open" aria-label="${e(label)}" title="${e(label)}" aria-haspopup="dialog" aria-expanded="false" aria-controls="ot-${scope}-dialog">${icon('search')}<span class="ot-filter-count" hidden></span></button>`;
}
function filterDialog(scope,label,fields) {
  return `<dialog class="md-dialog ot-filter-dialog" id="ot-${scope}-dialog" aria-labelledby="ot-${scope}-title">
    <div class="md-dialog-head"><h2 id="ot-${scope}-title">${e(label)}</h2>
    <button class="btn btn-outline btn-sm" type="button" data-close aria-label="Đóng bộ lọc">×</button></div>
    ${fields}
    <p class="muted" data-feedback aria-live="polite"></p>
    <button class="btn btn-primary btn-sm" type="button" data-close>Xem danh sách</button>
  </dialog>`;
}
function bindFilterPanel(scope,label,root) {
  const btn=root.querySelector('#ot-'+scope+'-open'),dialog=root.querySelector('#ot-'+scope+'-dialog');
  const count=btn.querySelector('.ot-filter-count'),feedback=dialog.querySelector('[data-feedback]');
  const update=()=>{
    const fields=[...dialog.querySelectorAll('input,select')];
    const used=fields.filter(f=>f.value.trim() && f.value!=='all').length;
    count.hidden=!used;
    count.textContent=String(used);
    btn.setAttribute('aria-label',used?label+' ('+used+' bộ lọc đang dùng)':label);
    const dates=fields.filter(f=>f.type==='date');
    const invalid=dates.length===2 ? dateRangeError({from:dates[0].value,to:dates[1].value,invalid:dates.some(d=>!d.validity.valid)}) : '';
    const idField=fields.find(f=>f.id==='ot-patient-id'),id=idField?.value.trim();
    feedback.textContent=invalid || (id && (!/^\d+$/.test(id)||!Number.isSafeInteger(Number(id))||Number(id)<=0)
      ? 'Mã bệnh nhân phải là số nguyên dương.' : 'Kết quả tự cập nhật theo bộ lọc.');
  };
  btn.onclick=()=>{if(!dialog.open){dialog.showModal();btn.setAttribute('aria-expanded','true');dialog.querySelector('input')?.focus();}};
  for(const close of dialog.querySelectorAll('[data-close]'))close.onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{btn.setAttribute('aria-expanded','false');if(btn.isConnected)btn.focus({preventScroll:true});});
  dialog.addEventListener('input',update);dialog.addEventListener('change',update);
  dialog.addEventListener('click',e=>{if(e.target.closest('button') && !e.target.closest('[data-close]'))queueMicrotask(update);});
  update();
}

function prescriptionCards(items) {
  if (!items.length) return '<p class="empty-state">Hồ sơ này chưa có toa thuốc.</p>';
  return items.map((row) => {
    const medicines = Array.isArray(row.items) ? row.items : [];
    const stateLabel = rxState[row.prescription_status];
    return `<article class="ot-order">
      <div class="ot-order-heading"><div><h3>Toa #${e(row.prescription_id)}</h3>
      <p>${clinicDay(row.prescribed_on) ? 'Ngày kê' : 'Ngày ghi nhận'}: ${readableDay(rxDay(row))}${present(row.doctor_name) ? ' · Người kê: '+e(row.doctor_name) : ''}</p></div>
      ${stateLabel ? `<span class="badge ${row.prescription_status === 'HOAN_THANH' ? 'badge-ok' : 'badge-info'}">${e(stateLabel)}</span>` : ''}</div>
      ${medicines.length ? `<div class="ot-table-wrap"><table class="ot-table"><caption class="sr-only">Thuốc trong toa ${e(row.prescription_id)}</caption><thead><tr><th scope="col">Tên thuốc</th><th scope="col">Liều dùng</th><th scope="col">Thời gian</th></tr></thead>
      <tbody>${medicines.map((item) => `<tr><th scope="row">${e(item.medicine_name || 'Chưa ghi nhận')}${present(item.instruction) ? `<small>${e(item.instruction)}</small>` : ''}</th>
        <td>${e(item.dosage ?? '—')}${present(item.frequency) ? `<small>${e(item.frequency)}</small>` : ''}</td><td>${e(item.duration ?? '—')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Toa này chưa có chi tiết thuốc.</p>'}
      ${present(row.note) ? `<p class="ot-note"><strong>Ghi chú:</strong> ${e(row.note)}</p>` : ''}
    </article>`;
  }).join('');
}

function labCards(items) {
  if (!items.length) return '<p class="empty-state">Chưa có xét nghiệm phù hợp.</p>';
  return items.map((row) => `<article class="ot-order">
    <div class="ot-order-heading"><div><h3>${e(row.test_name || 'Xét nghiệm')}</h3>${present(row.lab_request_id) ? `<p>Chỉ định #${e(row.lab_request_id)}</p>` : ''}<p>Ngày chỉ định: ${readableDay(labDay(row))}</p></div>
    <span class="badge ${resultReady(row) ? 'badge-ok' : 'badge-warn'}">${labState(row)}</span></div>
    ${present(row.result_value) ? `<div class="ot-result"><div><small>Kết quả</small><strong>${e(row.result_value)}${present(row.unit) ? ' '+e(row.unit) : ''}</strong></div>
    ${present(row.reference_range) ? `<div><small>Khoảng tham chiếu</small><span>${e(row.reference_range)}</span></div>` : ''}</div>` : ''}
    ${present(row.note) ? `<p class="ot-note"><strong>Ghi chú:</strong> ${e(row.note)}</p>` : ''}
  </article>`).join('');
}

export async function renderOrderTracking(root, kind) {
  clearDirtyGuard();
  const cfg = byKind[kind];
  const user = appState.user;
  const patient = user.role === 'patient';
  const rx = kind === 'prescriptions';
  const attached = (el) => el.isConnected && appState.user === user && window.location.pathname === cfg.path;
  let recordPage = 1, recordTotal = 0, records = [], selected = null, patientFilter = '';
  let detailAbort, recordAbort, detailSearch, recordKeyword = '', ownRecords, selectedId;
  let submittedRange = {};

  root.innerHTML = `<div class="page-header ot-header">
    <div class="page-header-left"><div class="ot-kicker">${icon(cfg.glyph)} Chăm sóc &amp; theo dõi</div>
      <h1 class="page-title">${cfg.label}</h1>
      <p class="page-subtitle">${rx ? 'Xem các toa đã kê, người kê và hướng dẫn dùng thuốc theo từng hồ sơ.' : 'Xem chỉ định đang chờ và kết quả đã trả theo từng hồ sơ.'}</p></div>
    </div>
    <div class="ot-grid">
      <section class="card ot-records" aria-labelledby="ot-records-title">
        <div class="ot-panel-heading"><h2 class="card-title" id="ot-records-title">${patient ? 'Hồ sơ của tôi' : 'Hồ sơ được phân quyền'}</h2>${filterButton('list','Tìm và lọc hồ sơ')}</div>
        ${filterDialog('list','Tìm và lọc hồ sơ', `<div class="ot-filter" id="${patient?'ot-own-filter':'ot-filter'}" role="search" aria-label="Tìm hồ sơ">
          <label for="ot-record-query">Tìm hồ sơ</label><div><input type="search" id="ot-record-query" maxlength="100" aria-controls="ot-record-list"
            placeholder="${patient ? 'Mã hồ sơ, bác sĩ, ngày khám…' : 'Mã hồ sơ, tên bệnh nhân, mẫu khám…'}"></div>
          ${patient ? '' : '<label for="ot-patient-id">Mã bệnh nhân (chính xác)</label><div><input type="search" id="ot-patient-id" inputmode="numeric" maxlength="16" aria-controls="ot-record-list" placeholder="Ví dụ: 102"></div>'}
          ${dateRangeMarkup('ot-submitted',{},'Ngày gửi phiếu tiếp nhận')}
          <p class="ot-record-date-hint muted">Lọc hồ sơ theo ngày gửi phiếu, không phải ngày ${rx ? 'kê toa' : 'chỉ định xét nghiệm'}. Nếu lọc theo ngày, hồ sơ chưa có ngày gửi sẽ không xuất hiện.</p>
        </div>`)}
        <div id="ot-record-list" aria-live="polite"></div>
      </section>
      <section class="card ot-detail" id="ot-detail" aria-label="${cfg.section} theo hồ sơ"></section>
    </div>`;
  bindFilterPanel('list','Tìm và lọc hồ sơ',root);
  focusHeadingOrMain();
  const recordsBox = root.querySelector('#ot-record-list');
  const detail = root.querySelector('#ot-detail');

  async function loadDetail(record) {
    detailSearch?.cancel();
    detailAbort?.abort();
    detailAbort = new AbortController();
    const controller = detailAbort, key = String(record.medical_record_id);
    detail.innerHTML = `<div class="ot-panel-heading"><div><span class="ot-kicker">${e(formatRecordCode(key))}</span><h2 class="card-title">${cfg.section}</h2>
        <p class="muted">${e(record.patient_name || (patient ? user.name : 'Bệnh nhân'))}</p></div>
        <div class="ot-panel-actions">${filterButton('order','Tìm và lọc '+cfg.section.toLocaleLowerCase('vi'))}
        <button type="button" id="ot-open-record" class="btn btn-outline btn-sm">Mở hồ sơ</button></div></div>
      ${filterDialog('order','Tìm và lọc '+cfg.section.toLocaleLowerCase('vi'), `<div class="ot-filter" role="search" aria-label="Tìm trong hồ sơ đang chọn">
        <label for="ot-detail-query">${rx?'Tìm toa thuốc trong hồ sơ':'Tìm xét nghiệm trong hồ sơ'}</label>
        <div><input type="search" id="ot-detail-query" maxlength="100" aria-controls="ot-payload" placeholder="${rx?'Tên thuốc, mã toa, bác sĩ, ngày kê…':'Tên xét nghiệm, mã chỉ định, kết quả…'}"></div>
        <fieldset class="ot-date-range" aria-describedby="ot-date-hint">
          <legend>${rx?'Ngày kê hoặc ngày ghi nhận toa':'Ngày chỉ định xét nghiệm'}</legend>
          <div class="ot-date-fields">
            <label for="ot-date-from">Từ ngày<input id="ot-date-from" type="date" min="0001-01-01" max="9999-12-31" aria-controls="ot-payload"></label>
            <label for="ot-date-to">Đến ngày<input id="ot-date-to" type="date" min="0001-01-01" max="9999-12-31" aria-controls="ot-payload"></label>
          </div>
          <small class="muted" id="ot-date-hint">Để trống nếu không giới hạn. Mục chưa có ngày chỉ hiện khi không lọc theo ngày.</small>
          <button type="button" id="ot-date-clear" class="btn btn-outline btn-sm" hidden>Xóa khoảng ngày</button>
        </fieldset>
        ${rx?'':'<label for="ot-lab-filter">Trạng thái</label><select id="ot-lab-filter"><option value="all">Tất cả</option><option value="pending">Chờ kết quả</option><option value="ready">Đã có kết quả</option></select>'}
      </div>`)}<div id="ot-payload" aria-live="polite"></div>`;
    bindFilterPanel('order','Tìm và lọc '+cfg.section.toLocaleLowerCase('vi'),detail);
    detail.querySelector('#ot-open-record').onclick = () => {
      appState.viewCache.recordTabs[key] = cfg.tab;
      return navigate('/records/' + encodeURIComponent(key) + '?tab=' + cfg.tab, {origin: {type:'caller',label: 'Quay lại '+cfg.label.toLocaleLowerCase('vi'),path:cfg.path}});
    };
    const box = detail.querySelector('#ot-payload');
    const input = detail.querySelector('#ot-detail-query'), state=detail.querySelector('#ot-lab-filter');
    const from=detail.querySelector('#ot-date-from'),to=detail.querySelector('#ot-date-to');
    const clear=detail.querySelector('#ot-date-clear');
    let allLabs;
    const readRange=()=>({from:from.value,to:to.value,invalid:!from.validity.valid||!to.validity.valid});
    const readFilter=(p=1)=>({page:p, keyword:input.value.trim(), status:state?.value||'all',range:readRange()});
    const live = createLiveSearch({
      pending() { box.setAttribute('aria-busy','true'); box.innerHTML=searchSpinner(); },
      async run({page,keyword,status,range},{signal,isCurrent}) {
        if (!attached(box) || controller.signal.aborted || !isCurrent()) return;
        const rangeError=dateRangeError(range);
        if(rangeError) {
          box.setAttribute('aria-busy','false');
          box.innerHTML=`<p class="inline-notice notice-danger" role="alert">${e(rangeError)}</p>`;
          return;
        }
        if(rx || !allLabs) {
          const params = new URLSearchParams({history:'1',page:String(page)});
          if(keyword) params.set('keyword',keyword);
          if(range.from) params.set('date_from',range.from);
          if(range.to) params.set('date_to',range.to);
          const path=rx ? '/api/prescriptions/'+encodeURIComponent(key)+'?'+params : '/api/lab-results/'+encodeURIComponent(key);
          const res=await apiRequest(path, {signal:AbortSignal.any([controller.signal,signal,AbortSignal.timeout(10000)])})
            .catch(()=>({ok:false,message:'Máy chủ không trả dữ liệu đúng định dạng.'}));
          if(!attached(box) || controller.signal.aborted || !isCurrent()) return;
          box.setAttribute('aria-busy','false');
          if(!res.ok) {
            box.innerHTML=`<div class="inline-notice notice-danger" role="alert">${e(res.message || 'Chưa tải được dữ liệu.')}</div><button type="button" class="btn btn-outline btn-sm">Thử lại</button>`;
            box.querySelector('button').onclick=()=>live.schedule(readFilter(page),{immediate:true});
            return;
          }
          if(rx) {
            const legacy=!Array.isArray(res.data?.items)||typeof res.data?.has_more!=='boolean';
            const entries=legacy ? (res.data?.prescription_id ? [res.data] : []) : res.data.items;
            const rows=entries.filter(row=>dateInRange(rxDay(row),range)&&(!legacy||matchesCareSearch(keyword,
              [row.prescription_id,row.doctor_name,row.note,rxDay(row),readableDay(rxDay(row)),...(Array.isArray(row.items)?row.items:[]).map(i=>i.medicine_name)])));
            box.innerHTML=(legacy?'<p class="inline-notice notice-info">Máy chủ hiện chỉ trả về toa gần nhất của hồ sơ này.</p>':'')
              + (rows.length || !(keyword || range.from || range.to) ? prescriptionCards(rows) : '<p class="empty-state">Không có toa thuốc phù hợp với bộ lọc.</p>')
              + pager('rx',page,!legacy && res.data.has_more);
            bindPageJump(box,'ot-rx',target=>live.schedule(readFilter(target),{immediate:true}));
            for(const [suffix,step] of [['prev',-1],['next',1]]) box.querySelector('#ot-rx-'+suffix).onclick=()=>live.schedule(readFilter(page+step),{immediate:true});
            return;
          }
          allLabs = Array.isArray(res.data)?[...res.data].sort((a,b)=>(labDay(b)||'').localeCompare(labDay(a)||'')):[];
        }
        const matchingDays=allLabs.filter(row=>dateInRange(labDay(row),range)&&
          matchesCareSearch(keyword,[row.test_name,row.lab_request_id,row.result_value,row.unit,row.note,labState(row),labDay(row),readableDay(labDay(row))]));
        const readyCount=matchingDays.filter(resultReady).length;
        const matches=matchingDays.filter(row=>status==='all'||resultReady(row)===(status==='ready'));
        box.setAttribute('aria-busy','false');
        box.innerHTML=`<div class="ot-status" aria-label="Tình trạng trong phạm vi tìm kiếm"><span>${readyCount} đã có kết quả</span><span>${matchingDays.length-readyCount} đang chờ</span></div>`
          + labCards(matches.slice((page-1)*size,page*size))+pager('labs',page,matches.length>page*size,Math.max(1,Math.ceil(matches.length/size)));
        bindPageJump(box,'ot-labs',target=>live.schedule(readFilter(target),{immediate:true}));
        for(const [suffix,step] of [['prev',-1],['next',1]]) box.querySelector('#ot-labs-'+suffix).onclick=()=>live.schedule(readFilter(page+step),{immediate:true});
      }
    });
    detailSearch=live;
    bindSearchInput(input,()=>live.schedule(readFilter()));
    state?.addEventListener('change',()=>live.schedule(readFilter(),{immediate:true}));
    let previousDateFilter=JSON.stringify(readRange());
    const onDateChange=(moveFocus=false)=>{
      const filters=readFilter();
      const next=JSON.stringify(filters.range);
      if(next===previousDateFilter) return;
      previousDateFilter=next;
      clear.hidden=!filters.range.from&&!filters.range.to&&!filters.range.invalid;
      if(moveFocus) from.focus();
      const invalid=dateRangeError(filters.range);
      for(const field of [from,to]) {
        if(invalid) field.setAttribute('aria-invalid','true');
        else field.removeAttribute('aria-invalid');
      }
      live.schedule(filters);
    };
    for(const field of [from,to]) {
      field.addEventListener('input',()=>onDateChange());
      field.addEventListener('change',()=>onDateChange());
    }
    clear.addEventListener('click',()=>{from.value='';to.value='';onDateChange(true);});
    live.schedule(readFilter(),{immediate:true});
  }

  function pager(type,p,more,lastPage = more ? 10000 : p) {
    return `<div class="ot-pager" ${p === 1 && !more ? 'hidden' : ''}>
      <span>Trang ${p}</span>${pageJumpMarkup('ot-'+type,p,lastPage)}<button type="button" id="ot-${type}-prev" class="btn btn-outline btn-sm" ${p<=1 ? 'disabled' : ''}>Trước</button>
      <button type="button" id="ot-${type}-next" class="btn btn-outline btn-sm" ${more ? '' : 'disabled'}>Sau</button></div>`;
  }

  function paintRecords() {
    recordsBox.innerHTML = (records.length ? `<ul class="ot-record-list">${records.map((r) => `<li><button type="button" data-ot-record="${e(r.medical_record_id)}" aria-pressed="${String(String(r.medical_record_id)===String(selected?.medical_record_id))}">
      <span><strong>${e(formatRecordCode(r.medical_record_id))}</strong><small>${e(statusLabel(r.status))}</small></span>
      <span>${e(r.patient_name || (patient ? user.name : 'Bệnh nhân'))}</span><small class="ot-record-submitted">Gửi phiếu: ${readableDay(clinicDay(r.intake_submitted_at))}</small></button></li>`).join('')}</ul>` : '<p class="empty-state">Không có hồ sơ phù hợp.</p>')
      + pager('records',recordPage,recordTotal > recordPage * size,Math.max(1,Math.ceil(recordTotal/size)));
    for (const button of recordsBox.querySelectorAll('[data-ot-record]')) {
      button.onclick = () => {
        selected = records.find((r) => String(r.medical_record_id) === button.dataset.otRecord);
        selectedId = button.dataset.otRecord;
        for (const b of recordsBox.querySelectorAll('[data-ot-record]')) b.setAttribute('aria-pressed',String(b===button));
        void loadDetail(selected);
      };
    }
    bindPageJump(recordsBox,'ot-records',page=>scheduleRecords(page,true));
    recordsBox.querySelector('#ot-records-prev').onclick = () => scheduleRecords(recordPage-1,true);
    recordsBox.querySelector('#ot-records-next').onclick = () => scheduleRecords(recordPage+1,true);
  }

  async function loadRecords(page = 1) {
    detailAbort?.abort();
    recordAbort?.abort();
    recordAbort = new AbortController();
    const controller = recordAbort;
    recordsBox.setAttribute('aria-busy','true');
    recordsBox.innerHTML = searchSpinner();
    detail.innerHTML = '<p class="empty-state">Chọn một hồ sơ để xem chi tiết.</p>';
    const query = new URLSearchParams({page:String(page),limit:String(size)});
    if (patientFilter) query.set('patient_id',patientFilter);
    if (recordKeyword) query.set('keyword',recordKeyword);
    if (submittedRange.from) query.set('submitted_from', submittedRange.from);
    if (submittedRange.to) query.set('submitted_to', submittedRange.to);
    const path = patient ? '/api/medical_records/patients/'+encodeURIComponent(user.id) : '/api/medical_records/all?'+query;
    const res = patient && ownRecords ? {ok:true,data:ownRecords} : await apiRequest(path, {signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])})
      .catch(()=>({ok:false,message:'Máy chủ không trả dữ liệu đúng định dạng.'}));
    if (!attached(recordsBox) || controller.signal.aborted) return;
    recordsBox.setAttribute('aria-busy','false');
    if (!res.ok) {
      recordsBox.innerHTML = `<div class="inline-notice notice-danger" role="alert">${e(res.message || 'Chưa tải được hồ sơ.')}</div><button type="button" class="btn btn-outline btn-sm">Thử lại</button>`;
      recordsBox.querySelector('button').onclick = () => loadRecords(page);
      return;
    }
    const data = res.data;
    const items = Array.isArray(patient ? data : data?.items) ? (patient ? data : data.items) : [];
    // An older backend ignores unrecognized query keys. Never present its
    // unfiltered, already-paged result as the requested date range.
    const supportsRange = patient
      ? items.every(row=>Object.hasOwn(row,'intake_submitted_at'))
      : data?.submitted_range_applied === true;
    if ((submittedRange.from || submittedRange.to) && !supportsRange) {
      recordsBox.innerHTML = '<p role="alert" class="inline-notice notice-warn">Máy chủ chưa hỗ trợ lọc hồ sơ theo ngày gửi. Xóa khoảng ngày để xem danh sách.</p>';
      return;
    }
    if (patient) ownRecords=items;
    const matches=patient ? items.filter(r=>dateInRange(r.intake_submitted_at,submittedRange)&&matchesCareRecord(r,recordKeyword)) : items;
    recordPage = page;
    recordTotal = patient ? matches.length : (Number(data?.total) || items.length);
    records = patient ? matches.slice((page-1)*size,page*size) : items;
    selected = records.find(r=>String(r.medical_record_id)===selectedId) || records[0] || null;
    selectedId = selected ? String(selected.medical_record_id) : undefined;
    paintRecords();
    if (selected) await loadDetail(selected);
  }

  const idInput=root.querySelector('#ot-patient-id'), textInput=root.querySelector('#ot-record-query');
  const recordSearch=createLiveSearch({
    pending() {
      recordAbort?.abort(); detailSearch?.cancel(); detailAbort?.abort();
      selected=null; records=[]; recordsBox.setAttribute('aria-busy','true'); recordsBox.innerHTML=searchSpinner();
      detail.innerHTML='<p class="empty-state">Chọn một hồ sơ để xem chi tiết.</p>';
    },
    run({p,id,word,range},{isCurrent}) {
      if(!isCurrent() || !attached(recordsBox)) return;
      const error=dateRangeError(range);
      if(error) {
        recordsBox.setAttribute('aria-busy','false');
        recordsBox.innerHTML=`<p role="alert" class="inline-notice notice-danger">${e(error)}</p>`;
        return;
      }
      if(id && (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id)<=0)) {
        recordsBox.setAttribute('aria-busy','false');
        recordsBox.innerHTML='<p role="status" class="inline-notice">Nhập mã bệnh nhân là số nguyên dương.</p>';
        return;
      }
      patientFilter=id; recordKeyword=word; return loadRecords(p);
    }
  });
  function scheduleRecords(p=1,immediate=false) {recordSearch.schedule({p,id:idInput?.value.trim()||'',word:textInput.value.trim(),range:submittedRange},{immediate});}
  bindDateRange(root,'ot-submitted',range=>{submittedRange=range;scheduleRecords();});
  bindSearchInput(textInput,()=>scheduleRecords());
  if(idInput) bindSearchInput(idInput,()=>scheduleRecords());
  await loadRecords();
}
