import test from 'node:test';
import assert from 'node:assert/strict';
import {readApiJson, MAX_UPLOAD_BYTES} from '../src/client/api-response.mjs';

test('plain-text hosting upload rejection produces useful size guidance', async () => {
 await assert.rejects(readApiJson(new Response('Request Entity Too Large', {status:413})), /4 MB.*Compress/);
});
test('HTML gateway errors and broken JSON do not expose parser errors or server content', async () => {
 for (const response of [new Response('<html>private upstream details</html>', {status:502}), new Response('{broken', {status:200})]) {
  await assert.rejects(readApiJson(response), error => {
   assert.doesNotMatch(error.message, /Unexpected token|JSON|private upstream/);
   assert.match(error.message, /Refresh/);
   return true;
  });
 }
});
test('authentication, rate limits and JSON upload errors have actionable messages', async () => {
 for (const [status, expected] of [[401,/sign in again/],[429,/wait a moment/],[413,/4 MB/]]) {
  await assert.rejects(readApiJson(Response.json({success:false,error:{code:'UNKNOWN'}},{status})), expected);
 }
});
test('valid envelopes and domain-specific error contracts are preserved', async () => {
 const success={success:true,data:{id:'example'}};
 assert.deepEqual(await readApiJson(Response.json(success)), success);
 const error={success:false,error:{code:'BATCH_CODE_EXISTS'}};
 assert.deepEqual(await readApiJson(Response.json(error,{status:409}),{rejectHttpErrors:false}),error);
 assert.equal(MAX_UPLOAD_BYTES,4_000_000);
});
