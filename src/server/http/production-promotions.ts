import 'server-only';
import {verifyActiveActor} from './production-read-adapter';
import {safeSupabaseAuthConfig} from '../browser-session.mjs';
import {cmsRpcError} from './cms-errors.mjs';
import {createPromotionsRoute} from './promotions.mjs';
async function call(name:string,token:string,args:Record<string,unknown>){
 if(!['coaching_promotions_read','coaching_promotions_write','coaching_promotions_public'].includes(name))throw Error('UNKNOWN_RPC');
 const {root,key}=safeSupabaseAuthConfig(process.env);
 const response=await fetch(new URL('/rest/v1/rpc/'+name,root),{method:'POST',headers:{apikey:key,Authorization:`Bearer ${token||key}`,'Content-Type':'application/json'},body:JSON.stringify(args),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)await cmsRpcError(response);return response.json();
}
export const teacherPromotionsRoute=createPromotionsRoute({verify:verifyActiveActor,call,mutationsEnabled:()=>process.env.COACHING_ENABLE_MUTATION_APIS==='enabled-after-db-verification'});
export async function publicPromotionsRoute(){try{return Response.json({success:true,data:await call('coaching_promotions_public','',{})},{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({success:false,error:{code:'PROMOTIONS_UNAVAILABLE'}},{status:503,headers:{'Cache-Control':'no-store'}});}}
