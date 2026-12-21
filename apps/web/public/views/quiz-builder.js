import {escapeHtml as esc} from '../api.js';

export function quizAnswer(question) {
  const type=question.type_question;
  const options=type==='boolean' ? [{option_text:'Có'}, {option_text:'Không'}] : question.options || [];
  if(options.length){
    const mark=type==='checkbox' ? 'square' : 'circle';
    return `<ul class="quiz-answer-list">${options.slice(0,6).map(option=>`<li><span class="quiz-choice-mark" data-mark="${mark}" aria-hidden="true"></span>${esc(option.option_text)}</li>`).join('')}
      ${options.length>6 ? `<li class="quiz-answer-more">+ ${options.length-6} đáp án</li>` : ''}</ul>`;
  }
  const labels={text:'Câu trả lời bằng văn bản',number:'Câu trả lời bằng số',date:'Ngày / tháng / năm',radio:'Chưa có đáp án',checkbox:'Chưa có đáp án'};
  return `<p class="quiz-answer-placeholder">${labels[type] || 'Câu trả lời'}</p>`;
}

// Clinical studio keeps the existing MÃ: Nội dung contract for options.
export function bindQuizOptionRows(form) {
  const source=form.elements.namedItem('options');
  if(!source)return;
  const host=source.closest('[data-quiz-options]');
  const list=host.querySelector('ol'), add=host.querySelector('[data-quiz-add-option]');
  const items=source.value.split('\n').filter(Boolean).map((line,index)=>{
    const separator=line.indexOf(':');
    return {code:line.slice(0,separator).trim(),text:line.slice(separator+1).trim(),key:index,existing:true};
  });
  let sequence=items.length;
  function addRow() {
    let code;
    let next=1;
    do { code='LUA_CHON_'+next++; } while(items.some(item=>item.code===code));
    const item={code,text:'',key:sequence++,existing:false};
    items.push(item);
    return item.key;
  }
  if(!items.length){addRow();addRow();}
  function serialize() {
    source.value=items.filter(item=>item.text.trim() || item.existing).map(item=>`${item.code}: ${item.text}`).join('\n');
  }
  function render() {
    list.innerHTML=items.map((item,index)=>`<li class="qe-opt">
      <span class="qe-opt-mark" aria-hidden="true"></span>
      <input type="text" data-quiz-option-text="${item.key}" aria-label="Đáp án ${index+1}" maxlength="200" placeholder="Đáp án ${index+1}" value="${esc(item.text)}">
      <input type="text" class="qe-opt-code tw-mono" data-quiz-option-code="${item.key}" aria-label="Mã đáp án ${index+1}" maxlength="50" spellcheck="false" value="${esc(item.code)}">
      <button type="button" class="tw-icon-btn is-danger" data-quiz-remove-option="${item.key}" aria-label="Xóa đáp án ${index+1}" ${items.length===1?'disabled':''}>×</button>
    </li>`).join('');
    add.disabled=items.length>=50;
  }
  const focusRow=key=>list.querySelector(`[data-quiz-option-text="${key}"]`)?.focus();
  const notify=()=>source.dispatchEvent(new Event('input',{bubbles:true}));
  list.addEventListener('input',event=>{
    const field=event.target;
    const item=items.find(row=>row.key===Number(field.dataset.quizOptionText ?? field.dataset.quizOptionCode));
    if(!item)return;
    if(field.matches('[data-quiz-option-text]'))item.text=field.value;
    else {field.value=field.value.toUpperCase();item.code=field.value;}
    serialize();
    notify();
  });
  list.addEventListener('click',event=>{
    const remove=event.target.closest('[data-quiz-remove-option]');
    if(!remove || items.length<=1)return;
    const index=items.findIndex(item=>item.key===Number(remove.dataset.quizRemoveOption));
    items.splice(index,1);
    render();serialize();notify();
    focusRow(items[Math.min(index,items.length-1)].key);
  });
  add.onclick=()=>{
    if(items.length>=50)return;
    const key=addRow();
    render();focusRow(key);
  };
  list.addEventListener('keydown',event=>{
    if(event.key!=='Enter' || event.isComposing || !event.target.matches('[data-quiz-option-text]'))return;
    event.preventDefault();
    const index=items.findIndex(item=>item.key===Number(event.target.dataset.quizOptionText));
    if(items[index+1])focusRow(items[index+1].key);else add.click();
  });
  render();
}
