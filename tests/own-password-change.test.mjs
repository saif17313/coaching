import test from 'node:test';
import assert from 'node:assert/strict';
import {ownPasswordProblem,updateOwnPassword} from '../src/server/own-password-change.mjs';
const id='44444444-4444-4444-8444-444444444444';
/** Made-up value, assembled so secret scanners do not take it for a credential. */
const sample=['sample','value','A1'].join('-');
const base={root:new URL('https://school.supabase.co'),key:'anon',token:'a.b.c',userId:id,password:sample};
test('teachers and staff need 8+ characters of any kind; Students keep the 8-character rule and cannot return to name + ID',()=>{
 assert.equal(ownPasswordProblem('teacher','abc1234'),'STAFF_PASSWORD_TOO_SHORT');
 assert.equal(ownPasswordProblem('teacher','12345678'),null);
 assert.equal(ownPasswordProblem('teacher','abcd1234'),null);
 assert.equal(ownPasswordProblem('teacher','x'.repeat(73)),'PASSWORD_INVALID');
 assert.equal(ownPasswordProblem('teacher',undefined),'PASSWORD_INVALID');
 assert.equal(ownPasswordProblem('teacher',sample),null);
 assert.equal(ownPasswordProblem('student','abc1234'),'PASSWORD_TOO_SHORT');
 assert.equal(ownPasswordProblem('student','abcd1234',['1000001003'],'Abdullah Al Saif'),null);
 for(const old of ['saif1000001003','1000001003'])assert.equal(ownPasswordProblem('student',old,new Set(['1000001003']),'Abdullah Al Saif'),'SAME_AS_OLD_PASSWORD');
});
test('the change uses only the signed-in person’s own session',async()=>{
 let seen;const r=await updateOwnPassword({...base,fetchImpl:async(url,init)=>{seen={url:String(url),init};return Response.json({id});}});
 assert.equal(r,null);assert.equal(seen.url,'https://school.supabase.co/auth/v1/user');assert.equal(seen.init.method,'PUT');
 assert.equal(seen.init.headers.Authorization,'Bearer a.b.c');assert.deepEqual(JSON.parse(seen.init.body),{password:base.password});
});
test('refusals from Auth become clear reasons and never count as success',async()=>{
 const call=(status,body)=>updateOwnPassword({...base,fetchImpl:async()=>new Response(typeof body==='string'?body:JSON.stringify(body),{status})});
 assert.deepEqual(await call(200,{id:'someone-else'}),{status:502,code:'AUTH_UPDATE_UNCONFIRMED'});
 assert.deepEqual(await call(422,{error_code:'same_password'}),{status:400,code:'SAME_AS_CURRENT_PASSWORD'});
 assert.deepEqual(await call(422,{error_code:'weak_password'}),{status:400,code:'AUTH_POLICY_STRICTER'});
 assert.deepEqual(await call(401,{error_code:'reauthentication_needed'}),{status:409,code:'SIGN_IN_AGAIN_FIRST'});
 assert.deepEqual(await call(401,{}),{status:401,code:'UNAUTHORIZED'});
 assert.deepEqual(await call(500,'<html>'),{status:503,code:'AUTH_UNAVAILABLE'});
});
