import {mountQuickInputs} from '../quick-inputs.js';
import {bindIntakeVisit,intakeVisitMarkup,intakeVisitQuestionCode} from './visit-type.js';
import {apiRequest, escapeHtml, renderSkeleton, showToast} from '../api.js';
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
  if (!res.ok) return report(res.message);
  const {templates,screening,can_submit:canSubmit,visit_type_configured:visitConfigured=false} = res.data;
  if (!canSubmit) return report('Chưa xác định được chi nhánh tiếp nhận. Hãy liên hệ cơ sở y tế để nhân viên tạo phiếu khám.');
  if (!screening || (!isDoctor && !templates.length)) return report('Cơ sở y tế chưa cấu hình bộ câu hỏi tiếp nhận hoặc mẫu khám đang sử dụng.');
  const screeningSections = (screening.phan || []).map(section => ({...section,
    cau_hoi: section.cau_hoi.filter(q=>!visitConfigured || q.ma_code!==intakeVisitQuestionCode),
  })).filter(section=>section.cau_hoi.length);
  let dirty = false;
  setDirtyGuard(() => dirty);
  root.innerHTML = `${back}<div class="page-header"><h1 class="page-title">Phiếu tiếp nhận khám</h1></div>
    <form id="native-intake-form" class="card form-stack compact-intake">
      <p>Bác sĩ sẽ xem các câu trả lời khi tiếp nhận phiếu.</p>
      <div id="native-intake-error" class="inline-notice notice-danger" role="alert" hidden></div>
      <button type="button" id="native-intake-resume" class="btn btn-outline btn-sm" hidden>Mở hồ sơ đang khám</button>
      <section class="care-panel" aria-labelledby="intake-check-title">
        <span class="care-kicker">Trước khi gửi</span><h2 id="intake-check-title">Danh sách cần điền</h2>
        <p id="intake-check-summary" aria-live="polite"></p><progress class="care-meter" id="intake-check-meter" aria-label="Tiến độ các mục bắt buộc" max="1" value="0"></progress>
        <details><summary class="care-checklink">Xem và chuyển tới từng mục</summary><ul id="intake-check-list" class="care-checklist"></ul></details>
      </section>
      <div class="care-intake-meta">
      ${intakeVisitMarkup(visitConfigured,isDoctor)}
      ${patient ? '<div class="field"><label for="native-patient-phone">Số điện thoại bệnh nhân</label><input id="native-patient-phone" type="tel" required /></div>' : ''}
      ${isDoctor ? '<div class="field"><label for="native-record-type">Loại bệnh án do bác sĩ chọn</label><select id="native-record-type" aria-describedby="native-record-type-help"><option value="TUY_CHINH">Theo mẫu khám</option><option value="CAP">Cấp tính</option><option value="MAN">Mạn tính</option></select><small class="muted" id="native-record-type-help">Loại được lưu khi gửi phiếu. Trong MayDay, chỉ loại Mạn tính mới có Nhật ký UAS7 và Theo dõi tổn thương. Chọn theo phân loại của bác sĩ.</small></div>' : ''}
      ${isDoctor ? `<div class="field"><label for="native-intake-accept"><input type="checkbox" id="native-intake-accept" aria-describedby="native-intake-accept-help" /> Tiếp nhận và điền phần chuyên môn</label>
      <small class="muted" id="native-intake-accept-help">Khi gửi, hồ sơ được giao cho bạn và mở ngay phiếu bệnh án để điền. Nếu không chọn, phiếu vào hàng đợi như bình thường.</small></div>` : ''}
      <div id="native-template-field" class="field">
      <label for="native-intake-template">Mẫu khám</label>
      <select id="native-intake-template" required>${templates.length ? templates.map((t) => `<option value="${escapeHtml(t.code)}">${escapeHtml(t.name)}</option>`).join('') : '<option value="">Chưa có mẫu</option>'}</select></div></div>
      <section id="native-selected-template" class="care-panel" aria-labelledby="native-selected-title">
        <h2 id="native-selected-title">Câu hỏi theo mẫu khám</h2>
        <p class="muted">Xem trước bộ câu hỏi của mẫu đã chọn. Bác sĩ điền bộ này sau khi tiếp nhận hồ sơ.</p>
        <p id="native-template-status" role="status" aria-live="polite"></p>
        <div id="native-template-preview"></div>
        <button type="button" id="native-template-retry" class="btn btn-outline btn-sm" hidden>Thử tải lại câu hỏi</button>
      </section>
      <h2 class="care-intake-screening-title">Câu hỏi tiếp nhận</h2>
      <p class="muted">Bộ câu hỏi chung được lưu riêng khi gửi phiếu.</p>
      <nav class="care-intake-jump" aria-label="Phần trong phiếu tiếp nhận">${screeningSections.map((section, si) => `<button type="button" class="btn btn-outline btn-sm" data-intake-jump="${si}">${si+1}. ${escapeHtml(section.tieu_de)}</button>`).join('')}</nav>
      ${screeningSections.map((section, si) => `<fieldset class="care-section" id="intake-section-${si}" tabindex="-1"><legend><span class="care-kicker">Phần ${si + 1}</span>${escapeHtml(section.tieu_de)}</legend><div class="care-input-grid">${section.cau_hoi.map((q, qi) =>
        `<fieldset class="field" data-question-key="${si}:${qi}"><legend>${escapeHtml(q.noi_dung)}${q.bat_buoc && !q.dieu_kien_hien_thi ? ' *' : ''}</legend>${input(q)}</fieldset>`) .join('')}</div></fieldset>`).join('')}
      <div class="form-actions"><button id="btn-native-intake-send" class="btn btn-primary" type="submit">Gửi phiếu tiếp nhận</button></div>
    </form>`;
  focusHeadingOrMain();
  root.querySelector('#btn-native-intake-back').addEventListener('click', () => goBackToOrigin(origin));
  const form = root.querySelector('#native-intake-form');
  const visit = bindIntakeVisit(form,visitConfigured);
  mountQuickInputs(form, '.care-input-grid select,.care-input-grid input[type=number],#native-intake-template,#native-record-type');
  form.querySelectorAll('[data-intake-jump]').forEach(button=>button.addEventListener('click',()=>{
    const section=form.querySelector(`#intake-section-${button.dataset.intakeJump}`);
    section?.scrollIntoView({block:'start'});
    section?.focus({preventScroll:true});
  }));
  const recordType = form.querySelector('#native-record-type');
  const template = form.querySelector('#native-intake-template');
  const selectedPanel = form.querySelector('#native-selected-template');
  const status = form.querySelector('#native-template-status');
  const preview = form.querySelector('#native-template-preview');
  const retry = form.querySelector('#native-template-retry');
  const button = form.querySelector('#btn-native-intake-send');
  const error = form.querySelector('#native-intake-error');
  const quickAccept = form.querySelector('#native-intake-accept');
  const resume = form.querySelector('#native-intake-resume');
  const usesTemplate = () => !recordType || recordType.value === 'TUY_CHINH' || quickAccept?.checked;
  const openRecord = (id, editOnOpen) => navigate(`/records/${encodeURIComponent(id)}`,{
    replace:true,origin,extraState:editOnOpen ? {editEncounterOnOpen:String(id)} : null,
  });
  let loadId = 0, loaded = null, submitting = false;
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
    selectedPanel.hidden = !uses;
    preview.replaceChildren();
    status.textContent = uses && !code ? 'Chưa có mẫu khám đang sử dụng.' : '';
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
    status.textContent = `${data.name} · ${count} câu hỏi`;
    preview.innerHTML = sections.map((section,i) => `<details class="care-section"${i===0?' open':''}>
      <summary>${escapeHtml(section.title)} · ${section.questions.length} câu</summary>
      <ol>${section.questions.map(q=>`<li><strong>${escapeHtml(q.question_text)}</strong>
        ${[true,1,'1','true'].includes(q.is_required)?'<small> · Bắt buộc</small>':''}
        ${q.parent_question_id||q.visibility?'<small> · Theo câu trả lời trước</small>':''}
        ${q.unit?`<small> · ${escapeHtml(q.unit)}</small>`:''}
        ${q.options?.length?`<div class="muted">${q.options.map(o=>escapeHtml(o.option_text)).join(' · ')}</div>`:''}
      </li>`).join('')}</ol></details>`).join('');
    syncSendButton();
  };
  const changeTemplate = () => {dirty = true; error.hidden = true; resume.hidden = true; void loadTemplate();};
  recordType?.addEventListener('change',changeTemplate);
  quickAccept?.addEventListener('change',changeTemplate);
  template.addEventListener('change',changeTemplate);
  retry.addEventListener('click',()=>void loadTemplate());
  const summary = form.querySelector('#intake-check-summary');
  const meter = form.querySelector('#intake-check-meter');
  const list = form.querySelector('#intake-check-list');
  const phone = form.querySelector('#native-patient-phone');
  const entries = [
    ...(phone ? [{label:'Số điện thoại bệnh nhân', fields:[phone]}] : []),
    {label:'Mẫu khám', fields:[template], enabled:() => template.required},
    ...(visit.select ? [{label:'Loại lượt khám',fields:[visit.select],enabled:visit.enabled}] : []),
    ...(screeningSections.flatMap((section, si) => section.cau_hoi.flatMap((q, qi) => {
      if (!q.bat_buoc || q.dieu_kien_hien_thi) return [];
      const group = form.querySelector(`[data-question-key="${si}:${qi}"]`);
      return [{label:q.noi_dung, fields:[...group.querySelectorAll('input, select, textarea')]}];
    }))),
  ];
  entries.forEach((e) => {
    const li=document.createElement('li'), button=document.createElement('button'), state=document.createElement('span');
    button.type='button'; button.className='care-checklink'; button.textContent=e.label;
    button.addEventListener('click',()=>e.fields[0]?.focus());
    state.className='care-check-state'; li.append(button,state); list.append(li);
    Object.assign(e,{li,state});
  });
  const updateChecklist = () => {
    let done=0, total=0;
    for (const e of entries) {
      const enabled=!e.enabled || e.enabled();
      e.li.hidden=!enabled;
      if (!enabled) continue;
      const first=e.fields[0], multi=first?.type==='checkbox';
      const filled=multi ? e.fields.some(f=>f.checked) : Boolean(first?.value.trim());
      if (first && first.tagName==='TEXTAREA') first.setCustomValidity(filled?'':'Vui lòng điền câu trả lời.');
      if (multi) first.setCustomValidity(filled?'':'Vui lòng chọn ít nhất một phương án.');
      const valid=filled && e.fields.every(f=>f.validity.valid);
      total++; if (valid) done++;
      e.state.dataset.done=String(valid); e.state.textContent=valid?'✓ Đã điền':filled?'Cần kiểm tra':'Cần điền';
    }
    const message = total ? `Đã điền ${done}/${total} mục bắt buộc không phụ thuộc câu trả lời.` : 'Không có mục bắt buộc cố định.';
    if(summary.textContent!==message) summary.textContent=message;
    meter.max=Math.max(1,total); meter.value=total?done:1;
  };
  form.addEventListener('input', () => {dirty = true; updateChecklist();});
  form.addEventListener('change', updateChecklist);
  void loadTemplate();
  updateChecklist();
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
        ...(patient ? {patient_id:patient,patient_phone:form.querySelector('#native-patient-phone').value.trim()} : {})}});
    } catch {result = {ok:false,message:'Không gửi được phiếu. Vui lòng thử lại.'};}
    submitting = false;
    if(!form.isConnected)return;
    template.disabled = !usesTemplate();
    if (recordType) recordType.disabled = false;
    if (quickAccept) quickAccept.disabled = false;
    if (visit.select) visit.select.disabled = !visit.enabled();
    syncSendButton();
    if (!result.ok) {
      if(result.data?.intake_conflict==='active_match' && result.data.existing_medical_record_id != null){
        error.textContent='Bạn đã có hồ sơ đang khám của bệnh nhân này cùng loại và mẫu. Không tạo thêm hồ sơ trùng.';
        error.hidden=resume.hidden=false;
        resume.onclick=()=>openRecord(result.data.existing_medical_record_id,true);
        return;
      }
      if (String(result.code) === '1010' && usesTemplate()) void loadTemplate();
      error.textContent = String(result.code) === '1010' ? 'Bệnh nhân đã có phiếu chờ tiếp nhận hoặc mẫu câu hỏi đã thay đổi. Vui lòng kiểm tra lại trước khi gửi.' : result.data?.visit_type_unconfigured ? 'Câu hỏi loại lượt khám chưa được cấu hình. Hãy tải lại phiếu hoặc liên hệ cơ sở.' : result.message;
      error.hidden = false;
      return;
    }
    dirty = false;
    appState.drafts.intake = null;
    const editing=acceptAndEdit&&result.data.status==='in_progress';
    showToast(editing?'Đã tạo và tiếp nhận hồ sơ':'Đã gửi phiếu tiếp nhận', 'success');
    await openRecord(result.data.medical_record_id,editing);
  });
}
