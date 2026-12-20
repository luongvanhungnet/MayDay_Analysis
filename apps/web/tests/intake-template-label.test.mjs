import {test} from 'node:test';
import assert from 'node:assert/strict';
import {intakeTemplateChoices,publicTemplateLabel} from '../public/views/intake-template-label.js';

const dummy={code:'456',name:'456'}, demo={code:'KHAM_MAY_DAY_DEMO',name:'KHAM_MAY_DAY_DEMO'};
const standard={code:'KHAM_MAY_DAY_CHUYEN_MON',name:'KHAM_MAY_DAY_CHUYEN_MON'};
const regular={code:'A',name:'Phiếu khám thông thường'}, other={code:'B',name:'Phiếu khám khác'};
test('active clinical template / explicit known default ahead of demo data; preserve every explicit option',()=>{
  const xs=[dummy,demo,regular,standard];
  assert.equal(intakeTemplateChoices(xs).defaultCode,standard.code);
  assert.equal(intakeTemplateChoices(xs,'A').defaultCode,'A');
  const {other,labels}=intakeTemplateChoices(xs,'456');
  assert.deepEqual(other,[dummy,demo]);
  assert.equal(labels.size,xs.length);
  assert.equal(intakeTemplateChoices(xs,'456').defaultCode,standard.code);
  assert.equal(intakeTemplateChoices([regular,dummy],'MISSING').defaultCode,'A');
});
test('ambiguous or test-only catalog needs a deliberate choice; names do not leak opaque codes',()=>{
  assert.equal(intakeTemplateChoices([other,regular]).defaultCode,'');
  assert.equal(intakeTemplateChoices([dummy,demo]).defaultCode,'');
  assert.equal(intakeTemplateChoices([]).defaultCode,'');
  const catalog=intakeTemplateChoices([dummy,{code:'SMOKE_8',name:'SMOKE_8'}]);
  assert.notEqual(catalog.labels.get('456'),catalog.labels.get('SMOKE_8'));
  assert(!catalog.labels.get('456').includes('456'));
  assert.equal(publicTemplateLabel({template_id:standard.code}),'Phiếu khám mề đay – Chuyên môn');
  assert.equal(publicTemplateLabel({code:standard.code,name:'Phiếu khám cơ sở miền Nam'}),'Phiếu khám cơ sở miền Nam');
  assert.equal(publicTemplateLabel({template_id:'PRIVATE_CODE',template_name:'PRIVATE_CODE'},'Phiếu khám'),'Phiếu khám');
});
