const names = {
  KHAM_LAN_DAU: 'Khám lần đầu',
  DA_TUNG_KHAM: 'Đã từng khám',
  TAI_KHAM: 'Tái khám',
  LAN_DAU: 'Khám lần đầu',
  KHAM_DAU: 'Khám lần đầu',
};

export function explicitVisitTypeLabel(code) {
  return typeof code === 'string' && code.trim() ? (Object.hasOwn(names,code) ? names[code] : code) : '';
}

export const intakeVisitQuestionCode = 'LOAI_LUOT_KHAM';
const intakeVisitOptions = ['KHAM_LAN_DAU','DA_TUNG_KHAM'];
export function intakeVisitPreset() {
  return {
    question_id:intakeVisitQuestionCode,
    question_text:'Loại lượt khám',
    type_question:'radio',
    is_required:'1',
    options:intakeVisitOptions.map((code,index)=>({
      option_value:code,option_text:names[code],order:String(index+1)
    })),
  };
}

// This choice is persisted only when a native screening question is configured
// or when a doctor is explicitly creating the actual encounter.
export function intakeVisitMarkup(configured,doctor) {
  if (!configured && !doctor) {
    return '';
  }
  return `<div class="field" id="native-visit-type-field"${configured ? '' : ' hidden'}>
    <label for="native-visit-type">Loại lượt khám</label>
    <select id="native-visit-type"${configured ? ' required' : ' disabled'}>
      <option value="">Chọn loại lượt khám</option>
      ${intakeVisitOptions.map(code=>`<option value="${code}">${names[code]}</option>`).join('')}
    </select>
  </div>`;
}

export function bindIntakeVisit(form,configured) {
  const field = form.querySelector('#native-visit-type-field');
  const select = form.querySelector('#native-visit-type');
  const accept = form.querySelector('#native-intake-accept');
  const enabled = () => Boolean(configured || accept?.checked);
  const sync = () => {
    if (!select) return;
    select.required = enabled();
    select.disabled = !enabled();
    field.hidden = !enabled();
  };
  accept?.addEventListener('change',sync);
  sync();
  return {
    select,
    enabled,
    value:()=>enabled() ? select?.value : undefined,
  };
}
