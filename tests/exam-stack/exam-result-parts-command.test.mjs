import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCommand} from '../../src/server/management-commands.mjs';

const ex='11111111-1111-4111-8111-111111111111',st='22222222-2222-4222-8222-222222222222',op='33333333-3333-4333-8333-333333333333';
const rejects=(body)=>assert.throws(()=>parseCommand('exam-result-parts',body,op));

test('exam-result-parts sends MCQ and CQ parts to coaching_record_exam_result_parts',()=>{
 const c=parseCommand('exam-result-parts',{examId:ex,studentId:st,attendance:'attempted',mcq:30,cq:45.5,remarks:' good '},op);
 assert.equal(c.rpc,'coaching_record_exam_result_parts');
 assert.deepEqual(c.args,{p_exam_id:ex,p_student_id:st,p_attendance:'attempted',p_mcq:30,p_cq:45.5,p_remarks:'good',p_operation_id:op});
 assert.equal(parseCommand('exam-result-parts',{examId:ex,studentId:st,attendance:'attempted',mcq:null,cq:12},op).args.p_mcq,null,'one part may be left empty');
 assert.equal(parseCommand('exam-result-parts',{examId:ex,studentId:st,attendance:'absent',mcq:null,cq:null},op).args.p_attendance,'absent');
});

test('exam-result-parts refuses bad parts',()=>{
 rejects({examId:ex,studentId:st,attendance:'attempted',mcq:null,cq:null});
 rejects({examId:ex,studentId:st,attendance:'absent',mcq:1,cq:null});
 rejects({examId:ex,studentId:st,attendance:'attempted',mcq:-1,cq:2});
 rejects({examId:ex,studentId:st,attendance:'attempted',mcq:1.234,cq:2});
 rejects({examId:ex,studentId:st,attendance:'attempted',mcq:'5',cq:2});
 rejects({examId:ex,studentId:st,attendance:'attempted',mcq:5,cq:2,marks:7});
 rejects({examId:'x',studentId:st,attendance:'attempted',mcq:5,cq:2});
});
