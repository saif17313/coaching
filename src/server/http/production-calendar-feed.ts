import 'server-only';
import {verifyActiveActor} from './production-read-adapter';
import {safeSupabaseAuthConfig} from '../browser-session.mjs';
import {createCalendarFeedRoute} from './calendar-feed.mjs';
async function call(token:string,args:Record<string,unknown>){
 const {root,key}=safeSupabaseAuthConfig(process.env);
 const response=await fetch(new URL('/rest/v1/rpc/coaching_calendar_feed',root),{method:'POST',headers:{apikey:key,Authorization:`Bearer ${token||key}`,'Content-Type':'application/json'},body:JSON.stringify(args),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('RPC_'+response.status);
 return response.json();
}
export const calendarFeedRoute=(scope:'public'|'student'|'teacher')=>createCalendarFeedRoute({scope,verify:verifyActiveActor,call});
