/** Which setting cards each account sees, and which go under "উন্নত" (owner, 2026-12-26).
 * Staff: their own profile and password, and the scanner phone (they scan exam papers). Everything else is the admin's;
 * the technical items are folded under "উন্নত". Nothing is removed. */
export type SettingId='me'|'staff'|'sms'|'scanner'|'features'|'demo'|'audit';
export type SettingPlan={id:SettingId;title:string;hint:string;icon:string;advanced:boolean};
const ALL:readonly (SettingPlan&{admin:boolean;advancedForAdmin:boolean})[]=[
 {id:'me',title:'আমার প্রোফাইল ও পাসওয়ার্ড',hint:'নাম, ছবি, ফোন, পাসওয়ার্ড বদল, বের হওয়া',icon:'profile',admin:false,advanced:false,advancedForAdmin:false},
 {id:'staff',title:'স্টাফ অ্যাকাউন্ট',hint:'স্টাফ যোগ করুন, বন্ধ করুন',icon:'students',admin:true,advanced:false,advancedForAdmin:false},
 {id:'sms',title:'SMS ও WhatsApp',hint:'টাকা নিলে অভিভাবককে SMS, পাঠানোর হিসাব',icon:'announcements',admin:true,advanced:false,advancedForAdmin:false},
 {id:'scanner',title:'স্ক্যানার ফোন',hint:'OMR Scanner অ্যাপ জোড়া লাগান',icon:'questions',admin:false,advanced:false,advancedForAdmin:true},
 {id:'features',title:'কোন অংশ চালু থাকবে',hint:'ভর্তি, হাজিরা, ID কার্ড, প্রশ্ন ব্যাংক… চালু বা বন্ধ',icon:'settings',admin:true,advanced:true,advancedForAdmin:true},
 {id:'demo',title:'নমুনা ডেটা',hint:'দেখানোর জন্য নমুনা ব্যাচ ও ছাত্র যোগ বা মুছা',icon:'batches',admin:true,advanced:true,advancedForAdmin:true},
 {id:'audit',title:'কে কী বদলেছে',hint:'সব বদলের খাতা',icon:'audit',admin:true,advanced:true,advancedForAdmin:true},
];
export function settingsPlan(staff:boolean):SettingPlan[]{
 return ALL.filter(c=>!staff||!c.admin).map(({id,title,hint,icon,advancedForAdmin})=>({id,title,hint,icon,advanced:staff?false:advancedForAdmin}));
}
