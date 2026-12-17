import {
  apiRequest,
  fetchAuthorizedImageBlobUrl,
  escapeHtml,
  formatTime,
  showToast,
  openDialog,
  confirmDialog,
} from '../api.js';
import {
  appState,
  goBackToOrigin,
  getCurrentOrigin,
  getDefaultFallbackOrigin,
  setDirtyGuard,
  clearDirtyGuard,
  focusHeadingOrMain,
} from '../router.js';
import { loadAuthImages } from './patient.js';

export async function renderClinicalRecordView(root, recordId) {
  clearDirtyGuard();
  const origin = getCurrentOrigin() || getDefaultFallbackOrigin(appState.user.role);
  let activeTab = appState.viewCache.recordTabs[recordId] || 'overview';
  let record = null;
  let uas7Data = null;
  let lesionData = null;
  let conflictBanner = '';
  let subMode = null; // null | 'edit_answers' | 'rx_form' | 'rx_review' | 'lab_form' | 'lab_review'
  let dirty = false;

  const loadRecord = async () => {
    const res = await apiRequest(`/api/proto/records/${encodeURIComponent(recordId)}`);
    if (!res.ok) {
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-rec-back-err" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button>
        </div>
        <div class="card">
          <h1 class="page-title">Không thể mở hồ sơ ${escapeHtml(recordId)}</h1>
          <div class="inline-notice notice-danger" role="alert" style="margin-top:12px;">
            ${escapeHtml(res.message)} (Mã lỗi: ${escapeHtml(res.code)})
          </div>
          <p class="muted" style="margin-top:10px;">Chi tiết tài nguyên đã được ẩn theo quy tắc phân quyền và phạm vi.</p>
        </div>
      `;
      focusHeadingOrMain();
      root.querySelector('#btn-rec-back-err').addEventListener('click', () => goBackToOrigin(origin));
      return false;
    }
    record = res.data.record;
    return true;
  };

  const loadTabAuxData = async () => {
    if (!record || record.isAdminAuditOnly) return;
    if (activeTab === 'uas7') {
      const startParam = appState.viewCache.uas7.startDate
        ? `&start_date=${encodeURIComponent(appState.viewCache.uas7.startDate)}`
        : '';
      const res = await apiRequest(`/api/proto/uas7?patient_id=${encodeURIComponent(record.patientId)}${startParam}`);
      uas7Data = res.ok ? res.data : null;
    } else if (activeTab === 'lesions') {
      const res = await apiRequest(`/api/proto/lesions?record_id=${encodeURIComponent(record.id)}`);
      lesionData = res.ok ? res.data : null;
    }
  };

  const openImageViewer = async (imgObj, opener) => {
    openDialog({
      title: `Trình xem ảnh · ${imgObj.fileName || imgObj.imageId}`,
      size: 'lg',
      opener,
      bodyHtml: `
        <div id="img-viewer-box" style="text-align:center;">
          <div class="muted">Đang tải ảnh xác thực...</div>
        </div>
        <div class="muted">Mã tệp: <code>${escapeHtml(imgObj.imageId)}</code> · ${escapeHtml(imgObj.caption || imgObj.description || '')}</div>
      `,
      onMount: async (dlg, { registerBlobUrl }) => {
        const box = dlg.querySelector('#img-viewer-box');
        try {
          const blobUrl = await fetchAuthorizedImageBlobUrl(imgObj.imageId);
          registerBlobUrl(blobUrl);
          box.innerHTML = `<img src="${blobUrl}" alt="${escapeHtml(imgObj.caption || imgObj.fileName)}" style="max-width:100%; border-radius:8px; border:1px solid var(--border);" />`;
        } catch (err) {
          box.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(err.message)}</div>`;
        }
      },
      footerButtons: [{ label: 'Đóng ảnh', variant: 'btn-primary' }],
    });
  };

  const render = async () => {
    setDirtyGuard(() => Boolean(subMode && dirty));
    appState.viewCache.recordTabs[record.id] = activeTab;

    // ---- SUBMODE: PRESCRIPTION FORM / REVIEW ----
    if (subMode === 'rx_form' || subMode === 'rx_review') {
      if (!appState.drafts.prescription[record.id]) {
        appState.drafts.prescription[record.id] = {
          note: '',
          items: [
            {
              drugName: 'Sản phẩm mẫu 1 (fixture)',
              dose: '1 đơn vị mẫu',
              frequency: '2 lần/ngày (mẫu)',
              duration: '7 ngày (mẫu)',
              instruction: 'Chỉ dẫn mẫu kiểm thử giao diện',
            },
          ],
        };
      }
      const rxDraft = appState.drafts.prescription[record.id];

      if (subMode === 'rx_form') {
        root.innerHTML = `
          <div class="back-bar">
            <button type="button" id="btn-rx-cancel-top" class="btn btn-outline btn-sm">← Quay lại Toa thuốc &amp; xét nghiệm</button>
            <span class="badge badge-info">Tạo toa mẫu · ${escapeHtml(record.id)}</span>
          </div>
          <div class="page-header">
            <div class="page-header-left">
              <h1 class="page-title">Tạo toa giả lập (Fixture)</h1>
              <p class="page-subtitle">Mọi tên thuốc và hướng dẫn là dữ liệu kiểm thử giao diện (tối đa 30 dòng).</p>
            </div>
            <button type="button" id="btn-rx-add-row" class="btn btn-outline btn-sm">+ Thêm dòng</button>
          </div>
          <div class="card">
            <div id="rx-err" class="inline-notice notice-danger" role="alert" hidden></div>
            <form id="rx-form" class="form-stack">
              ${rxDraft.items
                .map(
                  (it, idx) => `
                <div class="dynamic-row" data-rx-row="${idx}">
                  <div class="list-card-row">
                    <strong>Dòng #${idx + 1}</strong>
                    ${
                      rxDraft.items.length > 1
                        ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-rx-del="${idx}">Xóa dòng</button>`
                        : ''
                    }
                  </div>
                  <div class="two-col-grid">
                    <div class="field"><label>Tên thuốc (mẫu) *</label><input type="text" data-rx-f="drugName" data-idx="${idx}" value="${escapeHtml(it.drugName)}" required /></div>
                    <div class="field"><label>Liều (mẫu) *</label><input type="text" data-rx-f="dose" data-idx="${idx}" value="${escapeHtml(it.dose)}" required /></div>
                    <div class="field"><label>Tần suất (mẫu) *</label><input type="text" data-rx-f="frequency" data-idx="${idx}" value="${escapeHtml(it.frequency)}" required /></div>
                    <div class="field"><label>Thời gian dùng (mẫu) *</label><input type="text" data-rx-f="duration" data-idx="${idx}" value="${escapeHtml(it.duration)}" required /></div>
                  </div>
                  <div class="field"><label>Hướng dẫn sử dụng (mẫu)</label><input type="text" data-rx-f="instruction" data-idx="${idx}" value="${escapeHtml(it.instruction)}" /></div>
                </div>
              `
                )
                .join('')}
              <div class="field">
                <label for="rx-note">Ghi chú toa (mẫu)</label>
                <textarea id="rx-note">${escapeHtml(rxDraft.note)}</textarea>
              </div>
              <div class="form-actions">
                <button type="button" id="btn-rx-cancel" class="btn btn-outline">Hủy</button>
                <button type="submit" id="btn-rx-review" class="btn btn-primary">Xem lại</button>
              </div>
            </form>
          </div>
        `;
        focusHeadingOrMain();

        const syncDraft = () => {
          root.querySelectorAll('[data-rx-f]').forEach((el) => {
            rxDraft.items[Number(el.dataset.idx)][el.dataset.rxF] = el.value;
          });
          rxDraft.note = root.querySelector('#rx-note').value;
        };

        root.querySelector('#rx-form').addEventListener('input', () => {
          dirty = true;
          syncDraft();
        });

        root.querySelector('#btn-rx-add-row').addEventListener('click', () => {
          syncDraft();
          if (rxDraft.items.length >= 30) {
            showToast('Toa thuốc tối đa 30 dòng', 'error');
            return;
          }
          rxDraft.items.push({ drugName: '', dose: '', frequency: '', duration: '', instruction: '' });
          dirty = true;
          render();
        });

        root.querySelectorAll('[data-rx-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            syncDraft();
            rxDraft.items.splice(Number(btn.dataset.rxDel), 1);
            dirty = true;
            render();
          });
        });

        const cancelRx = async () => {
          if (dirty) {
            const ok = await confirmDialog({
              title: 'Hủy tạo toa?',
              message: 'Các dòng thuốc đang nhập sẽ không được gửi.',
              confirmLabel: 'Bỏ thay đổi',
              cancelLabel: 'Tiếp tục chỉnh sửa',
              danger: true,
            });
            if (!ok) return;
          }
          delete appState.drafts.prescription[record.id];
          subMode = null;
          dirty = false;
          render();
        };

        root.querySelector('#btn-rx-cancel-top').addEventListener('click', cancelRx);
        root.querySelector('#btn-rx-cancel').addEventListener('click', cancelRx);

        root.querySelector('#rx-form').addEventListener('submit', (e) => {
          e.preventDefault();
          syncDraft();
          const err = root.querySelector('#rx-err');
          err.hidden = true;
          if (!rxDraft.items.some((i) => i.drugName.trim())) {
            err.textContent = 'Cần nhập ít nhất một dòng thuốc giả lập';
            err.hidden = false;
            return;
          }
          subMode = 'rx_review';
          render();
        });
        return;
      }

      // rx_review
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-rx-back-edit" class="btn btn-outline btn-sm">← Quay lại chỉnh sửa</button>
          <span class="badge badge-info">Xem lại toa · ${escapeHtml(record.id)}</span>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Xem lại toa mẫu trước khi gửi</h1>
            <p class="page-subtitle">Kiểm tra các dòng đã nhập; bấm <strong>Quay lại chỉnh sửa</strong> nếu cần điều chỉnh.</p>
          </div>
        </div>
        <div class="card">
          <div id="rx-rev-err" class="inline-notice notice-danger" hidden></div>
          <div class="card-list">
            ${rxDraft.items
              .map(
                (it, idx) => `
              <div class="list-card">
                <strong>${idx + 1}. ${escapeHtml(it.drugName)}</strong>
                <div class="muted">Liều: ${escapeHtml(it.dose)} · Tần suất: ${escapeHtml(it.frequency)} · Thời gian: ${escapeHtml(it.duration)}</div>
                ${it.instruction ? `<div class="muted">Hướng dẫn: ${escapeHtml(it.instruction)}</div>` : ''}
              </div>
            `
              )
              .join('')}
          </div>
          ${rxDraft.note ? `<p style="margin-top:10px;"><strong>Ghi chú:</strong> ${escapeHtml(rxDraft.note)}</p>` : ''}
          <div class="form-actions" style="margin-top:12px;">
            <button type="button" id="btn-rx-back-edit-2" class="btn btn-outline">Quay lại chỉnh sửa</button>
            <button type="button" id="btn-rx-submit" class="btn btn-primary">Gửi toa</button>
          </div>
        </div>
      `;
      focusHeadingOrMain();

      const backEdit = () => {
        subMode = 'rx_form';
        render();
      };
      root.querySelector('#btn-rx-back-edit').addEventListener('click', backEdit);
      root.querySelector('#btn-rx-back-edit-2').addEventListener('click', backEdit);

      root.querySelector('#btn-rx-submit').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        const err = root.querySelector('#rx-rev-err');
        err.hidden = true;
        try {
          const res = await apiRequest(`/api/proto/records/${encodeURIComponent(record.id)}/prescription`, {
            method: 'POST',
            body: rxDraft,
          });
          if (!res.ok) {
            btn.disabled = false;
            err.textContent = res.message || 'Không thể gửi toa mẫu';
            err.hidden = false;
            return;
          }
          record = res.data.record;
          delete appState.drafts.prescription[record.id];
          subMode = null;
          dirty = false;
          showToast(res.message, 'success');
          render();
        } catch (netErr) {
          btn.disabled = false;
          err.textContent = netErr?.message || 'Lỗi mạng khi gửi toa mẫu. Dữ liệu đã nhập được giữ lại để thử lại.';
          err.hidden = false;
        }
      });
      return;
    }

    // ---- SUBMODE: LAB ORDER FORM / REVIEW ----
    if (subMode === 'lab_form' || subMode === 'lab_review') {
      if (!appState.drafts.labOrder[record.id]) {
        appState.drafts.labOrder[record.id] = {
          note: 'Chỉ định mẫu kiểm thử luồng chờ kết quả',
          items: [
            {
              testName: 'Xét nghiệm mẫu XN-01 (fixture)',
              description: 'Mục xét nghiệm giả lập chuyển từ Chờ kết quả → Đã có kết quả',
            },
          ],
        };
      }
      const labDraft = appState.drafts.labOrder[record.id];

      if (subMode === 'lab_form') {
        root.innerHTML = `
          <div class="back-bar">
            <button type="button" id="btn-lab-cancel-top" class="btn btn-outline btn-sm">← Quay lại Toa thuốc &amp; xét nghiệm</button>
            <span class="badge badge-info">Chỉ định xét nghiệm · ${escapeHtml(record.id)}</span>
          </div>
          <div class="page-header">
            <div class="page-header-left">
              <h1 class="page-title">Chỉ định xét nghiệm giả lập</h1>
              <p class="page-subtitle">Các mục gửi lên sẽ có trạng thái <strong>Chờ kết quả</strong> (tối đa 20 dòng).</p>
            </div>
            <button type="button" id="btn-lab-add-row" class="btn btn-outline btn-sm">+ Thêm dòng</button>
          </div>
          <div class="card">
            <div id="lab-err" class="inline-notice notice-danger" hidden></div>
            <form id="lab-form" class="form-stack">
              ${labDraft.items
                .map(
                  (it, idx) => `
                <div class="dynamic-row">
                  <div class="list-card-row">
                    <strong>Chỉ định #${idx + 1}</strong>
                    ${
                      labDraft.items.length > 1
                        ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-lab-del="${idx}">Xóa dòng</button>`
                        : ''
                    }
                  </div>
                  <div class="field"><label>Tên xét nghiệm (mẫu) *</label><input type="text" data-lab-f="testName" data-idx="${idx}" value="${escapeHtml(it.testName)}" required /></div>
                  <div class="field"><label>Mô tả (mẫu)</label><input type="text" data-lab-f="description" data-idx="${idx}" value="${escapeHtml(it.description)}" /></div>
                </div>
              `
                )
                .join('')}
              <div class="field">
                <label for="lab-note">Ghi chú chỉ định (mẫu)</label>
                <textarea id="lab-note">${escapeHtml(labDraft.note)}</textarea>
              </div>
              <div class="form-actions">
                <button type="button" id="btn-lab-cancel" class="btn btn-outline">Hủy</button>
                <button type="submit" id="btn-lab-review" class="btn btn-primary">Xem lại</button>
              </div>
            </form>
          </div>
        `;
        focusHeadingOrMain();

        const syncLab = () => {
          root.querySelectorAll('[data-lab-f]').forEach((el) => {
            labDraft.items[Number(el.dataset.idx)][el.dataset.labF] = el.value;
          });
          labDraft.note = root.querySelector('#lab-note').value;
        };

        root.querySelector('#lab-form').addEventListener('input', () => {
          dirty = true;
          syncLab();
        });

        root.querySelector('#btn-lab-add-row').addEventListener('click', () => {
          syncLab();
          if (labDraft.items.length >= 20) {
            showToast('Tối đa 20 dòng chỉ định', 'error');
            return;
          }
          labDraft.items.push({ testName: '', description: '' });
          dirty = true;
          render();
        });

        root.querySelectorAll('[data-lab-del]').forEach((btn) => {
          btn.addEventListener('click', () => {
            syncLab();
            labDraft.items.splice(Number(btn.dataset.labDel), 1);
            dirty = true;
            render();
          });
        });

        const cancelLab = async () => {
          if (dirty) {
            const ok = await confirmDialog({
              title: 'Hủy chỉ định xét nghiệm?',
              message: 'Các dòng chỉ định đang nhập sẽ bị bỏ.',
              confirmLabel: 'Bỏ thay đổi',
              cancelLabel: 'Tiếp tục chỉnh sửa',
              danger: true,
            });
            if (!ok) return;
          }
          delete appState.drafts.labOrder[record.id];
          subMode = null;
          dirty = false;
          render();
        };

        root.querySelector('#btn-lab-cancel-top').addEventListener('click', cancelLab);
        root.querySelector('#btn-lab-cancel').addEventListener('click', cancelLab);

        root.querySelector('#lab-form').addEventListener('submit', (e) => {
          e.preventDefault();
          syncLab();
          if (!labDraft.items.some((i) => i.testName.trim())) {
            const err = root.querySelector('#lab-err');
            err.textContent = 'Nhập ít nhất một tên xét nghiệm giả lập';
            err.hidden = false;
            return;
          }
          subMode = 'lab_review';
          render();
        });
        return;
      }

      // lab_review
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-lab-back-edit" class="btn btn-outline btn-sm">← Quay lại chỉnh sửa</button>
          <span class="badge badge-info">Xem lại chỉ định · ${escapeHtml(record.id)}</span>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Xem lại chỉ định xét nghiệm</h1>
          </div>
        </div>
        <div class="card">
          <div id="lab-rev-err" class="inline-notice notice-danger" hidden></div>
          <div class="card-list">
            ${labDraft.items
              .map(
                (it, idx) => `
              <div class="list-card">
                <strong>${idx + 1}. ${escapeHtml(it.testName)}</strong>
                <div class="muted">${escapeHtml(it.description || '—')}</div>
              </div>
            `
              )
              .join('')}
          </div>
          ${labDraft.note ? `<p style="margin-top:10px;"><strong>Ghi chú:</strong> ${escapeHtml(labDraft.note)}</p>` : ''}
          <div class="form-actions" style="margin-top:12px;">
            <button type="button" id="btn-lab-back-edit-2" class="btn btn-outline">Quay lại chỉnh sửa</button>
            <button type="button" id="btn-lab-submit" class="btn btn-primary">Gửi chỉ định</button>
          </div>
        </div>
      `;
      focusHeadingOrMain();

      const backLabEdit = () => {
        subMode = 'lab_form';
        render();
      };
      root.querySelector('#btn-lab-back-edit').addEventListener('click', backLabEdit);
      root.querySelector('#btn-lab-back-edit-2').addEventListener('click', backLabEdit);

      root.querySelector('#btn-lab-submit').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        if (btn.disabled) return;
        btn.disabled = true;
        const err = root.querySelector('#lab-rev-err');
        err.hidden = true;
        try {
          const res = await apiRequest(`/api/proto/records/${encodeURIComponent(record.id)}/lab-orders`, {
            method: 'POST',
            body: labDraft,
          });
          if (!res.ok) {
            btn.disabled = false;
            err.textContent = res.message || 'Không thể gửi chỉ định xét nghiệm';
            err.hidden = false;
            return;
          }
          record = res.data.record;
          delete appState.drafts.labOrder[record.id];
          subMode = null;
          dirty = false;
          showToast(res.message, 'success');
          render();
        } catch (netErr) {
          btn.disabled = false;
          err.textContent = netErr?.message || 'Lỗi mạng khi gửi chỉ định. Dữ liệu đã nhập được giữ lại để thử lại.';
          err.hidden = false;
        }
      });
      return;
    }

    // ---- MAIN CLINICAL RECORD WORKSPACE ----
    const tabs = record.isAdminAuditOnly
      ? [{ id: 'overview', label: 'Tổng quan (Dấu vết quản trị)' }]
      : [
          { id: 'overview', label: 'Tổng quan' },
          { id: 'answers', label: `Câu trả lời (${record.answers.length})` },
          {
            id: 'images',
            label: `Ảnh (${record.answers.reduce((acc, a) => acc + (a.images?.length || 0), 0)})`,
          },
          { id: 'uas7', label: 'UAS7' },
          { id: 'lesions', label: 'Tổn thương' },
          { id: 'orders', label: 'Toa thuốc & xét nghiệm' },
        ];

    if (!tabs.some((t) => t.id === activeTab)) activeTab = 'overview';

    const allLinkedImages = [];
    for (const ans of record.answers || []) {
      for (const im of ans.images || []) {
        allLinkedImages.push({ ...im, answerId: ans.id, questionLabel: ans.questionLabel });
      }
    }

    let tabBodyHtml = '';

    if (activeTab === 'overview') {
      tabBodyHtml = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Tóm tắt hồ sơ ${escapeHtml(record.id)}</h2>
            <span class="badge badge-${escapeHtml(record.status)}">${escapeHtml(record.statusLabel)}</span>
          </div>
          <div class="kv-grid">
            <div class="kv-item"><div class="kv-label">Bệnh nhân</div><div class="kv-value">${escapeHtml(record.patientName)} (${escapeHtml(record.patientBirthYear)})</div></div>
            <div class="kv-item"><div class="kv-label">Liên hệ</div><div class="kv-value">${escapeHtml(record.patientPhoneMasked)}</div></div>
            <div class="kv-item"><div class="kv-label">Bác sĩ phụ trách</div><div class="kv-value" id="rec-assigned-doctor">${escapeHtml(record.assignedDoctorName)}</div></div>
            <div class="kv-item"><div class="kv-label">Mẫu phiếu</div><div class="kv-value">${escapeHtml(record.templateName)} (${escapeHtml(record.templateCode)})</div></div>
            <div class="kv-item"><div class="kv-label">Đơn vị</div><div class="kv-value">${escapeHtml([record.branchName, record.departmentName, record.roomName].filter(Boolean).join(' → '))}</div></div>
            <div class="kv-item"><div class="kv-label">Cập nhật gần nhất</div><div class="kv-value">${formatTime(record.updatedAt)}</div></div>
          </div>

          ${
            record.guidance
              ? `<div class="inline-notice notice-success" style="margin-top:14px;">
                  <strong>Hướng dẫn sau khám (mẫu):</strong><br/>
                  ${escapeHtml(record.guidance)}
                </div>`
              : ''
          }
          ${
            record.cancelReason
              ? `<div class="inline-notice notice-warn" style="margin-top:14px;">
                  <strong>Lý do hủy:</strong> ${escapeHtml(record.cancelReason)}
                </div>`
              : ''
          }
          ${
            record.isAdminAuditOnly
              ? `<div class="inline-notice notice-info" style="margin-top:14px;">Quản trị xem trạng thái và dấu vết vận hành; chi tiết câu trả lời, ảnh và chỉ định lâm sàng không hiển thị trên tài khoản Quản trị.</div>`
              : ''
          }
        </div>
      `;
    } else if (activeTab === 'answers') {
      if (subMode === 'edit_answers') {
        tabBodyHtml = `
          <div class="card">
            <h2 class="card-title" style="margin-bottom:10px;">Chỉnh sửa câu trả lời (${escapeHtml(record.id)})</h2>
            <form id="edit-ans-form" class="form-stack">
              ${record.answers
                .map(
                  (a) => `
                <div class="field">
                  <label for="ea-${escapeHtml(a.id)}">${escapeHtml(a.questionLabel)}</label>
                  <textarea id="ea-${escapeHtml(a.id)}" data-ans-id="${escapeHtml(a.id)}">${escapeHtml(a.value)}</textarea>
                </div>
              `
                )
                .join('')}
              <div class="form-actions">
                <button type="button" id="btn-ea-cancel" class="btn btn-outline">Hủy</button>
                <button type="submit" id="btn-ea-save" class="btn btn-primary">Lưu thay đổi</button>
              </div>
            </form>
          </div>
        `;
      } else {
        tabBodyHtml = `
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Câu trả lời đã lưu</h2>
              ${
                record.permissions.canEditAnswers
                  ? `<button type="button" id="btn-start-edit-answers" class="btn btn-outline btn-sm">Sửa câu trả lời</button>`
                  : `<span class="muted">Chỉ đọc theo trạng thái/quyền</span>`
              }
            </div>
            ${
              record.answers.length === 0
                ? `<div class="empty-state">Chưa có câu trả lời nào.</div>`
                : `<div class="card-list">
                    ${record.answers
                      .map(
                        (a) => `
                      <div class="list-card">
                        <div class="muted">${escapeHtml(a.sectionTitle)}</div>
                        <strong>${escapeHtml(a.questionLabel)}</strong>
                        <div>${escapeHtml(a.value || '—')}</div>
                        ${
                          a.images?.length
                            ? `<div class="image-grid" style="margin-top:8px;">
                                ${a.images
                                  .map(
                                    (im) => `
                                  <div class="image-tile">
                                    <button type="button" class="image-thumb-btn" data-view-img="${escapeHtml(im.imageId)}" data-view-cap="${escapeHtml(im.caption || im.fileName)}" aria-label="Xem ảnh ${escapeHtml(im.fileName)}">
                                      <img data-auth-img="${escapeHtml(im.imageId)}" alt="${escapeHtml(im.fileName)}" />
                                    </button>
                                    <div class="image-tile-body">
                                      <strong>${escapeHtml(im.fileName)}</strong>
                                      <span class="badge badge-ok">Đã gắn</span>
                                    </div>
                                  </div>
                                `
                                  )
                                  .join('')}
                              </div>`
                            : ''
                        }
                      </div>
                    `
                      )
                      .join('')}
                  </div>`
            }
          </div>
        `;
      }
    } else if (activeTab === 'images') {
      tabBodyHtml = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Ảnh gắn trong hồ sơ ${escapeHtml(record.id)}</h2>
            ${
              record.permissions.canAttachImage
                ? `<button type="button" id="btn-quick-attach-img" class="btn btn-primary btn-sm">+ Thêm ảnh mẫu</button>`
                : ''
            }
          </div>
          ${
            allLinkedImages.length === 0
              ? `<div class="empty-state">Chưa có ảnh nào gắn vào câu trả lời của hồ sơ này.</div>`
              : `<div class="image-grid">
                  ${allLinkedImages
                    .map(
                      (im) => `
                    <div class="image-tile">
                      <button type="button" class="image-thumb-btn" data-view-img="${escapeHtml(im.imageId)}" data-view-cap="${escapeHtml(im.caption || im.fileName)}" aria-label="Mở trình xem ảnh ${escapeHtml(im.fileName)}">
                        <img data-auth-img="${escapeHtml(im.imageId)}" alt="${escapeHtml(im.fileName)}" />
                      </button>
                      <div class="image-tile-body">
                        <strong>${escapeHtml(im.fileName)}</strong>
                        <span class="muted">Câu: ${escapeHtml(im.questionLabel)}</span>
                        <span class="badge badge-ok">Đã gắn vào câu trả lời</span>
                        ${
                          record.permissions.canAttachImage
                            ? `<button type="button" class="btn btn-danger-ghost btn-sm" data-unlink-img="${escapeHtml(im.linkId)}" data-img-name="${escapeHtml(im.fileName)}">Gỡ ảnh khỏi câu trả lời</button>`
                            : ''
                        }
                      </div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      `;
    } else if (activeTab === 'uas7') {
      if (!uas7Data) {
        tabBodyHtml = `<div class="card"><div class="empty-state">Đang tải hoặc không có dữ liệu UAS7.</div></div>`;
      } else {
        const w = uas7Data.week;
        tabBodyHtml = `
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">UAS7 của ${escapeHtml(record.patientName)} (Chế độ đọc theo hồ sơ ${escapeHtml(record.id)})</h2>
              <span class="badge badge-info">Chỉ đọc</span>
            </div>
            <div class="inline-notice ${w.isCompleteWeek ? 'notice-success' : 'notice-warn'}" style="margin-bottom:12px;">
              <strong>${escapeHtml(w.summaryBanner)}</strong>
              ${
                !w.isCompleteWeek
                  ? `<div class="muted" style="margin-top:4px; color:inherit;">Khoảng tuần ${escapeHtml(w.startDate)} → ${escapeHtml(w.endDate)} thiếu ${w.missingDays} ngày (đánh dấu <strong>Chưa ghi</strong>).</div>`
                  : ''
              }
            </div>
            <div class="week-grid">
              ${w.days
                .map(
                  (d) => `
                <div class="day-card ${d.recorded ? '' : 'missing'}">
                  <strong>${escapeHtml(d.date)}</strong>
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
          </div>
        `;
      }
    } else if (activeTab === 'lesions') {
      const eps = lesionData?.episodes || [];
      tabBodyHtml = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Đợt tổn thương gắn với ${escapeHtml(record.id)} (${eps.length})</h2>
          </div>
          ${
            eps.length === 0
              ? `<div class="empty-state">Chưa có đợt tổn thương nào gắn với hồ sơ này.</div>`
              : `<div class="card-list">
                  ${eps
                    .map(
                      (ep) => `
                    <div class="list-card">
                      <strong>${escapeHtml(ep.name)}</strong>
                      <div class="muted">Ngày bắt đầu: ${escapeHtml(ep.startedAt)} · ${escapeHtml(ep.description || '')}</div>
                      ${
                        ep.locations.length === 0
                          ? `<div class="muted">Chưa có vị trí cơ thể.</div>`
                          : ep.locations
                              .map(
                                (loc) => `
                            <div style="margin-top:8px; padding-left:10px; border-left:3px solid var(--primary);">
                              <strong>Vị trí: ${escapeHtml(loc.bodyPart)}</strong> (${loc.photos.length} ảnh)
                              <div class="image-grid" style="margin-top:6px;">
                                ${loc.photos
                                  .map(
                                    (p) => `
                                  <div class="image-tile">
                                    <button type="button" class="image-thumb-btn" data-view-img="${escapeHtml(p.imageId)}" data-view-cap="${escapeHtml(ep.name + ' → ' + loc.bodyPart + ' → ' + p.milestone)}">
                                      <img data-auth-img="${escapeHtml(p.imageId)}" alt="${escapeHtml(p.milestone)}" />
                                    </button>
                                    <div class="image-tile-body">
                                      <strong>${escapeHtml(p.milestone)}</strong>
                                      <span class="muted">${escapeHtml(p.capturedAt)}</span>
                                    </div>
                                  </div>
                                `
                                  )
                                  .join('')}
                              </div>
                            </div>
                          `
                              )
                              .join('')
                      }
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      `;
    } else if (activeTab === 'orders') {
      tabBodyHtml = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Toa thuốc giả lập (Fixture)</h2>
            <div class="page-actions">
              ${
                record.permissions.canOrder && !record.prescription
                  ? `<button type="button" id="btn-open-rx-form" class="btn btn-primary btn-sm">Tạo toa</button>`
                  : ''
              }
            </div>
          </div>
          ${
            record.prescription
              ? `
            <div class="inline-notice notice-info" style="margin-bottom:10px;">
              <strong>Toa mã ${escapeHtml(record.prescription.id)}</strong> · Người kê: ${escapeHtml(record.prescription.doctorName)} · ${formatTime(record.prescription.createdAt)} (Dữ liệu fixture kiểm thử đọc lại qua các phiên)
            </div>
            <div class="card-list">
              ${record.prescription.items
                .map(
                  (it, idx) => `
                <div class="list-card">
                  <strong>${idx + 1}. ${escapeHtml(it.drugName)}</strong>
                  <div class="muted">Liều: ${escapeHtml(it.dose)} · Tần suất: ${escapeHtml(it.frequency)} · Thời gian: ${escapeHtml(it.duration)}</div>
                  ${it.instruction ? `<div class="muted">Hướng dẫn: ${escapeHtml(it.instruction)}</div>` : ''}
                </div>
              `
                )
                .join('')}
            </div>
            ${record.prescription.note ? `<p style="margin-top:8px;"><strong>Ghi chú:</strong> ${escapeHtml(record.prescription.note)}</p>` : ''}
          `
              : `<div class="empty-state">Chưa có toa thuốc giả lập nào cho hồ sơ này.</div>`
          }
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Chỉ định &amp; Kết quả xét nghiệm (${record.labOrders.length})</h2>
            <div class="page-actions">
              <button type="button" id="btn-orders-reload" class="btn btn-outline btn-sm">Tải lại</button>
              ${
                record.permissions.canOrder
                  ? `<button type="button" id="btn-open-lab-form" class="btn btn-primary btn-sm">Chỉ định xét nghiệm</button>`
                  : ''
              }
            </div>
          </div>
          ${
            record.labOrders.length === 0
              ? `<div class="empty-state">Chưa có chỉ định xét nghiệm nào.</div>`
              : `<div class="card-list">
                  ${record.labOrders
                    .map(
                      (lab) => `
                    <div class="list-card">
                      <div class="list-card-row">
                        <strong>${escapeHtml(lab.testName)}</strong>
                        <span class="badge ${lab.status === 'completed' ? 'badge-ok' : 'badge-warn'}">${
                          lab.status === 'completed' ? 'Đã có kết quả' : 'Chờ kết quả'
                        }</span>
                      </div>
                      <div class="muted">${escapeHtml(lab.description || '—')} · Chỉ định lúc ${formatTime(lab.createdAt)}</div>
                      ${
                        lab.result
                          ? `<div class="inline-notice notice-success" style="margin-top:6px;">
                              <strong>Giá trị:</strong> ${escapeHtml(lab.result.value)} ${escapeHtml(lab.result.unit)}
                              · <strong>Khoảng tham chiếu:</strong> ${escapeHtml(lab.result.referenceRange)}
                              <div class="muted" style="color:inherit; margin-top:2px;">${escapeHtml(lab.result.note)}</div>
                            </div>`
                          : `<div class="muted">Đang chờ nạp kết quả từ đơn vị xét nghiệm (dùng bảng Fixture ở thanh trên để nạp kết quả mẫu).</div>`
                      }
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      `;
    }

    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-record-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button>
        <div class="page-actions">
          <button type="button" id="btn-record-reload" class="btn btn-outline btn-sm">Tải lại hồ sơ</button>
        </div>
      </div>

      <div class="card">
        <div class="page-header">
          <div class="page-header-left">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h1 class="page-title">Hồ sơ ${escapeHtml(record.id)}</h1>
              <span class="badge badge-${escapeHtml(record.status)}" id="rec-status-badge">${escapeHtml(record.statusLabel)}</span>
            </div>
            <p class="page-subtitle">
              Bệnh nhân: <strong>${escapeHtml(record.patientName)}</strong> · Bác sĩ phụ trách: <strong id="rec-header-doctor">${escapeHtml(record.assignedDoctorName)}</strong>
            </p>
          </div>
          <div class="page-actions">
            ${record.permissions.canAccept ? `<button type="button" id="btn-rec-accept" class="btn btn-primary">Tiếp nhận</button>` : ''}
            ${record.permissions.canComplete ? `<button type="button" id="btn-rec-complete" class="btn btn-primary">Hoàn tất</button>` : ''}
            ${record.permissions.canCancel ? `<button type="button" id="btn-rec-cancel" class="btn btn-outline">Hủy hồ sơ</button>` : ''}
            ${record.permissions.canAdminDelete ? `<button type="button" id="btn-rec-admin-del" class="btn btn-danger-ghost btn-sm">Xóa quản trị</button>` : ''}
          </div>
        </div>
      </div>

      ${conflictBanner ? `<div class="inline-notice notice-warn" role="alert">${escapeHtml(conflictBanner)}</div>` : ''}

      <div class="tabs-bar" role="tablist">
        ${tabs
          .map(
            (t) => `
          <button type="button" role="tab" aria-selected="${t.id === activeTab}" class="tab-btn ${t.id === activeTab ? 'active' : ''}" data-rec-tab="${t.id}">
            ${escapeHtml(t.label)}
          </button>
        `
          )
          .join('')}
      </div>

      <div class="mobile-tab-select">
        <label for="mob-rec-tab" class="field-label">Mục hồ sơ</label>
        <select id="mob-rec-tab">
          ${tabs
            .map((t) => `<option value="${t.id}" ${t.id === activeTab ? 'selected' : ''}>${escapeHtml(t.label)}</option>`)
            .join('')}
        </select>
      </div>

      <div id="record-tab-content" data-active-tab="${escapeHtml(activeTab)}">${tabBodyHtml}</div>
    `;

    focusHeadingOrMain();
    loadAuthImages(root);

    // Wiring common controls
    root.querySelector('#btn-record-back').addEventListener('click', () => goBackToOrigin(origin));

    root.querySelector('#btn-record-reload').addEventListener('click', async () => {
      conflictBanner = '';
      if (await loadRecord()) {
        await loadTabAuxData();
        await render();
        showToast(`Đã tải lại ${record.id}`, 'success');
      }
    });

    const switchTab = async (newTab) => {
      activeTab = newTab;
      subMode = null;
      dirty = false;
      await loadTabAuxData();
      await render();
    };

    root.querySelectorAll('[data-rec-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.recTab));
    });
    root.querySelector('#mob-rec-tab')?.addEventListener('change', (e) => switchTab(e.target.value));

    // Clinical actions
    root.querySelector('#btn-rec-accept')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (btn.disabled) return;
      btn.disabled = true;
      const res = await apiRequest(`/api/proto/records/${encodeURIComponent(record.id)}/accept`, {
        method: 'POST',
        body: {},
      });
      if (!res.ok) {
        conflictBanner = res.message;
        if (res.data?.record) {
          record = res.data.record;
        } else {
          await loadRecord();
        }
        showToast(res.message, 'error');
        await render();
        return;
      }
      conflictBanner = '';
      record = res.data.record;
      activeTab = 'overview';
      showToast(res.message, 'success');
      await render();
    });

    root.querySelector('#btn-rec-complete')?.addEventListener('click', (e) => {
      openDialog({
        title: `Hoàn tất hồ sơ ${record.id}`,
        opener: e.currentTarget,
        bodyHtml: `
          <div id="cmp-err" class="inline-notice notice-danger" hidden></div>
          <p class="muted">Sau khi hoàn tất, các thao tác kê toa, chỉ định và ghi theo dõi mới trên hồ sơ này sẽ bị khóa.</p>
          <div class="field">
            <label for="cmp-guidance">Hướng dẫn sau khám (mẫu — dữ liệu fixture) *</label>
            <textarea id="cmp-guidance">Hướng dẫn mẫu sau khám cho ${escapeHtml(record.id)} (chỉ là dữ liệu giả lập kiểm thử giao diện, không phải khuyến nghị y khoa thật).</textarea>
          </div>
        `,
        footerButtons: [
          { label: 'Hủy', variant: 'btn-outline' },
          {
            label: 'Xác nhận hoàn tất',
            variant: 'btn-primary',
            onClick: async (dlg) => {
              const guidance = dlg.querySelector('#cmp-guidance').value.trim();
              const res = await apiRequest(`/api/proto/records/${encodeURIComponent(record.id)}/complete`, {
                method: 'POST',
                body: { guidance },
              });
              if (!res.ok) {
                const err = dlg.querySelector('#cmp-err');
                err.textContent = res.message;
                err.hidden = false;
                return true;
              }
              record = res.data.record;
              // Replace state so Back does not reopen completion form
              window.history.replaceState(window.history.state, '', `/records/${encodeURIComponent(record.id)}`);
              showToast(res.message, 'success');
              await render();
            },
          },
        ],
      });
    });

    root.querySelector('#btn-rec-cancel')?.addEventListener('click', (e) => {
      openDialog({
        title: `Hủy hồ sơ ${record.id}?`,
        opener: e.currentTarget,
        bodyHtml: `
          <div class="field">
            <label for="can-reason">Lý do hủy (mẫu)</label>
            <input id="can-reason" type="text" value="Hủy theo yêu cầu trong kịch bản thử nghiệm" />
          </div>
        `,
        footerButtons: [
          { label: 'Đóng', variant: 'btn-outline' },
          {
            label: 'Xác nhận hủy',
            variant: 'btn-danger',
            onClick: async (dlg) => {
              const res = await apiRequest(`/api/proto/records/${encodeURIComponent(record.id)}/cancel`, {
                method: 'PATCH',
                body: { reason: dlg.querySelector('#can-reason').value },
              });
              if (!res.ok) {
                showToast(res.message, 'error');
                return true;
              }
              record = res.data.record;
              showToast(res.message, 'success');
              await render();
            },
          },
        ],
      });
    });

    root.querySelector('#btn-rec-admin-del')?.addEventListener('click', async (e) => {
      const ok = await confirmDialog({
        title: `Xóa mềm hồ sơ ${record.id}?`,
        message: `Hồ sơ ${record.id} sẽ bị ẩn khỏi hàng đợi và danh sách bệnh nhân.`,
        confirmLabel: 'Xóa quản trị',
        danger: true,
        opener: e.currentTarget,
      });
      if (!ok) return;
      const res = await apiRequest(`/api/proto/records/${encodeURIComponent(record.id)}`, { method: 'DELETE' });
      if (res.ok) {
        showToast(res.message, 'success');
        await goBackToOrigin(origin, { skipDirtyCheck: true });
      }
    });

    // Tab-specific interactions
    root.querySelector('#btn-start-edit-answers')?.addEventListener('click', () => {
      subMode = 'edit_answers';
      dirty = false;
      render();
    });

    root.querySelector('#edit-ans-form')?.addEventListener('input', () => { dirty = true; });
    root.querySelector('#btn-ea-cancel')?.addEventListener('click', () => {
      subMode = null;
      dirty = false;
      render();
    });
    root.querySelector('#edit-ans-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const updates = {};
      root.querySelectorAll('[data-ans-id]').forEach((el) => {
        updates[el.dataset.ansId] = el.value;
      });
      const res = await apiRequest(`/api/proto/records/${encodeURIComponent(record.id)}/answers`, {
        method: 'PUT',
        body: { updates },
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      record = res.data.record;
      subMode = null;
      dirty = false;
      showToast(res.message, 'success');
      render();
    });

    root.querySelectorAll('[data-view-img]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openImageViewer({ imageId: btn.dataset.viewImg, caption: btn.dataset.viewCap, fileName: btn.dataset.viewCap }, btn);
      });
    });

    root.querySelector('#btn-quick-attach-img')?.addEventListener('click', async () => {
      const up = await apiRequest('/api/proto/images/upload', {
        method: 'POST',
        body: {
          recordId: record.id,
          files: [{ fileName: `bo-sung-${Date.now().toString().slice(-4)}.png`, description: 'Ảnh bổ sung từ tab Ảnh' }],
        },
      });
      if (!up.ok) return showToast(up.message, 'error');
      const img = up.data.items[0];
      const targetAns = record.answers[0];
      if (!targetAns) return showToast('Hồ sơ chưa có câu trả lời để gắn ảnh', 'error');
      const att = await apiRequest('/api/proto/answer-images', {
        method: 'POST',
        body: { recordId: record.id, answerId: targetAns.id, imageId: img.id, caption: img.fileName },
      });
      if (!att.ok) return showToast(att.message, 'error');
      showToast('Đã tải lên và gắn ảnh vào câu trả lời', 'success');
      if (await loadRecord()) await render();
    });

    root.querySelectorAll('[data-unlink-img]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: 'Gỡ ảnh khỏi câu trả lời?',
          message: `Gỡ ảnh "${btn.dataset.imgName}" khỏi câu trả lời? Tệp ảnh vẫn được giữ lại trong thư viện.`,
          confirmLabel: 'Gỡ ảnh',
          danger: true,
          opener: btn,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/proto/answer-images/${encodeURIComponent(btn.dataset.unlinkImg)}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          showToast(res.message, 'success');
          if (await loadRecord()) await render();
        }
      });
    });

    root.querySelector('#btn-open-rx-form')?.addEventListener('click', () => {
      subMode = 'rx_form';
      dirty = false;
      render();
    });

    root.querySelector('#btn-open-lab-form')?.addEventListener('click', () => {
      subMode = 'lab_form';
      dirty = false;
      render();
    });

    root.querySelector('#btn-orders-reload')?.addEventListener('click', async () => {
      if (await loadRecord()) {
        await render();
        showToast('Đã tải lại danh sách toa thuốc và xét nghiệm', 'success');
      }
    });
  };

  if (await loadRecord()) {
    await loadTabAuxData();
    await render();
  }
}
