import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execSync} from 'node:child_process';
import {STUDENT_GROUPS,teacherGroupsFor} from '../../src/components/portal/portal-nav-groups';

const FORBIDDEN=/\b(Ledger|Enrollment|Waive|Archive|Lifecycle|Reinstate|Charge|Hero|Call to action)\b/;

test('phone bottom bar shows Bangla words', ()=>{
 const src=readFileSync('src/components/portal/MobileShell.tsx','utf8');
 assert.match(src,/<span>\{i\.bn\}<\/span>/);assert.match(src,/<span>আরও<\/span>/);
 for(const bn of ['হোম','ছাত্র','ব্যাচ','পরীক্ষা'])assert.match(src,new RegExp(`bn:'${bn}'`));
});

test('menus use plain Bangla and none of the words the owner asked to avoid', ()=>{
 for(const g of [...teacherGroupsFor('admin'),...STUDENT_GROUPS]){
  assert.doesNotMatch(g.label,/^[A-Za-z &]+$/,g.label+' is not English-only');
  assert.doesNotMatch(g.label+g.intro+g.items.map(i=>i.hint).join(' '),FORBIDDEN,g.id);
 }
});

test('money screen and student profile labels are Bangla', ()=>{
 const money=readFileSync('src/components/portal/OfficeFinance.tsx','utf8');
 for(const t of ['কত টাকা পেলেন (৳)','পুরনো মাস আগে','টাকা হাতে পাওয়ার পরেই জমা দিন।','রসিদ (PDF)'])assert.ok(money.includes(t),t);
 assert.doesNotMatch(money,/>(COLLECT FEES|Collect a payment|Fill oldest first|Receipt PDF)</);
 const profile=readFileSync('src/components/portal/StudentAdmissionProfile.tsx','utf8');
 assert.doesNotMatch(profile,/'Enrollment history'|>Assign another batch</);
});

test('request headers stay plain ASCII (a Bangla header value makes the browser refuse the upload)', ()=>{
 const files=execSync('git ls-files src',{encoding:'utf8'}).split('\n').filter(f=>/\.(ts|tsx|mjs)$/.test(f));
 for(const f of files){const s=readFileSync(f,'utf8');for(const m of s.matchAll(/headers:\{[^}]*\}/g))assert.doesNotMatch(m[0],/[\u0980-\u09ff]/,f);}
});
