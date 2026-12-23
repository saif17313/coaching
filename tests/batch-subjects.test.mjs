import test from 'node:test';
import assert from 'node:assert/strict';
import {subjectsForClass,findSubject,batchSubjectChoices,addableSubjects,ALL_SUBJECTS} from '../src/client/batch-subjects.mjs';

test('subjects: class 6-8 get Mathematics and Science, class 9-10 General and Higher Mathematics',()=>{
 for(const c of ['Class 6','Class 7','Class 8'])assert.deepEqual(subjectsForClass(c).map(s=>s.code),['MATH','SCI']);
 for(const c of ['Class 9','Class 10'])assert.deepEqual(subjectsForClass(c).map(s=>s.code),['GM','HM']);
 assert.equal(subjectsForClass('').length,ALL_SUBJECTS.length);
 assert.equal(findSubject('higher mathematics')?.code,'HM');
 assert.equal(findSubject('সাধারণ গণিত')?.code,'GM');
 assert.equal(findSubject('Physics'),null);
});
test('batch subject choices keep an older saved name visible, once',()=>{
 assert.deepEqual(batchSubjectChoices('Class 9'),['General Mathematics','Higher Mathematics','General Mathematics & Higher Mathematics']);
 assert.deepEqual(batchSubjectChoices('Class 7','Physics & Higher Mathematics').at(-1),'Physics & Higher Mathematics');
 assert.equal(batchSubjectChoices('Class 7','Science').filter(x=>x==='Science').length,1);
});
test('addable subjects leave out those already in the batch',()=>{
 assert.deepEqual(addableSubjects('Class 10',[{title:'General Mathematics',code:'GM'}]).map(s=>s.code),['HM']);
 assert.deepEqual(addableSubjects('Class 6',[{title:'math',code:'MATH'},{title:'x',code:'SCI'}]),[]);
});
