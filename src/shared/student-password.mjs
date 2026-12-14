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
/** Owner rule (2026-12-14): the Student's own password at first sign-in needs at least 8 characters of any kind,
 * and must not be the old (first-login) password: name + Student ID, or the plain Student ID. */
export const STUDENT_PASSWORD_MIN=8;
export function studentNewPasswordProblem(password,{fullName='',studentNumber=''}={}){
 if(typeof password!=='string')return 'INVALID_INPUT';
 if(password.length>128)return 'PASSWORD_TOO_LONG';
 if([...password.trim()].length<STUDENT_PASSWORD_MIN)return 'PASSWORD_TOO_SHORT';
 if(studentNumber&&matchesFirstLogin(password,fullName,studentNumber))return 'SAME_AS_OLD_PASSWORD';
 return null;
}
