import test from 'node:test';
import assert from 'node:assert/strict';
import {BUILTIN_CLASSES,classChoices,normalizeClassName,classOptions,matchClasses,termEnd,termMonths,extendTerm,termState,termLabel} from '../src/client/batch-classes.mjs';

test('class names: 9, class9 and Class 9 are one name; a typed name is reused, not added again',()=>{
 assert.deepEqual([...BUILTIN_CLASSES],['Class 6','Class 7','Class 8','Class 9','Class 10']);
 for(const v of ['9','class9','Class 9','  CLASS   9 ','cls-09','grade 9'])assert.equal(normalizeClassName(v),'Class 9');
 assert.equal(normalizeClassName('12'),'Class 12');
 assert.equal(normalizeClassName('ssc  2027',['SSC 2027']),'SSC 2027');
 assert.equal(normalizeClassName('SSC-2027',['SSC 2027']),'SSC 2027');
 assert.equal(normalizeClassName('HSC 2028',['SSC 2027']),'HSC 2028');
 assert.equal(normalizeClassName('   '),'');
});

test('class options: Class 6–10 first, then other names once each',()=>{
 assert.deepEqual(classOptions(['SSC 2027','class 9','ssc 2027','Admission','HSC']),['Class 6','Class 7','Class 8','Class 9','Class 10','Admission','HSC','SSC 2027']);
 assert.deepEqual(classOptions(['SSC 2027','9'],{builtin:false}),['Class 9','SSC 2027']);
 assert.deepEqual(matchClasses('ss',classOptions(['SSC 2027'])),['SSC 2027']);
 assert.deepEqual(matchClasses('9',classOptions([])),['Class 9']);
 assert.equal(matchClasses('',['A']).length,1);
});

test('class picker: only Class 6–10, but a record keeps its earlier class name',()=>{
 assert.deepEqual(classChoices(''),['Class 6','Class 7','Class 8','Class 9','Class 10']);
 assert.deepEqual(classChoices('9'),['Class 6','Class 7','Class 8','Class 9','Class 10']);
 assert.deepEqual(classChoices('Class 11'),['Class 6','Class 7','Class 8','Class 9','Class 10','Class 11']);
 assert.deepEqual(classChoices('SSC 2027'),['Class 6','Class 7','Class 8','Class 9','Class 10','SSC 2027']);
});

test('batch term: 12 months by default, ends on the last day of the last month, extendable',()=>{
 assert.equal(termEnd('2027-01-10'),'2027-12-31');
 assert.equal(termEnd('2027-03-01',12),'2028-02-29');
 assert.equal(termEnd('2027-05-15',6),'2027-10-31');
 assert.equal(termEnd('',12),'');
 assert.equal(termMonths('2027-01-10','2027-12-31'),12);
 assert.equal(termMonths('2027-01-10','2027-12-20'),null,'a custom end date is not a whole-month term');
 assert.equal(extendTerm('2027-12-31',1),'2028-01-31');
 assert.equal(extendTerm('2027-01-31',1),'2027-02-28');
 assert.equal(extendTerm('2027-11-30',3),'2028-02-29');
 assert.equal(extendTerm('2027-06-15',6),'2027-12-15');
 assert.deepEqual(termState('2027-12-31','2027-12-01'),{state:'ending',daysLeft:30});
 assert.deepEqual(termState('2027-12-31','2028-01-01'),{state:'ended',daysLeft:-1});
 assert.equal(termState('2027-12-31','2027-06-01').state,'running');
 assert.equal(termState(null,'2027-06-01').state,'none');
 assert.equal(termLabel('2027-01-10','2027-12-31'),'Jan 2027 – Dec 2027');
});
