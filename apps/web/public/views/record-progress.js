// One denominator: clinical questions in the attached template that apply to this encounter.
// The answers feed also contains intake rows; its length is not the number of clinical fields.
import {visibleEncounterQuestions} from './encounter-form.js';
import {escapeHtml} from '../api.js';

const present = value => value != null && String(value).trim() !== '';

export function recordQuestionProgress(sections, answers, native) {
  const saved = new Map(answers.filter(a => !native || a.form_type === 'BENH_AN').map(a => [a.question_id, a]));
  const questions = sections.flatMap(s => s.questions || []);
  const values = new Map(questions.map(q => {
    const a = saved.get(q.question_id);
    const option = a?.question_option_id == null ? null : q.options?.find(o => String(o.id) === String(a.question_option_id));
    const selected = a?.answer_value?.selected_values ?? (!native ? a?.answer_value?.values : undefined);
    const value = option?.option_value ?? a?.answer_text;
    return [q.question_id, Array.isArray(selected) ? selected.filter(present).map(String) : present(value) ? [String(value)] : []];
  }));
  const applicable = native ? visibleEncounterQuestions(questions, values) : questions;
  const applicableCodes = new Set(applicable.map(q => q.question_id));
  const hasSaved = code => Boolean(values.get(code)?.length || saved.get(code)?.question_option_id != null);
  const groups = sections.map(s => {
    const items = (s.questions || []).filter(q => applicableCodes.has(q.question_id));
    return {title:s.title, items, missing:items.filter(q => !hasSaved(q.question_id)).length};
  }).filter(s => s.items.length);
  const hiddenQuestions = questions.filter(q => !applicableCodes.has(q.question_id));
  const byCode = new Map(questions.map(q=>[q.question_id,q]));
  const conditionalRows = hiddenQuestions.map(q=>{
    const parents=q.visibility?.conditions?.map(([code])=>code) ?? (q.parent_question_id ? [q.parent_question_id] : []);
    return {question:q.question_text || q.question_id, parents:parents.map(code=>byCode.get(code)?.question_text || code)};
  });
  const total = applicable.length;
  return {saved, hasSaved, groups, total, missing:groups.reduce((sum,s) => sum+s.missing,0), conditional:conditionalRows.length, conditionalRows};
}

export function renderRecordProgress(model, editable, canJump=()=>editable) {
  const {groups, total, missing, conditional, hasSaved} = model;
  if (!total && !conditional) return '';
  return `<section class="care-panel rec-questions" aria-label="Tiến độ bệnh án">
    <span class="care-kicker">Phiếu khám · Theo mẫu của hồ sơ</span><h2>Tiến độ bệnh án</h2>
    <p data-progress-count><strong>${total-missing}/${total} câu đã điền</strong> · Còn ${missing} câu chưa điền.</p>
    ${conditional ? `<p class="muted">${conditional} câu có điều kiện chưa áp dụng, không tính vào tiến độ.</p>` : ''}
    ${groups.length ? `<p>Mở từng phần để xem danh sách câu hỏi.${editable ? ' Chọn câu có liên kết để đến đúng ô trên phiếu khám.' : ''}</p>
    <div class="care-strip">
      ${missing ? `<button type="button" class="btn btn-outline btn-sm" data-question-view="missing" aria-pressed="false">Xem ${missing} câu chưa điền</button>` : ''}
      <button type="button" class="btn btn-outline btn-sm" data-question-view="all" aria-pressed="false">Hiện tất cả ${total} câu</button>
      <button type="button" class="btn btn-outline btn-sm" data-question-view="compact" hidden>Thu gọn</button>
    </div>` : ''}
    ${groups.map(({title,items,missing:blanks},index) => `<details class="care-detail" data-progress-section data-missing="${blanks}">
      <summary>Phần ${index+1}: ${escapeHtml(title)} <span class="care-chip">${items.length-blanks}/${items.length} đã điền</span></summary>
      <ul class="care-checklist">${items.map(q => {
        const text = escapeHtml(q.question_text || q.question_id), done = hasSaved(q.question_id);
        return `<li data-progress-row data-done="${done}">${canJump(q.question_id) ? `<button type="button" class="care-checklink" data-edit-question="${escapeHtml(q.question_id)}">${text}</button>` : `<span>${text}</span>`}
          <span class="care-check-state" data-done="${done}">${done?'✓ Đã lưu':'Chưa điền'}</span></li>`;
      }).join('')}</ul></details>`).join('')}
    ${conditional ? `<details class="care-detail"><summary>Vì sao ${conditional} câu chưa áp dụng?</summary>
      <p>Những câu này chỉ hiện khi câu trả lời trước đó thỏa điều kiện của mẫu. Không cần điền khi chưa áp dụng.</p>
      <ul>${model.conditionalRows.map(r=>`<li>${escapeHtml(r.question)}${r.parents.length ? ` · Phụ thuộc: ${escapeHtml(r.parents.join('; '))}` : ''}</li>`).join('')}</ul></details>` : ''}</section>`;
}

export function bindRecordProgress(panel, goToQuestion) {
  if (!panel) return;
  panel.addEventListener('click', event => {
    const jump = event.target.closest('[data-edit-question]');
    if (jump && panel.contains(jump)) {goToQuestion(jump.dataset.editQuestion);return;}
    const button = event.target.closest('[data-question-view]');
    if (!button || !panel.contains(button)) return;
    const mode = button.dataset.questionView;
    for (const section of panel.querySelectorAll('[data-progress-section]')) {
      section.hidden = mode === 'missing' && Number(section.dataset.missing) === 0;
      section.open = !section.hidden && mode !== 'compact';
      section.querySelectorAll('[data-progress-row]').forEach(row => {row.hidden = mode === 'missing' && row.dataset.done === 'true';});
    }
    if (mode === 'compact') panel.querySelectorAll('details[open]').forEach(details=>{details.open=false;});
    for (const b of panel.querySelectorAll('[data-question-view]')) {
      if(b.dataset.questionView==='compact') b.hidden=mode==='compact';
      else b.setAttribute('aria-pressed', String(b.dataset.questionView===mode));
    }
    if (mode === 'compact') panel.querySelector('[data-question-view]')?.focus({preventScroll:true});
  });
}
