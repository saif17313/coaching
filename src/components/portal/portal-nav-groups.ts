/** Teacher menu: main options with their sub-pages (sidebar dropdowns, hub pages and the phone "More" sheet). */
/** `more`: a page kept out of the way under the option's "আরও" (hub page, sidebar and phone sheet), never removed. */
export type NavGroup={id:string;label:string;icon:string;intro:string;items:{id:string;hint:string;more?:boolean}[]};
export const TEACHER_GROUPS:NavGroup[]=[
 {id:'overview',label:'Overview',icon:'overview',intro:'',items:[{id:'overview',hint:'Today at a glance'}]},
 {id:'students',label:'Students',icon:'students',intro:'Admit Students and find their records.',items:[
  {id:'students',hint:'Find a Student, see profile, batches and fees'},{id:'admission',hint:'Admit a new Student in one form'}]},
 {id:'classes',label:'Batches & classes',icon:'batches',intro:'Batches, subjects, syllabus, routine, study materials and notices.',items:[
  {id:'batches',hint:'Create and manage batches'},{id:'subjects',hint:'Subjects of a batch'},{id:'syllabus',hint:'Chapters and completion'},
  {id:'routine',hint:'Weekly class routine'},{id:'timetable',hint:'Every batch for the week, with time changes'},{id:'calendar',hint:'Holidays, exams and events'},{id:'materials',hint:'PDF notes by chapter'},{id:'announcements',hint:'Notices for a batch'},{id:'notices',hint:'Class off and other notices by portal, WhatsApp and SMS'}]},
 {id:'exams',label:'Exams & results',icon:'exams',intro:'',items:[{id:'questions',hint:'Exams, marks, results, question bank, OMR scanning and practice'}]},
 // Payments for staff (owner, 2026-12-26): three jobs (take money, who owes, day-end count) and, for the admin, fees.
 // The rest stays, under "আরও".
 {id:'payments',label:'পেমেন্ট',icon:'collect',intro:'টাকা নিন, কার বকেয়া দেখুন, দিন শেষে হিসাব মিলান।',items:[
  {id:'collect',hint:'ফি নিয়ে রসিদ দিন'},{id:'dues',hint:'এই মাসে কে এখনো টাকা দেয়নি'},{id:'cashclose',hint:'দিন শেষে হাতের টাকা মিলান'},
  {id:'fees',hint:'কারো ফি বাড়ানো, কমানো বা মাফ করা'},
  {id:'ledger',hint:'সব পেমেন্ট আর রসিদ',more:true},{id:'verify-payments',hint:'বিকাশ বা ব্যাংকের টাকা মিলান',more:true},
  {id:'plans',hint:'প্রতি ব্যাচের মাসিক ফি',more:true},{id:'finance',hint:'আয়, খরচ আর রিপোর্ট',more:true},{id:'expenses',hint:'অফিসের খরচ লিখুন',more:true},
  {id:'dues-batch',hint:'এক ব্যাচের সব বকেয়া, মাফ করা',more:true}]},
 {id:'website',label:'Website',icon:'website',intro:'',items:[{id:'website',hint:'Edit the public website'}]},
 {id:'admin',label:'Settings',icon:'settings',intro:'Centre settings and the activity log.',items:[{id:'settings',hint:'Admission rules, SMS, alerts and more'},{id:'audit',hint:'Who changed what'}]},
];
/** Pages taken out of the teacher menu (sidebar, hub pages and the phone "More" sheet) to keep it simple.
 * Their pages, routes and data stay: links from other pages (Overview shortcuts, Today panel, ID scan links, the phone alerts bell) still open them.
 * Kept here so they can be reviewed later: ID cards & QR, Attendance, Alerts & follow-up. */
export const HIDDEN_TEACHER_PAGES:readonly string[]=['idcards','attendance','alerts'];
/** Student pages taken out of the Student menu (owner 2026-12-24: hide My attendance and My ID card, like the teacher side).
 * The page and its data stay: an absence alert still opens it. */
// My payments showed the same page as My dues, so the menu keeps one (My dues) for both.
export const HIDDEN_STUDENT_PAGES:readonly string[]=['attendance','idcard','payments'];
/** Teacher pages removed (owner 2026-12-24, "remove everything old"): the old per-batch Examinations, Results and Assignments
 * pages. Exams, marks and results are all in Exams & results (the exam area); links that pointed to the old pages open it. */
export const REMOVED_TEACHER_PAGES:Readonly<Record<string,string>>={exams:'questions',results:'questions',assignments:'questions'};
/** Pages only an admin teacher sees; the server refuses their data to staff accounts too (src/server/staff-access.mjs). */
export const ADMIN_ONLY_TEACHER_PAGES:readonly string[]=['ledger','verify-payments','plans','fees','finance','expenses','audit'];
export type TeacherAccess='admin'|'staff';
/** The menu for this account: staff accounts lose the admin-only pages (and any group left empty). */
export const teacherGroupsFor=(access:TeacherAccess|undefined):NavGroup[]=>access==='admin'?TEACHER_GROUPS:
 TEACHER_GROUPS.map(g=>({...g,items:g.items.filter(i=>!ADMIN_ONLY_TEACHER_PAGES.includes(i.id))})).filter(g=>g.items.length>0);
export const groupOfPage=(pageId:string)=>TEACHER_GROUPS.find(g=>g.items.some(i=>i.id===pageId));
/** Student menu (owner 2026-12-23): about 20 pages put under 5 main options, like the teacher menu. No page is removed:
 * every page is still on its option's hub page, in the sidebar dropdown and in the phone "More" sheet. */
export const STUDENT_GROUPS:NavGroup[]=[
 {id:'home',label:'Home',icon:'dashboard',intro:'',items:[{id:'dashboard',hint:'Today at a glance'}]},
 {id:'study',label:'My classes',icon:'batches',intro:'Your batches, routine, syllabus, notes and notices.',items:[
  {id:'batches',hint:'Batches you are in'},{id:'routine',hint:'Your weekly class routine'},{id:'calendar',hint:'Holidays, exams and events'},
  {id:'subjects',hint:'Subjects, chapters and how far the class has gone'},{id:'materials',hint:'Notes and files from your teacher'},{id:'announcements',hint:'Notices for your batch'}]},
 {id:'exams',label:'Exams & results',icon:'exams',intro:'Exams, homework, results and practice.',items:[
  {id:'exams',hint:'Upcoming and past exams'},{id:'results',hint:'Your marks and rank'},
  {id:'progress',hint:'How you are doing over time'},{id:'selfexams',hint:'Practice tests you can take yourself'}]},
 {id:'fees',label:'Fees',icon:'finance',intro:'What you owe, what you paid and your statement.',items:[
  {id:'dues',hint:'Fees to pay, pay online, and payments made'},{id:'billing',hint:'Month by month statement'}]},
 {id:'me',label:'My account',icon:'profile',intro:'Your profile, admission form and messages.',items:[
  {id:'profile',hint:'Your name and password'},{id:'myform',hint:'Your admission information'},{id:'notifications',hint:'Messages from the centre'}]},
];
/** The main option a page sits under, in this menu. */
export const groupIn=(groups:readonly NavGroup[],pageId:string)=>groups.find(g=>g.items.some(i=>i.id===pageId));
