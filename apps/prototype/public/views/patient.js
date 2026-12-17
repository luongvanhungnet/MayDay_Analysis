import {
  apiRequest,
  fetchAuthorizedImageBlobUrl,
  escapeHtml,
  formatTime,
  showToast,
  confirmDialog,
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

// ---- 1. Patient: Hồ sơ của tôi ----
export async function renderPatientRecordsView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.patientRecords;
  let data = null;

  const load = async () => {
    const res = await apiRequest(`/api/proto/records/my?page=${cache.page}&limit=5`);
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
          <h1 class="page-title">Hồ sơ của tôi</h1>
          <p class="page-subtitle">Danh sách hồ sơ khám giả lập của ${escapeHtml(appState.user.name)} (mặc định loại mục đã hủy).</p>
        </div>
        <div class="page-actions">
          <button type="button" id="btn-go-tracking" class="btn btn-outline btn-sm">Theo dõi UAS7</button>
          <button type="button" id="btn-go-lesions" class="btn btn-outline btn-sm">Tổn thương</button>
          <button type="button" id="btn-create-intake" class="btn btn-primary">Tạo phiếu khám</button>
        </div>
      </div>

      <div class="card">
        ${
          data.items.length === 0
            ? `<div class="empty-state">Chưa có hồ sơ khám nào. Bấm <strong>Tạo phiếu khám</strong> để bắt đầu sàng lọc.</div>`
            : `
          <div class="card-list">
            ${data.items
              .map(
                (r) => `
              <div class="list-card" data-open-rec="${escapeHtml(r.id)}">
                <div class="list-card-row">
                  <div>
                    <strong>${escapeHtml(r.id)}</strong> · ${escapeHtml(r.templateName)}
                  </div>
                  <span class="badge badge-${escapeHtml(r.status)}">${escapeHtml(r.statusLabel)}</span>
                </div>
                <div class="muted">
                  Tạo lúc: ${formatTime(r.createdAt)} · Phụ trách: ${escapeHtml(r.assignedDoctorName)}
                  ${r.hasPendingLab ? ' · Có xét nghiệm Chờ kết quả' : ''}
                </div>
                <div class="page-actions" style="margin-top:4px;">
                  <button type="button" class="btn btn-outline btn-sm" data-open-rec-btn="${escapeHtml(r.id)}">Mở tổng quan</button>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
          <div class="pagination">
            <span>Trang ${data.page}/${data.totalPages} (Tổng ${data.total} hồ sơ)</span>
            <div class="pagination-controls">
              <button type="button" class="btn btn-outline btn-sm" id="pr-prev" ${data.page <= 1 ? 'disabled' : ''}>Trang trước</button>
              <button type="button" class="btn btn-outline btn-sm" id="pr-next" ${data.page >= data.totalPages ? 'disabled' : ''}>Trang sau</button>
            </div>
          </div>
        `
        }
      </div>
    `;

    focusHeadingOrMain();
    if (cache.scrollY) {
      window.scrollTo(0, cache.scrollY);
      cache.scrollY = 0;
    }

    root.querySelector('#btn-create-intake').addEventListener('click', () => {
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
        forPatientId: null,
      };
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

    root.querySelectorAll('[data-open-rec-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cache.scrollY = window.scrollY;
        navigate(`/records/${encodeURIComponent(btn.dataset.openRecBtn)}`, {
          origin: { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' },
        });
      });
    });

    root.querySelector('#pr-prev')?.addEventListener('click', async () => {
      cache.page = Math.max(1, cache.page - 1);
      await load();
    });
    root.querySelector('#pr-next')?.addEventListener('click', async () => {
      cache.page = Math.min(data.totalPages, cache.page + 1);
      await load();
    });
  };

  await load();
}

// ---- 2. Screening -> Intake Form -> Review -> Submit -> Attach Images ----
export async function renderIntakeFlowView(root, routeStep = 'screening') {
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
      screeningAnswers: {},
      classification: null,
      template: null,
      answers: {},
      selectedImages: [],
      createdRecord: null,
      attachState: [],
      focusSectionId: null,
      forPatientId: null,
      origin: null,
      hasFormInHistory: false,
    };
  }
  const draft = appState.drafts.intake;
  if (!draft.intakeToken) {
    draft.intakeToken = `int_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  }
  if (!draft.origin) {
    draft.origin = getCurrentOrigin();
  }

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
  if (normalizedStep === 'form') {
    draft.hasFormInHistory = true;
  }
  if (normalizedStep !== 'attach' && window.history.state?.intakeToken !== draft.intakeToken) {
    patchCurrentHistoryState({ intakeToken: draft.intakeToken });
  }

  const sqRes = await apiRequest('/api/proto/screening/questions');
  const screeningQuestions = sqRes.ok ? sqRes.data.questions : [];
  let fieldErrors = {};
  let submitting = false;

  const getPatientSections = () => {
    if (!draft.template) return [];
    const roleFilter = appState.user.role === 'doctor' ? ['patient', 'doctor'] : ['patient'];
    return draft.template.sections.filter((s) => roleFilter.includes(s.inputRole));
  };

  const isQuestionVisible = (q) => {
    if (!q.parentQuestionId) return true;
    return draft.answers[q.parentQuestionId] === q.parentExpectedValue;
  };

  const updateDirty = () => {
    setDirtyGuard((targetPath) => {
      if (draft.step === 'attach') return false;
      if (targetPath && (targetPath === '/patient/intake' || targetPath.startsWith('/patient/intake/'))) {
        return false;
      }
      const hasScreening = Object.keys(draft.screeningAnswers).length > 0;
      const hasForm = Object.values(draft.answers).some((v) => String(v || '').trim() !== '');
      return hasScreening || hasForm;
    });
  };

  const render = () => {
    updateDirty();

    // STEP 1: SCREENING
    if (draft.step === 'screening') {
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-intake-cancel" class="btn btn-outline btn-sm">← Quay lại</button>
          <span class="badge badge-info">Bước 1/4 · Sàng lọc</span>
        </div>

        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Sàng lọc phiếu khám</h1>
            <p class="page-subtitle">Trả lời câu hỏi sàng lọc mẫu để hệ thống mở đúng mẫu phiếu tương ứng.</p>
          </div>
        </div>

        <div class="card">
          <div id="scr-err" class="inline-notice notice-danger" role="alert" hidden></div>
          <form id="screening-form" class="form-stack">
            ${screeningQuestions
              .map(
                (q) => `
              <div class="field">
                <span class="field-label">${escapeHtml(q.label)} *</span>
                <div class="radio-group">
                  ${q.options
                    .map(
                      (opt) => `
                    <label class="radio-pill">
                      <input type="radio" name="${escapeHtml(q.id)}" value="${escapeHtml(opt)}" ${
                        draft.screeningAnswers[q.id] === opt ? 'checked' : ''
                      } />
                      ${escapeHtml(opt)}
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
                ? `
              <div class="inline-notice notice-info">
                <strong>Kết quả phân loại:</strong> ${escapeHtml(draft.classification.templateName)} (${escapeHtml(draft.classification.templateCode)})<br/>
                <span>${escapeHtml(draft.classification.guidance)}</span>
              </div>
            `
                : ''
            }

            <div class="form-actions">
              <button type="button" id="btn-scr-cancel" class="btn btn-outline">Hủy</button>
              <button type="submit" id="btn-scr-next" class="btn btn-primary">Tiếp tục</button>
            </div>
          </form>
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
        if (left) {
          appState.drafts.intake = null;
        }
      };

      root.querySelector('#btn-intake-cancel').addEventListener('click', leaveBack);
      root.querySelector('#btn-scr-cancel').addEventListener('click', leaveBack);

      root.querySelector('#screening-form').addEventListener('change', (e) => {
        if (e.target.name) {
          draft.screeningAnswers[e.target.name] = e.target.value;
        }
      });

      root.querySelector('#screening-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = root.querySelector('#scr-err');
        err.hidden = true;
        const res = await apiRequest('/api/proto/screening/classify', {
          method: 'POST',
          body: { answers: draft.screeningAnswers },
        });
        if (!res.ok) {
          err.textContent = res.message;
          err.hidden = false;
          return;
        }
        // Check if template changed while old answers exist
        const hasOldAnswers = Object.values(draft.answers).some((v) => String(v || '').trim() !== '');
        if (draft.template && draft.template.code !== res.data.templateCode && hasOldAnswers) {
          const ok = await confirmDialog({
            title: 'Đổi sang mẫu phiếu khác?',
            message: `Phân loại mới trỏ tới mẫu ${res.data.templateCode} thay vì ${draft.template.code}. Xác nhận bỏ câu trả lời của mẫu cũ để chuyển sang mẫu mới?`,
            confirmLabel: 'Đổi mẫu mới',
            cancelLabel: 'Giữ mẫu cũ',
            danger: true,
          });
          if (!ok) return;
          draft.answers = {};
        }
        draft.classification = {
          templateCode: res.data.templateCode,
          templateName: res.data.templateName,
          guidance: res.data.guidance,
        };
        draft.template = res.data.template;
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

    // STEP 2: INTAKE FORM
    if (draft.step === 'form') {
      const sections = getPatientSections();

      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-back-screening" class="btn btn-outline btn-sm">← Quay lại sàng lọc</button>
          <span class="badge badge-info">Bước 2/4 · Nhập phiếu (${escapeHtml(draft.template.code)})</span>
        </div>

        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">${escapeHtml(draft.template.name)}</h1>
            <p class="page-subtitle">${escapeHtml(draft.classification?.guidance || '')}</p>
          </div>
        </div>

        <form id="intake-main-form" class="form-stack" novalidate>
          ${sections
            .map(
              (sec) => `
            <section class="card" id="section-${escapeHtml(sec.id)}" data-section-id="${escapeHtml(sec.id)}" tabindex="-1">
              <div class="card-header">
                <h2 class="card-title">${escapeHtml(sec.title)}</h2>
              </div>
              <div class="form-stack">
                ${sec.questions
                  .filter(isQuestionVisible)
                  .map((q) => {
                    const val = draft.answers[q.id] || '';
                    const errMsg = fieldErrors[q.id] || '';
                    let inputHtml = '';
                    if (q.type === 'select') {
                      inputHtml = `
                        <select id="q-${escapeHtml(q.id)}" data-q="${escapeHtml(q.id)}">
                          <option value="">-- Chọn một giá trị --</option>
                          ${q.options
                            .map((o) => `<option value="${escapeHtml(o)}" ${val === o ? 'selected' : ''}>${escapeHtml(o)}</option>`)
                            .join('')}
                        </select>
                      `;
                    } else if (q.type === 'radio') {
                      inputHtml = `
                        <div class="radio-group" id="q-${escapeHtml(q.id)}">
                          ${q.options
                            .map(
                              (o) => `
                            <label class="radio-pill">
                              <input type="radio" name="q_${escapeHtml(q.id)}" value="${escapeHtml(o)}" ${val === o ? 'checked' : ''} data-q="${escapeHtml(q.id)}" />
                              ${escapeHtml(o)}
                            </label>
                          `
                            )
                            .join('')}
                        </div>
                      `;
                    } else if (q.type === 'textarea') {
                      inputHtml = `<textarea id="q-${escapeHtml(q.id)}" data-q="${escapeHtml(q.id)}" placeholder="Nhập nội dung giả lập...">${escapeHtml(val)}</textarea>`;
                    } else {
                      inputHtml = `<input id="q-${escapeHtml(q.id)}" type="text" data-q="${escapeHtml(q.id)}" value="${escapeHtml(val)}" placeholder="Nhập nội dung giả lập..." />`;
                    }
                    return `
                      <div class="field">
                        <label for="q-${escapeHtml(q.id)}">${escapeHtml(q.label)} ${q.required ? '*' : ''}</label>
                        ${inputHtml}
                        ${q.helpText ? `<span class="field-help">${escapeHtml(q.helpText)}</span>` : ''}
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
              <h2 class="card-title">Ảnh đính kèm dự kiến (tùy chọn)</h2>
              <button type="button" id="btn-add-mock-photo" class="btn btn-outline btn-sm">+ Thêm ảnh mẫu (xem trước)</button>
            </div>
            <p class="muted" style="margin-top:0;">Ảnh đã chọn sẽ được tải lên và gắn vào câu trả lời ngay sau khi gửi phiếu.</p>
            ${
              draft.selectedImages.length === 0
                ? `<div class="muted">Chưa chọn ảnh nào.</div>`
                : `
              <div class="card-list">
                ${draft.selectedImages
                  .map(
                    (img, idx) => `
                  <div class="list-card">
                    <div class="list-card-row">
                      <strong>${escapeHtml(img.fileName)}</strong>
                      <div style="display:flex; gap:6px; align-items:center;">
                        <span class="badge badge-draft">Sẵn sàng tải lên</span>
                        <button type="button" class="btn btn-danger-ghost btn-sm" data-rm-preimg="${idx}">Bỏ</button>
                      </div>
                    </div>
                    <div class="muted">${escapeHtml(img.description)}</div>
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
        const targetSec = root.querySelector(`#section-${CSS.escape(draft.focusSectionId)}`);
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

      root.querySelectorAll('[data-q]').forEach((el) => {
        const qId = el.dataset.q;
        const onVal = () => {
          draft.answers[qId] = el.value;
          delete fieldErrors[qId];
          // Check if any child depends on this question -> re-evaluate visibility & clear errors of hidden children
          const hasChildren = sections.some((s) => s.questions.some((q) => q.parentQuestionId === qId));
          if (hasChildren) {
            for (const s of sections) {
              for (const q of s.questions) {
                if (!isQuestionVisible(q)) {
                  delete fieldErrors[q.id];
                }
              }
            }
            render();
          }
        };
        el.addEventListener(el.tagName === 'TEXTAREA' || el.type === 'text' ? 'input' : 'change', onVal);
      });

      root.querySelector('#btn-add-mock-photo').addEventListener('click', () => {
        const n = draft.selectedImages.length + 1;
        draft.selectedImages.push({
          fileName: `hs01-anh-mau-${n}.png`,
          description: `Ảnh tổn thương giả lập #${n} (fixture kiểm thử UI)`,
          label: `HS-01 ANH MAU ${n}`,
        });
        render();
      });

      root.querySelectorAll('[data-rm-preimg]').forEach((btn) => {
        btn.addEventListener('click', () => {
          draft.selectedImages.splice(Number(btn.dataset.rmPreimg), 1);
          render();
        });
      });

      root.querySelector('#intake-main-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        fieldErrors = {};
        let firstErrorId = null;
        for (const sec of sections) {
          for (const q of sec.questions) {
            if (!isQuestionVisible(q)) continue;
            const val = String(draft.answers[q.id] || '').trim();
            if (q.required && !val) {
              fieldErrors[q.id] = 'Trường này bắt buộc nhập trước khi xem lại';
              if (!firstErrorId) firstErrorId = q.id;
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

    // STEP 3: REVIEW
    if (draft.step === 'review') {
      const sections = getPatientSections();

      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-review-back" class="btn btn-outline btn-sm">← Quay lại phiếu khám</button>
          <span class="badge badge-info">Bước 3/4 · Xem lại trước khi gửi</span>
        </div>

        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Xem lại thông tin phiếu khám</h1>
            <p class="page-subtitle">Chỉ hiển thị và gửi các câu đang hiển thị theo nhánh điều kiện. Bấm <strong>Sửa</strong> bên từng nhóm để quay đúng nhóm trường.</p>
          </div>
        </div>

        <div id="rev-err" class="inline-notice notice-danger" role="alert" hidden></div>

        ${sections
          .map((sec) => {
            const visibleQs = sec.questions.filter(isQuestionVisible);
            return `
              <div class="card">
                <div class="card-header">
                  <h2 class="card-title">${escapeHtml(sec.title)}</h2>
                  <button type="button" class="btn btn-outline btn-sm" data-edit-group="${escapeHtml(sec.id)}">Sửa</button>
                </div>
                <div class="kv-grid">
                  ${visibleQs
                    .map(
                      (q) => `
                    <div class="kv-item">
                      <div class="kv-label">${escapeHtml(q.label)}</div>
                      <div class="kv-value">${escapeHtml(draft.answers[q.id] || '—')}</div>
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
            <h2 class="card-title">Ảnh dự kiến gắn sau khi gửi (${draft.selectedImages.length})</h2>
          </div>
          <p class="muted" style="margin:0;">
            ${
              draft.selectedImages.length
                ? draft.selectedImages.map((i) => i.fileName).join(', ')
                : 'Không có ảnh chọn trước (vẫn có thể tải lên & gắn ảnh sau khi gửi).'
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
        submitting = true;
        submitBtn.disabled = true;
        const err = root.querySelector('#rev-err');
        err.hidden = true;

        const payloadAnswers = [];
        for (const sec of sections) {
          for (const q of sec.questions) {
            if (!isQuestionVisible(q)) continue;
            payloadAnswers.push({
              sectionId: sec.id,
              sectionTitle: sec.title,
              questionId: q.id,
              questionLabel: q.label,
              value: String(draft.answers[q.id] || '').trim(),
            });
          }
        }

        let res;
        try {
          res = await apiRequest('/api/proto/records', {
            method: 'POST',
            body: {
              templateCode: draft.template.code,
              patientId: draft.forPatientId || undefined,
              answers: payloadAnswers,
            },
          });
        } catch (netErr) {
          submitting = false;
          submitBtn.disabled = false;
          err.textContent = netErr?.message || 'Lỗi mạng khi gửi phiếu. Dữ liệu và ảnh đã chọn được giữ lại để thử lại.';
          err.hidden = false;
          return;
        }

        submitting = false;
        if (!res.ok) {
          submitBtn.disabled = false;
          err.textContent = res.message || 'Không thể gửi phiếu khám. Vui lòng thử lại.';
          err.hidden = false;
          return;
        }

        const rec = res.data.record;
        draft.createdRecord = rec;
        const returnOrigin =
          draft.origin ||
          (appState.user.role === 'patient'
            ? { type: 'patient-records', label: 'Quay lại hồ sơ của tôi', path: '/patient/records' }
            : { type: 'queue', label: 'Quay lại hàng đợi', path: '/staff/queue' });

        // Mark this intake session as submitted so Browser Back never re-opens the form/review/submit steps
        appState.submittedIntakeTokens.set(draft.intakeToken, returnOrigin);
        clearDirtyGuard();
        showToast(res.message, 'success');

        if (draft.selectedImages.length > 0) {
          draft.attachState = draft.selectedImages.map((img) => ({
            ...img,
            uploadedId: null,
            uploaded: false,
            attached: false,
            error: '',
          }));
          draft.step = 'attach';
          await navigate('/patient/intake/attach', {
            replace: true,
            skipDirtyCheck: true,
            extraState: { attachForRecordId: rec.id },
          });
        } else {
          appState.drafts.intake = null;
          await navigate(`/records/${encodeURIComponent(rec.id)}`, {
            replace: true,
            origin: returnOrigin,
            skipDirtyCheck: true,
          });
        }
      });
      return;
    }

    // STEP 4: UPLOAD & ATTACH IMAGES (separate statuses + partial failure retry!)
    if (draft.step === 'attach') {
      const rec = draft.createdRecord;
      const targetAnswer =
        rec.answers.find((a) => a.questionId === 'q_flare_detail') ||
        rec.answers.find((a) => a.questionId === 'q_note') ||
        rec.answers[0];
      const unattachedCount = draft.attachState.filter((i) => !i.attached).length;

      root.innerHTML = `
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Tải lên &amp; Gắn ảnh cho ${escapeHtml(rec.id)}</h1>
            <p class="page-subtitle">Câu trả lời đích: <strong>${escapeHtml(targetAnswer?.questionLabel || '—')}</strong> · Hiển thị riêng trạng thái <strong>Đã tải lên</strong> và <strong>Đã gắn vào câu trả lời</strong>.</p>
          </div>
          <span class="badge badge-${escapeHtml(rec.status)}">${escapeHtml(rec.statusLabel)}</span>
        </div>

        <div class="card">
          <label style="display:flex; align-items:center; gap:8px; font-size:13px; margin-bottom:12px;">
            <input type="checkbox" id="chk-sim-fail" />
            Mô phỏng lỗi gắn ở ảnh thứ 2 (để kiểm thử đọc lại liên kết và bấm <strong>Thử gắn lại</strong> bằng ID tệp đã tải)
          </label>

          <div class="card-list">
            ${draft.attachState
              .map(
                (item, idx) => `
              <div class="list-card" data-attach-row="${idx}">
                <div class="list-card-row">
                  <strong>${escapeHtml(item.fileName)}</strong>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <span class="badge ${item.uploaded ? 'badge-ok' : 'badge-draft'}">${item.uploaded ? 'Đã tải lên' : 'Chưa tải lên'}</span>
                    <span class="badge ${item.attached ? 'badge-ok' : item.error ? 'badge-danger' : 'badge-warn'}">${
                      item.attached ? 'Đã gắn vào câu trả lời' : item.error ? 'Gắn thất bại' : 'Chưa gắn'
                    }</span>
                  </div>
                </div>
                <div class="muted">
                  ${item.uploadedId ? `ID tệp: <code>${escapeHtml(item.uploadedId)}</code>` : 'Chưa có ID tệp'}
                  ${item.error ? ` · <span style="color:var(--danger);">${escapeHtml(item.error)}</span>` : ''}
                </div>
              </div>
            `
              )
              .join('')}
          </div>

          <div class="form-actions" style="margin-top:12px;">
            <button type="button" id="btn-upload-and-attach" class="btn btn-primary" ${unattachedCount === 0 ? 'disabled' : ''}>
              ${draft.attachState.some((i) => i.uploaded && !i.attached) ? 'Thử gắn lại phần thiếu' : 'Tải lên & Gắn vào câu trả lời'}
            </button>
            <button type="button" id="btn-open-created-rec" class="btn btn-outline">Mở hồ sơ ${escapeHtml(rec.id)}</button>
          </div>
        </div>
      `;

      focusHeadingOrMain();

      root.querySelector('#btn-upload-and-attach').addEventListener('click', async () => {
        const simFail = root.querySelector('#chk-sim-fail').checked;

        // 1. Upload only items not yet uploaded
        const needUpload = draft.attachState.filter((i) => !i.uploaded);
        if (needUpload.length > 0) {
          const upRes = await apiRequest('/api/proto/images/upload', {
            method: 'POST',
            body: {
              recordId: rec.id,
              files: needUpload.map((f) => ({
                fileName: f.fileName,
                description: f.description,
                label: f.label,
              })),
            },
          });
          if (!upRes.ok) {
            showToast(upRes.message, 'error');
            return;
          }
          upRes.data.items.forEach((uploaded, i) => {
            needUpload[i].uploaded = true;
            needUpload[i].uploadedId = uploaded.id;
          });
        }

        // 2. Re-read existing record links before retrying missing attachments!
        const recFresh = await apiRequest(`/api/proto/records/${encodeURIComponent(rec.id)}`);
        const existingLinkedIds = new Set();
        if (recFresh.ok) {
          const ansFresh = recFresh.data.record.answers.find((a) => a.id === targetAnswer.id);
          for (const lnk of ansFresh?.images || []) existingLinkedIds.add(lnk.imageId);
        }

        // 3. Attach only missing ones using existing uploadedId
        for (let i = 0; i < draft.attachState.length; i += 1) {
          const item = draft.attachState[i];
          if (item.attached) continue;
          if (existingLinkedIds.has(item.uploadedId)) {
            item.attached = true;
            item.error = '';
            continue;
          }
          const shouldFail = simFail && i === 1 && !item.error;
          const attRes = await apiRequest('/api/proto/answer-images', {
            method: 'POST',
            body: {
              recordId: rec.id,
              answerId: targetAnswer.id,
              imageId: item.uploadedId,
              caption: item.fileName,
              simulateFailOnce: shouldFail,
            },
          });
          if (attRes.ok) {
            item.attached = true;
            item.error = '';
          } else {
            item.error = attRes.message;
          }
        }

        const stillMissing = draft.attachState.filter((i) => !i.attached).length;
        if (stillMissing === 0) {
          showToast('Đã gắn đủ tất cả ảnh vào câu trả lời', 'success');
        } else {
          showToast(`Còn ${stillMissing} ảnh chưa gắn — bấm "Thử gắn lại phần thiếu" để gắn bằng ID tệp cũ`, 'error');
        }
        render();
      });

      root.querySelector('#btn-open-created-rec').addEventListener('click', async () => {
        const remaining = draft.attachState.filter((i) => !i.attached).length;
        if (remaining > 0) {
          const ok = await confirmDialog({
            title: `Còn ${remaining} ảnh chưa gắn vào câu trả lời`,
            message: `Bạn vẫn còn ${remaining} ảnh chưa gắn xong. Bạn muốn tiếp tục gắn hay mở hồ sơ ngay?`,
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
        await navigate(`/records/${encodeURIComponent(rec.id)}`, {
          replace: true,
          origin: returnOrigin,
          skipDirtyCheck: true,
        });
      });
    }
  };

  render();
}

// ---- 3. Patient UAS7 Tracking ----
export async function renderPatientUas7View(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.uas7;
  let data = null;
  let mode = 'main'; // main | log
  let dirty = false;
  let formError = '';

  const load = async () => {
    const startParam = cache.startDate ? `&start_date=${encodeURIComponent(cache.startDate)}` : '';
    const res = await apiRequest(`/api/proto/uas7?patient_id=${encodeURIComponent(appState.user.id)}${startParam}`);
    if (!res.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(res.message)}</div>`;
      return;
    }
    data = res.data;
    if (!cache.startDate) cache.startDate = data.defaultWeekStart;
    render();
  };

  const render = () => {
    setDirtyGuard(() => mode === 'log' && dirty);

    if (mode === 'log') {
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-uas-cancel-top" class="btn btn-outline btn-sm">← Quay lại tuần đang xem</button>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">Ghi điểm UAS7 hôm nay</h1>
            <p class="page-subtitle">Ghi điểm thành phần từ 0–3 (chặn ngày tương lai và trùng ngày).</p>
          </div>
        </div>
        <div class="card">
          <div id="uas-err" class="inline-notice notice-danger" role="alert" ${formError ? '' : 'hidden'}>${escapeHtml(formError)}</div>
          <form id="uas-form" class="form-stack">
            <div class="field">
              <label for="uas-date">Ngày ghi điểm *</label>
              <input id="uas-date" type="date" value="${escapeHtml(data.today)}" required />
              <span class="field-help">Ngày hôm nay: ${escapeHtml(data.today)}. Chọn ngày tương lai hoặc ngày đã ghi sẽ bị chặn.</span>
            </div>
            <div class="two-col-grid">
              <div class="field">
                <label for="uas-iss">Điểm ngứa (0–3) *</label>
                <select id="uas-iss">
                  <option value="0">0 · Không (mẫu)</option>
                  <option value="1">1 · Nhẹ (mẫu)</option>
                  <option value="2" selected>2 · Trung bình (mẫu)</option>
                  <option value="3">3 · Nhiều (mẫu)</option>
                </select>
              </div>
              <div class="field">
                <label for="uas-hss">Điểm sẩn phù (0–3) *</label>
                <select id="uas-hss">
                  <option value="0">0 · Không (mẫu)</option>
                  <option value="1" selected>1 · Nhẹ (mẫu)</option>
                  <option value="2">2 · Trung bình (mẫu)</option>
                  <option value="3">3 · Nhiều (mẫu)</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label for="uas-note">Ghi chú tùy chọn</label>
              <textarea id="uas-note" placeholder="Ghi chú theo dõi mẫu..."></textarea>
            </div>
            <div class="form-actions">
              <button type="button" id="btn-uas-cancel" class="btn btn-outline">Hủy</button>
              <button type="submit" id="btn-uas-save" class="btn btn-primary">Lưu</button>
            </div>
          </form>
        </div>
      `;

      focusHeadingOrMain();
      const form = root.querySelector('#uas-form');
      form.addEventListener('input', () => { dirty = true; });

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
        formError = '';
        err.hidden = true;
        const res = await apiRequest('/api/proto/uas7', {
          method: 'POST',
          body: {
            date: root.querySelector('#uas-date').value,
            iss: Number(root.querySelector('#uas-iss').value),
            hss: Number(root.querySelector('#uas-hss').value),
            note: root.querySelector('#uas-note').value,
            startDate: cache.startDate,
          },
        });
        if (!res.ok) {
          formError = res.message;
          err.textContent = res.message;
          err.hidden = false;
          if (res.code === 1010) {
            await load();
          }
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

    const week = data.week;
    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-uas-back-records" class="btn btn-outline btn-sm">← Quay lại hồ sơ của tôi</button>
      </div>
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Theo dõi UAS7</h1>
          <p class="page-subtitle">${escapeHtml(data.eligibilityReason)}</p>
        </div>
        <div class="page-actions">
          ${
            data.eligible
              ? `<button type="button" id="btn-uas-log-today" class="btn btn-primary">Ghi điểm hôm nay</button>`
              : `<span class="badge badge-cancelled">Đã khóa ghi mới</span>`
          }
        </div>
      </div>

      <div class="tabs-bar">
        <button type="button" class="tab-btn ${cache.tab === 'week' ? 'active' : ''}" data-uas-tab="week">Tuần (7 ngày)</button>
        <button type="button" class="tab-btn ${cache.tab === 'history' ? 'active' : ''}" data-uas-tab="history">Lịch sử (${data.history.length})</button>
      </div>
      <div class="mobile-tab-select">
        <label for="mob-uas-tab" class="field-label">Chế độ xem UAS7</label>
        <select id="mob-uas-tab">
          <option value="week" ${cache.tab === 'week' ? 'selected' : ''}>Tuần (7 ngày)</option>
          <option value="history" ${cache.tab === 'history' ? 'selected' : ''}>Lịch sử (${data.history.length})</option>
        </select>
      </div>

      ${
        cache.tab === 'week'
          ? `
        <div class="card">
          <div class="filter-bar" style="margin-bottom:12px;">
            <div class="field">
              <label for="uas-week-start">Ngày đầu tuần (YYYY-MM-DD)</label>
              <input id="uas-week-start" type="date" value="${escapeHtml(week.startDate)}" />
            </div>
            <button type="button" id="btn-uas-load-week" class="btn btn-outline btn-sm">Xem tuần</button>
          </div>

          <div class="inline-notice ${week.isCompleteWeek ? 'notice-success' : 'notice-warn'}" style="margin-bottom:12px;">
            <strong>${escapeHtml(week.summaryBanner)}</strong>
            ${
              !week.isCompleteWeek
                ? `<div class="muted" style="margin-top:4px; color:inherit;">Còn ${week.missingDays} ngày <strong>Chưa ghi</strong>. Không coi ngày chưa ghi là 0 điểm và không phân mức như tuần đủ 7 ngày.</div>`
                : ''
            }
          </div>

          <div class="week-grid">
            ${week.days
              .map(
                (d) => `
              <div class="day-card ${d.recorded ? '' : 'missing'}">
                <strong>${escapeHtml(d.date)}</strong>
                ${
                  d.recorded
                    ? `
                  <div>Tổng: <strong>${d.total}</strong></div>
                  <div class="muted">Ngứa: ${d.iss} · Sẩn phù: ${d.hss}</div>
                `
                    : `<span class="badge badge-warn">Chưa ghi</span>`
                }
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `
          : `
        <div class="card">
          ${
            data.history.length === 0
              ? `<div class="empty-state">Chưa có ngày nào được ghi điểm.</div>`
              : `<div class="card-list">
                  ${data.history
                    .map(
                      (h) => `
                    <div class="list-card">
                      <div class="list-card-row">
                        <strong>${escapeHtml(h.date)}</strong>
                        <span class="badge badge-info">Tổng ${h.total} điểm</span>
                      </div>
                      <div class="muted">Điểm ngứa: ${h.iss} · Điểm sẩn phù: ${h.hss} ${h.note ? `· ${escapeHtml(h.note)}` : ''}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      `
      }
    `;

    focusHeadingOrMain();

    root.querySelector('#btn-uas-back-records').addEventListener('click', () => navigate('/patient/records'));
    root.querySelector('#btn-uas-log-today')?.addEventListener('click', () => {
      mode = 'log';
      dirty = false;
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

    root.querySelector('#btn-uas-load-week')?.addEventListener('click', async () => {
      cache.startDate = root.querySelector('#uas-week-start').value;
      await load();
    });
  };

  await load();
}

// ---- 4. Patient Lesion Tracking: Episode -> Location -> Photo Timeline ----
export async function renderPatientLesionsView(root) {
  clearDirtyGuard();
  const cache = appState.viewCache.lesions;
  let data = null;
  let libraryImages = [];

  const load = async () => {
    const [lesRes, imgRes] = await Promise.all([
      apiRequest('/api/proto/lesions'),
      apiRequest(`/api/proto/images?user_id=${encodeURIComponent(appState.user.id)}`),
    ]);
    if (!lesRes.ok) {
      root.innerHTML = `<div class="inline-notice notice-danger">${escapeHtml(lesRes.message)}</div>`;
      return;
    }
    data = lesRes.data;
    libraryImages = imgRes.ok ? imgRes.data.items : [];
    render();
  };

  const render = () => {
    const selectedEp = data.episodes.find((e) => e.id === cache.episodeId) || null;
    const selectedLoc = selectedEp?.locations.find((l) => l.id === cache.locationId) || null;

    // Level 3: Photo Timeline of a Location
    if (selectedEp && selectedLoc) {
      const canWrite = data.writableRecords.some((r) => r.id === selectedEp.recordId);
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-back-ep" class="btn btn-outline btn-sm">← Quay lại vị trí trong ${escapeHtml(selectedEp.name)}</button>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">${escapeHtml(selectedEp.name)} → ${escapeHtml(selectedLoc.bodyPart)}</h1>
            <p class="page-subtitle">Dòng thời gian ảnh tổn thương (Hồ sơ ${escapeHtml(selectedEp.recordId)})</p>
          </div>
        </div>

        ${
          canWrite
            ? `
          <div class="card">
            <h2 class="card-title" style="margin-bottom:10px;">Thêm ảnh từ thư viện đã tải</h2>
            <form id="add-lp-form" class="filter-bar">
              <div class="field">
                <label for="lp-img">Chọn tệp ảnh</label>
                <select id="lp-img">
                  ${libraryImages
                    .map((im) => `<option value="${escapeHtml(im.id)}">${escapeHtml(im.fileName)}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="field">
                <label for="lp-milestone">Mốc thời gian</label>
                <select id="lp-milestone">
                  <option value="Ảnh mốc ban đầu">Ảnh mốc ban đầu</option>
                  <option value="Theo dõi giữa đợt">Theo dõi giữa đợt</option>
                  <option value="Theo dõi cải thiện">Theo dõi cải thiện</option>
                </select>
              </div>
              <button type="submit" id="btn-save-lp" class="btn btn-primary btn-sm">Lưu vào dòng thời gian</button>
            </form>
          </div>
        `
            : `<div class="inline-notice">Hồ sơ ${escapeHtml(selectedEp.recordId)} đã hoàn tất/đóng — dòng thời gian ở chế độ chỉ đọc.</div>`
        }

        <div class="card">
          <h2 class="card-title" style="margin-bottom:10px;">Dòng thời gian (${selectedLoc.photos.length} ảnh)</h2>
          ${
            selectedLoc.photos.length === 0
              ? `<div class="empty-state">Chưa có ảnh nào ở vị trí này.</div>`
              : `<div class="image-grid" id="lesion-photo-grid">
                  ${selectedLoc.photos
                    .map(
                      (p) => `
                    <div class="image-tile">
                      <div class="image-thumb-btn" style="cursor:default;">
                        <img data-auth-img="${escapeHtml(p.imageId)}" alt="${escapeHtml(p.milestone)}" />
                      </div>
                      <div class="image-tile-body">
                        <strong>${escapeHtml(p.milestone)}</strong>
                        <span class="muted">Ngày: ${escapeHtml(p.capturedAt)}</span>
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
      loadAuthImages(root);

      root.querySelector('#btn-back-ep').addEventListener('click', () => {
        cache.locationId = null;
        render();
      });

      root.querySelector('#add-lp-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await apiRequest(`/api/proto/lesions/locations/${encodeURIComponent(selectedLoc.id)}/photos`, {
          method: 'POST',
          body: {
            imageId: root.querySelector('#lp-img').value,
            milestone: root.querySelector('#lp-milestone').value,
          },
        });
        if (!res.ok) {
          showToast(res.message, 'error');
          return;
        }
        showToast('Đã thêm ảnh vào dòng thời gian', 'success');
        await load();
      });
      return;
    }

    // Level 2: Locations in an Episode
    if (selectedEp) {
      const canWrite = data.writableRecords.some((r) => r.id === selectedEp.recordId);
      root.innerHTML = `
        <div class="back-bar">
          <button type="button" id="btn-back-ep-list" class="btn btn-outline btn-sm">← Quay lại danh sách đợt</button>
        </div>
        <div class="page-header">
          <div class="page-header-left">
            <h1 class="page-title">${escapeHtml(selectedEp.name)}</h1>
            <p class="page-subtitle">Gắn hồ sơ ${escapeHtml(selectedEp.recordId)} · Bắt đầu: ${escapeHtml(selectedEp.startedAt)}</p>
          </div>
          ${
            canWrite
              ? `<button type="button" id="btn-del-ep" class="btn btn-danger-ghost btn-sm">Xóa đợt</button>`
              : ''
          }
        </div>

        ${
          canWrite
            ? `
          <div class="card">
            <h2 class="card-title" style="margin-bottom:10px;">Thêm vị trí cơ thể</h2>
            <form id="add-loc-form" class="filter-bar">
              <div class="field">
                <label for="loc-part">Vùng cơ thể *</label>
                <input id="loc-part" type="text" placeholder="VD: Cẳng tay trái" required />
              </div>
              <div class="field">
                <label for="loc-desc">Mô tả</label>
                <input id="loc-desc" type="text" placeholder="Mô tả mẫu..." />
              </div>
              <button type="submit" id="btn-add-loc" class="btn btn-primary btn-sm">Thêm vị trí</button>
            </form>
          </div>
        `
            : `<div class="inline-notice">Hồ sơ ${escapeHtml(selectedEp.recordId)} đã đóng — chỉ xem vị trí và ảnh.</div>`
        }

        <div class="card">
          <h2 class="card-title" style="margin-bottom:10px;">Vị trí trong đợt (${selectedEp.locations.length})</h2>
          ${
            selectedEp.locations.length === 0
              ? `<div class="empty-state">Chưa có vị trí nào. Thêm vị trí cơ thể để gắn ảnh dòng thời gian.</div>`
              : `<div class="card-list">
                  ${selectedEp.locations
                    .map(
                      (loc) => `
                    <div class="list-card">
                      <div class="list-card-row">
                        <strong>${escapeHtml(loc.bodyPart)}</strong>
                        <button type="button" class="btn btn-primary btn-sm" data-open-loc="${escapeHtml(loc.id)}">Mở dòng thời gian (${loc.photos.length} ảnh)</button>
                      </div>
                      <div class="muted">${escapeHtml(loc.description || 'Vị trí theo dõi mẫu')}</div>
                    </div>
                  `
                    )
                    .join('')}
                </div>`
          }
        </div>
      `;

      focusHeadingOrMain();

      root.querySelector('#btn-back-ep-list').addEventListener('click', () => {
        cache.episodeId = null;
        cache.locationId = null;
        render();
      });

      root.querySelector('#add-loc-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const res = await apiRequest(`/api/proto/lesions/episodes/${encodeURIComponent(selectedEp.id)}/locations`, {
          method: 'POST',
          body: {
            bodyPart: root.querySelector('#loc-part').value,
            description: root.querySelector('#loc-desc').value,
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
        btn.addEventListener('click', () => {
          cache.locationId = btn.dataset.openLoc;
          render();
        });
      });

      root.querySelector('#btn-del-ep')?.addEventListener('click', async (e) => {
        const ok = await confirmDialog({
          title: `Xóa đợt "${selectedEp.name}"?`,
          message: 'Tất cả vị trí cơ thể và mục ảnh liên quan sẽ bị gỡ khỏi dòng thời gian.',
          confirmLabel: 'Xóa đợt',
          danger: true,
          opener: e.currentTarget,
        });
        if (!ok) return;
        const res = await apiRequest(`/api/proto/lesions/episodes/${encodeURIComponent(selectedEp.id)}`, { method: 'DELETE' });
        if (res.ok) {
          cache.episodeId = null;
          showToast(res.message, 'success');
          await load();
        }
      });
      return;
    }

    // Level 1: Episodes List
    root.innerHTML = `
      <div class="back-bar">
        <button type="button" id="btn-les-back" class="btn btn-outline btn-sm">← Quay lại hồ sơ của tôi</button>
      </div>
      <div class="page-header">
        <div class="page-header-left">
          <h1 class="page-title">Theo dõi tổn thương</h1>
          <p class="page-subtitle">Đợt tổn thương → Vị trí cơ thể → Dòng thời gian ảnh (chỉ ghi mới khi hồ sơ Đang khám).</p>
        </div>
      </div>

      ${
        data.writableRecords.length > 0
          ? `
        <div class="card">
          <h2 class="card-title" style="margin-bottom:10px;">Thêm đợt tổn thương mới</h2>
          <form id="add-ep-form" class="filter-bar">
            <div class="field">
              <label for="ep-rec">Bệnh án đang khám *</label>
              <select id="ep-rec">
                ${data.writableRecords
                  .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.id)} · ${escapeHtml(r.templateName)}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="field">
              <label for="ep-name">Tên đợt *</label>
              <input id="ep-name" type="text" placeholder="VD: Đợt A (mẫu)" required />
            </div>
            <div class="field">
              <label for="ep-desc">Mô tả / Bối cảnh</label>
              <input id="ep-desc" type="text" placeholder="Mô tả mẫu..." />
            </div>
            <button type="submit" id="btn-add-ep" class="btn btn-primary btn-sm">Thêm đợt</button>
          </form>
        </div>
      `
          : `<div class="inline-notice">Hiện không có hồ sơ ở trạng thái Đang khám — hành động thêm/sửa đợt tổn thương đang khóa, lịch sử vẫn đọc được.</div>`
      }

      <div class="card">
        <h2 class="card-title" style="margin-bottom:10px;">Danh sách đợt của tôi (${data.episodes.length})</h2>
        ${
          data.episodes.length === 0
            ? `<div class="empty-state">Chưa có đợt tổn thương nào được ghi nhận.</div>`
            : `<div class="card-list">
                ${data.episodes
                  .map(
                    (ep) => `
                  <div class="list-card">
                    <div class="list-card-row">
                      <div>
                        <strong>${escapeHtml(ep.name)}</strong>
                        <span class="badge badge-info" style="margin-left:6px;">${escapeHtml(ep.recordId)}</span>
                      </div>
                      <button type="button" class="btn btn-primary btn-sm" data-open-ep="${escapeHtml(ep.id)}">Mở vị trí (${ep.locations.length})</button>
                    </div>
                    <div class="muted">${escapeHtml(ep.description || 'Đợt mẫu')} · Ngày: ${escapeHtml(ep.startedAt)}</div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
        }
      </div>
    `;

    focusHeadingOrMain();

    root.querySelector('#btn-les-back').addEventListener('click', () => navigate('/patient/records'));
    root.querySelector('#add-ep-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await apiRequest('/api/proto/lesions/episodes', {
        method: 'POST',
        body: {
          recordId: root.querySelector('#ep-rec').value,
          name: root.querySelector('#ep-name').value,
          description: root.querySelector('#ep-desc').value,
        },
      });
      if (!res.ok) {
        showToast(res.message, 'error');
        return;
      }
      cache.episodeId = res.data.episode.id;
      showToast('Đã tạo đợt tổn thương', 'success');
      await load();
    });

    root.querySelectorAll('[data-open-ep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cache.episodeId = btn.dataset.openEp;
        cache.locationId = null;
        render();
      });
    });
  };

  await load();
}

export async function loadAuthImages(container) {
  const imgs = container.querySelectorAll('img[data-auth-img]');
  for (const imgEl of imgs) {
    const id = imgEl.dataset.authImg;
    try {
      const url = await fetchAuthorizedImageBlobUrl(id);
      imgEl.src = url;
    } catch {
      imgEl.alt = 'Không có quyền tải ảnh';
    }
  }
}
