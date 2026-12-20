// The preview holds ephemeral answers only. It never posts a clinical form.
import {escapeHtml as esc} from '../api.js';
import {visibleEncounterQuestions} from './encounter-form.js';

export function previewVisible(questions, answers, native, matchesLegacy) {
  if (native) return new Set(visibleEncounterQuestions(questions, answers).map(q => q.question_id));
  // Legacy role scopes and rule format are different from the native document.
  const byId = new Map(questions.map(q => [q.question_id, q])), shown = new Map();
  function visible(id) {
    if (shown.has(id)) return shown.get(id);
    shown.set(id, false);
    const q = byId.get(id);
    if (!q) return false;
    const parent = q.parent_question_id;
    const show = !parent || (visible(parent) &&
      (!q.show_if_answer || (answers.get(parent) || []).some(v => matchesLegacy(q.show_if_answer, v))));
    shown.set(id, show);
    return show;
  }
  return new Set(questions.filter(q => visible(q.question_id)).map(q => q.question_id));
}

export function previewField(q, answers) {
  const key = esc(q.question_id), id = 'pv-' + key, values = answers.get(q.question_id) || [];
  const value = esc(values[0] ?? ''), type = q.type_question;
  const attrs = 'data-pv-q="' + key + '"';
  const options = Array.isArray(q.options) ? q.options : [];
  const label = esc(q.question_text) + (q.unit ? ' (' + esc(q.unit) + ')' : '') +
    ([true, 1, '1', 'true'].includes(q.is_required) ? ' <span class="cw-required">Bắt buộc</span>' : '');
  const help = q.help_text ? '<small class="field-help">' + esc(q.help_text) + '</small>' : '';
  if (type === 'checkbox' || type === 'radio') {
    return `<fieldset class="field pv-options"><legend class="field-label">${label}</legend>
      <div class="radio-group">${options.map((o, index) => `<label class="radio-pill">
        <input type="${type}" id="${id}-o-${index}" name="pv_${key}" ${attrs}
          value="${esc(o.option_value)}" ${values.includes(String(o.option_value)) ? 'checked' : ''}> ${esc(o.option_text)}</label>`).join('')}</div>
      ${help}</fieldset>`;
  }
  let input;
  if (type === 'boolean' || type === 'select') {
    const choices = type === 'boolean'
      ? [{option_value:'true',option_text:'Có'}, {option_value:'false',option_text:'Không'}] : options;
    input = `<select id="${id}" ${attrs}><option value="">Chọn câu trả lời</option>
      ${choices.map(o => `<option value="${esc(o.option_value)}" ${values.includes(String(o.option_value)) ? 'selected' : ''}>${esc(o.option_text)}</option>`).join('')}</select>`;
  } else if (type === 'date' || type === 'number') {
    const bounds = type === 'number' ? ' step="any"' +
      (q.min == null ? '' : ' min="'+esc(q.min)+'"') + (q.max == null ? '' : ' max="'+esc(q.max)+'"') : '';
    input = `<input id="${id}" ${attrs} type="${type}" value="${value}"${bounds}${type === 'number' ? ' placeholder="Nhập số"' : ''}>`;
  } else {
    input = `<textarea id="${id}" ${attrs} rows="2" placeholder="${esc(q.placeholder || 'Nhập thử câu trả lời…')}">${value}</textarea>`;
  }
  return `<div class="field"><label for="${id}">${label}</label>${input}${help}</div>`;
}

export function savePreviewInput(el, answers) {
  const key = el.dataset.pvQ;
  if (el.type === 'checkbox') {
    const selected = new Set(answers.get(key));
    if (el.checked) selected.add(el.value); else selected.delete(el.value);
    answers.set(key, [...selected]);
  } else {
    answers.set(key, el.value === '' ? [] : [el.value]);
  }
}

// The clinician's template and administrator's preview share one identity band.
// Names, codes, visibility and statuses always come from the loaded template.
export function templateBanner(kicker, name, meta, badge, state='') {
  return `<header class="tws-banner"><div class="tws-identity"><span class="tws-kicker">${esc(kicker)}</span>
    <h1 class="page-title">${esc(name)}</h1><p>${esc(meta)}</p></div>
    ${badge ? `<span class="tws-badge" data-status="${esc(state)}">${esc(badge)}</span>` : ''}</header>`;
}

// Move existing preview controls, never clone them: item IDs, keyboard focus,
// pagination and legacy role switching are still owned by the original view.
export function layoutTemplatePreview(root, tpl) {
  const header=root.querySelector(':scope > .page-header');
  const back=root.querySelector('#btn-back-edit')?.closest('.back-bar');
  if (!header || !back) return;
  const guide=header.querySelector('.page-subtitle');
  const role=header.querySelector('.page-actions');
  const badge=header.querySelector('.badge')?.textContent;
  if(guide){guide.classList.add('tws-guide');header.after(guide);}
  if(role){role.classList.add('tws-preview-role');header.after(role);}
  back.classList.add('tws-back');
  back.querySelector('.badge')?.remove();
  header.insertAdjacentHTML('beforebegin',templateBanner('Xem trước mẫu',tpl.name,tpl.code_template,badge));
  header.remove();
  const groups=[...root.querySelectorAll(':scope > .card')];
  if(!groups.length)return;
  const layout=document.createElement('div');
  layout.className='tws-sections tws-preview';
  groups[0].before(layout);
  for(const group of groups){
    group.classList.add('tws-card','tws-section');
    layout.append(group);
  }
}
