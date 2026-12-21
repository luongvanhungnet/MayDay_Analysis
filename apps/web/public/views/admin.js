import {newestCreatedRows} from '../list-order.js';
import {bindPageJump, paginationControls} from '../page-jump.js';
import {adminIcon, sortDirectoryRows} from './admin-controls.js';
import {renderTemplateStudio} from './template-studio.js';
import {renderTemplateCatalog, renderTemplateWorkspace} from './admin-templates.js';
import {mountMapPicker} from './map-picker.js';
import {bindSearchInput,createLiveSearch,matchesSearch,searchSpinner} from '../live-search.js';
import {previewVisible, previewField, savePreviewInput, layoutTemplatePreview} from './template-preview.js';
import {accountFormHtml,accountFormValues,validateAccountForm,wireAccountForm,accountServerError} from './admin-account-form.js';
import {listPage, listPageControls, attachListPagination} from './patient.js';
import {
  apiRequest,
  escapeHtml,
  formatTime,
  genderLabel,
  maskPhone,
  roleKeyFromId,
  roleLabelFromKey,
  showToast,
  openDialog,
  confirmDialog,
  renderSkeleton,
} from '../api.js';
import {
  appState,
  navigate,
  clearDirtyGuard,
  focusHeadingOrMain,
} from '../router.js';

function adminPages(root, state = {}) {
  return (key, rows, label, size = 8) => {
    const page = listPage(rows, state[key], size);
    state[key] = page.current;
    return {
      ...page, nav: listPageControls(page,key,label),
      bind(render) { attachListPagination(root,key,delta=>{state[key]+=delta;},render); }
    };
  };
}

// Helper to parse show_if_answer JSON cleanly for Preview & Intake
export function evaluateShowIf(showIfRaw, parentVal) {
  if (!showIfRaw) return true;
  let rule;
  try {
    rule = typeof showIfRaw === 'string' ? JSON.parse(showIfRaw) : showIfRaw;
  } catch {
    return String(parentVal ?? '') === String(showIfRaw);
  }
  if (rule == null) return true;
  if (typeof rule === 'string' || typeof rule === 'number' || typeof rule === 'boolean') {
    return String(parentVal ?? '') === String(rule);
  }
  if (Array.isArray(rule)) {
    return rule.map(String).includes(String(parentVal ?? ''));
  }
  if (typeof rule === 'object') {
    if ('option_value' in rule) return String(parentVal ?? '') === String(rule.option_value);
    if ('value' in rule) return String(parentVal ?? '') === String(rule.value);
    if ('equals' in rule) return String(parentVal ?? '') === String(rule.equals);
    if (Array.isArray(rule.in)) return rule.in.map(String).includes(String(parentVal ?? ''));
  }
  return true;
}

// =========================================================================
// 1. Facilities: Branch -> Department -> Room (15 real APIs · A2)
// =========================================================================
const facilityGlyphs = {
  pencil: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Zm0-8.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
};
const facilityGlyph = (name) => `<svg class="facility-glyph" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${facilityGlyphs[name]}"/></svg>`;
const BRANCH_PHONE = /^0(?:[35789]\d{8}|2\d{9})$/;
const accountGlyphs = {
  phone: 'M7 3h3l1.5 5-2 1.5a12 12 0 0 0 5 5l1.5-2 5 1.5v3a2 2 0 0 1-2 2A17 17 0 0 1 5 5a2 2 0 0 1 2-2z',
  gender: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0',
  id: 'M3 6h18v12H3zM7 10h4m-4 4h7m4-4h0',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zm0-13v5l3 2',
  branch: 'M4 21V7h6V3h10v18zM8 11h1m-1 4h1m6-8h2m-2 4h2m-2 4h2',
  dept: 'M9 3h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4m-6 4v-4h12v4',
  room: 'M5 21V4h10v17M15 6h4v15M3 21h18M11 12h.01',
  filter: 'M4 5h16l-6 7.5V19l-4 2v-8.5z',
};
const accountGlyph = (name) => `<svg class="acc-glyph" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${accountGlyphs[name]}"/></svg>`;

export async function renderAdminFacilitiesView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminFacilities;
  const positions = cache.pages ??= {};
  const searchState = {keyword:'',sort:''};
  let searchRows = null;
  const ordered = rows => searchState.sort ? sortDirectoryRows(rows, searchState.sort, row=>row.name) : newestCreatedRows(rows);
  const pageOf = adminPages(root,positions);
  let branches = [];
  let departments = [];
  let rooms = [];
  let looseRooms = [];
  let branchDetail = null;
  let deptDetail = null;
  let roomDetail = null;
  let facilitySequence = 0;
  let firstRender = true;
  let editingField = null;
  let mapPicker = null;
  let departmentError = '';
  let roomError = '';

  const load = async () => {
    const area=root.querySelector('#facility-branch-details');
    if(area)area.innerHTML=searchSpinner('Đang tải thông tin cơ sở…');else root.innerHTML=renderSkeleton('Đang tải cơ sở y tế...');
    const loading = root.firstElementChild, seq=++facilitySequence;
    const brRes = await apiRequest('/api/branches');
    if (root.firstElementChild !== loading || seq!==facilitySequence) return;
    if (!brRes.ok) {
      root.innerHTML = `
        <div class="card">
          <h1 class="page-title">Cơ sở y tế</h1>
          <div class="inline-notice notice-danger" role="alert" style="margin:12px 0;">${escapeHtml(brRes.message)}</div>
          <button type="button" id="btn-fac-retry" class="btn btn-primary btn-sm">Thử lại</button>
        </div>
      `;
      root.querySelector('#btn-fac-retry').addEventListener('click', load);
      return;
    }
    branches = Array.isArray(brRes.data) ? newestCreatedRows(brRes.data) : [];
    if (!branches.some((b) => String(b.id) === String(cache.branchId))) {
      cache.branchId = branches[0] ? String(branches[0].id) : '';
    }

    branchDetail = null;
    searchRows = null;
    editingField = null;
    departments = [];
    looseRooms = [];
    departmentError = '';
    if (cache.branchId) {
      const [bDet, depRes, allRooms] = await Promise.all([
        apiRequest(`/api/branches/${encodeURIComponent(cache.branchId)}`),
        apiRequest(`/api/departments?branch_id=${encodeURIComponent(cache.branchId)}`),
        apiRequest('/api/rooms'),
      ]);
      if (root.firstElementChild !== loading || seq!==facilitySequence) return;
      branchDetail = bDet.ok ? bDet.data : null;
      // Spec dept05: rooms of a deleted department remain, with no department, inside their branch.
      looseRooms = allRooms.ok && Array.isArray(allRooms.data)
        ? allRooms.data.filter((r) => r.department_id == null && String(r.branch_id) === String(cache.branchId)) : [];
      departments = depRes.ok && Array.isArray(depRes.data) ? newestCreatedRows(depRes.data) : [];
      if (!depRes.ok) departmentError = depRes.message || 'Chưa tải được danh sách khoa.';
    }

    if (!departments.some((d) => String(d.id) === String(cache.departmentId))) {
      cache.departmentId = departments[0] ? String(departments[0].id) : '';
    }

    deptDetail = null;
    rooms = [];
    roomError = '';
    if (cache.departmentId) {
      const [dDet, rmRes] = await Promise.all([
        apiRequest(`/api/departments/${encodeURIComponent(cache.departmentId)}`),
        apiRequest(`/api/rooms?department_id=${encodeURIComponent(cache.departmentId)}`),
      ]);
      if (root.firstElementChild !== loading || seq!==facilitySequence) return;
      deptDetail = dDet.ok ? dDet.data : null;
      rooms = rmRes.ok && Array.isArray(rmRes.data) ? newestCreatedRows(rmRes.data) : [];
      if (!rmRes.ok) roomError = rmRes.message || 'Chưa tải được danh sách phòng.';
    }

    if (!rooms.some((r) => String(r.id) === String(cache.roomId))) {
      cache.roomId = rooms[0] ? String(rooms[0].id) : '';
    }
    roomDetail = null;
    if (cache.roomId) {
      const rDet = await apiRequest(`/api/rooms/${encodeURIComponent(cache.roomId)}`);
      if (root.firstElementChild !== loading || seq!==facilitySequence) return;
      roomDetail = rDet.ok ? rDet.data : null;
    }

    for (const [key,rows,selected] of [['fac-br',branches,cache.branchId],['fac-dep',departments,cache.departmentId],['fac-room',rooms,cache.roomId]]) {
      const i=ordered(rows).findIndex(row=>String(row.id)===String(selected));
      positions[key] ??= i<0?1:1+Math.floor(i/8);
    }
    render();
  };

  const fieldLabelsFor = (field) => ({ name: 'tên cơ sở', address: 'địa chỉ', phone: 'số điện thoại' })[field];
  const selectedBranchNow = () => branchDetail ?? branches.find((b) => String(b.id) === cache.branchId);

  const render = () => {
    mapPicker?.destroy();
    mapPicker = null;
    const branchPage = pageOf('fac-br',ordered(branches),'Phân trang chi nhánh');
    const depPage = pageOf('fac-dep',ordered(departments),'Phân trang khoa');
    const roomPage = pageOf('fac-room',ordered(rooms),'Phân trang phòng');
    const loosePage = pageOf('fac-loose',ordered(looseRooms),'Phân trang phòng chưa thuộc khoa');
    const selectedBranch = branchDetail ?? branches.find((branch) => String(branch.id) === cache.branchId);
    const selectedDepartment = deptDetail ?? departments.find((department) => String(department.id) === cache.departmentId);
    const hasContact = (branch) => Boolean(String(branch.address ?? '').trim() && String(branch.phone ?? '').trim());
    const contactBadge = (branch) => hasContact(branch)
      ? '<span class="facility-badge is-complete">Đủ thông tin liên hệ</span>'
      : '<span class="facility-badge">Thiếu thông tin liên hệ</span>';
    const contactCount = branches.filter(hasContact).length;
    const metrics = [
      { label: 'Tổng cơ sở', value: branches.length, note: 'Trong hệ thống', icon: 'facilities' },
      { label: 'Đủ thông tin liên hệ', value: contactCount, note: 'Có địa chỉ và số điện thoại', icon: 'contact' },
      { label: 'Khoa trực thuộc', value: selectedBranch ? (departmentError ? '—' : departments.length) : '—', note: selectedBranch?.name || 'Chọn cơ sở để xem', icon: 'departments' },
    ];
    const renderUnits = ({ kind, title, addLabel, disabled, rows, page, selected, parent, detail, error, empty }) => `
      <section class="card facility-units" aria-labelledby="facility-${kind}-title">
        <div class="card-header facility-units-heading">
          <h2 id="facility-${kind}-title" class="card-title">${title} <span class="facility-unit-count">${error ? '—' : rows.length}</span></h2>
          <button type="button" id="btn-add-${kind}" class="btn btn-outline btn-sm" ${disabled ? 'disabled' : ''}>${addLabel}</button>
        </div>
        <p class="facility-parent">${escapeHtml(parent || 'Chưa chọn đơn vị cấp trên')}</p>
        ${error ? `<div class="inline-notice notice-danger" role="alert">${escapeHtml(error)}</div>`
          : page.items.length ? `<div class="card-list">${page.items.map((unit) => {
            const active = String(unit.id) === selected;
            return `<div class="list-card ${active ? 'selected' : ''}">
              <div class="list-card-row">
                <button type="button" class="facility-select" data-select-${kind}="${escapeHtml(unit.id)}" aria-pressed="${active}">${escapeHtml(unit.name)}</button>
                <div class="facility-row-actions">
                  <button type="button" class="btn btn-outline btn-sm" data-edit-${kind}="${escapeHtml(unit.id)}">Sửa</button>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-del-${kind}="${escapeHtml(unit.id)}">Xóa</button>
                </div>
              </div>
              ${(active ? detail?.description || unit.description : unit.description) ? `<p class="facility-parent">${escapeHtml(active ? detail?.description || unit.description : unit.description)}</p>` : ''}
            </div>`;
          }).join('')}</div>` : `<div class="empty-state">${empty}</div>`}
        ${page.nav}
      </section>`;
    // Inline editing of the selected branch: a faint pencil turns the value into a field.
    const fieldLabels = { name: 'tên cơ sở', address: 'địa chỉ', phone: 'số điện thoại' };
    const fieldEditor = (field, value) => `
      <form class="facility-inline-form" data-field-form="${field}" novalidate>
        <div class="facility-inline-row">
          <label class="sr-only" for="fac-edit-${field}">${fieldLabels[field]}</label>
          <input id="fac-edit-${field}" type="${field === 'phone' ? 'tel' : 'text'}" maxlength="${field === 'phone' ? 20 : field === 'name' ? 100 : 255}"
            value="${escapeHtml(value || '')}" ${field === 'phone' ? 'inputmode="tel" placeholder="VD: 0900000101 hoặc 02800001001"' : ''} autocomplete="off" />
          <button type="submit" class="btn btn-primary btn-sm">Lưu</button>
          <button type="button" class="btn btn-outline btn-sm" data-field-cancel>Hủy</button>
        </div>
        ${field === 'address' ? `<button type="button" class="facility-map-link" data-map-open aria-expanded="false">${facilityGlyph('pin')}Chọn trên bản đồ</button>
          <div class="facility-map-slot" hidden></div>` : ''}
        <p class="facility-inline-error" role="alert" hidden></p>
      </form>`;
    const editPencil = (field) => `<button type="button" class="facility-edit-btn" data-edit-field="${field}"
      aria-label="Sửa ${fieldLabels[field]}" title="Sửa ${fieldLabels[field]}">${facilityGlyph('pencil')}</button>`;
    const contactField = (field, label, glyph) => {
      const value = String(selectedBranch?.[field] ?? '').trim();
      const editing = editingField === field;
      return `<div class="facility-field ${editing ? 'is-editing' : ''} facility-field-${field}">
        <span class="facility-field-icon">${facilityGlyph(glyph)}</span>
        <div class="facility-field-body">
          <dt>${label}</dt>
          <dd>${editing ? fieldEditor(field, value)
            : `<span class="facility-field-value ${value ? '' : 'is-empty'}">${escapeHtml(value || 'Chưa cập nhật')}</span>${editPencil(field)}`}</dd>
        </div>
      </div>`;
    };
    root.innerHTML = `
      <div class="page-header facilities-title">
        <div class="page-header-left">
          <p class="admin-section-label">Quản trị hệ thống</p>
          <h1 class="page-title">Cơ sở y tế</h1>
          <p class="page-subtitle">Tổ chức cơ sở, chi nhánh và các đơn vị khám.</p>
        </div>
      </div>

      <section class="facility-metrics" aria-label="Tổng quan cơ sở y tế">
        ${metrics.map(({ label, value, note, icon }) => `<div class="card facility-metric">
          <p>${label}</p>
          <strong>${value}</strong>
          <small>${escapeHtml(note)}</small>
          <span class="facility-stat-icon facility-stat-${icon}">${adminIcon(icon,20)}</span>
        </div>`).join('')}
      </section>

      <div class="facility-workspace">
        <section class="card facilities-list" aria-labelledby="facilities-list-title">
          <div class="facility-list-head">
            <h2 class="card-title" id="facilities-list-title">Danh sách cơ sở</h2>
            <span class="facility-unit-count">${branches.length}</span>
          </div>
          <div class="facility-search" role="search">
            ${facilityGlyph('search')}
            <input id="facility-search" type="search" autocomplete="off" maxlength="100" enterkeyhint="search"
              aria-label="Tìm cơ sở, khoa, phòng, địa chỉ hoặc điện thoại" placeholder="Tìm cơ sở, khoa, phòng, địa chỉ…" value="${escapeHtml(searchState.keyword)}" />
          </div>
          <div class="facility-search-results" hidden></div>
          <div class="facility-list-body">
            ${branches.length ? `<ul class="facility-branches">${branchPage.items.map((branch) => {
              const active = String(branch.id) === cache.branchId;
              return `<li class="facility-branch ${active ? 'selected' : ''}">
                <button type="button" class="facility-branch-select" data-select-branch="${escapeHtml(branch.id)}" aria-pressed="${active}" aria-controls="facility-branch-details">
                  <span class="facility-branch-icon">${adminIcon('facilities',18)}</span>
                  <span class="facility-branch-name"><strong>${escapeHtml(branch.name)}</strong>
                    ${branch.address ? `<small>${escapeHtml(branch.address)}</small>` : ''}
                    ${contactBadge(branch)}</span>
                </button>
                <button type="button" class="btn btn-danger-soft btn-sm facility-branch-delete" data-del-branch="${escapeHtml(branch.id)}" aria-label="Xóa ${escapeHtml(branch.name)}">Xóa</button>
              </li>`;
            }).join('')}</ul>` : '<p class="empty-state">Chưa có cơ sở y tế. Bấm Thêm cơ sở để bắt đầu.</p>'}
            <button type="button" id="btn-add-branch" class="facility-add-branch">+ Thêm cơ sở</button>
            ${branchPage.nav}
          </div>
        </section>

        ${selectedBranch ? `<section class="facility-structure" id="facility-branch-details" aria-label="Thông tin cơ sở được chọn">
          <div class="card facility-selected">
            <div class="facility-selected-heading">
              <span class="facility-branch-icon">${adminIcon('facilities',23)}</span>
              <div class="facility-selected-name"><p class="admin-section-label">Thông tin cơ sở</p>
                ${editingField === 'name' ? fieldEditor('name', selectedBranch.name)
                  : `<div class="facility-title-row"><h2 class="card-title" id="facility-active-title" tabindex="-1">${escapeHtml(selectedBranch.name)}</h2>${editPencil('name')}</div>`}</div>
            </div>
            <dl class="facility-contact">
              ${contactField('address', 'Địa chỉ', 'pin')}
              ${contactField('phone', 'Điện thoại', 'phone')}
            </dl>
          </div>
          <div class="facility-unit-grid">
            ${renderUnits({ kind: 'dep', title: 'Khoa', addLabel: '+ Thêm khoa', disabled: !cache.branchId, rows: departments,
              page: depPage, selected: cache.departmentId, parent: selectedBranch.name, detail: deptDetail, error: departmentError, empty: 'Cơ sở này chưa có khoa.' })}
            ${renderUnits({ kind: 'room', title: 'Phòng', addLabel: '+ Thêm phòng', disabled: !cache.departmentId, rows: rooms,
              page: roomPage, selected: cache.roomId, parent: selectedDepartment?.name, detail: roomDetail, error: roomError,
              empty: selectedDepartment ? 'Khoa này chưa có phòng.' : 'Chọn một khoa để xem danh sách phòng.' })}
          </div>
          ${looseRooms.length ? `<section class="card facility-units facility-loose" aria-labelledby="facility-loose-title">
            <div class="card-header facility-units-heading">
              <h2 id="facility-loose-title" class="card-title">Phòng chưa thuộc khoa <span class="facility-unit-count">${looseRooms.length}</span></h2>
            </div>
            <p class="facility-parent">Các phòng của ${escapeHtml(selectedBranch.name)} chưa được gán vào khoa nào, ví dụ vì khoa cũ đã bị xóa. Gán khoa để có thể phân công nhân sự vào phòng.</p>
            <div class="card-list">${loosePage.items.map((r) => `<div class="list-card">
              <div class="list-card-row">
                <span class="facility-loose-name">${escapeHtml(r.name)}</span>
                <div class="facility-row-actions">
                  <button type="button" class="btn btn-outline btn-sm" data-assign-room="${escapeHtml(r.id)}">Gán khoa</button>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-del-loose-room="${escapeHtml(r.id)}" aria-label="Xóa ${escapeHtml(r.name)}">Xóa</button>
                </div>
              </div>
            </div>`).join('')}</div>
            ${loosePage.nav}
          </section>` : ''}
        </section>` : ''}
      </div>
    `;

    if (firstRender) {
      firstRender = false;
      focusHeadingOrMain();
    }

    // Always-visible search: typing filters branches, departments and rooms; no sort or fold.
    const searchInput = root.querySelector('#facility-search');
    const searchOut = root.querySelector('.facility-search-results');
    const listBody = root.querySelector('.facility-list-body');
    const readSearchRows = async (signal) => {
      const [deps,rms]=await Promise.all(['/api/departments','/api/rooms'].map(url=>apiRequest(url,{signal})));
      if(!deps.ok||!rms.ok||!Array.isArray(deps.data)||!Array.isArray(rms.data))throw Error();
      const byId=rows=>new Map(rows.map(r=>[String(r.id),r]));
      const bs=byId(branches),ds=byId(deps.data);
      const depRows=deps.data.filter(d=>bs.has(String(d.branch_id)));
      const roomRows=rms.data.filter(r=>bs.has(String(ds.get(String(r.department_id))?.branch_id)));
      const info=(...xs)=>xs.filter(Boolean).join(' · ');
      return [
        ...branches.map(b=>({title:b.name,subtitle:info(b.address,b.phone),keys:[b.id],b:b.id,id:b.id,created_at:b.created_at})),
        ...depRows.map(d=>({title:d.name,subtitle:info(bs.get(String(d.branch_id))?.name,d.description),keys:[d.id],b:d.branch_id,d:d.id,id:d.id,created_at:d.created_at})),
        ...roomRows.map(r=>{const d=ds.get(String(r.department_id));return {title:r.name,subtitle:info(bs.get(String(d.branch_id))?.name,d.name,r.description),keys:[r.id],b:d.branch_id,d:d.id,r:r.id,id:r.id,created_at:r.created_at};})
      ];
    };
    const kindLabel = { b: 'Cơ sở', d: 'Khoa', r: 'Phòng' };
    const pickHit = async (hit) => {
      searchState.keyword = '';
      cache.branchId = String(hit.b); cache.departmentId = String(hit.d || ''); cache.roomId = String(hit.r || '');
      for (const key of ['fac-br','fac-dep','fac-room']) delete positions[key];
      await load();
    };
    const showHits = (q, rows) => {
      const hits = newestCreatedRows(rows.filter((r) => matchesSearch(q, r.title, r.subtitle, ...(r.keys || [])))).slice(0, 30);
      searchOut.innerHTML = hits.length
        ? `<p class="facility-search-count" role="status">${hits.length} kết quả</p><ul class="facility-search-list">${hits.map((r, i) => {
            const kind = r.r ? 'r' : r.d ? 'd' : 'b';
            return `<li><button type="button" class="facility-search-hit" data-result="${i}">
              <span class="facility-search-kind is-${kind}">${kindLabel[kind]}</span>
              <span class="facility-search-text"><strong>${escapeHtml(r.title)}</strong>${r.subtitle ? `<small>${escapeHtml(r.subtitle)}</small>` : ''}</span>
            </button></li>`;
          }).join('')}</ul>`
        : '<p class="facility-search-empty" role="status">Không tìm thấy kết quả phù hợp.</p>';
      searchOut.querySelectorAll('[data-result]').forEach((btn) => btn.addEventListener('click', () => pickHit(hits[Number(btn.dataset.result)])));
    };
    const live = createLiveSearch({
      pending(q) { listBody.hidden = !!q; searchOut.hidden = !q; searchOut.innerHTML = q ? searchSpinner() : ''; },
      async run(q, { signal, isCurrent }) {
        if (!q || !searchInput.isConnected) return;
        try {
          const rows = searchRows || await readSearchRows(signal);
          if (!isCurrent() || !searchInput.isConnected) return;
          searchRows = rows;
          showHits(q, rows);
        } catch {
          if (!isCurrent() || !searchInput.isConnected) return;
          searchOut.innerHTML = '<p class="facility-search-empty" role="alert">Chưa tải được danh mục. Gõ lại để thử lần nữa.</p>';
        }
      },
    });
    bindSearchInput(searchInput, (value) => { searchState.keyword = value; live.schedule(value.trim()); });
    searchInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.isComposing || !searchInput.value) return;
      event.preventDefault();
      searchInput.value = '';
      searchInput.dispatchEvent(new Event('live-search-reset'));
      searchState.keyword = '';
      live.schedule('');
    });
    if (searchState.keyword.trim()) live.schedule(searchState.keyword.trim(), { immediate: true });

    for (const page of [branchPage,depPage,roomPage,loosePage]) page.bind(render);

    root.querySelectorAll('[data-select-branch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        positions['fac-dep']=positions['fac-room']=1;
        cache.branchId = btn.dataset.selectBranch;
        cache.departmentId = '';
        cache.roomId = '';
        await load();
        const selected = root.querySelector('[data-select-branch][aria-pressed="true"]');
        if (selected?.dataset.selectBranch === btn.dataset.selectBranch) {
          if (window.matchMedia('(max-width: 840px)').matches) root.querySelector('#facility-active-title')?.focus();
          else selected.focus({preventScroll:true});
        }
      });
    });

    root.querySelectorAll('[data-select-dep]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        positions['fac-room']=1;
        cache.departmentId = btn.dataset.selectDep;
        cache.roomId = '';
        await load();
      });
    });

    root.querySelectorAll('[data-select-room]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        cache.roomId = btn.dataset.selectRoom;
        await load();
      });
    });

    // Branch CRUD
    const openBranchForm = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa chi nhánh' : 'Thêm chi nhánh mới',
        opener,
        bodyHtml: `
          <div id="br-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="br-name">Tên chi nhánh <span class="req-mark">*</span></label><input id="br-name" type="text" value="${escapeHtml(existing?.name || '')}" /></div>
            <div class="field"><label for="br-phone">Điện thoại <span class="req-mark">*</span></label><input id="br-phone" type="tel" value="${escapeHtml(existing?.phone || '')}" placeholder="VD: 02800001001 hoặc 0900000101" /></div>
            <div class="field"><label for="br-addr">Địa chỉ <span class="req-mark">*</span></label><input id="br-addr" type="text" value="${escapeHtml(existing?.address || '')}" />
              <button type="button" class="facility-map-link" id="br-map-toggle" aria-expanded="false">${facilityGlyph('pin')}Chọn trên bản đồ</button>
              <div class="facility-map-slot" id="br-map" hidden></div></div>
          </div>
        `,
        size: 'lg',
        onMount: (dlg) => {
          const toggle = dlg.querySelector('#br-map-toggle'), slot = dlg.querySelector('#br-map'), addr = dlg.querySelector('#br-addr');
          let picker = null;
          const close = () => { picker?.destroy(); picker = null; slot.hidden = true; toggle.setAttribute('aria-expanded', 'false'); };
          toggle.addEventListener('click', () => {
            if (!slot.hidden) return close();
            slot.hidden = false;
            toggle.setAttribute('aria-expanded', 'true');
            picker = mountMapPicker(slot, {
              initialQuery: addr.value.trim(),
              onPick: (address) => { addr.value = address; close(); addr.focus(); },
              onCancel: () => { close(); toggle.focus(); },
            });
          });
        },
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const res = await apiRequest(existing ? `/api/branches/${encodeURIComponent(existing.id)}` : '/api/branches', {
                method: existing ? 'PUT' : 'POST',
                body: {
                  name: dlg.querySelector('#br-name').value.trim(),
                  phone: dlg.querySelector('#br-phone').value.trim(),
                  address: dlg.querySelector('#br-addr').value.trim(),
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#br-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              cache.branchId = String(res.data.id);
              showToast(existing ? 'Đã cập nhật chi nhánh' : 'Đã thêm chi nhánh mới', 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-branch').addEventListener('click', (e) => openBranchForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-field]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingField = btn.dataset.editField;
        render();
        const input = root.querySelector(`#fac-edit-${editingField}`);
        input?.focus();
        input?.select();
      });
    });
    const editForm = root.querySelector('[data-field-form]');
    if (editForm) {
      const field = editForm.dataset.fieldForm;
      const input = editForm.querySelector('input');
      const error = editForm.querySelector('.facility-inline-error');
      const cancel = () => {
        editingField = null;
        render();
        root.querySelector(`[data-edit-field="${field}"]`)?.focus();
      };
      const showError = (message) => { error.textContent = message; error.hidden = false; input.setAttribute('aria-invalid', 'true'); input.focus(); };
      editForm.querySelector('[data-field-cancel]').addEventListener('click', cancel);
      editForm.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !event.isComposing && event.target === input) { event.preventDefault(); cancel(); }
      });
      const mapToggle = editForm.querySelector('[data-map-open]');
      const mapSlot = editForm.querySelector('.facility-map-slot');
      mapToggle?.addEventListener('click', () => {
        const open = mapSlot.hidden;
        mapSlot.hidden = !open;
        mapToggle.setAttribute('aria-expanded', String(open));
        mapPicker?.destroy();
        mapPicker = open ? mountMapPicker(mapSlot, {
          initialQuery: input.value.trim(),
          onPick: (address) => { input.value = address; mapToggle.click(); input.focus(); },
          onCancel: () => { mapToggle.click(); mapToggle.focus(); },
        }) : null;
      });
      editForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const value = input.value.trim();
        if (!value) return showError(`Vui lòng nhập ${fieldLabelsFor(field)}.`);
        if (field === 'phone' && !BRANCH_PHONE.test(value)) return showError('Số điện thoại không hợp lệ. Ví dụ: 0900000101 hoặc 02800001001.');
        const current = String(selectedBranchNow()?.[field] ?? '').trim();
        if (value === current) return cancel();
        const submit = editForm.querySelector('[type="submit"]');
        submit.disabled = true;
        const res = await apiRequest(`/api/branches/${encodeURIComponent(cache.branchId)}`, { method: 'PUT', body: { [field]: value } });
        if (!editForm.isConnected) return;
        submit.disabled = false;
        if (!res.ok) return showError(res.message || 'Chưa lưu được thay đổi.');
        const saved = res.data && typeof res.data === 'object' ? res.data : { ...selectedBranchNow(), [field]: value };
        branchDetail = { ...(branchDetail || {}), ...saved };
        branches = branches.map((b) => String(b.id) === String(cache.branchId) ? { ...b, ...saved } : b);
        editingField = null;
        searchRows = null;
        showToast(`Đã cập nhật ${fieldLabelsFor(field)}`, 'success');
        render();
        root.querySelector(`[data-edit-field="${field}"]`)?.focus();
      });
    }
    root.querySelectorAll('[data-del-branch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const b = branches.find((x) => String(x.id) === btn.dataset.delBranch);
        const ok = await confirmDialog({
          title: 'Xóa chi nhánh?',
          message: `Xóa chi nhánh "${b.name}"? Thao tác sẽ bị từ chối (mã 1009) nếu còn khoa hoặc nhân sự phụ thuộc.`,
          confirmLabel: 'Xóa chi nhánh',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/branches/${encodeURIComponent(b.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.code === 1009 ? `Không thể xóa "${b.name}" vì còn khoa/nhân sự phụ thuộc (Mã 1009)` : res.message, 'error');
          return;
        }
        showToast('Đã xóa chi nhánh', 'success');
        cache.branchId = '';
        await load();
      });
    });

    // Department CRUD — spec dept01/dept04: name, description and the branch it belongs to.
    const branchOptions = (selected) => ordered(branches).map((b) =>
      `<option value="${escapeHtml(b.id)}" ${String(b.id) === String(selected) ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('');
    const openDepForm = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa khoa' : 'Thêm khoa',
        opener,
        bodyHtml: `
          <div id="dep-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="dep-name">Tên khoa <span class="req-mark">*</span></label><input id="dep-name" type="text" value="${escapeHtml(existing?.name || '')}" /></div>
            <div class="field"><label for="dep-branch">Chi nhánh trực thuộc <span class="req-mark">*</span></label>
              <select id="dep-branch">${branchOptions(existing?.branch_id ?? cache.branchId)}</select>
              ${existing ? '<p class="field-hint">Đổi chi nhánh sẽ chuyển cả các phòng của khoa sang chi nhánh mới. Khoa đang có nhân sự được phân công thì không chuyển được.</p>' : ''}</div>
            <div class="field"><label for="dep-desc">Mô tả</label><textarea id="dep-desc">${escapeHtml(existing?.description || '')}</textarea></div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const desc = dlg.querySelector('#dep-desc').value.trim();
              const branchId = dlg.querySelector('#dep-branch').value;
              const res = await apiRequest(existing ? `/api/departments/${encodeURIComponent(existing.id)}` : '/api/departments', {
                method: existing ? 'PUT' : 'POST',
                body: {
                  branch_id: Number(branchId),
                  name: dlg.querySelector('#dep-name').value.trim(),
                  description: desc || null,
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#dep-err');
                err.textContent = String(res.code) === '1009'
                  ? 'Không thể chuyển khoa sang chi nhánh khác vì khoa đang có nhân sự được phân công (Mã 1009).'
                  : String(res.code) === '9996' ? 'Chi nhánh này đã có khoa cùng tên (Mã 9996).' : res.message;
                err.hidden = false;
                return true;
              }
              cache.branchId = String(res.data.branch_id ?? branchId);
              cache.departmentId = String(res.data.id);
              delete positions['fac-br']; delete positions['fac-dep'];
              showToast(existing ? 'Đã cập nhật khoa' : 'Đã thêm khoa mới', 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-dep')?.addEventListener('click', (e) => openDepForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-dep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = departments.find((x) => String(x.id) === btn.dataset.editDep);
        openDepForm(d, btn);
      });
    });
    root.querySelectorAll('[data-del-dep]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const d = departments.find((x) => String(x.id) === btn.dataset.delDep);
        const ok = await confirmDialog({
          title: 'Xóa khoa?',
          message: `Xóa khoa "${d.name}" khỏi chi nhánh "${branchDetail?.name || ''}"? Các phòng của khoa vẫn được giữ lại và chuyển vào mục "Phòng chưa thuộc khoa".`,
          confirmLabel: 'Xóa khoa',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/departments/${encodeURIComponent(d.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(String(res.code) === '1009' ? `Không thể xóa "${d.name}" vì khoa đang có nhân sự được phân công (Mã 1009)` : res.message, 'error');
          return;
        }
        showToast('Đã xóa khoa. Các phòng được giữ lại trong mục Phòng chưa thuộc khoa.', 'success');
        cache.departmentId = '';
        await load();
      });
    });

    // Room CRUD — spec room01/room04: name and the department it belongs to (may be changed).
    const openRoomForm = async (existing = null, opener = null) => {
      const depRes = await apiRequest('/api/departments');
      const allDeps = depRes.ok && Array.isArray(depRes.data) ? depRes.data : departments;
      const current = existing ? existing.department_id : cache.departmentId;
      const groups = ordered(branches).map((b) => {
        const own = ordered(allDeps.filter((d) => String(d.branch_id) === String(b.id)));
        return own.length ? `<optgroup label="${escapeHtml(b.name)}">${own.map((d) =>
          `<option value="${escapeHtml(d.id)}" ${String(d.id) === String(current ?? '') ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}</optgroup>` : '';
      }).join('');
      openDialog({
        title: existing ? (existing.department_id == null ? 'Gán khoa cho phòng' : 'Sửa phòng') : 'Thêm phòng',
        opener,
        bodyHtml: `
          <div id="rm-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="rm-name">Tên phòng <span class="req-mark">*</span></label><input id="rm-name" type="text" value="${escapeHtml(existing?.name || '')}" /></div>
            <div class="field"><label for="rm-dep">Khoa trực thuộc <span class="req-mark">*</span></label>
              <select id="rm-dep">${current == null || current === '' ? '<option value="" selected disabled>— Chọn khoa —</option>' : ''}${groups}</select>
              ${existing ? '<p class="field-hint">Phòng đang có nhân sự được phân công thì không chuyển sang khoa khác được.</p>' : ''}</div>
            ${appState.nativeSchema ? '' : `<div class="field"><label for="rm-desc">Mô tả</label><textarea id="rm-desc">${escapeHtml(existing?.description || '')}</textarea></div>`}
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const err = dlg.querySelector('#rm-err');
              const depId = dlg.querySelector('#rm-dep').value;
              if (!depId) { err.textContent = 'Vui lòng chọn khoa trực thuộc.'; err.hidden = false; return true; }
              const desc = dlg.querySelector('#rm-desc')?.value.trim();
              const res = await apiRequest(existing ? `/api/rooms/${encodeURIComponent(existing.id)}` : '/api/rooms', {
                method: existing ? 'PUT' : 'POST',
                body: {
                  department_id: Number(depId),
                  name: dlg.querySelector('#rm-name').value.trim(),
                  ...(appState.nativeSchema ? {} : { description: desc || null }),
                },
              });
              if (!res.ok) {
                err.textContent = String(res.code) === '1009'
                  ? 'Không thể chuyển phòng sang khoa khác vì phòng đang có nhân sự được phân công (Mã 1009).'
                  : String(res.code) === '9996' ? 'Chi nhánh này đã có phòng cùng tên (Mã 9996).' : res.message;
                err.hidden = false;
                return true;
              }
              const dep = allDeps.find((d) => String(d.id) === String(depId));
              if (dep) cache.branchId = String(dep.branch_id);
              cache.departmentId = String(depId);
              cache.roomId = String(res.data.id);
              for (const key of ['fac-br', 'fac-dep', 'fac-room']) delete positions[key];
              showToast(existing ? 'Đã cập nhật phòng' : 'Đã thêm phòng mới', 'success');
              await load();
            },
          },
        ],
      });
    };
    const deleteRoom = async (r, btn) => {
      const ok = await confirmDialog({
        title: 'Xóa phòng?',
        message: r.department_id == null ? `Xóa phòng "${r.name}"?` : `Xóa phòng "${r.name}" khỏi khoa "${deptDetail?.name || ''}"?`,
        confirmLabel: 'Xóa phòng',
        danger: true,
        opener: btn,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/rooms/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
      if (!res.ok) {
        showToast(String(res.code) === '1009' ? `Không thể xóa "${r.name}" vì phòng đang có nhân sự được phân công (Mã 1009)` : res.message, 'error');
        return;
      }
      showToast('Đã xóa phòng', 'success');
      if (String(cache.roomId) === String(r.id)) cache.roomId = '';
      await load();
    };

    root.querySelector('#btn-add-room')?.addEventListener('click', (e) => openRoomForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-room]').forEach((btn) => {
      btn.addEventListener('click', () => openRoomForm(rooms.find((x) => String(x.id) === btn.dataset.editRoom), btn));
    });
    root.querySelectorAll('[data-del-room]').forEach((btn) => {
      btn.addEventListener('click', () => deleteRoom(rooms.find((x) => String(x.id) === btn.dataset.delRoom), btn));
    });
    root.querySelectorAll('[data-assign-room]').forEach((btn) => {
      btn.addEventListener('click', () => openRoomForm(looseRooms.find((x) => String(x.id) === btn.dataset.assignRoom), btn));
    });
    root.querySelectorAll('[data-del-loose-room]').forEach((btn) => {
      btn.addEventListener('click', () => deleteRoom(looseRooms.find((x) => String(x.id) === btn.dataset.delLooseRoom), btn));
    });
  };

  await load();
}

// =========================================================================
// 2. Users & Cascading Staff Assignment (7 real APIs · A1/A3)
// =========================================================================
export async function renderAdminUsersView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminUsers;
  const PAGE_LIMIT = 8;
  let users = [];
  let totalUsers = 0;
  let roles = [];
  let branches = [];
  let allDepts = [];
  let allRooms = [];
  let selectedDetail = null;
  let detailSequence = 0, pagingSequence = 0;

  const roleNameById = (rid) => {
    const found = roles.find((r) => Number(r.id) === Number(rid));
    if (found) return roleLabelFromKey(found.name);
    return roleLabelFromKey(roleKeyFromId(rid));
  };

  const roleKeyById = (rid) => {
    const found = roles.find((r) => Number(r.id) === Number(rid));
    return found ? found.name : roleKeyFromId(rid);
  };
  let closeUserFilters = () => false;

  function pendingUsers(){
    detailSequence++;
    const list=root.querySelector('#u-list-body');
    const detail=root.querySelector('#user-detail-panel');
    const total=root.querySelector('#u-total');
    if(total)total.textContent='Đang tìm…';
    if(list)list.innerHTML=searchSpinner();
    if(detail)detail.innerHTML='<div class="empty-state">Chọn một tài khoản trong kết quả tìm kiếm để xem chi tiết.</div>';
  }
  const live=createLiveSearch({pending:pendingUsers,run:async(_,ticket)=>load({searching:true,ticket})});
  const load = async ({searching=false,ticket=null} = {}) => {
    const seq=++pagingSequence;
    const mounted=Boolean(root.querySelector('#u-filter'));
    if(!searching){live.cancel();if(mounted)pendingUsers();else root.innerHTML=renderSkeleton('Đang tải danh sách tài khoản...');}
    const marker=root.firstElementChild;
    const current=()=>seq===pagingSequence && root.firstElementChild===marker && (!ticket || ticket.isCurrent()) && location.pathname==='/admin/users';
    const qs=new URLSearchParams({page:String(cache.page),limit:String(PAGE_LIMIT)});
    if(cache.roleId && cache.roleId!=='all')qs.set('role_id',cache.roleId);
    if(cache.active==='0'||cache.active==='1')qs.set('active',cache.active);
    if(cache.keyword?.trim())qs.set('keyword',cache.keyword.trim());
    const sort=cache.sort||'';
    if(sort)qs.set('sort',sort);
    const opts={signal:ticket ? AbortSignal.any([ticket.signal,AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000)};
    const refs=(searching||mounted)?[]:['/api/roles','/api/branches','/api/departments','/api/rooms'];
    const [uRes,...references]=await Promise.all([apiRequest(`/api/admin/users?${qs}`,opts),...refs.map(url=>apiRequest(url,opts))]);
    if(!current())return;
    const sortUnavailable=uRes.ok&&sort&&uRes.sortApplied!==sort;
    if(!uRes.ok||sortUnavailable){
      const results=mounted?root.querySelector('#u-list-body'):root;
      const message=sortUnavailable?'Máy chủ chưa hỗ trợ cách sắp xếp này. Chọn Mới nhất trước hoặc thử lại sau khi cập nhật máy chủ.':uRes.message;
      const focusRecovery=closeUserFilters();
      results.innerHTML=`<div class="card"><div class="inline-notice notice-danger" role="alert">${escapeHtml(message)}</div><button type="button" class="btn btn-outline btn-sm">${sortUnavailable?'Về mặc định':'Thử lại'}</button></div>`;
      const retry=results.querySelector('button');
      if(focusRecovery)retry.focus();
      retry.onclick=()=>{
        if(sortUnavailable){
          cache.sort='';cache.page=1;
          const field=root.querySelector('#u-sort');
          if(field){
            field.value='';
            field.dispatchEvent(new Event('change',{bubbles:true}));
            return;
          }
        }
        return searching?live.schedule(null,{immediate:true}):load();
      };
      const total=root.querySelector('#u-total');
      if(total)total.textContent='Chưa có kết quả';
      return;
    }
    users=Array.isArray(uRes.data)?uRes.data:[];totalUsers=Number(uRes.total??users.length);
    if(refs.length)[roles,branches,allDepts,allRooms]=references.map(r=>r.ok&&Array.isArray(r.data)?r.data:[]);
    selectedDetail=null;
    if(cache.selectedId&&!users.some(u=>String(u.user_id)===String(cache.selectedId)))cache.selectedId=null;
    if(cache.selectedId){
      const det=await apiRequest(`/api/admin/users/${encodeURIComponent(cache.selectedId)}`,opts);
      if(!current())return;
      selectedDetail=det.ok?det.data:null;
    }
    // Keep the actual control (and IME, caret, focus) mounted while updating results.
    const keep=mounted?root.querySelector('#u-filter'):null;
    render(keep);
  };

  const renderCascadeSelectsHtml = (prefix, init = {}) => {
    const branchId = init.branch_id ? String(init.branch_id) : '';
    const deps = allDepts.filter((d) => String(d.branch_id) === branchId);
    const depId = deps.some((d) => String(d.id) === String(init.department_id)) ? String(init.department_id) : '';
    const rooms = allRooms.filter((r) => String(r.department_id) === depId);
    const roomId = rooms.some((r) => String(r.id) === String(init.room_id)) ? String(init.room_id) : '';
    return `<div class="two-col-grid">
      <div class="field">
        <label for="${prefix}-branch">Chi nhánh <span class="req-mark">*</span></label>
        <select id="${prefix}-branch">
          <option value="">-- Chọn chi nhánh --</option>
          ${branches.map((b) => `<option value="${escapeHtml(b.id)}" ${String(b.id) === branchId ? 'selected' : ''}>${escapeHtml(b.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="${prefix}-dep">Khoa <span class="req-mark">*</span></label>
        <select id="${prefix}-dep">
          <option value="">-- Chọn khoa --</option>
          ${deps.map((d) => `<option value="${escapeHtml(d.id)}" ${String(d.id) === depId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}
        </select>
      </div>
      </div>
      <div class="field">
        <label for="${prefix}-room">Phòng (tùy chọn)</label>
        <select id="${prefix}-room">
          <option value="">-- Chọn phòng --</option>
          ${rooms.map((r) => `<option value="${escapeHtml(r.id)}" ${String(r.id) === roomId ? 'selected' : ''}>${escapeHtml(r.name)}</option>`).join('')}
        </select>
      </div>
    `;
  };

  const wireCascadeSelects = (container, prefix) => {
    const brSel = container.querySelector(`#${prefix}-branch`);
    const depSel = container.querySelector(`#${prefix}-dep`);
    const rmSel = container.querySelector(`#${prefix}-room`);

    brSel.addEventListener('change', async () => {
      const bVal = brSel.value;
      depSel.innerHTML = '<option value="">-- Chọn khoa --</option>';
      depSel.value = '';
      rmSel.innerHTML = '<option value="">-- Chọn phòng --</option>';
      rmSel.value = '';
      if (!bVal) return;
      const res = await apiRequest(`/api/departments?branch_id=${encodeURIComponent(bVal)}`);
      if (!brSel.isConnected || brSel.value !== bVal) return;
      const deps = res.ok && Array.isArray(res.data) ? res.data : allDepts.filter((d) => String(d.branch_id) === bVal);
      depSel.innerHTML =
        '<option value="">-- Chọn khoa --</option>' +
        deps.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`).join('');
    });

    depSel.addEventListener('change', async () => {
      const dVal = depSel.value;
      rmSel.innerHTML = '<option value="">-- Chọn phòng --</option>';
      rmSel.value = '';
      if (!dVal) return;
      const res = await apiRequest(`/api/rooms?department_id=${encodeURIComponent(dVal)}`);
      if (!depSel.isConnected || depSel.value !== dVal) return;
      const rms = res.ok && Array.isArray(res.data) ? res.data : allRooms.filter((r) => String(r.department_id) === dVal);
      rmSel.innerHTML =
        '<option value="">-- Chọn phòng --</option>' +
        rms.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join('');
    });
  };

  const activeUser = (u) => Number(u.is_active) === 1;
  const initialsFor = (u) => String(u.full_name || '').trim().split(/\s+/u).slice(-2).map((word) => [...word][0] || '').join('').toLocaleUpperCase('vi') || '?';
  const userStatus = (u, full = false) => `<span class="badge admin-account-status ${activeUser(u) ? 'badge-ok' : 'badge-cancelled'}">${activeUser(u) ? 'Hoạt động' : full ? 'Ngừng hoạt động' : 'Ngừng'}</span>`;
  // 0900000003 → 0900 000 003: grouped digits in the body font read far better than monospace.
  const groupPhone = (phone) => {
    const d = String(phone || '').replace(/\D/g, '');
    return d.length === 10 ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : String(phone || '—');
  };
  const dateLabel = (value) => {
    const date = value ? new Date(value) : null;
    return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString('vi-VN', {day: '2-digit', month: '2-digit', year: 'numeric'}) : '—';
  };
  const fact = (icon, label, value, note = '') => `<div class="acc-fact"><span class="acc-fact-icon">${accountGlyph(icon)}</span>
    <div><dt>${escapeHtml(label)}</dt><dd>${value}</dd>${note ? `<small>${escapeHtml(note)}</small>` : ''}</div></div>`;
  const statusOptions = [['', 'Tất cả trạng thái'], ['1', 'Hoạt động'], ['0', 'Ngừng hoạt động']];
  const sortOptions = [['', 'Tài khoản mới nhất'], ['name_asc', 'Tên A–Z'], ['name_desc', 'Tên Z–A'], ['oldest', 'Tài khoản cũ nhất']];

  // Spec admin03: a patient's detail carries the patient profile; show what the server returned.
  const patientProfileHtml = (u) => {
    const address = [u.hamlet_address, u.commune_address, u.city_address].filter(Boolean).join(', ');
    const insurance = [u.health_insurance_number, u.health_insurance_validate ? `hạn ${dateLabel(u.health_insurance_validate)}` : ''].filter(Boolean).join(' · ');
    const kin = [u.next_of_kin_name, u.next_of_kin_phone ? groupPhone(u.next_of_kin_phone) : ''].filter(Boolean).join(' · ');
    const rows = [['Năm sinh', u.year_of_birth], ['Nghề nghiệp', u.career], ['Dân tộc', u.ethnic], ['Nơi làm việc', u.work_place],
      ['Địa chỉ', address], ['Thẻ BHYT', insurance], ['Người nhà liên hệ', kin], ['Lần khám đầu', u.first_visit ? dateLabel(u.first_visit) : '']]
      .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '');
    return `<section class="admin-account-subsection" aria-labelledby="user-patient-title">
      <h3 id="user-patient-title">Hồ sơ bệnh nhân</h3>
      ${rows.length ? `<dl class="acc-profile">${rows.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`
        : '<p class="acc-note">Bệnh nhân chưa cập nhật hồ sơ cá nhân.</p>'}
    </section>`;
  };

  const assignmentHtml = (u, roleKey) => {
    if (['patient', 'admin'].includes(roleKey)) {
      return `<section class="admin-account-subsection" aria-labelledby="user-assignment-title">
        <h3 id="user-assignment-title">Phân công phòng khám</h3>
        <p class="acc-note">Tài khoản ${escapeHtml(roleNameById(u.role_id))} không làm việc tại phòng khám nên không cần phân công.</p>
      </section>`;
    }
    const assigned = Boolean(u.branch_id);
    const branch = branches.find((x) => Number(x.id) === Number(u.branch_id))?.name || (u.branch_id ? `Chi nhánh #${u.branch_id}` : '');
    const dept = allDepts.find((x) => Number(x.id) === Number(u.department_id))?.name || (u.department_id ? `Khoa #${u.department_id}` : '');
    const room = allRooms.find((x) => Number(x.id) === Number(u.room_id))?.name || (u.room_id ? `Phòng #${u.room_id}` : '');
    const step = (icon, label, value, empty) => `<li class="acc-assign-step${value ? '' : ' is-empty'}">
      <span class="acc-assign-icon">${accountGlyph(icon)}</span>
      <span class="acc-assign-copy"><small>${label}</small><strong>${escapeHtml(value || empty)}</strong></span></li>`;
    return `<section class="admin-account-subsection acc-assign" aria-labelledby="user-assignment-title">
      <div class="acc-section-head">
        <h3 id="user-assignment-title">Phân công phòng khám</h3>
        ${assigned ? '<button type="button" id="btn-assign-edit" class="btn btn-outline btn-sm" aria-controls="assign-form" aria-expanded="false">Đổi phân công</button>' : ''}
      </div>
      ${assigned
        ? `<ol class="acc-assign-path" aria-label="Vị trí công tác hiện tại">
            ${step('branch', 'Chi nhánh', branch, '')}${step('dept', 'Khoa', dept, 'Chưa gán khoa')}${step('room', 'Phòng khám', room, 'Chưa gán phòng cố định')}
          </ol>`
        : '<p class="acc-assign-empty">Nhân viên này chưa được phân công. Chọn chi nhánh và khoa để bắt đầu.</p>'}
      <form id="assign-form" class="acc-assign-form" ${assigned ? 'hidden' : ''} novalidate>
        <div id="assign-err" class="inline-notice notice-danger" role="alert" hidden></div>
        <div class="acc-assign-fields">${renderCascadeSelectsHtml('asg', u)}</div>
        <div class="acc-assign-actions">
          <small class="field-help">Đổi chi nhánh sẽ chọn lại khoa và phòng.</small>
          ${assigned ? '<button type="button" id="btn-assign-cancel" class="btn btn-outline btn-sm">Hủy</button>' : ''}
          <button type="submit" id="btn-save-assign" class="btn btn-primary btn-sm">Lưu phân công</button>
        </div>
      </form>
    </section>`;
  };

  const render = (keep=null, detailOnly=false) => {
    const totalPages = Math.max(1, Math.ceil(totalUsers / PAGE_LIMIT));
    const selRoleKey = selectedDetail ? roleKeyById(selectedDetail.role_id) : '';
    const isSelf = selectedDetail && Number(selectedDetail.user_id) === Number(appState.user.id);
    const staffRoles = roles.filter((r) => !['admin', 'patient'].includes(r.name));
    const nonAdminRoles = roles.filter((r) => r.name !== 'admin');
    const optionList = (list, value) => list.map(([key, label]) => `<option value="${escapeHtml(key)}"${String(value ?? '') === key ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');

    const html = `
      <div class="page-header admin-workspace-title">
        <div class="page-header-left">
          <p class="admin-section-label">Quản trị hệ thống</p>
          <h1 class="page-title">Tài khoản &amp; phân công</h1>
          <p class="page-subtitle">Quản lý quyền truy cập và phạm vi làm việc theo cơ sở.</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-add-user" class="btn btn-outline btn-sm">+ Thêm tài khoản</button>
          <button type="button" id="btn-add-staff" class="btn btn-primary btn-sm">+ Thêm nhân viên</button>
        </div>
      </div>

      <div class="split-grid admin-account-directory" id="u-results">
        <section class="card admin-account-list" aria-labelledby="u-list-title">
          <div class="card-header">
            <h2 id="u-list-title" class="card-title">Danh sách tài khoản</h2>
            <span class="badge badge-neutral" id="u-total" role="status" aria-atomic="true">${totalUsers} tài khoản</span>
          </div>
        <form id="u-filter" class="acc-search" role="search" aria-label="Tìm tài khoản">
          <div class="acc-search-box">
            <span class="acc-search-glyph">${adminIcon('search',17)}</span>
            <input id="u-keyword" type="search" maxlength="100" autocomplete="off" aria-label="Tìm theo tên, số điện thoại hoặc mã tài khoản" placeholder="Tìm theo tên, SĐT, mã TK" value="${escapeHtml(cache.keyword||'')}" />
          </div>
          <div class="acc-filter-row">
            <button type="button" id="u-filter-toggle" class="acc-filter-btn" aria-haspopup="true" aria-expanded="false" aria-controls="u-filter-pop">
              ${accountGlyph('filter')}<span>Bộ lọc</span><span class="acc-filter-count" id="u-filter-count" hidden></span>
            </button>
            <div class="acc-chips" id="u-chips" aria-live="polite"></div>
            <div id="u-filter-pop" class="acc-filter-pop" role="group" aria-label="Bộ lọc tài khoản" hidden>
              <label class="field" for="u-filter-role">Vai trò
                <select id="u-filter-role"><option value="all">Tất cả vai trò</option>
                  ${roles.map((r) => `<option value="${escapeHtml(r.id)}" ${String(cache.roleId) === String(r.id) ? 'selected' : ''}>${escapeHtml(roleLabelFromKey(r.name))}</option>`).join('')}
                </select></label>
              <label class="field" for="u-active">Trạng thái
                <select id="u-active">${optionList(statusOptions, cache.active)}</select></label>
              <label class="field" for="u-sort">Sắp xếp
                <select id="u-sort">${optionList(sortOptions, cache.sort)}</select></label>
              <div class="acc-filter-pop-actions">
                <button type="button" id="u-clear" class="btn btn-outline btn-sm">Xóa bộ lọc</button>
                <button type="button" id="u-filter-done" class="btn btn-primary btn-sm">Xong</button>
              </div>
            </div>
          </div>
        </form>
        <div id="u-list-body" aria-label="Kết quả tìm tài khoản">
          ${users.length === 0
              ? `<div class="empty-state">Không tìm thấy tài khoản. Thử tên khác, một phần số điện thoại hoặc xóa bộ lọc.</div>`
              : `<div class="card-list admin-account-rows">
                ${users.map((u) => {
                  const selected = String(u.user_id) === String(cache.selectedId);
                  return `<button type="button" class="list-card admin-account-row ${selected ? 'selected' : ''}" data-select-user="${escapeHtml(u.user_id)}" aria-pressed="${selected}" aria-controls="user-detail-panel">
                    <span class="admin-account-avatar" aria-hidden="true">${escapeHtml(initialsFor(u))}</span>
                    <span class="admin-account-row-copy"><strong>${escapeHtml(u.full_name)}</strong>
                    <small>${escapeHtml(roleNameById(u.role_id))} · <span class="acc-num">${escapeHtml(maskPhone(u.phone))}</span> · <span class="acc-num">#${escapeHtml(u.user_id)}</span></small></span>
                    ${userStatus(u)}
                    <span class="admin-account-mobile-arrow">${adminIcon('arrow',16)}</span>
                  </button>`;
                }).join('')}
              </div>`}
          <nav class="pagination" aria-label="Phân trang tài khoản">
            <span>Trang ${cache.page}/${totalPages} (Tổng ${totalUsers})</span>
            ${paginationControls('u', cache.page, totalPages)}
          </nav>
        </div>
        </section>

        <section class="card admin-account-detail" id="user-detail-panel" aria-label="Chi tiết tài khoản">
          ${
            selectedDetail
              ? `
            <p class="admin-section-label">Chi tiết tài khoản</p>
            <div class="admin-account-detail-head">
              <span class="admin-account-avatar" aria-hidden="true">${escapeHtml(initialsFor(selectedDetail))}</span>
              <div class="admin-account-detail-identity"><h2 class="card-title" tabindex="-1">${escapeHtml(selectedDetail.full_name)}</h2>
                <p class="acc-meta"><span class="acc-role-chip">${escapeHtml(roleNameById(selectedDetail.role_id))}</span>${isSelf ? '<span class="acc-self">Tài khoản của bạn</span>' : ''}</p>
              </div>
              ${userStatus(selectedDetail,true)}
            </div>
            <section class="admin-account-subsection" aria-labelledby="user-account-info">
              <h3 id="user-account-info">Thông tin tài khoản</h3>
              <dl class="acc-facts">
                ${fact('phone', 'Số điện thoại', `<span class="acc-num">${escapeHtml(groupPhone(selectedDetail.phone))}</span>`, 'Chỉ quản trị viên xem được')}
                ${fact('gender', 'Giới tính', escapeHtml(genderLabel(selectedDetail.gender)))}
                ${fact('id', 'Mã tài khoản', `<span class="acc-num">#${escapeHtml(selectedDetail.user_id)}</span>`)}
                ${fact('clock', 'Ngày tạo', `<span class="acc-num">${escapeHtml(dateLabel(selectedDetail.created_at))}</span>`)}
              </dl>
            </section>
            ${selRoleKey === 'patient' ? patientProfileHtml(selectedDetail) : ''}
            ${assignmentHtml(selectedDetail, selRoleKey)}
            <div class="admin-account-detail-actions">
              <button type="button" id="btn-edit-user" class="btn btn-outline btn-sm">Sửa thông tin</button>
              ${!isSelf ? `<span class="acc-actions-end">
                <button type="button" id="btn-toggle-active" class="btn btn-outline btn-sm">${Number(selectedDetail.is_active) === 1 ? 'Ngừng hoạt động' : 'Kích hoạt lại'}</button>
                <button type="button" id="btn-del-user" class="btn btn-danger-soft btn-sm">Xóa tài khoản</button>
              </span>` : ''}
            </div>
          `
              : `<p class="admin-section-label">Chi tiết tài khoản</p><div class="empty-state acc-detail-empty">${adminIcon('accounts',28)}<span>Chọn một tài khoản trong danh sách để xem chi tiết và phân công.</span></div>`
          }
        </section>
      </div>
    `;

    if(keep && keep.isConnected){
      const dom=document.createElement('template');dom.innerHTML=html;
      // Leave the live form mounted to retain focus, caret and composition.
      if(!detailOnly)root.querySelector('#u-list-body').replaceWith(dom.content.querySelector('#u-list-body'));
      root.querySelector('#user-detail-panel').replaceWith(dom.content.querySelector('#user-detail-panel'));
      root.querySelector('#u-total').textContent = `${totalUsers} tài khoản`;
    } else {root.innerHTML=html;focusHeadingOrMain();}
    if(!keep){
    const filter=root.querySelector('#u-filter');
    const kw=filter.querySelector('#u-keyword'), role=filter.querySelector('#u-filter-role'),active=filter.querySelector('#u-active'),order=filter.querySelector('#u-sort');
    const pop=filter.querySelector('#u-filter-pop'), toggle=filter.querySelector('#u-filter-toggle');
    // Active filters stay visible as removable chips under the search box, so a closed popup hides nothing.
    const syncChips=()=>{
      const chips=[];
      if(role.value!=='all')chips.push(['role',role.selectedOptions[0]?.textContent||'']);
      if(active.value)chips.push(['active',active.selectedOptions[0]?.textContent||'']);
      if(order.value)chips.push(['sort','Sắp xếp: '+(order.selectedOptions[0]?.textContent||'')]);
      filter.querySelector('#u-chips').innerHTML=chips.map(([key,label])=>`<button type="button" class="acc-chip" data-chip="${key}" aria-label="Bỏ lọc ${escapeHtml(label)}">${escapeHtml(label)}<span aria-hidden="true">×</span></button>`).join('');
      const count=filter.querySelector('#u-filter-count');count.textContent=String(chips.length);count.hidden=!chips.length;
      toggle.classList.toggle('is-active',chips.length>0);
    };
    const apply=(clear=false,immediate=false)=>{
      if(clear){kw.value=order.value=active.value='';role.value='all';kw.dispatchEvent(new Event('live-search-reset'));}
      cache.keyword=kw.value;cache.roleId=role.value;cache.active=active.value;cache.sort=order.value;cache.page=1;cache.selectedId=null;
      syncChips();
      live.schedule(null,{immediate});
    };
    const setPop=(open,focus=true)=>{
      pop.hidden=!open;toggle.setAttribute('aria-expanded',String(open));
      if(open&&focus)role.focus();
    };
    closeUserFilters=()=>{
      const focusWasInside=pop.contains(document.activeElement);
      setPop(false,false);
      return focusWasInside;
    };
    toggle.addEventListener('click',()=>setPop(pop.hidden));
    filter.querySelector('#u-filter-done').addEventListener('click',()=>{setPop(false);toggle.focus();});
    pop.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setPop(false);toggle.focus();}});
    const outside=e=>{
      if(!filter.isConnected){document.removeEventListener('pointerdown',outside,true);return;}
      if(!pop.hidden&&!pop.contains(e.target)&&!toggle.contains(e.target))setPop(false,false);
    };
    document.addEventListener('pointerdown',outside,true);
    filter.querySelector('#u-chips').addEventListener('click',e=>{
      const chip=e.target.closest('[data-chip]');if(!chip)return;
      ({role:()=>{role.value='all';},active:()=>{active.value='';},sort:()=>{order.value='';}})[chip.dataset.chip]?.();
      apply(false,true);kw.focus();
    });
    kw.addEventListener('keydown',e=>{if(e.key==='Escape'&&kw.value){e.preventDefault();kw.value='';kw.dispatchEvent(new Event('live-search-reset'));apply(false,true);}});
    filter.addEventListener('submit',e=>{e.preventDefault();apply(false,true);});
    bindSearchInput(kw,()=>apply());
    filter.addEventListener('change',e=>{if(e.target.matches('select'))apply(false,true);});
    filter.querySelector('#u-clear').addEventListener('click',()=>apply(true,true));
    syncChips();
    }

    async function selectUser(id){
      const panel=root.querySelector('#user-detail-panel'), seq=++detailSequence;
      if (!panel) return;
      cache.selectedId=id;selectedDetail=null;
      for(const row of root.querySelectorAll('[data-select-user]')){
        const active=row.dataset.selectUser===id;
        row.classList.toggle('selected',active);row.setAttribute('aria-pressed',String(active));
      }
      panel.setAttribute('aria-busy','true');panel.innerHTML=searchSpinner('Đang tải chi tiết tài khoản…');
      const result=await apiRequest('/api/admin/users/'+encodeURIComponent(id),{signal:AbortSignal.timeout(10000)});
      if(seq!==detailSequence||!panel.isConnected||cache.selectedId!==id)return;
      panel.removeAttribute('aria-busy');
      if(!result.ok || !result.data){
        panel.innerHTML='<p role="alert">Không tải được chi tiết tài khoản.</p><button type="button" class="btn btn-outline">Thử lại</button>';
        panel.querySelector('button').onclick=()=>selectUser(id);return;
      }
      selectedDetail=result.data;
      render(root.querySelector('#u-filter'),true);
    }
    if(!detailOnly){
    root.querySelectorAll('[data-select-user]').forEach(el=>{
      el.addEventListener('click',()=>selectUser(el.dataset.selectUser));
    });

    bindPageJump(root,'u',async page=>{cache.page=page; await load(); root.querySelector('#u-page-number')?.focus();});
    root.querySelector('#u-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });
    root.querySelector('#u-next')?.addEventListener('click', async () => {
      cache.page = Math.min(totalPages, cache.page + 1);
      await load();
    });

    }
    if (selectedDetail && !['patient', 'admin'].includes(selRoleKey)) {
      const assignForm = root.querySelector('#assign-form');
      wireCascadeSelects(assignForm, 'asg');
      const editAssign = root.querySelector('#btn-assign-edit');
      const showAssignForm = (open) => {
        assignForm.hidden = !open;
        editAssign.hidden = open;
        editAssign.setAttribute('aria-expanded', String(open));
        root.querySelector('.acc-assign-path')?.classList.toggle('is-editing', open);
        if (open) assignForm.querySelector('#asg-branch').focus();
        else { root.querySelector('#assign-err').hidden = true; editAssign.focus(); }
      };
      editAssign?.addEventListener('click', () => showAssignForm(true));
      root.querySelector('#btn-assign-cancel')?.addEventListener('click', () => showAssignForm(false));
      assignForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#assign-err');
        err.hidden = true;
        const brVal = assignForm.querySelector('#asg-branch').value;
        const depVal = assignForm.querySelector('#asg-dep').value;
        const rmVal = assignForm.querySelector('#asg-room').value;
        if (!brVal || !depVal) {
          err.textContent = 'Vui lòng chọn đầy đủ Chi nhánh và Khoa.';
          err.hidden = false;
          return;
        }
        const res = await apiRequest(`/api/admin/users/${encodeURIComponent(selectedDetail.user_id)}/assign`, {
          method: 'PUT',
          body: {
            branch_id: Number(brVal),
            department_id: Number(depVal),
            room_id: rmVal ? Number(rmVal) : null,
          },
        });
        if (!res.ok) {
          err.textContent = res.message;
          err.hidden = false;
          return;
        }
        showToast('Đã lưu phân công nhân viên', 'success');
        await load();
      });
    }

    root.querySelector('#btn-edit-user')?.addEventListener('click', (e) => {
      const canChangeRole = !isSelf && selRoleKey !== 'patient' && selRoleKey !== 'admin';
      openDialog({
        title: `Sửa tài khoản: ${selectedDetail.full_name}`,
        dismissOnBackdrop: true,
        opener: e.currentTarget,
        bodyHtml: `
          <div id="eu-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="eu-name">Họ tên <span class="req-mark">*</span></label><input id="eu-name" type="text" value="${escapeHtml(selectedDetail.full_name)}" /></div>
            <div class="field">
              <label for="eu-gender">Giới tính</label>
              <select id="eu-gender">
                <option value="female" ${selectedDetail.gender === 'female' ? 'selected' : ''}>Nữ</option>
                <option value="male" ${selectedDetail.gender === 'male' ? 'selected' : ''}>Nam</option>
                ${appState.nativeSchema ? '' : `<option value="other" ${selectedDetail.gender === 'other' ? 'selected' : ''}>Khác</option>`}
              </select>
            </div>
            ${
              canChangeRole
                ? `
              <div class="field">
                <label for="eu-role">Vai trò nhân viên</label>
                <select id="eu-role">
                  ${staffRoles
                    .map((r) => `<option value="${escapeHtml(r.id)}" ${Number(r.id) === Number(selectedDetail.role_id) ? 'selected' : ''}>${escapeHtml(roleLabelFromKey(r.name))}</option>`)
                    .join('')}
                </select>
              </div>
            `
                : ''
            }
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu thay đổi',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const body = {
                full_name: dlg.querySelector('#eu-name').value.trim(),
                gender: dlg.querySelector('#eu-gender').value,
              };
              const roleSel = dlg.querySelector('#eu-role');
              if (roleSel && Number(roleSel.value) !== Number(selectedDetail.role_id)) {
                body.role_id = Number(roleSel.value);
              }
              const res = await apiRequest(`/api/admin/users/${encodeURIComponent(selectedDetail.user_id)}`, {
                method: 'PUT',
                body,
              });
              if (!res.ok) {
                const err = dlg.querySelector('#eu-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              showToast('Đã cập nhật tài khoản', 'success');
              await load();
            },
          },
        ],
      });
    });

    root.querySelector('#btn-toggle-active')?.addEventListener('click', async (e) => {
      const nextActive = Number(selectedDetail.is_active) === 1 ? 0 : 1;
      const ok = await confirmDialog({
        title: nextActive ? 'Kích hoạt lại tài khoản?' : 'Ngừng hoạt động tài khoản?',
        message: nextActive ? 'Tài khoản này sẽ có thể đăng nhập lại.' : 'Tài khoản này sẽ không thể đăng nhập cho đến khi được kích hoạt lại.',
        subject: {
          name: selectedDetail.full_name,
          detail: roleNameById(selectedDetail.role_id),
          initials: selectedDetail.full_name.trim().split(/\s+/u).slice(-2).map((word) => [...word][0]).join('').toLocaleUpperCase('vi'),
        },
        confirmLabel: nextActive ? 'Kích hoạt lại' : 'Ngừng hoạt động',
        danger: !nextActive,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/admin/users/${encodeURIComponent(selectedDetail.user_id)}`, {
        method: 'PUT',
        body: { is_active: nextActive },
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      showToast('Đã cập nhật trạng thái tài khoản', 'success');
      await load();
    });

    root.querySelector('#btn-del-user')?.addEventListener('click', async (e) => {
      const ok = await confirmDialog({
        title: 'Xóa tài khoản?',
        message: appState.nativeSchema
          ? `Xóa tài khoản "${selectedDetail.full_name}" (${roleNameById(selectedDetail.role_id)})? Tài khoản, phiên đăng nhập và thiết bị nhận thông báo sẽ bị xóa vĩnh viễn; hồ sơ bệnh án và dữ liệu y tế vẫn được giữ lại.`
          : `Xóa mềm tài khoản "${selectedDetail.full_name}" (${roleNameById(selectedDetail.role_id)})? Tài khoản sẽ ngừng truy cập ngay lập tức.`,
        confirmLabel: 'Xóa tài khoản',
        danger: true,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/admin/users/${encodeURIComponent(selectedDetail.user_id)}`, { method: 'DELETE' });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      showToast(appState.nativeSchema ? 'Đã xóa tài khoản' : 'Đã xóa mềm tài khoản', 'success');
      cache.selectedId = null;
      await load();
    });

    // Create Staff (/api/auth/create-staff)
    if(!keep)root.querySelector('#btn-add-staff').addEventListener('click', (e) => {
      const defBr = branches[0]?.id || '';
      const defDep = allDepts.find((d) => String(d.branch_id) === String(defBr))?.id || '';
      const defRm = allRooms.find((r) => String(r.department_id) === String(defDep))?.id || '';
      openDialog({
        title: 'Thêm nhân viên mới',
        opener: e.currentTarget,
        bodyHtml: `
          <div id="stf-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="stf-name">Họ tên <span class="req-mark">*</span></label><input id="stf-name" type="text" placeholder="VD: ĐD Linh" /></div>
            <div class="two-col-grid">
              <div class="field"><label for="stf-phone">Số điện thoại <span class="req-mark">*</span></label><input id="stf-phone" type="tel" placeholder="VD: 0900000002" /></div>
              <div class="field">
                <label for="stf-gender">Giới tính</label>
                <select id="stf-gender">
                  <option value="female">Nữ</option>
                  <option value="male">Nam</option>
                  ${appState.nativeSchema ? '' : '<option value="other">Khác</option>'}
                </select>
              </div>
            </div>
            <div class="two-col-grid">
              <div class="field">
                <label for="stf-role">Vai trò <span class="req-mark">*</span></label>
                <select id="stf-role">
                  ${staffRoles.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(roleLabelFromKey(r.name))}</option>`).join('')}
                </select>
              </div>
              <div class="field"><label for="stf-pwd">Mật khẩu khởi tạo <span class="req-mark">*</span></label><input id="stf-pwd" type="password" placeholder="Tối thiểu 6 ký tự" /></div>
            </div>
            <section class="modal-subgroup form-stack" aria-labelledby="stf-assignment-heading">
              <h3 id="stf-assignment-heading">Phân công cơ sở</h3>
              ${renderCascadeSelectsHtml('stf', { branch_id: defBr, department_id: defDep, room_id: defRm })}
            </section>
          </div>
        `,
        onMount: (dlg) => wireCascadeSelects(dlg, 'stf'),
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Tạo nhân viên',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const brVal = dlg.querySelector('#stf-branch').value;
              const depVal = dlg.querySelector('#stf-dep').value;
              const rmVal = dlg.querySelector('#stf-room').value;
              const err = dlg.querySelector('#stf-err');
              err.hidden = true;
              if (!brVal || !depVal) {
                err.textContent = 'Vui lòng chọn Chi nhánh và Khoa.';
                err.hidden = false;
                return true;
              }
              const res = await apiRequest('/api/auth/create-staff', {
                method: 'POST',
                body: {
                  full_name: dlg.querySelector('#stf-name').value.trim(),
                  phone: dlg.querySelector('#stf-phone').value.trim(),
                  gender: dlg.querySelector('#stf-gender').value,
                  role_id: Number(dlg.querySelector('#stf-role').value),
                  password: dlg.querySelector('#stf-pwd').value,
                  branch_id: Number(brVal),
                  department_id: Number(depVal),
                  room_id: rmVal ? Number(rmVal) : null,
                },
              });
              if (!res.ok) {
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              cache.selectedId = String(res.data.user_id);
              showToast('Đã tạo nhân viên và lưu phân công', 'success');
              await load();
            },
          },
        ],
      });
    });

    // General accounts do not receive a clinic assignment here.
    if(!keep)root.querySelector('#btn-add-user').addEventListener('click', (e) => {
      openDialog({
        title: 'Thêm tài khoản',
        opener: e.currentTarget,
        bodyHtml: accountFormHtml(nonAdminRoles,appState.nativeSchema),
        onMount: wireAccountForm,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Tạo tài khoản',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              if (!validateAccountForm(dlg)) return true;
              const res = await apiRequest('/api/admin/users', {method:'POST',body:accountFormValues(dlg)});
              if (!res.ok) {
                accountServerError(dlg,res);
                return true;
              }
              cache.selectedId = String(res.data.user_id);
              showToast('Đã tạo tài khoản mới', 'success');
              await load();
            },
          },
        ],
      });
    });
  };

  await load();
}

// =========================================================================
// 3. Roles & Permissions (9 real APIs · A3)
// =========================================================================
export async function renderAdminRolesView(root) {
  clearDirtyGuard();
  const positions = {};
  const tabs = [['matrix','Ma trận quyền'], ['assignment','Vai trò'], ['catalog','Danh mục quyền']];
  let activeTab = 'matrix', firstRender = true;
  const panelAttrs = key => `id="ar-panel-${key}" role="tabpanel" aria-labelledby="ar-tab-${key}" tabindex="0" ${activeTab === key ? '' : 'hidden'}`;
  const pageOf = adminPages(root,positions);
  const NAME_RULE = /^[a-z][a-z0-9_]*$/;
  let roles = [], permissions = [], roleTree = false;
  let grants = new Map();
  const roleGrantReads = new Map();
  const roleLabel = r => roleLabelFromKey(r?.name || '');
  const permTitle = p => p.description || p.name;
  const grantSet = roleId => { const rows = grants.get(String(roleId)); return rows ? new Set(rows.map(g => String(g.permission_id))) : null; };
  const usageOf = permId => roles.filter(r => grantSet(r.id)?.has(String(permId))).length;
  const initialOf = r => [...roleLabel(r).trim()][0]?.toLocaleUpperCase('vi') || '?';
  const searchGlyph = adminIcon('search',16);
  const readGrants = async (roleId, options = {}) => {
    const key = String(roleId), readNumber = (roleGrantReads.get(key) || 0) + 1;
    roleGrantReads.set(key, readNumber);
    const res = await apiRequest(`/api/role_permissions/role/${encodeURIComponent(roleId)}`, options);
    const rows = res.ok && Array.isArray(res.data) ? res.data : null;
    if (readNumber === roleGrantReads.get(key)) grants.set(key, rows);
    return rows;
  };

  const load = async (focusRoleId = null) => {
    if(!root.querySelector('.admin-role-tabs'))root.innerHTML = renderSkeleton('Đang tải vai trò & quyền...');
    const marker = root.firstElementChild;
    const current = () => root.firstElementChild === marker && location.pathname === '/admin/roles';
    const options = { signal: AbortSignal.timeout(10000) };
    const [rRes, pRes] = await Promise.all([apiRequest('/api/roles', options), apiRequest('/api/permissions', options)]);
    if (!current()) return;
    if (!rRes.ok || !pRes.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger" role="alert">${escapeHtml(rRes.message || pRes.message)}</div>`;
      return;
    }
    roles = Array.isArray(rRes.data) ? newestCreatedRows(rRes.data) : [];
    permissions = Array.isArray(pRes.data) ? newestCreatedRows(pRes.data) : [];
    roleTree = rRes.roleTree === true;
    // Spec roleperm02 per role: counts on cards and the matrix come from assigned rows, never from a role name.
    grants = new Map();
    await Promise.all(roles.map(r => readGrants(r.id, options)));
    if (!current()) return;
    if (focusRoleId != null) {
      const index = roles.findIndex(r => String(r.id) === String(focusRoleId));
      if (index >= 0) positions['ar-roles'] = 1 + Math.floor(index / 8);
    }
    render();
  };

  const render = () => {
    const matrixRoles = (() => {
      const core = ['admin', 'doctor', 'nurse', 'patient'].map(name => roles.find(r => r.name === name)).filter(Boolean);
      return core.length ? core : roles.slice(0, 4);
    })();
    const rolePage = pageOf('ar-roles', roles, 'Phân trang vai trò');
    const permPage = pageOf('ar-perms', permissions, 'Phân trang danh mục quyền');
    const matrixPage = pageOf('ar-matrix', permissions, 'Phân trang ma trận quyền', 8);
    const matrixCell = (permissionId, roleId) => {
      const assigned = grantSet(roleId);
      if (!assigned) return '<span class="ar-cell-unknown" title="Không tải được dữ liệu">?</span><span class="sr-only">Chưa xác minh</span>';
      if (!assigned.has(String(permissionId))) return '<span class="ar-cell-off" aria-hidden="true"></span><span class="sr-only">Chưa cấp</span>';
      return `<span class="admin-matrix-tick">${adminIcon('check',15)}<span class="sr-only">Đã cấp</span></span>`;
    };
    const countLabel = roleId => { const set = grantSet(roleId); return set ? `${set.size}/${permissions.length} quyền` : 'Chưa tải được'; };
    const countShort = roleId => { const set = grantSet(roleId); return set ? String(set.size) : '?'; };
    root.innerHTML = `
      <div class="page-header admin-workspace-title">
        <div class="page-header-left">
          <p class="admin-section-label">Quản trị hệ thống</p>
          <h1 class="page-title">Vai trò &amp; quyền</h1>
          <p class="page-subtitle">Kiểm tra quyền đã cấp cho từng vai trò trước khi phân công.</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-add-role" class="btn btn-outline btn-sm">+ Thêm vai trò</button>
          <button type="button" id="btn-add-perm" class="btn btn-primary btn-sm">+ Thêm quyền</button>
        </div>
      </div>

      <div class="admin-roles-workspace">
        <div class="admin-role-tabs" role="tablist" aria-label="Nội dung quản lý quyền">
          ${tabs.map(([key,label])=>{
            const count = key === 'assignment' ? roles.length : key === 'catalog' ? permissions.length : null;
            return `<button type="button" role="tab" id="ar-tab-${key}" aria-controls="ar-panel-${key}" aria-selected="${activeTab === key}" tabindex="${activeTab === key ? 0 : -1}" data-ar-tab="${key}">${label}${count == null ? '' : `<span class="ar-tab-count">${count}</span>`}</button>`;
          }).join('')}
        </div>

      <section class="card admin-role-matrix" ${panelAttrs('matrix')}>
        <div class="ar-panel-head">
          <div><h2 id="role-matrix-title" class="card-title">Ma trận quyền</h2>
          <p class="field-help">Quyền nào đang cấp cho vai trò nào. Bấm tên vai trò để mở phân quyền của vai trò đó.</p></div>
        </div>
        ${matrixPage.items.length && matrixRoles.length ? `
          <div class="table-wrap" role="region" aria-label="Cuộn bảng ma trận quyền" tabindex="0">
            <table class="data-table ar-matrix-table">
              <thead><tr><th scope="col">Quyền</th>${matrixRoles.map(r => `<th scope="col">
                <button type="button" class="ar-matrix-role" data-open-role="${escapeHtml(r.id)}" aria-haspopup="dialog" aria-expanded="false">${escapeHtml(roleLabel(r))}<small>${escapeHtml(countLabel(r.id))}</small></button></th>`).join('')}</tr></thead>
              <tbody>${matrixPage.items.map(p => `<tr><th scope="row"><strong>${escapeHtml(permTitle(p))}</strong>${p.description ? `<small>${escapeHtml(p.name)}</small>` : ''}</th>
                ${matrixRoles.map(r => `<td data-matrix-role="${escapeHtml(r.id)}" data-matrix-permission="${escapeHtml(p.id)}">${matrixCell(p.id, r.id)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
          ${matrixPage.nav}
        ` : '<div class="empty-state">Chưa có dữ liệu vai trò và quyền.</div>'}
      </section>

      <section class="card admin-role-management" ${panelAttrs('assignment')}>
        ${roles.length ? `<div class="ar-role-pane" aria-labelledby="ar-role-pane-title">
            <div class="ar-pane-title"><h2 id="ar-role-pane-title" class="card-title">Vai trò</h2><span class="ar-tab-count">${roles.length}</span></div>
            <p class="field-help ar-role-help">Chọn một vai trò để xem và cấp quyền trong hộp thoại.</p>
            <ul class="ar-role-list">
              ${rolePage.items.map(r => `<li><button type="button" class="ar-role-item" data-pick-role="${escapeHtml(r.id)}" aria-haspopup="dialog" aria-expanded="false">
                  <span class="ar-role-avatar" aria-hidden="true">${escapeHtml(initialOf(r))}</span>
                  <span class="ar-role-item-copy"><strong>${escapeHtml(roleLabel(r))}</strong><small>${escapeHtml(r.description || r.name)}</small></span>
                  <span class="ar-role-item-count" data-role-count title="Số quyền đang cấp">${escapeHtml(countShort(r.id))}</span>
                </button></li>`).join('')}
            </ul>
            ${rolePage.nav}
        </div>` : '<div class="empty-state">Chưa có vai trò nào.</div>'}
      </section>

      <section class="card admin-role-catalog" ${panelAttrs('catalog')}>
        <div class="ar-panel-head"><div><h2 class="card-title">Danh mục quyền hệ thống (${permissions.length})</h2>
          <p class="field-help">Định danh quyền dùng trong hệ thống. Xóa một quyền sẽ gỡ nó khỏi mọi vai trò đang được cấp.</p></div></div>
        ${permissions.length === 0 ? '<div class="empty-state">Chưa có quyền nào trong danh mục.</div>' : `
          <ul class="ar-perm-list">
            ${permPage.items.map(p => {
              const used = usageOf(p.id);
              return `<li class="ar-perm-row">
                <div class="ar-perm-copy"><strong>${escapeHtml(permTitle(p))}</strong><span class="ar-code">${escapeHtml(p.name)}</span></div>
                <span class="ar-perm-usage${used ? '' : ' is-unused'}">${used ? `Cấp cho ${used} vai trò` : 'Chưa cấp cho vai trò nào'}</span>
                <span class="ar-perm-actions">
                  <button type="button" class="btn btn-outline btn-sm" data-edit-perm="${escapeHtml(p.id)}">Sửa</button>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-del-perm="${escapeHtml(p.id)}">Xóa</button>
                </span>
              </li>`;
            }).join('')}
          </ul>${permPage.nav}`}
      </section>
      </div>
    `;

    if (firstRender) { firstRender = false; focusHeadingOrMain(); }

    // Switching tabs never remounts controls or loses a pager position.
    const tabButtons = [...root.querySelectorAll('[data-ar-tab]')];
    const selectTab = key => {
      activeTab = key;
      for (const button of tabButtons) {
        const selected = key === button.dataset.arTab;
        button.tabIndex = selected ? 0 : -1;
        button.setAttribute('aria-selected',String(selected));
        root.querySelector('#'+button.getAttribute('aria-controls')).hidden = !selected;
      }
    };
    tabButtons.forEach((button, index) => {
      button.addEventListener('click',()=>selectTab(button.dataset.arTab));
      button.addEventListener('keydown', e=>{
        const last = tabButtons.length - 1;
        const next = {ArrowRight:(index+1) % tabButtons.length, ArrowLeft:(index+last) % tabButtons.length, Home:0, End:last}[e.key];
        if (next === undefined) return;
        e.preventDefault();
        selectTab(tabButtons[next].dataset.arTab);
        tabButtons[next].focus();
      });
    });
    for (const page of [matrixPage,rolePage,permPage]) page.bind(render);

    // Counts and ticks follow a role's fresh grants without remounting the page.
    const refreshRoleViews = roleId => {
      const id = String(roleId), label = countLabel(id);
      root.querySelectorAll(`[data-matrix-role="${CSS.escape(id)}"]`).forEach(cell => { cell.innerHTML = matrixCell(cell.dataset.matrixPermission, id); });
      root.querySelectorAll(`[data-open-role="${CSS.escape(id)}"] small`).forEach(el => { el.textContent = label; });
      const count = root.querySelector(`[data-pick-role="${CSS.escape(id)}"] [data-role-count]`);
      if (count) count.textContent = countShort(id);
      root.querySelectorAll('.ar-perm-row').forEach(row => {
        const permId = row.querySelector('[data-edit-perm]').dataset.editPerm, used = usageOf(permId), tag = row.querySelector('.ar-perm-usage');
        tag.textContent = used ? `Cấp cho ${used} vai trò` : 'Chưa cấp cho vai trò nào';
        tag.classList.toggle('is-unused', !used);
      });
    };

    const openRolePermissions = (roleId, opener) => {
      const role = roles.find(r => String(r.id) === String(roleId));
      if (!role || root.querySelector('#ar-grant-pane[open]')) return;
      const locked = role.name === 'admin';
      let draft = null, grantView = 'all', grantKeyword = '', saving = false;
      const ensureDraft = () => {
        const set = grantSet(role.id);
        if (!set) { draft = null; return null; }
        if (!draft) draft = {original:set, checked:new Set(set)};
        return draft;
      };
      const pendingChanges = () => draft
        ? { add: [...draft.checked].filter(id => !draft.original.has(id)), remove: [...draft.original].filter(id => !draft.checked.has(id)) }
        : { add: [], remove: [] };
      const pane = document.createElement('dialog');
      pane.id = 'ar-grant-pane';
      pane.className = 'ar-role-dialog';
      pane.setAttribute('aria-labelledby', 'ar-grant-dialog-title');
      pane.setAttribute('aria-describedby', 'ar-grant-title');
      const parent = role.parent_role_id ? roles.find(x => String(x.id) === String(role.parent_role_id)) : null;
      const views = [['all','Tất cả'],['on','Đã cấp'],['off','Chưa cấp']];
      pane.innerHTML = `
        <header class="ar-role-dialog-header">
          <h2 id="ar-grant-dialog-title">Xem và cấp quyền</h2>
          <button type="button" class="icon-btn" data-ar-close aria-label="Đóng hộp thoại">×</button>
        </header>
        <div data-ar-grant-content>
        <div class="ar-grant-head">
          <span class="ar-role-avatar is-lg" aria-hidden="true">${escapeHtml(initialOf(role))}</span>
          <div class="ar-grant-identity">
            <h3 id="ar-grant-title">${escapeHtml(roleLabel(role))}</h3>
            <p class="ar-grant-meta">${roleLabel(role) === role.name ? '' : `<span class="ar-code">${escapeHtml(role.name)}</span>`}${parent ? `<span>Thuộc ${escapeHtml(roleLabel(parent))}</span>` : ''}</p>
            <p class="ar-grant-desc">${escapeHtml(role.description || 'Chưa có mô tả.')}</p>
          </div>
          <div class="ar-grant-stat"><strong data-grant-stat>${escapeHtml(countShort(role.id))}<span>/${permissions.length}</span></strong><small>quyền đang cấp</small></div>
        </div>
        <div class="ar-grant-tools">
          <label class="ar-grant-search"><span aria-hidden="true">${searchGlyph}</span>
            <input type="search" id="ar-grant-q" maxlength="100" autocomplete="off" placeholder="Tìm quyền theo tên hoặc mã" aria-label="Tìm quyền theo tên hoặc mã"></label>
          <div class="ar-seg" role="group" aria-label="Lọc theo trạng thái cấp">
            ${views.map(([key,label]) => `<button type="button" data-grant-view="${key}" aria-pressed="${key === 'all'}">${label} <span data-count="${key}"></span></button>`).join('')}
          </div>
        </div>
        ${locked ? '<p class="ar-grant-note">Quyền đã cấp cho Quản trị không thể thu hồi; bạn chỉ có thể cấp thêm.</p>' : ''}
        <div id="ar-grant-err" class="inline-notice notice-danger" role="alert" hidden></div>
        <p id="ar-grant-success" class="inline-notice notice-success" role="status" hidden></p>
        <div id="ar-grant-results" class="ar-grant-list-wrap"></div>
        <div class="ar-grant-bar" id="ar-grant-bar">
          <p class="ar-grant-summary" id="ar-grant-summary" role="status"></p>
          <button type="button" id="ar-grant-reset" class="btn btn-outline btn-sm">Hoàn tác</button>
          <button type="button" id="ar-grant-save" class="btn btn-primary btn-sm">Lưu thay đổi</button>
        </div>
        </div>
        <section data-ar-discard hidden aria-labelledby="ar-discard-title">
          <h3 id="ar-discard-title">Bỏ thay đổi chưa lưu?</h3>
          <p id="ar-discard-message" data-ar-discard-message></p>
          <div class="ar-discard-actions">
            <button type="button" class="btn btn-outline" data-ar-keep>Tiếp tục chỉnh</button>
            <button type="button" class="btn btn-danger" data-ar-discard-ok>Bỏ thay đổi</button>
          </div>
        </section>`;
      const content = pane.querySelector('[data-ar-grant-content]');
      const discard = pane.querySelector('[data-ar-discard]');
      const closeButton = pane.querySelector('[data-ar-close]');
      let beforeDiscard = null;
      const returnToDraft = () => {
        discard.hidden = true; content.hidden = false;
        pane.setAttribute('aria-labelledby', 'ar-grant-dialog-title');
        pane.setAttribute('aria-describedby','ar-grant-title');
        (beforeDiscard?.isConnected ? beforeDiscard : pane.querySelector('#ar-grant-q')).focus();
      };
      const requestClose = () => {
        if (saving) return;
        if (!discard.hidden) { returnToDraft(); return; }
        const {add,remove} = pendingChanges();
        const count = add.length + remove.length;
        if (!count) { pane.close(); return; }
        beforeDiscard = document.activeElement;
        content.hidden = true; discard.hidden = false;
        pane.setAttribute('aria-labelledby', 'ar-discard-title');
        pane.setAttribute('aria-describedby','ar-discard-message');
        discard.querySelector('[data-ar-discard-message]').textContent =
          `Bạn còn ${count} thay đổi chưa lưu cho ${roleLabel(role)}.`;
        discard.querySelector('[data-ar-keep]').focus();
      };
      closeButton.addEventListener('click', requestClose);
      pane.addEventListener('cancel', event => { event.preventDefault(); requestClose(); });
      // Firefox/Chromium may first clear a focused search field on Escape.
      // Keep a single dialog-dismiss action regardless of focused control.
      pane.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation(); requestClose(); return;
        }
        if (event.key !== 'Tab') return;
        const controls = [...pane.querySelectorAll('button, input')].filter(el =>
          !el.disabled && !el.closest('[inert]') && el.getClientRects().length);
        if (!controls.length) { event.preventDefault(); return; }
        const active = document.activeElement, first = controls[0], last = controls.at(-1);
        if (event.shiftKey && (active === first || !controls.includes(active))) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (active === last || !controls.includes(active))) {
          event.preventDefault(); first.focus();
        }
      }, true);
      discard.querySelector('[data-ar-keep]').onclick = returnToDraft;
      discard.querySelector('[data-ar-discard-ok]').onclick = () => pane.close();
      pane.addEventListener('close', () => {
        pane.remove();
        if (!opener.isConnected) return;
        opener.setAttribute('aria-expanded', 'false');
        opener.focus({preventScroll:true});
      }, {once:true});
      const drawGrants = (focusPerm = null) => {
        const out = pane.querySelector('#ar-grant-results');
        const d = ensureDraft();
        pane.querySelector('[data-grant-stat]').firstChild.textContent = countShort(role.id);
        const save = pane.querySelector('#ar-grant-save'), reset = pane.querySelector('#ar-grant-reset');
        if (!d) {
          out.innerHTML = '<div class="ar-grant-empty"><p role="alert">Không tải được quyền của vai trò này.</p><button type="button" class="btn btn-outline btn-sm" id="ar-grant-retry">Thử lại</button></div>';
          save.disabled = reset.disabled = true;
          out.querySelector('#ar-grant-retry').onclick = async () => {
            out.innerHTML = searchSpinner('Đang tải quyền…');
            await readGrants(role.id, {signal: AbortSignal.timeout(10000)});
            if (out.isConnected) { refreshRoleViews(role.id); drawGrants(); }
          };
          return;
        }
        const rows = permissions.filter(p => matchesSearch(grantKeyword, p.name, p.description) &&
          (grantView === 'all' || (grantView === 'on') === d.checked.has(String(p.id))));
        // Originally granted first, so a row never jumps away from the pointer while ticking.
        rows.sort((a, b) => Number(d.original.has(String(b.id))) - Number(d.original.has(String(a.id))));
        out.innerHTML = rows.length ? `<ul class="ar-grant-list">${rows.map(p => {
          const id = String(p.id), on = d.checked.has(id), was = d.original.has(id), changed = on !== was, disabled = locked && was;
          return `<li><label class="ar-grant-item${on ? ' is-on' : ''}${changed ? ' is-changed' : ''}${disabled ? ' is-locked' : ''}">
            <input type="checkbox" data-perm="${escapeHtml(id)}" ${on ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
            <span class="ar-check" aria-hidden="true">${adminIcon('check',13)}</span>
            <span class="ar-grant-copy"><strong>${escapeHtml(permTitle(p))}</strong>${p.description ? `<small>${escapeHtml(p.name)}</small>` : ''}</span>
            ${changed ? `<span class="ar-grant-tag ${on ? 'is-add' : 'is-remove'}">${on ? 'Sẽ cấp' : 'Sẽ thu hồi'}</span>` : ''}
          </label></li>`;
        }).join('')}</ul>` : `<p class="ar-grant-empty">${permissions.length ? 'Không có quyền nào khớp.' : 'Danh mục chưa có quyền nào. Hãy thêm quyền trước.'}</p>`;
        const {add, remove} = pendingChanges();
        pane.querySelector('[data-count="all"]').textContent = permissions.length;
        pane.querySelector('[data-count="on"]').textContent = d.checked.size;
        pane.querySelector('[data-count="off"]').textContent = permissions.length - d.checked.size;
        const dirty = add.length + remove.length > 0;
        pane.querySelector('#ar-grant-summary').textContent = dirty
          ? [add.length ? `Cấp thêm ${add.length}` : '', remove.length ? `thu hồi ${remove.length}` : ''].filter(Boolean).join(', ').replace(/^t/, 'T') + ' quyền khi lưu.'
          : 'Chưa có thay đổi.';
        pane.querySelector('#ar-grant-bar').classList.toggle('is-dirty', dirty);
        save.disabled = reset.disabled = !dirty;
        if (focusPerm) out.querySelector(`[data-perm="${CSS.escape(focusPerm)}"]`)?.focus();
      };
      const input = pane.querySelector('#ar-grant-q');
      bindSearchInput(input, () => { grantKeyword = input.value; drawGrants(); });
      pane.querySelectorAll('[data-grant-view]').forEach(button => button.addEventListener('click', () => {
        grantView = button.dataset.grantView;
        pane.querySelectorAll('[data-grant-view]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
        drawGrants();
      }));
      pane.querySelector('#ar-grant-results').addEventListener('change', e => {
        const box = e.target.closest('input[data-perm]');
        if (!box || !draft) return;
        if (box.checked) draft.checked.add(box.dataset.perm); else draft.checked.delete(box.dataset.perm);
        pane.querySelector('#ar-grant-err').hidden = true;
        pane.querySelector('#ar-grant-success').hidden = true;
        drawGrants(box.dataset.perm);
      });
      pane.querySelector('#ar-grant-reset').addEventListener('click', () => { draft = null; drawGrants(); pane.querySelector('#ar-grant-q').focus(); });
      pane.querySelector('#ar-grant-save').addEventListener('click', async () => {
        const err = pane.querySelector('#ar-grant-err'), save = pane.querySelector('#ar-grant-save');
        const success = pane.querySelector('#ar-grant-success');
        const {add, remove} = pendingChanges();
        if (saving || (!add.length && !remove.length)) return;
        err.hidden = success.hidden = true; saving = true; save.disabled = true; save.textContent = 'Đang lưu…';
        content.inert = true; closeButton.disabled = true;
        pane.setAttribute('aria-busy','true');
        const failures = [];
        const requestOptions = () => ({signal:AbortSignal.timeout(12000)});
        // Spec roleperm01 grants an array in one request; roleperm03 revokes one permission at a time.
        if (add.length) {
          const result = await apiRequest('/api/role_permissions', {...requestOptions(), method:'POST', body:{role_id:Number(role.id), permissions:add.map(Number)}});
          if (!result.ok) failures.push(result.message);
        }
        for (const permId of remove) {
          const result = await apiRequest(`/api/role_permissions/role/${encodeURIComponent(role.id)}/permission/${encodeURIComponent(permId)}`, {...requestOptions(), method:'DELETE'});
          if (!result.ok) failures.push(result.message);
        }
        const latest = await readGrants(role.id, {signal: AbortSignal.timeout(10000)});
        if (!root.contains(pane) || !pane.open) return;
        saving = false; content.inert = false; closeButton.disabled = false;
        pane.removeAttribute('aria-busy');
        draft = null;
        refreshRoleViews(role.id);
        if (!latest) failures.push('Chưa xác minh được quyền đang cấp. Hãy thử tải lại danh sách quyền.');
        save.textContent = 'Lưu thay đổi';
        drawGrants();
        if (failures.length) {
          err.textContent = failures[0]; err.hidden = false;
          (pane.querySelector('#ar-grant-retry') || input).focus();
          return;
        }
        success.textContent = `Đã cập nhật quyền cho ${roleLabel(role)}.`;
        success.hidden = false;
        input.focus();
      });
      root.append(pane);
      opener.setAttribute('aria-expanded','true');
      pane.showModal();
      drawGrants();
      input.focus({preventScroll:true});
    };
    root.querySelectorAll('[data-pick-role], [data-open-role]').forEach(button => {
      button.addEventListener('click', () => openRolePermissions(button.dataset.pickRole || button.dataset.openRole, button));
    });

    // Inline validation shared by the role and permission dialogs (spec: lowercase identifier, 9996 on duplicates).
    const nameError = (value, what, original = null) => {
      if (!value) return `Nhập tên ${what}.`;
      if (original !== null && value === original) return '';
      if (value.length > (what === 'vai trò' ? 50 : 255)) return `Tên ${what} quá dài.`;
      if (!NAME_RULE.test(value)) return 'Chỉ dùng chữ thường không dấu, số và dấu gạch dưới; bắt đầu bằng chữ cái.';
      return '';
    };
    const showFieldError = (dlg, prefix, message) => {
      const input = dlg.querySelector(`#${prefix}-name`), error = dlg.querySelector(`#${prefix}-name-error`);
      error.textContent = message; error.hidden = !message;
      if (message) { input.setAttribute('aria-invalid', 'true'); input.focus(); } else input.removeAttribute('aria-invalid');
    };
    const nameField = (prefix, label, value, placeholder) => `
      <div class="field"><label for="${prefix}-name">${label} <span class="req-mark">*</span></label>
        <input id="${prefix}-name" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" aria-describedby="${prefix}-name-hint ${prefix}-name-error" />
        <small id="${prefix}-name-hint" class="field-help">Định danh dùng trong hệ thống: chữ thường không dấu, số, dấu gạch dưới.</small>
        <small id="${prefix}-name-error" class="field-error" hidden></small></div>`;

    root.querySelector('#btn-add-role').addEventListener('click', (e) => {
      let createdRoleId = null;
      openDialog({
        title: 'Thêm vai trò mới',
        description: 'Tạo vai trò rồi mở hộp thoại để chọn quyền ở tab Vai trò.',
        opener: e.currentTarget,
        onClose: () => {
          if (createdRoleId == null || !root.isConnected) return;
          queueMicrotask(() => root.querySelector(`[data-pick-role="${CSS.escape(createdRoleId)}"]`)?.click());
        },
        bodyHtml: `
          <div id="rl-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            ${nameField('rl', 'Tên vai trò', '', 'VD: thuc_tap_sinh')}
            <div class="field"><label for="rl-desc">Mô tả</label><textarea id="rl-desc" maxlength="500" rows="3" placeholder="Vai trò này làm gì?"></textarea></div>
            ${roleTree ? `<div class="field"><label for="rl-parent">Vai trò cha</label>
              <select id="rl-parent"><option value="">Không có</option>
                ${roles.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(roleLabel(r))} (${escapeHtml(r.name)})</option>`).join('')}
              </select><small class="field-help">Dùng để xếp vai trò theo cây, ví dụ Thực tập sinh thuộc Bác sĩ.</small></div>`
              : '<p class="field-help">Môi trường này chỉ lưu vai trò độc lập. Có thể cấp quyền sau khi tạo vai trò.</p>'}
          </div>`,
        onMount: dlg => dlg.querySelector('#rl-name').addEventListener('input', () => showFieldError(dlg, 'rl', '')),
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Tạo vai trò',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const name = dlg.querySelector('#rl-name').value.trim(), message = nameError(name, 'vai trò');
              if (message) { showFieldError(dlg, 'rl', message); return true; }
              const parentVal = dlg.querySelector('#rl-parent')?.value || '';
              const desc = dlg.querySelector('#rl-desc').value.trim();
              const res = await apiRequest('/api/roles', {
                method: 'POST',
                body: { name, description: desc || null, ...(parentVal ? { parent_role_id: Number(parentVal) } : {}) },
              });
              if (!res.ok) {
                if (res.code === 9996) { showFieldError(dlg, 'rl', 'Tên vai trò này đã tồn tại.'); return true; }
                const err = dlg.querySelector('#rl-err'); err.textContent = res.message; err.hidden = false;
                return true;
              }
              activeTab = 'assignment';
              createdRoleId = String(res.data.id);
              showToast('Đã tạo vai trò mới.', 'success');
              await load(createdRoleId);
            },
          },
        ],
      });
    });

    const openPermModal = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa quyền' : 'Thêm quyền mới',
        description: existing ? 'Đổi tên định danh hoặc mô tả của quyền.' : 'Quyền mới chưa được cấp cho vai trò nào.',
        opener,
        bodyHtml: `
          <div id="pm-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            ${nameField('pm', 'Tên quyền', existing?.name || '', 'VD: xem_ho_so_benh_an')}
            <div class="field"><label for="pm-desc">Mô tả</label><textarea id="pm-desc" maxlength="500" rows="3" placeholder="Quyền này cho phép làm gì?">${escapeHtml(existing?.description || '')}</textarea></div>
          </div>`,
        onMount: dlg => dlg.querySelector('#pm-name').addEventListener('input', () => showFieldError(dlg, 'pm', '')),
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: existing ? 'Lưu thay đổi' : 'Thêm quyền',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const name = dlg.querySelector('#pm-name').value.trim(), message = nameError(name, 'quyền', existing?.name ?? null);
              if (message) { showFieldError(dlg, 'pm', message); return true; }
              const desc = dlg.querySelector('#pm-desc').value.trim();
              // Spec perm03: name is optional. Resend it only when changed, so older identifiers stay editable.
              const body = existing ? { ...(name !== existing.name ? { name } : {}), description: desc || null } : { name, description: desc || null };
              const res = await apiRequest(existing ? `/api/permissions/${encodeURIComponent(existing.id)}` : '/api/permissions', {
                method: existing ? 'PUT' : 'POST', body,
              });
              if (!res.ok) {
                if (res.code === 9996) { showFieldError(dlg, 'pm', 'Tên quyền này đã tồn tại.'); return true; }
                const err = dlg.querySelector('#pm-err'); err.textContent = res.message; err.hidden = false;
                return true;
              }
              showToast(existing ? 'Đã cập nhật quyền' : 'Đã thêm quyền mới', 'success');
              if (!existing) activeTab = 'catalog';
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-perm').addEventListener('click', (e) => openPermModal(null, e.currentTarget));
    root.querySelectorAll('[data-edit-perm]').forEach((btn) => {
      btn.addEventListener('click', () => openPermModal(permissions.find((x) => String(x.id) === btn.dataset.editPerm), btn));
    });
    root.querySelectorAll('[data-del-perm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const p = permissions.find((x) => String(x.id) === btn.dataset.delPerm);
        const used = usageOf(p.id);
        const ok = await confirmDialog({
          title: 'Xóa quyền khỏi danh mục?',
          message: used
            ? `Quyền "${permTitle(p)}" đang cấp cho ${used} vai trò. Xóa quyền sẽ tự động thu hồi nó khỏi các vai trò này.`
            : `Xóa quyền "${permTitle(p)}" khỏi danh mục?`,
          confirmLabel: 'Xóa quyền',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/permissions/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
        if (!res.ok) { showToast(res.message, 'error'); return; }
        showToast('Đã xóa quyền', 'success');
        await load();
      });
    });
  };

  await load();
}

// =========================================================================
// 4. Templates List, Editor, Preview & Copy (11 real APIs · A4)
// =========================================================================
export async function renderAdminTemplatesListView(root) {
  return renderTemplateCatalog(root, {legacyCreate: openLegacyTemplateCreate});
}

// The pre-native `templates` table keeps its original create form.
function openLegacyTemplateCreate(opener) {
      openDialog({
        title: 'Tạo mẫu phiếu mới',
        opener,
        bodyHtml: `
          <div id="ct-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="ct-code">Mã mẫu (CHỮ HOA, SỐ, _) <span class="req-mark">*</span></label><input id="ct-code" type="text" placeholder="VD: MAU_DA_LIEU" /></div>
            <div class="field"><label for="ct-name">Tên mẫu <span class="req-mark">*</span></label><input id="ct-name" type="text" placeholder="VD: Phiếu khám Da liễu (Mẫu)" /></div>
            <div class="two-col-grid">
              <div class="field">
                <label for="ct-type">Loại hồ sơ</label>
                <select id="ct-type">
                  <option value="MAN">Mạn tính (MAN)</option>
                  <option value="CAP">Cấp tính (CAP)</option>
                </select>
              </div>
              <div class="field"><label for="ct-ver">Phiên bản</label><input id="ct-ver" type="text" value="1.0" /></div>
            </div>
            <div class="field"><label for="ct-desc">Mô tả</label><textarea id="ct-desc"></textarea></div>
            <label style="display:flex; align-items:center; gap:8px;"><input id="ct-active" type="checkbox" checked /> Đang hoạt động</label>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Tạo mẫu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const res = await apiRequest('/api/templates', {
                method: 'POST',
                body: {
                  code_template: dlg.querySelector('#ct-code').value.trim().toUpperCase(),
                  name: dlg.querySelector('#ct-name').value.trim(),
                  description: dlg.querySelector('#ct-desc').value.trim() || null,
                  version: dlg.querySelector('#ct-ver').value.trim() || '1.0',
                  record_type: dlg.querySelector('#ct-type').value,
                  is_active: dlg.querySelector('#ct-active').checked ? '1' : '0',
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#ct-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              showToast('Đã tạo mẫu phiếu mới', 'success');
              await navigate(`/admin/templates/${encodeURIComponent(res.data.code_template)}`, {
                origin: { type: 'admin-templates', label: 'Về danh sách mẫu', path: '/admin/templates' },
              });
            },
          },
        ],
      });
}

export async function renderAdminTemplateDetailView(root, code) {
  if (appState.nativeSchema) return renderTemplateWorkspace(root, code);
  clearDirtyGuard();
  const cache = appState.viewCache.adminTemplates;
  const positions = {};
  const pageOf = adminPages(root,positions);
  let metaDraft = null;
  let tpl = null;
  let mode = appState.nativeSchema ? 'preview' : 'edit';
  const previewAnswers = new Map();
  let previewMounted = false;
  let structAlert = '';

  const load = async () => {
    root.innerHTML = renderSkeleton(`Đang tải mẫu ${code}...`);
    const pending = root.firstElementChild;
    const path = location.pathname;
    const res = await apiRequest(`/api/templates/${encodeURIComponent(code)}`, {signal:AbortSignal.timeout(10000)});
    if (location.pathname !== path || root.firstElementChild !== pending) return;
    if (!res.ok) {
      root.innerHTML = `
        <div class="back-bar"><button type="button" id="btn-tpl-back" class="btn btn-outline btn-sm">← Về danh sách mẫu</button></div>
        <div class="inline-notice notice-danger" role="alert">${escapeHtml(res.message)}</div>
      `;
      root.querySelector('#btn-tpl-back').addEventListener('click', () => navigate('/admin/templates'));
      return;
    }
    metaDraft=null;
    tpl = res.data;
    tpl.sections = Array.isArray(tpl.sections) ? tpl.sections : [];
    if (!cache.selectedSectionId || !tpl.sections.some((s) => String(s.section_id) === String(cache.selectedSectionId))) {
      cache.selectedSectionId = tpl.sections[0] ? String(tpl.sections[0].section_id) : null;
    }
    positions['tm-sections'] ??= 1+Math.floor(Math.max(0,tpl.sections.findIndex(s=>String(s.section_id)===String(cache.selectedSectionId)))/8);
    render();
  };

  const allQuestions = () => tpl.sections.flatMap((s) => s.questions || []);

  const wouldCreateCycle = (questionId, candidateParentId) => {
    if (!candidateParentId) return false;
    if (candidateParentId === questionId) return true;
    const byId = new Map(allQuestions().map((q) => [q.question_id, q]));
    let cur = candidateParentId;
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      if (cur === questionId) return true;
      seen.add(cur);
      cur = byId.get(cur)?.parent_question_id || null;
    }
    return false;
  };

  const render = () => {
    const meta=root.querySelector('#tpl-meta-form');
    if(meta) metaDraft=Object.fromEntries(Array.from(meta.elements).filter(el=>el.id&&el.type!=='submit').map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]));
    if (mode === 'preview') {
      const role = cache.previewRole || 'patient';
      const visibleSections = appState.nativeSchema ? tpl.sections : tpl.sections.filter((s) => s.filled_by === role || s.filled_by === 'patdoc');
      const questions = visibleSections.flatMap(s => s.questions || []);
      const visibleNow = () => previewVisible(questions, previewAnswers, appState.nativeSchema, evaluateShowIf);
      const visible = visibleNow();
      const parents = new Set(questions.flatMap(q => [q.parent_question_id,
        ...(q.visibility?.conditions || []).map(([key]) => key)]).filter(Boolean));
      const sectionsPerPage = 4;
      const secPage = pageOf('pv-sections',visibleSections,'Phân trang các phần xem trước',sectionsPerPage);
      const qPages = [];
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-back-edit" class="btn btn-outline btn-sm">← ${appState.nativeSchema ? 'Về danh sách mẫu' : 'Về chỉnh sửa'}</button>
          ${appState.nativeSchema && tpl.studio_id ? '<button type="button" id="tpl-open-studio" class="btn btn-outline btn-sm">Quản lý mẫu</button>' : ''}
          <span class="badge badge-info">Xem trước · ${escapeHtml(tpl.code_template)}</span>
        </div>

        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Xem trước mẫu: ${escapeHtml(tpl.name)}</h1>
            <p class="page-subtitle">Chọn thử câu trả lời để xem các câu hỏi liên quan. Câu trả lời ở đây không được lưu vào bệnh án.</p>
          </div>
          ${appState.nativeSchema ? '<span class="badge badge-neutral">Xem toàn bộ mẫu</span>' : `<div class="page-actions">
            <label for="pv-role" class="field-label">Vai trò xem trước:</label>
            <select id="pv-role" style="min-height:38px; padding:6px 10px; border-radius:8px; border:1px solid var(--color-border-strong);">
              <option value="patient" ${role === 'patient' ? 'selected' : ''}>Bệnh nhân (BN)</option>
              <option value="doctor" ${role === 'doctor' ? 'selected' : ''}>Bác sĩ (BS)</option>
            </select>
          </div>`}
        </div>

        ${
          visibleSections.length === 0
            ? `<div class="card"><div class="empty-state">Không có phần nào dành cho vai trò này.</div></div>`
            : secPage.items
                .map((sec) => {
                  const qs = sec.questions || [];
                  const visibleQs = qs.filter(q => visible.has(q.question_id));
                  const qPage=pageOf('pv-qs-'+tpl.sections.indexOf(sec),visibleQs,'Phân trang câu hỏi: '+sec.title);
                  qPages.push(qPage);
                  const hiddenCount = qs.length - visibleQs.length;
                  return `
                    <div class="card">
                      <div class="card-header">
                        <h2 class="card-title" id="pv-section-${tpl.sections.indexOf(sec)}" tabindex="-1">${escapeHtml(sec.title)}</h2>
                        <span class="muted">Hiển thị ${visibleQs.length}/${qs.length} câu ${hiddenCount ? `(${hiddenCount} nhánh đang ẩn)` : ''}</span>
                      </div>
                      <div class="form-stack">
                        ${qPage.items.map(q => previewField(q, previewAnswers)).join('') ||
                          `<p class="field-help">${qs.length ? 'Phần này chưa có câu hỏi áp dụng cho các câu trả lời đã chọn.' : 'Phần này chưa có câu hỏi.'}</p>`}
                      </div>
                      ${qPage.nav}
                    </div>
                  `;
                })
                .join('')
        }
        ${secPage.nav}
      `;

      layoutTemplatePreview(root, tpl);
      const studio=root.querySelector('#tpl-open-studio');
      if(studio)studio.onclick=()=>renderTemplateStudio(root,{startId:tpl.studio_id,back:()=>renderAdminTemplateDetailView(root,code)});
      const preview = root.querySelector('.tws-preview');
      if (preview && visibleSections.length > 1) {
        const container = document.createElement('div');
        container.className='admin-preview-workspace';
        preview.before(container);
        container.innerHTML=`<div class="admin-preview-jump">
          <label for="pv-jump-section">Đi tới phần trong mẫu</label>
          <select id="pv-jump-section"><option value="">Chọn phần…</option>
            ${visibleSections.map((s,i)=>`<option value="${i}">${i+1}. ${escapeHtml(s.title)}</option>`).join('')}
          </select>
          <small>Trang ${secPage.current}/${secPage.totalPages} · ${visibleSections.length} phần</small></div>`;
        container.append(preview);
        container.querySelector('select').addEventListener('change',e=>{
          if (e.target.value==='') return;
          const index=Number(e.target.value), target=visibleSections[index];
          if (!target) return;
          positions['pv-sections']=1+Math.floor(index/sectionsPerPage);
          render();
          const heading=root.querySelector('#pv-section-'+tpl.sections.indexOf(target));
          heading?.focus({preventScroll:true});
          heading?.scrollIntoView({block:'start'});
        });
      }
      if (!previewMounted) focusHeadingOrMain();
      previewMounted = true;
      for (const page of [secPage,...qPages]) page.bind(render);
      root.querySelector('#btn-back-edit').addEventListener('click', () => {
        if (appState.nativeSchema) return navigate('/admin/templates');
        mode = 'edit';
        render();
      });
      root.querySelector('#pv-role')?.addEventListener('change', (e) => {
        for(const key of Object.keys(positions)) if (key.startsWith('pv-')) delete positions[key];
        cache.previewRole = e.target.value;
        render();
      });
      root.querySelectorAll('[data-pv-q]').forEach(el => {
        const update = () => {
          if (!root.contains(el)) return; // A change event can follow input on the replaced node.
          savePreviewInput(el, previewAnswers);
          if (!parents.has(el.dataset.pvQ)) return;
          const next = visibleNow();
          if (next.size === visible.size && [...next].every(id => visible.has(id))) return;
          const active = document.activeElement === el;
          const caret = active && el.tagName === 'TEXTAREA' ? [el.selectionStart,el.selectionEnd] : null;
          render();
          if (active) {
            const replacement = document.getElementById(el.id);
            replacement?.focus({preventScroll:true});
            if (caret) replacement?.setSelectionRange(...caret);
          }
        };
        el.addEventListener('input',update);
        el.addEventListener('change',update);
      });
      return;
    }

    const selectedSec = tpl.sections.find((s) => String(s.section_id) === String(cache.selectedSectionId)) || tpl.sections[0] || null;

    const secPage = pageOf('tm-sections',tpl.sections,'Phân trang các phần của mẫu');
    const qPage = pageOf('tm-questions',selectedSec?.questions || [],'Phân trang câu hỏi trong phần');
    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-back-tpl-list" class="btn btn-outline btn-sm">← Về danh sách mẫu</button>
        <div class="page-actions">
          <button type="button" id="btn-open-preview" class="btn btn-primary btn-sm">Xem trước</button>
          <button type="button" id="btn-copy-tpl" class="btn btn-outline btn-sm">Sao chép thành mã mới</button>
          <button type="button" id="btn-del-tpl" class="btn btn-danger-soft btn-sm">Xóa mẫu</button>
        </div>
      </div>

      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">${escapeHtml(tpl.name)} (<span class="mono">${escapeHtml(tpl.code_template)}</span>)</h1>
          <p class="page-subtitle">Loại hồ sơ: ${escapeHtml(tpl.record_type || 'Chưa đặt')} · Phiên bản ${escapeHtml(tpl.version || '1.0')} · ${tpl.is_active === '1' ? 'Đang hoạt động' : 'Tạm ẩn'}</p>
        </div>
      </div>

      ${structAlert ? `<div id="tpl-alert" class="inline-notice notice-danger" role="alert">${escapeHtml(structAlert)}</div>` : ''}

      <div class="split-grid">
        <!-- Tree: Sections -> Questions -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Cây Phần → Câu hỏi (${tpl.sections.length} phần)</h2>
            <button type="button" id="btn-add-section" class="btn btn-outline btn-sm">+ Thêm phần</button>
          </div>
          ${
            tpl.sections.length === 0
              ? `<div class="empty-state">Mẫu chưa có phần nào.</div>`
              : `<div class="card-list">
                  ${secPage.items
                    .map(
                      (sec) => `
                    <div class="list-card ${String(sec.section_id) === String(selectedSec?.section_id) ? 'selected' : ''}" data-pick-sec="${escapeHtml(sec.section_id)}">
                      <div class="list-card-row">
                        <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 4px; font-weight:700;" data-pick-sec-btn="${escapeHtml(sec.section_id)}">
                          ${escapeHtml(sec.order)}. ${escapeHtml(sec.title)}
                        </button>
                        <div style="display:flex; gap:4px; align-items:center;">
                          <span class="badge badge-info">${escapeHtml(sec.filled_by)}</span>
                          <button type="button" class="btn btn-outline btn-sm" data-edit-sec="${escapeHtml(sec.section_id)}">Sửa</button>
                          <button type="button" class="btn btn-danger-soft btn-sm" data-del-sec="${escapeHtml(sec.section_id)}">Xóa</button>
                        </div>
                      </div>
                      <div class="muted">${(sec.questions || []).length} câu hỏi · ${sec.is_required === '1' ? 'Bắt buộc' : 'Tùy chọn'}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }

          ${secPage.nav}
          ${
            selectedSec
              ? `
            <hr style="border:none; border-top:1px solid var(--color-border-subtle); margin:14px 0;" />
            <div class="card-header">
              <h3 class="card-title" style="font-size:15px;">Câu hỏi trong "${escapeHtml(selectedSec.title)}"</h3>
              <button type="button" id="btn-add-question" class="btn btn-outline btn-sm">+ Thêm câu hỏi</button>
            </div>
            ${
              (selectedSec.questions || []).length === 0
                ? `<div class="empty-state">Phần này chưa có câu hỏi.</div>`
                : `<div class="card-list">
                    ${qPage.items
                      .map(
                        (q) => `
                      <div class="list-card">
                        <div class="list-card-row">
                          <strong>${escapeHtml(q.order)}. ${escapeHtml(q.question_text)}</strong>
                          <div style="display:flex; gap:4px; align-items:center;">
                            <span class="badge badge-neutral">${escapeHtml(q.type_question)}</span>
                            <button type="button" class="btn btn-outline btn-sm" data-edit-q="${escapeHtml(q.question_id)}">Sửa</button>
                            <button type="button" class="btn btn-danger-soft btn-sm" data-del-q="${escapeHtml(q.question_id)}">Xóa</button>
                          </div>
                        </div>
                        <div class="muted">
                          Mã: <span class="mono">${escapeHtml(q.question_id)}</span>
                          ${q.is_required === '1' ? ' · Bắt buộc' : ''}
                          ${q.allow_image === '1' ? ' · Cho phép ảnh' : ''}
                          ${q.parent_question_id ? ` · Cha: ${escapeHtml(q.parent_question_id)} (${escapeHtml(q.show_if_answer || '*')})` : ''}
                        </div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
            }
            ${qPage.nav}
          `
              : ''
          }
        </div>

        <!-- Template Metadata -->
        <div class="card">
          <h2 class="card-title" style="margin-bottom:10px;">Thông tin mẫu phiếu</h2>
          <form id="tpl-meta-form" class="form-stack">
            <div class="field">
              <label for="tm-name">Tên mẫu <span class="req-mark">*</span></label>
              <input id="tm-name" type="text" value="${escapeHtml(tpl.name)}" required />
            </div>
            <div class="two-col-grid">
              <div class="field">
                <label for="tm-type">Loại hồ sơ</label>
                <select id="tm-type">
                  <option value="MAN" ${tpl.record_type === 'MAN' ? 'selected' : ''}>Mạn tính (MAN)</option>
                  <option value="CAP" ${tpl.record_type === 'CAP' ? 'selected' : ''}>Cấp tính (CAP)</option>
                </select>
              </div>
              <div class="field">
                <label for="tm-ver">Phiên bản</label>
                <input id="tm-ver" type="text" value="${escapeHtml(tpl.version || '1.0')}" />
              </div>
            </div>
            <div class="field">
              <label for="tm-desc">Mô tả</label>
              <textarea id="tm-desc">${escapeHtml(tpl.description || '')}</textarea>
            </div>
            <label style="display:flex; align-items:center; gap:8px; font-size:14px;">
              <input id="tm-active" type="checkbox" ${tpl.is_active === '1' ? 'checked' : ''} />
              Đang hoạt động (cho phép sàng lọc &amp; tạo hồ sơ)
            </label>
            <div class="form-actions">
              <button type="submit" id="btn-save-tpl" class="btn btn-primary btn-sm">Lưu thông tin mẫu</button>
            </div>
          </form>
          <div class="inline-notice notice-info" style="margin-top:14px; font-size:13px;">
            <strong>Chính sách sàng lọc &amp; mẫu đã dùng:</strong> Nếu mẫu đã có hồ sơ sử dụng, thao tác sửa/xóa phần hoặc câu hỏi trả mã <code>1010</code> — hãy dùng <strong>Sao chép thành mã mới</strong>. Quy tắc ánh xạ sàng lọc → mẫu được cấu hình riêng (API chưa có route quản trị quy tắc phân loại).
          </div>
        </div>
      </div>
    `;

    focusHeadingOrMain();

    secPage.bind(render); qPage.bind(render);
    if(metaDraft) for(const [id,value] of Object.entries(metaDraft)){
      const el=root.querySelector('#'+id); if(el?.type==='checkbox')el.checked=value;else if(el)el.value=value;
    }
    root.querySelector('#btn-back-tpl-list').addEventListener('click', () => navigate('/admin/templates'));
    root.querySelector('#btn-open-preview').addEventListener('click', () => {
      mode = 'preview';
      render();
    });
    root.querySelectorAll('[data-pick-sec-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        positions['tm-questions']=1;
        cache.selectedSectionId = btn.dataset.pickSecBtn;
        render();
      });
    });

    // Save template metadata
    root.querySelector('#tpl-meta-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await apiRequest(`/api/templates/${encodeURIComponent(tpl.code_template)}`, {
        method: 'PUT',
        body: {
          name: root.querySelector('#tm-name').value.trim(),
          description: root.querySelector('#tm-desc').value.trim() || null,
          version: root.querySelector('#tm-ver').value.trim() || '1.0',
          record_type: root.querySelector('#tm-type').value,
          is_active: root.querySelector('#tm-active').checked ? '1' : '0',
        },
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      showToast('Đã lưu thông tin mẫu phiếu', 'success');
      await load();
    });

    // Delete template
    root.querySelector('#btn-del-tpl').addEventListener('click', async (e) => {
      const ok = await confirmDialog({
        title: `Xóa mẫu ${tpl.code_template}?`,
        message: `Xóa mẫu "${tpl.name}" và toàn bộ phần/câu hỏi? Mẫu đã được dùng tạo hồ sơ sẽ bị chặn với mã 1010.`,
        confirmLabel: 'Xóa mẫu',
        danger: true,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/templates/${encodeURIComponent(tpl.code_template)}`, { method: 'DELETE' });
      if (!res.ok) {
        structAlert =
          res.code === 1010
            ? `Mẫu ${tpl.code_template} đã được sử dụng (Mã 1010). Không thể xóa — hãy dùng "Sao chép thành mã mới".`
            : res.message;
        showToast(structAlert, 'error');
        render();
        return;
      }
      showToast('Đã xóa mẫu phiếu', 'success');
      await navigate('/admin/templates', { replace: true });
    });

    // Section Add/Edit/Delete
    const openSectionForm = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa phần phiếu' : 'Thêm phần mới',
        opener,
        bodyHtml: `
          <div id="sec-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="sec-title">Tiêu đề phần <span class="req-mark">*</span></label><input id="sec-title" type="text" value="${escapeHtml(existing?.title || '')}" /></div>
            <div class="two-col-grid">
              <div class="field"><label for="sec-order">Thứ tự <span class="req-mark">*</span></label><input id="sec-order" type="number" min="1" value="${escapeHtml(existing?.order ?? tpl.sections.length + 1)}" /></div>
              <div class="field">
                <label for="sec-role">Vai trò nhập</label>
                <select id="sec-role">
                  <option value="patient" ${(existing?.filled_by || 'patient') === 'patient' ? 'selected' : ''}>Bệnh nhân (patient)</option>
                  <option value="doctor" ${existing?.filled_by === 'doctor' ? 'selected' : ''}>Bác sĩ (doctor)</option>
                  <option value="patdoc" ${existing?.filled_by === 'patdoc' ? 'selected' : ''}>Cả BN &amp; BS (patdoc)</option>
                </select>
              </div>
            </div>
            <label style="display:flex; align-items:center; gap:8px;"><input id="sec-req" type="checkbox" ${existing?.is_required === '1' ? 'checked' : ''} /> Phần bắt buộc</label>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const res = await apiRequest(
                existing
                  ? `/api/templates/sections/${encodeURIComponent(existing.section_id)}`
                  : `/api/templates/${encodeURIComponent(tpl.code_template)}/sections`,
                {
                  method: existing ? 'PUT' : 'POST',
                  body: {
                    title: dlg.querySelector('#sec-title').value.trim(),
                    order: String(dlg.querySelector('#sec-order').value || '1'),
                    filled_by: dlg.querySelector('#sec-role').value,
                    is_required: dlg.querySelector('#sec-req').checked ? '1' : '0',
                  },
                }
              );
              if (!res.ok) {
                const msg = res.code === 1010 ? 'Mẫu đã sử dụng (Mã 1010) — không thể thay đổi cấu trúc. Hãy dùng "Sao chép thành mã mới".' : res.message;
                const err = dlg.querySelector('#sec-err');
                err.textContent = msg;
                err.hidden = false;
                if (res.code === 1010) structAlert = msg;
                return true;
              }
              cache.selectedSectionId = String(res.data.section_id);
              structAlert = '';
              showToast(existing ? 'Đã cập nhật phần' : 'Đã thêm phần mới', 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-section').addEventListener('click', (e) => openSectionForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = tpl.sections.find((x) => String(x.section_id) === btn.dataset.editSec);
        openSectionForm(s, btn);
      });
    });
    root.querySelectorAll('[data-del-sec]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const s = tpl.sections.find((x) => String(x.section_id) === btn.dataset.delSec);
        const ok = await confirmDialog({
          title: 'Xóa phần phiếu?',
          message: `Xóa phần "${s.title}" và toàn bộ ${(s.questions || []).length} câu hỏi bên trong?`,
          confirmLabel: 'Xóa phần',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/templates/sections/${encodeURIComponent(s.section_id)}`, { method: 'DELETE' });
        if (!res.ok) {
          structAlert = res.code === 1010 ? 'Mẫu đã sử dụng (Mã 1010) — không thể xóa phần. Hãy dùng "Sao chép thành mã mới".' : res.message;
          showToast(structAlert, 'error');
          render();
          return;
        }
        showToast('Đã xóa phần', 'success');
        await load();
      });
    });

    // Question Add/Edit/Delete
    const openQuestionForm = (existing = null, opener = null) => {
      const choiceTypes = ['radio', 'checkbox', 'select'];
      const initOpts = (existing?.options || []).map((o) => `${o.option_value}|${o.option_text}`).join('\n');
      const parentCandidates = allQuestions().filter((q) => !existing || q.question_id !== existing.question_id);

      openDialog({
        title: existing ? `Sửa câu hỏi ${existing.question_id}` : `Thêm câu hỏi vào "${selectedSec.title}"`,
        size: 'lg',
        opener,
        bodyHtml: `
          <div id="q-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="two-col-grid">
              <div class="field">
                <label for="qf-id">Mã câu hỏi (CHỮ HOA/SỐ/_) <span class="req-mark">*</span></label>
                <input id="qf-id" type="text" value="${escapeHtml(existing?.question_id || '')}" ${existing ? 'disabled' : ''} placeholder="VD: Q_SYMPTOM_01" />
              </div>
              <div class="field">
                <label for="qf-type">Kiểu câu hỏi <span class="req-mark">*</span></label>
                <select id="qf-type" ${existing ? 'disabled' : ''}>
                  ${['text', 'textarea', 'number', 'date', 'radio', 'checkbox', 'select']
                    .map((t) => `<option value="${t}" ${(existing?.type_question || 'text') === t ? 'selected' : ''}>${t}</option>`)
                    .join('')}
                </select>
              </div>
            </div>
            <div class="field"><label for="qf-text">Nội dung câu hỏi <span class="req-mark">*</span></label><input id="qf-text" type="text" value="${escapeHtml(existing?.question_text || '')}" /></div>
            <div class="two-col-grid">
              <div class="field"><label for="qf-order">Thứ tự <span class="req-mark">*</span></label><input id="qf-order" type="number" min="1" value="${escapeHtml(existing?.order ?? (selectedSec.questions?.length || 0) + 1)}" /></div>
              <div class="field"><label for="qf-help">Gợi ý trợ giúp</label><input id="qf-help" type="text" value="${escapeHtml(existing?.help_text || '')}" /></div>
            </div>
            <div class="two-col-grid">
              <div class="field">
                <label for="qf-parent">Câu hỏi cha (tùy chọn)</label>
                <select id="qf-parent">
                  <option value="">-- Không phụ thuộc --</option>
                  ${parentCandidates
                    .map(
                      (q) =>
                        `<option value="${escapeHtml(q.question_id)}" ${existing?.parent_question_id === q.question_id ? 'selected' : ''}>${escapeHtml(q.question_id)} — ${escapeHtml(q.question_text)}</option>`
                    )
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label for="qf-cond">Điều kiện hiển thị (JSON, VD: "yes")</label>
                <input id="qf-cond" type="text" value="${escapeHtml(existing?.show_if_answer || '')}" placeholder='VD: "yes"' />
              </div>
            </div>
            <div class="field" id="qf-opts-wrap">
              <label for="qf-opts">Lựa chọn (mỗi dòng dạng <code>giá_trị|Nhãn hiển thị</code> — dùng cho radio/checkbox/select)</label>
              <textarea id="qf-opts" placeholder="yes|Có&#10;no|Không">${escapeHtml(initOpts)}</textarea>
            </div>
            <div style="display:flex; gap:16px; flex-wrap:wrap;">
              <label style="display:flex; align-items:center; gap:6px;"><input id="qf-req" type="checkbox" ${existing?.is_required === '1' ? 'checked' : ''} /> Bắt buộc</label>
              <label style="display:flex; align-items:center; gap:6px;"><input id="qf-img" type="checkbox" ${existing?.allow_image === '1' ? 'checked' : ''} /> Cho phép gắn ảnh</label>
            </div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu câu hỏi',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const err = dlg.querySelector('#q-err');
              err.hidden = true;
              const qId = existing ? existing.question_id : dlg.querySelector('#qf-id').value.trim().toUpperCase();
              const qType = existing ? existing.type_question : dlg.querySelector('#qf-type').value;
              const parentId = dlg.querySelector('#qf-parent').value || null;
              const condRaw = dlg.querySelector('#qf-cond').value.trim() || null;

              if (wouldCreateCycle(qId, parentId)) {
                err.textContent = 'Phát hiện vòng lặp tham chiếu câu hỏi cha–con. Vui lòng chọn câu cha khác.';
                err.hidden = false;
                return true;
              }
              if (condRaw) {
                try {
                  JSON.parse(condRaw);
                } catch {
                  err.textContent = 'Điều kiện show_if_answer phải là JSON hợp lệ (VD: "yes").';
                  err.hidden = false;
                  return true;
                }
              }

              const body = {
                question_text: dlg.querySelector('#qf-text').value.trim(),
                order: String(dlg.querySelector('#qf-order').value || '1'),
                is_required: dlg.querySelector('#qf-req').checked ? '1' : '0',
                allow_image: dlg.querySelector('#qf-img').checked ? '1' : '0',
                help_text: dlg.querySelector('#qf-help').value.trim() || null,
                parent_question_id: parentId,
                show_if_answer: condRaw,
              };
              if (!existing) {
                body.question_id = qId;
                body.type_question = qType;
              }
              if (choiceTypes.includes(qType)) {
                const lines = dlg
                  .querySelector('#qf-opts')
                  .value.split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean);
                body.options = lines.map((line, i) => {
                  const [val, txt] = line.includes('|') ? line.split('|') : [line, line];
                  return {
                    option_value: val.trim(),
                    option_text: (txt || val).trim(),
                    order: String(i + 1),
                  };
                });
              }

              const res = await apiRequest(
                existing
                  ? `/api/templates/questions/${encodeURIComponent(existing.question_id)}`
                  : `/api/templates/sections/${encodeURIComponent(selectedSec.section_id)}/questions`,
                { method: existing ? 'PUT' : 'POST', body }
              );
              if (!res.ok) {
                const msg = res.code === 1010 ? 'Mẫu đã sử dụng (Mã 1010) — không thể sửa/thêm câu hỏi. Hãy dùng "Sao chép thành mã mới".' : res.message;
                err.textContent = msg;
                err.hidden = false;
                if (res.code === 1010) structAlert = msg;
                return true;
              }
              structAlert = '';
              showToast(existing ? 'Đã cập nhật câu hỏi' : 'Đã thêm câu hỏi', 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-question')?.addEventListener('click', (e) => openQuestionForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = (selectedSec?.questions || []).find((x) => x.question_id === btn.dataset.editQ);
        openQuestionForm(q, btn);
      });
    });
    root.querySelectorAll('[data-del-q]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const q = (selectedSec?.questions || []).find((x) => x.question_id === btn.dataset.delQ);
        const dependents = allQuestions().filter((x) => x.parent_question_id === q.question_id);
        const ok = await confirmDialog({
          title: `Xóa câu hỏi ${q.question_id}?`,
          message: `Xóa câu hỏi "${q.question_text}"? ${
            dependents.length ? `Cảnh báo: có ${dependents.length} câu phụ thuộc đang trỏ tới câu hỏi này.` : ''
          }`,
          confirmLabel: 'Xóa câu hỏi',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/templates/questions/${encodeURIComponent(q.question_id)}`, { method: 'DELETE' });
        if (!res.ok) {
          structAlert = res.code === 1010 ? 'Mẫu đã sử dụng (Mã 1010) — không thể xóa câu hỏi.' : res.message;
          showToast(structAlert, 'error');
          render();
          return;
        }
        showToast('Đã xóa câu hỏi', 'success');
        await load();
      });
    });

    // Copy template to new code using real API calls + parent_question_id remapping
    root.querySelector('#btn-copy-tpl').addEventListener('click', (e) => {
      openDialog({
        title: 'Sao chép thành mã mới',
        opener: e.currentTarget,
        bodyHtml: `
          <div id="cp-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <p class="muted" style="margin:0;">Hệ thống sẽ tạo mẫu mới, sao chép từng phần &amp; câu hỏi và tự động ánh xạ <code>parent_question_id</code> sang mã câu hỏi mới.</p>
          <div class="form-stack">
            <div class="field"><label for="cp-code">Mã mẫu mới (CHỮ HOA/SỐ/_) <span class="req-mark">*</span></label><input id="cp-code" type="text" value="${escapeHtml(tpl.code_template)}_V2" /></div>
            <div class="field"><label for="cp-name">Tên bản sao <span class="req-mark">*</span></label><input id="cp-name" type="text" value="${escapeHtml(tpl.name)} (Bản sao)" /></div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Tạo bản sao',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const err = dlg.querySelector('#cp-err');
              err.hidden = true;
              const newCode = dlg.querySelector('#cp-code').value.trim().toUpperCase();
              const newName = dlg.querySelector('#cp-name').value.trim();

              const createRes = await apiRequest('/api/templates', {
                method: 'POST',
                body: {
                  code_template: newCode,
                  name: newName,
                  description: tpl.description || null,
                  version: '1.0',
                  record_type: tpl.record_type || 'MAN',
                  is_active: '1',
                },
              });
              if (!createRes.ok) {
                err.textContent = createRes.message;
                err.hidden = false;
                return true;
              }

              const suffix = `_${Date.now().toString(36).toUpperCase().slice(-4)}`;
              const qIdMap = new Map();
              for (const sec of tpl.sections) {
                for (const q of sec.questions || []) {
                  const base = q.question_id.slice(0, 40);
                  qIdMap.set(q.question_id, `${base}${suffix}`);
                }
              }

              for (const sec of tpl.sections) {
                const sRes = await apiRequest(`/api/templates/${encodeURIComponent(newCode)}/sections`, {
                  method: 'POST',
                  body: {
                    title: sec.title,
                    order: String(sec.order),
                    is_required: sec.is_required || '0',
                    filled_by: sec.filled_by || 'patient',
                  },
                });
                if (!sRes.ok) {
                  err.textContent = `Lỗi khi sao chép phần "${sec.title}": ${sRes.message}. Vui lòng đối chiếu mẫu ${newCode}.`;
                  err.hidden = false;
                  return true;
                }
                // Copy parents before children so parent_question_id always exists
                const qs = [...(sec.questions || [])].sort((a, b) => (a.parent_question_id ? 1 : 0) - (b.parent_question_id ? 1 : 0));
                for (const q of qs) {
                  const qBody = {
                    question_id: qIdMap.get(q.question_id),
                    question_text: q.question_text,
                    type_question: q.type_question,
                    order: String(q.order),
                    is_required: q.is_required || '0',
                    allow_image: q.allow_image || '0',
                    trigger_image_upload: q.trigger_image_upload || '0',
                    help_text: q.help_text || null,
                    placeholder: q.placeholder || null,
                    parent_question_id: q.parent_question_id ? qIdMap.get(q.parent_question_id) || null : null,
                    show_if_answer: q.show_if_answer || null,
                  };
                  if (['radio', 'checkbox', 'select'].includes(q.type_question)) {
                    qBody.options = (q.options || []).map((o, idx) => ({
                      option_text: o.option_text,
                      option_value: o.option_value,
                      order: String(o.order ?? idx + 1),
                    }));
                  }
                  const qRes = await apiRequest(`/api/templates/sections/${encodeURIComponent(sRes.data.section_id)}/questions`, {
                    method: 'POST',
                    body: qBody,
                  });
                  if (!qRes.ok) {
                    err.textContent = `Lỗi khi sao chép câu hỏi "${q.question_id}": ${qRes.message}.`;
                    err.hidden = false;
                    return true;
                  }
                }
              }

              showToast(`Đã sao chép sang mẫu mới ${newCode}`, 'success');
              await navigate(`/admin/templates/${encodeURIComponent(newCode)}`, {
                origin: { type: 'admin-templates', label: 'Về danh sách mẫu', path: '/admin/templates' },
              });
            },
          },
        ],
      });
    });
  };

  await load();
}
