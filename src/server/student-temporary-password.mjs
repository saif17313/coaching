import {createHmac} from 'node:crypto';
import {authAdminHeaders} from './auth-admin-headers.mjs';
import {isUuid} from './student-login-link.mjs';
import {matchesFirstLogin} from '../shared/student-password.mjs';
/** ID is a one-time portal credential; Supabase retains its strong-password policy. */
export function studentTemporaryPassword(secret,studentId,operation){
 if(!authAdminHeaders(secret)||!isUuid(studentId)||!isUuid(operation))throw Error('INVALID_RESET_CONFIGURATION');
 return 'Ec!'+createHmac('sha256',secret).update('student-reset:v1:'+studentId+':'+operation).digest('base64url')+'9aA!';
}
export async function resolveTemporaryPassword(number,{root,adminKey,fetchImpl=fetch,typed=number}){
 const headers=authAdminHeaders(adminKey);if(!headers)throw Error('AUTH_UNAVAILABLE');
 const response=await fetchImpl(new URL('/rest/v1/rpc/coaching_student_temporary_login',root),{method:'POST',headers,body:JSON.stringify({p_student_number:number}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('AUTH_UNAVAILABLE');const data=await response.json();
 if(!data)return typed; // Normal Auth rejection; never disclose whether an ID exists.
 // Only the first-login password (name + ID, or the plain ID from older resets) unlocks the per-operation secret.
 if(!matchesFirstLogin(typed,data.fullName??'',number))return typed;
 return studentTemporaryPassword(adminKey,data.studentId,data.operationId);
}
