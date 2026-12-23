import {NextRequest} from 'next/server';
import {verifyActiveActor} from '@/server/http/production-read-adapter';
import {COOKIE_NAME,safeSupabaseAuthConfig} from '@/server/browser-session.mjs';
import {readTeacherAccess} from '@/server/staff-access.mjs';
import {createBrowserSessionRead} from '@/server/http/browser-session-read.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const GET=createBrowserSessionRead({verify:token=>verifyActiveActor(token,true),tokenOf:request=>(request as NextRequest).cookies.get(COOKIE_NAME)?.value,
 accessOf:token=>readTeacherAccess(token,safeSupabaseAuthConfig(process.env)).catch(()=>null)});
