import {newestCreatedRows} from '../list-order.js';
import {openAuthImageViewer} from './image-viewer.js';
import {searchFoldButton,searchFoldPanel,bindSearchFold} from '../search-fold.js';
import {bindPageJump, paginationControls} from '../page-jump.js';
import { explicitVisitTypeLabel } from './visit-type.js';
import { publicTemplateLabel } from './intake-template-label.js';
import {doctorDisplay} from './doctor-label.js';
import {mountQuickInputs} from '../quick-inputs.js';
import { icon } from '../ui-kit.js';
import {
  apiRequest,
  fetchAuthorizedImageBlobUrl,
  trackBlobUrl,
  releaseBlobUrl,
  escapeHtml,
  formatTime,
  formatRecordCode,
  todayIsoDate,
  statusLabel,
  genderLabel,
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
export {openAuthImageViewer};

const ALLOWED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

// Localize date-only values without inventing a time or shifting across time zones.
const clinicCalendar = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'});
export function clinicDateKey() {
  const parts = Object.fromEntries(clinicCalendar.formatToParts().map(({type,value}) => [type,value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function dateKey(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
}
export function displayDate(value) {
  const date = dateKey(value);
  if (!date) return formatTime(value);
  const [year,month,day] = date.split('-');
  return `${day}/${month}/${year}`;
}

export function patientDemographics(record,{knownOnly=false}={}) {
  const year = Number(record.patient_year_of_birth ?? record.year_of_birth);
  const currentYear = Number(clinicDateKey().slice(0,4));
  const reportedAge = Number(record.patient_age ?? record.age ?? NaN);
  const knownAge = Number.isInteger(reportedAge) && reportedAge >= 0 && reportedAge <= 130;
  const birthText = Number.isInteger(year) && year >= 1900 && year <= currentYear
    ? `Sinh năm ${year} · ${knownAge ? reportedAge : `khoảng ${currentYear - year}`} tuổi`
    : knownAge ? `${reportedAge} tuổi${knownOnly?'':' · Chưa cập nhật năm sinh'}` : knownOnly ? '' : 'Chưa cập nhật năm sinh';
  const gender = record.patient_gender ?? record.gender;
  const normalizedGender = ({Nam:'male',Nu:'female',Khac:'other'})[gender] ?? gender;
  const genderText = knownOnly && !['male','female','other'].includes(normalizedGender) ? '' : genderLabel(normalizedGender);
  return [genderText,birthText].filter(Boolean).join(' · ');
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
  return `<nav class="pagination" aria-label="${escapeHtml(label)}">
    <span>Trang ${page.current}/${page.totalPages}</span>
    ${paginationControls(prefix,page.current,page.totalPages)}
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
    return `<li class="ps-week-day" data-date="${escapeHtml(d.date)}" data-recorded="${score!==null}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">
      ${chart?`<span class="ps-bar-stage" aria-hidden="true">${score===null?'—':`<i style="--score:${Math.max(0,Math.min(6,score))}"></i>`}</span>`:''}
      ${chart?`<b class="ps-chart-score" aria-hidden="true">${score===null?'—':score}</b>`:''}<span>${dow===0?'CN':'T'+(dow+1)}</span></li>`;
  }).join('');
  return `<section class="ps-week ps-panel" aria-label="${escapeHtml(title)}"><h2>${escapeHtml(title)}</h2>
    <p>${dateLabel(week.startDate)} – ${dateLabel(week.endDate)}</p>
    <div class="ps-score">${week.completedDays>0?`<strong>${week.weekScore}</strong> <small>${week.isCompleteWeek?'/ 42 điểm UAS7':'điểm đã ghi'}</small>`:'<strong>—</strong> <small>Chưa có điểm</small>'}</div>
    <ul class="ps-week-strip ${chart?'ps-chart':''}">${days}</ul><small>Đã ghi ${week.completedDays}/7 ngày${week.completedDays&&!week.isCompleteWeek?' · Chưa đủ dữ liệu tuần':''}</small></section>`;
}
const recordTitle=r=>publicTemplateLabel(r,'Phiếu khám');
function recordTime(r) {
  const stamps=[r.updated_at,r.completed_at,r.exam_started_at,r.exam_date,r.intake_submitted_at,r.created_at]
    .map(patientSortTime).filter(Number.isFinite);
  return stamps.length ? Math.max(...stamps) : null;
}
const overviewRoutes={records:'/patient/records',lesions:'/patient/tracking/lesions',intake:'/patient/intake',uas:'/patient/tracking/uas7'};
export async function renderPatientOverviewView(root) {
  clearDirtyGuard();
  const owner=appState.user, today=clinicDateKey(), startDate=addDaysIso(today,-6);
  const chartTitle='Biểu đồ nhật ký UAS7 · 7 ngày gần nhất';
  root.innerHTML='<div data-ps-loading>'+renderSkeleton('Đang tải tổng quan bệnh nhân...')+'</div>';
  const marker=root.firstElementChild;
  const [recordsResult,weekResult]=await Promise.all([
    apiRequest('/api/medical_records/patients/'+encodeURIComponent(owner.id)),
    apiRequest('/api/uas7-scores/week/'+encodeURIComponent(owner.id)+'?start_date='+encodeURIComponent(startDate)),
  ]);
  if (!marker.isConnected || owner!==appState.user) return;
  const records=recordsResult.ok && Array.isArray(recordsResult.data)?recordsResult.data:null;
  const week=weekResult.ok && weekResult.data && !Array.isArray(weekResult.data)?buildUas7WeekModel(startDate,weekResult.data):null;
  const shortcuts=[['records','record','Hồ sơ của tôi','Xem lần khám, đơn thuốc và dặn dò.'],['lesions','photos','Theo dõi tổn thương','Ghi lại thay đổi trên da bằng ảnh.'],['intake','plus','Gửi phiếu khám','Gửi thông tin trước khi được tiếp nhận.']];
  const retry='<button type="button" class="btn btn-outline btn-sm" data-ps-retry>Thử lại</button>';
  root.innerHTML=`<div class="ps-dashboard"><header class="ps-page-heading"><p class="ps-kicker">${escapeHtml(new Intl.DateTimeFormat('vi-VN',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Ho_Chi_Minh'}).format(new Date()))}</p>
    <h1 class="page-title">Chào ${escapeHtml(owner.name || 'bạn')}!</h1><p>Xem tiến độ điều trị và ghi lại triệu chứng mỗi ngày.</p></header>
    <div class="ps-lead-grid"><section class="ps-hero"><div><span class="ps-kicker">Nhật ký mề đay</span><h2>Ghi nhận triệu chứng hôm nay</h2>
      <p>Hôm nay · ${displayDate(today)}</p><button type="button" class="btn" data-ps-route="uas">Mở nhật ký</button></div>
      <div class="ps-orbit" aria-hidden="true"><img alt="" src="/figma-ui/orbit-1.svg"><img alt="" src="/figma-ui/orbit-2.svg"><img alt="" src="/figma-ui/orbit-3.svg"><img alt="" src="/figma-ui/orbit-4.svg"><img alt="" src="/figma-ui/orbit-5.svg"><i></i></div></section>
    ${week?weekSummary(week,chartTitle,true):`<section class="ps-week ps-panel"><h2>${chartTitle}</h2><p role="status">Chưa tải được nhật ký 7 ngày gần nhất.</p>${retry}</section>`}</div>
    <div class="ps-shortcuts">${shortcuts.map(([route,glyph,label,sub])=>`<button type="button" data-ps-route="${route}" class="ps-shortcut"><span class="ps-tile-icon">${icon(glyph)}</span>${icon('arrow')}<strong>${label}</strong><small>${sub}</small></button>`).join('')}</div>
    <section class="ps-panel ps-recent"><header><h2>Hồ sơ gần đây</h2><button type="button" class="btn btn-outline btn-sm" data-ps-route="records">Xem tất cả</button></header>
      ${records?.length?`<div class="ps-table-wrap"><table><thead><tr><th>Hồ sơ</th><th>Bác sĩ phụ trách</th><th>Cập nhật</th><th>Trạng thái</th><th><span class="sr-only">Thao tác</span></th></tr></thead>
      <tbody>${records.slice(0,3).map(r=>`<tr><th scope="row">${escapeHtml(recordTitle(r))}<small>${escapeHtml(formatRecordCode(r.medical_record_id))}</small></th><td data-label="Bác sĩ">${escapeHtml(doctorDisplay(r))}</td><td data-label="Cập nhật">${escapeHtml(recordTime(r)!==null?displayDate(clinicDay(new Date(recordTime(r)).toISOString())):'Chưa ghi nhận')}</td>
      <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span></td><td><button type="button" class="ps-open" data-ps-record="${escapeHtml(r.medical_record_id)}" aria-label="Mở ${escapeHtml(formatRecordCode(r.medical_record_id))}">${icon('arrow')}</button></td></tr>`).join('')}</tbody></table></div>`:records?'<p class="empty-state">Chưa có hồ sơ khám.</p>':`<p role="status">Chưa tải được hồ sơ.</p>${retry}`}
    </section></div>`;
  root.querySelectorAll('[data-ps-route]').forEach(b=>b.onclick=()=>{if(b.dataset.psRoute==='intake')appState.drafts.intake=null;return navigate(overviewRoutes[b.dataset.psRoute],{origin:{type:'caller',label:'Quay lại tổng quan',path:'/patient/overview'}});});
  root.querySelectorAll('[data-ps-record]').forEach(b=>b.onclick=()=>navigate('/records/'+encodeURIComponent(b.dataset.psRecord),{origin:{type:'caller',label:'Quay lại tổng quan',path:'/patient/overview'}}));
  root.querySelectorAll('[data-ps-retry]').forEach(b=>b.onclick=()=>renderPatientOverviewView(root));
  focusHeadingOrMain();
}

// Patient list sorting applies to all already-authorized rows before pagination.
// The server order is retained for equal timestamps; dates without a
// value always stay below valid dates, in either direction.
const patientNameOrder=new Intl.Collator('vi',{numeric:true,sensitivity:'base'});
function patientSortTime(value) {
  if(typeof value==='number')return Number.isFinite(value)?value:null;
  if(typeof value!=='string'||!value)return null;
  let stamp=value.trim().replace(' ','T');
  if(/^\d{4}-\d{2}-\d{2}$/.test(stamp))stamp+='T00:00:00+07:00';
  else if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(stamp))stamp+='+07:00';
  const time=Date.parse(stamp);
  return Number.isFinite(time)?time:null;
}
export function sortPatientRows(rows,mode,date,name) {
  if(!mode||mode==='default')mode='newest';
  if((mode==='name-asc'||mode==='name-desc')&&name){
    return [...rows].sort((a,b)=>patientNameOrder.compare(name(a)||'',name(b)||'')*(mode==='name-asc'?1:-1));
  }
  if(mode!=='newest'&&mode!=='oldest')return rows;
  const dir=mode==='newest'?-1:1;
  return rows.map(row=>({row,stamp:patientSortTime(date(row))})).sort((a,b)=>
    a.stamp===null ? (b.stamp===null?0:1) : b.stamp===null ? -1 : (a.stamp-b.stamp)*dir
  ).map(({row})=>row);
}
function patientQuickReset(prefix) {
  return `<button type="button" class="btn btn-outline btn-sm" id="${escapeHtml(prefix)}-reset">Đặt lại bộ lọc</button>`;
}
export function patientSortMarkup(prefix,mode,{dateLabel='Ngày',names=false,entryLabel}={}) {
  if(!mode||mode==='default')mode=entryLabel?'default':'newest';
  const choices=[...(entryLabel?[['default',entryLabel]]:[]),['newest',dateLabel+' · mới nhất'],['oldest',dateLabel+' · cũ nhất']];
  if(names)choices.push(['name-asc','Tên · A → Z'],['name-desc','Tên · Z → A']);
  return `<div class="ps-filter-actions"><div class="field"><label for="${escapeHtml(prefix)}-sort">Sắp xếp</label>
    <select id="${escapeHtml(prefix)}-sort">${choices.map(([value,label])=>`<option value="${value}"${mode===value?' selected':''}>${escapeHtml(label)}</option>`).join('')}</select></div>
    ${patientQuickReset(prefix)}</div>`;
}
export function resetPatientKeyword(input) {
  if(!input)return;
  input.value='';
  input.dispatchEvent(new Event('live-search-reset'));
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
  // Navigation within the same session returns to the same filtered list.
  let keyword=cache.keyword||'',statusFilter=cache.statusFilter||'all',sortBy=cache.sortBy||'default';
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
      ${nextRecord ? `<section class="care-panel care-reminder ps-record-reminder" aria-label="Lời nhắc về hồ sơ">
        <span class="ps-tile-icon">${icon('record')}</span><div class="ps-reminder-copy"><span class="care-kicker">${pendingRecord ? 'Phiếu đang chờ tiếp nhận' : 'Hồ sơ đang theo dõi'}</span><h2>${escapeHtml(recordTitle(nextRecord))}</h2>
        <p>${escapeHtml(formatRecordCode(nextRecord.medical_record_id))} · ${escapeHtml(doctorDisplay(nextRecord))}</p></div>
        <button class="btn btn-outline btn-sm" type="button" data-open-rec-btn="${escapeHtml(nextRecord.medical_record_id)}">Xem ${escapeHtml(formatRecordCode(nextRecord.medical_record_id))}</button>
      </section>` : ''}
      ${nextFollowUp ? `<section class="care-panel care-reminder ps-record-reminder ps-followup" aria-label="Lịch hẹn tái khám">
        <div class="ps-reminder-copy"><span class="care-kicker">Hẹn tái khám</span><h2>${escapeHtml(nextFollowUp.followUp.label)}</h2>
        <p>Lịch hẹn đã ghi trong hồ sơ ${escapeHtml(formatRecordCode(nextFollowUp.record.medical_record_id))}.</p></div>
        <button class="btn btn-outline btn-sm" type="button" data-open-rec-btn="${escapeHtml(nextFollowUp.record.medical_record_id)}">Xem hồ sơ liên quan</button>
      </section>` : ''}
      <section class="card history-card ps-record-list">
        <div class="card-header ps-search-heading"><h2 class="card-title">Lịch sử khám</h2><div class="ps-search-actions"><span class="badge badge-neutral" id="pr-count"></span>${searchFoldButton('pr','Tìm và lọc hồ sơ khám')}</div></div>
        ${searchFoldPanel('pr',`<div class="ps-record-filters"><div class="field"><label for="pr-search">Tìm trong lịch sử khám</label>
          <input id="pr-search" type="search" maxlength="100" placeholder="Mã hồ sơ, bác sĩ, mẫu khám, trạng thái hoặc ngày" value="${escapeHtml(keyword)}" aria-controls="pr-matches"></div>
        <div class="ps-status-tabs" role="group" aria-label="Lọc trạng thái hồ sơ">
        ${[['all','Tất cả hồ sơ'],['pending','Chờ tiếp nhận'],['in_progress','Đang theo dõi'],['completed','Đã hoàn tất']].map(([key,label])=>`<button type="button" data-ps-status="${key}" aria-pressed="${statusFilter===key}">${label}</button>`).join('')}
        </div></div>
        ${dateRangeMarkup('pr-date',cache.dateRange,'Ngày khám')}${patientSortMarkup('pr',sortBy,{dateLabel:'Ngày khám',names:true,entryLabel:'Hồ sơ mới tạo nhất'})}`)}
        <div id="pr-matches" aria-live="polite"></div>
      </section>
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

    const output = root.querySelector('#pr-matches'), count = root.querySelector('#pr-count');
    const input = root.querySelector('#pr-search');
    bindSearchFold(root,'pr');
    function paintMatches() {
      const date=r=>r.exam_date||r.exam_started_at;
      const sortDate=r=>r.exam_started_at||r.exam_date||r.intake_submitted_at||r.created_at;
      const matching = allRecords.filter(r => (statusFilter==='all'||r.status===statusFilter) && dateInRange(date(r),cache.dateRange)&&matchesCareRecord(r, keyword));
      // Keep the API's creation order: native clinical timestamps describe
      // submission or examination, not when the chart was created.
      const filtered = sortBy==='default'?matching:sortPatientRows(matching,sortBy,sortDate,recordTitle);
      const total = filtered.length, totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
      cache.page = Math.max(1, Math.min(cache.page, totalPages));
      const pageItems = filtered.slice((cache.page - 1) * PAGE_LIMIT, cache.page * PAGE_LIMIT);
      count.textContent = total+' hồ sơ';
      output.innerHTML = pageItems.length === 0
            ? `<div class="empty-state">${keyword || statusFilter!=='all' || cache.dateRange.from || cache.dateRange.to ? 'Không có hồ sơ khớp bộ lọc.' : 'Chưa có hồ sơ khám nào. Bấm <strong>Gửi phiếu khám</strong> để bắt đầu sàng lọc.'}</div>`
            : `
          <nav class="pagination patient-records-pager" aria-label="Phân trang hồ sơ của tôi">
            <span class="ps-results-range">${(cache.page-1)*PAGE_LIMIT+1}–${(cache.page-1)*PAGE_LIMIT+pageItems.length} / ${total} hồ sơ · Trang ${cache.page}/${totalPages}</span>
            ${paginationControls('pr', cache.page, totalPages)}
          </nav>
          <div class="ps-table-wrap"><table><thead><tr><th scope="col">Hồ sơ</th><th scope="col">Lần khám</th><th scope="col">Trạng thái</th><th scope="col"><span class="sr-only">Thao tác</span></th></tr></thead><tbody>
            ${pageItems.map(r=>`<tr data-rec-card="${escapeHtml(r.medical_record_id)}">
                <th scope="row">${escapeHtml(recordTitle(r))}<small>${escapeHtml(formatRecordCode(r.medical_record_id))} · ${escapeHtml(doctorDisplay(r))}</small><small>${escapeHtml(patientDemographics(r))}</small></th>
                <td data-label="Lần khám">${escapeHtml(examDetails(r))}<small>${followUpBadge(r)}</small></td>
                <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(statusLabel(r.status))}</span></td>
                <td><div class="ps-row-actions"><button type="button" class="btn btn-outline btn-sm" data-preview-rec="${escapeHtml(r.medical_record_id)}">Xem tóm tắt</button>
                <button type="button" class="ps-open ps-open-detail" data-open-rec-btn="${escapeHtml(r.medical_record_id)}" aria-label="Chi tiết ${escapeHtml(formatRecordCode(r.medical_record_id))}"><span>Chi tiết</span>${icon('arrow')}</button></div></td>
              </tr>`).join('')}
          </tbody></table></div>
        `;
      output.setAttribute('aria-busy','false');
      bindPageJump(output,'pr',page=>{cache.page=page; paintMatches(); output.querySelector('#pr-page-number')?.focus();});
      function turnPage(delta,id) {
        cache.page+=delta;paintMatches();
        (output.querySelector('#'+id+':enabled') || output.querySelector('#pr-page-number'))?.focus({preventScroll:true});
      }
      output.querySelector('#pr-prev')?.addEventListener('click', () => turnPage(-1,'pr-prev'));
      output.querySelector('#pr-next')?.addEventListener('click', () => turnPage(1,'pr-next'));
    }
    const live = createLiveSearch({
      pending() {count.textContent = ''; output.setAttribute('aria-busy','true'); output.innerHTML = searchSpinner();},
      run(value,{isCurrent}) {
        if (!isCurrent() || !input.isConnected || appState.user !== owner) return;
        keyword = cache.keyword = value; cache.page = 1; paintMatches();
      }
    });
    const sort=root.querySelector('#pr-sort');
    sort.addEventListener('change',()=>{
      sortBy=cache.sortBy=sort.value;
      if(!dateRangeError(cache.dateRange))void live.schedule(input.value,{immediate:true});
    });
    root.querySelector('#pr-reset').onclick=()=>{
      resetPatientKeyword(input);
      keyword=cache.keyword='';
      statusFilter=cache.statusFilter='all';
      sortBy=cache.sortBy=sort.value='default';
      for(const tab of root.querySelectorAll('[data-ps-status]'))tab.setAttribute('aria-pressed',String(tab.dataset.psStatus==='all'));
      root.querySelector('#pr-date-clear').click();
    };
    for(const tab of root.querySelectorAll('[data-ps-status]'))tab.onclick=()=>{
      statusFilter=cache.statusFilter=tab.dataset.psStatus;
      for(const b of root.querySelectorAll('[data-ps-status]'))b.setAttribute('aria-pressed',String(b===tab));
      if(!dateRangeError(cache.dateRange))void live.schedule(input.value,{immediate:true});
    };
    bindSearchInput(input,value=>{
      keyword=cache.keyword=value;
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
          title: recordTitle(record),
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
      <span>Trang ${recordPage}/${pages}</span>${paginationControls('lib-record', recordPage, pages)}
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
    const page = listPage(newestCreatedRows(files, f=>f.created_at, f=>f.attachment_id ?? f.id),currentPage,12);
    currentPage = page.current;
    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Thư viện ảnh của tôi</h1>
          <p class="page-subtitle">Quản lý tệp đã tải lên (JPEG/PNG/WebP ≤ 10 MiB). Tệp đang gắn vào câu trả lời hoặc tổn thương sẽ bị chặn xóa.</p>
        </div>
      </div>

      <div class="card">
        <div class="card-header ps-search-heading"><h2 class="card-title">Tải ảnh lên thư viện</h2>${staffRecordPicker()?searchFoldButton('lib-record','Tìm và lọc hồ sơ để tải ảnh'):''}</div>
        <div id="lib-err" class="inline-notice notice-danger" role="alert" style="margin-bottom:10px;" hidden></div>
        <form id="lib-upload-form" class="filter-bar">
          ${appState.nativeSchema ? `<div class="field">
            ${staffRecordPicker()?searchFoldPanel('lib-record',`<label for="lib-record-status">Trạng thái hồ sơ</label><select id="lib-record-status">
              <option value="in_progress" ${recordStatus==='in_progress'?'selected':''}>Đang khám</option>
              <option value="pending" ${recordStatus==='pending'?'selected':''}>Chờ tiếp nhận</option>
            </select><label for="lib-record-search">Tìm theo mã hồ sơ hoặc tên bệnh nhân</label><input type="search" id="lib-record-search" maxlength="100" autocomplete="off" value="${escapeHtml(recordKeyword)}">${patientQuickReset('lib-record')}`):''}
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
      bindSearchFold(root,'lib-record',{initialFocus:'#lib-record-search'});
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
      root.querySelector('#lib-record-reset').onclick=()=>{
        resetPatientKeyword(keyword);
        staffStatus.value='in_progress';
        void pickPage('in_progress',1,true);
      };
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
export function mountLocalListSearch(root,{prefix,updateRange,updateKeyword,render,keywordId,clearDetail}) {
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
  const owner=appState.user;
  let entryDraft=null;

  const load = async (initial=true) => {
    if(initial)root.innerHTML = '<div>'+renderSkeleton('Đang tải dữ liệu UAS7...')+'</div>';
    const loading=root.firstElementChild; if(!initial)loading?.setAttribute('aria-busy','true');
    const [elRes, histRes, weekRes] = await Promise.all([
      apiRequest('/api/uas7-scores/eligibility'),
      apiRequest(`/api/uas7-scores/patient/${encodeURIComponent(appState.user.id)}`),
      apiRequest(`/api/uas7-scores/week/${encodeURIComponent(appState.user.id)}?start_date=${encodeURIComponent(cache.startDate)}`),
    ]);
    if(!loading.isConnected||appState.user!==owner)return;
    if (!histRes.ok || !weekRes.ok) {
      const failed=!histRes.ok?histRes:weekRes;
      const scope=!histRes.ok?'lịch sử ghi điểm':'biểu đồ tuần';
      const detail=failed.message && failed.message.trim().toUpperCase()!=='OK' ? ' '+failed.message : '';
      root.innerHTML = `<div class="page-header"><h1 class="page-title">Nhật ký UAS7</h1></div>
        <div class="card"><p class="inline-notice notice-danger" role="alert">${escapeHtml('Chưa tải được '+scope+'.'+detail)}</p>
        <button type="button" id="uas-load-retry" class="btn btn-outline btn-sm">Thử lại</button></div>`;
      root.querySelector('#uas-load-retry').onclick=()=>load();
      return;
    }
    eligibility = elRes.ok && elRes.data ? elRes.data : { eligible: 'false', medical_record_id: null };
    history = Array.isArray(histRes.data) ? histRes.data : [];
    weekApi = weekRes.data;
    render();
  };

  // UAS7 bands for a full 7-day week (0–42). Used only when the server gives no label.
  const severityOf = score => score === 0 ? 'Không có triệu chứng' : score <= 6 ? 'Kiểm soát tốt' : score <= 15 ? 'Nhẹ'
    : score <= 27 ? 'Trung bình' : 'Nặng';
  const shortDate = d => d.slice(8, 10) + '/' + d.slice(5, 7);
  const weekdayOf = d => {const dow = new Date(d + 'T12:00:00Z').getUTCDay(); return dow === 0 ? 'CN' : 'T' + (dow + 1);};

  // Stacked daily bars: itch (ISS) under hives (HSS), out of 6. A missing day is never drawn as zero.
  const renderWeek = (week, {eligible, today}) => {
    const days = week.days.map(d => {
      const future = d.date > today, isToday = d.date === today;
      const head = `<span class="uas-day-label"><b>${weekdayOf(d.date)}</b><small>${shortDate(d.date)}</small></span>`;
      if (d.recorded) {
        const label = `${displayDate(d.date)}: ${d.total} điểm (ngứa ${d.iss}, sẩn phù ${d.hss})`;
        return `<li class="uas-day is-recorded${isToday ? ' is-today' : ''}" data-date="${d.date}" tabindex="0" aria-label="${escapeHtml(label)}">
          <span class="uas-col"><span class="uas-total">${d.total}</span>
            <span class="uas-stack" style="--h:${d.total / 6}">${d.hss ? `<i class="uas-seg-hss" style="--v:${d.hss}"></i>` : ''}${d.iss ? `<i class="uas-seg-iss" style="--v:${d.iss}"></i>` : ''}${d.total === 0 ? '<i class="uas-seg-zero"></i>' : ''}</span></span>
          ${head}<span class="uas-tip" aria-hidden="true">Ngứa ${d.iss} · Sẩn phù ${d.hss}</span></li>`;
      }
      if (future) return `<li class="uas-day is-future" data-date="${d.date}" aria-label="${escapeHtml(displayDate(d.date) + ': chưa tới ngày')}">
          <span class="uas-col"><span class="uas-empty">—</span></span>${head}</li>`;
      const missing = `<span class="uas-col"><span class="uas-missing">${eligible ? '+<small>Ghi điểm</small>' : 'Chưa ghi'}</span></span>${head}`;
      return eligible
        ? `<li class="uas-day is-missing${isToday ? ' is-today' : ''}" data-date="${d.date}"><button type="button" data-uas-fill="${d.date}" aria-label="Ghi điểm cho ${escapeHtml(displayDate(d.date))}">${missing}</button></li>`
        : `<li class="uas-day is-missing" data-date="${d.date}" aria-label="${escapeHtml(displayDate(d.date) + ': chưa ghi')}">${missing}</li>`;
    }).join('');
    return `<ol class="uas-chart" aria-label="Điểm UAS7 từng ngày, ${escapeHtml(displayDate(week.startDate))} đến ${escapeHtml(displayDate(week.endDate))}">${days}</ol>
      <p class="uas-foot">${week.isCompleteWeek ? 'Tuần đã đủ 7 ngày.' : `Còn ${week.missingDays} ngày chưa ghi. Ngày chưa ghi không được tính là 0 điểm.`}</p>`;
  };

  let weekError = '';
  const weekSearch = createLiveSearch({
    pending({box}) {box.setAttribute('aria-busy', 'true'); box.innerHTML = searchSpinner();},
    async run({box, start}, {signal, isCurrent}) {
      if (!box.isConnected) return;
      const res = await apiRequest(`/api/uas7-scores/week/${encodeURIComponent(appState.user.id)}?start_date=${encodeURIComponent(start)}`, {signal:AbortSignal.any([signal, AbortSignal.timeout(10000)])});
      if (!box.isConnected || !isCurrent()) return;
      box.removeAttribute('aria-busy');
      cache.startDate = start;
      if (!res.ok) {weekError = res.message || 'Không tải được tuần đã chọn.'; render(false); root.querySelector('#uas-week-retry')?.focus(); return;}
      weekError = ''; weekApi = res.data;
      // Re-render keeps KPI tiles in step with the week; return focus to the control the user was on.
      const active = document.activeElement;
      const key = active?.id ? '#' + active.id : active?.dataset?.uasShift ? `[data-uas-shift="${active.dataset.uasShift}"]` : '';
      render(false);
      const again = key && root.querySelector(key);
      if (again && !again.disabled) again.focus(); else if (key) root.querySelector('#uas-week-start')?.focus();
    },
  });

  function paintUasHistory() {
    const box = root.querySelector('#uas-history-results');
    if (!box) return;
    const matching = history.filter(row => dateInRange(row.score_date, cache.historyRange));
    const filteredHistory = !cache.historySort || cache.historySort === 'default'
      ? newestCreatedRows(matching, () => null)
      : sortPatientRows(matching, cache.historySort, row => row.score_date);
    const historyPage = listPage(filteredHistory, cache.historyPage, 14);
    cache.historyPage = historyPage.current;
    box.removeAttribute('aria-busy');
    box.innerHTML = `
      ${filteredHistory.length === 0
        ? `<div class="empty-state">${history.length ? 'Không có điểm trong khoảng ngày đã chọn.' : 'Chưa có ngày nào được ghi điểm.'}</div>`
        : `<div class="table-wrap"><table class="data-table uas-history-table"><caption class="sr-only">Lịch sử ghi điểm UAS7</caption>
          <thead><tr><th scope="col">Ngày ghi điểm</th><th scope="col">Ngứa (ISS)</th><th scope="col">Sẩn phù (HSS)</th><th scope="col">Điểm ngày</th><th scope="col">Hồ sơ</th></tr></thead>
          <tbody>${historyPage.items.map(h => {
            const total = Number(h.daily_score);
            return `<tr data-total="${escapeHtml(h.daily_score)}"><th scope="row">${escapeHtml(weekdayOf(String(h.score_date).slice(0, 10)))} · ${escapeHtml(displayDate(String(h.score_date).slice(0, 10)))}</th>
              <td class="uas-num">${escapeHtml(h.iss7)}<small>/3</small></td><td class="uas-num">${escapeHtml(h.hss7)}<small>/3</small></td>
              <td><span class="uas-meter" aria-hidden="true"><i style="--v:${Number.isFinite(total) ? Math.min(6, total) / 6 : 0}"></i></span><strong class="uas-num">${escapeHtml(h.daily_score)}</strong><small>/6</small></td>
              <td>${h.medical_record_id != null ? escapeHtml(formatRecordCode(h.medical_record_id)) : '—'}</td></tr>`;
          }).join('')}</tbody></table></div>`}
      ${listPageControls(historyPage, 'uas-page', 'Phân trang lịch sử UAS7')}`;
    attachListPagination(box, 'uas-page', delta => {cache.historyPage += delta;}, paintUasHistory);
  }

  const render = (moveFocus = true) => {
    const today = clinicDateKey();
    const isEligible = String(eligibility.eligible) === 'true' && Boolean(eligibility.medical_record_id);
    const todayEntry = history.find(row => String(row.score_date).slice(0, 10) === today);

    const openEntry = (opener, presetDate) => {
      if (!isEligible) return;
      if (presetDate) entryDraft = {...(entryDraft || {iss:'', hss:'', note:''}), date:presetDate};
      openDialog({title:presetDate && presetDate !== today ? 'Ghi điểm ngày ' + displayDate(presetDate) : 'Ghi điểm hôm nay', kicker:'Nhật ký UAS7',
        description:'Chọn mức độ ngứa và số nốt sẩn phù trong 24 giờ qua.', opener, initialFocus:'#uas-date',
        bodyHtml:`<div id="uas-err" class="inline-notice notice-danger" role="alert" hidden></div><form id="uas-form" class="form-stack" novalidate>
            <div class="field">
              <label for="uas-date">Ngày ghi điểm <span class="req-mark">*</span></label>
              <input id="uas-date" type="date" data-quick-date="history" data-quick-date-anchor="max" max="${escapeHtml(today)}" value="${escapeHtml(today)}" required />
              <span class="field-help">Chọn hôm nay hoặc một ngày trước đó. Mỗi ngày chỉ ghi một lần.</span>
            </div>
            <div class="ps-levels">
              <div class="field">
                <label for="uas-iss">Điểm ngứa (ISS7 · 0–3) <span class="req-mark">*</span></label>
                <select id="uas-iss" required>
                  <option value="">Chọn điểm ngứa</option>
                  <option value="0">0 · Không ngứa</option>
                  <option value="1">1 · Nhẹ, không khó chịu</option>
                  <option value="2">2 · Trung bình, khó chịu nhưng không ảnh hưởng sinh hoạt</option>
                  <option value="3">3 · Nhiều, ảnh hưởng sinh hoạt hoặc giấc ngủ</option>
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
          </form>`,
        onMount:(dialog, {close}) => {
          const form = dialog.querySelector('#uas-form'), date = form.querySelector('#uas-date'), iss = form.querySelector('#uas-iss'),
            hss = form.querySelector('#uas-hss'), note = form.querySelector('#uas-note'), error = dialog.querySelector('#uas-err'), btn = form.querySelector('#btn-uas-save');
          if (entryDraft) {date.value = entryDraft.date || today; iss.value = entryDraft.iss; hss.value = entryDraft.hss; if (note) note.value = entryDraft.note;}
          mountQuickInputs(form, '#uas-date,#uas-iss,#uas-hss');
          const update = () => {
            entryDraft = {date:date.value, iss:iss.value, hss:hss.value, note:note?.value || ''};
            form.querySelector('#ps-daily-total').textContent = iss.value !== '' && hss.value !== '' ? (Number(iss.value) + Number(hss.value)) + ' / 6' : '— / 6';
          };
          update(); form.oninput = update; form.onchange = update;
          form.querySelector('#btn-uas-cancel').onclick = () => {entryDraft = null; close();};
          form.onsubmit = async event => {
            event.preventDefault(); if (btn.disabled) return;
            const fail = (message, field) => {error.textContent = message; error.hidden = false; field?.focus();};
            error.hidden = true;
            if (!date.value || date.value > today) return fail('Chọn ngày hợp lệ, không thể ghi điểm trong tương lai.', date);
            if (iss.value === '' || hss.value === '') return fail('Chọn cả điểm ngứa và điểm sẩn phù trước khi lưu.', iss.value === '' ? iss : hss);
            btn.disabled = true; btn.textContent = 'Đang lưu…';
            const res = await apiRequest('/api/uas7-scores', {method:'POST', body:{medical_record_id:Number(eligibility.medical_record_id), score_date:date.value, iss7:iss.value, hss7:hss.value, note:note?.value.trim() || undefined}});
            if (owner !== appState.user || !opener.isConnected) return;
            if (!res.ok) {
              if (form.isConnected) {btn.disabled = false; btn.textContent = 'Lưu ghi nhận'; fail(Number(res.code) === 1010 ? 'Ngày này đã được ghi điểm trước đó (Mã 1010).' : res.message);}
              return;
            }
            entryDraft = null; cache.tab = 'week'; cache.startDate = calendarMonday(date.value); showToast('Đã lưu điểm UAS7 thành công', 'success');
            if (form.isConnected) close();
            await load(false);
          };
        },
      });
    };
    const week = buildUas7WeekModel(cache.startDate, weekApi);
    const thisWeek = calendarMonday(today);
    const atLatest = addDaysIso(week.startDate, 7) > today;
    const severity = week.isCompleteWeek ? (weekApi?.severity_label || severityOf(week.weekScore)) : '';
    const kpis = [
      ['Hôm nay', todayEntry ? `${escapeHtml(todayEntry.daily_score)}<small>/ 6</small>` : '<span class="uas-kpi-none">Chưa ghi</span>',
        todayEntry ? `Ngứa ${escapeHtml(todayEntry.iss7)} · Sẩn phù ${escapeHtml(todayEntry.hss7)}` : isEligible ? 'Ghi điểm trước khi đi ngủ để đủ 24 giờ.' : 'Chưa có hồ sơ cho phép ghi điểm.'],
      ['Tuần đang xem', week.completedDays ? `${week.weekScore}<small>${week.isCompleteWeek ? '/ 42' : 'điểm'}</small>` : '<span class="uas-kpi-none">—</span>',
        `Đã ghi ${week.completedDays}/7 ngày`],
      ['Mức độ hoạt động bệnh', severity ? escapeHtml(severity) : '<span class="uas-kpi-none">Chưa đánh giá</span>',
        severity ? 'Theo tổng điểm UAS7 của tuần.' : 'Cần đủ 7 ngày trong tuần để đánh giá.'],
    ];

    root.innerHTML = `
      <section class="uas-view">
      <div class="page-header">
        <div class="page-header-left">
          <span class="ps-kicker">Theo dõi triệu chứng</span><h1 class="page-title">Nhật ký UAS7</h1>
          <p class="page-subtitle">${isEligible
            ? `Ghi điểm mỗi ngày theo hồ sơ đang khám ${escapeHtml(formatRecordCode(eligibility.medical_record_id))}.`
            : 'Bạn có thể xem lịch sử. Ghi điểm mới cần một hồ sơ bệnh án mạn đang khám.'}</p>
        </div>
        <div class="page-actions">
          ${isEligible
            ? `<button type="button" id="btn-uas-log-today" class="btn ${todayEntry ? 'btn-outline' : 'btn-primary'}">${todayEntry ? 'Ghi điểm ngày khác' : 'Ghi điểm hôm nay'}</button>`
            : '<span class="badge badge-cancelled">Chưa thể ghi điểm mới</span>'}
        </div>
      </div>

      <div class="uas-kpis">${kpis.map(([label, value, sub]) => `<div class="card uas-kpi"><span>${label}</span><strong>${value}</strong><small>${sub}</small></div>`).join('')}</div>

      <div class="uas-tabs">
        <div class="dot-seg" role="tablist" aria-label="Chế độ xem UAS7">
          <button type="button" role="tab" aria-selected="${cache.tab === 'week'}" aria-pressed="${cache.tab === 'week'}" data-uas-tab="week">Theo tuần</button>
          <button type="button" role="tab" aria-selected="${cache.tab === 'history'}" aria-pressed="${cache.tab === 'history'}" data-uas-tab="history">Lịch sử <span>${history.length}</span></button>
        </div>
      </div>
      <div class="mobile-tab-select">
        <label for="mob-uas-tab" class="field-label">Chế độ xem UAS7</label>
        <select id="mob-uas-tab">
          <option value="week" ${cache.tab === 'week' ? 'selected' : ''}>Theo tuần</option>
          <option value="history" ${cache.tab === 'history' ? 'selected' : ''}>Lịch sử (${history.length})</option>
        </select>
      </div>

      ${cache.tab === 'week' ? `
        <section class="card uas-week" aria-labelledby="uas-week-title">
          <div class="uas-week-head">
            <div><h2 class="card-title" id="uas-week-title">Diễn biến trong tuần</h2>
              <p class="muted">${escapeHtml(displayDate(week.startDate))} – ${escapeHtml(displayDate(week.endDate))}</p></div>
            <div class="uas-nav" role="group" aria-label="Chọn tuần">
              <button type="button" class="btn btn-outline btn-sm" data-uas-shift="-7" aria-label="Tuần trước">‹</button>
              <label class="sr-only" for="uas-week-start">Ngày đầu tuần</label>
              <input id="uas-week-start" type="date" max="${escapeHtml(today)}" value="${escapeHtml(week.startDate)}" />
              <button type="button" class="btn btn-outline btn-sm" data-uas-shift="7" aria-label="Tuần sau"${atLatest ? ' disabled' : ''}>›</button>
              <button type="button" class="btn btn-ghost btn-sm" id="uas-this-week"${week.startDate === thisWeek ? ' hidden' : ''}>Tuần này</button>
            </div>
          </div>
          <ul class="uas-legend" aria-label="Chú thích">
            <li><i class="uas-seg-iss"></i>Ngứa (ISS)</li><li><i class="uas-seg-hss"></i>Sẩn phù (HSS)</li><li class="muted">Tối đa 6 điểm mỗi ngày</li>
          </ul>
          <div id="uas-week-results">${weekError
            ? `<div class="inline-notice notice-danger" role="alert">${escapeHtml(weekError)}</div><button id="uas-week-retry" type="button" class="btn btn-outline btn-sm">Thử lại</button>`
            : renderWeek(week, {eligible:isEligible, today})}</div>
        </section>`
      : `
        <section class="card uas-history" aria-labelledby="uas-history-title">
          <div class="uas-history-head"><h2 class="card-title" id="uas-history-title">Lịch sử ghi điểm</h2></div>
          <div class="uas-history-filters" role="search" aria-label="Lọc lịch sử UAS7">
            ${dateRangeMarkup('uas-history', cache.historyRange, 'Ngày ghi điểm')}
            ${patientSortMarkup('uas-history', cache.historySort || 'default', {dateLabel:'Ngày ghi điểm',entryLabel:'Mục mới nhập nhất'})}
          </div>
          <div id="uas-history-results" aria-live="polite"></div>
        </section>`}
      </section>`;

    if (moveFocus) focusHeadingOrMain();
    if (cache.tab === 'history') {
      mountLocalListSearch(root, {prefix:'uas-history', updateRange:range => {cache.historyRange = range; cache.historyPage = 1;}, render:paintUasHistory});
      const sort = root.querySelector('#uas-history-sort');
      sort.addEventListener('change', () => {
        cache.historySort = sort.value;
        cache.historyPage = 1;
        if (!dateRangeError(cache.historyRange)) paintUasHistory();
      });
      root.querySelector('#uas-history-reset').onclick = () => {
        sort.value = cache.historySort = 'default';
        root.querySelector('#uas-history-clear').click();
      };
      paintUasHistory();
    }
    root.querySelector('#btn-uas-log-today')?.addEventListener('click', event => openEntry(event.currentTarget, todayEntry ? '' : today));
    root.querySelectorAll('[data-uas-fill]').forEach(btn => btn.addEventListener('click', () => openEntry(btn, btn.dataset.uasFill)));
    root.querySelectorAll('[data-uas-tab]').forEach(btn => btn.addEventListener('click', () => {
      if (cache.tab === btn.dataset.uasTab) return;
      cache.tab = btn.dataset.uasTab; render(false); root.querySelector(`[data-uas-tab="${cache.tab}"]`)?.focus();
    }));
    root.querySelector('#mob-uas-tab')?.addEventListener('change', e => {cache.tab = e.target.value; render();});
    const box = root.querySelector('#uas-week-results');
    const goWeek = start => {
      if (!start || start > today) return;
      void weekSearch.schedule({box, start}, {immediate:true});
    };
    root.querySelector('#uas-week-retry')?.addEventListener('click', () => goWeek(cache.startDate));
    root.querySelectorAll('[data-uas-shift]').forEach(btn => btn.addEventListener('click', () => {
      const next = addDaysIso(week.startDate, Number(btn.dataset.uasShift));
      goWeek(next > today ? thisWeek : next);
    }));
    root.querySelector('#uas-this-week')?.addEventListener('click', () => goWeek(thisWeek));
    const startField = root.querySelector('#uas-week-start');
    if (startField) {
      bindSearchInput(startField, val => {
        if (!val || val > today || !startField.validity.valid) {
          weekSearch.cancel(); box.removeAttribute('aria-busy');
          box.innerHTML = '<div class="inline-notice notice-danger" role="alert">Chọn ngày đầu tuần hợp lệ, không sau hôm nay.</div>';
          startField.setAttribute('aria-invalid', 'true');
          return;
        }
        startField.removeAttribute('aria-invalid');
        void weekSearch.schedule({box, start:val});
      });
    }
  };

  await load();
}

// =========================================================================
// 5. Patient Lesion Tracking: Episode -> Location -> Photo Timeline (A8)
// =========================================================================
export { renderPatientLesionsView } from './patient-lesions.js';
