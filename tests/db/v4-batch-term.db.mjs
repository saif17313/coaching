import {freshDb} from './pglite-harness.mjs';
import assert from 'node:assert/strict';

// Batch term (owner 2026-12-16): after the last day of the term an open/running batch becomes Completed;
// batches without an end date, still inside their term, or already closed are left alone. Only the service role may run it.
const {db}=await freshDb();
const q=async(sql,p=[])=>(await db.query(sql,p)).rows;
const today=`(now() at time zone 'Asia/Dhaka')::date`;
const mk=async(code,status,ends)=>(await q(`insert into public.batches(code,name,capacity,lifecycle_status,is_archived,ends_on) values($1,$1,30,$2,$2 in ('archived','cancelled'),${ends}) returning id`,[code,status]))[0].id;
const ended=await mk('ENDED','running',`${today}-1`),open=await mk('OPENEND','open',`${today}-40`),
 lastDay=await mk('LASTDAY','running',today),noEnd=await mk('NOEND','running','null'),
 draft=await mk('DRAFT','draft',`${today}-1`),archived=await mk('ARCH','archived',`${today}-1`);
const r=(await q(`select public.coaching_complete_ended_batches() r`))[0].r;
assert.equal(r.completed,2,'only open/running batches past their last day');
const st=async id=>(await q(`select lifecycle_status s from public.batches where id=$1`,[id]))[0].s;
assert.equal(await st(ended),'completed');assert.equal(await st(open),'completed');
assert.equal(await st(lastDay),'running','the last day itself is still inside the term');
assert.equal(await st(noEnd),'running');assert.equal(await st(draft),'draft');assert.equal(await st(archived),'archived');
assert.equal((await q(`select public.coaching_complete_ended_batches() r`))[0].r.completed,0,'running it again changes nothing');
const grants=(await q(`select has_function_privilege('authenticated','public.coaching_complete_ended_batches()','execute') a,has_function_privilege('anon','public.coaching_complete_ended_batches()','execute') b`))[0];
assert.equal(grants.a,false);assert.equal(grants.b,false);
