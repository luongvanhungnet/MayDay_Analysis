import {mountQuickInputs} from '../quick-inputs.js';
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
  const {templates,screening,can_submit:canSubmit} = res.data;
  if (!canSubmit) return report('Chưa xác định được chi nhánh tiếp nhận. Hãy liên hệ cơ sở y tế để nhân viên tạo phiếu khám.');
  if (!screening || (!isDoctor && !templates.length)) return report('Cơ sở y tế chưa cấu hình bộ câu hỏi tiếp nhận hoặc mẫu khám đang sử dụng.');
  let dirty = false;
  setDirtyGuard(() => dirty);
  root.innerHTML = `${back}<div class="page-header"><h1 class="page-title">Phiếu tiếp nhận khám</h1></div>
    <form id="native-intake-form" class="card form-stack compact-intake">
      <p>Bác sĩ sẽ xem các câu trả lời khi tiếp nhận phiếu.</p>
      <div id="native-intake-error" class="inline-notice notice-danger" role="alert" hidden></div>
      <section class="care-panel" aria-labelledby="intake-check-title">
        <span class="care-kicker">Trước khi gửi</span><h2 id="intake-check-title">Danh sách cần điền</h2>
        <p id="intake-check-summary" aria-live="polite"></p><progress class="care-meter" id="intake-check-meter" aria-label="Tiến độ các mục bắt buộc" max="1" value="0"></progress>
        <details><summary class="care-checklink">Xem và chuyển tới từng mục</summary><ul id="intake-check-list" class="care-checklist"></ul></details>
      </section>
      <div class="care-intake-meta">
      ${patient ? '<div class="field"><label for="native-patient-phone">Số điện thoại bệnh nhân</label><input id="native-patient-phone" type="tel" required /></div>' : ''}
      ${isDoctor ? '<div class="field"><label for="native-record-type">Loại bệnh án do bác sĩ chọn</label><select id="native-record-type" aria-describedby="native-record-type-help"><option value="TUY_CHINH">Theo mẫu khám</option><option value="CAP">Cấp tính</option><option value="MAN">Mạn tính</option></select><small class="muted" id="native-record-type-help">Loại được lưu khi gửi phiếu. Trong MayDay, chỉ loại Mạn tính mới có Nhật ký UAS7 và Theo dõi tổn thương. Chọn theo phân loại của bác sĩ.</small></div>' : ''}
      <div id="native-template-field" class="field">
      <label for="native-intake-template">Mẫu khám</label>
      <select id="native-intake-template" required>${templates.length ? templates.map((t) => `<option value="${escapeHtml(t.code)}">${escapeHtml(t.name)}</option>`).join('') : '<option value="">Chưa có mẫu</option>'}</select></div></div>
      <nav class="care-intake-jump" aria-label="Phần trong phiếu tiếp nhận">${(screening.phan||[]).map((section, si) => `<button type="button" class="btn btn-outline btn-sm" data-intake-jump="${si}">${si+1}. ${escapeHtml(section.tieu_de)}</button>`).join('')}</nav>
      ${(screening.phan||[]).map((section, si) => `<fieldset class="care-section" id="intake-section-${si}" tabindex="-1"><legend><span class="care-kicker">Phần ${si + 1}</span>${escapeHtml(section.tieu_de)}</legend><div class="care-input-grid">${section.cau_hoi.map((q, qi) =>
        `<fieldset class="field" data-question-key="${si}:${qi}"><legend>${escapeHtml(q.noi_dung)}${q.bat_buoc && !q.dieu_kien_hien_thi ? ' *' : ''}</legend>${input(q)}</fieldset>`) .join('')}</div></fieldset>`).join('')}
      <div class="form-actions"><button id="btn-native-intake-send" class="btn btn-primary" type="submit">Gửi phiếu tiếp nhận</button></div>
    </form>`;
  focusHeadingOrMain();
  root.querySelector('#btn-native-intake-back').addEventListener('click', () => goBackToOrigin(origin));
  const form = root.querySelector('#native-intake-form');
  mountQuickInputs(form, '.care-input-grid select,.care-input-grid input[type=number],#native-intake-template,#native-record-type');
  form.querySelectorAll('[data-intake-jump]').forEach(button=>button.addEventListener('click',()=>{
    const section=form.querySelector(`#intake-section-${button.dataset.intakeJump}`);
    section?.scrollIntoView({block:'start'});
    section?.focus({preventScroll:true});
  }));
  const recordType = form.querySelector('#native-record-type');
  const template = form.querySelector('#native-intake-template');
  recordType?.addEventListener('change', () => {
    template.required = recordType.value === 'TUY_CHINH';
    form.querySelector('#native-template-field').hidden = !template.required;
  });
  const summary = form.querySelector('#intake-check-summary');
  const meter = form.querySelector('#intake-check-meter');
  const list = form.querySelector('#intake-check-list');
  const phone = form.querySelector('#native-patient-phone');
  const entries = [
    ...(phone ? [{label:'Số điện thoại bệnh nhân', fields:[phone]}] : []),
    {label:'Mẫu khám', fields:[template], enabled:() => template.required},
    ...((screening.phan || []).flatMap((section, si) => section.cau_hoi.flatMap((q, qi) => {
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
  updateChecklist();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('#btn-native-intake-send');
    const error = form.querySelector('#native-intake-error');
    const data = new FormData(form);
    const answers = {};
    for (const q of screening.phan.flatMap((s) => s.cau_hoi)) {
      const values = data.getAll(q.ma_code).filter((v) => v.trim());
      if (!values.length) continue;
      answers[q.ma_code] = q.loai === 'CHON_NHIEU' ? values : q.loai === 'SO' ? Number(values[0]) : q.loai === 'CO_KHONG' ? values[0] === 'true' : values[0].trim();
    }
    button.disabled = true;
    error.hidden = true;
    const result = await apiRequest(path,{method:'POST',body:{template_id:template.value,record_type:recordType?.value,
      screening_version:screening.ma_mau,screening_answers:answers,
      ...(patient ? {patient_id:patient,patient_phone:form.querySelector('#native-patient-phone').value.trim()} : {})}});
    button.disabled = false;
    if (!result.ok) {
      error.textContent = result.code === 1010 ? 'Bệnh nhân đã có phiếu chờ tiếp nhận hoặc bộ câu hỏi đã thay đổi. Vui lòng kiểm tra lại trước khi gửi.' : result.message;
      error.hidden = false;
      return;
    }
    dirty = false;
    appState.drafts.intake = null;
    showToast('Đã gửi phiếu tiếp nhận', 'success');
    await navigate(`/records/${encodeURIComponent(result.data.medical_record_id)}`,{replace:true,origin});
  });
}
