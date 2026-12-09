import {isUuid} from './student-login-link.mjs';
import {allowedBrowserMutation} from './browser-session.mjs';

/** Ports keep authorization and partial-failure behavior independently testable. */
export function createStudentPasswordReset({verify,prepare,readUser,updateUser,enabled}){
 return async (request,studentId)=>{
  const send=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
  const deny=(status,code)=>send(status,{success:false,error:{code}});
  if(request.method!=='POST')return deny(405,'METHOD_NOT_ALLOWED');
  if(!allowedBrowserMutation({method:request.method,origin:request.headers.get('origin'),url:request.url,marker:request.headers.get('x-musa-ui'),fetchSite:request.headers.get('sec-fetch-site')}))return deny(403,'CSRF_CHECK_FAILED');
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(request.headers.get('authorization')??'')?.[1];
  if(!token)return deny(401,'UNAUTHORIZED');
  const operation=request.headers.get('idempotency-key');
  if(!isUuid(studentId)||!isUuid(operation))return deny(400,'INVALID_INPUT');
  if(request.headers.get('content-type')!=='application/json')return deny(415,'INVALID_CONTENT_TYPE');
  try{
   if((await request.text()).trim()!=='{}')return deny(400,'INVALID_INPUT');
   const actor=await verify(token);if(actor.role!=='teacher')return deny(403,'TEACHER_ONLY');
   if(!enabled())return deny(503,'MUTATIONS_DISABLED');
   const state=await prepare(token,studentId,operation,false);
   if(state?.studentId!==studentId||!(/^[1-9][0-9]{9}$/).test(state.studentNumber)||typeof state.completed!=='boolean')throw Error('UPSTREAM_DATA_INVALID');
   if(!state.completed){
    const user=await readUser(studentId);
    if(user?.id!==studentId||!user.email_confirmed_at)throw Error('STUDENT_LOGIN_REQUIRED');
    // A retry after Auth succeeded must not set the password a second time.
    if(user.app_metadata?.student_reset_operation!==operation){
     const saved=await updateUser(studentId,{password:state.studentNumber,app_metadata:{...user.app_metadata,must_change_password:true,student_reset_operation:operation}});
     if(saved?.id!==studentId||saved.app_metadata?.student_reset_operation!==operation||saved.app_metadata?.must_change_password!==true)throw Error('RESET_UNCONFIRMED');
    }
    await prepare(token,studentId,operation,true);
   }
   return send(200,{success:true,data:{studentId,studentNumber:state.studentNumber,mustChangePassword:true}});
  }catch(error){
   const status=error?.status;
   const known={STUDENT_LOGIN_REQUIRED:409,IDEMPOTENCY_CONFLICT:409,RESET_RATE_LIMIT:429,FORBIDDEN:403};
   return deny(known[error.message]??(status===401?401:status===403?403:503),known[error.message]?error.message:status===401?'UNAUTHORIZED':status===403?'FORBIDDEN':'PASSWORD_RESET_UNAVAILABLE');
  }
 };
}
