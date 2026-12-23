import test from 'node:test';
import assert from 'node:assert/strict';
import {START_SLOTS,END_SLOTS,slotLabel,slotChoices,hourAfter} from '../src/client/time-slots.mjs';

test('class time slots run hourly from 8 AM to 8 PM',()=>{
 assert.equal(START_SLOTS[0],'08:00');assert.equal(START_SLOTS.at(-1),'19:00');
 assert.equal(END_SLOTS[0],'09:00');assert.equal(END_SLOTS.at(-1),'20:00');
 assert.equal(slotLabel('08:00'),'8:00 AM');assert.equal(slotLabel('12:00'),'12:00 PM');assert.equal(slotLabel('20:00'),'8:00 PM');
});
test('a saved time off the hour stays in the list, in order, once',()=>{
 const list=slotChoices('start','09:30');assert.ok(list.includes('09:30'));assert.equal(list.indexOf('09:30'),list.indexOf('09:00')+1);
 assert.equal(slotChoices('start','10:00').length,START_SLOTS.length);
 assert.equal(slotChoices('end','').length,END_SLOTS.length);
});
test('end time defaults to one hour after the start',()=>{
 assert.equal(hourAfter('15:00'),'16:00');assert.equal(hourAfter('19:00'),'20:00');assert.equal(hourAfter('19:30'),'');assert.equal(hourAfter(''),'');
});
