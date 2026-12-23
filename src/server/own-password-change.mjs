import {studentNewPasswordProblem} from '../shared/student-password.mjs';
/** Owner rule (2026-12-23): teacher and staff passwords need only 8+ characters of any kind (digits only is fine). */
export const STAFF_PASSWORD_MIN=8;
/** Students 8+ characters (never name + Student ID or the plain ID); teachers and staff 8+ characters of any kind. */
export function ownPasswordProblem(role,password,studentNumbers=[],fullName=''){
 if(role==='teacher'){
  if(typeof password!=='string')return 'PASSWORD_INVALID';
  if(password.length<STAFF_PASSWORD_MIN)return 'STAFF_PASSWORD_TOO_SHORT';
  // Supabase Auth keeps at most 72 bytes of a password.
  if(new TextEncoder().encode(password).length>72||/[\x00-\x1f\x7f]/.test(password))return 'PASSWORD_INVALID';
  return null;
 }
 const shape=studentNewPasswordProblem(password);if(shape)return shape;
 for(const studentNumber of studentNumbers){const same=studentNewPasswordProblem(password,{fullName,studentNumber});if(same)return same;}
 return null;
}
/** Changes the signed-in person's own password with their own session (no admin key). Returns null, or the refusal to send back. */
export async function updateOwnPassword({root,key,token,userId,password,fetchImpl=fetch}){
 const response=await fetchImpl(new URL('/auth/v1/user',root),{method:'PUT',headers:{apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({password}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
 const body=await response.json().catch(()=>null);
 if(response.ok)return body?.id===userId?null:{status:502,code:'AUTH_UPDATE_UNCONFIRMED'};
 const reason=body?.error_code??body?.code;
 if(reason==='same_password')return {status:400,code:'SAME_AS_CURRENT_PASSWORD'};
 if(reason==='reauthentication_needed')return {status:409,code:'SIGN_IN_AGAIN_FIRST'};
 if(response.status===422)return {status:400,code:'AUTH_POLICY_STRICTER'};
 if(response.status===401||response.status===403)return {status:401,code:'UNAUTHORIZED'};
 return {status:503,code:'AUTH_UNAVAILABLE'};
}
