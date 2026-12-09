/** Owner rule (2026-12-10): first-login password = last word of the Student's name + Student ID, e.g. Saif1000001003. */
export function nameKey(fullName){
 const words=String(fullName??'').normalize('NFC').replace(/[^\p{L}\p{M}\s.'-]/gu,' ').split(/[\s.'-]+/u).filter(Boolean);
 const last=words.at(-1)??'';return last?last[0].toLocaleUpperCase('en')+last.slice(1):'Student';
}
export function firstLoginPassword(fullName,studentNumber){return nameKey(fullName)+String(studentNumber);}
/** The name part is compared without regard to case; the plain Student ID is still accepted for resets issued before this rule. */
export function matchesFirstLogin(typed,fullName,studentNumber){
 if(typeof typed!=='string')return false;const t=typed.trim();
 return t===String(studentNumber)||t.toLocaleLowerCase('en')===firstLoginPassword(fullName,studentNumber).toLocaleLowerCase('en');
}
