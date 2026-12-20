import assert from 'node:assert/strict';
import test from 'node:test';
import {recordQuestionProgress, renderRecordQuestions} from '../public/views/record-progress.js';

const q = (question_id, extra={}) => ({question_id, question_text:question_id, ...extra});
const section = questions => ({title:'Phần',questions});
const answer = (question_id, extra={}) => ({question_id,form_type:'BENH_AN',...extra});

test('does not confuse four intake answers with 51 unfilled independent clinical questions',()=>{
  const questions=Array.from({length:51},(_,i)=>q('Q'+i));
  const answers=questions.slice(0,4).map(x=>({...answer(x.question_id,{answer_text:'Có'}),form_type:'PHAN_LOAI'}));
  const model=recordQuestionProgress([section(questions)],answers,true);
  assert.equal(model.saved.size,0);
  assert.equal(model.hasSaved('Q0'),false);
  assert.equal(model.groups[0].items.length,51);
});

test('uses editor visibility across sections, honors boolean false/zero and choice codes, skips whitespace and inactive saved fields',()=>{
  const sections=[section([q('FLAG'),q('ZERO'),q('PICK',{options:[{id:7,option_value:'YES'}]}),q('CHECK')]),
    section([q('CHILD',{parent_question_id:'PICK',visibility:{gia_tri:['YES']}}),q('OFF',{parent_question_id:'FLAG',visibility:{gia_tri:['true']}}),q('EMPTY')])];
  const answers=[answer('FLAG',{answer_text:false}),answer('ZERO',{answer_text:0}),answer('PICK',{question_option_id:'7'}),answer('CHECK',{answer_value:{selected_values:['A']}}),answer('OFF',{answer_text:'archived'}),answer('EMPTY',{answer_text:'  '})];
  const m=recordQuestionProgress(sections,answers,true);
  assert.equal(m.groups[0].items.length,4);
  assert.deepEqual(m.groups[1].items.map(item=>item.question_id),['CHILD','EMPTY']);
  assert.equal(m.hasSaved('FLAG'),true);assert.equal(m.hasSaved('ZERO'),true);
  assert.equal(m.hasSaved('PICK'),true);assert.equal(m.hasSaved('CHECK'),true);
  assert.equal(m.hasSaved('EMPTY'),false);
  assert.equal(renderRecordQuestions(m,()=>false).includes('data-edit-question'),false);
});

test('legacy forms can show existing and missing fields without inventing entries on empty templates',()=>{
  const s=section([q('A'),q('B')]);const m=recordQuestionProgress([s],[{question_id:'A',answer_text:'x'}],false);
  assert.equal(m.groups[0].items.length,2);assert.equal(m.hasSaved('A'),true);assert.equal(m.hasSaved('B'),false);
  assert.equal(renderRecordQuestions(recordQuestionProgress([],[],true),()=>true),'');
});

test('when four fields apply, rendered questions omit 51 hidden conditional questions',()=>{
  const roots=['A','B','C','D'].map(id=>q(id));
  const children=Array.from({length:51},(_,i)=>q('C'+i,{parent_question_id:'A',visibility:{gia_tri:['true']}}));
  const m=recordQuestionProgress([section(roots),section(children)],[],true);
  assert.equal(m.groups.length,1);
  assert.deepEqual(m.groups[0].items.map(item=>item.question_id),['A','B','C','D']);
  const html=renderRecordQuestions(m,()=>true);
  assert.match(html,/Câu hỏi bệnh án/);
  assert.match(html,/data-edit-question="A"/);
  assert.doesNotMatch(html,/data-edit-question="C0"/);
  assert.doesNotMatch(html,/chưa áp dụng|Phụ thuộc:|Có điều kiện|câu đã điền|Chưa điền/i);
});
