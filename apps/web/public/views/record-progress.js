// Show clinical questions that apply to this encounter.
// Intake answers must not be mistaken for saved clinical answers.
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
  const groups = sections.map(s => ({
    title:s.title, items:(s.questions || []).filter(q => applicableCodes.has(q.question_id))
  })).filter(s => s.items.length);
  return {saved, hasSaved, groups};
}

export function renderRecordQuestions({groups}, canJump) {
  if (!groups.length) return '';
  return `<section class="care-panel rec-questions" aria-label="Câu hỏi bệnh án">
    <h2>Câu hỏi bệnh án</h2>
    ${groups.map(({title,items},index) => `<section class="rec-question-group">
      <h3>${escapeHtml(title || 'Phần '+(index+1))}</h3>
      <ul class="care-checklist">${items.map(q => {
        const text = escapeHtml(q.question_text || q.question_id);
        return `<li data-record-question>${canJump(q.question_id) ? `<button type="button" class="care-checklink" data-edit-question="${escapeHtml(q.question_id)}">${text}</button>` : `<span>${text}</span>`}</li>`;
      }).join('')}</ul></section>`).join('')}
    </section>`;
}

export function bindRecordQuestions(panel, goToQuestion) {
  panel?.addEventListener('click', event => {
    const jump = event.target.closest('[data-edit-question]');
    if (jump && panel.contains(jump)) goToQuestion(jump.dataset.editQuestion);
  });
}
