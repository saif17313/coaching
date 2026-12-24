import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');

test('a Student sees all their self-exam marks on one page, linked from the menu and from Results',()=>{
 const page=read('src/app/student/self-exams/results/page.tsx');
 assert.match(page,/attemptsOfStudent\(createAdminClient\(\), profile\.id\)/,'only the signed-in Student\'s own sheets');
 assert.match(page,/destination !== "STUDENT_DASHBOARD"/);
 assert.match(read('src/app/student/layout.tsx'),/href: "\/student\/self-exams\/results"/);
 assert.match(read('src/components/portal/StudentExperience.tsx'),/href="\/student\/self-exams\/results"/);
});

test('a teacher sees one Student\'s self-exam marks from that Student\'s Results tab, inside the teacher-only exam area',()=>{
 const page=read('src/app/portal/exam-studio/students/[studentId]/page.tsx');
 assert.match(page,/attemptsOfStudent\(admin, studentId\)/);
 assert.match(page,/attemptDetail\(admin, attempt, studentId,/,'a sheet opens only for this Student');
 assert.match(page,/student\.role !== "student"/);
 // the exam-studio layout already sends anyone but a teacher back to /portal
 assert.match(read('src/app/portal/exam-studio/layout.tsx'),/if \(destination !== "TEACHER_DASHBOARD"\) redirect\("\/portal"\)/);
 assert.match(read('src/components/portal/StudentOverview.tsx'),/\/portal\/exam-studio\/students\/\$\{studentId\}/);
});
