import type {Metadata} from 'next';
import {headers} from 'next/headers';
import {publicVerify,rateLimited} from '@/server/public-verify';
import '../../verify.css';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Student ID verification',robots:{index:false,follow:false,nocache:true},referrer:'no-referrer'};
const TEXT:Record<string,{bn:string;en:string;tone:string}>={
 valid:{bn:'বৈধ শিক্ষার্থী পরিচয়পত্র',en:'Valid Student ID',tone:'ok'},
 inactive:{bn:'পরিচয়পত্রটি এখন সক্রিয় নয়',en:'Issued, but the Student is not currently active',tone:'warn'},
 revoked:{bn:'এই পরিচয়পত্র বাতিল করা হয়েছে',en:'This card has been revoked',tone:'bad'},
 invalid:{bn:'পরিচয়পত্রটি যাচাই করা যায়নি',en:'This card could not be verified',tone:'bad'},
 disabled:{bn:'অনলাইন যাচাই বন্ধ আছে',en:'Online verification is turned off by the institution',tone:'warn'},
 unavailable:{bn:'এই মুহূর্তে যাচাই করা যাচ্ছে না',en:'Verification is temporarily unavailable',tone:'warn'},
};
export default async function VerifyStudent({params}:{params:Promise<{token:string}>}){
 const {token}=await params;const h=await headers();
 const ip=(h.get('x-forwarded-for')??'').split(',')[0].trim()||'local';
 const data=rateLimited('verify:'+ip)?{status:'unavailable'}:await publicVerify('coaching_public_verify_student',token);
 const status=typeof data?.status==='string'&&data.status in TEXT?data.status:'unavailable';const t=TEXT[status];
 const str=(k:string)=>typeof data?.[k]==='string'?String(data[k]):'';
 return <main className="verify-page"><section className={'verify-card verify-'+t.tone} aria-live="polite">
  <p className="verify-kicker">{str('institution')||'Student ID'} · QR verification</p>
  <div className="verify-badge" aria-hidden="true">{t.tone==='ok'?'✓':t.tone==='warn'?'!':'✕'}</div>
  <h1><span lang="bn">{t.bn}</span><small>{t.en}</small></h1>
  {status==='valid'||status==='inactive'?<dl className="verify-fields">
   {str('name')&&<><dt>Name / নাম</dt><dd>{str('name')}</dd></>}
   {str('maskedId')&&<><dt>Student ID</dt><dd className="verify-mono">{str('maskedId')}</dd></>}
   {str('level')&&<><dt>Class / শ্রেণি</dt><dd>{str('level')}</dd></>}
  </dl>:null}
  {str('validityNote')&&<p className="verify-note">{str('validityNote')}</p>}
  <p className="verify-foot">This page confirms that the institution issued this card. It does not prove who is holding it and shows no private records.<br/><span lang="bn">এই পেজ শুধু কার্ডটি প্রতিষ্ঠান দিয়েছে কিনা তা দেখায়; কোনো ব্যক্তিগত তথ্য দেখায় না।</span></p>
  <a className="verify-staff" href={`/portal?scanToken=${encodeURIComponent(token)}`} rel="nofollow noreferrer">Staff: open in portal</a>
 </section></main>;
}
