import 'server-only';
import {revalidatePath,revalidateTag} from 'next/cache';

/** Public website pages are cached (ISR, 60 s). Any successful publish clears the cache so visitors see the change at once. */
export const PUBLIC_SITE_TAG='public-site';
export function refreshPublicSite(){
 try{revalidateTag(PUBLIC_SITE_TAG,{expire:0});revalidatePath('/','layout');}catch{/* outside a request (tests): nothing to clear */}
}
type Handler<C>=(request:Request,context:C)=>Promise<Response>|Response;
/** Wraps a write route: after a successful response (2xx) the public site cache is cleared. */
export function withPublicRefresh<C>(handler:Handler<C>,when?:(context:C)=>Promise<boolean>|boolean):Handler<C>{
 return async(request,context)=>{const response=await handler(request,context);
  if(response.ok&&(!when||await when(context)))refreshPublicSite();
  return response;};
}
