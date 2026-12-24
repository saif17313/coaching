import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {WEBSITE_ADMISSION_FORM} from '@/shared/website-admission.mjs';
import Link from '@/components/common/ProgressLink';
import {AdmissionApplyForm} from '@/components/website/AdmissionApplyForm';
import {publicCourses} from '@/server/website/public-site';
import '@/components/website/admission-apply.css';
export const revalidate=60;
export const metadata:Metadata={title:'Apply for admission | Basic Math',description:'Fill the admission application. The office calls you to confirm the batch and fees.',robots:{index:WEBSITE_ADMISSION_FORM,follow:WEBSITE_ADMISSION_FORM}};

/** Website admission application (no login). The office confirms it in the portal; nothing is paid online. */
export default async function ApplyPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(!WEBSITE_ADMISSION_FORM)notFound();
 const [courses,params]=await Promise.all([publicCourses(),searchParams]);
 const batches=(courses??[]).filter(c=>c.admissionOpen&&['open','running'].includes(c.status)).map(c=>({id:c.id,name:c.name,level:c.level,subject:c.subject}));
 const wanted=typeof params.batch==='string'?params.batch:'';
 return <main className="aa-page">
  <header className="aa-top"><Link href="/" className="aa-brand">Basic Math</Link><Link href="/portal" prefetch={false} className="aa-portal">Portal sign in →</Link></header>
  <section className="aa-card" aria-labelledby="aa-title">
   <span className="aa-kicker">ADMISSION · ভর্তির আবেদন</span>
   <h1 id="aa-title">Apply for admission</h1>
   <p className="aa-lead">Fill this form. The office will call the guardian to confirm the batch, fees and the first class. No payment is taken online.</p>
   <AdmissionApplyForm batches={batches} initialBatch={batches.some(b=>b.id===wanted)?wanted:''} unavailable={courses===null}/>
  </section>
 </main>;
}
