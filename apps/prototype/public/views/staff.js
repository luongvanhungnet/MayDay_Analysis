import {
  apiRequest,
  escapeHtml,
  formatTime,
  showToast,
  openDialog,
} from '../api.js';
import {
  appState,
  navigate,
  goBackToOrigin,
  getCurrentOrigin,
  clearDirtyGuard,
  focusHeadingOrMain,
} from '../router.js';

// ---- 1. Staff Queue (ĐD, BS, QT) ----
export async function renderStaffQueueView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.queue;
  let data = null;

  const load = async () => {
    const qs = new URLSearchParams({
      status: cache.status || 'active',
      page: String(cache.page || 1),
      limit: '4',
    });
    if (cache.patientId) qs.set('patient_id', cache.patientId);

    const res = await apiRequest(`/api/proto/records/queue?${qs.toString()}`);
    if (!res.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(res.message)}</div>`;
      return;
    }
    data = res.data;
    cache.page = data.page;
    render();
  };

  const statusOptions = [
    { val: 'active', label: 'Mặc định (trừ đã hủy)' },
    { val: 'pending', label: 'Chờ tiếp nhận' },
    { val: 'in_progress', label: 'Đang khám' },
    { val: 'completed', label: 'Đã hoàn tất' },
    { val: 'cancelled', label: 'Đã hủy' },
    { val: 'all', label: 'Tất cả trạng thái' },
  ];

  const render = () => {
    const isDoctor = appState.user.role === 'doctor';
    const currentStatusLabel = statusOptions.find((o) => o.val === cache.status)?.label || cache.status;

    root.innerHTML = `
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Hàng đợi khám</h1>
          <p class="page-subtitle">
            ${
              appState.user.role === 'nurse'
                ? 'Điều dưỡng rà soát hồ sơ trong phạm vi cơ sở; bàn giao sang Bác sĩ qua cùng hàng đợi và mã hồ sơ.'
                : appState.user.role === 'doctor'
                  ? 'Bác sĩ tiếp nhận hồ sơ chờ, xử lý chỉ định và hoàn tất lượt khám.'
                  : 'Quản trị kiểm tra hàng đợi và dấu vết vận hành (không hiển thị dữ liệu lâm sàng).'
            }
          </p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-queue-reload" class="btn btn-outline btn-sm">Tải lại</button>
          <button type="button" id="btn-mobile-filter" class="btn btn-outline btn-sm mobile-only">Bộ lọc (${escapeHtml(currentStatusLabel)})</button>
          ${isDoctor ? `<button type="button" id="btn-open-patient-search" class="btn btn-primary btn-sm">Tìm bệnh nhân</button>` : ''}
        </div>
      </div>

      <!-- Desktop filter bar -->
      <div class="card desktop-table-only">
        <div class="filter-bar">
          <div class="field">
            <label for="q-filter-status">Trạng thái</label>
            <select id="q-filter-status">
              ${statusOptions
                .map((o) => `<option value="${o.val}" ${cache.status === o.val ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
                .join('')}
            </select>
          </div>
          ${
            cache.patientId
              ? `<div class="field">
                  <span class="field-label">Bệnh nhân đã chọn</span>
                  <div><span class="badge badge-info">${escapeHtml(cache.patientId)}</span> <button type="button" id="btn-clear-pat-filter" class="btn btn-ghost btn-sm">Bỏ lọc BN</button></div>
                </div>`
              : ''
          }
          <button type="button" id="btn-q-clear" class="btn btn-outline btn-sm">Xóa bộ lọc</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Danh sách hồ sơ (${data.total})</h2>
          <span class="muted">Đang lọc: <strong>${escapeHtml(currentStatusLabel)}</strong></span>
        </div>

        ${
          data.items.length === 0
            ? `<div class="empty-state">Không có hồ sơ nào khớp bộ lọc hiện tại.</div>`
            : `
          <!-- Desktop table -->
          <div class="table-wrap desktop-table-only">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Mã hồ sơ</th>
                  <th>Bệnh nhân</th>
                  <th>Thời điểm</th>
                  <th>Trạng thái</th>
                  <th>Phân công</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${data.items
                  .map(
                    (r) => `
                  <tr class="clickable" data-open-record="${escapeHtml(r.id)}">
                    <td><strong>${escapeHtml(r.id)}</strong></td>
                    <td>${escapeHtml(r.patientName)} · ${escapeHtml(r.patientBirthYear)} · ${escapeHtml(r.patientPhoneMasked)}</td>
                    <td>${formatTime(r.updatedAt)}</td>
                    <td><span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(r.statusLabel)}</span></td>
                    <td>${escapeHtml(r.assignedDoctorName)}</td>
                    <td><button type="button" class="btn btn-outline btn-sm" data-open-record-btn="${escapeHtml(r.id)}">Mở hồ sơ</button></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>

          <!-- Mobile single-column cards -->
          <div class="card-list mobile-cards-only">
            ${data.items
              .map(
                (r) => `
              <div class="list-card">
                <div class="list-card-row">
                  <strong>${escapeHtml(r.id)}</strong>
                  <span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(r.statusLabel)}</span>
                </div>
                <div>${escapeHtml(r.patientName)} · ${escapeHtml(r.patientBirthYear)} · ${escapeHtml(r.patientPhoneMasked)}</div>
                <div class="muted">Phụ trách: ${escapeHtml(r.assignedDoctorName)} · ${formatTime(r.updatedAt)}</div>
                <div class="page-actions" style="margin-top:4px;">
                  <button type="button" class="btn btn-primary btn-sm btn-block" data-open-record-btn="${escapeHtml(r.id)}">Mở hồ sơ ${escapeHtml(r.id)}</button>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        `
        }

        <div class="pagination">
          <span>Trang ${data.page}/${data.totalPages} (Tổng ${data.total} hồ sơ)</span>
          <div class="pagination-controls">
            <button type="button" class="btn btn-outline btn-sm" id="q-prev" ${data.page <= 1 ? 'disabled' : ''}>Trang trước</button>
            <button type="button" class="btn btn-outline btn-sm" id="q-next" ${data.page >= data.totalPages ? 'disabled' : ''}>Trang sau</button>
          </div>
        </div>
      </div>
    `;

    focusHeadingOrMain();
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

    root.querySelectorAll('tr[data-open-record]').forEach((tr) => {
      tr.addEventListener('click', () => openRecord(tr.dataset.openRecord));
    });

    root.querySelector('#btn-queue-reload').addEventListener('click', async () => {
      await load();
      showToast('Đã tải lại hàng đợi khám', 'success');
    });

    root.querySelector('#btn-open-patient-search')?.addEventListener('click', () => {
      navigate('/staff/patients', {
        origin: { type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue' },
      });
    });

    root.querySelector('#q-filter-status')?.addEventListener('change', async (e) => {
      cache.status = e.target.value;
      cache.page = 1;
      await load();
    });

    root.querySelector('#btn-q-clear')?.addEventListener('click', async () => {
      cache.status = 'active';
      cache.patientId = '';
      cache.page = 1;
      await load();
    });

    root.querySelector('#btn-clear-pat-filter')?.addEventListener('click', async () => {
      cache.patientId = '';
      cache.page = 1;
      await load();
    });

    // Mobile slide-over filter sheet
    root.querySelector('#btn-mobile-filter')?.addEventListener('click', (e) => {
      openDialog({
        title: 'Bộ lọc hàng đợi khám',
        opener: e.currentTarget,
        bodyHtml: `
          <div class="form-stack">
            <div class="field">
              <label for="mob-q-status">Trạng thái</label>
              <select id="mob-q-status">
                ${statusOptions
                  .map((o) => `<option value="${o.val}" ${cache.status === o.val ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
                  .join('')}
              </select>
            </div>
          </div>
        `,
        footerButtons: [
          {
            label: 'Xóa bộ lọc',
            variant: 'btn-outline',
            onClick: async () => {
              cache.status = 'active';
              cache.patientId = '';
              cache.page = 1;
              await load();
            },
          },
          {
            label: 'Áp dụng',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              cache.status = dlg.querySelector('#mob-q-status').value;
              cache.page = 1;
              await load();
            },
          },
        ],
      });
    });

    root.querySelector('#q-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });

    root.querySelector('#q-next')?.addEventListener('click', async () => {
      cache.page = Math.min(data.totalPages, cache.page + 1);
      await load();
    });
  };

  await load();
}

// ---- 2. Doctor Patient Search & Simulated Create Patient ----
export async function renderPatientSearchView(root) {
  clearDirtyGuard();
  if (appState.user.role !== 'doctor') {
    root.innerHTML = `
      <div class="back-bar"><button type="button" id="btn-ps-back" class="btn btn-outline btn-sm">← Quay lại hàng đợi</button></div>
      <div class="inline-notice notice-danger">Chức năng Tìm bệnh nhân chỉ dành cho vai trò Bác sĩ.</div>
    `;
    root.querySelector('#btn-ps-back').addEventListener('click', () => navigate('/staff/queue'));
    return;
  }

  const cache = appState.viewCache.patientSearch;
  let createMode = false;
  let createError = '';
  let createDraft = { name: '', phone: '', gender: 'Nữ', birthYear: '1994' };

  const runSearch = async (page = cache.page) => {
    const body = {
      keyword: cache.keyword,
      gender: cache.gender,
      minYear: cache.minYear ? Number(cache.minYear) : null,
      maxYear: cache.yearMode === 'range' && cache.maxYear ? Number(cache.maxYear) : null,
      page,
      limit: 4,
    };
    const res = await apiRequest('/api/proto/doctor/patients/search', { method: 'POST', body });
    if (!res.ok) {
      showToast(res.message, 'error');
      return false;
    }
    cache.hasSearched = true;
    cache.page = res.data.page;
    cache.results = res.data;
    return true;
  };

  const render = () => {
    if (createMode) {
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-create-back-search" class="btn btn-outline btn-sm">← Về kết quả tìm kiếm</button>
          <span class="badge badge-warn">Mô phỏng (Fixture)</span>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Tạo bệnh nhân mới (Giả lập)</h1>
            <p class="page-subtitle">Nếu trùng số điện thoại (VD: <code>0900000123</code>), biểu mẫu sẽ báo mã <code>9996</code>, giữ nguyên dữ liệu nhập và cho quay lại đối chiếu.</p>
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
          <form id="create-pat-form" class="form-stack">
            <div class="field"><label for="cp-name">Họ tên *</label><input id="cp-name" type="text" value="${escapeHtml(createDraft.name)}" required /></div>
            <div class="field"><label for="cp-phone">Số điện thoại *</label><input id="cp-phone" type="tel" value="${escapeHtml(createDraft.phone)}" required /></div>
            <div class="two-col-grid">
              <div class="field">
                <label for="cp-gender">Giới tính</label>
                <select id="cp-gender">
                  ${['Nữ', 'Nam', 'Khác']
                    .map((g) => `<option value="${g}" ${createDraft.gender === g ? 'selected' : ''}>${g}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="field"><label for="cp-year">Năm sinh</label><input id="cp-year" type="number" value="${escapeHtml(createDraft.birthYear)}" /></div>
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
          name: root.querySelector('#cp-name').value.trim(),
          phone: root.querySelector('#cp-phone').value.trim(),
          gender: root.querySelector('#cp-gender').value,
          birthYear: root.querySelector('#cp-year').value,
        };
        const res = await apiRequest('/api/proto/doctor/patients', {
          method: 'POST',
          body: {
            name: createDraft.name,
            phone: createDraft.phone,
            gender: createDraft.gender,
            birthYear: Number(createDraft.birthYear),
          },
        });
        if (!res.ok) {
          createError = res.message;
          render();
          return;
        }
        createMode = false;
        createError = '';
        showToast('Đã tạo bệnh nhân mẫu, mở lịch sử bệnh nhân', 'success');
        await navigate(`/staff/patients/${encodeURIComponent(res.data.patient.id)}`, {
          origin: { type: 'patient-search', label: 'Quay lại kết quả', path: '/staff/patients' },
        });
      });
      return;
    }

    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-ps-back-queue" class="btn btn-outline btn-sm">← Quay lại hàng đợi</button>
        <span class="badge badge-warn">Tìm/tạo mô phỏng (POST body, không đưa từ khóa lên URL)</span>
      </div>

      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Tìm bệnh nhân</h1>
          <p class="page-subtitle">Thử tìm <code>Nguyễn Mẫu An</code> để kiểm tra hai người trùng tên khác số che, hoặc nhập từ khóa không khớp để mở <strong>Tạo bệnh nhân</strong>.</p>
        </div>
      </div>

      <div class="card">
        <div id="ps-err" class="inline-notice notice-danger" role="alert" hidden></div>
        <form id="ps-form" class="form-stack">
          <div class="two-col-grid">
            <div class="field">
              <label for="ps-keyword">Họ tên hoặc số điện thoại</label>
              <input id="ps-keyword" type="text" value="${escapeHtml(cache.keyword)}" placeholder="VD: Nguyễn Mẫu An" />
            </div>
            <div class="field">
              <label for="ps-gender">Giới tính (tùy chọn)</label>
              <select id="ps-gender">
                <option value="all" ${cache.gender === 'all' ? 'selected' : ''}>Tất cả</option>
                <option value="Nữ" ${cache.gender === 'Nữ' ? 'selected' : ''}>Nữ</option>
                <option value="Nam" ${cache.gender === 'Nam' ? 'selected' : ''}>Nam</option>
              </select>
            </div>
          </div>

          <div class="two-col-grid">
            <div class="field">
              <label for="ps-min-year">${cache.yearMode === 'range' ? 'Từ năm sinh (min_year)' : 'Năm sinh (min_year)'}</label>
              <input id="ps-min-year" type="number" value="${escapeHtml(cache.minYear)}" placeholder="VD: 1994" />
            </div>
            ${
              cache.yearMode === 'range'
                ? `<div class="field">
                    <label for="ps-max-year">Đến năm sinh (max_year)</label>
                    <input id="ps-max-year" type="number" value="${escapeHtml(cache.maxYear)}" placeholder="VD: 2000" />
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
            <button type="submit" id="btn-ps-submit" class="btn btn-primary">Tìm kiếm</button>
          </div>
        </form>
      </div>

      ${
        cache.hasSearched && cache.results
          ? `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Kết quả tìm kiếm (${cache.results.total})</h2>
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
                ? `<div class="inline-notice notice-info" style="margin-bottom:10px;">Khi có nhiều người trùng tên hoặc cùng năm sinh, đối chiếu 4 số cuối điện thoại che trước khi mở lịch sử.</div>`
                : ''
            }
            <div class="card-list">
              ${cache.results.items
                .map(
                  (p) => `
                <div class="list-card">
                  <div class="list-card-row">
                    <strong>${escapeHtml(p.name)} · ${escapeHtml(p.birthYear)} · ${escapeHtml(p.phoneMasked)}</strong>
                    <button type="button" class="btn btn-primary btn-sm" data-open-pat-history="${escapeHtml(p.id)}">Mở lịch sử bệnh nhân</button>
                  </div>
                  <div class="muted">Giới tính: ${escapeHtml(p.gender)} · Mã: ${escapeHtml(p.id)}</div>
                </div>
              `
                )
                .join('')}
            </div>
            <div class="pagination">
              <span>Trang ${cache.results.page}/${cache.results.totalPages} (Tổng ${cache.results.total})</span>
              <div class="pagination-controls">
                <button type="button" class="btn btn-outline btn-sm" id="ps-prev" ${cache.results.page <= 1 ? 'disabled' : ''}>Trang trước</button>
                <button type="button" class="btn btn-outline btn-sm" id="ps-next" ${cache.results.page >= cache.results.totalPages ? 'disabled' : ''}>Trang sau</button>
              </div>
            </div>
          `
          }
        </div>
      `
          : ''
      }
    `;

    focusHeadingOrMain();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }

    root.querySelector('#btn-ps-back-queue').addEventListener('click', () => navigate('/staff/queue'));

    root.querySelector('#btn-toggle-year-range')?.addEventListener('click', () => {
      cache.keyword = root.querySelector('#ps-keyword').value;
      cache.gender = root.querySelector('#ps-gender').value;
      cache.minYear = root.querySelector('#ps-min-year').value;
      cache.yearMode = 'range';
      render();
    });

    root.querySelector('#btn-toggle-year-single')?.addEventListener('click', () => {
      cache.keyword = root.querySelector('#ps-keyword').value;
      cache.gender = root.querySelector('#ps-gender').value;
      cache.minYear = root.querySelector('#ps-min-year').value;
      cache.maxYear = '';
      cache.yearMode = 'single';
      render();
    });

    root.querySelector('#btn-ps-reset').addEventListener('click', () => {
      cache.keyword = '';
      cache.gender = 'all';
      cache.yearMode = 'single';
      cache.minYear = '';
      cache.maxYear = '';
      cache.page = 1;
      cache.hasSearched = false;
      cache.results = null;
      render();
    });

    root.querySelector('#ps-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = root.querySelector('#ps-err');
      err.hidden = true;
      cache.keyword = root.querySelector('#ps-keyword').value.trim();
      cache.gender = root.querySelector('#ps-gender').value;
      cache.minYear = root.querySelector('#ps-min-year').value.trim();
      cache.maxYear = cache.yearMode === 'range' ? (root.querySelector('#ps-max-year')?.value.trim() || '') : '';

      if (cache.yearMode === 'range' && cache.minYear && cache.maxYear && Number(cache.minYear) > Number(cache.maxYear)) {
        err.textContent = 'Năm sinh bắt đầu không được lớn hơn năm sinh kết thúc';
        err.hidden = false;
        return;
      }

      cache.page = 1;
      const ok = await runSearch(1);
      if (ok) render();
    });

    root.querySelector('#btn-open-create-pat')?.addEventListener('click', () => {
      createDraft = { name: cache.keyword || '', phone: '', gender: 'Nữ', birthYear: cache.minYear || '1994' };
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
      await runSearch(Math.max(1, cache.page - 1));
      render();
    });

    root.querySelector('#ps-next')?.addEventListener('click', async () => {
      await runSearch(Math.min(cache.results.totalPages, cache.page + 1));
      render();
    });
  };

  render();
}

// ---- 3. Patient History (Staff view) ----
export async function renderPatientHistoryView(root, patientId) {
  clearDirtyGuard();
  const origin = getCurrentOrigin() || { type: 'patient-search', label: 'Quay lại kết quả', path: '/staff/patients' };

  const res = await apiRequest(`/api/proto/records/patient/${encodeURIComponent(patientId)}`);
  if (!res.ok) {
    root.innerHTML = `
      <div class="back-bar"><button type="button" id="btn-ph-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button></div>
      <div class="inline-notice notice-danger">${escapeHtml(res.message)}</div>
    `;
    root.querySelector('#btn-ph-back').addEventListener('click', () => goBackToOrigin(origin));
    return;
  }

  const { patient, items } = res.data;

  root.innerHTML = `
    <div class="back-bar">
      <button type="button" id="btn-ph-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button>
    </div>

    <div class="page-header">
      <div class="page-header-left">
        <h1 class="page-title">Lịch sử bệnh nhân · ${escapeHtml(patient.name)}</h1>
        <p class="page-subtitle">Năm sinh: ${escapeHtml(patient.birthYear)} · Giới tính: ${escapeHtml(patient.gender)} · Liên hệ: ${escapeHtml(patient.phone || patient.phoneMasked)}</p>
      </div>
      <div class="page-actions">
        ${
          appState.user.role === 'doctor'
            ? `<button type="button" id="btn-doc-new-intake" class="btn btn-primary btn-sm">Tạo phiếu khám</button>`
            : ''
        }
      </div>
    </div>

    <div class="card">
      <h2 class="card-title" style="margin-bottom:10px;">Hồ sơ khám (${items.length})</h2>
      ${
        items.length === 0
          ? `<div class="empty-state">Bệnh nhân chưa có hồ sơ khám nào.</div>`
          : `<div class="card-list">
              ${items
                .map(
                  (r) => `
                <div class="list-card">
                  <div class="list-card-row">
                    <strong>${escapeHtml(r.id)} · ${escapeHtml(r.templateName)}</strong>
                    <span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(r.statusLabel)}</span>
                  </div>
                  <div class="muted">Phụ trách: ${escapeHtml(r.assignedDoctorName)} · ${formatTime(r.updatedAt)}</div>
                  <div class="page-actions" style="margin-top:4px;">
                    <button type="button" class="btn btn-primary btn-sm" data-open-hist-rec="${escapeHtml(r.id)}">Mở tổng quan ${escapeHtml(r.id)}</button>
                  </div>
                </div>
              `
                )
                .join('')}
            </div>`
      }
    </div>
  `;

  focusHeadingOrMain();

  root.querySelector('#btn-ph-back').addEventListener('click', () => goBackToOrigin(origin));

  root.querySelector('#btn-doc-new-intake')?.addEventListener('click', () => {
    appState.drafts.intake = {
      step: 'screening',
      screeningAnswers: {},
      classification: null,
      template: null,
      answers: {},
      selectedImages: [],
      createdRecord: null,
      attachState: [],
      focusSectionId: null,
      forPatientId: patient.id,
    };
    navigate('/patient/intake', {
      origin: {
        type: 'patient-history',
        label: 'Quay lại lịch sử bệnh nhân',
        path: `/staff/patients/${encodeURIComponent(patient.id)}`,
        parentOrigin: origin,
      },
    });
  });

  root.querySelectorAll('[data-open-hist-rec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      navigate(`/records/${encodeURIComponent(btn.dataset.openHistRec)}`, {
        origin: {
          type: 'patient-history',
          label: 'Quay lại lịch sử bệnh nhân',
          path: `/staff/patients/${encodeURIComponent(patient.id)}`,
          parentOrigin: origin,
        },
      });
    });
  });
}
