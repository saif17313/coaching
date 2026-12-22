import {passwordProblem} from './account-recovery.mjs';
import {studentNewPasswordProblem} from '../shared/student-password.mjs';
export const STAFF_PASSWORD_MIN=12;
/** Same rules as everywhere else: Students 8+ characters (never name + Student ID or the plain ID); staff 12+ and not trivial. */
export function ownPasswordProblem(role,password,studentNumbers=[],fullName=''){
 if(role==='teacher'){
  if(typeof password==='string'&&password.length<STAFF_PASSWORD_MIN)return 'STAFF_PASSWORD_TOO_SHORT';
  return passwordProblem(password)||null;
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
