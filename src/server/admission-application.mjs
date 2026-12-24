/** Website admission form: strict parsing (exact keys, lengths, no control characters) and simple bot checks. */
const CONTROL=/[\x00-\x1f\x7f]/,NOTE_CONTROL=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const APPLY_GENDERS=['male','female','other'];
export const APPLY_RELATIONS=['Father','Mother','Brother','Sister','Other'];
const KEYS=['studentName','gender','className','schoolName','studentPhone','guardianName','relationship','guardianMobile','batchId','note','website','startedAt'];
const line=(v,max,min=0)=>typeof v==='string'&&v.length<=max&&v.trim().length>=min&&!CONTROL.test(v);
/** Bangladesh mobile in 11 digits ("+880 1712-345678" → "01712345678"), or null. */
export function bdMobile(v){if(typeof v!=='string'||v.length>20)return null;let d=v.replace(/[\s-]/g,'');if(d.startsWith('+88'))d=d.slice(3);else if(d.startsWith('88')&&d.length===13)d=d.slice(2);return /^01[3-9]\d{8}$/.test(d)?d:null;}
/** Returns the clean application, 'BOT' for a filled honeypot or a too-fast form, or null when invalid. */
export function parseApplication(input,now=Date.now()){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!KEYS.includes(k)))return null;
 const b=input;
 if(b.website!==undefined&&b.website!=='')return 'BOT';
 if(!Number.isSafeInteger(b.startedAt)||now-b.startedAt<5000||now-b.startedAt>6*3600000)return 'BOT';
 const guardianMobile=bdMobile(b.guardianMobile),studentPhone=b.studentPhone?bdMobile(b.studentPhone):'';
 if(!line(b.studentName,120,2)||!APPLY_GENDERS.includes(b.gender)||!line(b.className,40,1)||!line(b.schoolName??'',160)
  ||studentPhone===null||!line(b.guardianName,120,2)||!APPLY_RELATIONS.includes(b.relationship)||!guardianMobile
  ||typeof b.batchId!=='string'||!UUID.test(b.batchId)||!(b.note===undefined||(typeof b.note==='string'&&b.note.length<=500&&!NOTE_CONTROL.test(b.note))))return null;
 // Links are the usual spam payload: an application does not need them.
 if(/https?:\/\/|www\.|\[url/i.test([b.studentName,b.schoolName,b.guardianName,b.note].join(' ')))return null;
 return {studentName:b.studentName.trim(),gender:b.gender,className:b.className.trim(),schoolName:(b.schoolName??'').trim(),studentPhone,
  guardianName:b.guardianName.trim(),relationship:b.relationship,guardianMobile,batchId:b.batchId,note:(b.note??'').trim()};
}
