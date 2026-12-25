import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src=readFileSync('src/components/portal/TeacherStudentDirectory.tsx','utf8');
const rowStart=src.indexOf('<ul className="stu-list"'),rowEnd=src.indexOf('</ul>',rowStart);
const row=src.slice(rowStart,rowEnd);

test('students list: new admission and search on top, extras folded', ()=>{
 assert.match(src,/নতুন ভর্তি/);
 assert.match(src,/placeholder="নাম, ID বা ফোন নম্বর লিখুন"/);
 assert.match(src,/<details className="stu-filters"/);
 assert.match(src,/<details className="stu-more-info"/);
 for(const kept of ['exportPage','onCreateAccount','onRefresh','className','lifecycle','fee','status'])assert.ok(src.includes(kept),kept+' kept');
});

test('each student: at most two buttons, the rest under ⋯', ()=>{
 const before=row.slice(0,row.indexOf('<details className="premium-row-menu"'));
 const buttons=(before.match(/<button /g)??[]).length;
 assert.ok(buttons<=2,`${buttons} buttons outside ⋯`);
 assert.match(before,/খুলুন/);assert.match(before,/টাকা নিন/);
 const menu=row.slice(row.indexOf('<details className="premium-row-menu"'));
 for(const t of ['নাম ঠিক করুন','পোর্টালে ঢোকা বন্ধ করুন','পোর্টালে ঢোকা চালু করুন','অ্যাকাউন্টের অনুরোধ বাতিল'])assert.ok(menu.includes(t),t);
});

test('the list shows no English status words', ()=>{
 assert.doesNotMatch(row,/>(Active|Inactive|Cancelled|Completed|View profile|Edit name|Due|Clear)</);
 assert.doesNotMatch(src,/'Active'|'Inactive'|'Cancelled'|'Completed'/);
});

test('"টাকা নিন" from the list opens the money screen for that student', ()=>{
 const m=readFileSync('src/components/portal/TeacherManagement.tsx','utf8');
 assert.match(m,/onCollect=\{setCollect\}/);
 assert.match(m,/<CollectionCounter initialStudentId=\{collect\.studentId\}/);
});
