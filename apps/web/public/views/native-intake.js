import {intakeTemplateChoices} from './intake-template-label.js';
import {mountQuickInputs} from '../quick-inputs.js';
import {bindIntakeVisit,intakeVisitMarkup,intakeVisitQuestionCode} from './visit-type.js';
import {apiRequest, escapeHtml, formatRecordCode, renderSkeleton, showToast} from '../api.js';
import {appState, clearDirtyGuard, focusHeadingOrMain, getCurrentOrigin, goBackToOrigin, navigate, setDirtyGuard} from '../router.js';

function input(question) {
  const options = question.lua_chon || [];
  const name = escapeHtml(question.ma_code);
  const label = `aria-label="${escapeHtml(question.noi_dung)}"`;
  const required = question.bat_buoc && !question.dieu_kien_hien_thi ? 'required' : '';
  if (question.loai === 'CHON_NHIEU') {
    return options.map((option) => `<label><input type="checkbox" name="${name}" value="${escapeHtml(option.ma_code)}" /> ${escapeHtml(option.noi_dung)}</label>`).join('');
  }
  if (question.loai === 'CHON_MOT' || question.loai === 'CO_KHONG') {
    const choices = question.loai === 'CO_KHONG' ? [{ma_code:'true',noi_dung:'Có'},{ma_code:'false',noi_dung:'Không'}] : options;
    return `<select ${label} name="${name}" ${required}><option value="">Chọn câu trả lời</option>${choices.map((option) => `<option value="${escapeHtml(option.ma_code)}">${escapeHtml(option.noi_dung)}</option>`).join('')}</select>`;
  }
  if (question.loai === 'SO') {
    const bounds = [question.nho_nhat == null ? '' : `min="${escapeHtml(question.nho_nhat)}"`, question.lon_nhat == null ? '' : `max="${escapeHtml(question.lon_nhat)}"`].join(' ');
    return `<input ${label} type="number" step="any" name="${name}" ${bounds} ${required} />`;
  }
  if (question.loai === 'NGAY') return `<input ${label} type="date" name="${name}" ${required} />`;
  return `<textarea ${label} name="${name}" maxlength="2000" ${required}></textarea>`;
}

export async function renderNativeIntake(root) {
  const isPatient = appState.user.role === 'patient';
  const isDoctor = appState.user.role === 'doctor';
  const patient = isPatient ? null : appState.drafts.intake?.forPatientId;
  const origin = getCurrentOrigin() || (isPatient ? {path:'/patient/records',label:'Về hồ sơ của tôi'} : {path:'/staff/queue',label:'Về hàng đợi'});
  const back = `<div class="back-bar"><button type="button" id="btn-native-intake-back" class="btn btn-outline btn-sm">← ${escapeHtml(origin.label)}</button></div>`;
  const report = (message) => {
    root.innerHTML = `${back}<div class="inline-notice notice-warn" role="alert">${escapeHtml(message)}</div>`;
    root.querySelector('#btn-native-intake-back').addEventListener('click', () => goBackToOrigin(origin));
  };
  clearDirtyGuard();
  if (!isPatient && !patient) return report('Chọn bệnh nhân trước khi tạo phiếu khám.');
  root.innerHTML = renderSkeleton('Đang tải phiếu tiếp nhận...');
  const path = '/api/medical_records/intake';
  const res = await apiRequest(patient ? `${path}?patient_id=${encodeURIComponent(patient)}` : path);
  const intakeAccessMessage = result => ({
    staff_branch_required:'Tài khoản nhân viên chưa được phân công chi nhánh để tạo bệnh án.',
    patient_outside_branch:'Bệnh nhân nằm ngoài phạm vi tiếp nhận của chi nhánh này.',
    patient_phone_mismatch:'Số điện thoại không khớp với hồ sơ bệnh nhân đã chọn.',
  })[result.data?.intake_conflict];
  if (!res.ok) return report(intakeAccessMessage(res) || res.message);
  const {templates,screening,can_submit:canSubmit,visit_type_configured:visitConfigured=false} = res.data;
  if (!canSubmit) return report('Chưa xác định được chi nhánh tiếp nhận. Hãy liên hệ cơ sở y tế để nhân viên tạo phiếu khám.');
  if (!screening || (!isDoctor && !templates.length)) return report('Cơ sở y tế chưa cấu hình bộ câu hỏi tiếp nhận hoặc mẫu khám đang sử dụng.');
  const screeningSections = (screening.phan || []).map(section => ({...section,
    cau_hoi: section.cau_hoi.filter(q=>!visitConfigured || q.ma_code!==intakeVisitQuestionCode),
  })).filter(section=>section.cau_hoi.length);
  const choices = intakeTemplateChoices(templates,res.data.default_template_code);
  const option = t => `<option value="${escapeHtml(t.code)}"${t.code===choices.defaultCode?' selected':''}>${escapeHtml(choices.labels.get(t.code))}</option>`;
  let dirty = false;
  setDirtyGuard(() => dirty);
  root.innerHTML = `${back}<div class="page-header"><h1 class="page-title">Phiếu tiếp nhận khám</h1></div>
    <form id="native-intake-form" class="card form-stack compact-intake">
      <div id="native-intake-error" class="inline-notice notice-danger" role="alert" hidden></div>
      <button type="button" id="native-intake-resume" class="btn btn-outline btn-sm" hidden>Mở hồ sơ đang khám</button>
      <div class="care-intake-meta">
      ${intakeVisitMarkup(visitConfigured,isDoctor)}
      ${patient ? '<div class="field"><label for="native-patient-phone">Số điện thoại bệnh nhân</label><input id="native-patient-phone" type="tel" autocomplete="off" required /></div>' : ''}
      ${isDoctor ? '<div class="field"><label for="native-record-type">Loại bệnh án do bác sĩ chọn</label><select id="native-record-type" aria-describedby="native-record-type-help"><option value="TUY_CHINH">Theo mẫu khám</option><option value="CAP">Cấp tính</option><option value="MAN">Mạn tính</option></select><small id="native-record-type-help">Bác sĩ chọn loại bệnh án; chỉ loại Mạn tính có nhật ký UAS7 và theo dõi tổn thương.</small></div>' : ''}
      ${isDoctor ? `<div class="field"><label for="native-intake-accept"><input type="checkbox" id="native-intake-accept" /> Tiếp nhận và điền phần chuyên môn</label></div>` : ''}
      <div id="native-template-field" class="field">
      <label for="native-intake-template">Mẫu khám</label>
      <select id="native-intake-template" required aria-describedby="native-template-status"><option value="">${templates.length?'Chọn mẫu khám':'Chưa có mẫu'}</option>
        ${choices.preferred.map(option).join('')}${choices.other.length?`<optgroup label="Mẫu khác của cơ sở">${choices.other.map(option).join('')}</optgroup>`:''}</select>
        <small id="native-template-status" role="status" aria-live="polite"></small>
        <button type="button" id="native-template-retry" class="btn btn-outline btn-sm" hidden>Thử tải lại câu hỏi</button>
      </div></div>
      <h2 class="care-intake-screening-title">Câu hỏi tiếp nhận</h2>
      <nav class="care-intake-jump" aria-label="Phần trong phiếu tiếp nhận">${screeningSections.map((section, si) => `<button type="button" class="btn btn-outline btn-sm" data-intake-jump="${si}">${si+1}. ${escapeHtml(section.tieu_de)}</button>`).join('')}</nav>
      ${screeningSections.map((section, si) => `<fieldset class="care-section" id="intake-section-${si}" tabindex="-1"><legend><span class="care-kicker">Phần ${si + 1}</span>${escapeHtml(section.tieu_de)}</legend><div class="care-input-grid">${section.cau_hoi.map((q, qi) =>
        `<fieldset class="field" data-question-key="${si}:${qi}"><legend>${escapeHtml(q.noi_dung)}${q.bat_buoc && !q.dieu_kien_hien_thi ? ' *' : ''}</legend>${input(q)}</fieldset>`) .join('')}</div></fieldset>`).join('')}
      <div class="form-actions"><button id="btn-native-intake-send" class="btn btn-primary" type="submit">Gửi phiếu tiếp nhận</button></div>
      <details id="native-selected-template" class="care-section" hidden>
        <summary id="native-selected-title">Xem trước phiếu chuyên môn (chỉ xem)</summary>
        <p>Đây là phần dành cho bác sĩ. Bạn không cần điền các câu hỏi bên dưới để gửi phiếu tiếp nhận.</p>
        <div id="native-template-preview"></div>
      </details>
    </form>`;
  focusHeadingOrMain();
  root.querySelector('#btn-native-intake-back').addEventListener('click', () => goBackToOrigin(origin));
  const form = root.querySelector('#native-intake-form');
  const visit = bindIntakeVisit(form,visitConfigured);
  mountQuickInputs(form, '.care-input-grid select,.care-input-grid input[type=number],#native-record-type');
  form.querySelectorAll('[data-intake-jump]').forEach(button=>button.addEventListener('click',()=>{
    const section=form.querySelector(`#intake-section-${button.dataset.intakeJump}`);
    section?.scrollIntoView({block:'start'});
    section?.focus({preventScroll:true});
  }));
  const recordType = form.querySelector('#native-record-type');
  const template = form.querySelector('#native-intake-template');
  const selectedPanel = form.querySelector('#native-selected-template');
  const summary = form.querySelector('#native-selected-title');
  const status = form.querySelector('#native-template-status');
  const preview = form.querySelector('#native-template-preview');
  const retry = form.querySelector('#native-template-retry');
  const button = form.querySelector('#btn-native-intake-send');
  const error = form.querySelector('#native-intake-error');
  const showExisting = (message, label, id, editOnOpen=false) => {
    error.textContent = message;
    error.hidden = false;
    if(!/^[1-9]\d*$/.test(String(id??'')))return;
    resume.textContent = label + ' ' + formatRecordCode(id);
    resume.hidden = false;
    resume.onclick=()=>openRecord(id,editOnOpen);
  };
  const quickAccept = form.querySelector('#native-intake-accept');
  const resume = form.querySelector('#native-intake-resume');
  const usesTemplate = () => !recordType || recordType.value === 'TUY_CHINH' || quickAccept?.checked;
  const openRecord = (id, editOnOpen) => navigate(`/records/${encodeURIComponent(id)}`,{
    replace:true,origin,extraState:editOnOpen ? {editEncounterOnOpen:String(id)} : null,
  });
  let loadId = 0, loaded = null, submitting = false, renderPreview = null;
  const syncSendButton = () => {
    button.disabled = submitting || (usesTemplate() && (!loaded || loaded.code !== template.value));
    button.textContent = quickAccept?.checked ? 'Tạo, tiếp nhận và điền phiếu' : 'Gửi phiếu tiếp nhận';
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
    status.textContent = 'Đã tải mẫu. Bạn chỉ cần điền phần tiếp nhận bên dưới.';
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
  recordType?.addEventListener('change',changeTemplate);
  quickAccept?.addEventListener('change',changeTemplate);
  template.addEventListener('change',changeTemplate);
  retry.addEventListener('click',()=>void loadTemplate());
  const phone = form.querySelector('#native-patient-phone');
  for (const [si, section] of screeningSections.entries()) {
    for (const [qi, question] of section.cau_hoi.entries()) {
      if (!question.bat_buoc || question.dieu_kien_hien_thi) continue;
      const group = form.querySelector(`[data-question-key="${si}:${qi}"]`);
      const text = group.querySelector('textarea');
      const choices = [...group.querySelectorAll('input[type="checkbox"]')];
      const validate = () => {
        text?.setCustomValidity(text.value.trim() ? '' : 'Vui lòng điền câu trả lời.');
        choices[0]?.setCustomValidity(choices.some(choice=>choice.checked) ? '' : 'Vui lòng chọn ít nhất một phương án.');
      };
      group.addEventListener('input', validate);
      validate();
    }
  }
  form.addEventListener('input', () => {dirty = true;});
  void loadTemplate();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || (usesTemplate() && loaded?.code !== template.value)) return;
    const data = new FormData(form);
    const answers = {};
    for (const q of screeningSections.flatMap((s) => s.cau_hoi)) {
      const values = data.getAll(q.ma_code).filter((v) => v.trim());
      if (!values.length) continue;
      answers[q.ma_code] = q.loai === 'CHON_NHIEU' ? values : q.loai === 'SO' ? Number(values[0]) : q.loai === 'CO_KHONG' ? values[0] === 'true' : values[0].trim();
    }
    const acceptAndEdit = Boolean(quickAccept?.checked);
    const visitType = visit.value();
    submitting = true;
    syncSendButton();
    template.disabled = true;
    if (recordType) recordType.disabled = true;
    if (quickAccept) quickAccept.disabled = true;
    if (visit.select) visit.select.disabled = true;
    error.hidden = resume.hidden = true;
    let result;
    try {
      result = await apiRequest(path,{method:'POST',body:{
        ...(usesTemplate() ? {template_id:loaded.code,template_version:loaded.id} : {}),
        visit_type:visitType,record_type:recordType?.value,screening_version:screening.ma_mau,screening_answers:answers,
        ...(acceptAndEdit ? {accept_and_edit:true} : {}),
        ...(patient ? {patient_id:patient,patient_phone:phone.value.trim()} : {})}});
    } catch {result = {ok:false,message:'Không gửi được phiếu. Vui lòng thử lại.'};}
    submitting = false;
    if(!form.isConnected)return;
    template.disabled = !usesTemplate();
    if (recordType) recordType.disabled = false;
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
