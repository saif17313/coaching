import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('batch page keeps every fee tool together under one Fees heading (owner 2026-12-24)',()=>{
 const src=readFileSync('src/components/portal/TeacherBatchStudio.tsx','utf8');
 const at=k=>{const i=src.indexOf(k);assert.ok(i>0,k);return i;};
 const hub=at('id="batch-fees-title">Fees · ফি</h4>');
 const order=['id="batch-fee-usual"','<div id="batch-fee-months"><FeeAdjustPanel','<div id="batch-fee-calendar"><BillingCalendar','id="batch-fee-discounts"'].map(at);
 assert.ok(order.every((v,i)=>v>hub&&(i===0||v>order[i-1])),'fee tools follow the Fees heading in order');
 assert.match(src,/onNavigate\?\.\('fees',batchId\)/,'links to Payments > Change fees');
 assert.match(src,/onNavigate\?\.\('dues-batch',batchId\)/,'links to the dues of the batch (its own page since the simple dues list, 2026-12-26)');
 assert.equal(src.match(/<FeeAdjustPanel /g).length,1);assert.equal(src.match(/<BillingCalendar /g).length,1);
});
