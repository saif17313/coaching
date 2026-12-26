import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {studentHomeCards} from '../../src/components/portal/student-home-summary';
import {STUDENT_GROUPS} from '../../src/components/portal/portal-nav-groups';

test('student home has four cards that open the four menu parts', ()=>{
 const cards=studentHomeCards({},0);
 assert.deepEqual(cards.map(c=>c.title),['আমার ক্লাস','পরীক্ষা ও ফল','ফি','আমার অ্যাকাউন্ট']);
 const pages=new Set(STUDENT_GROUPS.flatMap(g=>g.items.map(i=>i.id)));
 for(const c of cards)assert.ok(pages.has(c.page),c.page+' is a student page');
});

test('cards say what matters: next exam, dues, new messages', ()=>{
 const cards=studentHomeCards({outstandingMinor:'210000',counts:{activeBatches:2,publishedResults:3},upcoming:[{kind:'exam',title:'অধ্যায় ৬ টেস্ট',at:'2026-12-27T04:00:00Z'}]},3);
 assert.match(cards[0].line,/২টা ব্যাচ/);
 assert.match(cards[1].line,/পরের পরীক্ষা: অধ্যায় ৬ টেস্ট/);assert.equal(cards[1].page,'exams');
 assert.equal(cards[2].line,'বকেয়া ৳2,100');assert.equal(cards[2].tone,'warn');
 assert.match(cards[3].line,/৩টা নতুন বার্তা/);assert.equal(cards[3].page,'notifications');
 const none=studentHomeCards({outstandingMinor:'0'},0);
 assert.equal(none[2].line,'কোনো বকেয়া নেই');assert.equal(none[3].page,'profile');
});

test('student menu is plain Bangla, and the old overview is kept under আরও', ()=>{
 assert.deepEqual(STUDENT_GROUPS.map(g=>g.label),['হোম','আমার ক্লাস','পরীক্ষা ও ফল','ফি','আমার অ্যাকাউন্ট']);
 const src=readFileSync('src/components/portal/StudentExperience.tsx','utf8');
 assert.match(src,/<StudentHomeSimple/);
 for(const kept of ['<StudentUpdates mode="dashboard"','<StudentProgressPanel/>','record.upcoming'])assert.ok(src.includes(kept),kept);
});
