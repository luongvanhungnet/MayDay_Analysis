import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clinicDay,dateInRange,dateRangeError} from '../public/date-range.js';

test('date-only and timezone-aware values retain the clinic day',()=>{
  assert.equal(clinicDay('2026-12-18'),'2026-12-18');
  assert.equal(clinicDay('2026-12-18T16:59:59.999Z'),'2026-12-18');
  assert.equal(clinicDay('2026-12-18T17:00:00.000Z'),'2026-12-19');
  assert.equal(clinicDay('2026-12-18 18:00:01'),'2026-12-18');
  assert.equal(clinicDay('2026-02-30T00:00:00Z'),'');
  assert.equal(clinicDay('2026-02-30'),'');
});
test('ranges include both days, allow open ends, and omits unknown only when constrained',()=>{
  const r={from:'2026-12-19',to:'2026-12-19'};
  assert.equal(dateInRange('2026-12-18T17:00:00Z',r),true);
  assert.equal(dateInRange('2026-12-19T17:00:00Z',r),false);
  assert.equal(dateInRange(null,r),false);
  assert.equal(dateInRange(null),true);
  assert.equal(dateInRange('2026-12-19',{to:'2026-12-19'}),true);
  assert.equal(dateInRange('2026-12-19',{from:'2026-12-19'}),true);
  assert(dateRangeError({from:'2026-12-20',to:'2026-12-19'}));
  assert(dateRangeError({from:'2026-02-30'}));
});
