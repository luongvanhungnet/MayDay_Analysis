import {bindPageJump, pageJumpMarkup} from '../page-jump.js';
import {bindSearchFold,searchFoldButton,searchFoldPanel} from '../search-fold.js';
import {adminIcon, adminSortField, catalogSearchButton, openCatalogSearch, sortDirectoryRows} from './admin-controls.js';
import {openStudioCreate, renderTemplateStudio} from './template-studio.js';
import {directoryFilter} from './directory-search.js';
import {bindSearchInput,createLiveSearch,searchSpinner} from '../live-search.js';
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
export async function renderAdminFacilitiesView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminFacilities;
  const positions = cache.pages ??= {};
  const searchState = {open:false,keyword:'',sort:''};
  const ordered = rows => sortDirectoryRows(rows, searchState.sort, row=>row.name);
  const pageOf = adminPages(root,positions);
  let branches = [];
  let departments = [];
  let rooms = [];
  let branchDetail = null;
  let deptDetail = null;
  let roomDetail = null;
  let facilitySequence = 0;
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
    branches = Array.isArray(brRes.data) ? brRes.data : [];
    if (!branches.some((b) => String(b.id) === String(cache.branchId))) {
      cache.branchId = branches[0] ? String(branches[0].id) : '';
    }

    branchDetail = null;
    departments = [];
    departmentError = '';
    if (cache.branchId) {
      const [bDet, depRes] = await Promise.all([
        apiRequest(`/api/branches/${encodeURIComponent(cache.branchId)}`),
        apiRequest(`/api/departments?branch_id=${encodeURIComponent(cache.branchId)}`),
      ]);
      if (root.firstElementChild !== loading || seq!==facilitySequence) return;
      branchDetail = bDet.ok ? bDet.data : null;
      departments = depRes.ok && Array.isArray(depRes.data) ? depRes.data : [];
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
      rooms = rmRes.ok && Array.isArray(rmRes.data) ? rmRes.data : [];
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

  const render = () => {
    const branchPage = pageOf('fac-br',ordered(branches),'Phân trang chi nhánh');
    const depPage = pageOf('fac-dep',ordered(departments),'Phân trang khoa');
    const roomPage = pageOf('fac-room',ordered(rooms),'Phân trang phòng');
    const selectedBranch = branchDetail ?? branches.find((branch) => String(branch.id) === cache.branchId);
    const selectedDepartment = deptDetail ?? departments.find((department) => String(department.id) === cache.departmentId);
    const hasContact = (branch) => Boolean(String(branch.address ?? '').trim() && String(branch.phone ?? '').trim());
    const contactCount = branches.filter(hasContact).length;
    const metrics = [
      { label: 'Tổng cơ sở', value: branches.length, note: 'Trong hệ thống', icon: 'facilities' },
      { label: 'Đủ thông tin liên hệ', value: contactCount, note: 'Có địa chỉ và số điện thoại', icon: 'contact' },
      { label: 'Khoa trực thuộc', value: selectedBranch ? (departmentError ? '—' : departments.length) : '—', note: selectedBranch?.name || 'Chọn cơ sở để xem', icon: 'departments' },
    ];
    const renderUnits = ({ kind, title, addLabel, disabled, rows, page, selected, parent, detail, error, empty }) => `
      <section class="card facility-units" aria-labelledby="facility-${kind}-title">
        <div class="card-header">
          <h2 id="facility-${kind}-title" class="card-title">${title} (${rows.length})</h2>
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
    root.innerHTML = `
      <div class="page-header facilities-title">
        <div class="page-header-left">
          <p class="admin-section-label">Quản trị hệ thống</p>
          <h1 class="page-title">Cơ sở y tế</h1>
          <p class="page-subtitle">Tổ chức cơ sở, chi nhánh và các đơn vị khám.</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-go-users" class="btn btn-outline btn-sm">Tài khoản &amp; Phân công</button>
          <button type="button" id="btn-add-branch" class="btn btn-primary btn-sm">+ Thêm cơ sở</button>
          ${searchFoldButton('admin-facilities','Tìm trong cơ sở y tế',searchState.open)}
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

      <section class="card facilities-list" aria-labelledby="facilities-list-title">
        <h2 class="card-title" id="facilities-list-title">Danh sách cơ sở</h2>
        ${branches.length ? `<div class="table-wrap">
          <table class="data-table facility-table">
            <thead><tr><th scope="col">Cơ sở</th><th scope="col">Địa chỉ</th><th scope="col">Điện thoại</th><th scope="col">Liên hệ</th><th scope="col">Thao tác</th></tr></thead>
            <tbody>${branchPage.items.map((branch) => {
              const active = String(branch.id) === cache.branchId;
              const complete = hasContact(branch);
              return `<tr class="${active ? 'selected' : ''}">
                <td><button type="button" class="facility-select" data-select-branch="${escapeHtml(branch.id)}" aria-pressed="${active}" aria-controls="facility-branch-details">${escapeHtml(branch.name)}</button></td>
                <td>${escapeHtml(branch.address || 'Chưa cập nhật')}</td>
                <td>${escapeHtml(branch.phone || 'Chưa cập nhật')}</td>
                <td><span class="facility-badge ${complete ? 'is-complete' : ''}">${complete ? 'Đầy đủ' : 'Chưa đầy đủ'}</span></td>
                <td><div class="facility-row-actions">
                  <button type="button" class="btn btn-outline btn-sm" data-edit-branch="${escapeHtml(branch.id)}">Sửa</button>
                  <button type="button" class="btn btn-danger-soft btn-sm" data-del-branch="${escapeHtml(branch.id)}">Xóa</button>
                </div></td>
              </tr>`;
            }).join('')}</tbody>
          </table>
        </div>` : '<p class="empty-state">Chưa có cơ sở y tế. Bấm Thêm cơ sở để bắt đầu.</p>'}
        ${branchPage.nav || `<p class="facility-list-count">${branches.length} cơ sở</p>`}
      </section>

      ${selectedBranch ? `<div class="facility-structure" id="facility-branch-details" aria-label="Thông tin cơ sở được chọn">
        <section class="card facility-selected">
          <h2 class="card-title">${escapeHtml(selectedBranch.name)}</h2>
          <dl class="rec-facts">
            <div><dt>Địa chỉ</dt><dd>${escapeHtml(selectedBranch.address || 'Chưa cập nhật')}</dd></div>
            <div><dt>Điện thoại</dt><dd>${escapeHtml(selectedBranch.phone || 'Chưa cập nhật')}</dd></div>
          </dl>
        </section>
        ${renderUnits({ kind: 'dep', title: 'Khoa', addLabel: '+ Thêm khoa', disabled: !cache.branchId, rows: departments,
          page: depPage, selected: cache.departmentId, parent: selectedBranch.name, detail: deptDetail, error: departmentError, empty: 'Cơ sở này chưa có khoa.' })}
        ${renderUnits({ kind: 'room', title: 'Phòng', addLabel: '+ Thêm phòng', disabled: !cache.departmentId, rows: rooms,
          page: roomPage, selected: cache.roomId, parent: selectedDepartment?.name, detail: roomDetail, error: roomError,
          empty: selectedDepartment ? 'Khoa này chưa có phòng.' : 'Chọn một khoa để xem danh sách phòng.' })}
      </div>` : ''}
    `;

    focusHeadingOrMain();

    directoryFilter(root,{
      foldId:'admin-facilities',state:searchState,
      onOrderChange:focus=>{for(const key of ['fac-br','fac-dep','fac-room'])positions[key]=1;render();root.querySelector(focus)?.focus({preventScroll:true});},
      label:'Tìm chi nhánh, khoa, phòng, địa chỉ hoặc điện thoại',
      children:[...root.children].filter(el=>!el.classList.contains('page-header')),
      read:async signal=>{
        const [deps,rms]=await Promise.all(['/api/departments','/api/rooms'].map(url=>apiRequest(url,{signal})));
        if(!deps.ok||!rms.ok||!Array.isArray(deps.data)||!Array.isArray(rms.data))throw Error();
        const byId=rows=>new Map(rows.map(r=>[String(r.id),r]));
        const bs=byId(branches),ds=byId(deps.data);
        const depRows=deps.data.filter(d=>bs.has(String(d.branch_id)));
        const roomRows=rms.data.filter(r=>bs.has(String(ds.get(String(r.department_id))?.branch_id)));
        const info=(...xs)=>xs.filter(Boolean).join(' · ');
        return [
          ...branches.map(b=>({title:b.name,subtitle:info('Chi nhánh',b.address,b.phone),keys:[b.id],b:b.id})),
          ...depRows.map(d=>({title:d.name,subtitle:info('Khoa',bs.get(String(d.branch_id))?.name,d.description),keys:[d.id],b:d.branch_id,d:d.id})),
          ...roomRows.map(r=>{const d=ds.get(String(r.department_id));return {title:r.name,subtitle:info('Phòng',bs.get(String(d.branch_id))?.name,d.name,r.description),keys:[r.id],b:d.branch_id,d:d.id,r:r.id};})
        ];
      },
      pick:async hit=>{
        cache.branchId=String(hit.b);cache.departmentId=String(hit.d||'');cache.roomId=String(hit.r||'');
        for(const key of ['fac-br','fac-dep','fac-room'])delete positions[key];
        await load();
      }
    });

    for (const page of [branchPage,depPage,roomPage]) page.bind(render);
    root.querySelector('#btn-go-users').addEventListener('click', () => navigate('/admin/users'));

    root.querySelectorAll('[data-select-branch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        positions['fac-dep']=positions['fac-room']=1;
        cache.branchId = btn.dataset.selectBranch;
        cache.departmentId = '';
        cache.roomId = '';
        await load();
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
            <div class="field"><label for="br-addr">Địa chỉ <span class="req-mark">*</span></label><input id="br-addr" type="text" value="${escapeHtml(existing?.address || '')}" /></div>
          </div>
        `,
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
    root.querySelectorAll('[data-edit-branch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = branches.find((x) => String(x.id) === btn.dataset.editBranch);
        openBranchForm(b, btn);
      });
    });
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

    // Department CRUD
    const openDepForm = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa khoa' : `Thêm khoa dưới ${branchDetail?.name || ''}`,
        opener,
        bodyHtml: `
          <div id="dep-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="dep-name">Tên khoa <span class="req-mark">*</span></label><input id="dep-name" type="text" value="${escapeHtml(existing?.name || '')}" /></div>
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
              const res = await apiRequest(existing ? `/api/departments/${encodeURIComponent(existing.id)}` : '/api/departments', {
                method: existing ? 'PUT' : 'POST',
                body: {
                  branch_id: Number(cache.branchId),
                  name: dlg.querySelector('#dep-name').value.trim(),
                  description: desc || null,
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#dep-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              cache.departmentId = String(res.data.id);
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
          message: `Xóa khoa "${d.name}" khỏi chi nhánh "${branchDetail?.name || ''}"?`,
          confirmLabel: 'Xóa khoa',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/departments/${encodeURIComponent(d.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast('Đã xóa khoa', 'success');
        cache.departmentId = '';
        await load();
      });
    });

    // Room CRUD
    const openRoomForm = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa phòng' : `Thêm phòng dưới ${deptDetail?.name || ''}`,
        opener,
        bodyHtml: `
          <div id="rm-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="rm-name">Tên phòng <span class="req-mark">*</span></label><input id="rm-name" type="text" value="${escapeHtml(existing?.name || '')}" /></div>
            ${appState.nativeSchema ? '' : `<div class="field"><label for="rm-desc">Mô tả</label><textarea id="rm-desc">${escapeHtml(existing?.description || '')}</textarea></div>`}
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const desc = dlg.querySelector('#rm-desc')?.value.trim();
              const res = await apiRequest(existing ? `/api/rooms/${encodeURIComponent(existing.id)}` : '/api/rooms', {
                method: existing ? 'PUT' : 'POST',
                body: {
                  department_id: Number(cache.departmentId),
                  name: dlg.querySelector('#rm-name').value.trim(),
                  description: desc || null,
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#rm-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              cache.roomId = String(res.data.id);
              showToast(existing ? 'Đã cập nhật phòng' : 'Đã thêm phòng mới', 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-room')?.addEventListener('click', (e) => openRoomForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = rooms.find((x) => String(x.id) === btn.dataset.editRoom);
        openRoomForm(r, btn);
      });
    });
    root.querySelectorAll('[data-del-room]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const r = rooms.find((x) => String(x.id) === btn.dataset.delRoom);
        const ok = await confirmDialog({
          title: 'Xóa phòng?',
          message: `Xóa phòng "${r.name}" khỏi khoa "${deptDetail?.name || ''}"?`,
          confirmLabel: 'Xóa phòng',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/rooms/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast('Đã xóa phòng', 'success');
        cache.roomId = '';
        await load();
      });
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
      results.innerHTML=`<div class="card"><div class="inline-notice notice-danger" role="alert">${escapeHtml(message)}</div><button type="button" class="btn btn-outline btn-sm">${sortUnavailable?'Về mặc định':'Thử lại'}</button></div>`;
      results.querySelector('button').onclick=()=>{
        if(sortUnavailable){cache.sort='';cache.page=1;const field=root.querySelector('#u-sort');if(field)field.value='';}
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

  const formatAssignment = (u) => {
    if (!u?.branch_id) return 'Chưa phân công';
    const b = branches.find((x) => Number(x.id) === Number(u.branch_id))?.name || `Chi nhánh #${u.branch_id}`;
    const d = allDepts.find((x) => Number(x.id) === Number(u.department_id))?.name || (u.department_id ? `Khoa #${u.department_id}` : '');
    const r = allRooms.find((x) => Number(x.id) === Number(u.room_id))?.name || (u.room_id ? `Phòng #${u.room_id}` : '');
    return [b, d, r].filter(Boolean).join(' → ');
  };

  const activeUser = (u) => Number(u.is_active) === 1;
  const initialsFor = (u) => String(u.full_name || '').trim().split(/\s+/u).slice(-2).map((word) => [...word][0] || '').join('').toLocaleUpperCase('vi') || '?';
  const userStatus = (u, full = false) => `<span class="badge admin-account-status ${activeUser(u) ? 'badge-ok' : 'badge-cancelled'}">${activeUser(u) ? 'Hoạt động' : full ? 'Ngừng hoạt động' : 'Ngừng'}</span>`;

  const render = (keep=null, detailOnly=false) => {
    const totalPages = Math.max(1, Math.ceil(totalUsers / PAGE_LIMIT));
    const selRoleKey = selectedDetail ? roleKeyById(selectedDetail.role_id) : '';
    const isSelf = selectedDetail && Number(selectedDetail.user_id) === Number(appState.user.id);
    const staffRoles = roles.filter((r) => !['admin', 'patient'].includes(r.name));
    const nonAdminRoles = roles.filter((r) => r.name !== 'admin');

    const html = `
      <div class="page-header admin-workspace-title">
        <div class="page-header-left">
          <p class="admin-section-label">Quản trị hệ thống</p>
          <h1 class="page-title">Tài khoản &amp; phân công</h1>
          <p class="page-subtitle">Quản lý quyền truy cập và phạm vi làm việc theo cơ sở.</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-add-user" class="btn btn-primary btn-sm">+ Thêm tài khoản</button>
          <button type="button" id="btn-add-staff" class="btn btn-primary btn-sm">+ Thêm nhân viên</button>
        </div>
      </div>

      <div class="split-grid admin-account-directory" id="u-results">
        <section class="card admin-account-list" aria-labelledby="u-list-title">
          <div class="card-header">
            <h2 id="u-list-title" class="card-title">Danh sách tài khoản</h2>
            <div class="admin-account-list-tools">
              <span class="badge badge-neutral" id="u-total" role="status" aria-atomic="true">${totalUsers} tài khoản</span>
              ${searchFoldButton('admin-accounts','Tìm tài khoản')}
            </div>
          </div>
        ${searchFoldPanel('admin-accounts',`
        <form id="u-filter" class="filter-bar admin-account-filter" role="search" aria-label="Tìm tài khoản">
          <div class="field admin-account-query">
            <label for="u-keyword">Tên, số điện thoại hoặc mã tài khoản</label>
            <div class="admin-account-query-wrap">
              <span class="admin-query-glyph">${adminIcon('search',17)}</span>
              <input id="u-keyword" type="search" maxlength="100" autocomplete="off" aria-describedby="u-search-help" placeholder="Ví dụ: Nguyễn An hoặc 4 số cuối" value="${escapeHtml(cache.keyword||'')}" />
            </div>
          </div>
          <div class="field">
            <label for="u-filter-role">Lọc theo vai trò</label>
            <select id="u-filter-role">
              <option value="all" ${cache.roleId === 'all' ? 'selected' : ''}>Tất cả vai trò</option>
              ${roles
                .map(
                  (r) =>
                    `<option value="${escapeHtml(r.id)}" ${String(cache.roleId) === String(r.id) ? 'selected' : ''}>${escapeHtml(roleLabelFromKey(r.name))}</option>`
                )
                .join('')}
            </select>
          </div>

          <div class="field"><label for="u-active">Trạng thái</label><select id="u-active">
            <option value="">Tất cả</option><option value="1" ${cache.active==='1'?'selected':''}>Hoạt động</option>
            <option value="0" ${cache.active==='0'?'selected':''}>Ngừng hoạt động</option></select></div>
          ${adminSortField('u-sort',cache.sort||'',{defaultLabel:'Tài khoản mới nhất',dates:[['oldest','Tài khoản cũ nhất']]})}
          <small id="u-search-help" class="field-help">Kết quả tự cập nhật khi bạn nhập hoặc đổi bộ lọc.</small>
          <button type="button" id="u-clear" class="btn btn-outline btn-sm">Xóa bộ lọc</button>
        </form>`)}
        <div id="u-list-body" aria-label="Kết quả tìm tài khoản">
          ${users.length === 0
              ? `<div class="empty-state">Không tìm thấy tài khoản. Thử tên khác, một phần số điện thoại hoặc xóa bộ lọc.</div>`
              : `<div class="card-list admin-account-rows">
                ${users.map((u) => {
                  const selected = String(u.user_id) === String(cache.selectedId);
                  return `<button type="button" class="list-card admin-account-row ${selected ? 'selected' : ''}" data-select-user="${escapeHtml(u.user_id)}" aria-pressed="${selected}" aria-controls="user-detail-panel">
                    <span class="admin-account-avatar" aria-hidden="true">${escapeHtml(initialsFor(u))}</span>
                    <span class="admin-account-row-copy"><strong>${escapeHtml(u.full_name)}</strong>
                    <small>${escapeHtml(roleNameById(u.role_id))} · <span class="mono">${escapeHtml(maskPhone(u.phone))}</span></small></span>
                    ${userStatus(u)}
                    <span class="admin-account-mobile-arrow">${adminIcon('arrow',16)}</span>
                  </button>`;
                }).join('')}
              </div>`}
          <div class="pagination">
            <span>Trang ${cache.page}/${totalPages} (Tổng ${totalUsers})</span>
            <div class="pagination-controls">
              ${pageJumpMarkup('u', cache.page, totalPages)}
              <span class="pagination-steps">
                <button type="button" class="btn btn-outline btn-sm" id="u-prev" ${cache.page <= 1 ? 'disabled' : ''}>Trang trước</button>
                <button type="button" class="btn btn-outline btn-sm" id="u-next" ${cache.page >= totalPages ? 'disabled' : ''}>Trang sau</button>
              </span>
            </div>
          </div>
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
                <p>${escapeHtml(roleNameById(selectedDetail.role_id))}</p>
              </div>
              ${userStatus(selectedDetail,true)}
            </div>
            <section class="admin-account-subsection" aria-labelledby="user-account-info">
              <h3 id="user-account-info">Thông tin tài khoản</h3>
              <dl class="admin-account-facts">
                <div><dt>Điện thoại (chỉ quản trị viên)</dt><dd class="mono">${escapeHtml(selectedDetail.phone)}</dd></div>
                <div><dt>Giới tính</dt><dd>${escapeHtml(genderLabel(selectedDetail.gender))}</dd></div>
              </dl>
            </section>

            ${
              !['patient', 'admin'].includes(selRoleKey)
                ? `
              <section class="admin-account-subsection" aria-labelledby="user-assignment-title">
              <h3 id="user-assignment-title">Phân công phòng khám</h3>
              <p class="admin-assignment-current">${escapeHtml(formatAssignment(selectedDetail))}</p>
              <form id="assign-form" class="form-stack">
                <p class="field-help">Đổi Chi nhánh sẽ xóa Khoa và Phòng đã chọn.</p>
                <div id="assign-err" class="inline-notice notice-danger" role="alert" hidden></div>
                ${renderCascadeSelectsHtml('asg', selectedDetail)}
                <div class="form-actions">
                  <button type="submit" id="btn-save-assign" class="btn btn-primary btn-sm">Lưu phân công</button>
                </div>
              </form>
              </section>
            `
                : `<p class="muted">Tài khoản ${escapeHtml(roleNameById(selectedDetail.role_id))} không yêu cầu phân công phòng khám.</p>`
            }

            <div class="page-actions admin-account-detail-actions">
              <button type="button" id="btn-edit-user" class="btn btn-outline btn-sm">Sửa thông tin</button>
              ${
                !isSelf
                  ? `
                <button type="button" id="btn-toggle-active" class="btn btn-outline btn-sm">
                  ${Number(selectedDetail.is_active) === 1 ? 'Ngừng hoạt động' : 'Kích hoạt lại'}
                </button>
                ${appState.nativeSchema ? '' : '<button type="button" id="btn-del-user" class="btn btn-danger-soft btn-sm">Xóa tài khoản</button>'}
              `
                  : `<span class="muted">Đang bảo vệ vai trò &amp; trạng thái của chính bạn</span>`
              }
            </div>
          `
              : `<p class="admin-section-label">Chi tiết tài khoản</p><div class="empty-state">Chọn một tài khoản trong danh sách để xem chi tiết.</div>`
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
    bindSearchFold(root,'admin-accounts');
    const filter=root.querySelector('#u-filter');
    const apply=(clear=false,immediate=false)=>{
      const kw=filter.querySelector('#u-keyword'), role=filter.querySelector('#u-filter-role'),active=filter.querySelector('#u-active'),order=filter.querySelector('#u-sort');
      if(clear){kw.value=order.value=active.value='';role.value='all';kw.dispatchEvent(new Event('live-search-reset'));}
      cache.keyword=kw.value;cache.roleId=role.value;cache.active=active.value;cache.sort=order.value;cache.page=1;cache.selectedId=null;
      live.schedule(null,{immediate});
    };
    filter.addEventListener('submit',e=>{e.preventDefault();apply(false,true);});
    bindSearchInput(filter.querySelector('#u-keyword'),()=>apply());
    filter.addEventListener('change',e=>{if(e.target.matches('select'))apply(false,true);});
    filter.querySelector('#u-clear').addEventListener('click',()=>apply(true,true));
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
        message: `Xóa mềm tài khoản "${selectedDetail.full_name}" (${roleNameById(selectedDetail.role_id)})? Tài khoản sẽ ngừng truy cập ngay lập tức.`,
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
      showToast('Đã xóa mềm tài khoản', 'success');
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
  let selectedRoleId = null;
  const positions = {};
  const searchState = {open:false,keyword:'',sort:''};
  const orderRoles = rows=>sortDirectoryRows(rows,searchState.sort,row=>roleLabelFromKey(row.name));
  const orderPermissions = rows=>sortDirectoryRows(rows,searchState.sort,row=>row.description||row.name,row=>row.id??row.permission_id);
  const tabs = [['matrix','Ma trận quyền'], ['assignment','Phân quyền theo vai trò'], ['catalog','Danh mục quyền']];
  let activeTab = 'matrix', firstRender = true;
  const panelAttrs = key => `id="ar-panel-${key}" role="tabpanel" aria-labelledby="ar-tab-${key}" tabindex="0" ${activeTab === key ? '' : 'hidden'}`;
  const pageOf = adminPages(root,positions);
  let roles = [];
  let permissions = [];
  let matrixRoles = [];
  let matrixGrants = new Map();
  const roleGrantReads = new Map();

  const load = async () => {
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
    roles = Array.isArray(rRes.data) ? rRes.data : [];
    permissions = Array.isArray(pRes.data) ? pRes.data : [];
    if (!selectedRoleId || !roles.some((r) => String(r.id) === String(selectedRoleId))) {
      selectedRoleId = roles.find((r) => r.name === 'doctor')?.id ?? roles[0]?.id ?? null;
    }
    positions['ar-roles'] ??= 1+Math.floor(Math.max(0,roles.findIndex(r=>String(r.id)===String(selectedRoleId)))/8);
    // A matrix cell describes assigned directory permissions, not authorization
    // inferred from a role name or from the design's sample data.
    matrixRoles = ['admin', 'doctor', 'nurse', 'patient'].map(name => roles.find(r => r.name === name)).filter(Boolean);
    if (!matrixRoles.length) matrixRoles = roles.slice(0, 4);
    const ids = [...new Set([...matrixRoles.map(role => String(role.id)), ...(selectedRoleId == null ? [] : [String(selectedRoleId)])])];
    const grants = await Promise.all(ids.map(async roleId => {
      const res = await apiRequest(`/api/role_permissions/role/${encodeURIComponent(roleId)}`, options);
      return [roleId, res.ok && Array.isArray(res.data) ? res.data : null];
    }));
    if (!current()) return;
    matrixGrants = new Map(grants);
    render();
  };

  const render = () => {
    const rolePage = pageOf('ar-roles',orderRoles(roles),'Phân trang vai trò');
    const permPage = pageOf('ar-perms',orderPermissions(permissions),'Phân trang danh mục quyền');
    const matrixPage = pageOf('ar-matrix', orderPermissions(permissions), 'Phân trang ma trận quyền', 6);
    const grantsByRole = new Map(matrixRoles.map(r => {
      const entries = matrixGrants.get(String(r.id));
      return [String(r.id), entries ? new Set(entries.map(p => String(p.permission_id))) : null];
    }));
    const matrixCell = (permissionId, roleId) => {
      const assignments = grantsByRole.get(String(roleId));
      if (!assignments) return '<span title="Không tải được dữ liệu">?</span><span class="sr-only">Chưa xác minh</span>';
      if (!assignments.has(String(permissionId))) return '<span aria-hidden="true">–</span><span class="sr-only">Chưa cấp</span>';
      return `<span class="admin-matrix-tick">${adminIcon('check',16)}<span class="sr-only">Đã cấp</span></span>`;
    };
    const updateMatrixRole = (roleId, entries) => {
      const id = String(roleId);
      matrixGrants.set(id, entries);
      if (!grantsByRole.has(id)) return;
      grantsByRole.set(id, entries ? new Set(entries.map(p => String(p.permission_id))) : null);
      // Update only cells for this role. Keep the tab, modal opener and focus mounted.
      root.querySelectorAll('#ar-panel-matrix [data-matrix-role]').forEach(cell => {
        if (cell.dataset.matrixRole === id) cell.innerHTML = matrixCell(cell.dataset.matrixPermission,id);
      });
    };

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
          ${searchFoldButton('admin-roles','Tìm vai trò hoặc quyền',searchState.open)}
        </div>
      </div>

      <div class="admin-roles-workspace">
        <div class="admin-role-tabs" role="tablist" aria-label="Nội dung quản lý quyền">
          ${tabs.map(([key,label])=>`<button type="button" role="tab" id="ar-tab-${key}" aria-controls="ar-panel-${key}" aria-selected="${activeTab === key}" tabindex="${activeTab === key ? 0 : -1}" data-ar-tab="${key}">${label}</button>`).join('')}
        </div>
      <section class="card admin-role-matrix" ${panelAttrs('matrix')}>
        <h2 id="role-matrix-title" class="card-title">Ma trận quyền</h2>
        <p class="field-help">Đối chiếu các quyền trong danh mục với dữ liệu đã cấp cho từng vai trò.</p>
        ${matrixPage.items.length && matrixRoles.length ? `
          <div class="table-wrap" role="region" aria-label="Cuộn bảng ma trận quyền" tabindex="0">
            <table class="data-table">
              <thead><tr><th scope="col">Tác vụ</th>${matrixRoles.map(r => `<th scope="col">${escapeHtml(roleLabelFromKey(r.name))}</th>`).join('')}</tr></thead>
              <tbody>${matrixPage.items.map(p => `<tr><th scope="row"><strong>${escapeHtml(p.description || p.name)}</strong>${p.description ? `<small>${escapeHtml(p.name)}</small>` : ''}</th>
                ${matrixRoles.map(r => `<td data-matrix-role="${escapeHtml(r.id)}" data-matrix-permission="${escapeHtml(p.id)}">${matrixCell(p.id, r.id)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
          ${matrixPage.nav}
          <p class="field-help">Dấu tích nghĩa là quyền đã cấp; dấu “?” nghĩa là chưa tải được dữ liệu. Phạm vi truy cập còn phụ thuộc kiểm tra của hệ thống.</p>
        ` : '<div class="empty-state">Chưa có dữ liệu vai trò và quyền.</div>'}
      </section>
      <div class="admin-role-management" ${panelAttrs('assignment')}>
        <!-- Roles -->
        <div class="card">
          <h2 class="card-title" style="margin-bottom:10px;">Danh mục vai trò (${roles.length})</h2>
          <div class="card-list">
            ${rolePage.items
              .map(
                (r) => `
              <button type="button" aria-haspopup="dialog" class="list-card ar-role-choice ${String(r.id) === String(selectedRoleId) ? 'selected' : ''}" data-pick-role="${escapeHtml(r.id)}" aria-pressed="${String(r.id) === String(selectedRoleId)}">
                <span class="list-card-row">
                  <strong>${escapeHtml(roleLabelFromKey(r.name))}</strong>
                  <span class="badge badge-neutral mono">${escapeHtml(r.name)}</span>
                </span>
                <span class="muted">${escapeHtml(r.description || '—')}</span>
              </button>
            `
              )
              .join('')}
          </div>
          ${rolePage.nav}
        </div>

      </div>

      <!-- Permission Catalog -->
      <div class="card" ${panelAttrs('catalog')}>
        <div class="card-header">
          <h2 class="card-title">Danh mục quyền hệ thống (${permissions.length})</h2>
        </div>
        ${
          permissions.length === 0
            ? `<div class="empty-state">Chưa có quyền nào trong danh mục.</div>`
            : `<div class="card-list">
                ${permPage.items
                  .map(
                    (p) => `
                  <div class="list-card">
                    <div class="list-card-row">
                      <div>
                        <strong class="mono">${escapeHtml(p.name)}</strong>
                        <div class="muted">${escapeHtml(p.description || '—')}</div>
                      </div>
                      <div style="display:flex; gap:6px;">
                        <button type="button" class="btn btn-outline btn-sm" data-edit-perm="${escapeHtml(p.id)}">Sửa</button>
                        <button type="button" class="btn btn-danger-soft btn-sm" data-del-perm="${escapeHtml(p.id)}">Xóa</button>
                      </div>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
        }
        ${permPage.nav}
      </div>
      </div>
    `;

    if (firstRender) { firstRender = false; focusHeadingOrMain(); }

    // Switching tabs never remounts editable controls or loses a pager position.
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
    directoryFilter(root,{
      foldId:'admin-roles',state:searchState,
      onOrderChange:focus=>{for(const key of ['ar-roles','ar-perms','ar-matrix'])positions[key]=1;render();root.querySelector(focus)?.focus({preventScroll:true});},
      label:'Tìm vai trò hoặc quyền theo tên, mã, mô tả',
      children:[root.querySelector('.admin-roles-workspace')],
      read:async()=>[
        ...roles.map(r=>({id:r.id,kind:'role',title:roleLabelFromKey(r.name),subtitle:['Vai trò',r.name,r.description].filter(Boolean).join(' · ')})),
        ...permissions.map(p=>({id:p.id,kind:'permission',title:p.name,subtitle:['Quyền',p.description].filter(Boolean).join(' · ')}))
      ],
      pick:async hit=>{
        if(hit.kind==='role'){
          activeTab='assignment';selectedRoleId=hit.id;positions['ar-grants']=1;
          positions['ar-roles']=1+Math.floor(orderRoles(roles).findIndex(x=>x.id===hit.id)/8);
          render();const trigger=[...root.querySelectorAll('[data-pick-role]')].find(b=>b.dataset.pickRole===String(hit.id));showRole(hit.id,trigger);return;
        }
        activeTab='catalog';
        positions['ar-perms']=1+Math.floor(orderPermissions(permissions).findIndex(x=>x.id===hit.id)/8);
        render();
        const dest=[...root.querySelectorAll('[data-edit-perm]')].find(b=>b.dataset.editPerm===String(hit.id));dest?.focus();
      }
    });

    for (const page of [matrixPage,rolePage,permPage]) page.bind(render);
    const showRole = (roleId, opener, priorChoice='') => {
      selectedRoleId=String(roleId);
      root.querySelectorAll('[data-pick-role]').forEach(b=>{
        const selected=b.dataset.pickRole===selectedRoleId;
        b.setAttribute('aria-pressed',String(selected));b.classList.toggle('selected',selected);
      });
      const currentRole=roles.find(r=>String(r.id)===String(roleId));
      const matrixPanel = root.querySelector('#ar-panel-matrix');
      if(!currentRole)return;
      openDialog({title:'Quyền của '+roleLabelFromKey(currentRole.name),opener,
        description:'Xem các quyền đã cấp hoặc chọn quyền để cấp thêm.',
        bodyHtml:'<div id="ar-dialog-results" aria-live="polite"></div>',
        onMount:dlg=>{
          const out=dlg.querySelector('#ar-dialog-results');
          let pageNo=1;
          async function fetchGrants(){
            if(!matrixPanel?.isConnected)return;
            const key=String(roleId), readNumber=(roleGrantReads.get(key)||0)+1;
            roleGrantReads.set(key,readNumber);
            out.innerHTML=searchSpinner('Đang tải quyền…');
            const res=await apiRequest('/api/role_permissions/role/'+encodeURIComponent(roleId),{signal:AbortSignal.timeout(10000)});
            const rows=res.ok&&Array.isArray(res.data)?res.data:null;
            if(matrixPanel.isConnected&&readNumber===roleGrantReads.get(key))updateMatrixRole(roleId,rows);
            if(!out.isConnected)return;
            if(!rows){out.innerHTML='<p role="alert">Không tải được quyền.</p><button class="btn btn-outline">Thử lại</button>';out.querySelector('button').onclick=fetchGrants;return;}
            function draw(){
              const page=listPage(orderPermissions(rows),pageNo,8);pageNo=page.current;
              const available=orderPermissions(permissions).filter(p=>!rows.some(g=>String(g.permission_id)===String(p.id)));
              out.innerHTML=`<h3>Đã cấp (${rows.length})</h3><div class="card-list">${page.items.map(g=>
                `<div class="list-card"><strong>${escapeHtml(g.description||g.name)}</strong> <small>${escapeHtml(g.name)}</small>
                  ${currentRole.name==='admin'?'':`<button type="button" class="btn btn-danger-soft btn-sm" data-revoke="${escapeHtml(g.permission_id)}">Thu hồi</button>`}</div>`).join('')||'<p>Chưa cấp quyền nào.</p>'}</div>
                ${listPageControls(page,'ar-grants','Phân trang quyền đã cấp')}
                ${available.length?`<label class="field">Cấp thêm quyền<select id="grant-perm-sel">${available.map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.description||p.name)} · ${escapeHtml(p.name)}</option>`).join('')}</select></label>
                <button type="button" class="btn btn-primary" id="btn-grant-perm">Cấp quyền</button>`:''}`;
              attachListPagination(out,'ar-grants',d=>pageNo+=d,draw);
              const sel=out.querySelector('select');if(sel&&[...sel.options].some(o=>o.value===priorChoice))sel.value=priorChoice;
              if(sel)sel.onchange=()=>{priorChoice=sel.value;};
              const refresh=fetchGrants;
              const grant=out.querySelector('#btn-grant-perm');
              if(grant)grant.onclick=async()=>{
                grant.disabled=true;const result=await apiRequest('/api/role_permissions',{method:'POST',body:{role_id:Number(roleId),permissions:[Number(sel.value)]}});
                if(!result.ok){showToast(result.message,'error');grant.disabled=false;return;}
                showToast('Đã cấp quyền','success');await refresh();
              };
              out.querySelectorAll('[data-revoke]').forEach(b=>b.onclick=()=>{
                const perm=rows.find(g=>String(g.permission_id)===b.dataset.revoke);
                const field=document.createElement('div');field.className='inline-notice';field.innerHTML=`Thu hồi quyền <strong>${escapeHtml(perm.name)}</strong>? <button class="btn btn-danger-soft">Xác nhận thu hồi</button> <button class="btn btn-outline">Hủy</button>`;
                b.replaceWith(field);const [yes,no]=field.querySelectorAll('button');no.onclick=draw;no.focus();yes.onclick=async()=>{
                  yes.disabled=no.disabled=true;const result=await apiRequest('/api/role_permissions/role/'+encodeURIComponent(roleId)+'/permission/'+encodeURIComponent(perm.permission_id),{method:'DELETE'});
                  if(!result.ok){showToast(result.message,'error');draw();return;}showToast('Đã thu hồi quyền','success');await refresh();
                };
              });
            }draw();
          }fetchGrants();
        }
      });
    };
    root.querySelectorAll('[data-pick-role]').forEach(b=>b.onclick=()=>showRole(b.dataset.pickRole,b));

    root.querySelector('#btn-add-role').addEventListener('click', (e) => {
      openDialog({
        title: 'Thêm vai trò mới',
        opener: e.currentTarget,
        bodyHtml: `
          <div id="rl-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="rl-name">Tên vai trò (chữ thường/gạch dưới) <span class="req-mark">*</span></label><input id="rl-name" type="text" placeholder="VD: custom_reviewer" /></div>
            <div class="field"><label for="rl-desc">Mô tả</label><textarea id="rl-desc"></textarea></div>
            <div class="field" ${appState.nativeSchema ? 'hidden' : ''}>
              <label for="rl-parent">Vai trò cha</label>
              <select id="rl-parent" ${appState.nativeSchema ? 'disabled hidden' : ''}>
                <option value="">-- Không có --</option>
                ${roles.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(roleLabelFromKey(r.name))} (${escapeHtml(r.name)})</option>`).join('')}
              </select>
            </div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const parentVal = dlg.querySelector('#rl-parent').value;
              const desc = dlg.querySelector('#rl-desc').value.trim();
              const res = await apiRequest('/api/roles', {
                method: 'POST',
                body: {
                  name: dlg.querySelector('#rl-name').value.trim(),
                  description: desc || null,
                  parent_role_id: parentVal ? Number(parentVal) : null,
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#rl-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              activeTab = 'assignment';
              selectedRoleId = res.data.id;
              delete positions['ar-roles'];
              positions['ar-grants']=1;
              showToast('Đã tạo vai trò mới', 'success');
              await load();
            },
          },
        ],
      });
    });

    const openPermModal = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa quyền' : 'Thêm quyền mới',
        opener,
        bodyHtml: `
          <div id="pm-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="pm-name">Tên quyền (chữ thường/gạch dưới) <span class="req-mark">*</span></label><input id="pm-name" type="text" value="${escapeHtml(existing?.name || '')}" placeholder="VD: review_queue" /></div>
            <div class="field"><label for="pm-desc">Mô tả</label><textarea id="pm-desc">${escapeHtml(existing?.description || '')}</textarea></div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const desc = dlg.querySelector('#pm-desc').value.trim();
              const res = await apiRequest(existing ? `/api/permissions/${encodeURIComponent(existing.id)}` : '/api/permissions', {
                method: existing ? 'PUT' : 'POST',
                body: {
                  name: dlg.querySelector('#pm-name').value.trim(),
                  description: desc || null,
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#pm-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              showToast(existing ? 'Đã cập nhật quyền' : 'Đã thêm quyền mới', 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-perm').addEventListener('click', (e) => openPermModal(null, e.currentTarget));
    root.querySelectorAll('[data-edit-perm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = permissions.find((x) => String(x.id) === btn.dataset.editPerm);
        openPermModal(p, btn);
      });
    });
    root.querySelectorAll('[data-del-perm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const p = permissions.find((x) => String(x.id) === btn.dataset.delPerm);
        const ok = await confirmDialog({
          title: 'Xóa quyền khỏi danh mục?',
          message: `Xóa quyền "${p.name}" sẽ gỡ quyền này khỏi tất cả vai trò đang được cấp.`,
          confirmLabel: 'Xóa quyền',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/permissions/${encodeURIComponent(p.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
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
  clearDirtyGuard();
  const cache = appState.viewCache.adminTemplates;
  const PAGE_LIMIT = 8;
  let items = [];
  let total = 0;
  let loadRevision=0;
  const draftStash={};

  const live=createLiveSearch({
    pending(){
      const list=root.querySelector('#tpl-list-results');
      if(list)list.innerHTML=searchSpinner();
    },run:(_,ticket)=>load(ticket)
  });
  const load = async (ticket=null) => {
    const revision=++loadRevision;
    const mounted=Boolean(root.querySelector('#tpl-list-results'));
    if(!ticket){live.cancel();if(mounted)root.querySelector('#tpl-list-results').innerHTML=searchSpinner();else root.innerHTML=renderSkeleton('Đang tải danh sách mẫu phiếu...');}
    const marker=root.firstElementChild;
    const query=new URLSearchParams({page:String(cache.page),limit:String(PAGE_LIMIT)});
    if(cache.keyword?.trim())query.set('keyword',cache.keyword.trim());
    const sort=cache.sort||'';
    if(sort)query.set('sort',sort);
    const res=await apiRequest(`/api/templates/all?${query}`,{signal:ticket?AbortSignal.any([ticket.signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)});
    if(revision!==loadRevision||!marker?.isConnected||!root.contains(marker)||ticket&&!ticket.isCurrent())return;
    const sortUnavailable=res.ok&&sort&&res.sortApplied!==sort;
    if (!res.ok||sortUnavailable) {
      const list=mounted?root.querySelector('#tpl-list-results'):root;
      const message=sortUnavailable?'Máy chủ chưa hỗ trợ cách sắp xếp này. Chọn Mới nhất trước hoặc thử lại sau khi cập nhật máy chủ.':res.message;
      list.innerHTML=`<div class="inline-notice notice-danger" role="alert">${escapeHtml(message)}</div><button type="button" class="btn btn-outline">${sortUnavailable?'Về mặc định':'Thử lại'}</button>`;
      const status=document.querySelector('#dialog-root #catalog-match-count');if(status)status.textContent=message;
      list.querySelector('button').onclick=()=>{
        if(sortUnavailable){cache.sort='';cache.page=1;}
        return ticket?live.schedule(null,{immediate:true}):load();
      };
      return;
    }
    items = Array.isArray(res.data) ? res.data : [];
    total = Number(res.total ?? items.length);
    render(mounted);
    const status=document.querySelector('#dialog-root #catalog-match-count');
    if(status)status.textContent=total+' mẫu phù hợp';
  };

  const render = (keep=false) => {
    const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));
    const html = `
      <div class="page-header admin-workspace-title">
        <div class="page-header-left">
          <p class="admin-section-label">Quản trị hệ thống</p>
          <h1 class="page-title">Tất cả mẫu khám</h1>
          <p class="page-subtitle">Tra cứu mẫu phiếu, xem các phần và câu hỏi trong từng mẫu.</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-create-tpl" class="btn btn-primary btn-sm" aria-haspopup="dialog">+ Tạo mẫu khám</button>
        </div>
      </div>

      <section class="card admin-template-catalog" aria-labelledby="admin-template-catalog-title">
        <div class="card-header"><h2 id="admin-template-catalog-title" class="card-title">Danh mục mẫu phiếu</h2>
          ${catalogSearchButton('tpl-search-open','Tìm mẫu khám')}</div>
      <div id="tpl-list-results" aria-label="Kết quả tìm mẫu phiếu">
        ${
          items.length === 0
            ? `<div class="empty-state">${cache.keyword?.trim()?'Không tìm thấy mẫu phù hợp.':'Chưa có mẫu phiếu nào.'}</div>`
            : `<div class="admin-template-grid">
                ${items
                  .map(t => {
                    const active = t.is_active === true || t.is_active === '1' || t.is_active === 1 || t.status === 'DANG_DUNG';
                    const type = {MAN:'Mạn tính', CAP:'Cấp tính', TUY_CHINH:'Tùy chỉnh', BENH_AN:'Bệnh án'}[t.record_type] || t.record_type;
                    return `<article class="list-card admin-template-card">
                      <div class="admin-template-card-copy">
                        <h3>${escapeHtml(t.name)}</h3>
                        <p class="muted"><span class="mono">${escapeHtml(t.code_template)}</span> · Phiên bản ${escapeHtml(t.version || '1.0')}</p>
                        ${t.description ? `<p class="field-help">${escapeHtml(t.description)}</p>` : ''}
                        <div class="admin-template-badges">
                          <span class="badge ${active ? 'badge-ok' : 'badge-neutral'}">${active ? 'Hoạt động' : 'Tạm ẩn'}</span>
                          ${type ? `<span class="badge badge-neutral">${escapeHtml(type)}</span>` : ''}
                        </div>
                      </div>
                      <button type="button" class="btn btn-primary btn-sm" data-open-tpl="${escapeHtml(t.code_template)}">Mở chi tiết &amp; xem trước</button>
                    </article>`;
                  })
                  .join('')}
              </div>`
        }

        <div class="pagination">
          <span>Trang ${cache.page}/${totalPages} (Tổng ${total} mẫu)</span>
          <div class="pagination-controls">
            ${pageJumpMarkup('tpl', cache.page, totalPages)}
            <span class="pagination-steps">
              <button type="button" class="btn btn-outline btn-sm" id="tpl-prev" ${cache.page <= 1 ? 'disabled' : ''}>Trang trước</button>
              <button type="button" class="btn btn-outline btn-sm" id="tpl-next" ${cache.page >= totalPages ? 'disabled' : ''}>Trang sau</button>
            </span>
          </div>
        </div>
      </div></section>
    `;

    if(keep){
      const dom=document.createElement('template');dom.innerHTML=html;
      root.querySelector('#tpl-list-results').replaceWith(dom.content.querySelector('#tpl-list-results'));
    }else{
      root.innerHTML=html;focusHeadingOrMain();
      const opener=root.querySelector('#tpl-search-open');
      opener.onclick=()=>openCatalogSearch(opener,{id:'tpl-search',label:'Tìm mẫu khám',value:cache.keyword,sort:cache.sort||'',
        sortOptions:{defaultLabel:'Mẫu tạo mới nhất',dates:[['newest','Cập nhật mới nhất'],['oldest','Cập nhật cũ nhất']]},count:()=>total+' mẫu phù hợp',
        change:(value,sort,{immediate})=>{cache.keyword=value;cache.sort=sort;cache.page=1;live.schedule(null,{immediate});}});
    }

    root.querySelectorAll('[data-open-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate(`/admin/templates/${encodeURIComponent(btn.dataset.openTpl)}`, {
          origin: { type: 'admin-templates', label: 'Về danh sách mẫu', path: '/admin/templates' },
        });
      });
    });

    bindPageJump(root,'tpl',async page=>{cache.page=page; await load(); root.querySelector('#tpl-page-number')?.focus();});
    root.querySelector('#tpl-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });
    root.querySelector('#tpl-next')?.addEventListener('click', async () => {
      cache.page = Math.min(totalPages, cache.page + 1);
      await load();
    });

    if(!keep)root.querySelector('#btn-create-tpl')?.addEventListener('click', (e) => {
      if(appState.nativeSchema){
        openStudioCreate(e.currentTarget,async data=>{await renderTemplateStudio(root,{startId:data.id,back:()=>renderAdminTemplatesListView(root)});},draftStash);return;
      }
      openDialog({
        title: 'Tạo mẫu phiếu mới',
        opener: e.currentTarget,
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
    });
  };

  await load();
}

export async function renderAdminTemplateDetailView(root, code) {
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
