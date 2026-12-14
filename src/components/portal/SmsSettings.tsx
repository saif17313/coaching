'use client';
import {useEffect,useState} from 'react';
import {readApiJson} from '@/client/api-response.mjs';
import './student-overview.css';

type Log={items:{id:string;kind:string;alertKind:string;to:string;body:string;status:string;error:string;student:string;at:string;provider?:string}[];sentThisMonth:number}|null;
type Status={provider:string;ready:boolean;email:boolean;whatsapp?:boolean;log:Log};
const KIND:Record<string,string>={login:'Login',guardian_link:'Guardian link',alert:'Alert',test:'Test'};
/** Settings → SMS: gateway + WhatsApp status, test message and the log of every attempt (passwords masked). */
export function SmsSettings(){
 const [st,setSt]=useState<Status|null>(null),[to,setTo]=useState(''),[msg,setMsg]=useState(''),[v,setV]=useState(0);
 useEffect(()=>{let live=true;fetch('/api/v1/teacher/sms',{cache:'no-store',credentials:'same-origin'}).then(r=>readApiJson(r)).then(b=>{if(live&&b?.success)setSt(b.data);}).catch(()=>{});return()=>{live=false;};},[v]);
 async function test(){setMsg('Sending…');const r=await fetch('/api/v1/teacher/sms',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({to})});const b=await readApiJson(r);
  const sms=!b?.success?'':b.data.status==='sent'?'SMS sent ✓':b.data.error==='SMS_NOT_CONFIGURED'?'SMS gateway not set up yet (see below).':`SMS not sent: ${b.data.error}`;
  const wa=b?.success&&b.data.whatsapp?(b.data.whatsapp.status==='sent'?' · WhatsApp sent ✓':` · WhatsApp not sent: ${b.data.whatsapp.error}`):'';
  setMsg(!b?.success?(b?.error?.code==='INVALID_NUMBER'?'Enter a Bangladesh mobile (01XXXXXXXXX).':'Test failed.'):sms+wa);setV(x=>x+1);}
 return <section className="portal-panel sms-settings" aria-labelledby="sms-h">
  <h3 id="sms-h">SMS, WhatsApp & email · এসএমএস ও হোয়াটসঅ্যাপ</h3>
  <p className="studio-hint">Login details go to the Student (or the guardian when the Student has no mobile); the profile link goes to the guardian&apos;s primary number; alerts go daily at 9 AM. One alert per Student and alert type per 7 days. When WhatsApp is set up, the same message also goes by WhatsApp automatically.</p>
  <div className="sms-status"><span className={st?.ready?'is-on':'is-off'}>{st?.ready?`SMS gateway: ${st.provider}`:'SMS gateway not set up'}</span><span className={st?.whatsapp?'is-on':'is-off'}>{st?.whatsapp?'WhatsApp on':'WhatsApp off'}</span><span className={st?.email?'is-on':'is-off'}>{st?.email?'Email on':'Email off'}</span>{st?.log&&<span>{st.log.sentThisMonth} sent this month</span>}</div>
  {!st?.ready&&<details className="sms-setup"><summary>How to switch SMS on</summary><ol><li>Open an account with a Bangladesh SMS provider (recommended: BulkSMSBD — non-masking from about ৳0.25–0.35 per SMS).</li><li>In Vercel → Project → Settings → Environment Variables add <code>SMS_PROVIDER=bulksmsbd</code>, <code>SMS_API_KEY</code> and <code>SMS_SENDER_ID</code> (from the provider), and <code>CRON_SECRET</code> (any long random text) for the daily alert job.</li><li>Optional email: <code>RESEND_API_KEY</code> and <code>MAIL_FROM</code>.</li><li>Redeploy, then send a test below.</li></ol></details>}
  {st&&!st.whatsapp&&<details className="sms-setup"><summary>How to switch WhatsApp on</summary><ol><li>In Meta Business (business.facebook.com) create a WhatsApp Business account and add a phone number that is <strong>not</strong> used in the normal WhatsApp app.</li><li>Create a message template named <code>basic_math_notice</code>, category <strong>Utility</strong>, language English, body: <code>Message from Basic Math coaching: {'{{1}}'}</code>, and wait for approval.</li><li>Create a System User with a permanent token (permission <code>whatsapp_business_messaging</code>).</li><li>In Vercel add <code>WHATSAPP_TOKEN</code> and <code>WHATSAPP_PHONE_NUMBER_ID</code>, redeploy, then send a test below.</li></ol></details>}
  <div className="sms-test"><input type="tel" inputMode="tel" placeholder="01XXXXXXXXX" value={to} onChange={e=>setTo(e.target.value)} aria-label="Test number"/><button type="button" className="portal-secondary" onClick={()=>void test()} disabled={!to.trim()}>Send test</button>{msg&&<small role="status">{msg}</small>}</div>
  {st?.log?.items?.length?<ul className="sms-log">{st.log.items.slice(0,30).map(i=><li key={i.id} className={'is-'+i.status}><b>{i.provider==='whatsapp'?'WhatsApp · ':''}{KIND[i.kind]??i.kind}{i.alertKind?` · ${i.alertKind.replace('_',' ')}`:''}</b><span>{i.student||'—'} · …{i.to.slice(-4)} · {new Date(i.at).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'short',timeStyle:'short'})}</span><em>{i.status}{i.error?` (${i.error})`:''}</em></li>)}</ul>:<p className="studio-hint">No SMS yet.</p>}
 </section>;
}
