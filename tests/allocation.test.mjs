import test from 'node:test';
import assert from 'node:assert/strict';
import {allocateOldestFirst} from '../src/shared/allocation.mjs';
const dues=[{id:'oct',outstanding:100000},{id:'nov',outstanding:120000},{id:'dec',outstanding:150000}];
test('pays oldest first and stops at the amount',()=>{
 assert.deepEqual(allocateOldestFirst(dues,150000),{allocations:[{id:'oct',amount:100000},{id:'nov',amount:50000}],unallocated:0});
});
test('never exceeds a due and reports the surplus instead of an advance',()=>{
 const r=allocateOldestFirst(dues,400000);
 assert.deepEqual(r.allocations.map(a=>a.amount),[100000,120000,150000]);assert.equal(r.unallocated,30000);
});
test('skips settled dues and handles zero',()=>{
 assert.deepEqual(allocateOldestFirst([{id:'a',outstanding:0},{id:'b',outstanding:500}],300).allocations,[{id:'b',amount:300}]);
 assert.deepEqual(allocateOldestFirst(dues,0),{allocations:[],unallocated:0});
});
test('rejects fractional or negative amounts',()=>{
 assert.throws(()=>allocateOldestFirst(dues,10.5),RangeError);assert.throws(()=>allocateOldestFirst(dues,-1),RangeError);
});
