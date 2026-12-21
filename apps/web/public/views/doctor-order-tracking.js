// Shared workspace for "Theo dõi toa thuốc" and "Theo dõi xét nghiệm" (doctor, nurse and patient):
// Filters open from a magnifier; the split list and detail stay mounted.
// Patients see only their own orders, so patient names give way to order numbers and wording speaks to them.
import {bindPageJump, paginationControls} from '../page-jump.js';
import {bindDateRange, clinicDay, dateRangeMarkup} from '../date-range.js';
import {bindSearchInput, createLiveSearch, searchSpinner} from '../live-search.js';
import {apiRequest, escapeHtml, formatRecordCode} from '../api.js';
import {appState, clearDirtyGuard, focusHeadingOrMain, navigate} from '../router.js';
import {icon} from '../ui-kit.js';
import {openLabResultEntry} from './lab-result-entry.js';
import {careRecordState,prescriptionState} from './prescription-status.js';

const e = escapeHtml;
const present = value => value != null && String(value).trim() !== '';
const size = 8;
const day = value => {const d = clinicDay(value); return d ? d.split('-').reverse().join('/') : '';};
const stamp = value => {
  if (!present(value)) return '';
  const date = new Date(value);
  if (Number.isNaN(+date)) return day(value);
  return new Intl.DateTimeFormat('vi-VN', {timeZone:'Asia/Ho_Chi_Minh', day:'2-digit', month:'2-digit', year:'numeric',
    hour:'2-digit', minute:'2-digit'}).format(date).replace(',', '');
};
const kindLabel = {CAP:'Bệnh án cấp', MAN:'Bệnh án mạn', TUY_CHINH:'Bệnh án tùy chỉnh'};

const config = {
  prescriptions: {
    path:'/care/prescriptions', label:'Theo dõi toa thuốc', tab:'prescriptions', unit:'toa thuốc',
    subtitle:'Toa đã kê cho bệnh nhân tại cơ sở: thuốc, liều dùng, thời gian dùng và lưu ý tái khám.',
    search:'Tên thuốc, mã toa hoặc bác sĩ kê', listTitle:'Toa thuốc', dateLabel:'Ngày kê',
    statuses:[['all','Tất cả'], ['active','Toa đang điều trị'], ['done','Toa đã hoàn thành']],
  },
  labs: {
    path:'/care/labs', label:'Theo dõi xét nghiệm', tab:'labs', unit:'phiếu chỉ định',
    subtitle:'Phiếu chỉ định xét nghiệm, tiến độ trả kết quả và giá trị từng mục.',
    search:'Tên xét nghiệm, mã chỉ định hoặc bác sĩ chỉ định', listTitle:'Phiếu chỉ định', dateLabel:'Ngày chỉ định',
    statuses:[['all','Tất cả'], ['pending','Chờ kết quả'], ['partial','Có một phần'], ['ready','Đã đủ kết quả']],
  },
};
const patientCopy = {
  prescriptions: {subtitle:'Thuốc bác sĩ đã kê cho bạn: liều dùng, thời gian dùng và lưu ý trước khi tái khám.',
    search:'Tên thuốc hoặc mã toa'},
  labs: {subtitle:'Xét nghiệm bác sĩ đã chỉ định cho bạn và kết quả từng mục khi có.',
    search:'Tên xét nghiệm hoặc mã chỉ định'},
};
let forPatient = false;
const labTone = {pending:['warn','Chờ kết quả'], partial:['info','Có một phần'], ready:['ok','Đã đủ kết quả']};
const pill = ([tone, label]) => `<span class="badge badge-${tone}">${e(label)}</span>`;
const rxRecordPill = row => {
  const state=careRecordState(row.record_status);
  return pill([state.tone, 'Hồ sơ: '+state.label]);
};

// Older servers return one row per lab item; show each as a one-item order.
function labOrder(row) {
  if (Array.isArray(row.items) && row.progress) return row;
  const ready = row.result_status === 'CO_KET_QUA' || present(row.result_value);
  const value = present(row.result_value) ? `${row.result_value}${present(row.unit) ? ' ' + row.unit : ''}` : '';
  return {...row, id:row.id, lab_request_id:row.lab_request_id ?? row.id, progress:ready ? 'ready' : 'pending',
    item_count:1, ready_count:ready ? 1 : 0, can_enter:false, legacy:true,
    items:[{id:row.id, test_name:row.test_name || 'Xét nghiệm', status:ready ? 'CO_KET_QUA' : 'CHO_KET_QUA', note:row.note,
      results:value ? [{label:'Kết quả', value}] : [], reference_range:row.reference_range}]};
}

function patientLine(row) {
  return [forPatient ? '' : row.patient_name, row.medical_record_id != null ? formatRecordCode(row.medical_record_id) : '',
    kindLabel[row.record_kind] || '', row.visit_number ? `Lần khám ${row.visit_number}` : '']
    .filter(Boolean).map(e).join(' · ');
}

function rxRow(row) {
  const meds = (Array.isArray(row.items) ? row.items : []).map(item => item.medicine_name).filter(present);
  const shown = meds.slice(0, 2).map(e).join(', ');
  return `<span class="dot-row-top"><strong>${forPatient ? `Toa #${e(row.prescription_id)}` : e(row.patient_name || 'Bệnh nhân')}</strong>${rxRecordPill(row)}</span>
    <span class="dot-row-sub">${forPatient ? '' : `Toa #${e(row.prescription_id)} · `}${e(formatRecordCode(row.medical_record_id))}${day(row.prescribed_on || row.tracking_date) ? ' · Kê ' + day(row.prescribed_on || row.tracking_date) : ''}</span>
    <span class="dot-row-meds">${icon('record')}<span>${meds.length ? shown + (meds.length > 2 ? ` <em>+${meds.length - 2} thuốc</em>` : '') : 'Chưa có thuốc'}</span></span>
    <span class="dot-row-foot">${present(row.doctor_name) ? e(row.doctor_name) : ''}${row.mine ? '<span class="dot-mine">Của tôi</span>' : ''}${row.stop_before_revisit ? '<span class="dot-flag">Ngừng thuốc trước tái khám</span>' : ''}</span>`;
}

function labRow(row) {
  const names = row.items.map(item => item.test_name);
  const ratio = row.item_count ? Math.round(row.ready_count / row.item_count * 100) : 0;
  const code = `${row.legacy ? 'Mục' : 'Chỉ định'} #${e(row.legacy ? row.id : row.lab_request_id)}`;
  return `<span class="dot-row-top"><strong>${forPatient ? code : e(row.patient_name || 'Bệnh nhân')}</strong>${pill(labTone[row.progress])}</span>
    <span class="dot-row-sub">${forPatient ? '' : code + ' · '}${e(formatRecordCode(row.medical_record_id))}${day(row.ordered_on) ? ' · ' + day(row.ordered_on) : ''}${row.priority === 'KHAN' ? ' <span class="dot-urgent">Khẩn</span>' : ''}</span>
    <span class="dot-row-tests">${names.slice(0, 3).map(name => `<span>${e(name)}</span>`).join('')}${names.length > 3 ? `<span>+${names.length - 3}</span>` : ''}</span>
    <span class="dot-progress" aria-label="${row.ready_count}/${row.item_count} mục có kết quả"><span class="dot-bar"><span style="width:${ratio}%"></span></span><span>${row.ready_count}/${row.item_count} có kết quả</span>${row.mine ? '<span class="dot-mine">Của tôi</span>' : ''}</span>`;
}

function meta(entries) {
  const items = entries.filter(([, value]) => present(value));
  return items.length ? `<dl class="dot-meta">${items.map(([label, value, wide]) =>
    `<div${wide ? ' class="is-wide"' : ''}><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl>` : '';
}

function rxDetail(row) {
  const meds = Array.isArray(row.items) ? row.items : [];
  return `<header class="dot-detail-head"><div><p class="dot-kicker">Toa thuốc</p>
      <h2 class="dot-title">Toa #${e(row.prescription_id)}</h2><p class="dot-patient">${patientLine(row)}</p></div>
      <div class="dot-head-actions">${rxRecordPill(row)}
      ${present(row.medical_record_id) ? `<button type="button" id="ot-open-chart" class="btn btn-outline btn-sm">${forPatient ? 'Mở hồ sơ khám' : 'Mở bệnh án'}</button>` : ''}</div></header>
    <div class="dot-detail-body ot-order">
      ${meta([['Trạng thái hồ sơ', careRecordState(row.record_status).label],
        ['Trạng thái toa thuốc', prescriptionState(row.prescription_status).label],
        ['Ngày kê', day(row.prescribed_on || row.tracking_date)], ['Bác sĩ kê', row.doctor_name],
        ['Ngày khám', day(row.visit_on)], ['Hẹn tái khám', day(row.revisit_on)]])}
      ${row.stop_before_revisit ? `<div class="dot-callout" role="note"><strong>Ngừng thuốc trước tái khám</strong><p>${e(row.stop_medicines || 'Theo chỉ dẫn của bác sĩ.')}</p></div>` : ''}
      <section class="dot-section" aria-labelledby="dot-meds-title"><h3 id="dot-meds-title">Thuốc trong toa <span>${meds.length}</span></h3>
      ${meds.length ? `<div class="ot-table-wrap"><table class="ot-table dot-table"><caption class="sr-only">Thuốc trong toa ${e(row.prescription_id)}</caption>
        <thead><tr><th scope="col">#</th><th scope="col">Thuốc</th><th scope="col">Liều dùng &amp; cách dùng</th><th scope="col">Thời gian dùng</th></tr></thead>
        <tbody>${meds.map((item, index) => `<tr><td class="dot-num">${index + 1}</td>
          <th scope="row">${e(item.medicine_name || 'Chưa ghi nhận')}${[item.active_ingredient, item.drug_group].some(present) ? `<small>${[item.active_ingredient, item.drug_group].filter(present).map(e).join(' · ')}</small>` : ''}</th>
          <td>${e(item.dosage ?? '—')}${[item.frequency, item.instruction].filter(present).map(text => `<small>${e(text)}</small>`).join('')}</td>
          <td>${e(item.duration ?? '—')}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="muted">Toa này chưa có chi tiết thuốc.</p>'}</section>
      ${present(row.note) ? `<section class="dot-section"><h3>${forPatient ? 'Ghi chú của bác sĩ' : 'Ghi chú điều trị'}</h3><p class="ot-note">${e(row.note)}</p></section>` : ''}
      ${present(row.advice) ? `<section class="dot-section"><h3>${forPatient ? 'Lời dặn của bác sĩ' : 'Dặn dò bệnh nhân'}</h3><p class="ot-note">${e(row.advice)}</p></section>` : ''}
    </div>`;
}

function labDetail(row) {
  const ratio = row.item_count ? Math.round(row.ready_count / row.item_count * 100) : 0;
  return `<header class="dot-detail-head"><div><p class="dot-kicker">Phiếu chỉ định xét nghiệm</p>
      <h2 class="dot-title">${row.legacy ? 'Mục' : 'Chỉ định'} #${e(row.legacy ? row.id : row.lab_request_id)}${row.priority === 'KHAN' ? ' <span class="dot-urgent">Khẩn</span>' : ''}</h2>
      <p class="dot-patient">${patientLine(row)}</p></div>
      <div class="dot-head-actions">${pill(labTone[row.progress])}
      ${present(row.medical_record_id) ? `<button type="button" id="ot-open-chart" class="btn btn-outline btn-sm">${forPatient ? 'Mở hồ sơ khám' : 'Mở bệnh án'}</button>` : ''}</div></header>
    <div class="dot-detail-body ot-order">
      ${meta([['Thời điểm chỉ định', stamp(row.ordered_at) || day(row.ordered_on)], ['Bác sĩ chỉ định', row.doctor_name],
        ['Lý do chỉ định', row.reason, true], ['Ghi chú chỉ định', row.legacy ? '' : row.note, true]])}
      <div class="dot-progress is-large"><span class="dot-bar"><span style="width:${ratio}%"></span></span><span><strong>${row.ready_count}/${row.item_count}</strong> mục đã có kết quả</span></div>
      <section class="dot-section" aria-labelledby="dot-tests-title"><h3 id="dot-tests-title">Mục xét nghiệm <span>${row.items.length}</span></h3>
      <ol class="dot-tests">${row.items.map(item => {
        const ready = item.status === 'CO_KET_QUA';
        return `<li class="dot-test${ready ? ' is-ready' : ''}"><div class="dot-test-head"><div><strong>${e(item.test_name)}</strong>
          ${present(item.group) ? `<span class="dot-group">${e(item.group)}</span>` : ''}</div>
          ${pill(ready ? ['ok','Đã có kết quả'] : ['warn','Chờ kết quả'])}</div>
          ${item.results?.length ? `<dl class="dot-results">${item.results.map(res => `<div><dt>${e(res.label)}</dt><dd>${e(res.value)}</dd></div>`).join('')}
            ${present(item.reference_range) ? `<div><dt>Khoảng tham chiếu</dt><dd>${e(item.reference_range)}</dd></div>` : ''}</dl>`
            : ready ? '<p class="muted dot-test-note">Đã có kết quả nhưng chưa có giá trị hiển thị.</p>'
            : `<p class="muted dot-test-note">Chưa có kết quả được trả về cho mục xét nghiệm này.</p>`}
          <div class="dot-test-foot">${ready && present(item.result_at) ? `<span>Trả kết quả ${e(stamp(item.result_at))}</span>` : '<span></span>'}
          ${!ready && row.can_enter ? `<button type="button" class="btn btn-primary btn-sm" data-enter-result="${e(item.id)}">Nhập kết quả</button>` : ''}</div>
          ${present(item.note) ? `<p class="ot-note"><strong>Ghi chú:</strong> ${e(item.note)}</p>` : ''}
        </li>`;
      }).join('')}</ol></section>
    </div>`;
}

export async function renderDoctorOrderTracking(root, kind) {
  clearDirtyGuard();
  forPatient = appState.user?.role === 'patient';
  const cfg = forPatient ? {...config[kind], ...patientCopy[kind]} : config[kind], rx = kind === 'prescriptions', user = appState.user;
  const cache = appState.viewCache.doctorOrderTracking[kind] ??= {};
  // Nurses and patients read the same feed; only doctors prescribe or order, so "mine" means nothing for them.
  const prescriber = appState.user?.role === 'doctor';
  if (!prescriber) cache.mine = false;
  let range = cache.range || {}, dateError = '', page = cache.page || 1, selected = cache.selected || '', status = cache.status || 'all';
  if (!cfg.statuses.some(([value]) => value === status)) status = 'all';
  let rows = [], counts = {};
  const filterLabel = 'Tìm và lọc ' + cfg.unit;

  root.innerHTML = `<div class="page-header ot-header"><div class="page-header-left">
      <h1 class="page-title">${cfg.label}</h1><p class="page-subtitle">${cfg.subtitle}</p></div>
      <div class="page-actions"><button type="button" class="btn btn-outline btn-sm ot-filter-button"
        id="ot-order-open" aria-label="${e(filterLabel)}" title="${e(filterLabel)}" aria-haspopup="dialog"
        aria-expanded="false" aria-controls="ot-order-dialog">${icon('search')}<span id="ot-active-dot" class="ot-active-dot" hidden aria-hidden="true"></span></button></div>
    </div>
    <dialog class="md-dialog ot-filter-dialog ot-shared-filter-dialog" id="ot-order-dialog" aria-labelledby="ot-order-title">
      <div class="md-dialog-head"><h2 id="ot-order-title">${e(filterLabel)}</h2><button type="button" class="btn btn-outline btn-sm"
        data-ot-close aria-label="Đóng bộ lọc">×</button></div>
      <form id="ot-inline-search" role="search" class="dot-search" aria-label="Tìm ${e(cfg.unit)}">
        <label for="ot-detail-query" class="sr-only">${e(cfg.search)}</label>${icon('search')}
        <input type="search" id="ot-detail-query" maxlength="100" autocomplete="off" aria-controls="ot-payload"
          placeholder="${e(cfg.search)}" value="${e(cache.keyword || '')}" autofocus>
        <button type="button" class="dot-search-clear" id="ot-query-clear" aria-label="Xóa từ khóa" hidden>×</button>
      </form>
      <div class="dot-seg" id="ot-status" role="group" aria-label="${rx?'Lọc theo trạng thái toa thuốc':'Lọc theo trạng thái kết quả'}">
        ${cfg.statuses.map(([value, label]) => `<button type="button" data-status="${value}" aria-pressed="${value === status}">${e(label)} <span data-count="${value}"></span></button>`).join('')}
      </div>
      <div class="dot-filters">
        ${dateRangeMarkup('ot-date', range, cfg.dateLabel)}
        ${prescriber ? `<label class="dot-check"><input type="checkbox" id="ot-mine"${cache.mine ? ' checked' : ''}> ${rx ? 'Chỉ toa tôi kê' : 'Chỉ chỉ định của tôi'}</label>` : ''}
        <label class="dot-sort"><span>Sắp xếp</span><select id="ot-sort"><option value="newest">Mới nhất trước</option><option value="oldest">Cũ nhất trước</option></select></label>
      </div>
      <div class="ot-dialog-feedback live-search-progress" role="status">
        <span class="initial-orbit" id="ot-dialog-progress" aria-hidden="true" hidden></span>
        <span id="ot-dialog-feedback"></span>
      </div>
      <div class="ot-panel-actions">
        <button type="button" class="btn btn-outline btn-sm" id="ot-clear-quick" hidden>Đặt lại bộ lọc</button>
        <button type="button" class="btn btn-primary btn-sm" data-ot-close>Xem danh sách</button>
      </div>
    </dialog>
    <div class="ot-split dot-split">
      <section class="card ot-feed" aria-labelledby="ot-feed-title">
        <div class="ot-panel-heading"><h2 class="card-title" id="ot-feed-title">${cfg.listTitle}</h2><span class="muted" id="ot-count"></span></div>
        <div id="ot-payload" aria-live="polite"></div>
      </section>
      <section class="card ot-detail-panel dot-detail" id="ot-detail" aria-label="Chi tiết ${e(cfg.unit)}" aria-live="polite"></section>
    </div>
    <p class="sr-only" id="ot-feedback" role="status"></p>`;

  const byId = id => root.querySelector('#' + id);
  const box = byId('ot-payload'), detail = byId('ot-detail'), input = byId('ot-detail-query'), sort = byId('ot-sort'),
    mine = byId('ot-mine'), quick = byId('ot-clear-quick'), summary = byId('ot-count'), feedback = byId('ot-feedback'),
    clearQuery = byId('ot-query-clear'), dialog = byId('ot-order-dialog'), opener = byId('ot-order-open'),
    activeDot = byId('ot-active-dot'), dialogFeedback = byId('ot-dialog-feedback'), dialogProgress = byId('ot-dialog-progress');
  sort.value = cache.sort || 'newest';
  const validView = () => box.isConnected && appState.user === user && window.location.pathname === cfg.path;
  const read = () => ({keyword:input.value.trim(), status, sort:sort.value, mine:Boolean(mine?.checked), range:{...range}, error:dateError});
  const active = q => q.keyword || q.status !== 'all' || q.sort !== 'newest' || q.mine || q.range.from || q.range.to || q.error;
  const keyOf = row => String(rx ? row.prescription_id : row.id);

  function showFeedback(message, loading = false) {
    feedback.textContent = message;
    dialogFeedback.textContent = message;
    dialogProgress.hidden = !loading;
  }

  function drawCounts() {
    for (const [value] of cfg.statuses) {
      const span = root.querySelector(`[data-count="${value}"]`);
      if (span) span.textContent = Number.isFinite(counts[value]) ? String(counts[value]) : '';
    }
  }

  function drawDetail(row, message) {
    if (!row) {
      detail.innerHTML = `<div class="ot-detail-empty dot-empty">${icon(rx ? 'record' : 'chart')}<h2 class="card-title">Chi tiết ${e(cfg.unit)}</h2>
        <p class="muted">${e(message || (rx ? 'Chọn một toa thuốc để xem danh sách thuốc và hướng dẫn.' : 'Chọn một phiếu chỉ định để xem từng mục và kết quả.'))}</p></div>`;
      return;
    }
    detail.innerHTML = rx ? rxDetail(row) : labDetail(row);
    byId('ot-open-chart')?.addEventListener('click', () => {
      const recordId = String(row.medical_record_id);
      const itemId = String((rx ? row.prescription_id : row.lab_request_id) ?? '');
      void navigate(`/records/${encodeURIComponent(recordId)}?tab=${cfg.tab}`, {
        origin:{type:'order-tracking', path:cfg.path, label:'Quay lại ' + cfg.label.toLocaleLowerCase('vi'),
          related:{recordId, tab:cfg.tab, itemId}},
      });
    });
    for (const button of detail.querySelectorAll('[data-enter-result]')) {
      button.addEventListener('click', () => openLabResultEntry(button, row.medical_record_id, button.dataset.enterResult,
        async () => { await schedule(page, true); }));
    }
  }

  function select(key) {
    selected = cache.selected = key;
    for (const button of box.querySelectorAll('[data-ot-select]')) button.setAttribute('aria-pressed', String(button.dataset.otSelect === key));
    drawDetail(rows.find(row => keyOf(row) === key));
  }

  function moveSelection(step) {
    const index = rows.findIndex(row => keyOf(row) === selected);
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + step))];
    if (!next) return;
    select(keyOf(next));
    box.querySelector(`[data-ot-select="${CSS.escape(keyOf(next))}"]`)?.focus();
  }

  const live = createLiveSearch({
    pending() {
      box.setAttribute('aria-busy', 'true');
      const heading = rx ? 'Đang tìm toa thuốc…' : 'Đang tìm phiếu chỉ định…';
      box.innerHTML = searchSpinner(heading);
      drawDetail(null, heading);
      counts = {};
      drawCounts();
      summary.textContent = '';
      showFeedback(heading, true);
    },
    async run({p, q, focusPager}, {signal, isCurrent}) {
      if (!validView() || !isCurrent()) return;
      if (q.error) {
        box.setAttribute('aria-busy', 'false');
        showFeedback(q.error);
        box.innerHTML = `<p class="inline-notice notice-danger" role="alert">${e(q.error)}</p>`;
        drawDetail(null, 'Hãy kiểm tra lại khoảng ngày lọc.');
        return;
      }
      const params = new URLSearchParams({kind, page:String(p), limit:String(size), sort:q.sort});
      if (!rx) params.set('group', 'request');
      if (q.keyword) params.set('keyword', q.keyword);
      if (q.status !== 'all') params.set('status', q.status);
      if (q.mine) params.set('mine', '1');
      if (q.range.from) params.set('date_from', q.range.from);
      if (q.range.to) params.set('date_to', q.range.to);
      const res = await apiRequest('/api/medical_records/care-orders?' + params,
        {signal:AbortSignal.any([signal, AbortSignal.timeout(10000)])}).catch(() => ({ok:false}));
      if (!validView() || !isCurrent()) return;
      box.setAttribute('aria-busy', 'false');
      const total = Number(res.data?.total);
      if (!res.ok || !Array.isArray(res.data?.items) || !Number.isSafeInteger(total) || total < 0 || Number(res.data.page) !== p) {
        const message = res.code === 9992 || res.code === 1003 || (res.ok && !Array.isArray(res.data?.items))
          ? 'Máy chủ chưa hỗ trợ danh sách chi tiết này. Vui lòng cập nhật hoặc thử lại.' : 'Không tải được danh sách. Vui lòng thử lại.';
        showFeedback(message);
        box.innerHTML = `<p class="inline-notice notice-danger" role="alert">${e(message)}</p><button type="button" class="btn btn-outline btn-sm">Thử lại</button>`;
        drawDetail(null, 'Hãy tải lại danh sách để xem chi tiết.');
        box.querySelector('button').onclick = () => schedule(p, true);
        return;
      }
      const last = Math.max(1, Math.ceil(total / size));
      if (p > last) { schedule(last, true, focusPager); return; }
      page = cache.page = p;
      counts = res.statusCounts && typeof res.statusCounts === 'object' ? res.statusCounts : {};
      drawCounts();
      rows = rx ? res.data.items : res.data.items.map(labOrder);
      summary.textContent = total === 0 ? '0 ' + cfg.unit : `${(page - 1) * size + 1}–${Math.min(total, page * size)} / ${total}`;
      showFeedback(`${total} ${cfg.unit} phù hợp.`);
      box.innerHTML = (rows.length ? `<ul class="ot-order-choices dot-list" role="list">${rows.map(row => `<li>
          <button type="button" class="ot-order-choice dot-row" data-ot-select="${e(keyOf(row))}" aria-pressed="false" aria-controls="ot-detail">
          ${rx ? rxRow(row) : labRow(row)}</button></li>`).join('')}</ul>`
        : `<div class="empty-state dot-list-empty"><p>${active(q) ? 'Không có kết quả phù hợp với bộ lọc.' : rx ? 'Chưa có toa thuốc để theo dõi.' : 'Chưa có chỉ định xét nghiệm để theo dõi.'}</p>
          ${active(q) ? '<button type="button" class="btn btn-outline btn-sm" data-reset>Đặt lại bộ lọc</button>' : ''}</div>`)
        + (last > 1 ? `<nav class="pagination ot-pager" aria-label="Phân trang ${e(cfg.unit)}"><span>Trang ${page}/${last}</span>${paginationControls('ot-feed', page, last)}</nav>` : '');
      bindPageJump(box, 'ot-feed', target => schedule(target, true, true));
      byId('ot-feed-prev')?.addEventListener('click', () => schedule(page - 1, true, true));
      byId('ot-feed-next')?.addEventListener('click', () => schedule(page + 1, true, true));
      box.querySelector('[data-reset]')?.addEventListener('click', reset);
      for (const button of box.querySelectorAll('[data-ot-select]')) {
        button.addEventListener('click', () => select(button.dataset.otSelect));
        button.addEventListener('keydown', event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); moveSelection(event.key === 'ArrowDown' ? 1 : -1); }
        });
      }
      const keep = rows.find(row => keyOf(row) === selected) || rows[0];
      if (keep) select(keyOf(keep));
      else { selected = cache.selected = ''; drawDetail(null, 'Chưa có mục nào trong kết quả hiện tại.'); }
      if (focusPager && !dialog.open) (box.querySelector('input:not(:disabled)') || opener).focus({preventScroll:true});
    },
  });

  function schedule(p = 1, immediate = false, focusPager = false) {
    const q = read();
    const hasFilters = Boolean(active(q));
    quick.hidden = !hasFilters;
    activeDot.hidden = !hasFilters;
    opener.setAttribute('aria-label', hasFilters ? filterLabel + ' (đang áp dụng bộ lọc)' : filterLabel);
    clearQuery.hidden = !q.keyword;
    for (const button of root.querySelectorAll('#ot-status [data-status]')) button.setAttribute('aria-pressed', String(button.dataset.status === q.status));
    Object.assign(cache, {keyword:q.keyword, status:q.status, sort:q.sort, mine:q.mine, page:p});
    if (!q.error) cache.range = {...q.range};
    return live.schedule({p, q, focusPager}, {immediate});
  }

  function reset() {
    input.value = ''; input.dispatchEvent(new Event('live-search-reset'));
    status = 'all'; sort.value = 'newest'; if (mine) mine.checked = false;
    resetting = true;
    resetRange();
    resetting = false;
    schedule(1, true);
    (dialog.open ? input : opener).focus({preventScroll:true});
  }

  opener.onclick = () => {
    if (dialog.open) return;
    dialog.showModal();
    opener.setAttribute('aria-expanded', 'true');
    input.focus({preventScroll:true});
  };
  // A search input's native Escape clears its value instead of closing the dialog.
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.close();
  });
  dialog.onclose = () => {
    opener.setAttribute('aria-expanded', 'false');
    if (validView()) opener.focus({preventScroll:true});
  };
  for (const button of dialog.querySelectorAll('[data-ot-close]')) button.onclick = () => dialog.close();

  byId('ot-inline-search').onsubmit = event => { event.preventDefault(); schedule(1, true); };
  bindSearchInput(input, () => schedule());
  clearQuery.addEventListener('click', () => { input.value = ''; input.dispatchEvent(new Event('live-search-reset')); schedule(1, true); input.focus(); });
  for (const button of root.querySelectorAll('#ot-status [data-status]')) {
    button.addEventListener('click', () => { status = button.dataset.status; schedule(1, true); });
  }
  sort.addEventListener('change', () => schedule(1, true));
  mine?.addEventListener('change', () => schedule(1, true));
  const dateClear = byId('ot-date-clear');
  const syncDateClear = () => { dateClear.hidden = !(byId('ot-date-from').value || byId('ot-date-to').value || dateError); };
  let resetting = false;
  const resetRange = bindDateRange(root, 'ot-date', (value, error) => {
    range = value; dateError = error; syncDateClear();
    if (!resetting) schedule();
  });
  syncDateClear();
  quick.onclick = reset;
  focusHeadingOrMain();
  await schedule(page, true);
}
