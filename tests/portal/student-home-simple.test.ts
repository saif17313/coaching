import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {studentHomeCards} from '../../src/components/portal/student-home-summary';
import {STUDENT_GROUPS} from '../../src/components/portal/portal-nav-groups';

test('student home has four cards that open the four menu parts', ()=>{
 const cards=studentHomeCards({},0);
 assert.deepEqual(cards.map(c=>c.title),['আমার ফল','বাকি টাকা','নোটিশ','রুটিন']);
 const pages=new Set(STUDENT_GROUPS.flatMap(g=>g.items.map(i=>i.id)));
 for(const c of cards)assert.ok(pages.has(c.page),c.page+' is a student page');
});

test('cards say what matters: results, money left, new messages, classes', ()=>{
 const cards=studentHomeCards({outstandingMinor:'210000',counts:{activeBatches:2,publishedResults:3,unpaidDues:1},upcoming:[{kind:'exam',title:'অধ্যায় ৬ টেস্ট',at:'2026-12-27T04:00:00Z'}]},3);
 assert.match(cards[0].line,/৩টা ফল/);assert.equal(cards[0].page,'results');
 assert.equal(cards[1].line,'বাকি ৳2,100');assert.equal(cards[1].tone,'warn');assert.equal(cards[1].page,'dues');
 assert.match(cards[2].line,/৩টা নতুন বার্তা/);assert.equal(cards[2].page,'announcements');
 assert.match(cards[3].line,/২টা ব্যাচের ক্লাস/);assert.equal(cards[3].page,'routine');
 const none=studentHomeCards({outstandingMinor:'0',upcoming:[{kind:'exam',title:'টেস্ট',at:'2026-12-27T04:00:00Z'}]},0);
 assert.equal(none[1].line,'কোনো বাকি নেই');assert.match(none[0].line,/পরের পরীক্ষা: টেস্ট/);
});

test('student menu is plain Bangla, and the old overview is kept under আরও', ()=>{
 assert.deepEqual(STUDENT_GROUPS.map(g=>g.label),['হোম','আমার ক্লাস','পরীক্ষা ও ফল','ফি','আমার অ্যাকাউন্ট']);
 const src=readFileSync('src/components/portal/StudentExperience.tsx','utf8');
 assert.match(src,/<StudentHomeSimple/);
 for(const kept of ['<StudentUpdates mode="dashboard"','<StudentProgressPanel/>','record.upcoming'])assert.ok(src.includes(kept),kept);
});
