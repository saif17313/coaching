import {studentTemporaryPassword} from '@/server/student-temporary-password.mjs';
import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {safeSupabaseAuthConfig} from '@/server/browser-session.mjs';
import {authAdminHeaders} from '@/server/auth-admin-headers.mjs';
import {createStudentPasswordReset} from '@/server/student-password-reset.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function authUser(id:string,body?:unknown){
 const {root}=safeSupabaseAuthConfig(process.env),headers=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);
 if(!headers)throw Error('AUTH_ADMIN_NOT_CONFIGURED');
 const response=await fetch(new URL('/auth/v1/admin/users/'+id,root),{method:body?'PUT':'GET',headers,...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('AUTH_UNAVAILABLE');return response.json();
}
const reset=createStudentPasswordReset({verify:verifyActiveActor,enabled:()=>process.env.COACHING_ENABLE_MUTATION_APIS==='enabled-after-db-verification',readUser:authUser,updateUser:(id,raw)=>{const body=raw as {app_metadata:{student_reset_operation:string}};return authUser(id,{...body,password:studentTemporaryPassword(process.env.SUPABASE_AUTH_ADMIN_KEY,id,body.app_metadata.student_reset_operation)});},
 prepare:async(token,id,operation,complete)=>{
  const {root,key}=safeSupabaseAuthConfig(process.env);
  const response=await fetch(new URL('/rest/v1/rpc/coaching_student_password_reset',root),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({p_student_id:id,p_operation_id:operation,p_complete:complete}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  const body=await response.json();if(!response.ok)throw Error(['STUDENT_LOGIN_REQUIRED','IDEMPOTENCY_CONFLICT','RESET_RATE_LIMIT','FORBIDDEN'].includes(body?.message)?body.message:'RESET_UNAVAILABLE');return body;
 }
});
export async function POST(request:Request,{params}:{params:Promise<{studentId:string}>}){return reset(request,(await params).studentId);}
