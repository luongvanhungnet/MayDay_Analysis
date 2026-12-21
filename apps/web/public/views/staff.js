import {newestRecordRows} from '../list-order.js';
import {bindPageJump, paginationControls} from '../page-jump.js';
import {bindSearchFold, searchFoldButton, searchFoldPanel} from '../search-fold.js';
import {bindSearchInput, createLiveSearch, matchesSearch, preserveSearchFocus, searchSpinner} from '../live-search.js';
import {bindDateRange,dateInRange,dateRangeError,dateRangeMarkup} from '../date-range.js';
import {doctorDisplay} from './doctor-label.js';
import {formatMilestone} from './record-timeline.js';
import { attachListPagination, examDetails, followUpBadge, listPage, listPageControls, patientDemographics, sortPatientRows } from './patient.js';
import {
  apiRequest,
  escapeHtml,
  formatRecordCode,
  maskPhone,
  statusLabel,
  showToast,
  openDialog,
  dialogDetails,
  renderSkeleton,
} from '../api.js';
import {
  appState,
  navigate,
  goBackToOrigin,
  getCurrentOrigin,
  clearDirtyGuard,
  focusHeadingOrMain,
} from '../router.js';

const staffSearchIcon = new URL('../figma-ui/staff-search.svg', import.meta.url).href;
const staffArrowIcon = new URL('../figma-ui/staff-arrow.svg', import.meta.url).href;
const staffCalendarIcon = new URL('../figma-ui/staff-calendar.svg', import.meta.url).href;
const staffSearchControl = input => `<span class="md-staff-search-control"><img src="${staffSearchIcon}" alt="">${input}</span>`;
const staffArrow = `<img src="${staffArrowIcon}" alt="">`;
const dateOrderChoices=[['newest','Mới nhất trước'],['oldest','Cũ nhất trước']];
const directoryDefaultSort='newest';
const directoryOrderChoices=[['newest','Tài khoản mới nhất trước'],['oldest','Tài khoản cũ nhất trước'],['name_asc','Tên A–Z'],['name_desc','Tên Z–A']];
function sortingField(id,choices,value){
  return `<div class="field"><label for="${id}">Sắp xếp</label><select id="${id}">${choices.map(([key,label])=>
    `<option value="${key}"${value===key?' selected':''}>${label}</option>`).join('')}</select></div>`;
}
const staffLastExam = value => {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return formatMilestone(value);
};

function startPatientIntake(patientId, origin, patientSummary = null) {
  appState.drafts.intake = {
    intakeToken: `int_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    step: 'screening',
    screeningAnswers: {},
    classification: null,
    template: null,
    answers: {},
    selectedFiles: [],
    createdRecord: null,
    attachState: [],
    selectedAnswerId: null,
    focusSectionId: null,
    forPatientId: Number(patientId),
    patientSummary,
    origin,
    hasFormInHistory: false,
  };
  return navigate('/patient/intake', {origin});
}

function queueResults(items, total, status, pagination, unfilteredWaiting) {
  return `
    <div class="admin-queue-result-heading">
      <h2 class="card-title">${escapeHtml(status)}</h2>
      <span class="muted">${total.toLocaleString('vi-VN')} hồ sơ</span>
    </div>
    ${items.length ? `
      <table class="admin-queue-table" role="table">
        <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">Bệnh nhân</th>
          <th scope="col" role="columnheader">Trạng thái và bác sĩ</th>
          <th scope="col" role="columnheader">Mốc thời gian</th>
          <th scope="col" role="columnheader"><span class="sr-only">Thao tác</span></th>
        </tr></thead>
        <tbody role="rowgroup">${items.map(record => {
          const id = escapeHtml(record.medical_record_id);
          const code = escapeHtml(formatRecordCode(record.medical_record_id));
          const name = escapeHtml(record.patient_name || 'Bệnh nhân');
          const template = record.template_name || record.template_id;
          const examDate = record.exam_date || record.exam_started_at;
          return `<tr role="row">
            <td role="cell">
              ${record.patient_id == null ? `<strong>${name}</strong>` : `
                <button type="button" class="admin-queue-patient" data-queue-patient="${escapeHtml(record.patient_id)}"
                  aria-label="Lịch sử khám của ${name}">${name}</button>`}
              <span class="admin-queue-meta"><strong class="mono">${code}</strong>${template ? ` · ${escapeHtml(template)}` : ''}</span>
            </td>
            <td role="cell">
              <span class="badge badge-${escapeHtml(record.status)}">${escapeHtml(statusLabel(record.status))}</span>
              <span class="admin-queue-meta">${escapeHtml(doctorDisplay(record))}</span>
            </td>
            <td role="cell">
              <span class="admin-queue-time">${record.intake_submitted_at ? `Gửi phiếu · ${escapeHtml(staffLastExam(record.intake_submitted_at))}` : 'Chưa ghi nhận ngày gửi phiếu'}</span>
              ${examDate ? `<span class="admin-queue-meta">Khám · ${escapeHtml(staffLastExam(examDate))}</span>` : ''}
              ${record.follow_up_date ? `<span class="admin-queue-meta">${followUpBadge(record)}</span>` : ''}
            </td>
            <td role="cell"><button type="button" class="btn btn-outline btn-sm" data-open-record-btn="${id}"
              aria-label="Mở hồ sơ ${code}">Mở hồ sơ ${staffArrow}</button></td>
          </tr>`;
        }).join('')}</tbody>
      </table>${pagination}` : `
      <p class="empty-state">${unfilteredWaiting ? 'Hiện không có hồ sơ chờ tiếp nhận.' : 'Không có hồ sơ phù hợp.'}</p>`}`;
}

// =========================================================================
// 1. Staff Queue (ĐD, BS, QT · GET /api/medical_records/all)
// =========================================================================
export async function renderStaffQueueView(root) {
  clearDirtyGuard();
  const user = appState.user;
  const isAdmin = user.role === 'admin';
  const isDoctor = user.role === 'doctor';
  // Nurses share the doctor/admin workspace: same status chips, table and paging.
  const usesStatusFilters = isAdmin || isDoctor || user.role === 'nurse';
  const cache = appState.viewCache[isAdmin ? 'adminQueue' : isDoctor ? 'doctorQueue' : 'queue'];
  const PAGE_LIMIT = usesStatusFilters ? 10 : 6;
  const queueOrigin = {type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue'};
  let data = null;
  let submitted=cache.submitted || {from:'',to:''};

  const statusOptions = [
    { val: 'active', label: 'Tất cả (trừ đã hủy)' },
    { val: 'pending', label: 'Chờ tiếp nhận' },
    { val: 'in_progress', label: 'Đang khám' },
    { val: 'completed', label: 'Đã hoàn tất' },
    { val: 'cancelled', label: 'Đã hủy' },
    { val: 'draft', label: 'Bản nháp' },
  ];

  const loadQueue = createLiveSearch({
    pending() {
      const box=root.querySelector('#q-results');
      if (box) {box.setAttribute('aria-busy','true');box.innerHTML=searchSpinner();}
    },
    async run({page,status,keyword,from,to,sort},{signal,isCurrent}) {
      const qs=new URLSearchParams({page:String(page),limit:String(PAGE_LIMIT)});
      if(status!=='active') qs.set('status',status);
      if(keyword.trim()) qs.set('keyword',keyword.trim());
      if(from) qs.set('submitted_from',from);
      if(to) qs.set('submitted_to',to);
      if(sort==='oldest') qs.set('sort',sort);
      const box=root.querySelector('#q-results');
      if (!box?.isConnected) return false;
      const res=await apiRequest(`/api/medical_records/all?${qs}`,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
      if(!isCurrent() || !box.isConnected || appState.user!==user || location.pathname!=='/staff/queue') return false;
      box.removeAttribute('aria-busy');
      const missingDateSupport=res.ok && (from||to) && res.data?.submitted_range_applied!==true;
      const missingSort=res.ok && sort==='oldest' && res.data?.sort_applied!==sort;
      if(!res.ok || missingDateSupport || missingSort) {
        const message=missingDateSupport?'Máy chủ chưa hỗ trợ lọc theo ngày gửi phiếu. Dùng “Xóa bộ lọc” để xem danh sách hoặc thử lại sau.'
          :missingSort?'Máy chủ chưa hỗ trợ sắp xếp cũ nhất trước. Chọn mới nhất trước để xem danh sách.':res.message;
        box.innerHTML=`<div class="live-search-errors"><div class="inline-notice notice-danger" role="alert">${escapeHtml(message)}</div><button type="button" id="btn-q-retry" class="btn btn-outline btn-sm">Thử lại</button></div>`;
        box.querySelector('#btn-q-retry').onclick=()=>load();
        return false;
      }
      data=res.data || {items:[],total:0,page:1};
      const lastPage = Math.max(1, Math.ceil(Number(data.total ?? 0) / PAGE_LIMIT));
      if (usesStatusFilters && page > lastPage) {
        cache.page = lastPage;
        return load();
      }
      cache.page=Number(data.page||page);
      renderResults();
      return true;
    },
  });
  const load=(immediate=true)=>{
    const error=dateRangeError(submitted);
    if(error) {
      loadQueue.cancel();
      const box=root.querySelector('#q-results');
      box.removeAttribute('aria-busy');
      box.innerHTML=`<div class="inline-notice notice-danger" role="alert">${escapeHtml(error)}</div>`;
      return false;
    }
    return loadQueue.schedule({page:cache.page||1,status:cache.status,keyword:cache.keyword||'',
      from:submitted.from,to:submitted.to,sort:cache.sort??'newest'},{immediate});
  };

  function openQueueItem(path) {
    cache.scrollY = window.scrollY;
    return navigate(path, {origin: queueOrigin});
  }

  function renderFilters() {
    const searchField = `<div class="field md-staff-keyword">
      <label for="q-filter-patient">Tìm hồ sơ</label>
      ${staffSearchControl(`<input id="q-filter-patient" type="search" maxlength="100" autocomplete="off" value="${escapeHtml(cache.keyword||'')}" placeholder="Tên bệnh nhân, bác sĩ, mã hồ sơ hoặc mẫu phiếu" />`)}
    </div>`;
    const sortField = sortingField('q-filter-sort',dateOrderChoices,cache.sort??'newest');
    const dateFields = dateRangeMarkup('q-sent',submitted,'Ngày gửi phiếu',{showClear:false});
    const clearButton = `<button type="button" id="btn-q-clear" class="btn ${usesStatusFilters ? 'btn-ghost' : 'btn-outline'} btn-sm">Xóa bộ lọc</button>`;
    const dateHint = 'Chỉ lọc hồ sơ có ngày gửi phiếu (giờ Việt Nam).';
    root.innerHTML = `
      <section class="md-staff-view md-staff-queue${usesStatusFilters ? ' md-filtered-queue' : ''}">
      <div class="page-header md-staff-page-heading">
        <div class="page-header-left">
          ${usesStatusFilters ? '' : '<p class="md-staff-eyebrow">Điều phối khám</p>'}
          <h1 class="page-title">Hàng đợi khám</h1>
          <p class="page-subtitle">
            ${
              appState.user.role === 'nurse'
                ? 'Điều dưỡng rà soát hồ sơ và bàn giao cho Bác sĩ qua cùng hàng đợi và mã hồ sơ.'
                : appState.user.role === 'doctor'
                  ? 'Bác sĩ tiếp nhận hồ sơ chờ khám, xử lý chỉ định và hoàn tất lượt khám.'
                  : 'Theo dõi hồ sơ chờ tiếp nhận và tra cứu lịch sử khám.'
            }
          </p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-queue-reload" class="btn btn-outline btn-sm">Tải lại</button>
          ${isDoctor ? `<button type="button" id="btn-open-patient-search" class="btn btn-primary btn-sm">Danh sách bệnh nhân</button>` : ''}
        </div>
        ${usesStatusFilters ? '' : searchFoldButton('queue','Tìm trong hàng đợi khám')}
      </div>

      ${usesStatusFilters ? `
      <div class="card admin-queue-workspace">
        <div class="admin-queue-toolbar">
          <div class="admin-queue-statuses" role="group" aria-label="Trạng thái hồ sơ">
            ${statusOptions.map(({val,label}) => `
              <button type="button" class="admin-queue-status" data-queue-status="${val}"
                aria-pressed="${cache.status===val}" aria-controls="q-results">${escapeHtml(label)}</button>`).join('')}
          </div>
          <form id="q-filter-form" role="search" aria-label="Tìm và lọc hồ sơ">
            <div class="admin-queue-search">
              ${searchField}${sortField}
              <button type="button" class="btn btn-outline btn-sm" id="q-date-toggle" aria-expanded="false" aria-controls="q-date-panel">Ngày gửi phiếu</button>
              ${clearButton}
            </div>
            <div id="q-date-panel" class="admin-queue-filters" hidden>
              ${dateRangeMarkup('q-sent',submitted,'Khoảng ngày gửi phiếu')}
              <p class="muted filter-context-help">${dateHint}</p>
            </div>
            <p class="admin-queue-filter-summary" id="q-active-filters" hidden></p>
          </form>
        </div>
        <div id="q-results" aria-live="polite"></div>
      </div>` : searchFoldPanel('queue',`<div class="card md-staff-filter">
        <form class="filter-bar live-search-filter" role="search" id="q-filter-form" aria-label="Bộ lọc hàng đợi khám" aria-describedby="q-filter-help">
          ${searchField}
          <div class="field">
            <label for="q-filter-status">Trạng thái</label>
            <select id="q-filter-status">
              ${statusOptions
                .map((o) => `<option value="${o.val}" ${cache.status === o.val ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
                .join('')}
            </select>
          </div>
          ${sortField}
          ${clearButton}
          ${dateFields}
        </form>
        <p class="muted filter-context-help" id="q-filter-help">Tự lọc khi nhập. Khoảng ngày tính theo giờ Việt Nam và chỉ gồm hồ sơ đã ghi nhận lúc gửi phiếu.</p>
      </div>`) + '<div id="q-results"></div>'}
      </section>`;
    focusHeadingOrMain();
    root.querySelector('#btn-queue-reload').addEventListener('click', async () => {
      if (await load()) showToast('Đã tải lại hàng đợi khám', 'success');
    });

    root.querySelector('#btn-open-patient-search')?.addEventListener('click', () => {
      navigate('/staff/patients', {
        origin: { type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue' },
      });
    });

    if (!usesStatusFilters) bindSearchFold(root,'queue');
    const keyword=root.querySelector('#q-filter-patient');
    const status=root.querySelector('#q-filter-status');
    const sort=root.querySelector('#q-filter-sort');
    const advancedLabel = root.querySelector('#q-active-filters');
    const dateToggle = root.querySelector('#q-date-toggle');
    const datePanel = root.querySelector('#q-date-panel');
    dateToggle?.addEventListener('click', () => {
      datePanel.hidden = !datePanel.hidden;
      dateToggle.setAttribute('aria-expanded', String(!datePanel.hidden));
      updateAdvancedLabel();
    });
    const updateAdvancedLabel = () => {
      if (!advancedLabel) return;
      const {from, to} = submitted;
      advancedLabel.hidden = !datePanel.hidden || Boolean(dateRangeError(submitted)) || !(from || to);
      advancedLabel.textContent = from && to ? `Ngày gửi phiếu từ ${staffLastExam(from)} đến ${staffLastExam(to)}`
        : from ? `Ngày gửi phiếu từ ${staffLastExam(from)}` : to ? `Ngày gửi phiếu đến ${staffLastExam(to)}` : '';
    };
    const onFilter=()=>{
      if (status) cache.status=status.value;
      cache.keyword=keyword.value;cache.sort=sort.value;cache.page=1;
      updateAdvancedLabel();
      return load(false);
    };
    root.querySelector('#q-filter-form').addEventListener('submit',e=>e.preventDefault());
    bindSearchInput(keyword,onFilter);
    status?.addEventListener('change',onFilter);
    const statusButtons = root.querySelectorAll('[data-queue-status]');
    statusButtons.forEach(button => button.addEventListener('click', () => {
      if (button.dataset.queueStatus === cache.status) return;
      cache.status = button.dataset.queueStatus;
      cache.page = 1;
      statusButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      void load();
    }));
    sort.addEventListener('change',onFilter);
    const resetSubmitted=bindDateRange(root,'q-sent',range=>{
      submitted=range;
      // Keep valid filters on route return, not partially typed native date inputs.
      if(!dateRangeError(range)) cache.submitted={from:range.from,to:range.to};
      cache.page=1;
      updateAdvancedLabel();
      void load(false);
    });
    root.querySelector('#btn-q-clear').onclick=()=>{
      if (status) cache.status=status.value='active';
      cache.sort=sort.value='newest';
      cache.keyword=keyword.value='';
      keyword.dispatchEvent(new Event('live-search-reset'));
      // The date helper resets its own deduplication state and requests fresh page 1.
      resetSubmitted();
    };
    updateAdvancedLabel();

  }

  function renderResults(){
    const items = Array.isArray(data?.items) ? data.items : [];
    const total = Number(data?.total ?? items.length);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
    const currentStatusLabel = statusOptions.find((o) => o.val === cache.status)?.label || cache.status;

    const pagination = `<nav class="pagination" aria-label="Phân trang hàng đợi">
      <span>Trang ${cache.page}/${totalPages}${usesStatusFilters ? '' : ` (Tổng ${total} hồ sơ)`}</span>
      ${paginationControls('q', cache.page, totalPages)}
    </nav>`;
    root.querySelector('#q-results').innerHTML=usesStatusFilters
      ? queueResults(items, total, currentStatusLabel, totalPages > 1 ? pagination : '', cache.status === 'pending' && !cache.keyword.trim() && !submitted.from && !submitted.to)
      : `
      <div class="card md-staff-table-card">
        <div class="card-header">
          <h2 class="card-title">Danh sách tiếp nhận</h2>
          <span class="muted">${total} hồ sơ · ${escapeHtml(currentStatusLabel)}</span>
        </div>

        ${
          items.length === 0
            ? `<div class="empty-state">Không có hồ sơ nào khớp bộ lọc hiện tại.</div>`
            : `
          <!-- Desktop Table -->
          <div class="table-wrap desktop-table-only">
            <table class="data-table">
              <thead>
                <tr>
                  <th scope="col">Bệnh nhân</th>
                  <th scope="col">Mã hồ sơ</th>
                  <th scope="col">Gửi phiếu</th>
                  <th scope="col">Lượt khám</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col"><span class="sr-only">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                ${items
                  .map(
                    (r) => `
                  <tr class="clickable" data-open-record="${escapeHtml(r.medical_record_id)}">
                    <td><strong>${escapeHtml(r.patient_name)}</strong> <span class="muted">(#${escapeHtml(r.patient_id)})</span>
                      <div class="muted">${escapeHtml(patientDemographics(r))}</div>
                    </td>
                    <td><strong class="mono">${escapeHtml(formatRecordCode(r.medical_record_id))}</strong>
                      ${r.template_id ? `<small class="md-staff-table-line muted">${escapeHtml(r.template_id)}</small>` : ''}</td>
                    <td>${escapeHtml(staffLastExam(r.intake_submitted_at))}</td>
                    <td><div>${escapeHtml(examDetails({...r,intake_submitted_at:null}))}</div><div>${followUpBadge(r)}</div></td>
                    <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span>
                      <small class="md-staff-table-line muted">${escapeHtml(doctorDisplay(r))}</small></td>
                    <td><div class="queue-record-actions">
                      <button type="button" class="btn btn-ghost btn-sm" data-preview-visit="${escapeHtml(r.medical_record_id)}">Xem nhanh</button>
                      <button type="button" class="btn btn-ghost btn-sm md-staff-row-arrow queue-row-open" data-open-record-btn="${escapeHtml(r.medical_record_id)}" aria-label="Mở hồ sơ ${escapeHtml(formatRecordCode(r.medical_record_id))}">${staffArrow}</button>
                    </div></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>

          <!-- Mobile Single-Column Cards -->
          <div class="card-list mobile-cards-only">
            ${items
              .map(
                (r) => `
              <div class="list-card">
                <div class="list-card-row">
                  <strong class="mono">${escapeHtml(formatRecordCode(r.medical_record_id))}</strong>
                  <span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span>
                </div>
                <div><strong>${escapeHtml(r.patient_name)}</strong> · <span class="mono">${escapeHtml(r.template_id || '—')}</span></div>
                <div class="muted">${escapeHtml(patientDemographics(r))}</div>
                <div class="muted">Gửi phiếu: ${escapeHtml(staffLastExam(r.intake_submitted_at))}</div>
                <div class="muted">${escapeHtml(doctorDisplay(r))} · ${escapeHtml(examDetails({...r,intake_submitted_at:null}))}</div>
                <div>${followUpBadge(r)}</div>
                <div class="page-actions" style="margin-top:4px;">
                  <button type="button" class="btn btn-outline btn-sm" data-preview-visit="${escapeHtml(r.medical_record_id)}">Xem nhanh lượt khám</button>
                  <button type="button" class="btn btn-primary btn-sm btn-block" data-open-record-btn="${escapeHtml(r.medical_record_id)}">Mở hồ sơ ${escapeHtml(formatRecordCode(r.medical_record_id))}</button>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        `
        }

        ${pagination}
      </div>`;
    if(cache.scrollY){window.scrollTo(0,cache.scrollY);cache.scrollY=0;}
    const openRecord = recId => openQueueItem(`/records/${encodeURIComponent(recId)}`);
    const openHistory = patientId => openQueueItem(`/staff/patients/${encodeURIComponent(patientId)}`);

    root.querySelectorAll('[data-open-record-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openRecord(btn.dataset.openRecordBtn);
      });
    });

    root.querySelectorAll('[data-queue-patient]').forEach(btn => {
      btn.addEventListener('click', () => openHistory(btn.dataset.queuePatient));
    });

    root.querySelectorAll('[data-preview-visit]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        const visit = items.find((item) => String(item.medical_record_id) === btn.dataset.previewVisit);
        if (!visit) return;
        const actions = [{label: 'Mở lượt khám', variant: 'btn-primary', onClick: () => { openRecord(visit.medical_record_id); }}];
        if (visit.patient_id != null) actions.unshift({
          label: 'Hồ sơ bệnh nhân',
          variant: 'btn-outline',
          onClick: () => { void openHistory(visit.patient_id); },
        });
        openDialog({
          title: visit.patient_name || 'Bệnh nhân',
          kicker: 'Lượt khám',
          description: formatRecordCode(visit.medical_record_id),
          size: 'preview',
          opener: btn,
          dismissOnBackdrop: true,
          bodyHtml: `<span class="badge badge-${escapeHtml(visit.status)}">${escapeHtml(statusLabel(visit.status))}</span>${dialogDetails([
            ['Lần khám', examDetails(visit)],
            ['Mẫu phiếu', visit.template_name || visit.template_id || '—'],
            ['Bác sĩ phụ trách', doctorDisplay(visit)],
          ])}`,
          footerButtons: actions,
        });
      });
    });

    root.querySelectorAll('tr[data-open-record]').forEach((tr) => {
      tr.addEventListener('click', () => {
        openRecord(tr.dataset.openRecord);
      });
    });

    bindPageJump(root,'q',async page=>{cache.page=page; await load(); root.querySelector('#q-page-number')?.focus();});
    root.querySelector('#q-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });
    root.querySelector('#q-next')?.addEventListener('click', async () => {
      cache.page = Math.min(totalPages, cache.page + 1);
      await load();
    });
  };

  renderFilters();
  await load();
}

// =========================================================================
// 2. Branch-scoped doctor patient directory & create patient
// =========================================================================
export async function renderPatientSearchView(root, { forceReadback = false } = {}) {
  clearDirtyGuard();
  if (appState.user.role !== 'doctor') {
    root.innerHTML = `
      <div class="back-bar"><button type="button" id="btn-ps-back" class="btn btn-outline btn-sm">← Quay lại hàng đợi</button></div>
      <div class="inline-notice notice-danger" role="alert">Danh sách bệnh nhân chỉ dành cho vai trò Bác sĩ.</div>
    `;
    root.querySelector('#btn-ps-back').addEventListener('click', () => navigate('/staff/queue'));
    return;
  }

  const fixture = appState.fixtureConfig.patientSearchFixture;

  const cache = appState.viewCache.patientSearch;
  const directoryOrigin = {type:'patient-search', label:'Quay lại danh sách bệnh nhân', path:'/staff/patients'};
  let filterOpen = cache.directoryFilterOpen === true;
  let createDraft = { full_name: '', phone: '', gender: fixture ? 'female' : '', year_of_birth: fixture ? '1994' : '', extra: {} };

  const PAGE_LIMIT = 6;
  const filterCount = () => Number(cache.gender !== 'all') + Number(Boolean(cache.minYear || cache.maxYear));
  const activeFilters = () => ({
    keyword: cache.keyword.trim(),
    gender: cache.gender,
    sort: cache.sort??directoryDefaultSort,
    min_year: cache.minYear ? Number(cache.minYear) : null,
    max_year: cache.yearMode === 'range' && cache.maxYear ? Number(cache.maxYear) : null,
  });
  const currentUser=appState.user;
  let selection = null, detailRequest = null, historyPage = 1;
  const patientFactsMarkup = (patient, profile) => [
    ['Mã tài khoản', `#${patient.patient_id}`],
    ['Điện thoại', patient.phone_masked || (profile?.phone ? maskPhone(profile.phone) : '')],
    ['Ngày sinh', profile?.date_of_birth ? staffLastExam(profile.date_of_birth) : ''],
    ['Mã HIS', profile?.his_code || patient.his_id],
    ['Địa chỉ', [profile?.hamlet_address, profile?.commune_address, profile?.city_address].filter(Boolean).join(', ')],
  ].filter(([,value])=>value).map(([label,value])=>
    `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
  function drawPatientDetail() {
    const panel = root.querySelector('#ps-detail');
    if (!panel) return;
    const selected = cache.selectedPatientId;
    root.querySelectorAll('[data-pick-patient]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.pickPatient === selected)));
    if (!selection) {
      panel.innerHTML = '<div class="ps-detail-empty"><h2 class="card-title">Thông tin bệnh nhân</h2><p class="muted">Chọn một bệnh nhân để xem thông tin và lịch sử khám.</p></div>';
      return;
    }
    const {patient, state, records, profile, error} = selection;
    const name = patient.full_name || 'Bệnh nhân';
    const demographics = patientDemographics(patient,{knownOnly:true});
    const page = listPage(records, historyPage, 6);
    panel.innerHTML = `
      <div class="ps-detail-head">
        <div><h2 class="page-title" id="ps-detail-name">${escapeHtml(name)}</h2>
          ${demographics ? `<p class="muted">${escapeHtml(demographics)}</p>` : ''}</div>
        <button type="button" id="ps-create-intake" class="btn btn-primary btn-sm" ${state === 'ready' ? '' : 'disabled'}>Tạo phiếu khám</button>
      </div>
      <dl class="ps-detail-facts">${patientFactsMarkup(patient,profile)}</dl>
      <section class="ps-detail-history" aria-labelledby="ps-history-heading" aria-busy="${state === 'loading'}">
        <div class="ps-history-heading"><h3 id="ps-history-heading" class="card-title">Lịch sử khám</h3>
          ${state === 'ready' ? `<span class="muted">${records.length.toLocaleString('vi-VN')} hồ sơ</span>` : ''}</div>
        ${state === 'loading' ? searchSpinner('Đang tải lịch sử khám…') : state === 'error'
          ? `<p class="inline-notice notice-danger" role="alert">${escapeHtml(error)}</p><button type="button" id="ps-detail-retry" class="btn btn-outline btn-sm">Thử lại</button>`
          : page.items.length ? `<ul class="ps-history-rows" role="list">${page.items.map(record=>{
            const code = formatRecordCode(record.medical_record_id);
            const examDate = record.exam_date || record.exam_started_at;
            return `<li>
              <div><strong class="mono">${escapeHtml(code)}</strong>
                ${record.template_name || record.template_id ? `<span class="ps-history-meta">${escapeHtml(record.template_name || record.template_id)}</span>` : ''}</div>
              <div><span class="badge badge-${escapeHtml(record.status)}">${escapeHtml(statusLabel(record.status))}</span>
                <span class="ps-history-meta">${escapeHtml(doctorDisplay(record))}</span></div>
              <div><span>${examDate ? `Khám · ${escapeHtml(staffLastExam(examDate))}`
                : record.intake_submitted_at ? `Gửi phiếu · ${escapeHtml(staffLastExam(record.intake_submitted_at))}` : 'Chưa ghi nhận ngày khám'}</span>
                ${record.follow_up_date ? `<span class="ps-history-meta">${followUpBadge(record)}</span>` : ''}</div>
              <button type="button" class="btn btn-outline btn-sm" data-ps-open-record="${escapeHtml(record.medical_record_id)}"
                aria-label="Mở hồ sơ ${escapeHtml(code)}">Mở hồ sơ</button>
            </li>`;
          }).join('')}</ul>${page.totalPages > 1 ? listPageControls(page,'ps-history','Phân trang lịch sử khám') : ''}`
          : '<p class="muted ps-history-empty">Chưa có hồ sơ khám trong phạm vi được phép xem.</p>'}
      </section>`;
    panel.querySelector('#ps-detail-retry')?.addEventListener('click',()=>void selectPatient(patient,{retry:true}));
    panel.querySelector('#ps-create-intake')?.addEventListener('click',()=>{
      cache.scrollY=window.scrollY;
      void startPatientIntake(patient.patient_id,directoryOrigin,{name:patient.full_name,
        detail:[{male:'Nam',female:'Nữ',other:'Khác'}[patient.gender],patient.year_of_birth?`Sinh năm ${patient.year_of_birth}`:'',`#${patient.patient_id}`].filter(Boolean).join(' · ')});
    });
    panel.querySelectorAll('[data-ps-open-record]').forEach(button=>button.addEventListener('click',()=>{
      cache.scrollY=window.scrollY;
      void navigate(`/records/${encodeURIComponent(button.dataset.psOpenRecord)}`,{origin:directoryOrigin});
    }));
    attachListPagination(panel,'ps-history',delta=>{historyPage=cache.selectedHistoryPage=page.current+delta;},drawPatientDetail);
  }

  async function selectPatient(patient, {retry=false} = {}) {
    const id = patient ? String(patient.patient_id) : null;
    if (!retry && id != null && selection && String(selection.patient.patient_id) === id) {
      drawPatientDetail();
      return;
    }
    detailRequest?.abort();
    historyPage = cache.selectedPatientId === id ? cache.selectedHistoryPage || 1 : 1;
    cache.selectedPatientId = id;
    cache.selectedHistoryPage = historyPage;
    selection = patient ? {patient, state:'loading', records:[], profile:null, error:''} : null;
    drawPatientDetail();
    if (!patient) return;
    const controller = detailRequest = new AbortController();
    const current = () => detailRequest === controller && !controller.signal.aborted &&
      appState.user === currentUser && location.pathname === '/staff/patients';
    const res = await apiRequest(`/api/medical_records/patients/${encodeURIComponent(id)}`, {
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]),
    });
    if (!current()) return;
    if (!res.ok || !Array.isArray(res.data)) {
      Object.assign(selection,{state:'error',error:res.ok ? 'Máy chủ không trả lịch sử khám.' : res.message});
      drawPatientDetail();
      return;
    }
    const records = newestRecordRows(res.data.filter(record => record.patient_id == null || String(record.patient_id) === id));
    Object.assign(selection,{state:'ready',records});
    drawPatientDetail();
    const latest = records[0];
    if (latest?.medical_record_id == null) return;
    const detail = await apiRequest(`/api/medical_records/${encodeURIComponent(latest.medical_record_id)}`, {
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]),
    });
    if (!current() || !detail.ok || String(detail.data?.patient_id) !== id || !detail.data.patient_profile) return;
    selection.profile = detail.data.patient_profile;
    const facts = root.querySelector('#ps-detail .ps-detail-facts');
    if (facts) facts.innerHTML=patientFactsMarkup(patient,selection.profile);
  }
  const syncSelectedPatient = () => {
    const patient = cache.results?.items.find(item => String(item.patient_id) === cache.selectedPatientId);
    return selectPatient(patient ?? null);
  };
  const redrawFilters = () => preserveSearchFocus(root,()=>render(false));
  const search = createLiveSearch({
    pending() {
      const box=root.querySelector('#ps-results');
      if(box){box.setAttribute('aria-busy','true');box.innerHTML=searchSpinner();}
    },
    async run({page,query},{signal,isCurrent}) {
      const form=root.querySelector('#ps-form');
      if(!form?.isConnected) return false;
      const body={...query,page,limit:PAGE_LIMIT};
      const filters=new URLSearchParams(Object.entries(body).filter(([key,value])=>value!=null && value!=='' && (key!=='gender'||value!=='all')));
      const requestSignal=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
      const res=fixture
        ? await apiRequest('/api/web-fixtures/doctor/patients/search',{method:'POST',body,signal:requestSignal})
        : await apiRequest(`/api/doctor/patients?${filters}`,{signal:requestSignal});
      if(!isCurrent() || !form.isConnected || appState.user!==currentUser || location.pathname!=='/staff/patients') return false;
      const box=root.querySelector('#ps-results');
      box.removeAttribute('aria-busy');
      const missingSort=res.ok && query.sort && res.data?.sort_applied!==query.sort;
      if(!res.ok || missingSort || !Array.isArray(res.data?.items)){
        cache.hasSearched=false;cache.results=null;
        void selectPatient(null);
        const message=missingSort?'Máy chủ chưa hỗ trợ cách sắp xếp này. Cần cập nhật máy chủ để xem đúng thứ tự.'
          :res.ok?'Máy chủ không trả danh sách bệnh nhân.':res.message;
        box.innerHTML=`<div class="card live-search-errors"><div class="inline-notice notice-danger" role="alert">${escapeHtml(message)}</div><button type="button" class="btn btn-outline btn-sm" id="ps-retry">Thử lại</button></div>`;
        box.querySelector('#ps-retry').onclick=()=>runSearch(page,query,true);
        return false;
      }
      const reportedTotal=Number(res.data.total??res.data.total_records??res.total??res.data.items.length);
      const total=Number.isInteger(reportedTotal)&&reportedTotal>=0?reportedTotal:res.data.items.length;
      const totalPages=Math.max(1,Math.ceil(total/PAGE_LIMIT));
      cache.hasSearched=true;cache.appliedFilters=query;cache.page=Math.min(totalPages,Number(res.data.page)||page);
      cache.results={items:res.data.items.map(({phone,...item})=>({...item,patient_id:item.patient_id??item.user_id,phone_masked:item.phone_masked||(phone?maskPhone(phone):'')})),total,page:cache.page,total_pages:totalPages};
      box.innerHTML=resultMarkup();
      bindResultControls();
      void syncSelectedPatient();
      return true;
    },
  });
  const runSearch=(page=cache.page,query=cache.appliedFilters||activeFilters(),immediate=true)=>search.schedule({page,query},{immediate});

  const resultMarkup = () => cache.hasSearched && cache.results
          ? `
        <div class="ps-directory-results">
          <div class="ps-directory-result-heading">
            <h2 class="card-title" id="ps-results-heading" tabindex="-1">Bệnh nhân</h2>
            <span class="ps-results-count" aria-label="${cache.results.total} bệnh nhân">${cache.results.total.toLocaleString('vi-VN')}</span>
            ${fixture ? '<span class="badge badge-warn">Dữ liệu thử nghiệm</span>' : ''}
          </div>
          ${
            cache.results.items.length === 0
              ? `
            <div class="empty-state">
              <p>Không tìm thấy bệnh nhân phù hợp với bộ lọc hiện tại.</p>
            </div>
          `
              : `
            <ul class="ps-patient-choices" role="list">${cache.results.items.map(p=>`<li>
              <button type="button" class="ps-patient-choice" data-pick-patient="${escapeHtml(p.patient_id)}"
                aria-pressed="${String(p.patient_id)===cache.selectedPatientId}" aria-controls="ps-detail">
                <span class="ps-patient-choice-info"><strong>${escapeHtml(p.full_name)}</strong>
                  <span class="muted">${escapeHtml(patientDemographics(p,{knownOnly:true}))}</span>
                  <span class="ps-patient-identifiers"><span class="mono">#${escapeHtml(p.patient_id)}</span>${p.phone_masked ? `<span>${escapeHtml(p.phone_masked)}</span>` : ''}</span>
                </span>${staffArrow}
              </button></li>`).join('')}</ul>
            <nav class="pagination" aria-label="Phân trang danh sách bệnh nhân">
              <span>Trang ${cache.results.page}/${cache.results.total_pages} (Tổng ${cache.results.total})</span>
              ${paginationControls('ps', cache.results.page, cache.results.total_pages)}
            </nav>
          `
          }
        </div>
      `
          : '';

  // docpat02 · Create patient, as a dialog over the directory.
  // Required: name, phone, initial password. Optional details are grouped so the
  // required part stays short; field ids are kept for existing tests.
  const careerOptions = [['Cong nhan','Công nhân'],['Nong dan','Nông dân'],['Hoc sinh - Sinh vien','Học sinh - Sinh viên'],['Can bo cong chuc','Cán bộ công chức'],['Khac','Khác']];
  const extraInputs = [['#cp-career','career'],['#cp-ethnic','ethnic'],['#cp-hamlet','hamlet_address'],['#cp-commune','commune_address'],
    ['#cp-city','city_address'],['#cp-work','work_place'],['#cp-bhyt','health_insurance_number'],['#cp-bhyt-until','health_insurance_validate'],
    ['#cp-kin-name','next_of_kin_name'],['#cp-kin-phone','next_of_kin_phone']];
  const phonePattern = /^0[35789][0-9]{8}$/;
  const phoneHint = '10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.';
  const field = (id, label, control, {required = false, hint = '', wide = false} = {}) => `
    <div class="field cp-field${wide ? ' cp-wide' : ''}">
      <label for="${id}">${label}${required ? ' <span class="req-mark" aria-hidden="true">*</span>' : ''}</label>
      ${control}
      ${hint ? `<span id="${id}-hint" class="field-help">${hint}</span>` : ''}
      <span id="${id}-error" class="cp-field-error" hidden></span>
    </div>`;
  const createPatientForm = () => {
    const d = createDraft, extra = d.extra ?? {};
    const value = (v) => escapeHtml(v ?? '');
    const filled = (...keys) => keys.some((key) => extra[key]);
    const genders = [['', 'Chưa rõ'], ['male', 'Nam'], ['female', 'Nữ'], ...(appState.nativeSchema ? [] : [['other', 'Khác']])];
    const career = appState.nativeSchema
      ? `<select id="cp-career"><option value="">Chưa cập nhật</option>${careerOptions.map(([v,l])=>`<option value="${v}" ${extra.career===v?'selected':''}>${l}</option>`).join('')}</select>`
      : `<input id="cp-career" type="text" maxlength="100" value="${value(extra.career)}" />`;
    const age = /^\d{4}$/.test(String(d.year_of_birth)) ? new Date().getFullYear() - Number(d.year_of_birth) : null;
    return `
      <form id="create-pat-form" class="cp-form" novalidate>
        <div id="cp-error" class="inline-notice notice-danger" role="alert" hidden></div>
        <section class="cp-section" aria-labelledby="cp-sec-account">
          <header class="cp-section-head"><span class="cp-step" aria-hidden="true">1</span>
            <div><h3 id="cp-sec-account">Tài khoản đăng nhập</h3><p>Bệnh nhân đăng nhập bằng số điện thoại và mật khẩu ban đầu này.</p></div></header>
          <div class="cp-grid">
            ${field('cp-name', 'Họ và tên', `<input id="cp-name" type="text" maxlength="100" autocomplete="off" value="${value(d.full_name)}" required aria-describedby="cp-name-error" />`, {required: true, wide: true})}
            ${field('cp-phone', 'Số điện thoại', `<input id="cp-phone" type="tel" inputmode="tel" maxlength="10" autocomplete="off" value="${value(d.phone)}" required aria-describedby="cp-phone-hint cp-phone-error" />`, {required: true, hint: phoneHint})}
            ${fixture ? '' : field('cp-password', 'Mật khẩu ban đầu', `<div class="cp-password">
                <span class="cp-pass-input"><input id="cp-password" type="password" autocomplete="new-password" minlength="6" maxlength="64" required aria-describedby="cp-password-hint cp-password-error" />
                <button type="button" id="cp-password-toggle" class="cp-inline-btn" aria-controls="cp-password" aria-pressed="false">Hiện</button></span>
                <button type="button" id="cp-password-generate" class="cp-inline-btn">Tạo ngẫu nhiên</button>
              </div>`, {required: true, hint: 'Ít nhất 6 ký tự. Đưa cho bệnh nhân và nhắc đổi sau lần đăng nhập đầu.'})}
          </div>
        </section>
        <section class="cp-section" aria-labelledby="cp-sec-person">
          <header class="cp-section-head"><span class="cp-step" aria-hidden="true">2</span>
            <div><h3 id="cp-sec-person">Thông tin cá nhân</h3><p>Giúp phân biệt bệnh nhân trùng tên khi tìm kiếm.</p></div></header>
          <div class="cp-grid">
            <div class="field cp-field">
              <span class="cp-label" id="cp-gender-label">Giới tính</span>
              <div class="cp-segment" role="radiogroup" aria-labelledby="cp-gender-label">
                ${genders.map(([v, l]) => `<label><input type="radio" name="cp-gender" value="${v}" ${(d.gender ?? '') === v ? 'checked' : ''} /><span>${l}</span></label>`).join('')}
              </div>
            </div>
            ${field('cp-year', 'Năm sinh', `<input id="cp-year" type="number" inputmode="numeric" min="1900" max="${new Date().getFullYear()}" placeholder="VD: 1990" value="${value(d.year_of_birth)}" aria-describedby="cp-year-hint cp-year-error" />`,
              {hint: `<span id="cp-age">${age != null && age >= 0 ? `${age} tuổi` : 'Không bắt buộc'}</span>`})}
          </div>
        </section>
        ${fixture ? '' : `
        <details class="cp-group" ${filled('career','ethnic','hamlet_address','commune_address','city_address','work_place') ? 'open' : ''}>
          <summary><span class="cp-step" aria-hidden="true">3</span><span>Địa chỉ &amp; công việc</span><small>Không bắt buộc</small></summary>
          <div class="cp-grid">
            ${field('cp-career', 'Nghề nghiệp', career)}
            ${field('cp-ethnic', 'Dân tộc', `<input id="cp-ethnic" type="text" maxlength="50" value="${value(extra.ethnic)}" />`)}
            ${field('cp-hamlet', 'Số nhà, thôn/xóm', `<input id="cp-hamlet" type="text" maxlength="255" value="${value(extra.hamlet_address)}" />`, {wide: true})}
            ${field('cp-commune', 'Xã/phường', `<input id="cp-commune" type="text" maxlength="100" value="${value(extra.commune_address)}" />`)}
            ${field('cp-city', 'Tỉnh/thành phố', `<input id="cp-city" type="text" maxlength="100" value="${value(extra.city_address)}" />`)}
            ${appState.nativeSchema ? '' : field('cp-work', 'Nơi làm việc', `<input id="cp-work" type="text" maxlength="255" value="${value(extra.work_place)}" />`, {wide: true})}
          </div>
        </details>
        <details class="cp-group" ${filled('health_insurance_number','health_insurance_validate','next_of_kin_name','next_of_kin_phone') ? 'open' : ''}>
          <summary><span class="cp-step" aria-hidden="true">4</span><span>BHYT &amp; người nhà</span><small>Không bắt buộc</small></summary>
          <div class="cp-grid">
            ${field('cp-bhyt', 'Số thẻ BHYT', `<input id="cp-bhyt" type="text" maxlength="30" value="${value(extra.health_insurance_number)}" />`)}
            ${field('cp-bhyt-until', 'BHYT có giá trị đến', `<input id="cp-bhyt-until" type="date" value="${value(extra.health_insurance_validate)}" />`)}
            ${field('cp-kin-name', 'Họ tên và địa chỉ người nhà', `<textarea id="cp-kin-name" rows="2" maxlength="255">${value(extra.next_of_kin_name)}</textarea>`)}
            ${field('cp-kin-phone', 'Điện thoại người nhà', `<input id="cp-kin-phone" type="tel" inputmode="tel" maxlength="10" value="${value(extra.next_of_kin_phone)}" aria-describedby="cp-kin-phone-hint cp-kin-phone-error" />`, {hint: phoneHint})}
          </div>
        </details>`}
        <div class="cp-footer">
          <span class="cp-required-note"><span class="req-mark" aria-hidden="true">*</span> Thông tin bắt buộc</span>
          <button type="button" id="btn-cp-cancel" class="btn btn-outline">Hủy</button>
          <button type="submit" id="btn-cp-save" class="btn btn-primary">Lưu bệnh nhân</button>
        </div>
      </form>`;
  };
  const readCreateDraft = (form) => {
    const extra = {};
    for (const [selector, key] of extraInputs) {
      const v = form.querySelector(selector)?.value.trim();
      if (v) extra[key] = v;
    }
    return {
      full_name: form.querySelector('#cp-name').value.trim(),
      phone: form.querySelector('#cp-phone').value.trim(),
      gender: form.querySelector('[name="cp-gender"]:checked')?.value ?? '',
      year_of_birth: form.querySelector('#cp-year').value.trim(),
      extra,
    };
  };
  const setFieldError = (form, input, message) => {
    const out = form.querySelector(`#${input.id}-error`);
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    if (out) { out.textContent = message; out.hidden = !message; }
  };
  // Returns the first invalid control after marking every problem in place.
  const validateCreateForm = (form) => {
    const year = new Date().getFullYear();
    const checks = [
      ['#cp-name', (v) => !v ? 'Nhập họ và tên bệnh nhân.' : /[<>]/.test(v) ? 'Không dùng ký tự < hoặc >.' : ''],
      ['#cp-phone', (v) => !v ? 'Nhập số điện thoại.' : !phonePattern.test(v) ? 'Số điện thoại cần ' + phoneHint.charAt(0).toLowerCase() + phoneHint.slice(1) : ''],
      ['#cp-password', (v, el) => !el.value ? 'Nhập mật khẩu ban đầu.' : el.value.length < 6 ? 'Mật khẩu cần ít nhất 6 ký tự.' : ''],
      ['#cp-year', (v, el) => el.validity.badInput || (v && !(/^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= year)) ? `Năm sinh từ 1900 đến ${year}.` : ''],
      ['#cp-bhyt-until', (v, el) => el.validity.badInput || (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) ? 'Nhập đủ ngày, tháng, năm hết hạn BHYT.' : ''],
      ['#cp-kin-phone', (v) => v && !phonePattern.test(v) ? 'Số người nhà cần ' + phoneHint.charAt(0).toLowerCase() + phoneHint.slice(1) : ''],
      ...[['#cp-ethnic'],['#cp-hamlet'],['#cp-commune'],['#cp-city'],['#cp-work'],['#cp-bhyt'],['#cp-kin-name'],['#cp-career']]
        .map(([sel]) => [sel, (v) => /[<>]/.test(v) ? 'Không dùng ký tự < hoặc >.' : '']),
    ];
    let first = null;
    for (const [selector, rule] of checks) {
      const input = form.querySelector(selector);
      if (!input) continue;
      const message = rule(input.value.trim(), input);
      setFieldError(form, input, message);
      if (message && !first) first = input;
    }
    return first;
  };
  const showFromPhone = async (phone, id = null) => {
    Object.assign(cache,{keyword:phone,gender:'all',sort:directoryDefaultSort,minYear:'',maxYear:'',yearMode:'single',
      page:1,selectedPatientId:id==null?null:String(id),selectedHistoryPage:1,
      directoryFilterOpen:false,hasSearched:false,appliedFilters:null,results:null});
    filterOpen=false;
    render();
    await runSearch(1,activeFilters());
  };
  const openCreatePatient = (opener) => {
    const keyword = (cache.appliedFilters?.keyword || '').trim();
    const isPhone = /^0\d{9}$/.test(keyword);
    const fresh = !createDraft.full_name && !createDraft.phone;
    // Reopening keeps what was typed; a fresh form starts from the current search.
    if (fresh && keyword) createDraft = {...createDraft, full_name: isPhone ? '' : keyword, phone: isPhone ? keyword : ''};
    let saved = false;
    openDialog({
      title: 'Tạo bệnh nhân mới',
      kicker: 'Bệnh nhân đến khám trực tiếp',
      description: 'Tạo tài khoản bệnh nhân để tạo phiếu khám và theo dõi điều trị.',
      size: 'lg',
      opener,
      initialFocus: createDraft.full_name ? (createDraft.phone ? '#cp-password' : '#cp-phone') : '#cp-name',
      bodyHtml: createPatientForm(),
      onClose: () => {
        const form = document.getElementById('create-pat-form');
        if (!saved && form) createDraft = readCreateDraft(form);
      },
      onMount: (dialog, {close}) => {
        dialog.querySelector('.modal-card').classList.add('cp-dialog');
        const form = dialog.querySelector('#create-pat-form');
        const error = form.querySelector('#cp-error');
        const save = form.querySelector('#btn-cp-save');
        form.querySelector('#btn-cp-cancel').addEventListener('click', close);
        const password = form.querySelector('#cp-password');
        const toggle = form.querySelector('#cp-password-toggle');
        const reveal = (show) => {
          password.type = show ? 'text' : 'password';
          toggle.textContent = show ? 'Ẩn' : 'Hiện';
          toggle.setAttribute('aria-pressed', String(show));
        };
        toggle?.addEventListener('click', () => reveal(password.type === 'password'));
        form.querySelector('#cp-password-generate')?.addEventListener('click', () => {
          const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
          const bytes = crypto.getRandomValues(new Uint8Array(8));
          password.value = [...bytes].map((b) => chars[b % chars.length]).join('');
          reveal(true);
          setFieldError(form, password, '');
          password.focus();
          password.select();
        });
        const year = form.querySelector('#cp-year'), age = form.querySelector('#cp-age');
        year.addEventListener('input', () => {
          const n = Number(year.value), now = new Date().getFullYear();
          age.textContent = /^\d{4}$/.test(year.value) && n >= 1900 && n <= now ? `${now - n} tuổi` : 'Không bắt buộc';
        });
        // Clear a field's message as soon as it is edited; re-check on leave.
        form.addEventListener('input', (e) => {
          if (e.target.getAttribute?.('aria-invalid') === 'true') setFieldError(form, e.target, '');
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (save.disabled) return;
          error.hidden = true;
          const invalid = validateCreateForm(form);
          if (invalid) {
            const details = invalid.closest('details');
            if (details) details.open = true;
            invalid.focus();
            return;
          }
          createDraft = readCreateDraft(form);
          save.disabled = true;
          save.textContent = 'Đang lưu…';
          const res = await apiRequest(fixture ? '/api/web-fixtures/doctor/patients' : '/api/doctor/patients', {
            method: 'POST',
            body: {
              full_name: createDraft.full_name,
              phone: createDraft.phone,
              gender: createDraft.gender || null,
              year_of_birth: createDraft.year_of_birth ? Number(createDraft.year_of_birth) : null,
              ...(fixture ? {} : { password: password.value, ...createDraft.extra }),
            },
          });
          if (!form.isConnected || appState.user !== currentUser) return;
          save.disabled = false;
          save.textContent = 'Lưu bệnh nhân';
          if (!res.ok) {
            const duplicate = res.code === 9996 || /9996/.test(res.message || '');
            error.innerHTML = `<strong>${duplicate ? 'Số điện thoại này đã có tài khoản.' : 'Chưa tạo được bệnh nhân.'}</strong>
              <span>${escapeHtml(res.message)}</span>
              ${duplicate ? '<button type="button" id="btn-dup-back-search" class="btn btn-outline btn-sm">Xem bệnh nhân có số này</button>' : ''}`;
            error.hidden = false;
            if (duplicate) setFieldError(form, form.querySelector('#cp-phone'), 'Số điện thoại đã được dùng.');
            error.querySelector('#btn-dup-back-search')?.addEventListener('click', () => {
              const phone = createDraft.phone;
              saved = true;
              createDraft = { full_name: '', phone: '', gender: fixture ? 'female' : '', year_of_birth: fixture ? '1994' : '', extra: {} };
              close();
              void showFromPhone(phone);
            });
            error.scrollIntoView({block: 'nearest'});
            (duplicate ? form.querySelector('#cp-phone') : error).focus?.();
            return;
          }
          saved = true;
          const phone = createDraft.phone;
          createDraft = { full_name: '', phone: '', gender: fixture ? 'female' : '', year_of_birth: fixture ? '1994' : '', extra: {} };
          close();
          showToast('Đã tạo bệnh nhân', 'success');
          await showFromPhone(phone, res.data?.patient_id ?? res.data?.user_id);
        });
      },
    });
  };

  const render = (moveFocus=true) => {
    root.innerHTML = `
      <section class="md-staff-view md-staff-patients">
      <div class="page-header md-staff-page-heading">
        <div class="page-header-left">
          <h1 class="page-title">Danh sách bệnh nhân</h1>
          <p class="page-subtitle">Tra cứu bệnh nhân của chi nhánh hoặc nhập số điện thoại đầy đủ để tìm bệnh nhân chưa từng khám.</p>
        </div>
        <div class="page-actions">
          ${fixture ? '<span class="badge badge-warn">Dữ liệu thử nghiệm</span>' : ''}
          <button type="button" id="btn-open-create-pat" class="btn btn-primary btn-sm">Tạo bệnh nhân</button>
        </div>
      </div>
      <form id="ps-form" class="card ps-directory-toolbar" role="search" aria-label="Tìm bệnh nhân" novalidate>
        <button type="submit" hidden> Tìm bệnh nhân </button>
        <div class="ps-directory-search-row">
          <div class="field"><label for="ps-keyword">Tìm bệnh nhân</label>
            ${staffSearchControl(`<input id="ps-keyword" type="search" maxlength="100" autocomplete="off" value="${escapeHtml(cache.keyword)}" placeholder="Nhập tên, số điện thoại hoặc mã bệnh nhân" />`)}
          </div>
          ${sortingField('ps-sort',directoryOrderChoices,cache.sort??directoryDefaultSort)}
          <button type="button" id="search-fold-patient-directory-toggle" class="btn btn-outline btn-sm ps-directory-filter-toggle" data-label="Bộ lọc"
            aria-controls="search-fold-patient-directory-panel" aria-expanded="${filterOpen}">Bộ lọc
            <span id="ps-filter-count" class="ps-filter-count" aria-hidden="true" ${filterCount()?'':'hidden'}>${filterCount()}</span>
          </button>
        </div>
        ${searchFoldPanel('patient-directory',`<div class="ps-directory-filter-fields">
          <div class="field ps-filter-gender">
            <label for="ps-gender">Giới tính</label>
            <select id="ps-gender">
              <option value="all" ${cache.gender === 'all' ? 'selected' : ''}>Tất cả</option>
              <option value="female" ${cache.gender === 'female' ? 'selected' : ''}>Nữ</option>
              <option value="male" ${cache.gender === 'male' ? 'selected' : ''}>Nam</option>
              <option value="other" ${cache.gender === 'other' ? 'selected' : ''}>Khác</option>
            </select>
          </div>
          <fieldset class="ps-birth-filter">
            <legend>Năm sinh</legend>
            <div class="ps-birth-controls">
              <div class="ps-year-mode" role="group" aria-label="Cách lọc năm sinh">
                <button type="button" id="btn-toggle-year-single" aria-pressed="${cache.yearMode !== 'range'}">Một năm</button>
                <button type="button" id="btn-toggle-year-range" aria-pressed="${cache.yearMode === 'range'}">Khoảng năm</button>
              </div>
              <div class="ps-year-inputs" data-year-mode="${cache.yearMode === 'range' ? 'range' : 'single'}">
                <input id="ps-min-year" type="number" inputmode="numeric" value="${escapeHtml(cache.minYear)}"
                  aria-label="${cache.yearMode === 'range' ? 'Từ năm sinh' : 'Năm sinh chính xác'}" aria-describedby="${cache.yearMode === 'range' ? 'ps-year-note ' : ''}ps-err"
                  placeholder="${cache.yearMode === 'range' ? 'Từ năm' : 'VD: 1994'}" />
                ${cache.yearMode === 'range' ? `<span aria-hidden="true">–</span><input id="ps-max-year" type="number" inputmode="numeric"
                  value="${escapeHtml(cache.maxYear)}" aria-label="Đến năm sinh" aria-describedby="ps-year-note ps-err" placeholder="Đến năm" />` : ''}
              </div>
            </div>
          </fieldset>
          <button type="button" id="btn-ps-reset" class="btn btn-ghost btn-sm">Xóa bộ lọc</button>
          ${cache.yearMode === 'range' ? '<p id="ps-year-note">Chỉ nhập một mốc để tìm bệnh nhân sinh đúng năm đó.</p>' : ''}
        </div>`,filterOpen)}
        <div id="ps-err" class="inline-notice notice-danger" role="alert" hidden></div>
      </form>
      <div class="ps-directory-layout">
        <section class="card ps-directory" aria-label="Danh sách bệnh nhân">
          <div id="ps-results" aria-live="polite">${resultMarkup()}</div>
        </section>
        <section id="ps-detail" class="card ps-directory-detail" aria-label="Thông tin và lịch sử khám" aria-live="polite"></section>
      </div>
      </section>
    `;

    if(moveFocus) focusHeadingOrMain();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }

    bindSearchFold(root,'patient-directory',{onToggle:open=>{filterOpen=cache.directoryFilterOpen=open;},initialFocus:'#ps-gender'});
    const form=root.querySelector('#ps-form');
    const update=({immediate=false}={})=>{
      const err=root.querySelector('#ps-err');
      const minEl=root.querySelector('#ps-min-year');
      const maxEl=root.querySelector('#ps-max-year');
      err.hidden=true;
      minEl.removeAttribute('aria-invalid');maxEl?.removeAttribute('aria-invalid');
      cache.keyword=form.querySelector('#ps-keyword').value;
      cache.gender=form.querySelector('#ps-gender').value;
      cache.sort=form.querySelector('#ps-sort').value;
      cache.minYear=minEl.value.trim();
      cache.maxYear=maxEl?.value.trim()||'';
      const activeCount=filterCount();
      const count=form.querySelector('#ps-filter-count');
      count.textContent=activeCount;
      count.hidden=!activeCount;
      cache.results=null;cache.hasSearched=false;cache.appliedFilters=null;cache.page=1;
      void selectPatient(null);
      const validYear=v=>!v || (/^\d{4}$/.test(v) && Number(v)>=1900 && Number(v)<=new Date().getFullYear());
      const invalidStart=!validYear(cache.minYear) || minEl.validity.badInput;
      const invalidEnd=!validYear(cache.maxYear) || maxEl?.validity.badInput;
      const invalidOrder=Boolean(cache.minYear && cache.maxYear && Number(cache.minYear)>Number(cache.maxYear));
      if (invalidStart || invalidEnd || invalidOrder){
        search.cancel();
        const results=root.querySelector('#ps-results');
        results.replaceChildren();results.removeAttribute('aria-busy');
        err.textContent=invalidStart || invalidEnd
          ? `Nhập năm sinh từ 1900 đến ${new Date().getFullYear()}.`
          : 'Năm bắt đầu phải nhỏ hơn hoặc bằng năm kết thúc.';
        err.hidden=false;
        if(invalidStart || invalidOrder) minEl.setAttribute('aria-invalid','true');
        if(invalidEnd || invalidOrder) maxEl?.setAttribute('aria-invalid','true');
        return;
      }
      void runSearch(1,activeFilters(),immediate);
    };
    form.addEventListener('submit',event=>{event.preventDefault();update({immediate:true});});
    form.querySelectorAll('input').forEach(field=>bindSearchInput(field,()=>update()));
    form.querySelectorAll('select').forEach(field=>field.addEventListener('change',()=>update()));
    root.querySelector('#btn-toggle-year-range')?.addEventListener('click',()=>{
      if(cache.yearMode==='range')return;
      search.cancel();cache.yearMode='range';redrawFilters();root.querySelector('#ps-max-year')?.focus();
      if(!cache.hasSearched) root.querySelector('#ps-gender')?.dispatchEvent(new Event('change'));
    });
    root.querySelector('#btn-toggle-year-single')?.addEventListener('click',()=>{
      if(cache.yearMode!=='range')return;
      search.cancel();cache.yearMode='single';cache.maxYear='';redrawFilters();root.querySelector('#ps-min-year')?.focus();
      root.querySelector('#ps-gender')?.dispatchEvent(new Event('change'));
    });
    root.querySelector('#btn-ps-reset').onclick=()=>{
      search.cancel();
      void selectPatient(null);
      Object.assign(cache,{keyword:'',gender:'all',sort:directoryDefaultSort,yearMode:'single',minYear:'',maxYear:'',page:1,hasSearched:false,appliedFilters:null,results:null});
      redrawFilters();root.querySelector('#ps-keyword')?.focus();void runSearch(1,activeFilters(),true);
    };

    root.querySelector('#btn-open-create-pat').addEventListener('click', (event) => openCreatePatient(event.currentTarget));
    bindResultControls();
    drawPatientDetail();
  };
  const bindResultControls = () => {

    root.querySelectorAll('[data-pick-patient]').forEach(button=>button.addEventListener('click',()=>{
      const patient=cache.results?.items.find(item=>String(item.patient_id)===button.dataset.pickPatient);
      if(patient)void selectPatient(patient);
    }));

    bindPageJump(root,'ps',async page=>{root.querySelector('#ps-err').hidden=true; await runSearch(page); root.querySelector('#ps-page-number')?.focus();});
    root.querySelector('#ps-prev')?.addEventListener('click', async () => {
      root.querySelector('#ps-err').hidden = true;
      await runSearch(Math.max(1, cache.page - 1));
    });
    root.querySelector('#ps-next')?.addEventListener('click', async () => {
      root.querySelector('#ps-err').hidden = true;
      await runSearch(Math.min(cache.results.total_pages, cache.page + 1));
    });
  };

  render();
  if (forceReadback || !cache.hasSearched) await runSearch();
  else void syncSelectedPatient();
}

// =========================================================================
// 3. Patient History (Staff view · GET /api/medical_records/patients/:id)
// =========================================================================
function visitTime(record) {
  return record.exam_started_at || record.exam_date || record.intake_submitted_at || record.created_at;
}

export async function renderPatientHistoryView(root, patientId) {
  clearDirtyGuard();
  const origin = getCurrentOrigin() || { type: 'patient-search', label: 'Quay lại kết quả', path: '/staff/patients' };
  root.innerHTML = renderSkeleton(`Đang tải lịch sử bệnh nhân #${patientId}...`);

  const res = await apiRequest(`/api/medical_records/patients/${encodeURIComponent(patientId)}`);
  if (!res.ok) {
    root.innerHTML = `
      <div class="back-bar"><button type="button" id="btn-ph-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button></div>
      <div class="card">
        <h1 class="page-title">Lịch sử bệnh nhân #${escapeHtml(patientId)}</h1>
        <div class="inline-notice notice-warn" role="alert" style="margin-top:12px;">
          ${escapeHtml(res.message)}
        </div>
      </div>
    `;
    focusHeadingOrMain();
    root.querySelector('#btn-ph-back').addEventListener('click', () => goBackToOrigin(origin));
    return;
  }

  const items = Array.isArray(res.data) ? res.data : [];
  const matchedPatient = appState.viewCache.patientSearch.results?.items.find(p => String(p.patient_id)===String(patientId));
  const patientName = items[0]?.patient_name || matchedPatient?.full_name || `Bệnh nhân #${patientId}`;
  // Doctors and nurses see the same patient chart (overview + history).
  const doctorHistory = ['doctor', 'nurse'].includes(appState.user.role);
  const adminHistory = appState.user.role === 'admin';
  const historyDate = adminHistory ? r => r.created_at : visitTime;
  const latestRecord = newestRecordRows(items)[0];
  const historyInitials = patientName.trim().split(/\s+/).slice(-2).map(x=>Array.from(x)[0]||'').join('').toLocaleUpperCase('vi');
  const cache = appState.viewCache.patientSearch;
  if (cache.history?.patientId !== patientId) cache.history = {patientId,page:1};
  cache.history.dateRange??={};
  let historyFilterOpen = false;
  let showPatientOverview = false;
  let patientDetails = null;
  let patientDetailsPending = false;
  let patientDetailsError = '';
  const historyUser = appState.user;
  const openRecord = recordId => navigate(`/records/${encodeURIComponent(recordId)}`, {
    origin: {
      type: 'patient-history',
      label: 'Quay lại lịch sử bệnh nhân',
      path: `/staff/patients/${encodeURIComponent(patientId)}`,
      parentOrigin: origin,
    },
  });
  const renderHistoryResults = () => {
    const box=root.querySelector('#ph-results');
    const count=root.querySelector('#ph-result-count');
    if(!box?.isConnected) return;
    box.removeAttribute('aria-busy');
    const error=dateRangeError(cache.history.dateRange);
    if(error){
      count.textContent='';
      box.innerHTML=`<p class="inline-notice notice-danger" role="alert">${escapeHtml(error)}</p>`;
      return;
    }
    const matching=items.filter(r=>dateInRange(r.exam_date||r.exam_started_at,cache.history.dateRange)&&matchesSearch(cache.history.keyword,formatRecordCode(r.medical_record_id),r.medical_record_id,r.template_id,r.template_name,r.assigned_doctor_name,statusLabel(r.status),examDetails(r)));
    const filtered=!cache.history.sort||cache.history.sort==='default'?newestRecordRows(matching):sortPatientRows(matching,cache.history.sort,historyDate);
    const page = listPage(filtered,cache.history.page,6);
    cache.history.page = page.current;
    count.textContent=` (${filtered.length})`;
    box.innerHTML=`
        ${
          filtered.length === 0
            ? `<div class="empty-state">${items.length?'Không tìm thấy hồ sơ phù hợp.':'Bệnh nhân chưa có hồ sơ khám nào.'}</div>`
            : `${doctorHistory ? `<div class="table-wrap md-staff-responsive-table">
                <table class="data-table md-staff-history-table">
                  <thead><tr><th scope="col">Ngày khám</th><th scope="col">Hồ sơ</th><th scope="col">Bác sĩ</th><th scope="col">Trạng thái</th><th scope="col"><span class="sr-only">Thao tác</span></th></tr></thead>
                  <tbody>${page.items.map(r=>`<tr>
                    <td><strong>${escapeHtml(staffLastExam(r.exam_started_at||r.exam_date))}</strong></td>
                    <td><strong class="mono">${escapeHtml(formatRecordCode(r.medical_record_id))}</strong><span class="md-staff-table-line muted">${escapeHtml(r.template_id||'Phiếu khám')}</span>${followUpBadge(r)}</td>
                    <td>${escapeHtml(doctorDisplay(r))}</td>
                    <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span></td>
                    <td class="md-staff-align-end"><button type="button" class="btn btn-ghost btn-sm md-staff-row-arrow" data-open-hist-rec="${escapeHtml(r.medical_record_id)}" aria-label="Mở tổng quan ${escapeHtml(formatRecordCode(r.medical_record_id))}">${staffArrow}</button></td>
                  </tr>`).join('')}</tbody>
                </table>
              </div>` : `<div class="card-list">
                ${page.items
                  .map(
                    (r) => `
                  <div class="list-card">
                    <div class="list-card-row">
                      <strong><span class="mono">${escapeHtml(formatRecordCode(r.medical_record_id))}</span> · ${escapeHtml(r.template_name || r.template_id || 'Phiếu khám')}</strong>
                      <span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span>
                    </div>
                    <div class="muted">${escapeHtml(doctorDisplay(r))} · ${escapeHtml(examDetails(r))}</div>
                    ${!adminHistory || r.follow_up_date ? `<div>${followUpBadge(r)}</div>` : ''}
                    <div class="page-actions" style="margin-top:4px;">
                      <button type="button" class="btn ${adminHistory ? 'btn-outline' : 'btn-primary'} btn-sm" data-open-hist-rec="${escapeHtml(r.medical_record_id)}">${adminHistory ? 'Mở hồ sơ' : 'Mở tổng quan'} ${escapeHtml(formatRecordCode(r.medical_record_id))}</button>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`}`
        }
        ${listPageControls(page,'ph-page','Phân trang lịch sử khám')}
    `;
    attachListPagination(box,'ph-page',delta=>{cache.history.page+=delta},renderHistoryResults);
    box.querySelectorAll('[data-open-hist-rec]').forEach(btn=>{
      btn.addEventListener('click',()=>openRecord(btn.dataset.openHistRec));
    });
  };
  let historyResultsNode;
  const historySearch=createLiveSearch({
    pending(){
      const box=historyResultsNode=root.querySelector('#ph-results');
      box.setAttribute('aria-busy','true');
      box.innerHTML=searchSpinner();
      root.querySelector('#ph-result-count').textContent='';
    },
    run(_,{isCurrent}){
      if(isCurrent() && historyResultsNode?.isConnected && appState.user===historyUser && location.pathname===`/staff/patients/${encodeURIComponent(patientId)}`) renderHistoryResults();
    },
  });
  const render = (moveFocus=true) => {
    const profile = patientDetails?.patient_profile || {};
    const profileRows = [
      ['Họ và tên',patientName],
      ['Mã bệnh nhân',`#${patientId}`],
      ['Ngày sinh',profile.date_of_birth ? staffLastExam(profile.date_of_birth) : null],
      ['Giới tính',({'Nam':'Nam','Nu':'Nữ','female':'Nữ','male':'Nam','Khac':'Khác','other':'Khác'})[latestRecord?.patient_gender||matchedPatient?.gender]],
      ['Điện thoại',profile.phone ? maskPhone(profile.phone) : matchedPatient?.phone_masked],
      ['Địa chỉ liên hệ',[profile.hamlet_address,profile.commune_address,profile.city_address].filter(Boolean).join(', ')],
    ];
    const chartRows = [
      ['Hồ sơ',latestRecord?.medical_record_id == null ? null : formatRecordCode(latestRecord.medical_record_id)],
      ['Mẫu khám',latestRecord?.template_id],
      ['Bác sĩ phụ trách',latestRecord ? doctorDisplay(latestRecord) : null],
      ['Trạng thái',latestRecord ? statusLabel(latestRecord.status) : null],
    ];
    const patientFacts = rows => `<dl class="md-staff-patient-facts">${rows.filter(([,value])=>value!=null&&String(value).trim()!=='').map(([label,value])=>`<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`;
    root.innerHTML = `
      ${doctorHistory?'<section class="md-staff-view md-staff-history">':''}
      <div class="back-bar">
        <button type="button" id="btn-ph-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button>
      </div>

      <div class="page-header ${doctorHistory?'md-staff-history-heading':''}">
        ${doctorHistory?`<div class="md-staff-history-avatar" aria-hidden="true">${escapeHtml(historyInitials||'BN')}</div>`:''}
        <div class="page-header-left">
          ${doctorHistory?'<p class="md-staff-eyebrow">Hồ sơ bệnh nhân</p>':''}
          <h1 class="page-title">${doctorHistory?'':adminHistory?'Lịch sử khám · ':'Lịch sử bệnh nhân · '}${escapeHtml(patientName)}</h1>
          <p class="page-subtitle">Mã tài khoản: <code class="mono">#${escapeHtml(patientId)}</code> · ${escapeHtml(patientDemographics({...matchedPatient,...items[0]}))}</p>
        </div>
        <div class="page-actions">
          ${
            appState.user.role === 'doctor' || appState.user.role === 'nurse'
              ? `<button type="button" id="btn-doc-new-intake" class="btn btn-primary btn-sm">Tạo phiếu khám</button>`
              : ''
          }
        </div>
      </div>

      ${doctorHistory ? `<div class="md-staff-state-chips" aria-label="Hiển thị hồ sơ bệnh nhân">
        <button type="button" class="md-staff-state-chip" data-staff-history-pane="overview" aria-pressed="${showPatientOverview}" aria-controls="ph-overview"><span aria-hidden="true"></span>Tổng quan</button>
        <button type="button" class="md-staff-state-chip" data-staff-history-pane="history" aria-pressed="${!showPatientOverview}" aria-controls="ph-history"><span aria-hidden="true"></span>Lịch sử khám</button>
      </div>
      <div id="ph-overview" class="md-staff-history-overview" ${showPatientOverview?'':'hidden'}>
        <section class="card"><h2 class="card-title">Thông tin cá nhân</h2>
          ${patientDetailsPending ? '<p class="muted" role="status">Đang tải thông tin được phép xem…</p>' : ''}
          ${patientDetailsError ? `<p class="muted">${escapeHtml(patientDetailsError)}</p>` : ''}
          ${patientFacts(profileRows)}
        </section>
        <section class="card"><h2 class="card-title">Tóm tắt lâm sàng</h2>
          ${latestRecord ? patientFacts(chartRows) : '<p class="muted">Chưa có hồ sơ trong phạm vi được phép xem.</p>'}
        </section>
      </div>` : ''}
      ${doctorHistory && latestRecord ? `<section class="card md-staff-history-recent">
        <img src="${staffCalendarIcon}" alt=""><div><h2 class="card-title">Hồ sơ gần nhất</h2>
        <p class="muted">${escapeHtml(formatRecordCode(latestRecord.medical_record_id))} · ${escapeHtml(examDetails(latestRecord))}</p></div>
        <button type="button" class="btn btn-outline btn-sm" data-open-recent-rec="${escapeHtml(latestRecord.medical_record_id)}">Mở hồ sơ gần nhất</button>
      </section>` : ''}
      <div class="card md-staff-table-card" id="ph-history" ${showPatientOverview?'hidden':''}>
        <div class="card-header md-staff-history-list-heading">
          <h2 class="card-title">Hồ sơ khám<span id="ph-result-count"></span></h2>
          ${searchFoldButton('patient-history','Tìm trong lịch sử khám',historyFilterOpen)}
        </div>
        ${searchFoldPanel('patient-history',`<div class="md-staff-history-filters" role="search" aria-label="Bộ lọc lịch sử khám">
          <div class="md-staff-history-filter-fields">
            <div class="field">
              <label for="ph-search">Tìm trong lịch sử khám</label>
              <input id="ph-search" type="search" maxlength="100" autocomplete="off" value="${escapeHtml(cache.history.keyword||'')}" placeholder="Mã hồ sơ, bác sĩ, mẫu phiếu, ngày hoặc trạng thái">
            </div>
            ${sortingField('ph-sort',adminHistory ? [['default','Tạo gần nhất'],['oldest','Tạo lâu nhất']] : [['default','Hồ sơ mới tạo nhất'],['newest','Ngày khám · mới nhất'],['oldest','Ngày khám · cũ nhất']],cache.history.sort??'default')}
            <button type="button" id="btn-ph-clear" class="btn btn-outline btn-sm">Xóa bộ lọc</button>
          </div>
          ${dateRangeMarkup('ph-date',cache.history.dateRange,'Ngày khám')}
        </div>`,historyFilterOpen)}
        <div id="ph-results" aria-live="polite"></div>
      </div>
      ${doctorHistory?'</section>':''}
    `;

    if(moveFocus) focusHeadingOrMain();
    root.querySelectorAll('[data-staff-history-pane]').forEach(btn=>btn.addEventListener('click',async()=>{
      const pane=btn.dataset.staffHistoryPane;
      if ((pane==='overview')===showPatientOverview) return;
      // Cancel any delayed filter read before rebuilding its result container.
      historySearch.cancel();
      showPatientOverview=pane==='overview';
      const focusPane=()=>root.querySelector(`[data-staff-history-pane="${pane}"]`)?.focus({preventScroll:true});
      if (!showPatientOverview || !latestRecord || patientDetailsPending || patientDetails) {render(false);focusPane();return;}
      patientDetailsPending=true;
      patientDetailsError='';
      render(false);
      focusPane();
      let detail;
      try {detail=await apiRequest(`/api/medical_records/${encodeURIComponent(latestRecord.medical_record_id)}`);} catch {}
      patientDetailsPending=false;
      if (!root.querySelector('#ph-overview')?.isConnected || appState.user!==historyUser || location.pathname!==`/staff/patients/${encodeURIComponent(patientId)}`) return;
      if (detail?.ok && String(detail.data?.patient_id)===String(patientId)) patientDetails=detail.data;
      else patientDetailsError='Chưa tải được chi tiết từ hồ sơ gần nhất.';
      if (showPatientOverview) {render(false);focusPane();}
    }));
    bindSearchFold(root,'patient-history',{onToggle:open=>{historyFilterOpen=open;}});
    const historyInput=root.querySelector('#ph-search');
    const historySort=root.querySelector('#ph-sort');
    const applyHistoryFilters=()=>{
      cache.history.keyword=historyInput.value;cache.history.sort=historySort.value;cache.history.page=1;
      if(!dateRangeError(cache.history.dateRange))void historySearch.schedule(null);
    };
    bindSearchInput(historyInput,applyHistoryFilters);
    historySort.addEventListener('change',applyHistoryFilters);
    root.querySelector('#btn-ph-clear').onclick=()=>{
      cache.history.keyword=historyInput.value='';
      cache.history.sort=historySort.value='default';
      historyInput.dispatchEvent(new Event('live-search-reset'));
      root.querySelector('#ph-date-clear').click();
    };
    bindDateRange(root,'ph-date',(range,error)=>{
      cache.history.dateRange=range;cache.history.page=1;
      if(error){
        historySearch.cancel();
        renderHistoryResults();
      }else void historySearch.schedule(null);
    });
    renderHistoryResults();
    root.querySelector('#btn-ph-back').addEventListener('click', () => goBackToOrigin(origin));

    root.querySelector('#btn-doc-new-intake')?.addEventListener('click', () => startPatientIntake(patientId, {
      type: 'patient-history',
      label: 'Quay lại lịch sử bệnh nhân',
      path: `/staff/patients/${encodeURIComponent(patientId)}`,
      parentOrigin: origin,
    }, patientName ? {name: patientName, detail: `#${patientId}`} : null));

    const recent=root.querySelector('[data-open-recent-rec]');
    recent?.addEventListener('click',()=>openRecord(recent.dataset.openRecentRec));
  };
  render();
}
