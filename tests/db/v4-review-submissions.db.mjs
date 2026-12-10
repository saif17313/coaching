import {freshDb,as} from './pglite-harness.mjs';
import assert from 'node:assert/strict';
import {randomUUID as id,createHash} from 'node:crypto';

// Website review form: server submits (service role), Teacher approves, the website shows approved reviews only.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const T=id(),S=id();
for(const [u,e] of [[T,'t@x.test'],[S,'s@x.test']])await q(`insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())`,[u,e]);
await q(`update public.profiles set role='teacher',account_status='active',full_name='Office' where id=$1`,[T]);
await q(`update public.profiles set account_status='active',full_name='Rahim' where id=$1`,[S]);
const src=n=>createHash('sha256').update('ip-'+n).digest('hex');
async function submit(args){await db.exec('begin');try{await db.exec('set local role service_role');
 const r=(await db.query(`select public.coaching_review_submit($1,$2,$3,$4,$5,$6,$7,$8) r`,args)).rows[0].r;await db.exec('commit');return r;}catch(e){await db.exec('rollback');throw e;}}
const good=(n=1)=>['Nusrat Jahan','Mother','Class 9, Batch C',5,'Patient teaching','My daughter finally enjoys algebra. The weekly tests helped a lot.','01700000000',src(n)];
const first=await submit(good());assert.equal(first.status,'pending');
// Only the server may submit.
await assert.rejects(as(db,null,`select public.coaching_review_submit($1,$2,$3,$4,$5,$6,$7,$8)`,good()),/permission denied/);
await assert.rejects(as(db,S,`select public.coaching_review_submit($1,$2,$3,$4,$5,$6,$7,$8)`,good()),/permission denied/);
await assert.rejects(submit(['N','Mother','',5,'','too short','',src(2)]),/INVALID_REVIEW/);
await assert.rejects(submit(['Nusrat','Uncle','',5,'','A long enough review body for the check.','',src(2)]),/INVALID_REVIEW/);
await assert.rejects(submit(['Nusrat','Mother','',6,'','A long enough review body for the check.','',src(2)]),/INVALID_REVIEW/);
// Three per source per day.
await submit(good());await submit(good());await assert.rejects(submit(good()),/TOO_MANY_REVIEWS/);
// Nothing public before approval; the contact number is never public.
let pub=(await as(db,null,`select public.coaching_public_reviews(30) r`))[0].r;assert.equal(pub.items.length,0);assert.equal(pub.open,true);
const inbox=(await as(db,T,`select public.coaching_review_inbox('pending',20,0) r`))[0].r;assert.equal(inbox.counts.pending,3);assert.equal(inbox.items[0].contact,'01700000000');
await assert.rejects(as(db,S,`select public.coaching_review_inbox('pending',20,0)`),/FORBIDDEN/);
await assert.rejects(as(db,T,`select public.coaching_review_decide($1,'feature',$2)`,[first.id,id()]),/REVIEW_NOT_APPROVED/);
await as(db,T,`select public.coaching_review_decide($1,'approve',$2)`,[first.id,id()]);
await as(db,T,`select public.coaching_review_decide($1,'reject',$2)`,[inbox.items[1].id,id()]);
await as(db,T,`select public.coaching_review_decide($1,'feature',$2)`,[first.id,id()]);
pub=(await as(db,null,`select public.coaching_public_reviews(30) r`))[0].r;
assert.equal(pub.items.length,1);assert.equal(pub.items[0].author,'Nusrat Jahan');assert.equal(pub.items[0].featured,true);assert.equal('contact' in pub.items[0],false);
await as(db,T,`select public.coaching_review_decide($1,'hide',$2)`,[first.id,id()]);
pub=(await as(db,null,`select public.coaching_public_reviews(30) r`))[0].r;assert.equal(pub.items.length,0,'hidden reviews leave the website');
// Closing the form stops new submissions.
await as(db,T,`select public.coaching_review_intake_set(false)`);await assert.rejects(submit(good(9)),/REVIEWS_CLOSED/);
await assert.rejects(as(db,S,`select public.coaching_review_intake_set(true)`),/FORBIDDEN/);
await assert.rejects(as(db,null,`select * from public.review_submissions`),/permission denied/);
console.log('v4 review submissions: ok');
