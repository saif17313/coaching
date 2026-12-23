import {validAccessToken} from '../browser-session.mjs';
/** A temporary Auth/DB failure must not be reported as an expired session. */
/** accessOf (optional): 'admin' | 'staff' for a teacher token; a failed lookup reports the session as unavailable. */
export function createBrowserSessionRead({verify,tokenOf,accessOf}){
 return async request=>{
  const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'},send=(status,body)=>Response.json(body,{status,headers});
  if(request.method!=='GET')return send(405,{success:false,error:{code:'METHOD_NOT_ALLOWED'}});
  // No session cookie is the normal signed-out state, not an error (a 401 here showed up as a console error on the login page).
  const token=tokenOf(request);if(!validAccessToken(token))return send(200,{success:true,data:null});
  try{
   const actor=await verify(token);
   if(actor?.verified!==true||!['teacher','student'].includes(actor.role)||actor.accountStatus!=='active'||typeof actor.userId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actor.userId))throw Error('INVALID_ACTOR');
   const access=actor.role==='teacher'&&accessOf?await accessOf(token):null;
   return send(200,{success:true,data:{role:actor.role,userId:actor.userId,...(access==='admin'||access==='staff'?{access}:{}),...(actor.mustChangePassword?{mustChangePassword:true}:{})}});
  }catch(error){
   const status=error?.httpStatus??error?.status;
   if(status===401)return send(401,{success:false,error:{code:'SESSION_EXPIRED'}});
   if(status===403)return send(403,{success:false,error:{code:'ACCOUNT_ACCESS_DENIED'}});
   return send(503,{success:false,error:{code:'SESSION_SERVICE_UNAVAILABLE'}});
  }
 };
}
