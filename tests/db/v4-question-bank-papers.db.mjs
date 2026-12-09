import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';

const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S1=id(),S2=id();
for(const [u,e] of [[T,'t@x.test'],[S1,'s1@x.test'],[S2,'s2@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Teacher' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Rahim' where id=$1`,[S1]);
const [{a:B}]=await q(`insert into public.batches(code,name,capacity) values('PHY_A','Physics A',30) returning id a`);
await q(`insert into public.enrollments(student_id,batch_id,status,decided_at) values($1,$2,'active',now())`,[S1,B]);
const [{s:SUB}]=await q(`insert into public.academic_subjects(batch_id,code,title,created_by) values($1,'PHY','Physics',$2) returning id s`,[B,T]);
const [{u:U1}]=await q(`insert into public.syllabus_units(subject_id,title,position) values($1,'Vectors',1) returning id u`,[SUB]);
const [{u:U2}]=await q(`insert into public.syllabus_units(subject_id,title,position) values($1,'Motion',2) returning id u`,[SUB]);
const doc=(...inl)=>({v:1,blocks:[{t:'p',c:inl}]});const t=(v,m)=>m?{t:'text',v,m}:{t:'text',v};const math=v=>({t:'math',v});
const content=(i,answer='b')=>({stem:doc(t(`প্রশ্ন ${i}: `),t('highlight',['h','b']),t(' মান কত? '),math('\\frac{1}{2}+x^{2}')),stimulus:i%5===0?doc(t('Shared passage '+i)):undefined,
 options:['a','b','c','d'].map((o,k)=>({id:o,body:doc(math(`\\frac{${k+1}}{${i+4}}`))})),answer,lockOptions:i%7===0});
const strip=o=>JSON.parse(JSON.stringify(o));
const write=(action,qid,data,ver=null)=>as(db,T,`select public.coaching_question_write($1,$2,$3,$4,$5) r`,[action,qid,JSON.stringify(strip(data)),ver,id()]).then(r=>r[0].r);

// Create 40 active questions across 2 chapters
const ids=[];
for(let i=1;i<=40;i++){const r=await write('create',null,{batchId:B,subjectId:SUB,unitId:i<=20?U1:U2,difficulty:'medium',marks:1,content:content(i,['a','b','c','d'][i%4]),answerConfirmed:true,status:'active'});
 assert.equal(r.ready,true);assert.equal(r.status,'active');ids.push(r.id);}
// Invalid: 3 options, unset answer to active
await assert.rejects(write('create',null,{batchId:B,subjectId:SUB,content:{...content(99),options:content(99).options.slice(0,3)}}),/INVALID_QUESTION/);
await assert.rejects(write('create',null,{batchId:B,subjectId:SUB,content:content(98,''),status:'active'}),/QUESTION_NOT_READY/);
// HTML/script injection impossible: unknown keys rejected by schema
await assert.rejects(write('create',null,{batchId:B,subjectId:SUB,content:{...content(97),stem:{v:1,blocks:[{t:'p',c:[{t:'html',v:'<script>alert(1)</script>'}]}]}}}),/INVALID_QUESTION/);
// Duplicate option text -> not ready
const dup=await write('create',null,{batchId:B,subjectId:SUB,content:{...content(96),options:['a','b','c','d'].map(o=>({id:o,body:doc(t('same'))}))},answerConfirmed:true});
assert.equal(dup.ready,false);
// Duplicate detection of question 1
const d1=await write('create',null,{batchId:B,subjectId:SUB,content:content(1,'a'),answerConfirmed:true});
assert.ok(d1.possibleDuplicates.includes(ids[0]),'duplicate warning');

// Import (scan): one with confirmed answer, one without -> both drafts, only one ready
const imp=(await as(db,T,`select public.coaching_question_import($1,$2,$3,$4,$5,$6) r`,[B,SUB,U1,JSON.stringify([{clientId:'q1',content:strip(content(201,'c')),answerConfirmed:true},{clientId:'q2',content:strip(content(202,''))}]),JSON.stringify({language:'ben+eng',engine:'tesseract.js 7 fast',pages:1}),id()]))[0].r;
assert.equal(imp.created,2);assert.equal(imp.ready,1);
const unconfirmed=imp.items.find(i=>i.clientId==='q2');assert.ok(unconfirmed.issues.includes('ANSWER_UNSET'));
const st=await q(`select status,origin from public.question_items where id=$1`,[unconfirmed.id]);assert.deepEqual(st[0],{status:'draft',origin:'scan'});
await assert.rejects(write('status',unconfirmed.id,{status:'active'},1),/QUESTION_NOT_READY/);
// Students cannot read or import
await assert.rejects(as(db,S1,`select public.coaching_question_list($1,null,null,'','','',20,0)`,[B]),/FORBIDDEN/);
await assert.rejects(as(db,S1,`select public.coaching_question_import($1,$2,null,'[]','{}',$3)`,[B,SUB,id()]),/FORBIDDEN/);

// Pool + insufficient
const pool=(await as(db,T,`select public.coaching_paper_pool($1,$2) r`,[B,SUB]))[0].r;
assert.equal(pool.units.reduce((s,u)=>s+u.ready,0),40,'only active ready questions are in the pool (imports excluded)');
const gen=(data)=>as(db,T,`select public.coaching_paper_generate($1,$2) r`,[JSON.stringify(data),id()]).then(r=>r[0].r);
await assert.rejects(gen({batchId:B,subjectId:SUB,title:'Too many',count:41,setCount:2}),/INSUFFICIENT_QUESTIONS/);
// 20 of 40, 5 sets, shuffled options
const g=await gen({batchId:B,subjectId:SUB,title:'Physics weekly',count:20,setCount:5,shuffleOptions:true,quotas:{[U1]:10,[U2]:10},header:{date:'2026-12-10',durationMinutes:30,fullMarks:20}});
assert.equal(g.sets,5);
const paper=(await as(db,T,`select public.coaching_paper_get($1,null) r`,[g.paperId]))[0].r;
assert.equal(paper.sets.length,5);assert.deepEqual(paper.sets.map(s=>s.label),['A','B','C','D','E']);
const orders=new Set(paper.sets.map(s=>s.items.map(i=>i.questionId).join(',')));assert.equal(orders.size,5,'distinct orders');
for(const s of paper.sets){assert.equal(s.items.length,20);
 assert.equal(new Set(s.items.map(i=>i.questionId)).size,20,'no duplicate question in set');
 const units=s.items.map(i=>ids.indexOf(i.questionId)<20?'U1':'U2');assert.equal(units.filter(u=>u==='U1').length,10,'chapter quota');
 for(const it of s.items){assert.equal(it.optionOrder[it.correctIndex],it.content.answer,'printed correct position maps to the confirmed answer');
  if(it.content.lockOptions)assert.deepEqual(it.optionOrder,['a','b','c','d'],'locked options stay in place');}}
// Same pool across sets
assert.equal(new Set(paper.sets.map(s=>s.items.map(i=>i.questionId).sort().join())).size,1);
// Immutability: edit a used question -> old set keeps old version
const used=paper.sets[0].items[0];const before=JSON.stringify(used.content);
await write('update',used.questionId,{content:{...strip(used.content),answer:used.content.answer==='a'?'b':'a'},answerConfirmed:true},1);
const again=(await as(db,T,`select public.coaching_paper_get($1,null) r`,[g.paperId]))[0].r;
assert.equal(JSON.stringify(again.sets[0].items[0].content),before);assert.equal(again.sets[0].items[0].version,1);
await assert.rejects(write('update',used.questionId,{content:strip(used.content),answerConfirmed:true},1),/QUESTION_VERSION_CONFLICT/);

// Many sets beyond Z
const big=await gen({batchId:B,subjectId:SUB,title:'Big',count:10,setCount:30,unitIds:[U1]});
const bigP=(await as(db,T,`select public.coaching_paper_get($1,null) r`,[big.paperId]))[0].r;
assert.deepEqual(bigP.sets.slice(25,30).map(s=>s.label),['Z','AA','AB','AC','AD']);
assert.equal(new Set(bigP.sets.map(s=>s.items.map(i=>i.questionId).join())).size,30);
// Permutations impossible: 2 questions, 3 sets, no option shuffle
await assert.rejects(gen({batchId:B,subjectId:SUB,title:'Tiny',count:2,setCount:3}),/SETS_EXCEED_PERMUTATIONS/);
// Different pools
const dp=await gen({batchId:B,subjectId:SUB,title:'Diff',count:10,setCount:2,mode:'different_pools'});
const dpP=(await as(db,T,`select public.coaching_paper_get($1,null) r`,[dp.paperId]))[0].r;
const [x,y]=dpP.sets.map(s=>new Set(s.items.map(i=>i.questionId)));assert.equal([...x].filter(v=>y.has(v)).length,0,'different pools do not overlap when enough questions');

// Public verify + key
const setC=paper.sets[2];
const pub=(await as(db,null,`select public.coaching_public_verify_paper_set($1) r`,[setC.token]))[0].r;
assert.deepEqual(Object.keys(pub).sort(),['institution','setCode','setLabel','status']);assert.equal(pub.setLabel,'C');
const key=(await as(db,T,`select public.coaching_paper_set_key($1,null) r`,[setC.token]))[0].r;
assert.equal(key.items.length,20);assert.deepEqual(key.items.map(i=>i.correctIndex),setC.items.map(i=>i.correctIndex));
const byCode=(await as(db,T,`select public.coaching_paper_set_key(null,$1) r`,[setC.code.toLowerCase()]))[0].r;assert.equal(byCode.setId,setC.id);
await assert.rejects(as(db,S1,`select public.coaching_paper_set_key($1,null)`,[setC.token]),/FORBIDDEN/);
await assert.rejects(as(db,null,`select public.coaching_paper_set_key($1,null)`,[setC.token]),/permission denied/);
await assert.rejects(as(db,S1,`select public.coaching_paper_get($1,null)`,[g.paperId]),/FORBIDDEN/);
// Revoke
await as(db,T,`select public.coaching_paper_set_revoke($1,'Leaked',$2)`,[setC.id,id()]);
assert.equal((await as(db,null,`select public.coaching_public_verify_paper_set($1) r`,[setC.token]))[0].r.status,'revoked');

// Manual grading with negative marking 25%
await as(db,T,`select public.coaching_settings_write('papers','{"negativeMarkPercent":25}',0,$1)`,[id()]);
const [{e:EX}]=await q(`insert into public.exams(batch_id,subject_id,title,scheduled_at,max_marks,status,created_by) values($1,$2,'Weekly',now()-interval '1 hour',20,'published',$3) returning id e`,[B,SUB,T]);
const setA=paper.sets[0];
const answers=setA.items.map((it,k)=>k<15?it.correctIndex:k<18?(it.correctIndex+1)%4:-1); // 15 right, 3 wrong, 2 blank
const gr=(await as(db,T,`select public.coaching_paper_grade($1,$2,$3,$4::int[],false,$5) r`,[setA.id,EX,S1,`{${answers.join(',')}}`,id()]))[0].r;
assert.equal(gr.correct,15);assert.equal(gr.wrong,3);assert.equal(gr.blank,2);assert.equal(Number(gr.score),14.25);
await assert.rejects(as(db,T,`select public.coaching_paper_grade($1,$2,$3,$4::int[],false,$5)`,[setA.id,EX,S2,`{${answers.join(',')}}`,id()]),/STUDENT_NOT_ENROLLED/);
await assert.rejects(as(db,T,`select public.coaching_paper_grade($1,$2,$3,'{0,1}'::int[],false,$4)`,[setA.id,EX,S1,id()]),/INVALID_GRADING/);
console.log('slice2: all scenario assertions passed');
