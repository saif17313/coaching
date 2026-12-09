import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRecoveryBody,passwordProblem} from '../src/server/account-recovery.mjs';
test('recovery body: exact keys, 10-digit Student ID, 12-symbol code with or without dashes',()=>{
 assert.deepEqual(parseRecoveryBody({studentNumber:'1000 000 001',code:' abcd-efgh-jkmn ',password:'x'}),{studentNumber:'1000000001',code:'abcd-efgh-jkmn',password:'x'});
 assert.ok(parseRecoveryBody({studentNumber:'1000000001',code:'ABCDEFGHJKMN',password:'x'}));
 assert.equal(parseRecoveryBody({studentNumber:'1000000001',code:'ABCD-EFGH-JKM0',password:'x'}),null,'0 is not in the alphabet');
 assert.equal(parseRecoveryBody({studentNumber:'0123456789',code:'ABCDEFGHJKMN',password:'x'}),null);
 assert.equal(parseRecoveryBody({studentNumber:'1000000001',code:'ABCDEFGHJKMN',password:'x',email:'a@b.c'}),null,'no extra keys');
});
test('password policy',()=>{
 assert.equal(passwordProblem('short1'),'PASSWORD_TOO_SHORT');
 assert.equal(passwordProblem('12345678901'),'PASSWORD_ONLY_DIGITS');
 assert.equal(passwordProblem('aaaaaaaaaaaa'),'PASSWORD_TOO_SIMPLE');
 assert.equal(passwordProblem('my1000000001pass','1000000001'),'PASSWORD_CONTAINS_ID');
 assert.equal(passwordProblem('Green-river-42'),'');
 assert.equal(passwordProblem('x'.repeat(73)),'PASSWORD_INVALID');
});
