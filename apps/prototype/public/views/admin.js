import {
  apiRequest,
  escapeHtml,
  showToast,
  openDialog,
  confirmDialog,
} from '../api.js';
import {
  appState,
  navigate,
  clearDirtyGuard,
  focusHeadingOrMain,
} from '../router.js';

// ---- 1. Facilities: Branch -> Department -> Room ----
export async function renderAdminFacilitiesView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminFacilities;
  let data = null;

  const load = async () => {
    const res = await apiRequest('/api/proto/facilities');
    if (!res.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(res.message)}</div>`;
      return;
    }
    data = res.data;
    if (!data.branches.some((b) => b.id === cache.branchId)) {
      cache.branchId = data.branches[0]?.id || '';
    }
    const deps = data.departments.filter((d) => d.branchId === cache.branchId);
    if (!deps.some((d) => d.id === cache.departmentId)) {
      cache.departmentId = deps[0]?.id || '';
    }
    render();
  };

  const render = () => {
    const selectedBranch = data.branches.find((b) => b.id === cache.branchId) || null;
    const branchDeps = data.departments.filter((d) => d.branchId === cache.branchId);
    const selectedDep = branchDeps.find((d) => d.id === cache.departmentId) || null;
    const depRooms = data.rooms.filter((r) => r.departmentId === cache.departmentId);

    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Cơ sở y tế</h1>
          <p class="page-subtitle">Cây thứ bậc Chi nhánh → Khoa → Phòng (lọc khoa theo chi nhánh và phòng theo khoa).</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-go-users" class="btn btn-outline btn-sm">Sang Tài khoản &amp; Phân công →</button>
          <button type="button" id="btn-add-branch" class="btn btn-primary btn-sm">+ Thêm chi nhánh</button>
        </div>
      </div>

      <div class="three-col-grid">
        <!-- Branches -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">1. Chi nhánh (${data.branches.length})</h2>
          </div>
          <div class="card-list">
            ${data.branches
              .map(
                (b) => `
              <div class="list-card ${b.id === cache.branchId ? 'selected' : ''}">
                <div class="list-card-row">
                  <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 4px; font-weight:700;" data-select-branch="${escapeHtml(b.id)}">
                    ${escapeHtml(b.name)}
                  </button>
                  <div style="display:flex; gap:4px;">
                    <button type="button" class="btn btn-outline btn-sm" data-edit-branch="${escapeHtml(b.id)}">Sửa</button>
                    <button type="button" class="btn btn-danger-ghost btn-sm" data-del-branch="${escapeHtml(b.id)}">Xóa</button>
                  </div>
                </div>
                <div class="muted">${escapeHtml(b.address)} · ${escapeHtml(b.phone)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <!-- Departments -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">2. Khoa (${branchDeps.length})</h2>
            <button type="button" id="btn-add-dep" class="btn btn-outline btn-sm" ${!selectedBranch ? 'disabled' : ''}>+ Thêm khoa</button>
          </div>
          <p class="muted" style="margin-top:0;">Chi nhánh đang chọn: <strong>${escapeHtml(selectedBranch?.name || '—')}</strong></p>
          ${
            branchDeps.length === 0
              ? `<div class="empty-state">Chi nhánh này chưa có khoa.</div>`
              : `<div class="card-list">
                  ${branchDeps
                    .map(
                      (d) => `
                    <div class="list-card ${d.id === cache.departmentId ? 'selected' : ''}">
                      <div class="list-card-row">
                        <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 4px; font-weight:700;" data-select-dep="${escapeHtml(d.id)}">
                          ${escapeHtml(d.name)}
                        </button>
                        <div style="display:flex; gap:4px;">
                          <button type="button" class="btn btn-outline btn-sm" data-edit-dep="${escapeHtml(d.id)}">Sửa</button>
                          <button type="button" class="btn btn-danger-ghost btn-sm" data-del-dep="${escapeHtml(d.id)}">Xóa</button>
                        </div>
                      </div>
                      <div class="muted">${escapeHtml(d.description || 'Khoa mẫu')}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>

        <!-- Rooms -->
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">3. Phòng (${depRooms.length})</h2>
            <button type="button" id="btn-add-room" class="btn btn-outline btn-sm" ${!selectedDep ? 'disabled' : ''}>+ Thêm phòng</button>
          </div>
          <p class="muted" style="margin-top:0;">Khoa đang chọn: <strong>${escapeHtml(selectedDep?.name || '—')}</strong></p>
          ${
            depRooms.length === 0
              ? `<div class="empty-state">Khoa này chưa có phòng.</div>`
              : `<div class="card-list">
                  ${depRooms
                    .map(
                      (r) => `
                    <div class="list-card">
                      <div class="list-card-row">
                        <strong>${escapeHtml(r.name)}</strong>
                        <div style="display:flex; gap:4px;">
                          <button type="button" class="btn btn-outline btn-sm" data-edit-room="${escapeHtml(r.id)}">Sửa</button>
                          <button type="button" class="btn btn-danger-ghost btn-sm" data-del-room="${escapeHtml(r.id)}">Xóa</button>
                        </div>
                      </div>
                      <div class="muted">${escapeHtml(r.description || 'Phòng mẫu')}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      </div>
    `;

    focusHeadingOrMain();

    root.querySelector('#btn-go-users').addEventListener('click', () => navigate('/admin/users'));

    root.querySelectorAll('[data-select-branch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cache.branchId = btn.dataset.selectBranch;
        const deps = data.departments.filter((d) => d.branchId === cache.branchId);
        cache.departmentId = deps[0]?.id || '';
        render();
      });
    });

    root.querySelectorAll('[data-select-dep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cache.departmentId = btn.dataset.selectDep;
        render();
      });
    });

    // Add/Edit Branch
    const openBranchForm = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa chi nhánh' : 'Thêm chi nhánh mới',
        opener,
        bodyHtml: `
          <div id="br-err" class="inline-notice notice-danger" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="br-name">Tên chi nhánh *</label><input id="br-name" type="text" value="${escapeHtml(existing?.name || '')}" /></div>
            <div class="field"><label for="br-phone">Điện thoại</label><input id="br-phone" type="tel" value="${escapeHtml(existing?.phone || '')}" /></div>
            <div class="field"><label for="br-addr">Địa chỉ</label><input id="br-addr" type="text" value="${escapeHtml(existing?.address || '')}" /></div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const res = await apiRequest(
                existing ? `/api/proto/branches/${encodeURIComponent(existing.id)}` : '/api/proto/branches',
                {
                  method: existing ? 'PUT' : 'POST',
                  body: {
                    name: dlg.querySelector('#br-name').value,
                    phone: dlg.querySelector('#br-phone').value,
                    address: dlg.querySelector('#br-addr').value,
                  },
                }
              );
              if (!res.ok) {
                const err = dlg.querySelector('#br-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              cache.branchId = res.data.branch.id;
              showToast(res.message, 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-branch').addEventListener('click', (e) => openBranchForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-branch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = data.branches.find((x) => x.id === btn.dataset.editBranch);
        openBranchForm(b, btn);
      });
    });
    root.querySelectorAll('[data-del-branch]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const b = data.branches.find((x) => x.id === btn.dataset.delBranch);
        const ok = await confirmDialog({
          title: 'Xóa chi nhánh?',
          message: `Xóa chi nhánh "${b.name}"? Thao tác sẽ bị chặn nếu còn khoa hoặc nhân viên phụ thuộc.`,
          confirmLabel: 'Xóa chi nhánh',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/proto/branches/${encodeURIComponent(b.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast(res.message, 'success');
        await load();
      });
    });

    // Add/Edit Department
    const openDepForm = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa khoa' : `Thêm khoa dưới ${selectedBranch?.name || ''}`,
        opener,
        bodyHtml: `
          <div id="dep-err" class="inline-notice notice-danger" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="dep-name">Tên khoa *</label><input id="dep-name" type="text" value="${escapeHtml(existing?.name || '')}" /></div>
            <div class="field"><label for="dep-desc">Mô tả</label><textarea id="dep-desc">${escapeHtml(existing?.description || '')}</textarea></div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const res = await apiRequest(
                existing ? `/api/proto/departments/${encodeURIComponent(existing.id)}` : '/api/proto/departments',
                {
                  method: existing ? 'PUT' : 'POST',
                  body: {
                    branchId: cache.branchId,
                    name: dlg.querySelector('#dep-name').value,
                    description: dlg.querySelector('#dep-desc').value,
                  },
                }
              );
              if (!res.ok) {
                const err = dlg.querySelector('#dep-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              cache.departmentId = res.data.department.id;
              showToast(res.message, 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-dep')?.addEventListener('click', (e) => openDepForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-dep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = data.departments.find((x) => x.id === btn.dataset.editDep);
        openDepForm(d, btn);
      });
    });
    root.querySelectorAll('[data-del-dep]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const d = data.departments.find((x) => x.id === btn.dataset.delDep);
        const ok = await confirmDialog({
          title: 'Xóa khoa?',
          message: `Xóa khoa "${d.name}"? Thao tác sẽ bị chặn nếu còn phòng trực thuộc.`,
          confirmLabel: 'Xóa khoa',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/proto/departments/${encodeURIComponent(d.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast(res.message, 'success');
        await load();
      });
    });

    // Add/Edit Room
    const openRoomForm = (existing = null, opener = null) => {
      openDialog({
        title: existing ? 'Sửa phòng' : `Thêm phòng dưới ${selectedDep?.name || ''}`,
        opener,
        bodyHtml: `
          <div id="rm-err" class="inline-notice notice-danger" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="rm-name">Tên phòng *</label><input id="rm-name" type="text" value="${escapeHtml(existing?.name || '')}" /></div>
            <div class="field"><label for="rm-desc">Mô tả</label><textarea id="rm-desc">${escapeHtml(existing?.description || '')}</textarea></div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Lưu',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const res = await apiRequest(
                existing ? `/api/proto/rooms/${encodeURIComponent(existing.id)}` : '/api/proto/rooms',
                {
                  method: existing ? 'PUT' : 'POST',
                  body: {
                    departmentId: cache.departmentId,
                    name: dlg.querySelector('#rm-name').value,
                    description: dlg.querySelector('#rm-desc').value,
                  },
                }
              );
              if (!res.ok) {
                const err = dlg.querySelector('#rm-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              showToast(res.message, 'success');
              await load();
            },
          },
        ],
      });
    };

    root.querySelector('#btn-add-room')?.addEventListener('click', (e) => openRoomForm(null, e.currentTarget));
    root.querySelectorAll('[data-edit-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = data.rooms.find((x) => x.id === btn.dataset.editRoom);
        openRoomForm(r, btn);
      });
    });
    root.querySelectorAll('[data-del-room]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const r = data.rooms.find((x) => x.id === btn.dataset.delRoom);
        const ok = await confirmDialog({
          title: 'Xóa phòng?',
          message: `Xóa phòng "${r.name}"? Thao tác sẽ bị chặn nếu còn nhân viên được phân công.`,
          confirmLabel: 'Xóa phòng',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/proto/rooms/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast(res.message, 'success');
        await load();
      });
    });
  };

  await load();
}

// ---- 2. Users & Cascading Staff Assignment ----
export async function renderAdminUsersView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminUsers;
  let usersData = null;
  let facilities = null;
  let selectedDetail = null;

  const load = async () => {
    const [uRes, fRes] = await Promise.all([
      apiRequest(`/api/proto/admin/users?role=${encodeURIComponent(cache.role)}&page=${cache.page}&limit=5`),
      apiRequest('/api/proto/facilities'),
    ]);
    if (!uRes.ok || !fRes.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(uRes.message || fRes.message)}</div>`;
      return;
    }
    usersData = uRes.data;
    facilities = fRes.data;
    cache.page = usersData.page;
    selectedDetail = null;
    if (cache.selectedId && !usersData.items.some((u) => u.id === cache.selectedId)) {
      cache.selectedId = null;
    }
    if (cache.selectedId) {
      const det = await apiRequest(`/api/proto/admin/users/${encodeURIComponent(cache.selectedId)}`);
      selectedDetail = det.ok ? det.data.user : null;
    }
    if (!selectedDetail && usersData.items[0]) {
      cache.selectedId = usersData.items[0].id;
      const det = await apiRequest(`/api/proto/admin/users/${encodeURIComponent(cache.selectedId)}`);
      selectedDetail = det.ok ? det.data.user : null;
    }
    render();
  };

  const renderCascadeSelectsHtml = (prefix, init = {}) => {
    const branchId = init.branchId || '';
    const deps = facilities.departments.filter((d) => d.branchId === branchId);
    const depId = deps.some((d) => d.id === init.departmentId) ? init.departmentId : '';
    const rooms = facilities.rooms.filter((r) => r.departmentId === depId);
    const roomId = rooms.some((r) => r.id === init.roomId) ? init.roomId : '';
    return `
      <div class="field">
        <label for="${prefix}-branch">Chi nhánh *</label>
        <select id="${prefix}-branch">
          <option value="">-- Chọn chi nhánh --</option>
          ${facilities.branches
            .map((b) => `<option value="${escapeHtml(b.id)}" ${b.id === branchId ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
            .join('')}
        </select>
      </div>
      <div class="field">
        <label for="${prefix}-dep">Khoa *</label>
        <select id="${prefix}-dep">
          <option value="">-- Chọn khoa --</option>
          ${deps
            .map((d) => `<option value="${escapeHtml(d.id)}" ${d.id === depId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`)
            .join('')}
        </select>
      </div>
      <div class="field">
        <label for="${prefix}-room">Phòng (tùy chọn)</label>
        <select id="${prefix}-room">
          <option value="">-- Chọn phòng --</option>
          ${rooms
            .map((r) => `<option value="${escapeHtml(r.id)}" ${r.id === roomId ? 'selected' : ''}>${escapeHtml(r.name)}</option>`)
            .join('')}
        </select>
      </div>
    `;
  };

  const wireCascadeSelects = (container, prefix) => {
    const brSel = container.querySelector(`#${prefix}-branch`);
    const depSel = container.querySelector(`#${prefix}-dep`);
    const rmSel = container.querySelector(`#${prefix}-room`);

    brSel.addEventListener('change', () => {
      const deps = facilities.departments.filter((d) => d.branchId === brSel.value);
      depSel.innerHTML =
        '<option value="">-- Chọn khoa --</option>' +
        deps.map((d) => `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)}</option>`).join('');
      depSel.value = '';
      rmSel.innerHTML = '<option value="">-- Chọn phòng --</option>';
      rmSel.value = '';
    });

    depSel.addEventListener('change', () => {
      const rooms = facilities.rooms.filter((r) => r.departmentId === depSel.value);
      rmSel.innerHTML =
        '<option value="">-- Chọn phòng --</option>' +
        rooms.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`).join('');
      rmSel.value = '';
    });
  };

  const render = () => {
    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Tài khoản &amp; Phân công nhân viên</h1>
          <p class="page-subtitle">Danh sách che một phần số điện thoại; chọn tài khoản để xem chi tiết hoặc lưu phân công Chi nhánh → Khoa → Phòng.</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-go-templates" class="btn btn-outline btn-sm">Sang Mẫu phiếu →</button>
          <button type="button" id="btn-add-staff" class="btn btn-primary btn-sm">+ Thêm nhân viên</button>
        </div>
      </div>

      <div class="card">
        <div class="filter-bar">
          <div class="field">
            <label for="u-filter-role">Lọc theo vai trò</label>
            <select id="u-filter-role">
              <option value="all" ${cache.role === 'all' ? 'selected' : ''}>Tất cả vai trò</option>
              <option value="admin" ${cache.role === 'admin' ? 'selected' : ''}>Quản trị</option>
              <option value="doctor" ${cache.role === 'doctor' ? 'selected' : ''}>Bác sĩ</option>
              <option value="nurse" ${cache.role === 'nurse' ? 'selected' : ''}>Điều dưỡng</option>
              <option value="patient" ${cache.role === 'patient' ? 'selected' : ''}>Bệnh nhân</option>
            </select>
          </div>
        </div>
      </div>

      <div class="split-grid">
        <div class="card">
          <div class="table-wrap desktop-table-only">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th>Vai trò</th>
                  <th>Liên hệ</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${usersData.items
                  .map(
                    (u) => `
                  <tr class="clickable ${u.id === cache.selectedId ? 'selected' : ''}" data-select-user="${escapeHtml(u.id)}">
                    <td><strong>${escapeHtml(u.name)}</strong></td>
                    <td>${escapeHtml(u.roleLabel)}</td>
                    <td>${escapeHtml(u.phoneMasked)}</td>
                    <td><span class="badge ${u.active ? 'badge-ok' : 'badge-cancelled'}">${u.active ? 'Hoạt động' : 'Ngừng'}</span></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>

          <div class="card-list mobile-cards-only">
            ${usersData.items
              .map(
                (u) => `
              <div class="list-card ${u.id === cache.selectedId ? 'selected' : ''}" data-select-user="${escapeHtml(u.id)}" tabindex="0" role="button">
                <div class="list-card-row">
                  <strong>${escapeHtml(u.name)}</strong>
                  <span class="badge ${u.active ? 'badge-ok' : 'badge-cancelled'}">${u.active ? 'Hoạt động' : 'Ngừng'}</span>
                </div>
                <div class="muted">${escapeHtml(u.roleLabel)} · ${escapeHtml(u.phoneMasked)}</div>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="pagination">
            <span>Trang ${usersData.page}/${usersData.totalPages} (Tổng ${usersData.total})</span>
            <div class="pagination-controls">
              <button type="button" class="btn btn-outline btn-sm" id="u-prev" ${usersData.page <= 1 ? 'disabled' : ''}>Trang trước</button>
              <button type="button" class="btn btn-outline btn-sm" id="u-next" ${usersData.page >= usersData.totalPages ? 'disabled' : ''}>Trang sau</button>
            </div>
          </div>
        </div>

        <div class="card" id="user-detail-panel">
          ${
            selectedDetail
              ? `
            <div class="card-header">
              <h2 class="card-title">${escapeHtml(selectedDetail.name)}</h2>
              <span class="badge badge-info">${escapeHtml(selectedDetail.roleLabel)}</span>
            </div>
            <div class="kv-grid" style="margin-bottom:14px;">
              <div class="kv-item"><div class="kv-label">Điện thoại</div><div class="kv-value">${escapeHtml(selectedDetail.phone)}</div></div>
              <div class="kv-item"><div class="kv-label">Trạng thái</div><div class="kv-value">${selectedDetail.active ? 'Hoạt động' : 'Ngừng hoạt động'}</div></div>
            </div>

            ${
              ['doctor', 'nurse'].includes(selectedDetail.role)
                ? `
              <div class="inline-notice" style="margin-bottom:12px;">
                <strong>Phân công hiện tại:</strong>
                ${escapeHtml(
                  [
                    selectedDetail.assignment?.branchName,
                    selectedDetail.assignment?.departmentName,
                    selectedDetail.assignment?.roomName,
                  ]
                    .filter(Boolean)
                    .join(' → ') || 'Chưa phân công'
                )}
              </div>
              <form id="assign-form" class="form-stack">
                <div class="field-label">Cập nhật phân công (đổi Chi nhánh sẽ xóa Khoa/Phòng cũ)</div>
                <div id="assign-err" class="inline-notice notice-danger" hidden></div>
                ${renderCascadeSelectsHtml('asg', selectedDetail.assignment || {})}
                <div class="form-actions">
                  <button type="submit" id="btn-save-assign" class="btn btn-primary btn-sm">Lưu phân công</button>
                </div>
              </form>
            `
                : `<p class="muted">Tài khoản ${escapeHtml(selectedDetail.roleLabel)} không yêu cầu phân công phòng khám.</p>`
            }

            <hr style="border:none; border-top:1px solid var(--border); margin:14px 0;" />
            <div class="page-actions">
              <button type="button" id="btn-toggle-active" class="btn btn-outline btn-sm">
                ${selectedDetail.active ? 'Ngừng hoạt động' : 'Kích hoạt lại'}
              </button>
              <button type="button" id="btn-del-user" class="btn btn-danger-ghost btn-sm">Xóa tài khoản</button>
            </div>
          `
              : `<div class="empty-state">Chọn một tài khoản trong danh sách.</div>`
          }
        </div>
      </div>
    `;

    focusHeadingOrMain();

    root.querySelector('#btn-go-templates').addEventListener('click', () => navigate('/admin/templates'));

    root.querySelector('#u-filter-role').addEventListener('change', async (e) => {
      cache.role = e.target.value;
      cache.page = 1;
      cache.selectedId = null;
      await load();
    });

    root.querySelectorAll('[data-select-user]').forEach((el) => {
      el.addEventListener('click', async () => {
        cache.selectedId = el.dataset.selectUser;
        await load();
      });
    });

    root.querySelector('#u-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });

    root.querySelector('#u-next')?.addEventListener('click', async () => {
      cache.page = Math.min(usersData.totalPages, cache.page + 1);
      await load();
    });

    if (selectedDetail && ['doctor', 'nurse'].includes(selectedDetail.role)) {
      const assignForm = root.querySelector('#assign-form');
      wireCascadeSelects(assignForm, 'asg');
      assignForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#assign-err');
        err.hidden = true;
        const res = await apiRequest(`/api/proto/admin/users/${encodeURIComponent(selectedDetail.id)}/assign`, {
          method: 'PUT',
          body: {
            branchId: assignForm.querySelector('#asg-branch').value,
            departmentId: assignForm.querySelector('#asg-dep').value,
            roomId: assignForm.querySelector('#asg-room').value || null,
          },
        });
        if (!res.ok) {
          err.textContent = res.message;
          err.hidden = false;
          return;
        }
        showToast(res.message, 'success');
        await load();
      });
    }

    root.querySelector('#btn-toggle-active')?.addEventListener('click', async (e) => {
      const targetState = !selectedDetail.active;
      const ok = await confirmDialog({
        title: targetState ? 'Kích hoạt lại tài khoản?' : 'Ngừng hoạt động tài khoản?',
        message: `${targetState ? 'Kích hoạt' : 'Ngừng hoạt động'} tài khoản "${selectedDetail.name}" (${selectedDetail.roleLabel})?`,
        confirmLabel: 'Xác nhận',
        danger: !targetState,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/proto/admin/users/${encodeURIComponent(selectedDetail.id)}`, {
        method: 'PUT',
        body: { active: targetState },
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      showToast(res.message, 'success');
      await load();
    });

    root.querySelector('#btn-del-user')?.addEventListener('click', async (e) => {
      const ok = await confirmDialog({
        title: 'Xóa tài khoản?',
        message: `Xóa mềm tài khoản "${selectedDetail.name}" (${selectedDetail.roleLabel})? Tài khoản sẽ mất quyền truy cập ngay lập tức.`,
        confirmLabel: 'Xóa tài khoản',
        danger: true,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/proto/admin/users/${encodeURIComponent(selectedDetail.id)}`, { method: 'DELETE' });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      showToast(res.message, 'success');
      cache.selectedId = null;
      await load();
    });

    // Add Staff modal
    root.querySelector('#btn-add-staff').addEventListener('click', (e) => {
      openDialog({
        title: 'Thêm nhân viên mới',
        opener: e.currentTarget,
        bodyHtml: `
          <div id="stf-err" class="inline-notice notice-danger" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="stf-name">Họ tên *</label><input id="stf-name" type="text" placeholder="VD: ĐD Lan (Mẫu)" /></div>
            <div class="two-col-grid">
              <div class="field"><label for="stf-phone">Số điện thoại *</label><input id="stf-phone" type="tel" placeholder="VD: 0900000010" /></div>
              <div class="field">
                <label for="stf-role">Vai trò *</label>
                <select id="stf-role">
                  <option value="nurse">Điều dưỡng</option>
                  <option value="doctor">Bác sĩ</option>
                </select>
              </div>
            </div>
            <div class="field"><label for="stf-pwd">Mật khẩu khởi tạo *</label><input id="stf-pwd" type="password" value="demo" /></div>
            ${renderCascadeSelectsHtml('stf', { branchId: 'br-1', departmentId: 'dep-1', roomId: 'rm-1' })}
          </div>
        `,
        onMount: (dlg) => {
          wireCascadeSelects(dlg, 'stf');
        },
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Tạo nhân viên',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const res = await apiRequest('/api/proto/admin/staff', {
                method: 'POST',
                body: {
                  name: dlg.querySelector('#stf-name').value,
                  phone: dlg.querySelector('#stf-phone').value,
                  role: dlg.querySelector('#stf-role').value,
                  password: dlg.querySelector('#stf-pwd').value,
                  branchId: dlg.querySelector('#stf-branch').value,
                  departmentId: dlg.querySelector('#stf-dep').value,
                  roomId: dlg.querySelector('#stf-room').value || null,
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#stf-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              cache.selectedId = res.data.user.id;
              showToast(res.message, 'success');
              await load();
            },
          },
        ],
      });
    });
  };

  await load();
}

// ---- 3. Roles & Permissions ----
export async function renderAdminRolesView(root) {
  clearDirtyGuard();
  let selectedRoleId = 'doctor';
  let data = null;

  const load = async () => {
    const res = await apiRequest('/api/proto/admin/roles');
    if (!res.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(res.message)}</div>`;
      return;
    }
    data = res.data;
    render();
  };

  const render = () => {
    const role = data.roles.find((r) => r.id === selectedRoleId) || data.roles[0];
    const grantedIds = data.rolePermissions[role.id] || [];
    const granted = data.permissions.filter((p) => grantedIds.includes(p.id));
    const available = data.permissions.filter((p) => !grantedIds.includes(p.id));

    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Vai trò &amp; Quyền</h1>
          <p class="page-subtitle">Cấp và thu hồi quyền theo vai trò; thu hồi quyền yêu cầu xác nhận tác động.</p>
        </div>
      </div>

      <div class="split-grid">
        <div class="card">
          <h2 class="card-title" style="margin-bottom:10px;">Danh mục vai trò</h2>
          <div class="card-list">
            ${data.roles
              .map(
                (r) => `
              <div class="list-card ${r.id === role.id ? 'selected' : ''}" data-pick-role="${escapeHtml(r.id)}" tabindex="0" role="button">
                <div class="list-card-row">
                  <strong>${escapeHtml(r.name)}</strong>
                  <span class="badge badge-info">${(data.rolePermissions[r.id] || []).length} quyền</span>
                </div>
                <div class="muted">${escapeHtml(r.description)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Quyền đã cấp cho vai trò: ${escapeHtml(role.name)}</h2>
          </div>
          ${
            granted.length === 0
              ? `<div class="empty-state">Vai trò này chưa có quyền nào.</div>`
              : `<div class="card-list">
                  ${granted
                    .map(
                      (p) => `
                    <div class="list-card">
                      <div class="list-card-row">
                        <div>
                          <strong>${escapeHtml(p.name)}</strong>
                          <div class="muted">${escapeHtml(p.description)}</div>
                        </div>
                        <button type="button" class="btn btn-danger-ghost btn-sm" data-revoke-perm="${escapeHtml(p.id)}">Thu hồi quyền</button>
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }

          ${
            available.length
              ? `
            <hr style="border:none; border-top:1px solid var(--border); margin:14px 0;" />
            <div class="filter-bar">
              <div class="field">
                <label for="grant-perm-sel">Cấp thêm quyền cho ${escapeHtml(role.name)}</label>
                <select id="grant-perm-sel">
                  ${available
                    .map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} — ${escapeHtml(p.description)}</option>`)
                    .join('')}
                </select>
              </div>
              <button type="button" id="btn-grant-perm" class="btn btn-primary btn-sm">Cấp quyền</button>
            </div>
          `
              : ''
          }
        </div>
      </div>
    `;

    focusHeadingOrMain();

    root.querySelectorAll('[data-pick-role]').forEach((el) => {
      el.addEventListener('click', () => {
        selectedRoleId = el.dataset.pickRole;
        render();
      });
    });

    root.querySelector('#btn-grant-perm')?.addEventListener('click', async () => {
      const pid = root.querySelector('#grant-perm-sel').value;
      const res = await apiRequest('/api/proto/admin/role-permissions', {
        method: 'POST',
        body: { roleId: role.id, permissionId: pid },
      });
      if (res.ok) {
        showToast('Đã cấp quyền thành công', 'success');
        await load();
      }
    });

    root.querySelectorAll('[data-revoke-perm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const perm = data.permissions.find((p) => p.id === btn.dataset.revokePerm);
        const ok = await confirmDialog({
          title: 'Thu hồi quyền khỏi vai trò?',
          message: `Thu hồi quyền "${perm.name}" khỏi vai trò "${role.name}"? Tất cả người dùng thuộc vai trò "${role.name}" sẽ mất thao tác tương ứng.`,
          confirmLabel: 'Thu hồi quyền',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest('/api/proto/admin/role-permissions', {
          method: 'DELETE',
          body: { roleId: role.id, permissionId: perm.id },
        });
        if (res.ok) {
          showToast('Đã thu hồi quyền', 'success');
          await load();
        }
      });
    });
  };

  await load();
}

// ---- 4. Templates List, Editor, Preview & Screening Rule Fixture ----
export async function renderAdminTemplatesListView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminTemplates;
  let data = null;

  const load = async () => {
    const res = await apiRequest(`/api/proto/templates?page=${cache.page}&limit=5`);
    if (!res.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(res.message)}</div>`;
      return;
    }
    data = res.data;
    cache.page = data.page;
    render();
  };

  const render = () => {
    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Mẫu phiếu khám</h1>
          <p class="page-subtitle">Quản trị cây Mẫu → Phần → Câu hỏi, xem trước theo vai trò và xác nhận quy tắc sàng lọc giả lập.</p>
        </div>
      </div>

      <div class="card">
        <div class="card-list">
          ${data.items
            .map(
              (t) => `
            <div class="list-card">
              <div class="list-card-row">
                <div>
                  <strong>${escapeHtml(t.name)}</strong>
                  <span class="badge badge-info" style="margin-left:6px;">${escapeHtml(t.code)}</span>
                  ${t.used ? `<span class="badge badge-warn" style="margin-left:4px;">Đã sử dụng</span>` : ''}
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <button type="button" class="btn btn-primary btn-sm" data-open-tpl="${escapeHtml(t.code)}">Mở chi tiết &amp; Xem trước</button>
                </div>
              </div>
              <div class="muted">${escapeHtml(t.description)} · ${t.sectionCount} phần · ${t.active ? 'Đang hoạt động' : 'Tạm ẩn'}</div>
            </div>
          `
            )
            .join('')}
        </div>

        <div class="pagination">
          <span>Trang ${data.page}/${data.totalPages} (Tổng ${data.total} mẫu)</span>
          <div class="pagination-controls">
            <button type="button" class="btn btn-outline btn-sm" id="tpl-prev" ${data.page <= 1 ? 'disabled' : ''}>Trang trước</button>
            <button type="button" class="btn btn-outline btn-sm" id="tpl-next" ${data.page >= data.totalPages ? 'disabled' : ''}>Trang sau</button>
          </div>
        </div>
      </div>
    `;

    focusHeadingOrMain();

    root.querySelectorAll('[data-open-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigate(`/admin/templates/${encodeURIComponent(btn.dataset.openTpl)}`, {
          origin: { type: 'admin-templates', label: 'Về danh sách mẫu', path: '/admin/templates' },
        });
      });
    });

    root.querySelector('#tpl-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });
    root.querySelector('#tpl-next')?.addEventListener('click', async () => {
      cache.page = Math.min(data.totalPages, cache.page + 1);
      await load();
    });
  };

  await load();
}

export async function renderAdminTemplateDetailView(root, code) {
  clearDirtyGuard();
  const cache = appState.viewCache.adminTemplates;
  let tpl = null;
  let screeningRules = [];
  let mode = 'edit'; // edit | preview
  let previewAnswers = { q_has_flare: 'Có' };

  const load = async () => {
    const res = await apiRequest(`/api/proto/templates/${encodeURIComponent(code)}`);
    if (!res.ok) {
      root.innerHTML = `
        <div class="back-bar"><button type="button" id="btn-tpl-back" class="btn btn-outline btn-sm">← Về danh sách mẫu</button></div>
        <div class="inline-notice notice-danger">${escapeHtml(res.message)}</div>
      `;
      root.querySelector('#btn-tpl-back').addEventListener('click', () => navigate('/admin/templates'));
      return;
    }
    tpl = res.data.template;
    screeningRules = res.data.screeningRules;
    if (!cache.selectedSectionId || !tpl.sections.some((s) => s.id === cache.selectedSectionId)) {
      cache.selectedSectionId = tpl.sections[0]?.id || null;
    }
    render();
  };

  const render = () => {
    if (mode === 'preview') {
      const role = cache.previewRole || 'patient';
      const visibleSections = tpl.sections.filter((s) => s.inputRole === role || role === 'all');

      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-back-edit" class="btn btn-outline btn-sm">← Về chỉnh sửa</button>
          <span class="badge badge-info">Xem trước · ${escapeHtml(tpl.code)}</span>
        </div>

        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Xem trước mẫu: ${escapeHtml(tpl.name)}</h1>
            <p class="page-subtitle">Chuyển vai trò và đổi đáp án cha để kiểm tra nhánh điều kiện ẩn/hiện trước khi lưu.</p>
          </div>
          <div class="page-actions">
            <label for="pv-role" class="field-label" style="margin-right:4px;">Vai trò xem trước:</label>
            <select id="pv-role" style="padding:7px 10px; border-radius:8px; border:1px solid var(--border-strong);">
              <option value="patient" ${role === 'patient' ? 'selected' : ''}>Bệnh nhân (BN)</option>
              <option value="doctor" ${role === 'doctor' ? 'selected' : ''}>Bác sĩ (BS)</option>
            </select>
          </div>
        </div>

        ${
          visibleSections.length === 0
            ? `<div class="empty-state">Không có phần nào dành cho vai trò này.</div>`
            : visibleSections
                .map((sec) => {
                  const visibleQs = sec.questions.filter((q) => {
                    if (!q.parentQuestionId) return true;
                    return previewAnswers[q.parentQuestionId] === q.parentExpectedValue;
                  });
                  const hiddenCount = sec.questions.length - visibleQs.length;
                  return `
                    <div class="card">
                      <div class="card-header">
                        <h2 class="card-title">${escapeHtml(sec.title)}</h2>
                        <span class="muted">Hiển thị ${visibleQs.length}/${sec.questions.length} câu ${hiddenCount ? `(${hiddenCount} nhánh đang ẩn)` : ''}</span>
                      </div>
                      <div class="form-stack">
                        ${visibleQs
                          .map((q) => {
                            const val = previewAnswers[q.id] || '';
                            if (q.type === 'radio') {
                              return `
                                <div class="field">
                                  <span class="field-label">${escapeHtml(q.label)} ${q.required ? '*' : ''}</span>
                                  <div class="radio-group">
                                    ${q.options
                                      .map(
                                        (opt) => `
                                      <label class="radio-pill">
                                        <input type="radio" name="pv_${escapeHtml(q.id)}" value="${escapeHtml(opt)}" ${val === opt ? 'checked' : ''} data-pv-q="${escapeHtml(q.id)}" />
                                        ${escapeHtml(opt)}
                                      </label>
                                    `
                                      )
                                      .join('')}
                                  </div>
                                  ${q.helpText ? `<span class="field-help">${escapeHtml(q.helpText)}</span>` : ''}
                                </div>
                              `;
                            }
                            if (q.type === 'select') {
                              return `
                                <div class="field">
                                  <label>${escapeHtml(q.label)} ${q.required ? '*' : ''}</label>
                                  <select data-pv-q="${escapeHtml(q.id)}">
                                    <option value="">-- Chọn --</option>
                                    ${q.options
                                      .map((opt) => `<option value="${escapeHtml(opt)}" ${val === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`)
                                      .join('')}
                                  </select>
                                </div>
                              `;
                            }
                            return `
                              <div class="field">
                                <label>${escapeHtml(q.label)} ${q.required ? '*' : ''}</label>
                                <textarea data-pv-q="${escapeHtml(q.id)}" placeholder="Nhập thử trong chế độ xem trước...">${escapeHtml(val)}</textarea>
                                ${q.helpText ? `<span class="field-help">${escapeHtml(q.helpText)}</span>` : ''}
                              </div>
                            `;
                          })
                          .join('')}
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      `;

      focusHeadingOrMain();

      root.querySelector('#btn-back-edit').addEventListener('click', () => {
        mode = 'edit';
        render();
      });

      root.querySelector('#pv-role').addEventListener('change', (e) => {
        cache.previewRole = e.target.value;
        render();
      });

      root.querySelectorAll('[data-pv-q]').forEach((el) => {
        el.addEventListener('change', () => {
          previewAnswers[el.dataset.pvQ] = el.value;
          render();
        });
      });
      return;
    }

    // Edit Mode
    const selectedSec = tpl.sections.find((s) => s.id === cache.selectedSectionId) || tpl.sections[0];
    const primaryRule = screeningRules.find((r) => r.id === 'rule-1') || screeningRules[0];

    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-back-tpl-list" class="btn btn-outline btn-sm">← Về danh sách mẫu</button>
        <div class="page-actions">
          <button type="button" id="btn-open-preview" class="btn btn-primary btn-sm">Xem trước</button>
          <button type="button" id="btn-copy-tpl" class="btn btn-outline btn-sm">Sao chép thành mã mới</button>
          <button type="button" id="btn-del-tpl" class="btn btn-danger-ghost btn-sm">Xóa mẫu</button>
        </div>
      </div>

      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">${escapeHtml(tpl.name)} (${escapeHtml(tpl.code)})</h1>
          <p class="page-subtitle">Loại hồ sơ: ${escapeHtml(tpl.recordType)} · Phiên bản ${escapeHtml(tpl.version)} · ${tpl.used ? 'Đã có hồ sơ sử dụng (chặn sửa cấu trúc/xóa bằng mã 1010)' : 'Chưa sử dụng'}</p>
        </div>
      </div>

      <div id="tpl-alert" class="inline-notice notice-warn" ${tpl.used ? '' : 'hidden'}>
        Mẫu <strong>${escapeHtml(tpl.code)}</strong> đã được sử dụng. Đổi cấu trúc hoặc xóa sẽ trả mã <code>1010</code>; hãy dùng <strong>Sao chép thành mã mới</strong> khi cần sửa cấu trúc.
      </div>

      <div class="split-grid">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Cây Phần → Câu hỏi</h2>
            <button type="button" id="btn-try-struct-edit" class="btn btn-outline btn-sm">Thử sửa cấu trúc</button>
          </div>
          <div class="card-list">
            ${tpl.sections
              .map(
                (sec) => `
              <div class="list-card ${sec.id === selectedSec?.id ? 'selected' : ''}" data-pick-sec="${escapeHtml(sec.id)}" tabindex="0" role="button">
                <div class="list-card-row">
                  <strong>${escapeHtml(sec.title)}</strong>
                  <span class="badge badge-info">Vai trò: ${sec.inputRole === 'patient' ? 'BN' : 'BS'}</span>
                </div>
                <div class="muted">${sec.questions.length} câu hỏi</div>
              </div>
            `
              )
              .join('')}
          </div>

          ${
            selectedSec
              ? `
            <hr style="border:none; border-top:1px solid var(--border); margin:14px 0;" />
            <h3 style="margin:0 0 8px; font-size:15px;">Câu hỏi trong "${escapeHtml(selectedSec.title)}"</h3>
            <div class="card-list">
              ${selectedSec.questions
                .map(
                  (q) => `
                <div class="list-card">
                  <div class="list-card-row">
                    <strong>${escapeHtml(q.label)}</strong>
                    <span class="badge badge-draft">${escapeHtml(q.type)}</span>
                  </div>
                  <div class="muted">
                    Mã: ${escapeHtml(q.code)}
                    ${q.parentQuestionId ? ` · Điều kiện cha: ${escapeHtml(q.parentQuestionId)} = "${escapeHtml(q.parentExpectedValue)}"` : ''}
                    ${q.allowImages ? ' · Cho phép gắn ảnh' : ''}
                  </div>
                </div>
              `
                )
                .join('')}
            </div>
          `
              : ''
          }
        </div>

        <div style="display:flex; flex-direction:column; gap:14px;">
          <div class="card">
            <h2 class="card-title" style="margin-bottom:10px;">Thông tin mẫu phiếu</h2>
            <form id="tpl-meta-form" class="form-stack">
              <div class="field">
                <label for="tm-name">Tên mẫu *</label>
                <input id="tm-name" type="text" value="${escapeHtml(tpl.name)}" />
              </div>
              <div class="field">
                <label for="tm-desc">Mô tả</label>
                <textarea id="tm-desc">${escapeHtml(tpl.description)}</textarea>
              </div>
              <label style="display:flex; align-items:center; gap:8px; font-size:14px;">
                <input id="tm-active" type="checkbox" ${tpl.active ? 'checked' : ''} />
                Đang hoạt động (cho phép sàng lọc mở mẫu)
              </label>
              <div class="form-actions">
                <button type="submit" id="btn-save-tpl" class="btn btn-primary btn-sm">Lưu mẫu phiếu</button>
              </div>
            </form>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Quy tắc sàng lọc giả lập (Fixture)</h2>
              <span class="badge badge-warn">Prototype</span>
            </div>
            <p class="muted" style="margin-top:0;">
              Đảm bảo khi BN chọn <strong>"${escapeHtml(primaryRule?.matchValue || '')}"</strong> ở bước Sàng lọc, hệ thống mở đúng mẫu đích đang hoạt động.
            </p>
            <form id="rule-fixture-form" class="form-stack">
              <div class="field">
                <label for="rf-tpl-code">Mã mẫu đích cho nhóm Da liễu</label>
                <input id="rf-tpl-code" type="text" value="${escapeHtml(primaryRule?.templateCode || tpl.code)}" />
              </div>
              <div class="field">
                <label for="rf-guidance">Chỉ dẫn hiển thị sau phân loại (mẫu)</label>
                <textarea id="rf-guidance">${escapeHtml(primaryRule?.guidance || '')}</textarea>
              </div>
              <div class="form-actions">
                <button type="submit" id="btn-save-rule" class="btn btn-outline btn-sm">Xác nhận quy tắc sàng lọc</button>
              </div>
            </form>
          </div>
        </div>
      </div>
    `;

    focusHeadingOrMain();

    root.querySelector('#btn-back-tpl-list').addEventListener('click', () => navigate('/admin/templates'));
    root.querySelector('#btn-open-preview').addEventListener('click', () => {
      mode = 'preview';
      render();
    });

    root.querySelectorAll('[data-pick-sec]').forEach((el) => {
      el.addEventListener('click', () => {
        cache.selectedSectionId = el.dataset.pickSec;
        render();
      });
    });

    root.querySelector('#tpl-meta-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await apiRequest(`/api/proto/templates/${encodeURIComponent(tpl.code)}`, {
        method: 'PUT',
        body: {
          name: root.querySelector('#tm-name').value,
          description: root.querySelector('#tm-desc').value,
          active: root.querySelector('#tm-active').checked,
        },
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      showToast('Đã lưu thông tin mẫu phiếu', 'success');
      await load();
    });

    root.querySelector('#btn-try-struct-edit').addEventListener('click', async () => {
      const res = await apiRequest(`/api/proto/templates/${encodeURIComponent(tpl.code)}`, {
        method: 'PUT',
        body: { structureChange: true },
      });
      if (!res.ok) {
        const alertEl = root.querySelector('#tpl-alert');
        alertEl.textContent = res.message;
        alertEl.className = 'inline-notice notice-danger';
        alertEl.hidden = false;
        showToast(res.message, 'error');
        return;
      }
      showToast('Mẫu chưa dùng — cho phép chỉnh sửa cấu trúc phần/câu hỏi', 'success');
    });

    root.querySelector('#btn-del-tpl').addEventListener('click', async (e) => {
      const ok = await confirmDialog({
        title: `Xóa mẫu ${tpl.code}?`,
        message: `Xóa mẫu "${tpl.name}" và toàn bộ phần/câu hỏi? Mẫu đã dùng sẽ bị chặn với mã 1010.`,
        confirmLabel: 'Xóa mẫu',
        danger: true,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/proto/templates/${encodeURIComponent(tpl.code)}`, { method: 'DELETE' });
      if (!res.ok) {
        const alertEl = root.querySelector('#tpl-alert');
        alertEl.textContent = res.message;
        alertEl.className = 'inline-notice notice-danger';
        alertEl.hidden = false;
        showToast(res.message, 'error');
        return;
      }
      showToast('Đã xóa mẫu phiếu', 'success');
      await navigate('/admin/templates', { replace: true });
    });

    root.querySelector('#btn-copy-tpl').addEventListener('click', (e) => {
      openDialog({
        title: 'Sao chép thành mã mới',
        opener: e.currentTarget,
        bodyHtml: `
          <div id="cp-err" class="inline-notice notice-danger" hidden></div>
          <div class="form-stack">
            <div class="field"><label for="cp-code">Mã mẫu mới *</label><input id="cp-code" type="text" value="${escapeHtml(tpl.code)}-B" /></div>
            <div class="field"><label for="cp-name">Tên bản sao *</label><input id="cp-name" type="text" value="${escapeHtml(tpl.name)} (Bản sao)" /></div>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Tạo bản sao',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const res = await apiRequest(`/api/proto/templates/${encodeURIComponent(tpl.code)}/copy`, {
                method: 'POST',
                body: {
                  newCode: dlg.querySelector('#cp-code').value,
                  newName: dlg.querySelector('#cp-name').value,
                },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#cp-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              showToast(res.message, 'success');
              await navigate(`/admin/templates/${encodeURIComponent(res.data.template.code)}`, {
                origin: { type: 'admin-templates', label: 'Về danh sách mẫu', path: '/admin/templates' },
              });
            },
          },
        ],
      });
    });

    root.querySelector('#rule-fixture-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await apiRequest('/api/proto/screening-rules', {
        method: 'PUT',
        body: {
          ruleId: primaryRule?.id || 'rule-1',
          templateCode: root.querySelector('#rf-tpl-code').value.trim(),
          guidance: root.querySelector('#rf-guidance').value.trim(),
        },
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      showToast('Đã xác nhận quy tắc sàng lọc giả lập cho BN', 'success');
      await load();
    });
  };

  await load();
}
