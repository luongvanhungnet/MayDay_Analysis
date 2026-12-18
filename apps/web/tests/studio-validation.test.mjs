import assert from 'node:assert/strict';
import test from 'node:test';
import {suggestCode,validateOptions,validateStudioForm} from '../public/views/studio-validation.js';

test('code matches identifier rules, name allows Vietnamese, surrounding spaces trimmed',()=>{
  assert.deepEqual(validateStudioForm({code:' KHAM_DA_2 ',name:' Khám da liễu '}),{});
  for(const invalid of ['','ab','CO','MẪU_DA','MAU-DA','1_MAU','A B','A'.repeat(51)]) {
    assert.match(validateStudioForm({code:invalid,name:'Mẫu'}).code,/3–50/);
  }
  assert.deepEqual(validateStudioForm({code:'A'.repeat(50),name:'Mẫu'}),{});
  assert.match(validateStudioForm({code:'MAU',name:'  '}).name,/Chưa nhập tên mẫu/);
  assert.equal(suggestCode('Khám mày đay'),'KHAM_MAY_DAY');
  for(const name of ['Mề','9', 'X'.repeat(60), 'Đợt 1']) assert.match(suggestCode(name),/^[A-Z][A-Z0-9_]{2,49}$/);
});
test('option errors identify line; do not change rules for non-choice items',()=>{
  assert.deepEqual(validateOptions('CO_1: Có\nKHONG: Không: chưa rõ').options,[{code:'CO_1',text:'Có'},{code:'KHONG',text:'Không: chưa rõ'}]);
  assert.match(validateOptions('ABC: Một\nABC: Hai').error,/Dòng 2.*đã xuất hiện/);
  assert.match(validateOptions('CO: Có').error,/Dòng 1.*3–50/);
  assert.match(validateOptions('Một').error,/thiếu dấu hai chấm/);
  assert.match(validateOptions('ABC:').error,/1–200/);
  assert.match(validateOptions(Array.from({length:51},(_,i)=>'MA_'+i+': A').join('\n')).error,/50/);
  assert.match(validateStudioForm({text:'Mô tả'},'radio').options,/ít nhất/);
  assert.deepEqual(validateStudioForm({text:'Mô tả'},'text'),{});
});
test('field names and server character/length rules match',()=>{
  assert.match(validateStudioForm({description:'ô >'}).description,/Mô tả/);
  assert.match(validateStudioForm({title:'  '}).title,/tên phần/);
  assert.match(validateStudioForm({text:'a'.repeat(1001)}).text,/1000/);
  assert.deepEqual(validateStudioForm({description:'   '}),{});
});
