import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCommand,parseRead,TEACHER_READS,STUDENT_READS,managementFailure} from '../src/server/management-commands.mjs';

const op='3f0c6a4e-2b1d-4c8e-9f7a-1b2c3d4e5f60',id='0b0c6a4e-2b1d-4c8e-9f7a-1b2c3d4e5f61',id2='1b0c6a4e-2b1d-4c8e-9f7a-1b2c3d4e5f62';
const base={studentIds:[id],batchId:id,periods:['2027-01'],feeKind:'monthly',mode:'off',valueKind:null,valueMinor:null,reason:'Scholarship'};

test('student month fee: off / set / discount shapes',()=>{
 assert.equal(parseCommand('student-month-fee',base,op).rpc,'coaching_set_student_month_fee');
 assert.deepEqual(parseCommand('student-month-fee',{...base,studentIds:[id,id2],periods:['2027-01','2027-02']},op).args.p_periods,['2027-01','2027-02']);
 assert.equal(parseCommand('student-month-fee',{...base,mode:'set',valueKind:'amount',valueMinor:0},op).args.p_value_minor,0);
 assert.equal(parseCommand('student-month-fee',{...base,feeKind:'exam',mode:'discount',valueKind:'percent',valueMinor:25},op).args.p_value_kind,'percent');
 assert.throws(()=>parseCommand('student-month-fee',{...base,mode:'discount',valueKind:'percent',valueMinor:101},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('student-month-fee',{...base,mode:'set',valueKind:'percent',valueMinor:50},op),/INVALID_INPUT/,'set is an amount');
 assert.throws(()=>parseCommand('student-month-fee',{...base,valueMinor:100},op),/INVALID_INPUT/,'off takes no value');
 assert.throws(()=>parseCommand('student-month-fee',{...base,studentIds:[id,id]},op),/INVALID_INPUT/,'duplicate students');
 assert.throws(()=>parseCommand('student-month-fee',{...base,periods:['2027-13']},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('student-month-fee',{...base,periods:[]},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('student-month-fee',{...base,reason:'x'},op),/INVALID_INPUT/);
 assert.throws(()=>parseCommand('student-month-fee',{...base,extra:1},op),/INVALID_INPUT/);
 assert.equal(parseCommand('student-month-fee-cancel',{id},op).args.p_id,id);
});

test('batch exam fee command and reads',()=>{
 assert.equal(parseCommand('batch-exam-fee',{batchId:id,effectiveFrom:'2027-01',examFeeMinor:20000,reason:''},op).args.p_exam_fee_minor,20000);
 assert.throws(()=>parseCommand('batch-exam-fee',{batchId:id,effectiveFrom:'2027-01',examFeeMinor:-1,reason:''},op),/INVALID_INPUT/);
 assert.equal(parseRead(TEACHER_READS,'batch-exam-fee',new URLSearchParams({batchId:id})).rpc,'coaching_batch_exam_fee');
 assert.equal(parseRead(TEACHER_READS,'student-fee-grid',new URLSearchParams({studentId:id,year:'2027'})).args.p_year,2027);
 assert.throws(()=>parseRead(TEACHER_READS,'student-fee-grid',new URLSearchParams({studentId:id,year:'27'})),/INVALID_FILTER/);
 assert.ok(!Object.hasOwn(STUDENT_READS,'student-fee-grid'),'staff only');
 assert.deepEqual(managementFailure(400,{message:'CANNOT_RAISE_BILLED_FEE'}),{status:409,code:'CANNOT_RAISE_BILLED_FEE'});
});
