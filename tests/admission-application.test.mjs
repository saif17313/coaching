import test from 'node:test';
import assert from 'node:assert/strict';
import {parseApplication,bdMobile} from '../src/server/admission-application.mjs';
import {parseCommand,parseRead,TEACHER_COMMANDS,TEACHER_READS} from '../src/server/management-commands.mjs';

const ok={studentName:'Rafi Ahmed',gender:'male',className:'Class 9',schoolName:'',studentPhone:'',guardianName:'Karim Ahmed',relationship:'Father',
 guardianMobile:'+880 1712-345678',batchId:'1b2c3d4e-5f60-4a1b-8c2d-3e4f5a6b7c8d',note:'',website:'',startedAt:Date.now()-30000};
test('website admission form: clean input, honeypot and too-fast forms are bots, junk is refused',()=>{
 assert.equal(bdMobile('01712345678'),'01712345678');assert.equal(bdMobile('8801712345678'),'01712345678');assert.equal(bdMobile('0171234567'),null);
 assert.equal(parseApplication(ok)?.guardianMobile,'01712345678');
 assert.equal(parseApplication({...ok,website:'x'}),'BOT');
 assert.equal(parseApplication({...ok,startedAt:Date.now()-1000}),'BOT');
 assert.equal(parseApplication({...ok,extra:1}),null);
 assert.equal(parseApplication({...ok,guardianMobile:'12345'}),null);
 assert.equal(parseApplication({...ok,note:'visit http://spam.example'}),null);
 assert.equal(parseApplication({...ok,gender:'x'}),null);
});
test('office reads and decides applications with exact keys',()=>{
 const q=new URLSearchParams({status:'pending',limit:'30',offset:'0'});
 assert.equal(parseRead(TEACHER_READS,'admission-applications',q).rpc,'coaching_admission_application_list');
 const op='9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
 assert.deepEqual(parseCommand('admission-application-decide',{applicationId:ok.batchId,action:'admitted',studentId:op},op).args,
  {p_application_id:ok.batchId,p_action:'admitted',p_student_id:op,p_reason:'',p_operation_id:op});
 assert.throws(()=>parseCommand('admission-application-decide',{applicationId:ok.batchId,action:'admitted'},op));
 assert.ok(TEACHER_COMMANDS['admission-intake']);
});
