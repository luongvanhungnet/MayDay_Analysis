import { escapeHtml } from '../api.js';

function field(question, answer) {
  const id = `ea-${escapeHtml(question.question_id)}`;
  const value = escapeHtml(answer?.answer_text ?? '');
  const attributes = `id="${id}" data-encounter-input`;
  const required = [true, 1, '1', 'true'].includes(question.is_required);
  let control;

  switch (question.type_question) {
    case 'checkbox': {
      const selected = answer?.answer_value?.selected_values || [];
      control = `<div class="encounter-options">${question.options.map((option) => `
        <label><input type="checkbox" data-encounter-input value="${escapeHtml(option.option_value)}"
          ${selected.includes(option.option_value) ? 'checked' : ''}> ${escapeHtml(option.option_text)}</label>`).join('')}</div>`;
      break;
    }
    case 'radio':
      control = `<select ${attributes}><option value="">Chọn câu trả lời</option>
        ${question.options.map((option) => `<option value="${escapeHtml(option.option_value)}" data-option-id="${escapeHtml(option.id)}"
          ${Number(answer?.question_option_id) === Number(option.id) ? 'selected' : ''}>${escapeHtml(option.option_text)}</option>`).join('')}
      </select>`;
      break;
    case 'boolean':
      control = `<select ${attributes}><option value="">Chọn câu trả lời</option>
        <option value="true" ${value === 'true' ? 'selected' : ''}>Có</option>
        <option value="false" ${value === 'false' ? 'selected' : ''}>Không</option></select>`;
      break;
    case 'number':
      control = `<input ${attributes} type="number" step="any" value="${value}"
        ${question.min == null ? '' : `min="${escapeHtml(question.min)}"`}
        ${question.max == null ? '' : `max="${escapeHtml(question.max)}"`}>`;
      break;
    case 'date':
      control = `<input ${attributes} type="date" value="${value}">`;
      break;
    default:
      control = `<textarea ${attributes} rows="2" maxlength="2000"${required ? '' : ' data-empty-note placeholder="Không có"'}>${value}</textarea>`;
  }
  const label = escapeHtml(question.question_text)
    + (question.unit ? ` (${escapeHtml(question.unit)})` : '')
    + (required ? ' <span class="cw-required">Bắt buộc</span>' : '');
  const code = escapeHtml(question.question_id);
  return question.type_question === 'checkbox'
    ? `<fieldset id="${id}" class="encounter-field cw-field" data-required="${required}" data-encounter-q="${code}"><legend>${label}</legend>${control}</fieldset>`
    : `<div class="field cw-field" data-required="${required}" data-encounter-q="${code}"><label for="${id}">${label}</label>${control}</div>`;
}

export function renderEncounterSections(sections, saved) {
  return sections.filter((section) => section.questions.length).map((section, index) => `
    <details class="care-detail encounter-section" data-encounter-section ${index === 0 ? 'open' : ''}>
      <summary>${escapeHtml(section.title)}</summary>
      <div class="form-stack">${section.questions.map((question) => field(question, saved.get(question.question_id))).join('')}</div>
    </details>`).join('');
}

function selectedValues(row) {
  const inputs = [...row.querySelectorAll('[data-encounter-input]')];
  if (!inputs.length) return [];
  if (inputs[0].type === 'checkbox') return inputs.filter((input) => input.checked).map((input) => input.value);
  const value = inputs[0].value.trim();
  return value ? [value] : [];
}

export function visibleEncounterQuestions(questions, values) {
  const metadata = new Map(questions.map((question) => [question.question_id, question]));
  const visible = new Map();
  function isVisible(code) {
      if (visible.has(code)) return visible.get(code);
      visible.set(code, false);
      const question = metadata.get(code);
      if (!question) return false;
      const parent = question.parent_question_id;
      const conditions = question.visibility?.conditions
        ?? (parent ? [[parent, question.visibility?.gia_tri]] : []);
      const show = conditions.every(([key, allowed]) => isVisible(key)
        && values.get(key)?.some((value) => !allowed?.length || allowed.includes(value)));
      visible.set(code, show);
      return show;
  }
  return questions.filter((question) => isVisible(question.question_id));
}

export function bindEncounterForm(form, questions, saved) {
  const rows = new Map([...form.querySelectorAll('[data-encounter-q]')].map((row) => [row.dataset.encounterQ, row]));
  const metadata = new Map(questions.map((question) => [question.question_id, question]));

  function refresh() {
    const values = new Map([...rows].map(([code, row]) => [code, selectedValues(row)]));
    const visible = new Set(visibleEncounterQuestions(questions, values).map((question) => question.question_id));
    for (const [code, row] of rows) {
      row.hidden = !visible.has(code);
      row.querySelectorAll('[data-encounter-input]').forEach((input) => { input.disabled = row.hidden; });
    }
    for (const section of form.querySelectorAll('[data-encounter-section]')) {
      section.hidden = !section.querySelector('[data-encounter-q]:not([hidden])');
    }
  }

  form.addEventListener('input', refresh);
  // An invalid input may be inside a collapsed section.
  form.addEventListener('invalid', (event) => {
    const section = event.target.closest('[data-encounter-section]');
    if (section) section.open = true;
  }, true);
  refresh();

  return () => {
    const changes = [];
    for (const [code, row] of rows) {
      if (row.hidden) continue;
      const previous = saved.get(code);
      const values = selectedValues(row);
      if (!values.length) {
        if (previous) changes.push({ question_id: code, clear: true });
        continue;
      }
      if (metadata.get(code).type_question === 'checkbox') {
        const oldValues = previous?.answer_value?.selected_values || [];
        if (values.length !== oldValues.length || values.some((value) => !oldValues.includes(value))) {
          changes.push({ question_id: code, answer_value: { selected_values: values } });
        }
      } else if (metadata.get(code).type_question === 'radio') {
        const selected = row.querySelector('select').selectedOptions[0];
        if (selected.dataset.optionId !== String(previous?.question_option_id)) {
          changes.push({ question_id: code, question_option_id: selected.dataset.optionId });
        }
      } else if (values[0] !== previous?.answer_text) {
        changes.push({ question_id: code, answer_text: values[0] });
      }
    }
    return changes;
  };
}
