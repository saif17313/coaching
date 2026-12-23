/** Teacher menu: main options with their sub-pages (sidebar dropdowns, hub pages and the phone "More" sheet). */
export type NavGroup={id:string;label:string;icon:string;intro:string;items:{id:string;hint:string}[]};
export const TEACHER_GROUPS:NavGroup[]=[
 {id:'overview',label:'Overview',icon:'overview',intro:'',items:[{id:'overview',hint:'Today at a glance'}]},
 {id:'students',label:'Students',icon:'students',intro:'Admit Students and find their records.',items:[
  {id:'students',hint:'Find a Student, see profile, batches and fees'},{id:'admission',hint:'Admit a new Student in one form'}]},
 {id:'classes',label:'Batches & classes',icon:'batches',intro:'Batches, subjects, syllabus, routine, study materials and notices.',items:[
  {id:'batches',hint:'Create and manage batches'},{id:'subjects',hint:'Subjects of a batch'},{id:'syllabus',hint:'Chapters and completion'},
  {id:'routine',hint:'Weekly class routine'},{id:'timetable',hint:'Every batch for the week, with time changes'},{id:'calendar',hint:'Holidays, exams and events'},{id:'materials',hint:'PDF notes by chapter'},{id:'announcements',hint:'Notices for a batch'},{id:'notices',hint:'Class off and other notices by portal, WhatsApp and SMS'}]},
 {id:'exams',label:'Exams & results',icon:'exams',intro:'Exams, marks, results, assignments and question papers.',items:[
  {id:'exams',hint:'Schedule exams and enter marks'},{id:'results',hint:'Publish results'},{id:'assignments',hint:'Homework and submissions'},{id:'questions',hint:'Question bank, papers, OMR scanning and practice'}]},
 {id:'payments',label:'Payments',icon:'collect',intro:'Collect fees, see every payment and what is still due.',items:[
  {id:'collect',hint:'Take a payment and print the receipt'},{id:'ledger',hint:'Every payment received, with receipts'},{id:'dues',hint:'Who still has to pay'},
  {id:'fees',hint:'Every way to change a fee, in one place'},{id:'verify-payments',hint:'Check bKash / bank payments'},{id:'plans',hint:'Monthly fee for each batch'},{id:'cashclose',hint:'Count the cash at day end'},
  {id:'finance',hint:'Income, expenses and reports'},{id:'expenses',hint:'Record office expenses'}]},
 {id:'website',label:'Website',icon:'website',intro:'',items:[{id:'website',hint:'Edit the public website'}]},
 {id:'admin',label:'Settings',icon:'settings',intro:'Centre settings and the activity log.',items:[{id:'settings',hint:'Admission rules, SMS, alerts and more'},{id:'audit',hint:'Who changed what'}]},
];
/** Pages taken out of the teacher menu (sidebar, hub pages and the phone "More" sheet) to keep it simple.
 * Their pages, routes and data stay: links from other pages (Overview shortcuts, Today panel, ID scan links, the phone alerts bell) still open them.
 * Kept here so they can be reviewed later: ID cards & QR, Attendance, Alerts & follow-up. */
export const HIDDEN_TEACHER_PAGES:readonly string[]=['idcards','attendance','alerts'];
/** Pages only an admin teacher sees; the server refuses their data to staff accounts too (src/server/staff-access.mjs). */
export const ADMIN_ONLY_TEACHER_PAGES:readonly string[]=['ledger','verify-payments','plans','fees','finance','expenses','audit'];
export type TeacherAccess='admin'|'staff';
/** The menu for this account: staff accounts lose the admin-only pages (and any group left empty). */
export const teacherGroupsFor=(access:TeacherAccess|undefined):NavGroup[]=>access==='admin'?TEACHER_GROUPS:
 TEACHER_GROUPS.map(g=>({...g,items:g.items.filter(i=>!ADMIN_ONLY_TEACHER_PAGES.includes(i.id))})).filter(g=>g.items.length>0);
export const groupOfPage=(pageId:string)=>TEACHER_GROUPS.find(g=>g.items.some(i=>i.id===pageId));
