import {bindPageJump, pageJumpMarkup} from '../page-jump.js';
import {bindSearchFold, searchFoldButton, searchFoldPanel} from '../search-fold.js';
import {bindSearchInput, createLiveSearch, matchesSearch, preserveSearchFocus, searchSpinner} from '../live-search.js';
import {bindDateRange,clinicDay,dateInRange,dateRangeError,dateRangeMarkup} from '../date-range.js';
import {doctorDisplay} from './doctor-label.js';
import {formatMilestone} from './record-timeline.js';
import { attachListPagination, examDetails, followUpBadge, listPage, listPageControls, patientDemographics } from './patient.js';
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

// =========================================================================
// 1. Staff Queue (ĐD, BS, QT · GET /api/medical_records/all)
// =========================================================================
export async function renderStaffQueueView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.queue;
  const PAGE_LIMIT = 6;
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

  const user=appState.user;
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

  const isDoctor = appState.user.role === 'doctor';
  function renderFilters() {
    root.innerHTML = `
      <section class="md-staff-view md-staff-queue">
      <div class="page-header md-staff-page-heading">
        <div class="page-header-left">
          <p class="md-staff-eyebrow">Điều phối khám</p>
          <h1 class="page-title">Hàng đợi khám</h1>
          <p class="page-subtitle">
            ${
              appState.user.role === 'nurse'
                ? 'Điều dưỡng rà soát hồ sơ và bàn giao cho Bác sĩ qua cùng hàng đợi và mã hồ sơ.'
                : appState.user.role === 'doctor'
                  ? 'Bác sĩ tiếp nhận hồ sơ chờ khám, xử lý chỉ định và hoàn tất lượt khám.'
                  : 'Quản trị theo dõi trạng thái vận hành và xử lý hồ sơ theo quyền.'
            }
          </p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-queue-reload" class="btn btn-outline btn-sm">Tải lại</button>
          ${isDoctor ? `<button type="button" id="btn-open-patient-search" class="btn btn-primary btn-sm">Danh sách bệnh nhân</button>` : ''}
        </div>
        ${searchFoldButton('queue','Tìm trong hàng đợi khám')}
      </div>

      ${searchFoldPanel('queue',`<div class="card md-staff-filter">
        <form class="filter-bar live-search-filter" role="search" id="q-filter-form" aria-label="Bộ lọc hàng đợi khám" aria-describedby="q-filter-help">
          <div class="field md-staff-keyword">
            <label for="q-filter-patient">Tìm hồ sơ</label>
            ${staffSearchControl(`<input id="q-filter-patient" type="search" maxlength="100" autocomplete="off" value="${escapeHtml(cache.keyword||'')}" placeholder="Tên bệnh nhân, bác sĩ, mã hồ sơ hoặc mẫu phiếu" />`)}
          </div>
          <div class="field">
            <label for="q-filter-status">Trạng thái</label>
            <select id="q-filter-status">
              ${statusOptions
                .map((o) => `<option value="${o.val}" ${cache.status === o.val ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
                .join('')}
            </select>
          </div>
          ${sortingField('q-filter-sort',dateOrderChoices,cache.sort??'newest')}
          <button type="button" id="btn-q-clear" class="btn btn-outline btn-sm">Xóa bộ lọc</button>
          ${dateRangeMarkup('q-sent',submitted,'Ngày gửi phiếu',{showClear:false})}
        </form>
        <p class="muted filter-context-help" id="q-filter-help">Tự lọc khi nhập. Khoảng ngày tính theo giờ Việt Nam và chỉ gồm hồ sơ đã ghi nhận lúc gửi phiếu.</p>
      </div>`)}

      <div id="q-results"></div>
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

    bindSearchFold(root,'queue');
    const keyword=root.querySelector('#q-filter-patient');
    const status=root.querySelector('#q-filter-status');
    const sort=root.querySelector('#q-filter-sort');
    const onFilter=()=>{
      cache.status=status.value;cache.keyword=keyword.value;cache.sort=sort.value;cache.page=1;
      return load(false);
    };
    root.querySelector('#q-filter-form').addEventListener('submit',e=>e.preventDefault());
    bindSearchInput(keyword,onFilter);
    status.addEventListener('change',onFilter);
    sort.addEventListener('change',onFilter);
    const resetSubmitted=bindDateRange(root,'q-sent',range=>{
      submitted=range;
      // Keep valid filters on route return, not partially typed native date inputs.
      if(!dateRangeError(range)) cache.submitted={from:range.from,to:range.to};
      cache.page=1;
      void load(false);
    });
    root.querySelector('#btn-q-clear').onclick=()=>{
      cache.status=status.value='active';
      cache.sort=sort.value='newest';
      cache.keyword=keyword.value='';
      keyword.dispatchEvent(new Event('live-search-reset'));
      // The date helper resets its own deduplication state and requests fresh page 1.
      resetSubmitted();
    };

  }

  function renderResults(){
    const items = Array.isArray(data?.items) ? data.items : [];
    const total = Number(data?.total ?? items.length);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
    const currentStatusLabel = statusOptions.find((o) => o.val === cache.status)?.label || cache.status;

    root.querySelector('#q-results').innerHTML=`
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

        <div class="pagination">
          <span>Trang ${cache.page}/${totalPages} (Tổng ${total} hồ sơ)</span>
          <div class="pagination-controls">
            ${pageJumpMarkup('q', cache.page, totalPages)}
            <button type="button" class="btn btn-outline btn-sm" id="q-prev" ${cache.page <= 1 ? 'disabled' : ''}>Trang trước</button>
            <button type="button" class="btn btn-outline btn-sm" id="q-next" ${cache.page >= totalPages ? 'disabled' : ''}>Trang sau</button>
          </div>
        </div>
      </div>`;
    if(cache.scrollY){window.scrollTo(0,cache.scrollY);cache.scrollY=0;}
    const openRecord = (recId) => {
      cache.scrollY = window.scrollY;
      navigate(`/records/${encodeURIComponent(recId)}`, {
        origin: { type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue' },
      });
    };

    root.querySelectorAll('[data-open-record-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openRecord(btn.dataset.openRecordBtn);
      });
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
          onClick: () => {
            cache.scrollY = window.scrollY;
            void navigate(`/staff/patients/${encodeURIComponent(visit.patient_id)}`, {
              origin: {type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue'},
            });
          },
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
        const preview=tr.querySelector('[data-preview-visit]');
        if (isDoctor && preview) preview.click();
        else openRecord(tr.dataset.openRecord);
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
  let createMode = false;
  let filterOpen = false;
  let createError = '';
  let createDraft = { full_name: '', phone: '', gender: fixture ? 'female' : '', year_of_birth: fixture ? '1994' : '' };

  const PAGE_LIMIT = 6;
  const activeFilters = () => ({
    keyword: cache.keyword.trim(),
    gender: cache.gender,
    sort: cache.sort??directoryDefaultSort,
    min_year: cache.minYear ? Number(cache.minYear) : null,
    max_year: cache.yearMode === 'range' && cache.maxYear ? Number(cache.maxYear) : null,
  });
  const currentUser=appState.user;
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
      cache.results={items:res.data.items.map(({phone,...item})=>({...item,phone_masked:item.phone_masked||(phone?maskPhone(phone):'')})),total,page:cache.page,total_pages:totalPages};
      box.innerHTML=resultMarkup();
      bindResultControls();
      return true;
    },
  });
  const runSearch=(page=cache.page,query=cache.appliedFilters||activeFilters(),immediate=true)=>search.schedule({page,query},{immediate});

  const resultMarkup = () => cache.hasSearched && cache.results
          ? `
        <div class="card md-staff-table-card">
          <div class="card-header">
            <h2 class="card-title" id="ps-results-heading" tabindex="-1">Bệnh nhân (${cache.results.total})</h2>
            ${fixture ? '<span class="badge badge-warn">Dữ liệu thử nghiệm</span>' : ''}
          </div>
          ${
            cache.results.items.length === 0
              ? `
            <div class="empty-state">
              <p>Không tìm thấy bệnh nhân phù hợp với bộ lọc hiện tại.</p>
              <button type="button" id="btn-open-create-pat" class="btn btn-primary btn-sm">Tạo bệnh nhân</button>
            </div>
          `
              : `
            ${
              cache.results.items.length > 1
                ? `<div class="inline-notice notice-info" style="margin-bottom:10px;">Khi có nhiều người trùng tên, đối chiếu 4 số cuối điện thoại che trước khi mở lịch sử.</div>`
                : ''
            }
            <div class="table-wrap md-staff-responsive-table">
              <table class="data-table md-staff-patient-table">
                <thead><tr><th scope="col">Bệnh nhân</th><th scope="col">Mã bệnh nhân</th><th scope="col">Điện thoại</th><th scope="col"><span class="sr-only">Thao tác</span></th></tr></thead>
                <tbody>${cache.results.items.map(p=>`<tr>
                  <td><strong>${escapeHtml(p.full_name)}</strong><span class="md-staff-table-line muted">${escapeHtml(patientDemographics(p))}</span></td>
                  <td class="mono">#${escapeHtml(p.patient_id)}${p.his_id ? `<span class="md-staff-table-line">HIS ${escapeHtml(p.his_id)}</span>` : ''}</td>
                  <td>${escapeHtml(p.phone_masked || 'Chưa cập nhật SĐT')}${p.exam_started_at || p.exam_date || p.follow_up_date ? `<span class="md-staff-table-line muted">${escapeHtml(examDetails(p))}${p.follow_up_date ? followUpBadge(p) : ''}</span>` : ''}</td>
                  <td class="md-staff-align-end"><button type="button" class="btn btn-outline btn-sm" data-open-pat-history="${escapeHtml(p.patient_id)}" aria-label="Xem hồ sơ: ${escapeHtml(p.full_name)}">Xem hồ sơ</button></td>
                </tr>`).join('')}</tbody>
              </table>
            </div>
            <div class="pagination">
              <span>Trang ${cache.results.page}/${cache.results.total_pages} (Tổng ${cache.results.total})</span>
              <div class="pagination-controls">
                ${pageJumpMarkup('ps', cache.results.page, cache.results.total_pages)}
                <button type="button" class="btn btn-outline btn-sm" id="ps-prev" ${cache.results.page <= 1 ? 'disabled' : ''}>Trang trước</button>
                <button type="button" class="btn btn-outline btn-sm" id="ps-next" ${cache.results.page >= cache.results.total_pages ? 'disabled' : ''}>Trang sau</button>
              </div>
            </div>
          `
          }
        </div>
      `
          : '';

  const render = (moveFocus=true) => {
    if (createMode) {
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-create-back-search" class="btn btn-outline btn-sm">← Về kết quả tìm kiếm</button>
          ${fixture ? '<span class="badge badge-warn">Dữ liệu thử nghiệm</span>' : ''}
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Tạo bệnh nhân mới</h1>
          </div>
        </div>
        <div class="card">
          ${
            createError
              ? `<div class="inline-notice notice-danger" role="alert" style="margin-bottom:12px;">
                  ${escapeHtml(createError)}
                  <div style="margin-top:8px;">
                    <button type="button" id="btn-dup-back-search" class="btn btn-outline btn-sm">Về kết quả tìm kiếm để đối chiếu</button>
                  </div>
                </div>`
              : ''
          }
          <form id="create-pat-form" class="form-stack" novalidate>
            <div class="field"><label for="cp-name">Họ và tên <span class="req-mark">*</span></label><input id="cp-name" type="text" value="${escapeHtml(createDraft.full_name)}" required /></div>
            <div class="field"><label for="cp-phone">Số điện thoại <span class="req-mark">*</span></label><input id="cp-phone" type="tel" inputmode="tel" value="${escapeHtml(createDraft.phone)}" required /></div>
            ${fixture ? '' : '<div class="field"><label for="cp-password">Mật khẩu ban đầu <span class="req-mark">*</span></label><input id="cp-password" type="password" autocomplete="new-password" minlength="6" required /></div>'}
            <div class="two-col-grid">
              <div class="field">
                <label for="cp-gender">Giới tính</label>
                <select id="cp-gender">
                  <option value="">Chưa cập nhật</option>
                  <option value="female" ${createDraft.gender === 'female' ? 'selected' : ''}>Nữ</option>
                  <option value="male" ${createDraft.gender === 'male' ? 'selected' : ''}>Nam</option>
                  ${appState.nativeSchema ? '' : `<option value="other" ${createDraft.gender === 'other' ? 'selected' : ''}>Khác</option>`}
                </select>
              </div>
              <div class="field"><label for="cp-year">Năm sinh</label><input id="cp-year" type="number" inputmode="numeric" value="${escapeHtml(createDraft.year_of_birth)}" /></div>
            </div>
            <div class="form-actions">
              <button type="button" id="btn-cp-cancel" class="btn btn-outline">Hủy</button>
              <button type="submit" id="btn-cp-save" class="btn btn-primary">Lưu bệnh nhân</button>
            </div>
          </form>
        </div>
      `;
      focusHeadingOrMain();
      const backToSearch = () => {
        createMode = false;
        createError = '';
        render();
      };
      root.querySelector('#btn-create-back-search').addEventListener('click', backToSearch);
      root.querySelector('#btn-cp-cancel').addEventListener('click', backToSearch);
      root.querySelector('#btn-dup-back-search')?.addEventListener('click', backToSearch);

      root.querySelector('#create-pat-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        createDraft = {
          full_name: root.querySelector('#cp-name').value.trim(),
          phone: root.querySelector('#cp-phone').value.trim(),
          gender: root.querySelector('#cp-gender').value,
          year_of_birth: root.querySelector('#cp-year').value,
        };
        const res = await apiRequest(fixture ? '/api/web-fixtures/doctor/patients' : '/api/doctor/patients', {
          method: 'POST',
          body: {
            full_name: createDraft.full_name,
            phone: createDraft.phone,
            gender: createDraft.gender || null,
            year_of_birth: createDraft.year_of_birth ? Number(createDraft.year_of_birth) : null,
            ...(fixture ? {} : { password: root.querySelector('#cp-password').value }),
          },
        });
        if (!res.ok) {
          createError = res.message;
          render();
          return;
        }
        createMode = false;
        createError = '';
        showToast('Đã tạo bệnh nhân', 'success');
        await navigate(`/staff/patients/${encodeURIComponent(res.data.patient_id ?? res.data.user_id)}`, {
          origin: { type: 'patient-search', label: 'Quay lại kết quả', path: '/staff/patients' },
        });
      });
      return;
    }

    root.innerHTML = `
      <section class="md-staff-view md-staff-patients">
      <div class="back-bar">
        <button type="button" id="btn-ps-back-queue" class="btn btn-outline btn-sm">← Quay lại hàng đợi</button>
        ${fixture ? '<span class="badge badge-warn">Dữ liệu thử nghiệm</span>' : ''}
      </div>

      <div class="page-header md-staff-page-heading">
        <div class="page-header-left">
          <p class="md-staff-eyebrow">Hồ sơ bệnh nhân</p>
          <h1 class="page-title">Danh sách bệnh nhân</h1>
          <p class="page-subtitle">Hiển thị bệnh nhân đã khám tại chi nhánh, tài khoản đăng ký gần đây nhất trước. Bạn cũng có thể tra cứu bệnh nhân mới bằng số điện thoại đầy đủ.</p>
        </div>
        ${searchFoldButton('patient-directory','Tìm trong danh sách bệnh nhân',filterOpen)}
      </div>

      ${searchFoldPanel('patient-directory',`<div class="card md-staff-filter">
        <div id="ps-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
        <form id="ps-form" class="form-stack" role="search" aria-label="Danh sách bệnh nhân" novalidate>
          <div class="two-col-grid md-staff-patient-main-fields">
            <div class="field">
              <label for="ps-keyword">Tìm trong danh sách bệnh nhân</label>
              ${staffSearchControl(`<input id="ps-keyword" type="search" maxlength="100" autocomplete="off" value="${escapeHtml(cache.keyword)}" placeholder="Tên, số điện thoại, mã bệnh nhân hoặc mã HIS" />`)}
            </div>
            <div class="field">
              <label for="ps-gender">Giới tính (tùy chọn)</label>
              <select id="ps-gender">
                <option value="all" ${cache.gender === 'all' ? 'selected' : ''}>Tất cả</option>
                <option value="female" ${cache.gender === 'female' ? 'selected' : ''}>Nữ</option>
                <option value="male" ${cache.gender === 'male' ? 'selected' : ''}>Nam</option>
                <option value="other" ${cache.gender === 'other' ? 'selected' : ''}>Khác</option>
              </select>
            </div>
            ${sortingField('ps-sort',directoryOrderChoices,cache.sort??directoryDefaultSort)}
          </div>

          <div class="two-col-grid">
            <div class="field">
              <label for="ps-min-year">${cache.yearMode === 'range' ? 'Từ năm sinh' : 'Năm sinh'}</label>
              <input id="ps-min-year" type="number" inputmode="numeric" value="${escapeHtml(cache.minYear)}" placeholder="VD: 1994" />
            </div>
            ${
              cache.yearMode === 'range'
                ? `<div class="field">
                    <label for="ps-max-year">Đến năm sinh</label>
                    <input id="ps-max-year" type="number" inputmode="numeric" value="${escapeHtml(cache.maxYear)}" placeholder="VD: 2000" />
                  </div>`
                : `<div class="field" style="justify-content:flex-end;">
                    <button type="button" id="btn-toggle-year-range" class="btn btn-outline btn-sm">Thêm năm kết thúc</button>
                  </div>`
            }
          </div>

          ${
            cache.yearMode === 'range'
              ? `<div><button type="button" id="btn-toggle-year-single" class="btn btn-ghost btn-sm">Chỉ dùng một năm</button></div>`
              : ''
          }

          <div class="form-actions">
            <button type="button" id="btn-ps-reset" class="btn btn-outline">Xóa bộ lọc</button>
          </div>
        </form>
      </div>`,filterOpen)}

      <div id="ps-results" aria-live="polite">
      ${resultMarkup()}
      </div>
      </section>
    `;

    if(moveFocus) focusHeadingOrMain();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }

    root.querySelector('#btn-ps-back-queue').addEventListener('click', () => navigate('/staff/queue'));
    bindSearchFold(root,'patient-directory',{onToggle:open=>{filterOpen=open;}});
    const form=root.querySelector('#ps-form');
    const update=()=>{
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
      cache.results=null;cache.hasSearched=false;cache.appliedFilters=null;cache.page=1;
      const validYear=v=>!v || (/^\d{4}$/.test(v) && Number(v)>=1900 && Number(v)<=new Date().getFullYear());
      if (![cache.minYear,cache.maxYear].every(validYear) || minEl.validity.badInput || maxEl?.validity.badInput ||
          (cache.minYear && cache.maxYear && Number(cache.minYear)>Number(cache.maxYear))){
        search.cancel();
        const results=root.querySelector('#ps-results');
        results.replaceChildren();results.removeAttribute('aria-busy');
        err.textContent='Nhập năm sinh đủ 4 chữ số; năm bắt đầu không được lớn hơn năm kết thúc.';
        err.hidden=false;
        if(cache.minYear) minEl.setAttribute('aria-invalid','true');
        if(cache.maxYear) maxEl?.setAttribute('aria-invalid','true');
        return;
      }
      void runSearch(1,activeFilters(),false);
    };
    form.addEventListener('submit',e=>e.preventDefault());
    form.querySelectorAll('input').forEach(field=>bindSearchInput(field,update));
    form.querySelectorAll('select').forEach(field=>field.addEventListener('change',update));
    root.querySelector('#btn-toggle-year-range')?.addEventListener('click',()=>{
      search.cancel();cache.yearMode='range';redrawFilters();root.querySelector('#ps-max-year')?.focus();
      if(!cache.hasSearched) root.querySelector('#ps-gender')?.dispatchEvent(new Event('change'));
    });
    root.querySelector('#btn-toggle-year-single')?.addEventListener('click',()=>{
      search.cancel();cache.yearMode='single';cache.maxYear='';redrawFilters();root.querySelector('#ps-min-year')?.focus();
      root.querySelector('#ps-gender')?.dispatchEvent(new Event('change'));
    });
    root.querySelector('#btn-ps-reset').onclick=()=>{
      search.cancel();
      Object.assign(cache,{keyword:'',gender:'all',sort:directoryDefaultSort,yearMode:'single',minYear:'',maxYear:'',page:1,hasSearched:false,appliedFilters:null,results:null});
      redrawFilters();root.querySelector('#ps-keyword')?.focus();void runSearch(1,activeFilters(),true);
    };

    bindResultControls();
  };
  const bindResultControls = () => {
    root.querySelector('#btn-open-create-pat')?.addEventListener('click', () => {
      const keyword = cache.appliedFilters?.keyword || '';
      const isPhone = /^0\d{9}$/.test(keyword);
      createDraft = {
        full_name: isPhone ? '' : keyword,
        phone: isPhone ? keyword : '',
        gender: fixture ? 'female' : '',
        year_of_birth: fixture ? cache.minYear || '1994' : '',
      };
      createMode = true;
      createError = '';
      render();
    });

    root.querySelectorAll('[data-open-pat-history]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cache.scrollY = window.scrollY;
        navigate(`/staff/patients/${encodeURIComponent(btn.dataset.openPatHistory)}`, {
          origin: { type: 'patient-search', label: 'Quay lại kết quả', path: '/staff/patients' },
        });
      });
    });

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
}

// =========================================================================
// 3. Patient History (Staff view · GET /api/medical_records/patients/:id)
// =========================================================================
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
  const doctorHistory = appState.user.role === 'doctor';
  const latestRecord = items[0];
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
    const direction=cache.history.sort==='oldest'?1:-1;
    const filtered=items.filter(r=>dateInRange(r.exam_date||r.exam_started_at,cache.history.dateRange)&&matchesSearch(cache.history.keyword,formatRecordCode(r.medical_record_id),r.medical_record_id,r.template_id,r.assigned_doctor_name,statusLabel(r.status),examDetails(r)));
    filtered.sort((a,b)=>{
      const ad=clinicDay(a.exam_started_at)||clinicDay(a.exam_date)||clinicDay(a.created_at);
      const bd=clinicDay(b.exam_started_at)||clinicDay(b.exam_date)||clinicDay(b.created_at);
      if(Boolean(ad)!==Boolean(bd)) return ad?-1:1;
      return direction*(ad.localeCompare(bd)||Number(a.medical_record_id)-Number(b.medical_record_id));
    });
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
                      <strong><span class="mono">${escapeHtml(formatRecordCode(r.medical_record_id))}</span> · ${escapeHtml(r.template_id || 'Phiếu khám')}</strong>
                      <span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span>
                    </div>
                    <div class="muted">${escapeHtml(doctorDisplay(r))} · ${escapeHtml(examDetails(r))}</div>
                    <div>${followUpBadge(r)}</div>
                    <div class="page-actions" style="margin-top:4px;">
                      <button type="button" class="btn btn-primary btn-sm" data-open-hist-rec="${escapeHtml(r.medical_record_id)}">Mở tổng quan ${escapeHtml(formatRecordCode(r.medical_record_id))}</button>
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
          <h1 class="page-title">${doctorHistory?'':'Lịch sử bệnh nhân · '}${escapeHtml(patientName)}</h1>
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
            ${sortingField('ph-sort',dateOrderChoices,cache.history.sort??'newest')}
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
      cache.history.sort=historySort.value='newest';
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

    root.querySelector('#btn-doc-new-intake')?.addEventListener('click', () => {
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
        origin: {
          type: 'patient-history',
          label: 'Quay lại lịch sử bệnh nhân',
          path: `/staff/patients/${encodeURIComponent(patientId)}`,
          parentOrigin: origin,
        },
        hasFormInHistory: false,
      };
      navigate('/patient/intake', {
        origin: appState.drafts.intake.origin,
      });
    });

    const recent=root.querySelector('[data-open-recent-rec]');
    recent?.addEventListener('click',()=>openRecord(recent.dataset.openRecentRec));
  };
  render();
}
