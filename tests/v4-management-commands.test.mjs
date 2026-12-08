import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCommand,parseRead,TEACHER_READS,STUDENT_READS,TOKEN,BODY_LIMITS} from '../src/server/management-commands.mjs';

const op='3f0c6a4e-2b1d-4c8e-9f7a-1b2c3d4e5f60',id='0b0c6a4e-2b1d-4c8e-9f7a-1b2c3d4e5f61',tok='a'.repeat(43);

test('V4 commands parse with exact keys and reject extras',()=>{
 assert.equal(parseCommand('attendance-scan',{token:tok},op).args.p_session_id,null);
 assert.equal(parseCommand('attendance-scan',{token:tok,sessionId:id},op).args.p_session_id,id);
 assert.throws(()=>parseCommand('attendance-scan',{token:'short'},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('attendance-scan',{token:tok,extra:1},op),/INVALID_INPUT/);
 assert.equal(parseCommand('attendance-mark',{sessionId:id,marks:[{studentId:id,status:'present',expectedRevision:0}]},op).rpc,'coaching_attendance_mark');
 assert.throws(()=>parseCommand('attendance-mark',{sessionId:id,marks:[{studentId:id,status:'here'}]},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('attendance-mark',{sessionId:id,marks:[{studentId:id,status:'present'},{studentId:id,status:'absent'}]},op),/INVALID_INPUT/,'duplicate student rejected');
 assert.equal(parseCommand('attendance-finalize',{sessionId:id,unmarked:'absent'},op).args.p_unmarked,'absent');
 assert.equal(parseCommand('settings-write',{key:'attendance',patch:{graceMinutes:5},revision:0},op).args.p_key,'attendance');
 assert.throws(()=>parseCommand('settings-write',{key:'secrets',patch:{a:1},revision:0},op),/INVALID_INPUT/);
 assert.equal(parseCommand('id-token',{studentId:id,action:'reissue',reason:'Lost card'},op).args.p_action,'reissue');
 assert.equal(parseCommand('paper-grade',{setId:id,examId:id,studentId:id,answers:[0,-1,3],submit:false},op).args.p_answers.length,3);
 assert.throws(()=>parseCommand('paper-grade',{setId:id,examId:id,studentId:id,answers:[4],submit:false},op),/INVALID_INPUT/);
});

test('V4 reads: token/code lookups and role separation',()=>{
 assert.ok(TOKEN.test(tok));assert.ok(!TOKEN.test('<script>'));
 assert.equal(parseRead(TEACHER_READS,'set-key',new URLSearchParams({token:tok})).args.p_token,tok);
 assert.equal(parseRead(TEACHER_READS,'set-key',new URLSearchParams({code:'AB12CD34EF'})).args.p_code,'AB12CD34EF');
 assert.throws(()=>parseRead(TEACHER_READS,'set-key',new URLSearchParams({token:tok,code:'AB12CD34EF'})),/INVALID_FILTER/);
 assert.equal(parseRead(TEACHER_READS,'resolve-token',new URLSearchParams({token:tok})).rpc,'coaching_resolve_student_token');
 assert.equal(parseRead(STUDENT_READS,'attendance-summary',new URLSearchParams()).args.p_student_id,null,'students only ever read their own summary');
 assert.throws(()=>parseRead(STUDENT_READS,'questions',new URLSearchParams({batchId:id})),/UNKNOWN_ACTION/);
 assert.throws(()=>parseRead(STUDENT_READS,'set-key',new URLSearchParams({token:tok})),/UNKNOWN_ACTION/);
 assert.ok(BODY_LIMITS['question-import']>BODY_LIMITS['question-write']);
});
