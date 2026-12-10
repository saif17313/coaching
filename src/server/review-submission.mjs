/** Website review form: strict parsing (exact keys, lengths, no control characters) and simple bot checks. */
const CONTROL=/[\x00-\x1f\x7f]/,BODY_CONTROL=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
export const REVIEW_RELATIONS=['Student','Father','Mother','Guardian','Parent'];
const KEYS=['author','relationship','studentContext','rating','title','body','contact','website','startedAt'];
const line=(v,max,min=0)=>typeof v==='string'&&v.length<=max&&v.trim().length>=min&&!CONTROL.test(v);
/** Returns the clean review, 'BOT' for a filled honeypot or a too-fast form, or null when invalid. */
export function parseReviewBody(input,now=Date.now()){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!KEYS.includes(k)))return null;
 const b=input;
 if(b.website!==undefined&&b.website!=='')return 'BOT';
 if(!Number.isSafeInteger(b.startedAt)||now-b.startedAt<4000||now-b.startedAt>6*3600000)return 'BOT';
 if(!line(b.author,80,2)||!REVIEW_RELATIONS.includes(b.relationship)||!line(b.studentContext??'',80)||!Number.isInteger(b.rating)||b.rating<1||b.rating>5
  ||!line(b.title??'',100)||typeof b.body!=='string'||b.body.trim().length<20||b.body.length>800||BODY_CONTROL.test(b.body)
  ||!(b.contact===undefined||b.contact===''||(typeof b.contact==='string'&&/^[0-9+\- ]{6,30}$/.test(b.contact))))return null;
 // Links are the usual spam payload: a review does not need them.
 if(/https?:\/\/|www\.|\[url/i.test(b.body+b.title))return null;
 return {author:b.author.trim(),relationship:b.relationship,studentContext:(b.studentContext??'').trim(),rating:b.rating,title:(b.title??'').trim(),body:b.body.trim(),contact:(b.contact??'').trim()};
}
