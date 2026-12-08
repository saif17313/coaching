import {validatePromotions} from '../../client/promotions.mjs';
import {cmsError,cmsFailure} from './cms-errors.mjs';
import {readSmallJsonBody} from './student-admission.mjs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Cookie, Authorization'};
const fail=(code,status)=>{throw cmsError(code,status);};
export function createPromotionsRoute({verify,call,mutationsEnabled}){
 return async request=>{try{
  if(new URL(request.url).search)fail('INVALID_QUERY',400);
  if(!['GET','POST'].includes(request.method))fail('METHOD_NOT_ALLOWED',405);
  const token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(request.headers.get('authorization')??'')?.[1];
  if(!token||token.length>8192)fail('UNAUTHORIZED',401);
  const actor=await verify(token);if(actor?.verified!==true||actor.role!=='teacher'||actor.accountStatus!=='active')fail('FORBIDDEN',403);
  let result;
  if(request.method==='GET')result=await call('coaching_promotions_read',token,{});
  else{
   if(!mutationsEnabled())fail('MUTATIONS_DISABLED',503);
   const operation=request.headers.get('idempotency-key');if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(operation??''))fail('INVALID_OPERATION_ID',400);
   const body=await readSmallJsonBody(request,32768);
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).sort().join(',')!=='action,config,expectedRevision'||!['save','publish'].includes(body.action)||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0)fail('INVALID_SETTINGS',400);
   if(body.action==='save'){try{validatePromotions(body.config);}catch{fail('INVALID_SETTINGS',400);}}else if(body.config!==null)fail('INVALID_SETTINGS',400);
   result=await call('coaching_promotions_write',token,{p_action:body.action,p_config:body.config,p_expected_revision:body.expectedRevision,p_operation_id:operation});
  }
  if(!result||!Number.isSafeInteger(result.revision))fail('UPSTREAM_DATA_INVALID',502);
  validatePromotions(result.draft);if(result.published)validatePromotions(result.published);
  return Response.json({success:true,data:result},{headers});
 }catch(error){const {status,code}=cmsFailure(error);return Response.json({success:false,error:{code}},{status,headers});}};
}
