import {studentTemporaryPassword} from '@/server/student-temporary-password.mjs';
import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {safeSupabaseAuthConfig} from '@/server/browser-session.mjs';
import {authAdminHeaders} from '@/server/auth-admin-headers.mjs';
import {createStudentInstantLogin} from '@/server/student-password-reset.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
function admin(){const {root}=safeSupabaseAuthConfig(process.env),headers=authAdminHeaders(process.env.SUPABASE_AUTH_ADMIN_KEY);if(!headers)throw Error('AUTH_ADMIN_NOT_CONFIGURED');return {root,headers};}
const handler=createStudentInstantLogin({verify:verifyActiveActor,enabled:()=>process.env.COACHING_ENABLE_MUTATION_APIS==='enabled-after-db-verification',
 readUser:async id=>{const {root,headers}=admin();const r=await fetch(new URL('/auth/v1/admin/users/'+id,root),{headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});if(r.status===404)return null;if(!r.ok)throw Error('AUTH_UNAVAILABLE');return r.json();},
 createUser:async(body,operation)=>{const {root,headers}=admin();const r=await fetch(new URL('/auth/v1/admin/users',root),{method:'POST',headers,body:JSON.stringify({...body,password:studentTemporaryPassword(process.env.SUPABASE_AUTH_ADMIN_KEY,body.id,operation)}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('AUTH_UNAVAILABLE');return r.json();},
 prepare:async(token,id,operation,complete)=>{
  const {root,key}=safeSupabaseAuthConfig(process.env);
  const response=await fetch(new URL('/rest/v1/rpc/coaching_student_instant_login',root),{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({p_student_id:id,p_operation_id:operation,p_complete:complete}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  const body=await response.json();if(!response.ok)throw Error(['STUDENT_ALREADY_HAS_LOGIN','LOGIN_INVITE_PENDING','STUDENT_NOT_ACTIVE','STUDENT_ID_REQUIRED','IDEMPOTENCY_CONFLICT','FORBIDDEN'].includes(body?.message)?body.message:'LOGIN_UNAVAILABLE');return body;
 }});
export async function POST(request:Request,{params}:{params:Promise<{studentId:string}>}){return handler(request,(await params).studentId);}
