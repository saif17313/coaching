import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SECTION_TABS,isTabPage,sectionTabsOf,teacherGroupsFor} from '../../src/components/portal/portal-nav-groups';
import {batchStepProblem,suggestBatchCode,suggestBatchName} from '../../src/components/portal/batch-wizard-rules';

const groups=teacherGroupsFor({role:'admin'} as never);
const classes=groups.find(g=>g.id==='classes')!;

test('batches menu: three main jobs, the rest as tabs or under আরও, nothing removed', ()=>{
 const main=classes.items.filter(i=>!i.more&&!i.tab).map(i=>i.id);
 assert.deepEqual(main,['batches','timetable','notices']);
 for(const id of ['batches','subjects','syllabus','routine','timetable','calendar','materials','announcements','notices'])
  assert.ok(classes.items.some(i=>i.id===id),id+' kept');
 for(const id of ['routine','calendar','announcements'])assert.ok(isTabPage(groups,id),id+' is a tab');
});

test('routine and notice pages are joined as tabs', ()=>{
 assert.deepEqual(sectionTabsOf('calendar')?.ids,['timetable','routine','calendar']);
 assert.deepEqual(sectionTabsOf('announcements')?.ids,['notices','announcements']);
 assert.equal(sectionTabsOf('batches'),undefined);
 for(const t of SECTION_TABS)assert.equal(t.ids.length,t.labels.length);
});

test('menu words are plain Bangla', ()=>{
 const src=readFileSync('src/components/portal/portal-nav-groups.ts','utf8');
 const part=src.slice(src.indexOf("{id:'classes'"),src.indexOf("{id:'exams'"));
 assert.doesNotMatch(part,/Announcements|Timetable|Calendar|Archive|Lifecycle/);
});

test('new batch: name and code are suggested, steps check what they need', ()=>{
 assert.equal(suggestBatchName('Class 8','Mathematics'),'Class 8 Mathematics');
 assert.equal(suggestBatchCode('Class 8','Mathematics'),'C8-MATH-A');
 assert.equal(suggestBatchCode('Class 8','Mathematics',['c8-math-a']),'C8-MATH-B');
 assert.equal(suggestBatchCode('Class 9','Higher Mathematics'),'C9-HM-A');
 assert.equal(suggestBatchCode('Class 6','Mathematics & Science'),'C6-ALL-A');
 const f={academicLevel:'',subject:'',scheduleDays:[] as number[],start:'',end:'',monthlyFee:'',name:'',code:''};
 assert.match(batchStepProblem(0,f)!,/শ্রেণি/);
 assert.match(batchStepProblem(0,{...f,academicLevel:'Class 8'})!,/বিষয়/);
 assert.equal(batchStepProblem(0,{...f,academicLevel:'Class 8',subject:'Mathematics'}),null);
 assert.match(batchStepProblem(1,f)!,/দিন/);
 assert.equal(batchStepProblem(1,{...f,scheduleDays:[0],start:'16:00',end:'17:00'}),null);
 assert.equal(batchStepProblem(2,f),null,'fee may be left empty');
 assert.match(batchStepProblem(2,{...f,monthlyFee:'দুই হাজার'})!,/সংখ্যায়/);
 assert.match(batchStepProblem(3,{...f,name:'X',code:'?'})!,/কোড/);
 assert.equal(batchStepProblem(3,{...f,name:'Class 8 Mathematics',code:'C8-MATH-A'}),null);
});
