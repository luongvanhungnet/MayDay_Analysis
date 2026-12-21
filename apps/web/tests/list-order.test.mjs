import assert from 'node:assert/strict';
import {test} from 'node:test';
import {newestCreatedRows,newestRecordRows} from '../public/list-order.js';

test('newest creation is global, dates use clinic time, and bigint IDs keep page boundaries stable', () => {
  const rows = [
    {id:'9007199254740994',created_at:'2026-12-20 07:00:00'},
    {id:'2'},
    {id:'9007199254740993',created_at:'2026-12-20T00:00:00Z'},
    {id:'4',created_at:'2026-12-20T00:00:01Z'},
    {id:'3',created_at:'invalid'},
  ];
  const order = newestCreatedRows(rows);
  assert.deepEqual(order.slice(0,2).map(r=>r.id),['4','9007199254740994']);
  assert.deepEqual(order.slice(2).map(r=>r.id),['9007199254740993','3','2']);
  assert.equal(rows[0].id,'9007199254740994','sorting must not mutate the input');
});

test('record entry order is independent of a manually entered clinical or follow-up date', () => {
  const old={medical_record_id:10,created_at:'2026-12-10',exam_date:'2026-12-20',updated_at:'2026-12-31'};
  const added={medical_record_id:11,intake_submitted_at:'2026-12-16',exam_date:'2026-12-09'};
  const pending={medical_record_id:12,created_at:'2026-12-18'};
  assert.deepEqual(newestRecordRows([old,added,pending]),[pending,added,old]);
});
