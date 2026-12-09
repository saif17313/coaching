export const CODE_PATTERN:RegExp;
export function passwordProblem(password:unknown,studentNumber?:string):''|'PASSWORD_INVALID'|'PASSWORD_TOO_SHORT'|'PASSWORD_ONLY_DIGITS'|'PASSWORD_TOO_SIMPLE'|'PASSWORD_CONTAINS_ID';
export function parseRecoveryBody(input:unknown):{studentNumber:string;code:string;password:string}|null;
