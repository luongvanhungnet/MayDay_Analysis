import {bindPageJump, pageJumpMarkup} from '../page-jump.js';
import { explicitVisitTypeLabel } from './visit-type.js';
import {doctorDisplay} from './doctor-label.js';
import {mountQuickInputs} from '../quick-inputs.js';
import { icon } from '../ui-kit.js';
import {
  apiRequest,
  fetchAuthorizedImageBlobUrl,
  hydrateAuthImages,
  trackBlobUrl,
  releaseBlobUrl,
  escapeHtml,
  formatTime,
  formatRecordCode,
  todayIsoDate,
  statusLabel,
  genderLabel,
  milestoneLabel,
  MILESTONE_LABELS,
  showToast,
  openDialog,
  dialogDetails,
  confirmDialog,
  renderSkeleton,
} from '../api.js';
import {
  appState,
  navigate,
  getCurrentOrigin,
  patchCurrentHistoryState,
  setDirtyGuard,
  clearDirtyGuard,
  focusHeadingOrMain,
} from '../router.js';
import {bindSearchInput,createLiveSearch,matchesSearch,preserveSearchFocus,searchSpinner} from '../live-search.js';
import {bindDateRange,clinicDay,dateInRange,dateRangeError,dateRangeMarkup} from '../date-range.js';
import {matchesCareRecord} from './care-search.js';
import { evaluateShowIf } from './admin.js';
import { renderNativeIntake } from './native-intake.js';

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

// Localize date-only values without inventing a time or shifting across time zones.
const clinicCalendar = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'});
function clinicDateKey() {
  const parts = Object.fromEntries(clinicCalendar.formatToParts().map(({type,value}) => [type,value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function dateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
}
function displayDate(value) {
  const date = dateKey(value);
  if (!date) return formatTime(value);
  const [year,month,day] = date.split('-');
  return `${day}/${month}/${year}`;
}

export function patientDemographics(record) {
  const year = Number(record.patient_year_of_birth ?? record.year_of_birth);
  const currentYear = Number(clinicDateKey().slice(0,4));
  const reportedAge = Number(record.patient_age ?? record.age ?? NaN);
  const knownAge = Number.isInteger(reportedAge) && reportedAge >= 0 && reportedAge <= 130;
  const birthText = Number.isInteger(year) && year >= 1900 && year <= currentYear
    ? `Sinh năm ${year} · ${knownAge ? reportedAge : `khoảng ${currentYear - year}`} tuổi`
    : knownAge ? `${reportedAge} tuổi · Chưa cập nhật năm sinh` : 'Chưa cập nhật năm sinh';
  const gender = record.patient_gender ?? record.gender;
  return `${genderLabel(({Nam:'male',Nu:'female',Khac:'other'})[gender] ?? gender)} · ${birthText}`;
}

export function examDetails(record) {
  const examStarted = record.exam_started_at;
  const examDate = record.exam_date;
  const visit = Number(record.visit_number);
  const visitLabel = explicitVisitTypeLabel(record.visit_type) || (Number.isInteger(visit) && visit > 0
    ? visit === 1 ? 'Khám lần đầu' : `Tái khám lần ${visit - 1}`
    : '');
  const timeLabels = [
    record.intake_submitted_at ? `Gửi phiếu: ${displayDate(record.intake_submitted_at)}` : '',
    examStarted || examDate ? `Khám: ${displayDate(examStarted || examDate)}` : '',
    !Object.hasOwn(record,'exam_date') && !examStarted && record.created_at ? `Thời điểm hồ sơ: ${formatTime(record.created_at)}` : '',
    record.completed_at ? `Hoàn tất: ${formatTime(record.completed_at)}` : record.updated_at ? `Cập nhật: ${formatTime(record.updated_at)}` : '',
  ].filter(Boolean);
  return [visitLabel,...timeLabels].filter(Boolean).join(' · ') || 'Chưa có thời điểm khám';
}

export function followUpDetails(record) {
  const date = dateKey(record.follow_up_date);
  if (date) {
    const today = clinicDateKey();
    return {
      date,
      label: date === today ? `Tái khám hôm nay · ${displayDate(date)}`
        : date > today ? `Hẹn tái khám ${displayDate(date)}` : `Ngày hẹn tái khám đã qua · ${displayDate(date)}`,
      tone: date >= today ? 'ok' : 'neutral',
    };
  }
  return {
    date:'',
    label:Object.hasOwn(record,'follow_up_date') && record.exam_date ? 'Chưa đặt lịch tái khám' : 'Chưa có thông tin hẹn tái khám',
    tone:'neutral',
  };
}

export function followUpBadge(record) {
  const {label,tone} = followUpDetails(record);
  return `<span class="badge badge-${tone}">${escapeHtml(label)}</span>`;
}

export function listPage(items, page, pageSize) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.max(1, Math.min(totalPages, page || 1));
  return { current,totalPages,items:items.slice((current-1)*pageSize,current*pageSize) };
}

export function listPageControls(page, prefix, label) {
  if (page.totalPages < 2) return '';
  return `<nav class="pagination" aria-label="${escapeHtml(label)}">
    <span>Trang ${page.current}/${page.totalPages}</span>
    <div class="pagination-controls">
      ${pageJumpMarkup(prefix,page.current,page.totalPages)}
      <button type="button" class="btn btn-outline btn-sm" id="${prefix}-prev" ${page.current <= 1 ? 'disabled' : ''}>Trang trước</button>
      <button type="button" class="btn btn-outline btn-sm" id="${prefix}-next" ${page.current >= page.totalPages ? 'disabled' : ''}>Trang sau</button>
    </div>
  </nav>`;
}

export function attachListPagination(root, prefix, setPage, render) {
  const pageInput = () => root.querySelector('#' + CSS.escape(prefix + '-page-number'));
  const current = pageInput()?.defaultValue;
  bindPageJump(root,prefix,async page=>{
    if(page===Number(current))return;
    setPage(page-Number(current));
    await render();
    pageInput()?.focus();
  });
  for (const [suffix, delta] of [['prev',-1],['next',1]]) {
    root.querySelector(`#${prefix}-${suffix}`)?.addEventListener('click', () => {
      setPage(delta);
      render();
      const next = root.querySelector(`#${prefix}-${suffix}:not(:disabled)`) ||
        root.querySelector(`#${prefix}-${delta===1?'prev':'next'}:not(:disabled)`);
      next?.focus();
    });
  }
}

function newIdempotencyKey(prefix) {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}:${rand}`;
}

function addDaysIso(isoDate, delta) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  return dt.toISOString().slice(0, 10);
}

export function buildUas7WeekModel(startDate, weekApiData) {
  const items = Array.isArray(weekApiData?.items) ? weekApiData.items : [];
  const byDate = new Map(items.map((x) => [String(x.score_date).slice(0, 10), x]));
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDaysIso(startDate, i);
    const hit = byDate.get(date);
    if (hit) {
      days.push({
        date,
        recorded: true,
        iss: Number(hit.iss7),
        hss: Number(hit.hss7),
        total: Number(hit.daily_score),
      });
    } else {
      days.push({ date, recorded: false });
    }
  }
  const completedDays = Number(weekApiData?.completed_days ?? days.filter((d) => d.recorded).length);
  const weekScore = Number(weekApiData?.week_score ?? days.reduce((s, d) => s + (d.recorded ? d.total : 0), 0));
  const missingDays = Math.max(0, 7 - completedDays);
  const isCompleteWeek = completedDays >= 7;
  const endDate = addDaysIso(startDate, 6);
  const summaryBanner = isCompleteWeek
    ? `${weekScore} điểm · 7/7 ngày đã ghi · Mức độ (API): ${weekApiData?.severity_label || '—'}`
    : `${weekScore} điểm · ${completedDays}/7 ngày đã ghi · Tuần chưa đủ dữ liệu`;
  return { startDate, endDate, days, completedDays, missingDays, weekScore, isCompleteWeek, summaryBanner };
}

// A missing entry is not a zero: only display a weekly clinical total once all seven days are present.
function calendarMonday(day) {
  const dow = new Date(day+'T12:00:00Z').getUTCDay();
  return addDaysIso(day,-((dow+6)%7));
}
function weekSummary(week,title,chart=false) {
  const dateLabel=day=>displayDate(day);
  const days=week.days.map(d=>{
    const dow=new Date(d.date+'T12:00:00Z').getUTCDay();
    const score=d.recorded && Number.isFinite(d.total) ? d.total : null;
    const label=dateLabel(d.date)+': '+(score===null?'chưa ghi':score+' điểm');
    return `<li class="ps-week-day" data-recorded="${score!==null}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">
      ${chart?`<span class="ps-bar-stage" aria-hidden="true">${score===null?'—':`<i style="--score:${Math.max(0,Math.min(6,score))}"></i>`}</span>`:''}
      <span>${dow===0?'CN':'T'+(dow+1)}</span></li>`;
  }).join('');
  return `<section class="ps-week ps-panel" aria-label="${escapeHtml(title)}"><h2>${escapeHtml(title)}</h2>
    <p>${dateLabel(week.startDate)} – ${dateLabel(week.endDate)}</p>
    <div class="ps-score">${week.completedDays>0?`<strong>${week.weekScore}</strong> <small>${week.isCompleteWeek?'/ 42 điểm UAS7':'điểm đã ghi'}</small>`:'<strong>—</strong> <small>Chưa có điểm</small>'}</div>
    <ul class="ps-week-strip ${chart?'ps-chart':''}">${days}</ul><small>Đã ghi ${week.completedDays}/7 ngày${week.completedDays&&!week.isCompleteWeek?' · Chưa đủ dữ liệu tuần':''}</small></section>`;
}
const recordTitle=r=>r.template_name || r.template_id || 'Phiếu khám';
function recordTime(r) {
  return [r.updated_at,r.completed_at,r.exam_started_at,r.exam_date,r.intake_submitted_at,r.created_at]
    .map(clinicDay).filter(Boolean).sort().at(-1)||'';
}
const overviewRoutes={records:'/patient/records',lesions:'/patient/tracking/lesions',intake:'/patient/intake',uas:'/patient/tracking/uas7'};
export async function renderPatientOverviewView(root) {
  clearDirtyGuard();
  const owner=appState.user, today=clinicDateKey(), monday=calendarMonday(today), previous=addDaysIso(monday,-7);
  root.innerHTML='<div data-ps-loading>'+renderSkeleton('Đang tải tổng quan bệnh nhân...')+'</div>';
  const marker=root.firstElementChild;
  const [recordsResult,weekResult]=await Promise.all([
    apiRequest('/api/medical_records/patients/'+encodeURIComponent(owner.id)),
    apiRequest('/api/uas7-scores/week/'+encodeURIComponent(owner.id)+'?start_date='+encodeURIComponent(previous)),
  ]);
  if (!marker.isConnected || owner!==appState.user) return;
  const records=recordsResult.ok && Array.isArray(recordsResult.data)?[...recordsResult.data].sort((a,b)=>recordTime(b).localeCompare(recordTime(a))):null;
  const week=weekResult.ok && weekResult.data && !Array.isArray(weekResult.data)?buildUas7WeekModel(previous,weekResult.data):null;
  const shortcuts=[['records','record','Hồ sơ của tôi','Xem lần khám, đơn thuốc và dặn dò.'],['lesions','photos','Theo dõi tổn thương','Ghi lại thay đổi trên da bằng ảnh.'],['intake','plus','Gửi phiếu khám','Gửi thông tin trước khi được tiếp nhận.']];
  const retry='<button type="button" class="btn btn-outline btn-sm" data-ps-retry>Thử lại</button>';
  root.innerHTML=`<div class="ps-dashboard"><header class="ps-page-heading"><p class="ps-kicker">${escapeHtml(new Intl.DateTimeFormat('vi-VN',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date()))}</p>
    <h1 class="page-title">Chào ${escapeHtml(owner.name || 'bạn')}!</h1><p>Xem tiến độ điều trị và ghi lại triệu chứng mỗi ngày.</p></header>
    <div class="ps-lead-grid"><section class="ps-hero"><div><span class="ps-kicker">Nhật ký mề đay</span><h2>Ghi nhận triệu chứng hôm nay</h2>
      <p>Tuần ${displayDate(monday)} – ${displayDate(addDaysIso(monday,6))}</p><button type="button" class="btn" data-ps-route="uas">Mở nhật ký</button></div>
      <div class="ps-orbit" aria-hidden="true"><img alt="" src="/figma-ui/orbit-1.svg"><img alt="" src="/figma-ui/orbit-2.svg"><img alt="" src="/figma-ui/orbit-3.svg"><img alt="" src="/figma-ui/orbit-4.svg"><img alt="" src="/figma-ui/orbit-5.svg"><i></i></div></section>
    ${week?weekSummary(week,'Nhật ký tuần trước'):`<section class="ps-week ps-panel"><h2>Nhật ký tuần trước</h2><p role="status">Chưa tải được nhật ký tuần trước.</p>${retry}</section>`}</div>
    <div class="ps-shortcuts">${shortcuts.map(([route,glyph,label,sub])=>`<button type="button" data-ps-route="${route}" class="ps-shortcut"><span class="ps-tile-icon">${icon(glyph)}</span>${icon('arrow')}<strong>${label}</strong><small>${sub}</small></button>`).join('')}</div>
    <section class="ps-panel ps-recent"><header><h2>Hồ sơ gần đây</h2><button type="button" class="btn btn-outline btn-sm" data-ps-route="records">Xem tất cả</button></header>
      ${records?.length?`<div class="ps-table-wrap"><table><thead><tr><th>Hồ sơ</th><th>Bác sĩ phụ trách</th><th>Cập nhật</th><th>Trạng thái</th><th><span class="sr-only">Thao tác</span></th></tr></thead>
      <tbody>${records.slice(0,3).map(r=>`<tr><th scope="row">${escapeHtml(recordTitle(r))}<small>${escapeHtml(formatRecordCode(r.medical_record_id))}</small></th><td data-label="Bác sĩ">${escapeHtml(doctorDisplay(r))}</td><td data-label="Cập nhật">${escapeHtml(recordTime(r)?displayDate(recordTime(r)):'Chưa ghi nhận')}</td>
      <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span></td><td><button type="button" class="ps-open" data-ps-record="${escapeHtml(r.medical_record_id)}" aria-label="Mở ${escapeHtml(formatRecordCode(r.medical_record_id))}">${icon('arrow')}</button></td></tr>`).join('')}</tbody></table></div>`:records?'<p class="empty-state">Chưa có hồ sơ khám.</p>':`<p role="status">Chưa tải được hồ sơ.</p>${retry}`}
    </section></div>`;
  root.querySelectorAll('[data-ps-route]').forEach(b=>b.onclick=()=>{if(b.dataset.psRoute==='intake')appState.drafts.intake=null;return navigate(overviewRoutes[b.dataset.psRoute],{origin:{type:'caller',label:'Quay lại tổng quan',path:'/patient/overview'}});});
  root.querySelectorAll('[data-ps-record]').forEach(b=>b.onclick=()=>navigate('/records/'+encodeURIComponent(b.dataset.psRecord),{origin:{type:'caller',label:'Quay lại tổng quan',path:'/patient/overview'}}));
  root.querySelectorAll('[data-ps-retry]').forEach(b=>b.onclick=()=>renderPatientOverviewView(root));
  focusHeadingOrMain();
}

export function openAuthImageViewer(attachmentId, label, opener = null) {
  openDialog({
    title: `Trình xem ảnh · ${label || `#${attachmentId}`}`,
    size: 'lg',
    opener,
    bodyHtml: `
      <div id="img-viewer-box" style="text-align:center;">
        <div class="muted">Đang tải ảnh xác thực...</div>
      </div>
      <div class="muted">ID tệp: <code class="mono">${escapeHtml(attachmentId)}</code> · ${escapeHtml(label || '')}</div>
    `,
    onMount: async (dlg, { registerBlobUrl }) => {
      const box = dlg.querySelector('#img-viewer-box');
      try {
        const blobUrl = await fetchAuthorizedImageBlobUrl(attachmentId);
        registerBlobUrl(blobUrl);
        box.innerHTML = `<img src="${blobUrl}" alt="${escapeHtml(label || `Ảnh #${attachmentId}`)}" style="max-width:100%; border-radius:8px; border:1px solid var(--color-border);" />`;
      } catch (err) {
        box.innerHTML = `<div class="inline-notice notice-danger" role="alert">${escapeHtml(err.message)}</div>`;
      }
    },
    footerButtons: [{ label: 'Đóng ảnh', variant: 'btn-primary' }],
  });
}

// =========================================================================
// 1. Patient: Hồ sơ của tôi (GET /api/medical_records/patients/:id)
// =========================================================================
export async function renderPatientRecordsView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.patientRecords;
  const PAGE_LIMIT = 6;
  let allRecords = [];
  const owner = appState.user;
  let keyword = '', statusFilter='all';
  cache.dateRange??={};
  const load = async () => {
    root.innerHTML = '<div data-records-loading>'+renderSkeleton('Đang tải hồ sơ của tôi...')+'</div>';
    const loading = root.firstElementChild;
    const res = await apiRequest(`/api/medical_records/patients/${encodeURIComponent(appState.user.id)}`);
    if (!loading.isConnected || appState.user !== owner) return;
    if (!res.ok) {
      root.innerHTML = `
        <div class="card">
          <h1 class="page-title">Hồ sơ của tôi</h1>
          <div class="inline-notice notice-danger" role="alert" style="margin:12px 0;">${escapeHtml(res.message)}</div>
          <button type="button" id="btn-pr-retry" class="btn btn-primary btn-sm">Thử lại</button>
        </div>
      `;
      root.querySelector('#btn-pr-retry').addEventListener('click', load);
      return;
    }
    allRecords = Array.isArray(res.data) ? res.data : [];
    render();
  };

  const render = () => {
    const pendingRecord = allRecords.find((r) => r.status === 'pending');
    const activeRecord = allRecords.find((r) => r.status === 'in_progress');
    const nextRecord = pendingRecord || activeRecord;
    const today = clinicDateKey();
    const nextFollowUp = allRecords
      .map((record) => ({record, followUp:followUpDetails(record)}))
      .filter(({record,followUp}) => record.status === 'completed' && followUp.date >= today)
      .sort((a,b) => a.followUp.date.localeCompare(b.followUp.date))[0];
    root.innerHTML = `
      <header class="page-header ps-record-header"><div class="page-header-left"><span class="ps-kicker">Hồ sơ sức khỏe</span>
        <h1 class="page-title">Hồ sơ của tôi</h1><p class="page-subtitle">Theo dõi các phiếu đã gửi, lần khám và thông tin điều trị.</p></div>
        <button type="button" id="btn-create-intake" class="btn btn-primary">${icon('plus')} Gửi phiếu khám</button></header>
      <div class="ps-status-tabs" role="group" aria-label="Lọc trạng thái hồ sơ">
        ${[['all','Tất cả hồ sơ'],['in_progress','Đang theo dõi'],['completed','Đã hoàn tất']].map(([key,label])=>`<button type="button" data-ps-status="${key}" aria-pressed="${statusFilter===key}">${label}</button>`).join('')}
      </div>
      ${nextRecord ? `<section class="care-panel care-reminder" aria-label="Lời nhắc về hồ sơ">
        <span class="ps-tile-icon">${icon('record')}</span><span class="care-kicker">${pendingRecord ? 'Phiếu đang chờ tiếp nhận' : 'Hồ sơ đang theo dõi'}</span><h2>${escapeHtml(recordTitle(nextRecord))}</h2>
        <p>${escapeHtml(formatRecordCode(nextRecord.medical_record_id))} · ${escapeHtml(doctorDisplay(nextRecord))}</p>
        <button class="btn btn-outline btn-sm" type="button" data-open-rec-btn="${escapeHtml(nextRecord.medical_record_id)}">Xem ${escapeHtml(formatRecordCode(nextRecord.medical_record_id))}</button>
      </section>` : ''}
      ${nextFollowUp ? `<section class="care-panel care-reminder" aria-label="Lịch hẹn tái khám">
        <span class="care-kicker">Hẹn tái khám</span><h2>${escapeHtml(nextFollowUp.followUp.label)}</h2>
        <p>Lịch hẹn đã ghi trong hồ sơ ${escapeHtml(formatRecordCode(nextFollowUp.record.medical_record_id))}.</p>
        <button class="btn btn-outline btn-sm" type="button" data-open-rec-btn="${escapeHtml(nextFollowUp.record.medical_record_id)}">Xem hồ sơ liên quan</button>
      </section>` : ''}
      <section class="card history-card ps-record-list">
        <div class="card-header"><h2 class="card-title">Lịch sử khám</h2><span class="badge badge-neutral" id="pr-count"></span></div>
        <div class="field"><label for="pr-search">Tìm trong lịch sử khám</label>
          <input id="pr-search" type="search" maxlength="100" placeholder="Mã hồ sơ, bác sĩ, mẫu khám, trạng thái hoặc ngày" aria-controls="pr-matches"></div>
        ${dateRangeMarkup('pr-date',cache.dateRange,'Ngày khám')}
        <div id="pr-matches" aria-live="polite"></div>
      </section>
      <div class="ps-more-links" aria-label="Chăm sóc và theo dõi">
        <button type="button" id="btn-go-tracking" class="btn btn-outline">${icon('chart')} Nhật ký UAS7</button>
        <button type="button" id="btn-go-lesions" class="btn btn-outline">${icon('photos')} Theo dõi tổn thương</button>
      </div>
    `;

    focusHeadingOrMain();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }

    root.querySelector('#btn-create-intake').addEventListener('click', () => {
      appState.drafts.intake = null;
      navigate('/patient/intake', {
        origin: { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' },
      });
    });

    root.querySelector('#btn-go-tracking').addEventListener('click', () => {
      navigate('/patient/tracking/uas7', {
        origin: { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' },
      });
    });

    root.querySelector('#btn-go-lesions').addEventListener('click', () => {
      navigate('/patient/tracking/lesions', {
        origin: { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' },
      });
    });

    const output = root.querySelector('#pr-matches'), count = root.querySelector('#pr-count');
    const input = root.querySelector('#pr-search');
    function paintMatches() {
      const filtered = allRecords.filter(r => (statusFilter==='all'||r.status===statusFilter) && dateInRange(r.exam_date||r.exam_started_at,cache.dateRange)&&matchesCareRecord(r, keyword));
      const total = filtered.length, totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
      cache.page = Math.max(1, Math.min(cache.page, totalPages));
      const pageItems = filtered.slice((cache.page - 1) * PAGE_LIMIT, cache.page * PAGE_LIMIT);
      count.textContent = total+' hồ sơ';
      output.innerHTML = pageItems.length === 0
            ? `<div class="empty-state">${keyword || statusFilter!=='all' || cache.dateRange.from || cache.dateRange.to ? 'Không có hồ sơ khớp bộ lọc.' : 'Chưa có hồ sơ khám nào. Bấm <strong>Tạo phiếu khám</strong> để bắt đầu sàng lọc.'}</div>`
            : `
          <div class="ps-table-wrap"><table><thead><tr><th scope="col">Hồ sơ</th><th scope="col">Lần khám</th><th scope="col">Trạng thái</th><th scope="col"><span class="sr-only">Thao tác</span></th></tr></thead><tbody>
            ${pageItems.map(r=>`<tr data-rec-card="${escapeHtml(r.medical_record_id)}">
                <th scope="row">${escapeHtml(recordTitle(r))}<small>${escapeHtml(formatRecordCode(r.medical_record_id))} · ${escapeHtml(doctorDisplay(r))}</small><small>${escapeHtml(patientDemographics(r))}</small></th>
                <td data-label="Lần khám">${escapeHtml(examDetails(r))}<small>${followUpBadge(r)}</small></td>
                <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span></td>
                <td><div class="ps-row-actions"><button type="button" class="btn btn-outline btn-sm" data-preview-rec="${escapeHtml(r.medical_record_id)}">Xem tóm tắt</button>
                <button type="button" class="ps-open" data-open-rec-btn="${escapeHtml(r.medical_record_id)}" aria-label="Mở tổng quan ${escapeHtml(formatRecordCode(r.medical_record_id))}">${icon('arrow')}</button></div></td>
              </tr>`).join('')}
          </tbody></table></div>
          <div class="pagination">
            <span>Trang ${cache.page}/${totalPages} (Tổng ${total} hồ sơ)</span>
            <div class="pagination-controls">
              ${pageJumpMarkup('pr', cache.page, totalPages)}
              <button type="button" class="btn btn-outline btn-sm" id="pr-prev" ${cache.page <= 1 ? 'disabled' : ''}>Trang trước</button>
              <button type="button" class="btn btn-outline btn-sm" id="pr-next" ${cache.page >= totalPages ? 'disabled' : ''}>Trang sau</button>
            </div>
          </div>
        `;
      output.setAttribute('aria-busy','false');
      bindPageJump(output,'pr',page=>{cache.page=page; paintMatches(); output.querySelector('#pr-page-number')?.focus();});
      output.querySelector('#pr-prev')?.addEventListener('click', () => {cache.page--; paintMatches();});
      output.querySelector('#pr-next')?.addEventListener('click', () => {cache.page++; paintMatches();});
    }
    const live = createLiveSearch({
      pending() {count.textContent = ''; output.setAttribute('aria-busy','true'); output.innerHTML = searchSpinner();},
      run(value,{isCurrent}) {
        if (!isCurrent() || !input.isConnected || appState.user !== owner) return;
        keyword = value; cache.page = 1; paintMatches();
      }
    });
    for(const tab of root.querySelectorAll('[data-ps-status]'))tab.onclick=()=>{
      statusFilter=tab.dataset.psStatus;
      for(const b of root.querySelectorAll('[data-ps-status]'))b.setAttribute('aria-pressed',String(b===tab));
      if(!dateRangeError(cache.dateRange))void live.schedule(input.value,{immediate:true});
    };
    bindSearchInput(input,value=>{
      keyword=value;
      if(!dateRangeError(cache.dateRange))void live.schedule(value);
    });
    bindDateRange(root,'pr-date',(range,error)=>{
      cache.dateRange=range;
      if(error){
        live.cancel();count.textContent='';output.removeAttribute('aria-busy');
        output.innerHTML=`<p class="inline-notice notice-danger" role="alert">${escapeHtml(error)}</p>`;
      }else void live.schedule(input.value);
    });
    function openRecord(evt) {
      const btn = evt.target.closest('[data-open-rec-btn]');
      if (!btn) return;
      void navigateToRecord(btn.dataset.openRecBtn);
    }
    function navigateToRecord(recordId) {
      cache.scrollY = window.scrollY;
      return navigate('/records/'+encodeURIComponent(recordId), {
        origin: { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' },
      });
    }
    output.addEventListener('click', (evt) => {
      const btn = evt.target.closest('[data-preview-rec]');
      if (!btn) return openRecord(evt);
      const record = allRecords.find((item) => String(item.medical_record_id) === btn.dataset.previewRec);
      if (!record) return;
        openDialog({
          title: record.template_name || 'Phiếu khám',
          kicker: 'Hồ sơ bệnh nhân',
          description: formatRecordCode(record.medical_record_id),
          size: 'preview',
          opener: btn,
          dismissOnBackdrop: true,
          bodyHtml: `<span class="badge badge-${escapeHtml(record.status)}">${escapeHtml(statusLabel(record.status))}</span>${dialogDetails([
            ['Lần khám', examDetails(record)],
            ['Bác sĩ phụ trách', doctorDisplay(record)],
            ['Lịch tái khám', followUpDetails(record).label || 'Chưa có lịch'],
          ])}`,
          footerButtons: [{label: 'Mở hồ sơ đầy đủ', variant: 'btn-primary', onClick: () => { void navigateToRecord(record.medical_record_id); }}],
        });
    });
    root.querySelectorAll('.care-reminder').forEach(panel=>panel.addEventListener('click',openRecord));
    paintMatches();
  };

  await load();
}

// =========================================================================
// 2. Screening -> Conditional Intake Form -> Review -> Submit -> Upload/Attach (3.2)
// =========================================================================
export async function renderIntakeFlowView(root, routeStep = 'screening') {
  if (appState.nativeSchema) return renderNativeIntake(root);
  const historyToken = window.history.state?.intakeToken;
  if (historyToken && appState.submittedIntakeTokens.has(historyToken)) {
    const returnOrigin = appState.submittedIntakeTokens.get(historyToken);
    const fallbackPath =
      returnOrigin?.path || (appState.user.role === 'patient' ? '/patient/records' : '/staff/queue');
    clearDirtyGuard();
    await navigate(fallbackPath, {
      replace: true,
      origin: returnOrigin?.parentOrigin || null,
      skipDirtyCheck: true,
    });
    return;
  }

  if (!appState.drafts.intake) {
    appState.drafts.intake = {
      intakeToken: `int_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      step: 'screening',
      screeningAnswers: {}, // question_id -> option_value
      classification: null, // { template_id, template_name }
      template: null,
      answers: {}, // question_id -> string | string[] (for checkbox)
      selectedFiles: [], // { file, fileName, size, previewUrl }
      createdRecord: null, // { medical_record_id, status, savedAnswers }
      answersLoadError: '',
      submitIdempotencyKey: null,
      attachState: [], // { file, fileName, previewUrl, uploaded, uploadedId, attached, linkId, error }
      selectedAnswerId: null,
      focusSectionId: null,
      forPatientId: null,
      origin: null,
      hasFormInHistory: false,
    };
  }

  const draft = appState.drafts.intake;
  if (!draft.intakeToken) draft.intakeToken = `int_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (!draft.origin) draft.origin = getCurrentOrigin();

  const normalizedStep = ['screening', 'form', 'review', 'attach'].includes(routeStep) ? routeStep : 'screening';
  if ((normalizedStep === 'form' || normalizedStep === 'review') && !draft.template) {
    await navigate('/patient/intake', {
      replace: true,
      skipDirtyCheck: true,
      extraState: { intakeToken: draft.intakeToken },
    });
    return;
  }
  if (normalizedStep === 'attach' && !draft.createdRecord) {
    const fallbackPath =
      draft.origin?.path || (appState.user.role === 'patient' ? '/patient/records' : '/staff/queue');
    await navigate(fallbackPath, {
      replace: true,
      origin: draft.origin?.parentOrigin || null,
      skipDirtyCheck: true,
    });
    return;
  }

  draft.step = normalizedStep;
  if (normalizedStep === 'form') draft.hasFormInHistory = true;
  if (normalizedStep !== 'attach' && window.history.state?.intakeToken !== draft.intakeToken) {
    patchCurrentHistoryState({ intakeToken: draft.intakeToken });
  }

  let screeningQuestions = [];
  let screeningError = '';
  if (draft.step === 'screening') {
    root.innerHTML = renderSkeleton('Đang tải câu hỏi sàng lọc...');
    const sqRes = await apiRequest('/api/medical_records/classify-questions');
    if (sqRes.ok) {
      screeningQuestions = Array.isArray(sqRes.data) ? sqRes.data : [];
    } else {
      screeningError = sqRes.message;
    }
  }

  let fieldErrors = {};
  let submitting = false;

  const getRoleSections = () => {
    if (!draft.template) return [];
    const allowed =
      appState.user.role === 'doctor' ? ['patient', 'doctor', 'patdoc'] : ['patient', 'patdoc'];
    return (draft.template.sections || []).filter((s) => allowed.includes(s.filled_by));
  };

  const isQuestionVisible = (q) => {
    if (!q.parent_question_id) return true;
    const parentVal = draft.answers[q.parent_question_id];
    return evaluateShowIf(q.show_if_answer, parentVal);
  };

  const updateDirty = () => {
    setDirtyGuard((targetPath) => {
      if (draft.step === 'attach') return false;
      if (targetPath && (targetPath === '/patient/intake' || targetPath.startsWith('/patient/intake/'))) {
        return false;
      }
      const hasScr = Object.keys(draft.screeningAnswers).length > 0;
      const hasForm = Object.values(draft.answers).some((v) =>
        Array.isArray(v) ? v.length > 0 : String(v || '').trim() !== ''
      );
      return hasScr || hasForm || draft.selectedFiles.length > 0;
    });
  };

  const formatAnswerDisplay = (q) => {
    const val = draft.answers[q.question_id];
    if (Array.isArray(val)) {
      if (!val.length) return '—';
      const opts = q.options || [];
      return val
        .map((v) => opts.find((o) => o.option_value === v)?.option_text || v)
        .join(', ');
    }
    if (!val) return '—';
    if (['radio', 'select'].includes(q.type_question)) {
      return (q.options || []).find((o) => o.option_value === val)?.option_text || val;
    }
    return String(val);
  };

  const render = () => {
    updateDirty();

    // ---- STEP 1: SCREENING ----
    if (draft.step === 'screening') {
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-intake-cancel" class="btn btn-outline btn-sm">← Quay lại</button>
          <span class="badge badge-info">Bước 1/4 · Sàng lọc</span>
        </div>

        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Sàng lọc phiếu khám</h1>
            <p class="page-subtitle">Trả lời các câu hỏi bên dưới để mở mẫu phiếu phù hợp.</p>
          </div>
        </div>

        <div class="card">
          ${screeningError ? `<div class="inline-notice notice-danger" role="alert">${escapeHtml(screeningError)}</div>` : ''}
          <div id="scr-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
          ${
            screeningQuestions.length === 0
              ? `<div class="empty-state">
                  <p>Chưa có bộ câu hỏi sàng lọc.</p>
                  <p class="muted">Hãy liên hệ cơ sở y tế để được hướng dẫn tiếp nhận.</p>
                </div>`
              : `
            <form id="screening-form" class="form-stack">
              ${screeningQuestions
                .map(
                  (q) => `
                <div class="field">
                  <span class="field-label">${escapeHtml(q.question_text)} <span class="req-mark">*</span></span>
                  <div class="radio-group">
                    ${(q.options || [])
                      .map(
                        (opt) => `
                      <label class="radio-pill">
                        <input type="radio" name="${escapeHtml(q.question_id)}" value="${escapeHtml(opt.option_value)}" ${
                          draft.screeningAnswers[q.question_id] === opt.option_value ? 'checked' : ''
                        } />
                        ${escapeHtml(opt.option_text)}
                      </label>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              `
                )
                .join('')}

              ${
                draft.classification
                  ? `<div class="inline-notice notice-info">
                      <strong>Kết quả phân loại:</strong> ${escapeHtml(draft.classification.template_name)} (<span class="mono">${escapeHtml(draft.classification.template_id)}</span>)
                    </div>`
                  : ''
              }

              <div class="form-actions">
                <button type="button" id="btn-scr-cancel" class="btn btn-outline">Hủy</button>
                <button type="submit" id="btn-scr-next" class="btn btn-primary">Tiếp tục</button>
              </div>
            </form>
          `
          }
        </div>
      `;

      focusHeadingOrMain();

      const leaveBack = async () => {
        const fallback =
          draft.origin?.path ||
          (appState.user.role === 'patient'
            ? '/patient/records'
            : draft.forPatientId
              ? `/staff/patients/${encodeURIComponent(draft.forPatientId)}`
              : '/staff/queue');
        const left = await navigate(fallback, { origin: draft.origin?.parentOrigin || null });
        if (left) appState.drafts.intake = null;
      };

      root.querySelector('#btn-intake-cancel').addEventListener('click', leaveBack);
      root.querySelector('#btn-scr-cancel')?.addEventListener('click', leaveBack);

      root.querySelector('#screening-form')?.addEventListener('change', (e) => {
        if (e.target.name) draft.screeningAnswers[e.target.name] = e.target.value;
      });

      root.querySelector('#screening-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#scr-err');
        const btn = root.querySelector('#btn-scr-next');
        err.hidden = true;

        const answersArr = screeningQuestions
          .filter((q) => draft.screeningAnswers[q.question_id])
          .map((q) => ({ question_id: q.question_id, option_value: draft.screeningAnswers[q.question_id] }));

        if (answersArr.length < screeningQuestions.length) {
          err.textContent = 'Vui lòng trả lời đầy đủ tất cả câu hỏi sàng lọc.';
          err.hidden = false;
          return;
        }

        btn.disabled = true;
        btn.textContent = 'Đang phân loại...';
        const res = await apiRequest('/api/medical_records/classify', {
          method: 'POST',
          body: { answers: answersArr },
        });
        if (!res.ok) {
          btn.disabled = false;
          btn.textContent = 'Tiếp tục';
          err.textContent = res.code === 9992 ? 'Không có quy tắc phân loại phù hợp với tổ hợp đáp án này (Mã 9992).' : res.message;
          err.hidden = false;
          return;
        }

        const targetCode = res.data.template_id;
        const hasOldAnswers = Object.values(draft.answers).some((v) =>
          Array.isArray(v) ? v.length > 0 : String(v || '').trim() !== ''
        );
        if (draft.template && draft.template.code_template !== targetCode && hasOldAnswers) {
          const ok = await confirmDialog({
            title: 'Đổi sang mẫu phiếu khác?',
            message: `Phân loại mới trỏ tới mẫu ${targetCode} thay vì ${draft.template.code_template}. Xác nhận bỏ câu trả lời của mẫu cũ?`,
            confirmLabel: 'Đổi mẫu mới',
            cancelLabel: 'Giữ mẫu cũ',
            danger: true,
          });
          if (!ok) {
            btn.disabled = false;
            btn.textContent = 'Tiếp tục';
            return;
          }
          draft.answers = {};
          draft.submitIdempotencyKey = null;
        }

        const tplRes = await apiRequest(`/api/templates/${encodeURIComponent(targetCode)}`);
        btn.disabled = false;
        btn.textContent = 'Tiếp tục';
        if (!tplRes.ok) {
          err.textContent = `Không thể nạp mẫu phiếu ${targetCode}: ${tplRes.message}`;
          err.hidden = false;
          return;
        }

        draft.classification = res.data;
        draft.template = tplRes.data;
        draft.step = 'form';
        draft.focusSectionId = null;
        fieldErrors = {};
        await navigate('/patient/intake/form', {
          skipDirtyCheck: true,
          extraState: { intakeToken: draft.intakeToken },
        });
      });
      return;
    }

    // ---- STEP 2: CONDITIONAL INTAKE FORM ----
    if (draft.step === 'form') {
      const sections = getRoleSections();
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-back-screening" class="btn btn-outline btn-sm">← Quay lại sàng lọc</button>
          <span class="badge badge-info">Bước 2/4 · Nhập phiếu (<span class="mono">${escapeHtml(draft.template.code_template)}</span>)</span>
        </div>

        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">${escapeHtml(draft.template.name)}</h1>
            <p class="page-subtitle">${escapeHtml(draft.template.description || 'Điền các trường bắt buộc và kiểm tra lại trước khi gửi.')}</p>
          </div>
        </div>

        <form id="intake-main-form" class="form-stack" novalidate>
          ${sections
            .map(
              (sec) => `
            <section class="card" id="section-${escapeHtml(sec.section_id)}" data-section-id="${escapeHtml(sec.section_id)}" tabindex="-1">
              <div class="card-header">
                <h2 class="card-title">${escapeHtml(sec.title)}</h2>
              </div>
              <div class="form-stack">
                ${(sec.questions || [])
                  .filter(isQuestionVisible)
                  .map((q) => {
                    const val = draft.answers[q.question_id];
                    const errMsg = fieldErrors[q.question_id] || '';
                    const opts = Array.isArray(q.options) ? q.options : [];
                    let inputHtml = '';

                    if (q.type_question === 'select') {
                      inputHtml = `
                        <select id="q-${escapeHtml(q.question_id)}" data-q="${escapeHtml(q.question_id)}" ${errMsg ? 'aria-invalid="true"' : ''}>
                          <option value="">-- Chọn một giá trị --</option>
                          ${opts
                            .map(
                              (o) =>
                                `<option value="${escapeHtml(o.option_value)}" ${val === o.option_value ? 'selected' : ''}>${escapeHtml(o.option_text)}</option>`
                            )
                            .join('')}
                        </select>
                      `;
                    } else if (q.type_question === 'radio') {
                      inputHtml = `
                        <div class="radio-group" id="q-${escapeHtml(q.question_id)}">
                          ${opts
                            .map(
                              (o) => `
                            <label class="radio-pill">
                              <input type="radio" name="q_${escapeHtml(q.question_id)}" value="${escapeHtml(o.option_value)}" ${val === o.option_value ? 'checked' : ''} data-q="${escapeHtml(q.question_id)}" />
                              ${escapeHtml(o.option_text)}
                            </label>
                          `
                            )
                            .join('')}
                        </div>
                      `;
                    } else if (q.type_question === 'checkbox') {
                      const arr = Array.isArray(val) ? val : [];
                      inputHtml = `
                        <div class="radio-group" id="q-${escapeHtml(q.question_id)}">
                          ${opts
                            .map(
                              (o) => `
                            <label class="radio-pill">
                              <input type="checkbox" value="${escapeHtml(o.option_value)}" ${arr.includes(o.option_value) ? 'checked' : ''} data-q-chk="${escapeHtml(q.question_id)}" />
                              ${escapeHtml(o.option_text)}
                            </label>
                          `
                            )
                            .join('')}
                        </div>
                      `;
                    } else if (q.type_question === 'textarea') {
                      inputHtml = `<textarea id="q-${escapeHtml(q.question_id)}" data-q="${escapeHtml(q.question_id)}" placeholder="${escapeHtml(q.placeholder || 'Nhập câu trả lời...')}" ${errMsg ? 'aria-invalid="true"' : ''}>${escapeHtml(val || '')}</textarea>`;
                    } else if (q.type_question === 'number') {
                      inputHtml = `<input id="q-${escapeHtml(q.question_id)}" type="number" inputmode="decimal" data-q="${escapeHtml(q.question_id)}" value="${escapeHtml(val || '')}" placeholder="${escapeHtml(q.placeholder || '')}" ${errMsg ? 'aria-invalid="true"' : ''} />`;
                    } else if (q.type_question === 'date') {
                      inputHtml = `<input id="q-${escapeHtml(q.question_id)}" type="date" data-q="${escapeHtml(q.question_id)}" value="${escapeHtml(val || '')}" ${errMsg ? 'aria-invalid="true"' : ''} />`;
                    } else {
                      inputHtml = `<input id="q-${escapeHtml(q.question_id)}" type="text" data-q="${escapeHtml(q.question_id)}" value="${escapeHtml(val || '')}" placeholder="${escapeHtml(q.placeholder || 'Nhập câu trả lời...')}" ${errMsg ? 'aria-invalid="true"' : ''} />`;
                    }

                    return `
                      <div class="field">
                        <label for="q-${escapeHtml(q.question_id)}">${escapeHtml(q.question_text)} ${q.is_required === '1' ? '<span class="req-mark">*</span>' : ''}</label>
                        ${inputHtml}
                        ${q.help_text ? `<span class="field-help">${escapeHtml(q.help_text)}</span>` : ''}
                        ${errMsg ? `<span class="field-error" role="alert">${escapeHtml(errMsg)}</span>` : ''}
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </section>
          `
            )
            .join('')}

          <section class="card">
            <div class="card-header">
              <h2 class="card-title">Ảnh đính kèm dự kiến (tùy chọn · tối đa 10 tệp JPEG/PNG/WebP ≤ 10 MiB)</h2>
            </div>
            <div class="field">
              <label for="intake-file-input">Chọn tệp ảnh từ thiết bị để xem trước và tải lên sau khi gửi phiếu</label>
              <input id="intake-file-input" type="file" accept="image/png,image/jpeg,image/webp" multiple />
            </div>
            <div id="intake-file-err" class="inline-notice notice-danger" role="alert" style="margin-top:8px;" hidden></div>
            ${
              draft.selectedFiles.length === 0
                ? `<p class="muted" style="margin:8px 0 0;">Chưa chọn ảnh nào.</p>`
                : `
              <div class="image-grid" style="margin-top:10px;">
                ${draft.selectedFiles
                  .map(
                    (f, idx) => `
                  <div class="image-tile">
                    <div class="image-thumb-btn" style="cursor:default;"><img src="${f.previewUrl}" alt="${escapeHtml(f.fileName)}" /></div>
                    <div class="image-tile-body">
                      <strong>${escapeHtml(f.fileName)}</strong>
                      <span class="badge badge-neutral">Sẵn sàng tải lên</span>
                      <button type="button" class="btn btn-danger-soft btn-sm" data-rm-preimg="${idx}">Bỏ tệp</button>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>
            `
            }
          </section>

          <div class="form-actions">
            <button type="button" id="btn-form-back-scr" class="btn btn-outline">Quay lại</button>
            <button type="submit" id="btn-go-review" class="btn btn-primary">Xem lại</button>
          </div>
        </form>
      `;

      if (draft.focusSectionId) {
        const targetSec = root.querySelector(`#section-${CSS.escape(String(draft.focusSectionId))}`);
        if (targetSec) {
          targetSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
          const firstField = targetSec.querySelector('select, input, textarea');
          if (firstField) firstField.focus();
          else targetSec.focus();
        }
        draft.focusSectionId = null;
      } else {
        focusHeadingOrMain();
      }

      const backToScreening = () => {
        if (window.location.pathname === '/patient/intake/form') {
          window.history.back();
        } else {
          navigate('/patient/intake', {
            skipDirtyCheck: true,
            extraState: { intakeToken: draft.intakeToken },
          });
        }
      };
      root.querySelector('#btn-back-screening').addEventListener('click', backToScreening);
      root.querySelector('#btn-form-back-scr').addEventListener('click', backToScreening);

      mountQuickInputs(root.querySelector('#intake-main-form'), 'select[data-q],input[type=number][data-q]');
      root.querySelectorAll('[data-q]').forEach((el) => {
        const qId = el.dataset.q;
        const onVal = () => {
          draft.answers[qId] = el.value;
          draft.submitIdempotencyKey = null;
          delete fieldErrors[qId];
          const hasChildren = sections.some((s) => (s.questions || []).some((q) => q.parent_question_id === qId));
          if (hasChildren) {
            for (const s of sections) {
              for (const q of s.questions || []) {
                if (!isQuestionVisible(q)) delete fieldErrors[q.question_id];
              }
            }
            render();
          }
        };
        el.addEventListener(['TEXTAREA', 'INPUT'].includes(el.tagName) && !['radio', 'checkbox'].includes(el.type) ? 'input' : 'change', onVal);
      });

      root.querySelectorAll('[data-q-chk]').forEach((el) => {
        el.addEventListener('change', () => {
          const qId = el.dataset.qChk;
          const prev = Array.isArray(draft.answers[qId]) ? [...draft.answers[qId]] : [];
          if (el.checked && !prev.includes(el.value)) prev.push(el.value);
          if (!el.checked) {
            const idx = prev.indexOf(el.value);
            if (idx >= 0) prev.splice(idx, 1);
          }
          draft.answers[qId] = prev;
          draft.submitIdempotencyKey = null;
          delete fieldErrors[qId];
        });
      });

      root.querySelector('#intake-file-input').addEventListener('change', (e) => {
        const err = root.querySelector('#intake-file-err');
        err.hidden = true;
        const files = Array.from(e.target.files || []);
        const rejected = [];
        for (const file of files) {
          if (draft.selectedFiles.length >= 10) {
            rejected.push(`${file.name}: vượt tối đa 10 tệp (1008)`);
            continue;
          }
          if (!ALLOWED_IMAGE_MIMES.includes(file.type)) {
            rejected.push(`${file.name}: định dạng không hỗ trợ (chỉ JPEG/PNG/WebP · 1003)`);
            continue;
          }
          if (file.size > MAX_IMAGE_BYTES || file.size === 0) {
            rejected.push(`${file.name}: dung lượng vượt quá 10 MiB hoặc rỗng (1006)`);
            continue;
          }
          draft.selectedFiles.push({
            file,
            fileName: file.name,
            size: file.size,
            previewUrl: trackBlobUrl(URL.createObjectURL(file)),
          });
        }
        if (rejected.length) {
          err.textContent = rejected.join(' | ');
          err.hidden = false;
        }
        render();
      });

      root.querySelectorAll('[data-rm-preimg]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.rmPreimg);
          const removed = draft.selectedFiles.splice(idx, 1)[0];
          if (removed?.previewUrl) releaseBlobUrl(removed.previewUrl);
          render();
        });
      });

      root.querySelector('#intake-main-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        fieldErrors = {};
        let firstErrorId = null;
        for (const sec of sections) {
          for (const q of sec.questions || []) {
            if (!isQuestionVisible(q)) continue;
            const raw = draft.answers[q.question_id];
            const empty = Array.isArray(raw) ? raw.length === 0 : String(raw || '').trim() === '';
            if (q.is_required === '1' && empty) {
              fieldErrors[q.question_id] = 'Trường này bắt buộc nhập trước khi xem lại.';
              if (!firstErrorId) firstErrorId = q.question_id;
            }
          }
        }
        if (firstErrorId) {
          render();
          const errInput = root.querySelector(`#q-${CSS.escape(firstErrorId)}`);
          if (errInput) errInput.focus();
          return;
        }
        draft.step = 'review';
        await navigate('/patient/intake/review', {
          skipDirtyCheck: true,
          extraState: { intakeToken: draft.intakeToken },
        });
      });
      return;
    }

    // ---- STEP 3: REVIEW & SUBMIT ----
    if (draft.step === 'review') {
      const sections = getRoleSections();
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-review-back" class="btn btn-outline btn-sm">← Quay lại phiếu khám</button>
          <span class="badge badge-info">Bước 3/4 · Xem lại trước khi gửi</span>
        </div>

        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Xem lại thông tin phiếu khám</h1>
            <p class="page-subtitle">Chỉ hiển thị và gửi các câu đang hiển thị theo nhánh điều kiện. Bấm <strong>Sửa</strong> bên từng nhóm để quay về đúng phần.</p>
          </div>
        </div>

        <div id="rev-err" class="inline-notice notice-danger" role="alert" hidden></div>

        ${sections
          .map((sec) => {
            const visibleQs = (sec.questions || []).filter(isQuestionVisible);
            return `
              <div class="card">
                <div class="card-header">
                  <h2 class="card-title">${escapeHtml(sec.title)}</h2>
                  <button type="button" class="btn btn-outline btn-sm" data-edit-group="${escapeHtml(sec.section_id)}">Sửa</button>
                </div>
                <div class="kv-grid">
                  ${visibleQs
                    .map(
                      (q) => `
                    <div class="kv-item">
                      <div class="kv-label">${escapeHtml(q.question_text)}</div>
                      <div class="kv-value">${escapeHtml(formatAnswerDisplay(q))}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>
              </div>
            `;
          })
          .join('')}

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Ảnh dự kiến tải lên &amp; gắn (${draft.selectedFiles.length})</h2>
          </div>
          <p class="muted" style="margin:0;">
            ${
              draft.selectedFiles.length
                ? draft.selectedFiles.map((f) => escapeHtml(f.fileName)).join(', ')
                : 'Chưa chọn ảnh trước (bạn vẫn có thể thêm ảnh sau trong hồ sơ).'
            }
          </p>
        </div>

        <div class="form-actions">
          <button type="button" id="btn-rev-back-2" class="btn btn-outline">Quay lại</button>
          <button type="button" id="btn-submit-intake" class="btn btn-primary">Gửi phiếu</button>
        </div>
      `;

      focusHeadingOrMain();

      const backToForm = (secId = null) => {
        draft.focusSectionId = secId;
        if (window.location.pathname === '/patient/intake/review' && draft.hasFormInHistory) {
          window.history.back();
        } else {
          navigate('/patient/intake/form', {
            skipDirtyCheck: true,
            extraState: { intakeToken: draft.intakeToken },
          });
        }
      };

      root.querySelector('#btn-review-back').addEventListener('click', () => backToForm(null));
      root.querySelector('#btn-rev-back-2').addEventListener('click', () => backToForm(null));
      root.querySelectorAll('[data-edit-group]').forEach((btn) => {
        btn.addEventListener('click', () => backToForm(btn.dataset.editGroup));
      });

      root.querySelector('#btn-submit-intake').addEventListener('click', async (e) => {
        if (submitting) return;
        const submitBtn = e.currentTarget;
        const err = root.querySelector('#rev-err');
        err.hidden = true;
        submitting = true;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Đang gửi...';

        const payloadAnswers = [];
        for (const sec of sections) {
          for (const q of sec.questions || []) {
            if (!isQuestionVisible(q)) continue;
            const raw = draft.answers[q.question_id];
            if (['radio', 'select'].includes(q.type_question)) {
              if (!raw) continue;
              const opt = (q.options || []).find((o) => o.option_value === raw);
              if (opt) {
                payloadAnswers.push({
                  question_id: q.question_id,
                  question_option_id: Number(opt.id),
                  answer_text: opt.option_text,
                });
              }
            } else if (q.type_question === 'checkbox') {
              if (!Array.isArray(raw) || !raw.length) continue;
              payloadAnswers.push({
                question_id: q.question_id,
                answer_value: { values: raw },
                answer_text: formatAnswerDisplay(q),
              });
            } else {
              const trimmed = String(raw || '').trim();
              if (!trimmed) continue;
              payloadAnswers.push({
                question_id: q.question_id,
                answer_text: trimmed,
              });
            }
          }
        }

        const body = {
          template_id: draft.template.code_template,
          answers: payloadAnswers.length ? payloadAnswers : undefined,
        };
        if (appState.user.role !== 'patient' && draft.forPatientId) {
          body.patient_id = Number(draft.forPatientId);
        }

        if (!draft.submitIdempotencyKey) {
          draft.submitIdempotencyKey = newIdempotencyKey('rec');
        }
        const res = await apiRequest('/api/medical_records', {
          method: 'POST',
          body,
          headers: { 'Idempotency-Key': draft.submitIdempotencyKey },
        });
        submitting = false;
        if (!res.ok) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Gửi phiếu';
          err.textContent = res.message;
          err.hidden = false;
          return;
        }

        const recordId = res.data.medical_record_id;
        // Fetch saved answers immediately to obtain real answer_id for attaching images
        const ansRes = await apiRequest(`/api/medical_records/${encodeURIComponent(recordId)}/answers`);
        const savedAnswers = ansRes.ok && Array.isArray(ansRes.data) ? ansRes.data : [];
        draft.answersLoadError = ansRes.ok
          ? ''
          : `Hồ sơ ${formatRecordCode(recordId)} đã được tạo, nhưng đọc danh sách câu trả lời vừa lưu bị lỗi: ${ansRes.message}. Hãy bấm "Tải lại câu trả lời" để gắn ảnh mà không gửi lại phiếu.`;

        draft.createdRecord = {
          medical_record_id: recordId,
          status: res.data.status,
          savedAnswers,
        };

        const returnOrigin =
          draft.origin ||
          (appState.user.role === 'patient'
            ? { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' }
            : { type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue' });

        appState.submittedIntakeTokens.set(draft.intakeToken, returnOrigin);
        clearDirtyGuard();
        showToast(`Đã gửi phiếu thành công (${formatRecordCode(recordId)})`, 'success');

        if (draft.selectedFiles.length > 0 && (savedAnswers.length > 0 || !ansRes.ok)) {
          const allQs = sections.flatMap((s) => s.questions || []);
          const imgQuestionIds = new Set(allQs.filter((q) => q.allow_image === '1').map((q) => q.question_id));
          const preferred = savedAnswers.find((a) => imgQuestionIds.has(a.question_id)) || savedAnswers[0];
          draft.selectedAnswerId = preferred ? String(preferred.answer_id || preferred.id) : null;
          draft.attachState = draft.selectedFiles.map((f) => ({
            file: f.file,
            fileName: f.fileName,
            previewUrl: f.previewUrl,
            uploaded: false,
            uploadedId: null,
            attached: false,
            linkId: null,
            error: '',
          }));
          draft.step = 'attach';
          await navigate('/patient/intake/attach', {
            replace: true,
            skipDirtyCheck: true,
            extraState: { attachForRecordId: recordId },
          });
        } else {
          appState.drafts.intake = null;
          await navigate(`/records/${encodeURIComponent(recordId)}`, {
            replace: true,
            origin: returnOrigin,
            skipDirtyCheck: true,
          });
        }
      });
      return;
    }

    // ---- STEP 4: REAL MULTIPART UPLOAD & ANSWER-IMAGE ATTACH WITH RETRY RECONCILIATION ----
    if (draft.step === 'attach') {
      const rec = draft.createdRecord;
      const savedAnswers = rec.savedAnswers || [];
      const unattachedCount = draft.attachState.filter((i) => !i.attached).length;
      const allQs = (draft.template?.sections || []).flatMap((s) => s.questions || []);
      const qLabel = (qid) => allQs.find((q) => q.question_id === qid)?.question_text || qid;

      root.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Tải lên &amp; Gắn ảnh cho ${escapeHtml(formatRecordCode(rec.medical_record_id))}</h1>
            <p class="page-subtitle">Hiển thị riêng trạng thái <strong>Đã tải lên</strong> và <strong>Đã gắn vào câu trả lời</strong>. Khi thử lại sẽ đọc lại liên kết trước và dùng ID tệp đã tải.</p>
          </div>
          <span class="badge badge-${escapeHtml(rec.status)}">${escapeHtml(statusLabel(rec.status))}</span>
        </div>

        <div class="card">
          ${
            draft.answersLoadError || savedAnswers.length === 0
              ? `<div class="inline-notice notice-danger" role="alert" style="margin-bottom:12px;">
                  <div>${escapeHtml(
                    draft.answersLoadError ||
                      'Chưa tải được danh sách câu trả lời đã lưu để chọn câu đích gắn ảnh.'
                  )}</div>
                  <div style="margin-top:8px;">
                    <button type="button" id="btn-retry-load-answers" class="btn btn-primary btn-sm">Tải lại câu trả lời</button>
                  </div>
                </div>`
              : ''
          }
          <div class="field" style="margin-bottom:12px;">
            <label for="attach-target-ans">Câu trả lời đích để gắn ảnh</label>
            <select id="attach-target-ans" ${savedAnswers.length === 0 ? 'disabled' : ''}>
              ${
                savedAnswers.length === 0
                  ? '<option value="">-- Chưa tải được danh sách câu trả lời --</option>'
                  : savedAnswers
                      .map(
                        (a) =>
                          `<option value="${escapeHtml(a.answer_id || a.id)}" ${
                            String(a.answer_id || a.id) === String(draft.selectedAnswerId) ? 'selected' : ''
                          }>${escapeHtml(qLabel(a.question_id))} (ID: ${escapeHtml(a.answer_id || a.id)})</option>`
                      )
                      .join('')
              }
            </select>
          </div>

          <div class="card-list">
            ${draft.attachState
              .map(
                (item, idx) => `
              <div class="list-card" data-attach-row="${idx}">
                <div class="list-card-row">
                  <strong>${escapeHtml(item.fileName)}</strong>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <span class="badge ${item.uploaded ? 'badge-ok' : 'badge-neutral'}">${item.uploaded ? 'Đã tải lên' : 'Chưa tải lên'}</span>
                    <span class="badge ${item.attached ? 'badge-ok' : item.error ? 'badge-danger' : 'badge-warn'}">${
                      item.attached ? 'Đã gắn vào câu trả lời' : item.error ? 'Gắn thất bại' : 'Chưa gắn'
                    }</span>
                  </div>
                </div>
                <div class="muted">
                  ${item.uploadedId ? `ID tệp: <code class="mono">${escapeHtml(item.uploadedId)}</code>` : 'Chưa có ID tệp'}
                  ${item.error ? ` · <span style="color:var(--color-danger-ink);">${escapeHtml(item.error)}</span>` : ''}
                </div>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="form-actions" style="margin-top:12px;">
            <button type="button" id="btn-upload-and-attach-bulk" class="btn btn-outline" ${
              unattachedCount === 0 || !draft.selectedAnswerId ? 'disabled' : ''
            }>
              Gắn đồng loạt (Bulk)
            </button>
            <button type="button" id="btn-upload-and-attach" class="btn btn-primary" ${
              unattachedCount === 0 || !draft.selectedAnswerId ? 'disabled' : ''
            }>
              ${draft.attachState.some((i) => i.uploaded && !i.attached) ? 'Thử gắn lại phần thiếu' : 'Tải lên & Gắn từng ảnh'}
            </button>
            <button type="button" id="btn-open-created-rec" class="btn btn-outline">Mở hồ sơ ${escapeHtml(formatRecordCode(rec.medical_record_id))}</button>
          </div>
        </div>
      `;

      focusHeadingOrMain();

      root.querySelector('#btn-retry-load-answers')?.addEventListener('click', async (ev) => {
        const btn = ev.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Đang tải lại...';
        const retryRes = await apiRequest(`/api/medical_records/${encodeURIComponent(rec.medical_record_id)}/answers`);
        if (!retryRes.ok) {
          draft.answersLoadError = `Vẫn chưa tải được câu trả lời: ${retryRes.message}`;
          showToast(retryRes.message, 'error');
          render();
          return;
        }
        const reloaded = Array.isArray(retryRes.data) ? retryRes.data : [];
        rec.savedAnswers = reloaded;
        draft.answersLoadError = '';
        const imgQuestionIds = new Set(allQs.filter((q) => q.allow_image === '1').map((q) => q.question_id));
        const preferred = reloaded.find((a) => imgQuestionIds.has(a.question_id)) || reloaded[0];
        draft.selectedAnswerId = preferred ? String(preferred.answer_id || preferred.id) : null;
        showToast('Đã tải lại danh sách câu trả lời', 'success');
        render();
      });

      root.querySelector('#attach-target-ans').addEventListener('change', (e) => {
        draft.selectedAnswerId = e.target.value;
      });

      const ensureUploaded = async () => {
        const needUpload = draft.attachState.filter((i) => !i.uploaded);
        if (!needUpload.length) return true;

        if (needUpload.length === 1) {
          const item = needUpload[0];
          const fd = new FormData();
          fd.append('file', item.file, item.fileName);
          fd.append('medical_record_id', String(rec.medical_record_id));
          fd.append('media_type', 'image');
          const res = await apiRequest('/api/image-attachments/upload', { method: 'POST', body: fd });
          if (!res.ok) {
            item.error = res.message;
            showToast(res.message, 'error');
            return false;
          }
          item.uploaded = true;
          item.uploadedId = String(res.data.attachment_id);
          item.error = '';
          return true;
        }

        const fd = new FormData();
        fd.append('user_id', String(appState.user.id));
        fd.append('medical_record_id', String(rec.medical_record_id));
        for (const item of needUpload) {
          fd.append('images[]', item.file, item.fileName);
        }
        const res = await apiRequest('/api/image-attachments/upload-multiple', { method: 'POST', body: fd });
        if (!res.ok) {
          for (const item of needUpload) item.error = res.message;
          showToast(res.message, 'error');
          return false;
        }
        const rows = Array.isArray(res.data) ? res.data : [];
        rows.forEach((row, i) => {
          if (needUpload[i]) {
            needUpload[i].uploaded = true;
            needUpload[i].uploadedId = String(row.attachment_id);
            needUpload[i].error = '';
          }
        });
        return true;
      };

      const reconcileExistingLinks = async (answerId) => {
        const res = await apiRequest(`/api/answer-images/${encodeURIComponent(answerId)}`);
        const existingMap = new Map();
        if (res.ok && Array.isArray(res.data)) {
          for (const lnk of res.data) {
            existingMap.set(String(lnk.attachment_id), String(lnk.id));
          }
        }
        for (const item of draft.attachState) {
          if (item.uploadedId && existingMap.has(String(item.uploadedId))) {
            item.attached = true;
            item.linkId = existingMap.get(String(item.uploadedId));
            item.error = '';
          }
        }
      };

      const runAttach = async (useBulk) => {
        const answerId = Number(draft.selectedAnswerId);
        if (!answerId) return;
        const okUp = await ensureUploaded();
        if (!okUp) {
          render();
          return;
        }
        // Always re-read existing links before attaching/retrying
        await reconcileExistingLinks(answerId);

        const missing = draft.attachState.filter((i) => i.uploaded && !i.attached);
        if (missing.length > 0) {
          if (useBulk) {
            const res = await apiRequest('/api/answer-images/bulk', {
              method: 'POST',
              body: {
                answer_id: answerId,
                attachments: missing.map((m) => ({ attachment_id: Number(m.uploadedId) })),
              },
            });
            if (res.ok) {
              await reconcileExistingLinks(answerId);
            } else {
              for (const m of missing) m.error = res.message;
              await reconcileExistingLinks(answerId);
            }
          } else {
            for (const m of missing) {
              const res = await apiRequest('/api/answer-images', {
                method: 'POST',
                body: { answer_id: answerId, attachment_id: Number(m.uploadedId) },
              });
              if (res.ok) {
                m.attached = true;
                m.linkId = String(res.data.id);
                m.error = '';
              } else {
                m.error = res.message;
              }
            }
          }
        }

        const stillMissing = draft.attachState.filter((i) => !i.attached).length;
        if (stillMissing === 0) {
          showToast('Đã gắn đủ tất cả ảnh vào câu trả lời', 'success');
        } else {
          showToast(`Còn ${stillMissing} ảnh chưa gắn — bấm "Thử gắn lại phần thiếu" để gắn bằng ID tệp đã tải`, 'error');
        }
        render();
      };

      root.querySelector('#btn-upload-and-attach').addEventListener('click', () => runAttach(false));
      root.querySelector('#btn-upload-and-attach-bulk').addEventListener('click', () => runAttach(true));

      root.querySelector('#btn-open-created-rec').addEventListener('click', async () => {
        const remaining = draft.attachState.filter((i) => !i.attached).length;
        if (remaining > 0) {
          const ok = await confirmDialog({
            title: `Còn ${remaining} ảnh chưa gắn vào câu trả lời`,
            message: `Bạn vẫn còn ${remaining} ảnh chưa gắn xong. Tiếp tục gắn ảnh hay mở hồ sơ ngay?`,
            confirmLabel: 'Mở hồ sơ ngay',
            cancelLabel: 'Tiếp tục gắn ảnh',
          });
          if (!ok) return;
        }
        const returnOrigin =
          draft.origin ||
          (appState.user.role === 'patient'
            ? { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' }
            : { type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue' });
        appState.drafts.intake = null;
        await navigate(`/records/${encodeURIComponent(rec.medical_record_id)}`, {
          replace: true,
          origin: returnOrigin,
          skipDirtyCheck: true,
        });
      });
    }
  };

  render();
}

// =========================================================================
// 3. My Image Library (GET /api/image-attachments/user/:id, upload, upload-multiple, view, delete)
// =========================================================================
export async function renderImageLibraryView(root) {
  clearDirtyGuard();
  let files = [];
  let currentPage = 1;
  const previewUrls = new Set();
  const releasePreviews = () => {
    for (const url of previewUrls) releaseBlobUrl(url);
    previewUrls.clear();
  };
  const hydratePagePreviews = async () => {
    for (const image of root.querySelectorAll('img[data-auth-img]')) {
      if (!image.isConnected) break;
      try {
        const url = await fetchAuthorizedImageBlobUrl(image.dataset.authImg);
        if (!image.isConnected) { releaseBlobUrl(url); break; }
        previewUrls.add(url);
        image.src = url;
      } catch (err) {
        if (image.isConnected) image.alt = err?.message || 'Không tải được ảnh';
      }
    }
  };
  let uploadRecords = [];
  const staffRecordPicker = () => Boolean(appState.nativeSchema && appState.user.role !== 'patient');
  const recordPageSize = 20;
  let recordPage = 1, recordTotal = 0, recordStatus = 'in_progress', recordPageError = '', recordKeyword = '';
  const loadStaffRecords = async (status,page,keyword=recordKeyword,signal) => {
    const params = new URLSearchParams({status,page:String(page),limit:String(recordPageSize)});
    if(keyword.trim())params.set('keyword',keyword.trim());
    const records = await apiRequest('/api/medical_records/all?'+params,{signal});
    if (!records.ok) return records;
    return {ok:true,items:Array.isArray(records.data?.items)?records.data.items:[],total:Number(records.data?.total)||0};
  };
  const applyRecords = (data,status,page) => {
    uploadRecords = data.items;
    recordTotal = data.total;
    recordStatus = status;
    recordPage = page;
    recordPageError = '';
  };
  const recordOptions = () => `<option value="">${uploadRecords.length ? 'Chọn hồ sơ' : 'Không có hồ sơ phù hợp'}</option>${uploadRecords.map(record => `<option value="${escapeHtml(record.medical_record_id)}">${escapeHtml(formatRecordCode(record.medical_record_id))}</option>`).join('')}`;
  const recordControls = () => {
    const pages=Math.max(1,Math.ceil(recordTotal/recordPageSize));
    return `<nav class="pagination" aria-label="Phân trang hồ sơ tải ảnh">
      <span>Trang ${recordPage}/${pages}</span><div class="pagination-controls">
        ${pageJumpMarkup('lib-record', recordPage, pages)}
        <button type="button" class="btn btn-outline btn-sm" id="lib-record-prev" ${recordPage<=1?'disabled':''}>Trước</button>
        <button type="button" class="btn btn-outline btn-sm" id="lib-record-next" ${recordPage>=pages?'disabled':''}>Sau</button>
      </div>
    </nav>`;
  };

  const load = async () => {
    releasePreviews();
    root.innerHTML = renderSkeleton('Đang tải thư viện ảnh...');
    const res = await apiRequest(`/api/image-attachments/user/${encodeURIComponent(appState.user.id)}`);
    if (!res.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger" role="alert">${escapeHtml(res.message)}</div>`;
      return;
    }
    files = Array.isArray(res.data) ? res.data : [];
    if (appState.nativeSchema) {
      if (staffRecordPicker()){
        let requestedPage=recordPage;
        let records=await loadStaffRecords(recordStatus,requestedPage);
        if(records.ok&&!records.items.length&&requestedPage>1){
          requestedPage=Math.max(1,Math.ceil(records.total/recordPageSize));
          records=await loadStaffRecords(recordStatus,requestedPage);
        }
        if(records.ok)applyRecords(records,recordStatus,requestedPage);
        else {uploadRecords=[];recordTotal=0;recordPage=1;recordPageError=records.message||'Không tải được danh sách hồ sơ.';}
      }else{
        const records=await apiRequest(`/api/medical_records/patients/${encodeURIComponent(appState.user.id)}`);
        uploadRecords=records.ok&&Array.isArray(records.data)?records.data.filter(record=>['pending','in_progress'].includes(record.status)):[];
      }
    }
    render();
  };

  const render = () => {
    releasePreviews();
    const page = listPage(files,currentPage,12);
    currentPage = page.current;
    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Thư viện ảnh của tôi</h1>
          <p class="page-subtitle">Quản lý tệp đã tải lên (JPEG/PNG/WebP ≤ 10 MiB). Tệp đang gắn vào câu trả lời hoặc tổn thương sẽ bị chặn xóa.</p>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title" style="margin-bottom:10px;">Tải ảnh lên thư viện</h2>
        <div id="lib-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
        <form id="lib-upload-form" class="filter-bar">
          ${appState.nativeSchema ? `<div class="field">
            ${staffRecordPicker()?`<label for="lib-record-status">Trạng thái hồ sơ</label><select id="lib-record-status">
              <option value="in_progress" ${recordStatus==='in_progress'?'selected':''}>Đang khám</option>
              <option value="pending" ${recordStatus==='pending'?'selected':''}>Chờ tiếp nhận</option>
            </select><label for="lib-record-search">Tìm theo mã hồ sơ hoặc tên bệnh nhân</label><input type="search" id="lib-record-search" maxlength="100" autocomplete="off" value="${escapeHtml(recordKeyword)}">`:''}
            <label for="lib-record">Hồ sơ khám</label><select id="lib-record" required>${recordOptions()}</select>
            ${staffRecordPicker()?`<div id="lib-record-pager">${recordControls()}</div><div id="lib-record-message" class="field-help" role="status">${escapeHtml(recordPageError)}</div>
              <button type="button" id="lib-record-retry" class="btn btn-outline btn-sm" ${recordPageError?'':'hidden'}>Tải lại hồ sơ</button>`:''}
          </div>` : ''}
          <div class="field">
            <label for="lib-file-input">Chọn 1 hoặc nhiều tệp ảnh (tối đa 10)</label>
            <input id="lib-file-input" type="file" accept="image/png,image/jpeg,image/webp" multiple required />
          </div>
          <div class="field">
            <label for="lib-desc">Mô tả tệp (tùy chọn)</label>
            <input id="lib-desc" type="text" placeholder="Mô tả ảnh..." />
          </div>
          <button type="submit" id="btn-lib-upload" class="btn btn-primary btn-sm">Tải lên</button>
        </form>
      </div>

      <div class="card">
        <h2 class="card-title" style="margin-bottom:10px;">Danh sách tệp (${files.length})</h2>
        ${
          files.length === 0
            ? `<div class="empty-state">Chưa có tệp ảnh nào trong thư viện.</div>`
            : `<div class="image-grid">
                ${page.items
                  .map(
                    (f) => `
                  <div class="image-tile">
                    <button type="button" class="image-thumb-btn" data-lib-view="${escapeHtml(f.attachment_id)}" data-lib-name="${escapeHtml(f.file_name)}" aria-label="Xem ảnh ${escapeHtml(f.file_name)}">
                      <img data-auth-img="${escapeHtml(f.attachment_id)}" alt="${escapeHtml(f.file_name)}" />
                    </button>
                    <div class="image-tile-body">
                      <strong>${escapeHtml(f.file_name)}</strong>
                      <span class="muted">ID: <code class="mono">${escapeHtml(f.attachment_id)}</code> · ${formatTime(f.created_at)}</span>
                      <button type="button" class="btn btn-danger-soft btn-sm" data-lib-del="${escapeHtml(f.attachment_id)}" data-lib-del-name="${escapeHtml(f.file_name)}">Xóa tệp ảnh</button>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
        }
        ${listPageControls(page,'lib-page','Phân trang thư viện ảnh')}
      </div>
    `;

    focusHeadingOrMain();
    attachListPagination(root,'lib-page',delta=>{currentPage+=delta},render);
    void hydratePagePreviews();

    const staffStatus=root.querySelector('#lib-record-status');
    if(staffStatus){
      const picker=root.querySelector('#lib-record');
      const pager=root.querySelector('#lib-record-pager');
      const message=root.querySelector('#lib-record-message');
      const retry=root.querySelector('#lib-record-retry');
      const button=root.querySelector('#btn-lib-upload');
      const keyword=root.querySelector('#lib-record-search');
      let retryPage={status:recordStatus,page:recordPage,keyword:recordKeyword};
      let selected=picker.value;
      const pickPage=(status,page,immediate=false)=>live.schedule({status,page,keyword:keyword.value},{immediate});
      const bindRecordJump=()=>bindPageJump(pager,'lib-record',async page=>{
        if(await pickPage(recordStatus,page,true))pager.querySelector('#lib-record-page-number')?.focus();
      });
      const live=createLiveSearch({
        pending(value){
          retryPage=value;
          if(picker.value)selected=picker.value;
          picker.disabled=button.disabled=true;
          picker.replaceChildren();
          pager.setAttribute('aria-busy','true');
          pager.replaceChildren();
          retry.hidden=true;
          message.innerHTML=searchSpinner();
        },
        async run({status,page,keyword:term},{signal,isCurrent}){
          const results=await loadStaffRecords(status,page,term,AbortSignal.any([signal,AbortSignal.timeout(10000)]));
          if(!isCurrent()||!picker.isConnected)return false;
          pager.removeAttribute('aria-busy');
          if(!results.ok){
            message.textContent=results.message||'Không tải được danh sách hồ sơ.';
            retry.hidden=false;
            return false;
          }
          recordKeyword=term;
          applyRecords(results,status,page);
          picker.innerHTML=recordOptions();
          if(uploadRecords.some(r=>String(r.medical_record_id)===selected))picker.value=selected;
          picker.disabled=button.disabled=false;
          pager.innerHTML=recordControls();
          bindRecordJump();
          message.textContent='';
          return true;
        },
      });

      bindRecordJump();
      keyword.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)e.preventDefault();});
      bindSearchInput(keyword,()=>void pickPage(staffStatus.value,1));
      staffStatus.addEventListener('change',()=>void pickPage(staffStatus.value,1));
      retry.addEventListener('click',()=>live.schedule(retryPage,{immediate:true}));
      pager.addEventListener('click',event=>{
        const target=event.target.closest('button');
        if(target?.id==='lib-record-prev'||target?.id==='lib-record-next')
          void pickPage(recordStatus,recordPage+(target.id.endsWith('next')?1:-1),true).then(success=>{
            if(success&&!keyword.matches(':focus')) (pager.querySelector('#'+target.id+':not(:disabled)')||pager.querySelector('button:not(:disabled)')||picker).focus();
          });
      });
    }

    root.querySelector('#lib-upload-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = root.querySelector('#lib-err');
      const btn = root.querySelector('#btn-lib-upload');
      err.hidden = true;
      const picked = Array.from(root.querySelector('#lib-file-input').files || []);
      if (!picked.length) return;
      if (picked.length > 10) {
        err.textContent = 'Chỉ được tải tối đa 10 ảnh mỗi lượt (Mã 1008).';
        err.hidden = false;
        return;
      }
      const desc = root.querySelector('#lib-desc').value.trim();
      const recordId = root.querySelector('#lib-record')?.value;
      if (appState.nativeSchema && !recordId) {
        err.textContent = 'Vui lòng chọn hồ sơ cho tệp ảnh.';
        err.hidden = false;
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Đang tải...';

      let res;
      if (picked.length === 1) {
        const fd = new FormData();
        fd.append('file', picked[0], picked[0].name);
        fd.append('media_type', 'image');
        if (recordId) fd.append('medical_record_id', recordId);
        if (desc) fd.append('description', desc);
        res = await apiRequest('/api/image-attachments/upload', { method: 'POST', body: fd });
      } else {
        const fd = new FormData();
        fd.append('user_id', String(appState.user.id));
        if (recordId) fd.append('medical_record_id', recordId);
        if (desc) fd.append('description', desc);
        for (const f of picked) fd.append('images[]', f, f.name);
        res = await apiRequest('/api/image-attachments/upload-multiple', { method: 'POST', body: fd });
      }
      btn.disabled = false;
      btn.textContent = 'Tải lên';
      if (!res.ok) {
        err.textContent = res.message;
        err.hidden = false;
        return;
      }
      showToast(`Đã tải lên ${picked.length} tệp ảnh`, 'success');
      await load();
    });

    root.querySelectorAll('[data-lib-view]').forEach((btn) => {
      btn.addEventListener('click', () => openAuthImageViewer(btn.dataset.libView, btn.dataset.libName, btn));
    });

    root.querySelectorAll('[data-lib-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Xóa tệp ảnh vĩnh viễn?',
          message: `Xóa tệp "${btn.dataset.libDelName}" khỏi thư viện? Khác với "Gỡ ảnh khỏi câu trả lời", hành động này xóa hẳn tệp (bị chặn nếu tệp đang gắn vào hồ sơ/tổn thương).`,
          confirmLabel: 'Xóa tệp ảnh',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/image-attachments/${encodeURIComponent(btn.dataset.libDel)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.code === 1009 ? 'Không thể xóa tệp vì đang được gắn vào câu trả lời hoặc tổn thương (Mã 1009)' : res.message, 'error');
          return;
        }
        showToast('Đã xóa tệp ảnh khỏi thư viện', 'success');
        await load();
      });
    });
  };

  await load();
}

// Filters are separate from write forms; hide only result rows while applying.
function mountLocalListSearch(root,{prefix,updateRange,updateKeyword,render,keywordId,clearDetail}) {
  const results=root.querySelector('#'+prefix+'-results');
  if(!results)return;
  const refresh=createLiveSearch({
    delay:140,
    pending(){clearDetail?.();results.setAttribute('aria-busy','true');results.innerHTML=searchSpinner();},
    run(_,{isCurrent}){if(isCurrent()&&results.isConnected)preserveSearchFocus(root,render);},
  });
  if(updateRange)bindDateRange(root,prefix,(range,error)=>{
    updateRange(range);
    if(error){
      refresh.cancel();clearDetail?.();results.removeAttribute('aria-busy');
      results.innerHTML=`<p class="inline-notice notice-danger" role="alert">${escapeHtml(error)}</p>`;
    }else void refresh.schedule(null);
  });
  if(keywordId)bindSearchInput(root.querySelector('#'+keywordId),value=>{
    updateKeyword(value);
    const invalid=[...root.querySelectorAll('.date-range input[aria-invalid=true]')].length;
    if(!invalid)void refresh.schedule(null);
  });
}

// =========================================================================
// 4. Patient UAS7 Tracking (4 real APIs · A7)
// =========================================================================
export async function renderPatientUas7View(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.uas7;
  if (!cache.startDate) cache.startDate = calendarMonday(clinicDateKey());
  cache.historyRange??={};

  let eligibility = { eligible: 'false', medical_record_id: null };
  let history = [];
  let weekApi = null;
  let mode = 'main';
  let dirty = false;
  let formError = '';

  const load = async () => {
    root.innerHTML = '<div>'+renderSkeleton('Đang tải dữ liệu UAS7...')+'</div>';
    const loading=root.firstElementChild, owner=appState.user;
    const [elRes, histRes, weekRes] = await Promise.all([
      apiRequest('/api/uas7-scores/eligibility'),
      apiRequest(`/api/uas7-scores/patient/${encodeURIComponent(appState.user.id)}`),
      apiRequest(`/api/uas7-scores/week/${encodeURIComponent(appState.user.id)}?start_date=${encodeURIComponent(cache.startDate)}`),
    ]);
    if(!loading.isConnected||appState.user!==owner)return;
    if (!histRes.ok || !weekRes.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger" role="alert">${escapeHtml(histRes.message || weekRes.message)}</div>`;
      return;
    }
    eligibility = elRes.ok && elRes.data ? elRes.data : { eligible: 'false', medical_record_id: null };
    history = Array.isArray(histRes.data) ? histRes.data : [];
    weekApi = weekRes.data;
    render();
  };

  const renderWeek = week => `
          <div class="inline-notice ${week.isCompleteWeek ? 'notice-success' : 'notice-warn'}" style="margin-bottom:12px;">
            <strong>${escapeHtml(week.summaryBanner)}</strong>
            ${
              !week.isCompleteWeek
                ? `<div class="muted" style="margin-top:4px; color:inherit;">Khoảng ${escapeHtml(week.startDate)} → ${escapeHtml(week.endDate)} còn ${week.missingDays} ngày <strong>Chưa ghi</strong>. Không coi ngày chưa ghi là 0 điểm và không phân mức như tuần đủ 7 ngày.</div>`
                : ''
            }
          </div>

          <div class="week-grid">
            ${week.days
              .map(
                (d) => `
              <div class="day-card ${d.recorded ? '' : 'missing'}">
                <strong class="mono">${escapeHtml(d.date)}</strong>
                ${
                  d.recorded
                    ? `<div>Tổng: <strong>${d.total}</strong></div><div class="muted">Ngứa: ${d.iss} · Sẩn phù: ${d.hss}</div>`
                    : `<span class="badge badge-warn">Chưa ghi</span>`
                }
              </div>
            `
              )
              .join('')}
          </div>
  `;
  const weekSearch=createLiveSearch({
    pending({box}){box.setAttribute('aria-busy','true');box.innerHTML=searchSpinner();},
    async run({box,start},{signal,isCurrent}){
      if(!box.isConnected)return;
      const res=await apiRequest(`/api/uas7-scores/week/${encodeURIComponent(appState.user.id)}?start_date=${encodeURIComponent(start)}`,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
      if(!box.isConnected||!isCurrent())return;
      box.removeAttribute('aria-busy');
      if(!res.ok){
        box.innerHTML=`<div class="inline-notice notice-danger" role="alert">${escapeHtml(res.message)}</div><button id="uas-week-retry" type="button" class="btn btn-outline btn-sm">Thử lại</button>`;
        box.querySelector('#uas-week-retry').onclick=()=>weekSearch.schedule({box,start},{immediate:true});
        return;
      }
      weekApi=res.data;
      cache.startDate=start;
      box.innerHTML=renderWeek(buildUas7WeekModel(start,weekApi));
    },
  });

  const render = (moveFocus=true) => {
    setDirtyGuard(() => mode === 'log' && dirty);
    const filteredHistory=history.filter(row=>dateInRange(row.score_date,cache.historyRange));
    const historyPage = listPage(filteredHistory,cache.historyPage,14);
    cache.historyPage = historyPage.current;
    const today = clinicDateKey();
    const isEligible = String(eligibility.eligible) === 'true' && Boolean(eligibility.medical_record_id);

    if (mode === 'log') {
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-uas-cancel-top" class="btn btn-outline btn-sm">← Quay lại tuần đang xem</button>
          <span class="badge badge-info">Hồ sơ ${escapeHtml(formatRecordCode(eligibility.medical_record_id))}</span>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <span class="ps-kicker">Theo dõi triệu chứng</span><h1 class="page-title">Nhật ký UAS7</h1>
            <p class="page-subtitle">Chọn mức độ ngứa và số lượng sẩn phù trong 24 giờ qua.</p>
          </div>
        </div>
        <div class="ps-journal"><div class="ps-panel"><h2>Ghi nhận hôm nay</h2>
          <div id="uas-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" ${formError ? '' : 'hidden'}>${escapeHtml(formError)}</div>
          <form id="uas-form" class="form-stack" novalidate>
            <div class="field">
              <label for="uas-date">Ngày ghi điểm <span class="req-mark">*</span></label>
              <input id="uas-date" type="date" data-quick-date="history" data-quick-date-anchor="max" max="${escapeHtml(today)}" value="${escapeHtml(today)}" required />
              <span class="field-help">Chọn hôm nay hoặc một ngày trước đó.</span>
            </div>
            <div class="ps-levels">
              <div class="field">
                <label for="uas-iss">Điểm ngứa (ISS7 · 0–3) <span class="req-mark">*</span></label>
                <select id="uas-iss" required>
                  <option value="">Chọn điểm ngứa</option>
                  <option value="0">0 · Không ngứa</option>
                  <option value="1">1 · Nhẹ</option>
                  <option value="2">2 · Trung bình</option>
                  <option value="3">3 · Nhiều</option>
                </select>
              </div>
              <div class="field">
                <label for="uas-hss">Điểm sẩn phù (HSS7 · 0–3) <span class="req-mark">*</span></label>
                <select id="uas-hss" required>
                  <option value="">Chọn điểm sẩn phù</option>
                  <option value="0">0 · Không có</option>
                  <option value="1">1 · Nhẹ (&lt;20 nốt/24h)</option>
                  <option value="2">2 · Trung bình (20–50 nốt/24h)</option>
                  <option value="3">3 · Nhiều (&gt;50 nốt/24h)</option>
                </select>
              </div>
            </div>
            <div class="field">
              ${appState.nativeSchema ? '' : '<label for="uas-note">Ghi chú tùy chọn</label><textarea id="uas-note" placeholder="Ghi chú theo dõi triệu chứng..."></textarea>'}
            </div>
            <div class="ps-daily-score"><span>Điểm ngày đã chọn</span><strong id="ps-daily-total" aria-live="polite">— / 6</strong></div>
            <div class="form-actions">
              <button type="button" id="btn-uas-cancel" class="btn btn-outline">Hủy</button>
              <button type="submit" id="btn-uas-save" class="btn btn-primary">Lưu ghi nhận</button>
            </div>
          </form></div><aside>${weekSummary(buildUas7WeekModel(cache.startDate,weekApi),'Tuần đang xem',true)}
          <div class="ps-tip"><h2>Khi nào nên ghi nhật ký?</h2><p>Chọn cùng một thời điểm mỗi ngày để dễ đối chiếu các lần ghi.</p></div></aside></div>
      `;

      focusHeadingOrMain();
      const form = root.querySelector('#uas-form');
      mountQuickInputs(form, '#uas-date,#uas-iss,#uas-hss');
      function updateScore(){
        const iss=form.querySelector('#uas-iss').value, hss=form.querySelector('#uas-hss').value;
        form.querySelector('#ps-daily-total').textContent=iss!==''&&hss!==''?(Number(iss)+Number(hss))+' / 6':'— / 6';
      }
      form.addEventListener('input', () => {dirty=true;updateScore();});
      form.addEventListener('change', updateScore);

      const cancelToWeek = async () => {
        if (dirty) {
          const ok = await confirmDialog({
            title: 'Hủy ghi điểm UAS7?',
            message: 'Dữ liệu đang nhập chưa lưu sẽ bị bỏ và quay về đúng tuần đang xem.',
            confirmLabel: 'Bỏ thay đổi',
            cancelLabel: 'Tiếp tục chỉnh sửa',
            danger: true,
          });
          if (!ok) return;
        }
        mode = 'main';
        dirty = false;
        formError = '';
        render();
      };
      root.querySelector('#btn-uas-cancel-top').addEventListener('click', cancelToWeek);
      root.querySelector('#btn-uas-cancel').addEventListener('click', cancelToWeek);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#uas-err');
        const btn = root.querySelector('#btn-uas-save');
        formError = '';
        err.hidden = true;

        const score_date = root.querySelector('#uas-date').value;
        if (!score_date || score_date > today) {
          formError = 'Không thể ghi điểm cho ngày trong tương lai.';
          err.textContent = formError;
          err.hidden = false;
          return;
        }

        const iss=root.querySelector('#uas-iss'), hss=root.querySelector('#uas-hss');
        if (iss.value==='' || hss.value==='') {
          formError='Chọn cả điểm ngứa và điểm sẩn phù trước khi lưu.';
          err.textContent=formError;
          err.hidden=false;
          (iss.value==='' ? iss : hss).focus();
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Đang lưu...';
        const res = await apiRequest('/api/uas7-scores', {
          method: 'POST',
          body: {
            medical_record_id: Number(eligibility.medical_record_id),
            score_date,
            iss7: String(root.querySelector('#uas-iss').value),
            hss7: String(root.querySelector('#uas-hss').value),
            note: root.querySelector('#uas-note')?.value.trim() || undefined,
          },
        });
        btn.disabled = false;
        btn.textContent = 'Lưu ghi nhận';

        if (!res.ok) {
          formError = res.code === 1010 ? `Ngày ${score_date} đã được ghi điểm trước đó (Mã 1010). Lịch sử đã được tải lại.` : res.message;
          if (res.code === 1010) {
            await load();
            return;
          }
          err.textContent = formError;
          err.hidden = false;
          return;
        }

        dirty = false;
        formError = '';
        mode = 'main';
        cache.tab = 'week';
        showToast('Đã lưu điểm UAS7 thành công', 'success');
        await load();
      });
      return;
    }

    const week = buildUas7WeekModel(cache.startDate, weekApi);

    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-uas-back-records" class="btn btn-outline btn-sm">← Quay lại hồ sơ của tôi</button>
      </div>
      <div class="page-header">
        <div class="page-header-left">
          <span class="ps-kicker">Theo dõi triệu chứng</span><h1 class="page-title">Nhật ký UAS7</h1>
          <p class="page-subtitle">
            ${
              isEligible
                ? `Đủ điều kiện ghi điểm theo hồ sơ đang khám ${escapeHtml(formatRecordCode(eligibility.medical_record_id))}.`
                : 'Bạn có thể xem lịch sử. Ghi nhật ký mới cần một hồ sơ đủ điều kiện.'
            }
          </p>
        </div>
        <div class="page-actions">
          ${
            isEligible
              ? `<button type="button" id="btn-uas-log-today" class="btn btn-primary">Ghi điểm hôm nay</button>`
              : `<span class="badge badge-cancelled">Đã khóa ghi mới</span>`
          }
        </div>
      </div>

      <div class="tabs-bar" role="tablist">
        <button type="button" role="tab" aria-selected="${cache.tab === 'week'}" class="tab-btn ${cache.tab === 'week' ? 'active' : ''}" data-uas-tab="week">Tuần (7 ngày)</button>
        <button type="button" role="tab" aria-selected="${cache.tab === 'history'}" class="tab-btn ${cache.tab === 'history' ? 'active' : ''}" data-uas-tab="history">Lịch sử (${history.length})</button>
      </div>
      <div class="mobile-tab-select">
        <label for="mob-uas-tab" class="field-label">Chế độ xem UAS7</label>
        <select id="mob-uas-tab">
          <option value="week" ${cache.tab === 'week' ? 'selected' : ''}>Tuần (7 ngày)</option>
          <option value="history" ${cache.tab === 'history' ? 'selected' : ''}>Lịch sử (${history.length})</option>
        </select>
      </div>

      ${
        cache.tab === 'week'
          ? `
        <div class="card">
          <div class="filter-bar" style="margin-bottom:12px;">
            <div class="field">
              <label for="uas-week-start">Ngày đầu tuần (YYYY-MM-DD)</label>
              <input id="uas-week-start" type="date" max="${escapeHtml(today)}" value="${escapeHtml(week.startDate)}" />
            </div>
          </div>

          <div id="uas-week-results">${renderWeek(week)}</div>
        </div>
      `
          : `
        <div class="card">
          ${dateRangeMarkup('uas-history',cache.historyRange,'Ngày ghi điểm')}
          <div id="uas-history-results">
          ${
            filteredHistory.length === 0
              ? `<div class="empty-state">${history.length?'Không có điểm trong khoảng ngày đã chọn.':'Chưa có ngày nào được ghi điểm.'}</div>`
              : `<div class="card-list">
                  ${historyPage.items
                    .map(
                      (h) => `
                    <div class="list-card">
                      <div class="list-card-row">
                        <strong class="mono">${escapeHtml(h.score_date)}</strong>
                        <span class="badge badge-info">Tổng ${escapeHtml(h.daily_score)} điểm</span>
                      </div>
                      <div class="muted">Điểm ngứa (ISS): ${escapeHtml(h.iss7)} · Điểm sẩn phù (HSS): ${escapeHtml(h.hss7)} · Hồ sơ ${escapeHtml(formatRecordCode(h.medical_record_id))}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
          ${listPageControls(historyPage,'uas-page','Phân trang lịch sử UAS7')}
          </div>
        </div>
      `
      }
    `;

    if(moveFocus)focusHeadingOrMain();
    mountLocalListSearch(root,{prefix:'uas-history',updateRange:range=>{cache.historyRange=range;cache.historyPage=1;},render:()=>render(false)});
    attachListPagination(root,'uas-page',delta=>{cache.historyPage+=delta},()=>render());
    root.querySelector('#btn-uas-back-records').addEventListener('click', () => navigate('/patient/records'));
    root.querySelector('#btn-uas-log-today')?.addEventListener('click', () => {
      mode = 'log';
      dirty = false;
      formError = '';
      render();
    });
    root.querySelectorAll('[data-uas-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cache.tab = btn.dataset.uasTab;
        render();
      });
    });
    root.querySelector('#mob-uas-tab')?.addEventListener('change', (e) => {
      cache.tab = e.target.value;
      render();
    });
    const startField=root.querySelector('#uas-week-start');
    if(startField) {
      bindSearchInput(startField,val=>{
        const box=root.querySelector('#uas-week-results');
        if(!val || val>today || !startField.validity.valid){
          weekSearch.cancel();box.removeAttribute('aria-busy');
          box.innerHTML='<div class="inline-notice notice-danger" role="alert">Chọn ngày đầu tuần hợp lệ, không sau hôm nay.</div>';
          startField.setAttribute('aria-invalid','true');
          return;
        }
        startField.removeAttribute('aria-invalid');
        void weekSearch.schedule({box,start:val});
      });
    }

  };

  await load();
}

// =========================================================================
// 5. Patient Lesion Tracking: Episode -> Location -> Photo Timeline (A8)
// =========================================================================
export async function renderPatientLesionsView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.lesions;
  let episodes = [];
  let myRecords = [];
  let libraryImages = [];
  let selectedEpDetail = null;
  let selectedLocPhotos = [];
  let locationPage = 1;
  let photoPage = 1;
  let locationRange={},photoRange={},locationKeyword='',episodeKeyword='';
  cache.episodeRange??={};
  let previewedEpisodeId = null;

  const load = async () => {
    root.innerHTML = '<div>'+renderSkeleton('Đang tải theo dõi tổn thương...')+'</div>';
    const loading=root.firstElementChild, owner=appState.user;
    const stillHere=()=>loading.isConnected&&appState.user===owner;
    const [epRes, recRes, imgRes] = await Promise.all([
      apiRequest('/api/lesion-episodes/my'),
      apiRequest(`/api/medical_records/patients/${encodeURIComponent(appState.user.id)}`),
      apiRequest(`/api/image-attachments/user/${encodeURIComponent(appState.user.id)}`),
    ]);
    if(!stillHere())return;
    if (!epRes.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger" role="alert">${escapeHtml(epRes.message)}</div>`;
      return;
    }
    episodes = Array.isArray(epRes.data) ? epRes.data : [];
    myRecords = recRes.ok && Array.isArray(recRes.data) ? recRes.data : [];
    if (appState.nativeSchema) myRecords = myRecords.filter((r) => r.record_type === 'MAN');
    libraryImages = imgRes.ok && Array.isArray(imgRes.data) ? imgRes.data : [];

    selectedEpDetail = null;
    selectedLocPhotos = [];
    if (cache.episodeId) {
      const [detRes, locsRes] = await Promise.all([
        apiRequest(`/api/lesion-episodes/${encodeURIComponent(cache.episodeId)}`),
        apiRequest(`/api/lesion-locations/episode/${encodeURIComponent(cache.episodeId)}`),
      ]);
      if(!stillHere())return;
      if (detRes.ok) {
        selectedEpDetail = detRes.data;
        if (locsRes.ok && Array.isArray(locsRes.data)) {
          selectedEpDetail.locations = locsRes.data;
        }
      } else {
        cache.episodeId = null;
        cache.locationId = null;
      }
    }
    if (selectedEpDetail && cache.locationId) {
      const phRes = await apiRequest(`/api/lesion-photos/location/${encodeURIComponent(cache.locationId)}`);
      if(!stillHere())return;
      selectedLocPhotos = phRes.ok && Array.isArray(phRes.data) ? phRes.data : [];
    }
    render();
  };

  const writableRecords = () => myRecords.filter((r) => !['completed', 'cancelled'].includes(r.status));
  const isRecordWritable = (recId) => writableRecords().some((r) => String(r.medical_record_id) === String(recId));

  // When only the read-only rows change page, preserve the text and choices
  // in the adjacent write form. These forms do not contain file inputs.
  const renderKeepingDraft = (formId,moveFocus=true) => () => {
    const read = () => [...(root.querySelector(formId)?.querySelectorAll('input[id],select[id],textarea[id]') || [])];
    const values = new Map(read().map(field => [field.id,field.value]));
    render(moveFocus);
    for (const field of read()) {
      if (!values.has(field.id)) continue;
      field.value = values.get(field.id);
      field.dispatchEvent(new Event('change',{bubbles:true}));
    }
  };

  const render = (moveFocus=true) => {
    const selectedLoc =
      selectedEpDetail?.locations?.find((l) => String(l.lesion_location_id) === String(cache.locationId)) || null;

    // ---- LEVEL 3: PHOTO TIMELINE ----
    if (selectedEpDetail && selectedLoc) {
      const photos=selectedLocPhotos.filter(p=>dateInRange(p.taken_at,photoRange));
      const pagedPhotos = listPage(photos,photoPage,12);
      photoPage = pagedPhotos.current;
      const canWrite = isRecordWritable(selectedEpDetail.medical_record_id);
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-back-ep" class="btn btn-outline btn-sm">← Quay lại vị trí trong ${escapeHtml(selectedEpDetail.name)}</button>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">${escapeHtml(selectedEpDetail.name)} · ${escapeHtml(selectedLoc.body_part)}</h1>
            <p class="page-subtitle">Dòng thời gian ảnh tổn thương · Hồ sơ ${escapeHtml(formatRecordCode(selectedEpDetail.medical_record_id))}</p>
          </div>
          ${
            canWrite
              ? `<div class="page-actions">
                  <button type="button" id="btn-edit-loc" class="btn btn-outline btn-sm">Sửa vị trí</button>
                  <button type="button" id="btn-del-loc" class="btn btn-danger-soft btn-sm">Xóa vị trí</button>
                </div>`
              : ''
          }
        </div>

        ${
          canWrite
            ? `
          <div class="card ps-lesion-panel">
            <div class="card-header"><h2 class="card-title">Thêm ảnh vào dòng thời gian</h2><button type="button" id="btn-go-lib" class="btn btn-outline btn-sm">Mở thư viện ảnh</button></div>
            ${
              libraryImages.length === 0
                ? `<div class="inline-notice notice-warn">Thư viện chưa có ảnh. Chọn “Mở thư viện ảnh” để tải ảnh lên, rồi quay lại gắn vào dòng thời gian.</div>`
                : `
              <form id="add-lp-form" class="form-stack">
                <div class="three-col-grid">
                  <div class="field">
                    <label for="lp-img">Ảnh từ thư viện <span class="req-mark">*</span></label>
                    <div class="lesion-photo-field">
                      <img src="/figma-ui/photo.svg" width="20" height="20" alt="">
                      <div><strong>Chọn ảnh đã tải lên</strong><small>Ảnh sẽ được gắn vào vị trí này.</small></div>
                      <select id="lp-img">
                      ${libraryImages
                        .map((im) => `<option value="${escapeHtml(im.attachment_id)}">${escapeHtml(im.file_name)} (#${escapeHtml(im.attachment_id)})</option>`)
                        .join('')}
                      </select>
                    </div>
                  </div>
                  <div class="field">
                    <label for="lp-milestone">Mốc tiến triển <span class="req-mark">*</span></label>
                    <select id="lp-milestone">
                      ${Object.entries(MILESTONE_LABELS)
                        .map(([k, lbl]) => `<option value="${escapeHtml(k)}">${escapeHtml(lbl)}</option>`)
                        .join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label for="lp-itch">Điểm ngứa (0–10, tùy chọn)</label>
                    <input id="lp-itch" type="number" min="0" max="10" placeholder="0–10" />
                  </div>
                </div>
                <div class="form-actions">
                  <button type="submit" id="btn-save-lp" class="btn btn-primary btn-sm">Lưu vào dòng thời gian</button>
                </div>
              </form>
            `
            }
          </div>
        `
            : `<div class="inline-notice">Hồ sơ ${escapeHtml(formatRecordCode(selectedEpDetail.medical_record_id))} đã đóng — dòng thời gian ở chế độ chỉ đọc.</div>`
        }

        <div class="card ps-lesion-panel">
          <h2 class="card-title" style="margin-bottom:10px;">Dòng thời gian ảnh</h2>
          ${dateRangeMarkup('les-photo',photoRange,'Ngày chụp')}
          <div id="les-photo-results"><p class="muted">${photos.length} ảnh</p>
          ${
            photos.length === 0
              ? `<div class="empty-state">${selectedLocPhotos.length?'Không có ảnh chụp trong khoảng đã chọn.':'Chưa có ảnh nào ở vị trí này.'}</div>`
              : `<div class="image-grid" id="lesion-photo-grid">
                  ${pagedPhotos.items
                    .map(
                      (p) => `
                    <div class="image-tile">
                      <button type="button" class="image-thumb-btn" data-lp-view="${escapeHtml(p.attachment_id)}" data-lp-cap="${escapeHtml(milestoneLabel(p.milestone))}" aria-label="Xem ảnh ${escapeHtml(milestoneLabel(p.milestone))}">
                        <img data-auth-img="${escapeHtml(p.attachment_id)}" alt="${escapeHtml(milestoneLabel(p.milestone))}" />
                      </button>
                      <div class="image-tile-body">
                        <strong>${escapeHtml(milestoneLabel(p.milestone))}</strong>
                        <span class="muted">Chụp: ${formatTime(p.taken_at)}</span>
                        ${
                          canWrite
                            ? `<div style="display:flex; gap:4px; flex-wrap:wrap; margin-top:4px;">
                                <button type="button" class="btn btn-outline btn-sm" data-lp-edit="${escapeHtml(p.photo_id)}" data-lp-ms="${escapeHtml(p.milestone)}">Đổi mốc</button>
                                <button type="button" class="btn btn-danger-soft btn-sm" data-lp-del="${escapeHtml(p.photo_id)}">Xóa mục</button>
                              </div>`
                            : ''
                        }
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
          ${listPageControls(pagedPhotos,'pt-lesion-photos','Phân trang ảnh dòng thời gian')}
          </div>
        </div>
      `;

      if(moveFocus)focusHeadingOrMain();
      hydrateAuthImages(root);
      mountLocalListSearch(root,{prefix:'les-photo',updateRange:range=>{photoRange=range;photoPage=1;},render:renderKeepingDraft('#add-lp-form',false)});
      attachListPagination(root,'pt-lesion-photos',delta=>{photoPage+=delta},renderKeepingDraft('#add-lp-form'));

      root.querySelector('#btn-back-ep').addEventListener('click', async () => {
        cache.locationId = null;
        await load();
      });
      root.querySelector('#btn-go-lib')?.addEventListener('click', () => navigate('/library'));

      mountQuickInputs(root.querySelector('#add-lp-form'), '#lp-milestone,#lp-itch');
      root.querySelector('#add-lp-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const itchVal = root.querySelector('#lp-itch').value.trim();
        const body = {
          episode_id: Number(selectedEpDetail.episode_id),
          location_id: Number(selectedLoc.lesion_location_id),
          attachment_id: Number(root.querySelector('#lp-img').value),
          milestone: root.querySelector('#lp-milestone').value,
        };
        if (itchVal !== '') body.itch_score = String(itchVal);
        const res = await apiRequest('/api/lesion-photos', { method: 'POST', body });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast('Đã thêm ảnh vào dòng thời gian', 'success');
        await load();
      });

      root.querySelectorAll('[data-lp-view]').forEach((btn) => {
        btn.addEventListener('click', () => openAuthImageViewer(btn.dataset.lpView, btn.dataset.lpCap, btn));
      });

      root.querySelectorAll('[data-lp-edit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openDialog({
            title: 'Đổi mốc ảnh tổn thương',
            opener: btn,
            bodyHtml: `
              <div class="form-stack">
                <div class="field">
                  <label for="ms-sel">Mốc tiến triển mới</label>
                  <select id="ms-sel">
                    ${Object.entries(MILESTONE_LABELS)
                      .map(([k, lbl]) => `<option value="${escapeHtml(k)}" ${btn.dataset.lpMs === k ? 'selected' : ''}>${escapeHtml(lbl)}</option>`)
                      .join('')}
                  </select>
                </div>
              </div>
            `,
            footerButtons: [
              { label: 'Hủy', variant: 'btn-outline' },
              {
                label: 'Lưu mốc',
                variant: 'btn-primary',
                onClick: async (dlg) => {
                  const res = await apiRequest(`/api/lesion-photos/${encodeURIComponent(btn.dataset.lpEdit)}/milestone`, {
                    method: 'PATCH',
                    body: { milestone: dlg.querySelector('#ms-sel').value },
                  });
                  if (!res.ok) {
                    showToast(res.message, 'error');
                    return true;
                  }
                  showToast('Đã cập nhật mốc ảnh', 'success');
                  await load();
                },
              },
            ],
          });
        });
      });

      root.querySelectorAll('[data-lp-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: 'Xóa mục ảnh khỏi dòng thời gian?',
            message: 'Mục ảnh sẽ bị gỡ khỏi dòng thời gian tổn thương (tệp gốc vẫn được giữ trong thư viện).',
            confirmLabel: 'Xóa mục ảnh',
            danger: true,
            opener: btn,
          });
          if (!ok) return;
          const res = await apiRequest(`/api/lesion-photos/${encodeURIComponent(btn.dataset.lpDel)}`, { method: 'DELETE' });
          if (!res.ok) {
            showToast(res.message, 'error');
            return;
          }
          showToast('Đã gỡ mục ảnh', 'success');
          await load();
        });
      });

      root.querySelector('#btn-edit-loc')?.addEventListener('click', (e) => {
        openDialog({
          title: 'Sửa vị trí tổn thương',
          opener: e.currentTarget,
          bodyHtml: `
            <div class="form-stack">
              <div class="field"><label for="el-part">Vùng cơ thể *</label><input id="el-part" type="text" value="${escapeHtml(selectedLoc.body_part)}" /></div>
              ${appState.nativeSchema ? '' : `<div class="field"><label for="el-desc">Mô tả</label><input id="el-desc" type="text" value="${escapeHtml(selectedLoc.description || '')}" /></div>`}
            </div>
          `,
          footerButtons: [
            { label: 'Hủy', variant: 'btn-outline' },
            {
              label: 'Lưu',
              variant: 'btn-primary',
              onClick: async (dlg) => {
                const res = await apiRequest(`/api/lesion-locations/${encodeURIComponent(selectedLoc.lesion_location_id)}`, {
                  method: 'PATCH',
                  body: {
                    body_part: dlg.querySelector('#el-part').value.trim(),
                    description: dlg.querySelector('#el-desc')?.value.trim() || null,
                  },
                });
                if (!res.ok) {
                  showToast(res.message, 'error');
                  return true;
                }
                showToast('Đã cập nhật vị trí', 'success');
                await load();
              },
            },
          ],
        });
      });

      root.querySelector('#btn-del-loc')?.addEventListener('click', async (e) => {
        const ok = await confirmDialog({
          title: `Xóa vị trí "${selectedLoc.body_part}"?`,
          message: 'Tất cả các mục ảnh thuộc vị trí này sẽ bị gỡ khỏi dòng thời gian.',
          confirmLabel: 'Xóa vị trí',
          danger: true,
          opener: e.currentTarget,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/lesion-locations/${encodeURIComponent(selectedLoc.lesion_location_id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        cache.locationId = null;
        showToast('Đã xóa vị trí', 'success');
        await load();
      });
      return;
    }

    // ---- LEVEL 2: LOCATIONS IN EPISODE ----
    if (selectedEpDetail) {
      const canWrite = isRecordWritable(selectedEpDetail.medical_record_id);
      const allLocations=selectedEpDetail.locations||[];
      const locs=allLocations.filter(l=>dateInRange(l.created_at,locationRange) && matchesSearch(locationKeyword,l.body_part,l.description));
      const pagedLocations = listPage(locs,locationPage,8);
      locationPage = pagedLocations.current;
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-back-ep-list" class="btn btn-outline btn-sm">← Quay lại danh sách đợt</button>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">${escapeHtml(selectedEpDetail.name)}</h1>
            <p class="page-subtitle">Gắn hồ sơ ${escapeHtml(formatRecordCode(selectedEpDetail.medical_record_id))} · ${escapeHtml(selectedEpDetail.description || '—')}</p>
          </div>
          ${
            canWrite
              ? `<div class="page-actions">
                  <button type="button" id="btn-edit-ep" class="btn btn-outline btn-sm">Sửa đợt</button>
                  <button type="button" id="btn-del-ep" class="btn btn-danger-soft btn-sm">Xóa đợt</button>
                </div>`
              : ''
          }
        </div>

        ${
          canWrite
            ? `
          <div class="card ps-lesion-panel">
            <h2 class="card-title" style="margin-bottom:10px;">Thêm vị trí cơ thể</h2>
            <form id="add-loc-form" class="filter-bar">
              <div class="field">
                <label for="loc-part">Vùng cơ thể <span class="req-mark">*</span></label>
                <input id="loc-part" type="text" placeholder="VD: Cẳng tay trái" required />
              </div>
              ${appState.nativeSchema ? '' : '<div class="field"><label for="loc-desc">Mô tả</label><input id="loc-desc" type="text" placeholder="Mô tả vị trí..." /></div>'}
              <button type="submit" id="btn-add-loc" class="btn btn-primary btn-sm">Thêm vị trí</button>
            </form>
          </div>
        `
            : `<div class="inline-notice">Hồ sơ đã đóng — chỉ xem vị trí và dòng thời gian ảnh.</div>`
        }

        <div class="card ps-lesion-panel">
          <h2 class="card-title" style="margin-bottom:10px;">Vị trí trong đợt</h2>
          <div class="field"><label for="les-location-keyword">Tìm theo vùng cơ thể hoặc mô tả</label><input type="search" id="les-location-keyword" maxlength="100" value="${escapeHtml(locationKeyword)}"></div>
          ${dateRangeMarkup('les-location',locationRange,'Ngày thêm vị trí')}
          <div id="les-location-results"><p class="muted">${locs.length} vị trí</p>
          ${
            locs.length === 0
              ? `<div class="empty-state">${allLocations.length?'Không có vị trí khớp bộ lọc.':'Chưa có vị trí nào. Thêm vị trí cơ thể để gắn ảnh dòng thời gian.'}</div>`
              : `<div class="card-list">
                  ${pagedLocations.items
                    .map(
                      (loc) => `
                    <div class="list-card">
                      <div class="list-card-row">
                        <strong>${escapeHtml(loc.body_part)}</strong>
                        <button type="button" class="btn btn-primary btn-sm" data-open-loc="${escapeHtml(loc.lesion_location_id)}">
                          Mở dòng thời gian${Array.isArray(loc.photos)?` (${loc.photos.length} ảnh)`:''}
                        </button>
                      </div>
                      <div class="muted">${escapeHtml(loc.description || '—')}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
          ${listPageControls(pagedLocations,'pt-lesion-locations','Phân trang vị trí trong đợt')}
          </div>
        </div>
      `;

      if(moveFocus)focusHeadingOrMain();
      mountLocalListSearch(root,{prefix:'les-location',keywordId:'les-location-keyword',updateKeyword:value=>{locationKeyword=value;locationPage=1;},updateRange:range=>{locationRange=range;locationPage=1;},render:renderKeepingDraft('#add-loc-form',false)});
      attachListPagination(root,'pt-lesion-locations',delta=>{locationPage+=delta},renderKeepingDraft('#add-loc-form'));
      root.querySelector('#btn-back-ep-list').addEventListener('click', () => {
        cache.episodeId = null;
        cache.locationId = null;
        selectedEpDetail = null;
        render();
      });

      root.querySelector('#add-loc-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await apiRequest('/api/lesion-locations', {
          method: 'POST',
          body: {
            episode_id: Number(selectedEpDetail.episode_id),
            body_part: root.querySelector('#loc-part').value.trim(),
            description: root.querySelector('#loc-desc')?.value.trim() || undefined,
          },
        });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast('Đã thêm vị trí cơ thể', 'success');
        await load();
      });

      root.querySelectorAll('[data-open-loc]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          cache.locationId = btn.dataset.openLoc;
          photoPage = 1;photoRange={};
          await load();
        });
      });

      root.querySelector('#btn-edit-ep')?.addEventListener('click', (e) => {
        openDialog({
          title: 'Sửa đợt tổn thương',
          opener: e.currentTarget,
          bodyHtml: `
            <div class="form-stack">
              <div class="field"><label for="eep-name">Tên đợt *</label><input id="eep-name" type="text" value="${escapeHtml(selectedEpDetail.name)}" /></div>
              <div class="field"><label for="eep-desc">Mô tả</label><textarea id="eep-desc">${escapeHtml(selectedEpDetail.description || '')}</textarea></div>
            </div>
          `,
          footerButtons: [
            { label: 'Hủy', variant: 'btn-outline' },
            {
              label: 'Lưu',
              variant: 'btn-primary',
              onClick: async (dlg) => {
                const res = await apiRequest(`/api/lesion-episodes/${encodeURIComponent(selectedEpDetail.episode_id)}`, {
                  method: 'PATCH',
                  body: {
                    name: dlg.querySelector('#eep-name').value.trim(),
                    description: dlg.querySelector('#eep-desc').value.trim() || null,
                  },
                });
                if (!res.ok) {
                  showToast(res.message, 'error');
                  return true;
                }
                showToast('Đã cập nhật đợt tổn thương', 'success');
                await load();
              },
            },
          ],
        });
      });

      root.querySelector('#btn-del-ep')?.addEventListener('click', async (e) => {
        const ok = await confirmDialog({
          title: `Xóa đợt "${selectedEpDetail.name}"?`,
          message: 'Tất cả vị trí cơ thể và mục ảnh liên quan sẽ bị gỡ khỏi dòng thời gian.',
          confirmLabel: 'Xóa đợt',
          danger: true,
          opener: e.currentTarget,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/lesion-episodes/${encodeURIComponent(selectedEpDetail.episode_id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        cache.episodeId = null;
        cache.locationId = null;
        showToast('Đã xóa đợt tổn thương', 'success');
        await load();
      });
      return;
    }

    // ---- LEVEL 1: EPISODES LIST ----
    const openRecs = writableRecords();
    const matchedEpisodes=episodes.filter(e=>dateInRange(e.created_at,cache.episodeRange)&&matchesSearch(episodeKeyword,e.name,e.description,formatRecordCode(e.medical_record_id)));
    const page = listPage(matchedEpisodes,cache.episodePage,8);
    cache.episodePage = page.current;
    if (!page.items.some((ep) => String(ep.episode_id) === previewedEpisodeId)) {
      previewedEpisodeId = page.items.length ? String(page.items[0].episode_id) : null;
    }
    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-les-back" class="btn btn-outline btn-sm">← Quay lại hồ sơ của tôi</button>
      </div>
      <div class="page-header">
        <div class="page-header-left">
          <span class="ps-kicker">Theo dõi triệu chứng</span><h1 class="page-title">Theo dõi tổn thương</h1>
          <p class="page-subtitle">Xem các đợt tổn thương và ảnh theo từng vị trí.</p>
        </div>
        ${openRecs.length ? '<div class="page-actions"><button type="button" id="btn-open-add-ep" class="btn btn-primary">Thêm ghi nhận</button></div>' : ''}
      </div>

      ${openRecs.length ? '' : '<p class="inline-notice">Bạn có thể xem lịch sử. Muốn thêm ghi nhận, cần có hồ sơ đang mở.</p>'}
      <div class="lesion-workspace">
        <section class="card" aria-labelledby="episodes-title">
          <div class="card-header"><h2 class="card-title" id="episodes-title">Ghi nhận gần đây</h2><span class="badge badge-neutral">${matchedEpisodes.length} đợt</span></div>
          <div class="field"><label for="les-episode-keyword">Tìm tên đợt, mô tả hoặc mã hồ sơ</label><input type="search" id="les-episode-keyword" maxlength="100" value="${escapeHtml(episodeKeyword)}"></div>
          ${dateRangeMarkup('les-episode',cache.episodeRange,'Ngày tạo đợt')}
          <div id="les-episode-results">
          ${matchedEpisodes.length === 0
            ? `<div class="empty-state">${episodes.length ? 'Không có đợt tổn thương khớp bộ lọc.' : 'Chưa có ghi nhận tổn thương.'}</div>`
            : `<div class="card-list">
                ${page.items.map((ep) => `<button type="button" class="lesion-list-item" data-preview-episode="${escapeHtml(ep.episode_id)}"
                    aria-pressed="false" aria-controls="lesion-episode-detail">
                  <span class="ps-lesion-icon" aria-hidden="true">${icon('photos')}</span><strong>${escapeHtml(ep.name)}</strong><small>${escapeHtml(formatRecordCode(ep.medical_record_id))} · ${escapeHtml(displayDate(dateKey(String(ep.occurred_at || '').slice(0, 10)) || ep.created_at))}</small>
                </button>`).join('')}
              </div>`}
          ${listPageControls(page,'les-page','Phân trang đợt tổn thương')}
          </div>
        </section>
        <section class="card" id="lesion-episode-detail" aria-label="Chi tiết ghi nhận" aria-live="polite"></section>
      </div>
    `;

    if(moveFocus)focusHeadingOrMain();
    const detail = root.querySelector('#lesion-episode-detail');
    mountLocalListSearch(root,{
      prefix:'les-episode',
      keywordId:'les-episode-keyword',
      updateKeyword:value=>{episodeKeyword=value;cache.episodePage=1;},
      updateRange:range=>{cache.episodeRange=range;cache.episodePage=1;},
      render:()=>render(false),
      clearDetail:()=>detail.replaceChildren(),
    });
    attachListPagination(root,'les-page',delta=>{cache.episodePage+=delta},render);
    root.querySelector('#btn-les-back').addEventListener('click', () => navigate('/patient/records'));
    root.querySelector('#btn-open-add-ep')?.addEventListener('click', (event) => {
      const today = clinicDateKey();
      openDialog({
        title: 'Thêm ghi nhận',
        description: 'Ghi lại thời điểm và thay đổi bạn quan sát được.',
        opener: event.currentTarget,
        size: 'lesion',
        bodyHtml: `<div id="ep-error" class="inline-notice notice-danger" role="alert" hidden></div>
          <form id="add-ep-form" class="form-stack">
            <div class="field">
              <label for="ep-rec">Hồ sơ liên quan <span class="req-mark">*</span></label>
              <select id="ep-rec" required>${openRecs.map((r) =>
                `<option value="${escapeHtml(r.medical_record_id)}">${escapeHtml(formatRecordCode(r.medical_record_id))} · ${escapeHtml(statusLabel(r.status))}</option>`).join('')}</select>
            </div>
            <div class="two-col-grid">
              <div class="field"><label for="ep-name">Tên đợt <span class="req-mark">*</span></label>
                <input id="ep-name" type="text" required maxlength="100" placeholder="Ví dụ: Đợt tổn thương tháng 5">
              </div>
              <div class="field"><label for="ep-date">Ngày xuất hiện</label>
                <div class="lesion-date-field">
                  <button type="button" class="lesion-date-trigger" aria-label="Mở lịch chọn ngày" hidden><img src="/figma-ui/calendar.svg" width="16" height="16" alt=""></button>
                  <input id="ep-date" type="date" max="${today}">
                </div>
              </div>
            </div>
            <div class="field"><label for="ep-desc">Ghi chú</label>
              <textarea id="ep-desc" maxlength="1000" rows="3" placeholder="Mô tả thay đổi bạn quan sát được"></textarea>
              <small class="field-help">Sau khi lưu, mở vị trí tổn thương để gắn ảnh vào dòng thời gian.</small>
            </div>
            <button type="submit" hidden tabindex="-1">Lưu ghi nhận</button>
          </form>`,
        initialFocus: '#ep-name',
        onMount: (dialog) => {
          const form = dialog.querySelector('#add-ep-form');
          const save = dialog.querySelector('[data-dlg-btn="1"]');
          const date = form.querySelector('#ep-date');
          const calendar = form.querySelector('.lesion-date-trigger');
          if (typeof date.showPicker === 'function') {
            calendar.hidden = false;
            calendar.addEventListener('click', () => {
              try {
                date.showPicker();
              } catch {
                calendar.hidden = true;
                date.focus();
              }
            });
          }
          save.id = 'btn-add-ep';
          form.addEventListener('submit', (e) => { e.preventDefault(); save.click(); });
        },
        footerButtons: [
          {label: 'Hủy', variant: 'btn-outline'},
          {
            label: 'Lưu ghi nhận',
            variant: 'btn-primary',
            onClick: async (dialog) => {
              const form = dialog.querySelector('#add-ep-form');
              const err = dialog.querySelector('#ep-error');
              const name = form.querySelector('#ep-name');
              err.hidden = true;
              if (!form.reportValidity()) return true;
              if (!name.value.trim()) {
                err.textContent = 'Nhập tên đợt tổn thương.';
                err.hidden = false;
                name.focus();
                return true;
              }
              const date = form.querySelector('#ep-date').value;
              const response = await apiRequest('/api/lesion-episodes', {
                method: 'POST',
                body: {
                  medical_record_id: Number(form.querySelector('#ep-rec').value),
                  name: name.value.trim(),
                  description: form.querySelector('#ep-desc').value.trim() || undefined,
                  occurred_at: date ? `${date} 00:00:00` : undefined,
                },
              });
              if (!form.isConnected) return true;
              if (!response.ok) {
                err.textContent = response.message;
                err.hidden = false;
                return true;
              }
              cache.episodeId = String(response.data.episode_id);
              previewedEpisodeId = cache.episodeId;
              locationPage = 1;
              showToast('Đã lưu ghi nhận', 'success');
              await load();
            },
          },
        ],
      });
    });

    const selection = root.querySelectorAll('[data-preview-episode]');
    const showEpisode = () => {
      const episode = page.items.find((ep) => String(ep.episode_id) === previewedEpisodeId);
      for (const button of selection) {
        button.setAttribute('aria-pressed', String(button.dataset.previewEpisode === previewedEpisodeId));
      }
      detail.innerHTML = episode ? `<h2 class="card-title">${escapeHtml(episode.name)}</h2>
        ${dialogDetails([
          ['Hồ sơ', formatRecordCode(episode.medical_record_id)],
          ['Ngày xuất hiện', episode.occurred_at ? displayDate(String(episode.occurred_at).slice(0,10)) : 'Chưa ghi nhận'],
          ['Ghi chú', episode.description || 'Chưa có ghi chú'],
        ])}
        <div class="page-actions"><button type="button" class="btn btn-primary" data-open-ep="${escapeHtml(episode.episode_id)}">Mở vị trí</button></div>`
        : '<div class="ps-empty-selection"><span class="ps-tile-icon">'+icon('photos')+'</span><h2>Chọn một ghi nhận</h2><p>Chi tiết sẽ hiển thị tại đây khi có ghi nhận.</p></div>';
      detail.querySelector('[data-open-ep]')?.addEventListener('click', async () => {
        cache.episodeId = previewedEpisodeId;
        locationPage = 1;
        cache.locationId = null;
        await load();
      });
    };
    showEpisode();
    for (const button of selection) button.addEventListener('click', () => {
      previewedEpisodeId = button.dataset.previewEpisode;
      showEpisode();
    });
  };

  await load();
}
