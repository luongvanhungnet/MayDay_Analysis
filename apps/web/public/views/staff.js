import {bindSearchInput, createLiveSearch, matchesSearch, preserveSearchFocus, searchSpinner} from '../live-search.js';
import {bindDateRange,dateInRange,dateRangeError,dateRangeMarkup} from '../date-range.js';
import {doctorDisplay} from './doctor-label.js';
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

// =========================================================================
// 1. Staff Queue (ĐD, BS, QT · GET /api/medical_records/all)
// =========================================================================
export async function renderStaffQueueView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.queue;
  const PAGE_LIMIT = 6;
  let data = null;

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
    async run({page,status,keyword},{signal,isCurrent}) {
      const qs=new URLSearchParams({page:String(page),limit:String(PAGE_LIMIT)});
      if(status!=='active') qs.set('status',status);
      if(keyword.trim()) qs.set('keyword',keyword.trim());
      const box=root.querySelector('#q-results');
      if (!box?.isConnected) return false;
      const res=await apiRequest(`/api/medical_records/all?${qs}`,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
      if(!isCurrent() || !box.isConnected || appState.user!==user || location.pathname!=='/staff/queue') return false;
      box.removeAttribute('aria-busy');
      if(!res.ok) {
        box.innerHTML=`<div class="live-search-errors"><div class="inline-notice notice-danger" role="alert">${escapeHtml(res.message)}</div><button type="button" id="btn-q-retry" class="btn btn-outline btn-sm">Thử lại</button></div>`;
        box.querySelector('#btn-q-retry').onclick=()=>load();
        return false;
      }
      data=res.data || {items:[],total:0,page:1};
      cache.page=Number(data.page||page);
      preserveSearchFocus(root,()=>render(false));
      return true;
    },
  });
  const load=(immediate=true)=>loadQueue.schedule({page:cache.page||1,status:cache.status,keyword:cache.keyword||''},{immediate});

  const render = (moveFocus=true) => {
    const isDoctor = appState.user.role === 'doctor';
    const isNurse = appState.user.role === 'nurse';
    const items = Array.isArray(data?.items) ? data.items : [];
    const total = Number(data?.total ?? items.length);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
    const currentStatusLabel = statusOptions.find((o) => o.val === cache.status)?.label || cache.status;

    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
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
          ${isNurse ? `<button type="button" id="btn-q-pending" class="btn ${cache.status === 'pending' ? 'btn-primary' : 'btn-outline'} btn-sm" aria-pressed="${cache.status === 'pending'}">Chờ tiếp nhận</button>` : ''}
          ${isDoctor ? `<button type="button" id="btn-open-patient-search" class="btn btn-primary btn-sm">Tìm bệnh nhân</button>` : ''}
        </div>
      </div>

      <!-- Desktop Filter Bar -->
      <div class="card">
        <form class="filter-bar live-search-filter" role="search" id="q-filter-form" aria-label="Bộ lọc hàng đợi khám" aria-describedby="q-filter-help">
          <div class="field">
            <label for="q-filter-status">Trạng thái</label>
            <select id="q-filter-status">
              ${statusOptions
                .map((o) => `<option value="${o.val}" ${cache.status === o.val ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field">
            <label for="q-filter-patient">Tên bệnh nhân, bác sĩ, mã hồ sơ hoặc mẫu phiếu</label>
            <input id="q-filter-patient" type="search" maxlength="100" autocomplete="off" value="${escapeHtml(cache.keyword||'')}" placeholder="VD: Nguyễn An, HS-217" />
          </div>
          <button type="button" id="btn-q-clear" class="btn btn-outline btn-sm">Xóa bộ lọc</button>
        </form>
        <p class="muted filter-context-help" id="q-filter-help">Kết quả tự cập nhật theo từ khóa và trạng thái.</p>
      </div>

      <div id="q-results">
      ${items.length ? `<section class="care-panel" aria-label="Tóm tắt trang hàng đợi">
        <span class="care-kicker">Bàn giao ca khám</span><h2>Trong ${items.length} hồ sơ trên trang này</h2>
        <div class="care-strip">
          <span class="care-chip"><b>${items.filter(r=>r.status==='pending').length}</b> chờ tiếp nhận</span>
          <span class="care-chip"><b>${items.filter(r=>r.status==='in_progress').length}</b> đang khám</span>
          <span class="care-chip"><b>${items.filter(r=>r.status==='pending' && !r.assigned_doctor_id).length}</b> đang chờ phân công</span>
        </div>
      </section>` : ''}
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Danh sách hồ sơ · ${total} kết quả</h2>
          <span class="muted">Đang lọc: <strong>${escapeHtml(currentStatusLabel)}</strong></span>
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
                  <th>Mã hồ sơ</th>
                  <th>Bệnh nhân</th>
                  <th>Mẫu phiếu</th>
                  <th>Lần khám và tái khám</th>
                  <th>Trạng thái</th>
                  <th>Phân công</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${items
                  .map(
                    (r) => `
                  <tr class="clickable" data-open-record="${escapeHtml(r.medical_record_id)}">
                    <td><strong class="mono">${escapeHtml(formatRecordCode(r.medical_record_id))}</strong></td>
                    <td><strong>${escapeHtml(r.patient_name)}</strong> <span class="muted">(#${escapeHtml(r.patient_id)})</span>
                      <div class="muted">${escapeHtml(patientDemographics(r))}</div>
                    </td>
                    <td class="mono">${escapeHtml(r.template_id || '—')}</td>
                    <td><div>${escapeHtml(examDetails(r))}</div><div>${followUpBadge(r)}</div></td>
                    <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span></td>
                    <td>${escapeHtml(doctorDisplay(r))}</td>
                    <td><div class="queue-record-actions">
                      <button type="button" class="btn btn-outline btn-sm" data-preview-visit="${escapeHtml(r.medical_record_id)}">Xem nhanh</button>
                      <button type="button" class="btn btn-outline btn-sm queue-row-open" data-open-record-btn="${escapeHtml(r.medical_record_id)}">Mở hồ sơ</button>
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
                <div class="muted">${escapeHtml(doctorDisplay(r))} · ${escapeHtml(examDetails(r))}</div>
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
            <button type="button" class="btn btn-outline btn-sm" id="q-prev" ${cache.page <= 1 ? 'disabled' : ''}>Trang trước</button>
            <button type="button" class="btn btn-outline btn-sm" id="q-next" ${cache.page >= totalPages ? 'disabled' : ''}>Trang sau</button>
          </div>
        </div>
      </div>
      </div>
    `;

    if(moveFocus) focusHeadingOrMain();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }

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
      tr.addEventListener('click', () => openRecord(tr.dataset.openRecord));
    });

    root.querySelector('#btn-queue-reload').addEventListener('click', async () => {
      if (await load()) showToast('Đã tải lại hàng đợi khám', 'success');
    });

    root.querySelector('#btn-open-patient-search')?.addEventListener('click', () => {
      navigate('/staff/patients', {
        origin: { type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue' },
      });
    });

    const keyword=root.querySelector('#q-filter-patient');
    const status=root.querySelector('#q-filter-status');
    const applyFilters=(nextStatus, nextKeyword, immediate=false)=>{
      cache.status=nextStatus;cache.keyword=nextKeyword;cache.page=1;
      return load(immediate);
    };
    const onFilter=()=>applyFilters(status.value,keyword.value);
    root.querySelector('#q-filter-form').addEventListener('submit',e=>e.preventDefault());
    bindSearchInput(keyword,onFilter);
    status.addEventListener('change',onFilter);
    root.querySelector('#btn-q-pending')?.addEventListener('click',()=>applyFilters(cache.status==='pending'?'active':'pending',keyword.value,true));
    root.querySelector('#btn-q-clear').onclick=()=>{
      keyword.value='';keyword.dispatchEvent(new Event('live-search-reset'));status.value='active';
      return applyFilters('active','',true);
    };

    root.querySelector('#q-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });
    root.querySelector('#q-next')?.addEventListener('click', async () => {
      cache.page = Math.min(totalPages, cache.page + 1);
      await load();
    });
  };

  render();
  await load();
}

// =========================================================================
// 2. Doctor Patient Search & Create Patient (ISOLATED FIXTURE — BE handler missing)
// =========================================================================
export async function renderPatientSearchView(root, { forceReadback = false } = {}) {
  clearDirtyGuard();
  if (appState.user.role !== 'doctor') {
    root.innerHTML = `
      <div class="back-bar"><button type="button" id="btn-ps-back" class="btn btn-outline btn-sm">← Quay lại hàng đợi</button></div>
      <div class="inline-notice notice-danger" role="alert">Chức năng Tìm bệnh nhân chỉ dành cho vai trò Bác sĩ.</div>
    `;
    root.querySelector('#btn-ps-back').addEventListener('click', () => navigate('/staff/queue'));
    return;
  }

  const fixture = appState.fixtureConfig.patientSearchFixture;

  const cache = appState.viewCache.patientSearch;
  let createMode = false;
  let createError = '';
  let createDraft = { full_name: '', phone: '', gender: fixture ? 'female' : '', year_of_birth: fixture ? '1994' : '' };

  const PAGE_LIMIT = 6;
  const activeFilters = () => ({
    keyword: cache.keyword.trim(),
    gender: cache.gender,
    min_year: cache.minYear ? Number(cache.minYear) : null,
    max_year: cache.yearMode === 'range' && cache.maxYear ? Number(cache.maxYear) : null,
  });
  const currentUser=appState.user;
  const renderResults = () => preserveSearchFocus(root,()=>render(false));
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
      if(!res.ok || !Array.isArray(res.data?.items)){
        cache.hasSearched=false;cache.results=null;
        box.innerHTML=`<div class="card live-search-errors"><div class="inline-notice notice-danger" role="alert">${escapeHtml(res.ok?'Máy chủ không trả danh sách bệnh nhân.':res.message)}</div><button type="button" class="btn btn-outline btn-sm" id="ps-retry">Thử lại</button></div>`;
        box.querySelector('#ps-retry').onclick=()=>runSearch(page,query,true);
        return false;
      }
      const reportedTotal=Number(res.data.total??res.data.total_records??res.total??res.data.items.length);
      const total=Number.isInteger(reportedTotal)&&reportedTotal>=0?reportedTotal:res.data.items.length;
      const totalPages=Math.max(1,Math.ceil(total/PAGE_LIMIT));
      cache.hasSearched=true;cache.appliedFilters=query;cache.page=Math.min(totalPages,Number(res.data.page)||page);
      cache.results={items:res.data.items.map(({phone,...item})=>({...item,phone_masked:item.phone_masked||(phone?maskPhone(phone):'')})),total,page:cache.page,total_pages:totalPages};
      renderResults();
      return true;
    },
  });
  const runSearch=(page=cache.page,query=cache.appliedFilters||activeFilters(),immediate=true)=>search.schedule({page,query},{immediate});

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
      <div class="back-bar">
        <button type="button" id="btn-ps-back-queue" class="btn btn-outline btn-sm">← Quay lại hàng đợi</button>
        ${fixture ? '<span class="badge badge-warn">Dữ liệu thử nghiệm</span>' : ''}
      </div>

      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Tìm bệnh nhân</h1>
          <p class="page-subtitle">Tìm bệnh nhân đã khám tại chi nhánh hoặc nhập đầy đủ số điện thoại của bệnh nhân mới.</p>
        </div>
      </div>

      <div class="card">
        <div id="ps-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
        <form id="ps-form" class="form-stack" role="search" aria-label="Tìm bệnh nhân" novalidate>
          <div class="two-col-grid">
            <div class="field">
              <label for="ps-keyword">Họ tên, số điện thoại, mã bệnh nhân hoặc mã HIS</label>
              <input id="ps-keyword" type="search" maxlength="100" autocomplete="off" value="${escapeHtml(cache.keyword)}" placeholder="VD: Nguyễn Mẫu An" />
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
                    <button type="button" id="btn-toggle-year-range" class="btn btn-outline btn-sm">Khoảng năm sinh</button>
                  </div>`
            }
          </div>

          ${
            cache.yearMode === 'range'
              ? `<div><button type="button" id="btn-toggle-year-single" class="btn btn-ghost btn-sm">Chuyển về một mốc năm sinh</button></div>`
              : ''
          }

          <div class="form-actions">
            <button type="button" id="btn-ps-reset" class="btn btn-outline">Xóa bộ lọc</button>
          </div>
        </form>
      </div>

      <div id="ps-results">
      ${
        cache.hasSearched && cache.results
          ? `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title" id="ps-results-heading" tabindex="-1">Kết quả tìm kiếm (${cache.results.total})</h2>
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
            <div class="card-list">
              ${cache.results.items
                .map(
                  (p) => `
                <div class="list-card">
                  <div class="list-card-row">
                    <strong>${escapeHtml(p.full_name)} · <span class="mono">${escapeHtml(p.phone_masked || 'Chưa cập nhật SĐT')}</span></strong>
                    <button type="button" class="btn btn-primary btn-sm" data-open-pat-history="${escapeHtml(p.patient_id)}">Mở lịch sử bệnh nhân</button>
                  </div>
                  <div class="muted">${escapeHtml(patientDemographics(p))} · Mã BN #${escapeHtml(p.patient_id)}</div>
                  ${p.exam_date || p.exam_started_at || p.follow_up_date ? `<div>${escapeHtml(examDetails(p))} · ${followUpBadge(p)}</div>` : ''}
                </div>
              `
                )
                .join('')}
            </div>
            <div class="pagination">
              <span>Trang ${cache.results.page}/${cache.results.total_pages} (Tổng ${cache.results.total})</span>
              <div class="pagination-controls">
                <button type="button" class="btn btn-outline btn-sm" id="ps-prev" ${cache.results.page <= 1 ? 'disabled' : ''}>Trang trước</button>
                <button type="button" class="btn btn-outline btn-sm" id="ps-next" ${cache.results.page >= cache.results.total_pages ? 'disabled' : ''}>Trang sau</button>
              </div>
            </div>
          `
          }
        </div>
      `
          : ''
      }
      </div>
    `;

    if(moveFocus) focusHeadingOrMain();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }

    root.querySelector('#btn-ps-back-queue').addEventListener('click', () => navigate('/staff/queue'));
    const form=root.querySelector('#ps-form');
    const update=()=>{
      const err=root.querySelector('#ps-err');
      const minEl=root.querySelector('#ps-min-year');
      const maxEl=root.querySelector('#ps-max-year');
      err.hidden=true;
      minEl.removeAttribute('aria-invalid');maxEl?.removeAttribute('aria-invalid');
      cache.keyword=form.querySelector('#ps-keyword').value;
      cache.gender=form.querySelector('#ps-gender').value;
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
      if(!(cache.keyword.trim() || cache.gender!=='all' || cache.minYear || cache.maxYear)){
        search.cancel();
        const results=root.querySelector('#ps-results');
        results.replaceChildren();results.removeAttribute('aria-busy');
        return;
      }
      void runSearch(1,activeFilters(),false);
    };
    form.addEventListener('submit',e=>e.preventDefault());
    form.querySelectorAll('input').forEach(field=>bindSearchInput(field,update));
    form.querySelector('#ps-gender').addEventListener('change',update);
    root.querySelector('#btn-toggle-year-range')?.addEventListener('click',()=>{
      search.cancel();cache.yearMode='range';renderResults();root.querySelector('#ps-max-year')?.focus();
      if(!cache.hasSearched) root.querySelector('#ps-gender')?.dispatchEvent(new Event('change'));
    });
    root.querySelector('#btn-toggle-year-single')?.addEventListener('click',()=>{
      search.cancel();cache.yearMode='single';cache.maxYear='';renderResults();root.querySelector('#ps-min-year')?.focus();
      root.querySelector('#ps-gender')?.dispatchEvent(new Event('change'));
    });
    root.querySelector('#btn-ps-reset').onclick=()=>{
      search.cancel();
      Object.assign(cache,{keyword:'',gender:'all',yearMode:'single',minYear:'',maxYear:'',page:1,hasSearched:false,appliedFilters:null,results:null});
      renderResults();root.querySelector('#ps-keyword')?.focus();
    };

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
  if (forceReadback && cache.hasSearched) await runSearch();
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
  const cache = appState.viewCache.patientSearch;
  if (cache.history?.patientId !== patientId) cache.history = {patientId,page:1};
  cache.history.dateRange??={};
  let historyBox;
  const historySearch=createLiveSearch({
    pending(){historyBox=root.querySelector('#ph-results');historyBox.setAttribute('aria-busy','true');historyBox.innerHTML=searchSpinner();},
    run(_,{isCurrent}){if(isCurrent() && historyBox?.isConnected) preserveSearchFocus(root,()=>render(false));},
  });
  const render = (moveFocus=true) => {
    const filtered=items.filter(r=>dateInRange(r.exam_date||r.exam_started_at,cache.history.dateRange)&&matchesSearch(cache.history.keyword,formatRecordCode(r.medical_record_id),r.medical_record_id,r.template_id,r.assigned_doctor_name,statusLabel(r.status),examDetails(r)));
    const page = listPage(filtered,cache.history.page,6);
    cache.history.page = page.current;
    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-ph-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button>
      </div>

      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Lịch sử bệnh nhân · ${escapeHtml(patientName)}</h1>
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

      <div class="card">
        <div class="field" role="search" style="margin-bottom:12px"><label for="ph-search">Tìm trong lịch sử khám</label><input id="ph-search" type="search" maxlength="100" autocomplete="off" value="${escapeHtml(cache.history.keyword||'')}" placeholder="Mã hồ sơ, bác sĩ, mẫu phiếu, ngày hoặc trạng thái"></div>
        ${dateRangeMarkup('ph-date',cache.history.dateRange,'Ngày khám')}
        <div id="ph-results">
        <h2 class="card-title" style="margin-bottom:10px;">Hồ sơ khám (${filtered.length})</h2>
        ${
          filtered.length === 0
            ? `<div class="empty-state">${items.length?'Không tìm thấy hồ sơ phù hợp.':'Bệnh nhân chưa có hồ sơ khám nào.'}</div>`
            : `<div class="card-list">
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
              </div>`
        }
        ${listPageControls(page,'ph-page','Phân trang lịch sử khám')}
        </div>
      </div>
    `;

    if(moveFocus) focusHeadingOrMain();
    bindSearchInput(root.querySelector('#ph-search'),value=>{
      cache.history.keyword=value;cache.history.page=1;
      if(!dateRangeError(cache.history.dateRange))void historySearch.schedule(value);
    });
    bindDateRange(root,'ph-date',(range,error)=>{
      cache.history.dateRange=range;cache.history.page=1;
      if(error){
        historySearch.cancel();
        const box=root.querySelector('#ph-results');
        box.removeAttribute('aria-busy');
        box.innerHTML=`<p class="inline-notice notice-danger" role="alert">${escapeHtml(error)}</p>`;
      }else void historySearch.schedule(null);
    });
    attachListPagination(root,'ph-page',delta=>{cache.history.page+=delta},()=>render());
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

    root.querySelectorAll('[data-open-hist-rec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate(`/records/${encodeURIComponent(btn.dataset.openHistRec)}`, {
          origin: {
            type: 'patient-history',
            label: 'Quay lại lịch sử bệnh nhân',
            path: `/staff/patients/${encodeURIComponent(patientId)}`,
            parentOrigin: origin,
          },
        });
      });
    });
  };
  render();
}
