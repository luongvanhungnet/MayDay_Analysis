import {intakeTemplateChoices} from './intake-template-label.js';
import {bindIntakeVisit,intakeVisitMarkup,intakeVisitQuestionCode} from './visit-type.js';
import {apiRequest, escapeHtml, formatRecordCode, renderSkeleton, showToast} from '../api.js';
import {appState, clearDirtyGuard, focusHeadingOrMain, getCurrentOrigin, goBackToOrigin, navigate, setDirtyGuard} from '../router.js';

// medrec01–03 · Create an exam record: confirm the patient, pick the record kind
// and template, answer the intake (screening) questions, then send it to the
// queue as pending — or, for a doctor, accept it at once and fill the clinical part.

const recordKinds = [
  ['TUY_CHINH', 'Theo mẫu khám', 'Loại bệnh án lấy theo mẫu khám đã chọn.'],
  ['CAP', 'Cấp tính', 'Đợt bệnh mới, không có nhật ký theo dõi.'],
  ['MAN', 'Mạn tính', 'Có nhật ký UAS7 và theo dõi tổn thương.'],
];
const kindLabel = Object.fromEntries(recordKinds.map(([value, label]) => [value, label]));
const isRequired = (q) => Boolean(q.bat_buoc && !q.dieu_kien_hien_thi);

// Few choices read faster as buttons; long lists stay a dropdown.
function answerControl(question) {
  const options = question.lua_chon || [];
  const name = escapeHtml(question.ma_code);
  const label = `aria-label="${escapeHtml(question.noi_dung)}"`;
  const required = isRequired(question) ? 'required' : '';
  if (question.loai === 'CHON_NHIEU') {
    return `<div class="ni-choices ni-choices-multi">${options.map((option) =>
      `<label class="ni-choice"><input type="checkbox" name="${name}" value="${escapeHtml(option.ma_code)}" /><span>${escapeHtml(option.noi_dung)}</span></label>`).join('')}</div>`;
  }
  if (question.loai === 'CHON_MOT' || question.loai === 'CO_KHONG') {
    const choices = question.loai === 'CO_KHONG' ? [{ma_code:'true',noi_dung:'Có'},{ma_code:'false',noi_dung:'Không'}] : options;
    if (choices.length <= 6) {
      return `<div class="ni-choices">${choices.map((option) =>
        `<label class="ni-choice"><input type="radio" name="${name}" value="${escapeHtml(option.ma_code)}" ${required} /><span>${escapeHtml(option.noi_dung)}</span></label>`).join('')}</div>`;
    }
    return `<select ${label} name="${name}" ${required}><option value="">Chọn câu trả lời</option>${choices.map((option) => `<option value="${escapeHtml(option.ma_code)}">${escapeHtml(option.noi_dung)}</option>`).join('')}</select>`;
  }
  if (question.loai === 'SO') {
    const bounds = [question.nho_nhat == null ? '' : `min="${escapeHtml(question.nho_nhat)}"`, question.lon_nhat == null ? '' : `max="${escapeHtml(question.lon_nhat)}"`].join(' ');
    const unit = question.don_vi ? `<span class="ni-unit">${escapeHtml(question.don_vi)}</span>` : '';
    return `<div class="ni-number"><input ${label} type="number" step="any" name="${name}" ${bounds} ${required} />${unit}</div>`;
  }
  if (question.loai === 'NGAY') return `<input ${label} type="date" name="${name}" ${required} />`;
  return `<textarea ${label} name="${name}" maxlength="2000" rows="3" placeholder="Nhập câu trả lời" ${required}></textarea>`;
}
const isWide = (q) => !['CHON_MOT','CO_KHONG','SO','NGAY'].includes(q.loai) || (q.lua_chon?.length ?? 0) > 3;

const step = (n, title, note, body, extra = '') => `
  <section class="ni-card" ${extra}>
    <header class="ni-card-head"><span class="ni-step" aria-hidden="true">${n}</span>
      <div><h2>${title}</h2>${note ? `<p>${note}</p>` : ''}</div></header>
    ${body}
  </section>`;

export async function renderNativeIntake(root) {
  const isPatient = appState.user.role === 'patient';
  const isDoctor = appState.user.role === 'doctor';
  const draft = appState.drafts.intake;
  const patient = isPatient ? null : draft?.forPatientId;
  const patientInfo = isPatient ? {name: appState.user.name || appState.user.full_name || 'Bạn', detail: ''} : draft?.patientSummary;
  const origin = getCurrentOrigin() || (isPatient ? {path:'/patient/records',label:'Về hồ sơ của tôi'} : {path:'/staff/queue',label:'Về hàng đợi'});
  const back = `<div class="back-bar"><button type="button" id="btn-native-intake-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button></div>`;
  const report = (message, retry = false) => {
    root.innerHTML = `${back}<div class="page-header"><h1 class="page-title">Phiếu tiếp nhận khám</h1></div>
      <div class="inline-notice notice-warn" role="alert">${escapeHtml(message)}</div>
      ${retry ? '<button type="button" id="btn-native-intake-retry" class="btn btn-outline">Kiểm tra lại</button>' : ''}`;
    root.querySelector('#btn-native-intake-back').addEventListener('click', () => goBackToOrigin(origin));
    root.querySelector('#btn-native-intake-retry')?.addEventListener('click', () => void renderNativeIntake(root));
    focusHeadingOrMain();
  };
  clearDirtyGuard();
  if (!isPatient && !patient) return report('Chọn bệnh nhân trước khi tạo phiếu khám.');
  root.innerHTML = renderSkeleton('Đang tải phiếu tiếp nhận...');
  const path = '/api/medical_records/intake';
  const loading = root.firstElementChild;
  const res = await apiRequest(patient ? `${path}?patient_id=${encodeURIComponent(patient)}` : path);
  if (!loading?.isConnected || root.firstElementChild !== loading) return;
  const intakeAccessMessage = result => ({
    clinic_default_not_configured:'Cơ sở y tế chưa thiết lập nơi nhận phiếu khám lần đầu. Hãy liên hệ cơ sở bạn muốn khám để nhân viên tạo phiếu.',
    clinic_default_unavailable:'Chi nhánh mặc định hiện không nhận phiếu khám trực tuyến. Hãy liên hệ cơ sở bạn muốn khám để nhân viên tạo phiếu.',
    staff_branch_required:'Tài khoản nhân viên chưa được phân công chi nhánh để tạo bệnh án.',
    patient_outside_branch:'Bệnh nhân nằm ngoài phạm vi tiếp nhận của chi nhánh này.',
    patient_phone_mismatch:'Số điện thoại không khớp với hồ sơ bệnh nhân đã chọn.',
  })[result.data?.intake_conflict];
  if (!res.ok) return report(intakeAccessMessage(res) || res.message);
  const {templates,screening,can_submit:canSubmit,visit_type_configured:visitConfigured=false} = res.data;
  if (!canSubmit) return report(intakeAccessMessage(res) || 'Chưa xác định được chi nhánh tiếp nhận. Hãy liên hệ cơ sở y tế để nhân viên tạo phiếu khám.', isPatient);
  if (!screening || (!isDoctor && !templates.length)) return report('Cơ sở y tế chưa cấu hình bộ câu hỏi tiếp nhận hoặc mẫu khám đang sử dụng.');
  const screeningSections = (screening.phan || []).map(section => ({...section,
    cau_hoi: section.cau_hoi.filter(q=>!visitConfigured || q.ma_code!==intakeVisitQuestionCode),
  })).filter(section=>section.cau_hoi.length);
  const requiredCount = screeningSections.reduce((sum, s) => sum + s.cau_hoi.filter(isRequired).length, 0);
  const choices = intakeTemplateChoices(templates,res.data.default_template_code);
  const option = t => `<option value="${escapeHtml(t.code)}"${t.code===choices.defaultCode?' selected':''}>${escapeHtml(choices.labels.get(t.code))}</option>`;
  let dirty = false;
  setDirtyGuard(() => dirty);
  let n = 0;
  const confirmStep = patient ? step(++n, 'Xác nhận bệnh nhân', 'Nhập đầy đủ số điện thoại của bệnh nhân để chắc chắn tạo phiếu đúng người.', `
      <div class="field ni-phone"><label for="native-patient-phone">Số điện thoại bệnh nhân <span class="req-mark" aria-hidden="true">*</span></label>
        <input id="native-patient-phone" type="tel" inputmode="tel" maxlength="10" autocomplete="off" placeholder="VD: 0912345678" required /></div>`) : '';
  const kindField = isDoctor ? `
      <fieldset class="ni-kinds">
        <legend id="native-record-type-label">Loại bệnh án do bác sĩ chọn</legend>
        <div id="native-record-type" role="radiogroup" aria-labelledby="native-record-type-label" aria-describedby="native-record-type-help">
          ${recordKinds.map(([value, label, note], i) => `<label class="ni-kind"><input type="radio" name="native-record-type" value="${value}" ${i === 0 ? 'checked' : ''} />
            <span><strong>${label}</strong><small>${note}</small></span></label>`).join('')}
        </div>
        <small id="native-record-type-help" class="field-help">Bác sĩ chọn loại bệnh án; chỉ loại Mạn tính có nhật ký UAS7 và theo dõi tổn thương.</small>
      </fieldset>` : '';
  const templateField = `
      <div id="native-template-field" class="field">
        <label for="native-intake-template">Mẫu khám</label>
        <select id="native-intake-template" required aria-describedby="native-template-status"><option value="">${templates.length?'Chọn mẫu khám':'Chưa có mẫu'}</option>
          ${choices.preferred.map(option).join('')}${choices.other.length?`<optgroup label="Mẫu khác của cơ sở">${choices.other.map(option).join('')}</optgroup>`:''}</select>
        <small id="native-template-status" class="field-help" role="status" aria-live="polite"></small>
        <button type="button" id="native-template-retry" class="btn btn-outline btn-sm" hidden>Thử tải lại câu hỏi</button>
      </div>`;
  const setupStep = step(++n, isDoctor ? 'Loại bệnh án và mẫu khám' : 'Mẫu khám',
    isDoctor ? 'Chọn cách lập bệnh án cho lượt khám này.' : 'Mẫu khám do cơ sở y tế cấu hình sẵn.',
    `<div class="ni-setup">${kindField}${templateField}${intakeVisitMarkup(visitConfigured,isDoctor)}
      ${!visitConfigured && !isDoctor ? '<small class="field-help" id="native-visit-type-unavailable">Phiếu này không có mục chọn loại lượt khám. Vui lòng báo nhân viên khi tiếp nhận.</small>' : ''}</div>`);
  const questionsStep = step(++n, 'Câu hỏi tiếp nhận', 'Thông tin ban đầu giúp bác sĩ nắm tình trạng trước khi khám.', `
      ${screeningSections.length > 1 ? `<nav class="ni-jump" aria-label="Phần trong phiếu tiếp nhận">${screeningSections.map((section, si) => `<button type="button" data-intake-jump="${si}">${si+1}. ${escapeHtml(section.tieu_de)}</button>`).join('')}</nav>` : ''}
      ${screeningSections.map((section, si) => `<fieldset class="ni-section" id="intake-section-${si}" tabindex="-1">
        <legend>${screeningSections.length > 1 ? `<span class="ni-section-no">Phần ${si + 1}</span>` : ''}${escapeHtml(section.tieu_de)}</legend>
        <div class="ni-questions">${section.cau_hoi.map((q, qi) =>
          `<fieldset class="ni-question${isWide(q) ? ' ni-wide' : ''}" data-question-key="${si}:${qi}"${isRequired(q) ? ' data-required' : ''}>
            <legend>${escapeHtml(q.noi_dung)}${isRequired(q) ? ' <span class="req-mark" aria-label="bắt buộc">*</span>' : ''}</legend>${answerControl(q)}</fieldset>`).join('')}</div>
      </fieldset>`).join('')}`, 'aria-labelledby="ni-questions-title"').replace('<h2>Câu hỏi tiếp nhận</h2>', '<h2 id="ni-questions-title">Câu hỏi tiếp nhận</h2>');
  const initials = (patientInfo?.name || '').trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase();
  root.innerHTML = `${back}
    <div class="ni-page">
    <header class="ni-head">
      <div><p class="ni-kicker">${isPatient ? 'Gửi phiếu khám' : 'Tạo phiếu khám'}</p><h1 class="page-title">Phiếu tiếp nhận khám</h1>
        <p class="ni-sub">${isPatient ? 'Trả lời vài câu hỏi ban đầu. Phiếu sẽ được gửi tới bác sĩ để tiếp nhận.' : 'Phiếu mới vào Hàng đợi khám ở trạng thái Chờ tiếp nhận, trừ khi bác sĩ tiếp nhận ngay.'}</p></div>
    </header>
    <form id="native-intake-form" class="ni-layout">
      <div class="ni-main">
        <div id="native-intake-error" class="inline-notice notice-danger" role="alert" hidden></div>
        <button type="button" id="native-intake-resume" class="btn btn-outline btn-sm" hidden>Mở hồ sơ đang khám</button>
        ${confirmStep}${setupStep}${questionsStep}
      </div>
      <aside class="ni-side" aria-label="Tóm tắt phiếu">
        <div class="ni-summary">
          ${patientInfo?.name ? `<div class="ni-patient"><span class="ni-avatar" aria-hidden="true">${escapeHtml(initials || '?')}</span>
            <div><strong>${escapeHtml(patientInfo.name)}</strong>${patientInfo.detail ? `<small>${escapeHtml(patientInfo.detail)}</small>` : ''}</div></div>` : ''}
          <dl class="ni-facts">
            ${isDoctor ? '<div><dt>Loại bệnh án</dt><dd id="ni-sum-kind">Theo mẫu khám</dd></div>' : ''}
            <div id="ni-sum-template-row"><dt>Mẫu khám</dt><dd id="ni-sum-template">—</dd></div>
            <div><dt>Câu bắt buộc</dt><dd><span id="ni-sum-progress">0/${requiredCount}</span>
              <span class="ni-progress" aria-hidden="true"><span id="ni-sum-bar"></span></span></dd></div>
          </dl>
          ${isDoctor ? `<label class="ni-accept" for="native-intake-accept">
              <input type="checkbox" id="native-intake-accept" role="switch" aria-describedby="native-intake-accept-help" />
              <span class="ni-switch" aria-hidden="true"></span><span class="ni-accept-text">Tiếp nhận và điền phần chuyên môn</span></label>
            <p id="native-intake-accept-help" class="ni-accept-help">Bỏ qua hàng đợi: tạo hồ sơ, nhận khám ngay và mở phần chuyên môn.</p>
            <div id="ni-classified-quick-choice" class="inline-notice notice-warn ni-quick-choice" hidden>
              <p role="status">Chưa thể tiếp nhận ngay bệnh án cấp tính hoặc mạn tính cùng mẫu khám. Hãy chọn cách tiếp tục; chưa có phiếu nào được gửi.</p>
              <div class="form-actions">
                <button type="button" id="ni-preserve-kind" class="btn btn-outline btn-sm">Giữ loại bệnh án, gửi vào hàng đợi</button>
                <button type="button" id="ni-preserve-template" class="btn btn-outline btn-sm">Giữ mẫu, chuyển sang Theo mẫu khám</button>
              </div>
            </div>` : ''}
          <button id="btn-native-intake-send" class="btn btn-primary ni-send" type="submit">Gửi phiếu tiếp nhận</button>
          <p id="ni-send-note" class="ni-send-note">Phiếu sẽ vào Hàng đợi khám ở trạng thái Chờ tiếp nhận.</p>
        </div>
      </aside>
      <details id="native-selected-template" class="ni-preview" hidden>
        <summary id="native-selected-title">Xem trước phiếu chuyên môn (chỉ xem)</summary>
        <p class="ni-preview-note">Đây là phần dành cho bác sĩ. ${isPatient ? 'Bạn' : 'Người tạo phiếu'} không cần điền các câu hỏi bên dưới để gửi phiếu tiếp nhận.</p>
        <div id="native-template-preview"></div>
      </details>
    </form>
    </div>`;
  focusHeadingOrMain();
  root.querySelector('#btn-native-intake-back').addEventListener('click', () => goBackToOrigin(origin));
  const form = root.querySelector('#native-intake-form');
  const visit = bindIntakeVisit(form,visitConfigured);
  form.querySelectorAll('[data-intake-jump]').forEach(button=>button.addEventListener('click',()=>{
    const section=form.querySelector(`#intake-section-${button.dataset.intakeJump}`);
    section?.scrollIntoView({block:'start'});
    section?.focus({preventScroll:true});
  }));
  const kindInputs = [...form.querySelectorAll('[name="native-record-type"]')];
  const recordKind = () => kindInputs.find((input) => input.checked)?.value;
  const template = form.querySelector('#native-intake-template');
  const selectedPanel = form.querySelector('#native-selected-template');
  const summary = form.querySelector('#native-selected-title');
  const status = form.querySelector('#native-template-status');
  const preview = form.querySelector('#native-template-preview');
  const retry = form.querySelector('#native-template-retry');
  const button = form.querySelector('#btn-native-intake-send');
  const error = form.querySelector('#native-intake-error');
  const sendNote = form.querySelector('#ni-send-note');
  const showExisting = (message, label, id, editOnOpen=false) => {
    error.textContent = message;
    error.hidden = false;
    error.scrollIntoView({block:'nearest'});
    if(!/^[1-9]\d*$/.test(String(id??'')))return;
    resume.textContent = label + ' ' + formatRecordCode(id);
    resume.hidden = false;
    resume.onclick=()=>openRecord(id,editOnOpen);
  };
  const quickAccept = form.querySelector('#native-intake-accept');
  const classifiedChoice = form.querySelector('#ni-classified-quick-choice');
  const preserveKind = form.querySelector('#ni-preserve-kind');
  const preserveTemplate = form.querySelector('#ni-preserve-template');
  const resume = form.querySelector('#native-intake-resume');
  const usesTemplate = () => !isDoctor || recordKind() === 'TUY_CHINH' || quickAccept?.checked;
  const classifiedQuickBlocked = () => isDoctor && Boolean(quickAccept?.checked) &&
    (recordKind() === 'CAP' || recordKind() === 'MAN');
  const openRecord = (id, editOnOpen) => navigate(`/records/${encodeURIComponent(id)}`,{
    replace:true,origin,extraState:editOnOpen ? {editEncounterOnOpen:String(id)} : null,
  });
  let loadId = 0, loaded = null, submitting = false, renderPreview = null;
  const syncSummary = () => {
    const kind = form.querySelector('#ni-sum-kind');
    if (kind) kind.textContent = kindLabel[recordKind()] || '—';
    form.querySelector('#ni-sum-template-row').hidden = !usesTemplate();
    form.querySelector('#ni-sum-template').textContent = template.value ? choices.labels.get(template.value) || template.value : 'Chưa chọn';
    const done = [...form.querySelectorAll('.ni-question[data-required]')].filter((group) =>
      [...group.querySelectorAll('input,select,textarea')].some((el) => (el.type === 'radio' || el.type === 'checkbox') ? el.checked : el.value.trim())).length;
    form.querySelector('#ni-sum-progress').textContent = `${done}/${requiredCount}`;
    form.querySelector('#ni-sum-bar').style.width = requiredCount ? `${Math.round(done / requiredCount * 100)}%` : '100%';
  };
  const syncSendButton = () => {
    const blocked = classifiedQuickBlocked();
    if (classifiedChoice) classifiedChoice.hidden = !blocked;
    button.disabled = submitting || blocked || (usesTemplate() && (!loaded || loaded.code !== template.value));
    button.textContent = submitting ? 'Đang gửi…' : quickAccept?.checked ? 'Tạo, tiếp nhận và điền phiếu' : 'Gửi phiếu tiếp nhận';
    sendNote.textContent = blocked ? 'Chọn giữ loại bệnh án hoặc giữ mẫu khám để tiếp tục.'
      : quickAccept?.checked ? 'Hồ sơ chuyển sang Đang khám và mở phần chuyên môn ngay.'
      : isDoctor && !usesTemplate() ? 'Giữ loại bệnh án đã chọn và gửi vào Hàng đợi khám; không gắn mẫu.'
      : isPatient ? 'Phiếu được gửi tới bác sĩ để tiếp nhận.' : 'Phiếu sẽ vào Hàng đợi khám ở trạng thái Chờ tiếp nhận.';
  };
  const loadTemplate = async () => {
    const current = ++loadId;
    const uses = usesTemplate(), code = template.value;
    loaded = null;
    template.required = uses;
    template.disabled = submitting || !uses;
    form.querySelector('#native-template-field').hidden = !uses;
    selectedPanel.hidden = !uses || !code;
    summary.textContent='Xem trước phiếu chuyên môn (chỉ xem)';
    renderPreview=null;
    preview.replaceChildren();
    status.textContent = uses && !code ? (templates.length?'Hãy chọn mẫu khám trước khi gửi phiếu.':'Chưa có mẫu khám đang sử dụng.') : '';
    retry.hidden = true;
    preview.removeAttribute('aria-busy');
    syncSendButton();
    syncSummary();
    if (!uses || !code) return;
    status.textContent = 'Đang tải câu hỏi của mẫu đã chọn…';
    preview.setAttribute('aria-busy','true');
    const query = new URLSearchParams({template_code:code});
    if (patient) query.set('patient_id',String(patient));
    let response;
    try {response = await apiRequest(`${path}?${query}`);} catch {}
    if (current !== loadId || !form.isConnected || !usesTemplate() || template.value !== code) return;
    preview.removeAttribute('aria-busy');
    const data = response?.data;
    const sections = response?.ok && data?.code === code && data.id != null &&
      Array.isArray(data.sections) ? data.sections.filter(s=>s.questions?.length) : [];
    if (!sections.length) {
      status.textContent = response?.ok ? 'Mẫu này chưa có câu hỏi có thể hiển thị.' : 'Không tải được câu hỏi của mẫu đã chọn.';
      retry.hidden = false;
      return;
    }
    loaded = data;
    const count = sections.reduce((sum,s)=>sum+s.questions.length,0);
    status.textContent = `Đã tải mẫu · ${count} câu hỏi chuyên môn do bác sĩ điền sau.`;
    summary.textContent=`Xem trước: ${choices.labels.get(code)} · ${count} câu hỏi (chỉ xem)`;
    renderPreview = () => {
      preview.innerHTML = sections.map((section,i) => `<details class="care-section"${i===0?' open':''}>
      <summary>${escapeHtml(section.title)} · ${section.questions.length} câu</summary>
      <ol>${section.questions.map(q=>`<li><strong>${escapeHtml(q.question_text)}</strong>
        ${[true,1,'1','true'].includes(q.is_required)?'<small> · Bắt buộc</small>':''}
        ${q.parent_question_id||q.visibility?'<small> · Theo câu trả lời trước</small>':''}
        ${q.unit?`<small> · ${escapeHtml(q.unit)}</small>`:''}
        ${q.options?.length?`<div class="muted">${q.options.map(o=>escapeHtml(o.option_text)).join(' · ')}</div>`:''}
      </li>`).join('')}</ol></details>`).join('');
      renderPreview=null;
    };
    if (selectedPanel.open) renderPreview();
    syncSendButton();
  };
  selectedPanel.addEventListener('toggle',()=>{if(selectedPanel.open) renderPreview?.();});
  const changeTemplate = () => {dirty = true; error.hidden = true; resume.hidden = true; void loadTemplate();};
  kindInputs.forEach((input) => input.addEventListener('change',changeTemplate));
  quickAccept?.addEventListener('change',changeTemplate);
  preserveKind?.addEventListener('click',()=>{
    // Explicit user choice: retain type, stop immediate acceptance. Do not
    // submit until the doctor reviews the now-visible pending action.
    quickAccept?.click();
    quickAccept?.focus();
  });
  preserveTemplate?.addEventListener('click',()=>{
    // Use the same selected template and keep the existing on/off choice.
    const custom = kindInputs.find(input=>input.value==='TUY_CHINH');
    custom?.click();
    custom?.focus();
  });
  template.addEventListener('change',changeTemplate);
  retry.addEventListener('click',()=>void loadTemplate());
  const phone = form.querySelector('#native-patient-phone');
  for (const [si, section] of screeningSections.entries()) {
    for (const [qi, question] of section.cau_hoi.entries()) {
      if (!isRequired(question)) continue;
      const group = form.querySelector(`[data-question-key="${si}:${qi}"]`);
      const text = group.querySelector('textarea');
      const boxes = [...group.querySelectorAll('input[type="checkbox"]')];
      const validate = () => {
        text?.setCustomValidity(text.value.trim() ? '' : 'Vui lòng điền câu trả lời.');
        boxes[0]?.setCustomValidity(boxes.some(choice=>choice.checked) ? '' : 'Vui lòng chọn ít nhất một phương án.');
      };
      group.addEventListener('input', validate);
      validate();
    }
  }
  form.addEventListener('input', (event) => {
    if (!event.target.closest?.('#native-selected-template')) dirty = true;
    syncSummary();
  });
  form.addEventListener('change', syncSummary);
  // Jump to the first unanswered required question instead of a bare browser bubble.
  form.addEventListener('invalid', (event) => {
    const group = event.target.closest('.ni-question,.field');
    group?.classList.add('ni-invalid');
  }, true);
  form.addEventListener('change', (event) => event.target.closest('.ni-question,.field')?.classList.remove('ni-invalid'));
  void loadTemplate();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || classifiedQuickBlocked() || (usesTemplate() && loaded?.code !== template.value)) return;
    const data = new FormData(form);
    const answers = {};
    for (const q of screeningSections.flatMap((s) => s.cau_hoi)) {
      const values = data.getAll(q.ma_code).filter((v) => v.trim());
      if (!values.length) continue;
      answers[q.ma_code] = q.loai === 'CHON_NHIEU' ? values : q.loai === 'SO' ? Number(values[0]) : q.loai === 'CO_KHONG' ? values[0] === 'true' : values[0].trim();
    }
    const acceptAndEdit = Boolean(quickAccept?.checked);
    const visitType = visit.value();
    const kind = recordKind();
    submitting = true;
    syncSendButton();
    template.disabled = true;
    kindInputs.forEach((input) => { input.disabled = true; });
    if (quickAccept) quickAccept.disabled = true;
    if (visit.select) visit.select.disabled = true;
    error.hidden = resume.hidden = true;
    let result;
    try {
      result = await apiRequest(path,{method:'POST',body:{
        ...(usesTemplate() ? {template_id:loaded.code,template_version:loaded.id} : {}),
        visit_type:visitType,record_type:kind,screening_version:screening.ma_mau,screening_answers:answers,
        ...(acceptAndEdit ? {accept_and_edit:true} : {}),
        ...(patient ? {patient_id:patient,patient_phone:phone.value.trim()} : {})}});
    } catch {result = {ok:false,message:'Không gửi được phiếu. Vui lòng thử lại.'};}
    submitting = false;
    if(!form.isConnected)return;
    template.disabled = !usesTemplate();
    kindInputs.forEach((input) => { input.disabled = false; });
    if (quickAccept) quickAccept.disabled = false;
    if (visit.select) visit.select.disabled = !visit.enabled();
    syncSendButton();
    if (!result.ok) {
      const {intake_conflict:conflict,existing_medical_record_id:existing,intake_issue:issue}=result.data??{};
      if(conflict==='pending_intake'){
        showExisting(
          isPatient
            ? 'Bạn đã có phiếu khám đang chờ tiếp nhận. Không cần gửi thêm phiếu mới.'
            : 'Bệnh nhân này đã có phiếu khám đang chờ tiếp nhận. Hãy mở phiếu hiện có hoặc kiểm tra Hàng đợi khám trước khi tạo phiếu mới.',
          'Mở phiếu chờ tiếp nhận',existing);
        return;
      }
      if(conflict==='active_match'){
        showExisting('Bạn đã có hồ sơ đang khám của bệnh nhân này cùng loại và mẫu. Không tạo thêm hồ sơ trùng.',
          'Mở hồ sơ đang khám',existing,true);
        return;
      }
      const messages = {
        template_changed:'Mẫu khám đã thay đổi. Hãy kiểm tra câu hỏi vừa tải lại rồi gửi lại phiếu.',
        screening_changed:'Bộ câu hỏi tiếp nhận đã thay đổi. Hãy tải lại trang để dùng bộ câu hỏi mới.',
        empty_clinical_template:'Mẫu khám này chưa có câu hỏi chuyên môn. Hãy chọn mẫu khác hoặc bỏ chọn tiếp nhận ngay.',
        too_many_answers:'Phiếu có quá nhiều câu trả lời. Hãy liên hệ quản trị để kiểm tra bộ câu hỏi tiếp nhận.',
        classified_quick_template_unsupported:'Chưa tạo phiếu. Để giữ loại bệnh án, hãy bỏ chọn tiếp nhận ngay và gửi vào hàng đợi; hoặc chuyển sang Theo mẫu khám để giữ mẫu và tiếp nhận ngay.',
        screening_answers_rejected:'Hệ thống chưa lưu được câu trả lời tiếp nhận. Hãy kiểm tra các lựa chọn hoặc tải lại phiếu nếu mẫu vừa thay đổi.',
        screening_required:'Hãy kiểm tra các câu hỏi tiếp nhận bắt buộc. Máy chủ chưa xác nhận bộ câu trả lời này đầy đủ.',
        record_configuration_rejected:'Không thể tạo bệnh án với loại hoặc mẫu đã chọn. Hãy kiểm tra lựa chọn hoặc liên hệ quản trị.',
        encounter_start_rejected:'Chưa thể mở phiên khám ngay và chưa tạo phiếu. Bạn có thể bỏ chọn “Tiếp nhận và điền phần chuyên môn” để gửi phiếu vào hàng đợi.',
      };
      if (conflict==='template_changed' && usesTemplate()) void loadTemplate();
      error.textContent = intakeAccessMessage(result) || messages[conflict] || messages[issue]
        || (result.data?.visit_type_unconfigured ? 'Câu hỏi loại lượt khám chưa được cấu hình. Hãy tải lại phiếu hoặc liên hệ cơ sở.'
          : String(result.code)==='1010' ? 'Không thể gửi phiếu mới. Hãy kiểm tra xem bệnh nhân đã có phiếu chờ tiếp nhận hoặc mẫu khám đã thay đổi chưa.'
          : String(result.code)==='1004' ? 'Hệ thống không chấp nhận thông tin tiếp nhận. Hãy kiểm tra câu trả lời và mẫu khám rồi thử lại.'
          : result.message);
      error.hidden = false;
      error.scrollIntoView({block:'nearest'});
      if(result.data?.intake_conflict==='patient_phone_mismatch')phone?.focus();
      return;
    }
    dirty = false;
    appState.drafts.intake = null;
    const editing=acceptAndEdit&&result.data.status==='in_progress';
    showToast(editing?'Đã tạo và tiếp nhận hồ sơ':'Đã gửi phiếu tiếp nhận', 'success');
    await openRecord(result.data.medical_record_id,editing);
  });
}
