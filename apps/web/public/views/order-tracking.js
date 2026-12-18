import {apiRequest, escapeHtml, formatRecordCode, formatTime, renderSkeleton, statusLabel} from '../api.js';
import {appState, clearDirtyGuard, focusHeadingOrMain, navigate} from '../router.js';
import {icon} from '../ui-kit.js';

const e = escapeHtml;
const present = (value) => value != null && String(value).trim() !== '';
const dateTime = (value) => present(value) ? e(formatTime(value)) : 'Chưa ghi nhận';
const prescriptionDate = (row) => {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(row.prescribed_on || '');
  return date ? date[3]+'/'+date[2]+'/'+date[1] : dateTime(row.created_at);
};
const size = 8;
const byKind = {
  prescriptions: {path:'/care/prescriptions', label:'Theo dõi toa thuốc', section:'Toa thuốc', tab:'prescriptions', glyph:'record'},
  labs: {path:'/care/labs', label:'Theo dõi xét nghiệm', section:'Xét nghiệm', tab:'labs', glyph:'chart'},
};
export const ORDER_TRACKING_NAV = Object.values(byKind).map(({path,label}) => ({path,label}));
const rxState = {DANG_DIEU_TRI:'Đang điều trị',HOAN_THANH:'Đã hoàn thành'};
const resultReady = (item) => item.result_status === 'CO_KET_QUA' || present(item.result_value);
const labState = (item) => resultReady(item) ? 'Đã có kết quả' : 'Chờ kết quả';

function prescriptionCards(items) {
  if (!items.length) return '<p class="empty-state">Hồ sơ này chưa có toa thuốc.</p>';
  return items.map((row) => {
    const medicines = Array.isArray(row.items) ? row.items : [];
    const stateLabel = rxState[row.prescription_status];
    return `<article class="ot-order">
      <div class="ot-order-heading"><div><h3>Toa #${e(row.prescription_id)}</h3>
      <p>Ngày kê: ${prescriptionDate(row)}${present(row.doctor_name) ? ' · Người kê: '+e(row.doctor_name) : ''}</p></div>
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
    <div class="ot-order-heading"><div><h3>${e(row.test_name || 'Xét nghiệm')}</h3>${present(row.lab_request_id) ? `<p>Chỉ định #${e(row.lab_request_id)}</p>` : ''}</div>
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
  let detailAbort, recordAbort;

  root.innerHTML = `<div class="page-header ot-header">
    <div class="page-header-left"><div class="ot-kicker">${icon(cfg.glyph)} Chăm sóc &amp; theo dõi</div>
      <h1 class="page-title">${cfg.label}</h1>
      <p class="page-subtitle">${rx ? 'Xem các toa đã kê, người kê và hướng dẫn dùng thuốc theo từng hồ sơ.' : 'Xem chỉ định đang chờ và kết quả đã trả theo từng hồ sơ.'}</p></div>
    </div>
    <div class="ot-grid">
      <section class="card ot-records" aria-labelledby="ot-records-title">
        <div class="ot-panel-heading"><h2 class="card-title" id="ot-records-title">${patient ? 'Hồ sơ của tôi' : 'Hồ sơ được phân quyền'}</h2></div>
        ${patient ? '' : `<form class="ot-filter" id="ot-filter"><label for="ot-patient-id">Lọc theo mã bệnh nhân</label><div><input id="ot-patient-id" inputmode="numeric" pattern="[0-9]{1,16}" placeholder="Ví dụ: 102" maxlength="16"><button type="submit" class="btn btn-outline btn-sm">Lọc</button></div></form>`}
        <div id="ot-record-list"></div>
      </section>
      <section class="card ot-detail" id="ot-detail" aria-label="${cfg.section} theo hồ sơ"></section>
    </div>`;
  focusHeadingOrMain();
  const recordsBox = root.querySelector('#ot-record-list');
  const detail = root.querySelector('#ot-detail');

  async function loadDetail(record, page = 1, labFilter = 'all') {
    detailAbort?.abort();
    detailAbort = new AbortController();
    const controller = detailAbort;
    const key = String(record.medical_record_id);
    detail.innerHTML = `<div class="ot-panel-heading"><div><span class="ot-kicker">${e(formatRecordCode(key))}</span><h2 class="card-title">${cfg.section}</h2>
        <p class="muted">${e(record.patient_name || (patient ? user.name : 'Bệnh nhân'))}</p></div>
        <button type="button" id="ot-open-record" class="btn btn-outline btn-sm">Mở hồ sơ</button></div>
      <div id="ot-payload">${renderSkeleton('Đang tải dữ liệu…')}</div>`;
    detail.querySelector('#ot-open-record').onclick = () => {
      appState.viewCache.recordTabs[key] = cfg.tab;
      return navigate('/records/' + encodeURIComponent(key), {origin: {type:'caller',label: 'Quay lại '+cfg.label.toLocaleLowerCase('vi'),path:cfg.path}});
    };
    const box = detail.querySelector('#ot-payload');
    const path = rx ? '/api/prescriptions/' + encodeURIComponent(key) + '?history=1&page=' + page : '/api/lab-results/' + encodeURIComponent(key);
    const res = await apiRequest(path, {signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
    if (!attached(box) || controller.signal.aborted) return;
    if (!res.ok) {
      box.innerHTML = `<div class="inline-notice notice-danger" role="alert">${e(res.message || 'Chưa tải được dữ liệu.')}</div><button type="button" class="btn btn-outline btn-sm" id="ot-detail-retry">Thử lại</button>`;
      box.querySelector('button').onclick = () => loadDetail(record, page, labFilter);
      return;
    }
    if (rx) {
      const legacy = !Array.isArray(res.data?.items) || typeof res.data?.has_more !== 'boolean';
      const entries = legacy ? (res.data?.prescription_id ? [res.data] : []) : res.data.items;
      box.innerHTML = `${legacy && entries.length ? '<p class="inline-notice notice-info">Máy chủ hiện chỉ trả về toa gần nhất của hồ sơ này.</p>' : ''}
        <div class="ot-order-list">${prescriptionCards(entries)}</div>
        ${pager('rx',page,!legacy && res.data.has_more)}`;
      box.querySelector('#ot-rx-prev').onclick = () => loadDetail(record,page-1);
      box.querySelector('#ot-rx-next').onclick = () => loadDetail(record,page+1);
    } else {
      const items = Array.isArray(res.data) ? res.data : [];
      function showLabRows(filter, p = 1) {
        const matches = items.filter((item) => filter === 'all' || resultReady(item) === (filter === 'ready'));
        box.querySelector('#ot-lab-list').innerHTML = labCards(matches.slice((p-1)*size,p*size)) + pager('labs',p,matches.length > p*size);
        box.querySelector('#ot-labs-prev').onclick = () => showLabRows(filter,p-1);
        box.querySelector('#ot-labs-next').onclick = () => showLabRows(filter,p+1);
      }
      const readyCount = items.filter(resultReady).length;
      box.innerHTML = `<div class="ot-lab-tools"><div class="ot-status" aria-label="Tổng quan kết quả"><span>${readyCount} đã có kết quả</span><span>${items.length-readyCount} đang chờ</span></div><label for="ot-lab-filter">Trạng thái <select id="ot-lab-filter"><option value="all">Tất cả</option><option value="pending">Chờ kết quả</option><option value="ready">Đã có kết quả</option></select></label></div>
        <div class="ot-order-list" id="ot-lab-list" aria-live="polite"></div>`;
      const filter = box.querySelector('#ot-lab-filter');
      filter.value = labFilter;
      filter.onchange = () => showLabRows(filter.value);
      showLabRows(labFilter);
    }
  }

  function pager(type,p,more) {
    return `<div class="ot-pager" ${p === 1 && !more ? 'hidden' : ''}>
      <span>Trang ${p}</span><button type="button" id="ot-${type}-prev" class="btn btn-outline btn-sm" ${p<=1 ? 'disabled' : ''}>Trước</button>
      <button type="button" id="ot-${type}-next" class="btn btn-outline btn-sm" ${more ? '' : 'disabled'}>Sau</button></div>`;
  }

  function paintRecords() {
    recordsBox.innerHTML = (records.length ? `<ul class="ot-record-list">${records.map((r) => `<li><button type="button" data-ot-record="${e(r.medical_record_id)}" aria-pressed="${String(String(r.medical_record_id)===String(selected?.medical_record_id))}">
      <span><strong>${e(formatRecordCode(r.medical_record_id))}</strong><small>${e(statusLabel(r.status))}</small></span>
      <span>${e(r.patient_name || (patient ? user.name : 'Bệnh nhân'))}</span></button></li>`).join('')}</ul>` : '<p class="empty-state">Không có hồ sơ phù hợp.</p>')
      + pager('records',recordPage,recordTotal > recordPage * size);
    for (const button of recordsBox.querySelectorAll('[data-ot-record]')) {
      button.onclick = () => {
        selected = records.find((r) => String(r.medical_record_id) === button.dataset.otRecord);
        for (const b of recordsBox.querySelectorAll('[data-ot-record]')) b.setAttribute('aria-pressed',String(b===button));
        void loadDetail(selected);
      };
    }
    recordsBox.querySelector('#ot-records-prev').onclick = () => loadRecords(recordPage-1);
    recordsBox.querySelector('#ot-records-next').onclick = () => loadRecords(recordPage+1);
  }

  async function loadRecords(page = 1) {
    detailAbort?.abort();
    recordAbort?.abort();
    recordAbort = new AbortController();
    const controller = recordAbort;
    recordsBox.innerHTML = renderSkeleton('Đang tải hồ sơ…');
    detail.innerHTML = '<p class="empty-state">Chọn một hồ sơ để xem chi tiết.</p>';
    const query = new URLSearchParams({page:String(page),limit:String(size)});
    if (patientFilter) query.set('patient_id',patientFilter);
    const path = patient ? '/api/medical_records/patients/'+encodeURIComponent(user.id) : '/api/medical_records/all?'+query;
    const res = await apiRequest(path, {signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
    if (!attached(recordsBox) || controller.signal.aborted) return;
    if (!res.ok) {
      recordsBox.innerHTML = `<div class="inline-notice notice-danger" role="alert">${e(res.message || 'Chưa tải được hồ sơ.')}</div><button type="button" class="btn btn-outline btn-sm">Thử lại</button>`;
      recordsBox.querySelector('button').onclick = () => loadRecords(page);
      return;
    }
    const data = res.data;
    const items = Array.isArray(patient ? data : data?.items) ? (patient ? data : data.items) : [];
    recordPage = page;
    recordTotal = patient ? items.length : (Number(data?.total) || items.length);
    records = patient ? items.slice((page-1)*size,page*size) : items;
    selected = records[0] || null;
    paintRecords();
    if (selected) await loadDetail(selected);
  }

  root.querySelector('#ot-filter')?.addEventListener('submit',(event) => {
    event.preventDefault();
    patientFilter = root.querySelector('#ot-patient-id').value.trim();
    if (patientFilter && (!Number.isSafeInteger(Number(patientFilter)) || Number(patientFilter) <= 0)) {
      const input = root.querySelector('#ot-patient-id');
      input.setCustomValidity('Nhập mã bệnh nhân là số nguyên dương.');
      input.reportValidity();
      return;
    }
    void loadRecords();
  });
  root.querySelector('#ot-patient-id')?.addEventListener('input',(event) => event.target.setCustomValidity(''));
  await loadRecords();
}
