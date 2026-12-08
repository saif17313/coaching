import type {Metadata} from 'next';
import {headers} from 'next/headers';
import {publicVerify,rateLimited} from '@/server/public-verify';
import '../../../../verify/verify.css';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Question set verification',robots:{index:false,follow:false,nocache:true},referrer:'no-referrer'};
/** Public scan of a printed set QR: confirms the set exists. Answers are never shown here; staff sign in to view the key. */
export default async function VerifySet({params}:{params:Promise<{token:string}>}){
 const {token}=await params;const h=await headers();const ip=(h.get('x-forwarded-for')??'').split(',')[0].trim()||'local';
 const data=rateLimited('set:'+ip)?null:await publicVerify('coaching_public_verify_paper_set',token);
 const status=typeof data?.status==='string'?data.status:'unavailable';const s=(k:string)=>typeof data?.[k]==='string'?String(data[k]):'';
 const tone=status==='valid'?'ok':status==='unavailable'?'warn':'bad';
 return <main className="verify-page"><section className={'verify-card verify-'+tone}>
  <p className="verify-kicker">{s('institution')||'Question paper'} · Set verification</p>
  <div className="verify-badge" aria-hidden="true">{tone==='ok'?'✓':tone==='warn'?'!':'✕'}</div>
  <h1>{status==='valid'?<>Issued question set<small>Set {s('setLabel')} · code {s('setCode')}</small></>:status==='revoked'?<>This set was withdrawn<small>Set {s('setLabel')}</small></>:status==='invalid'?<>Unknown set<small>This code is not a question set of this institution.</small></>:<>Temporarily unavailable<small>Please try again.</small></>}</h1>
  <p className="verify-foot">This page never shows answers. Authorized teachers sign in to see the answer key of exactly this set.<br/><span lang="bn">এখানে কোনো উত্তর দেখানো হয় না। শিক্ষক লগইন করে এই সেটের উত্তরমালা দেখতে পারবেন।</span></p>
  {status==='valid'&&<a className="verify-staff" href={`/portal?setToken=${encodeURIComponent(token)}`} rel="nofollow noreferrer">Teacher: open answer key</a>}
 </section></main>;
}
