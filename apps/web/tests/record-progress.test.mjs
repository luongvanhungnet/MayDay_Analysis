import assert from 'node:assert/strict';
import test from 'node:test';
import {recordQuestionProgress, renderRecordProgress} from '../public/views/record-progress.js';

const q = (question_id, extra={}) => ({question_id, question_text:question_id, ...extra});
const section = questions => ({title:'Phần',questions});
const answer = (question_id, extra={}) => ({question_id,form_type:'BENH_AN',...extra});

test('does not confuse four intake answers with 51 unfilled independent clinical questions',()=>{
  const questions=Array.from({length:51},(_,i)=>q('Q'+i));
  const answers=questions.slice(0,4).map(x=>({...answer(x.question_id,{answer_text:'Có'}),form_type:'PHAN_LOAI'}));
  const model=recordQuestionProgress([section(questions)],answers,true);
  assert.equal(model.total,51);assert.equal(model.missing,51);assert.equal(model.groups[0].items.length,51);
});

test('uses editor visibility across sections, honors boolean false/zero and choice codes, skips whitespace and inactive saved fields',()=>{
  const sections=[section([q('FLAG'),q('ZERO'),q('PICK',{options:[{id:7,option_value:'YES'}]}),q('CHECK')]),
    section([q('CHILD',{parent_question_id:'PICK',visibility:{gia_tri:['YES']}}),q('OFF',{parent_question_id:'FLAG',visibility:{gia_tri:['true']}}),q('EMPTY')])];
  const answers=[answer('FLAG',{answer_text:false}),answer('ZERO',{answer_text:0}),answer('PICK',{question_option_id:'7'}),answer('CHECK',{answer_value:{selected_values:['A']}}),answer('OFF',{answer_text:'archived'}),answer('EMPTY',{answer_text:'  '})];
  const m=recordQuestionProgress(sections,answers,true);
  assert.equal(m.total,6);assert.equal(m.missing,2);assert.equal(m.conditional,1);assert.equal(m.groups[1].missing,2);
  assert.equal(renderRecordProgress(m,false).includes('data-edit-question'),false);
});

test('legacy forms can show existing and missing fields without inventing entries on empty templates',()=>{
  const s=section([q('A'),q('B')]);const m=recordQuestionProgress([s],[{question_id:'A',answer_text:'x'}],false);
  assert.equal(m.total,2);assert.equal(m.missing,1);assert.equal(m.hasSaved('A'),true);
  assert.equal(renderRecordProgress(recordQuestionProgress([],[],true),true),'');
});

test('when four fields apply, progress omits 51 hidden questions without counting them as blank',()=>{
  const roots=['A','B','C','D'].map(id=>q(id));
  const children=Array.from({length:51},(_,i)=>q('C'+i,{parent_question_id:'A',visibility:{gia_tri:['true']}}));
  const m=recordQuestionProgress([section(roots),section(children)],[],true);
  assert.deepEqual([m.total,m.missing,m.conditional],[4,4,51]);
  const html=renderRecordProgress(m,true);
  assert.doesNotMatch(html,/chưa áp dụng|Phụ thuộc:|Có điều kiện/i);
  assert.match(html,/4<\/strong> câu đã điền/);
  assert.match(html,/Chưa điền \(4\)/);
  assert.doesNotMatch(html,/data-edit-question="C0"/);
  assert.doesNotMatch(html,/Vì sao|Những câu này|Mở từng phần|Còn 4/);
});
