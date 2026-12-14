/**
 * U02 recovery with an office code: input validation and password policy (pure; used by the public route and tests).
 * The code itself is checked only in the database (hashed, single use, 5 attempts, 2 hours).
 */
export const CODE_PATTERN=/^[2-9A-HJKMNP-Za-hjkmnp-z]{4}-?[2-9A-HJKMNP-Za-hjkmnp-z]{4}-?[2-9A-HJKMNP-Za-hjkmnp-z]{4}$/;
const STUDENT_NUMBER=/^(?:[1-9][0-9]{3,5}|[1-9][0-9]{9})$/;
/** Returns a reason code, or '' when the password is acceptable. */
export function passwordProblem(password,studentNumber=''){
 if(typeof password!=='string')return 'PASSWORD_INVALID';
 if(password.length<10)return 'PASSWORD_TOO_SHORT';
 if(password.length>72||/[\x00-\x1f\x7f]/.test(password))return 'PASSWORD_INVALID';
 if(/^\d+$/.test(password))return 'PASSWORD_ONLY_DIGITS';
 if(new Set(password).size<5)return 'PASSWORD_TOO_SIMPLE';
 if(studentNumber&&password.includes(studentNumber))return 'PASSWORD_CONTAINS_ID';
 return '';
}
export function parseRecoveryBody(input){
 if(!input||typeof input!=='object'||Array.isArray(input))return null;
 const keys=Object.keys(input).sort().join(',');if(keys!=='code,password,studentNumber')return null;
 const studentNumber=typeof input.studentNumber==='string'?input.studentNumber.replace(/\s/g,''):'';
 const code=typeof input.code==='string'?input.code.trim():'';
 if(!STUDENT_NUMBER.test(studentNumber)||!CODE_PATTERN.test(code)||typeof input.password!=='string')return null;
 return {studentNumber,code,password:input.password};
}
