'use client';
import {useEffect,useState} from 'react';
import {readApiJson} from '@/client/api-response.mjs';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import {waErrorText} from '@/client/wa-notice.mjs';
import './student-overview.css';

type Log={items:{id:string;kind:string;alertKind:string;to:string;body:string;status:string;error:string;student:string;at:string;provider?:string}[];sentThisMonth:number}|null;
type Status={provider:string;ready:boolean;email:boolean;whatsapp?:boolean;whatsappProvider?:string;log:Log};
const KIND:Record<string,string>={login:'Login',guardian_link:'Guardian link',alert:'Alert',test:'Test'};
type PayLog={enabled:boolean;sentThisMonth:number;waiting:number;items:{id:string;student:string;studentNumber:string;to:string;periods:string[];amountMinor:string;body:string;status:string;error:string;at:string}[]};
const PAY_STATUS:Record<string,string>={sent:'পাঠানো হয়েছে',failed:'যায়নি',pending:'অপেক্ষায়',sending:'যাচ্ছে',skipped:'পাঠানো হয়নি'};
/** Plain Bangla for the SMS company's answers (SendMySMS's four error texts and the usual ones). */
const SMS_ERROR_BN:Record<string,string>={PROVIDER_AUTH:'SMS কোম্পানির username বা API key ভুল',PROVIDER_BAD_NUMBER:'মোবাইল নম্বর ভুল',PROVIDER_EMPTY:'মেসেজ খালি',PROVIDER_NO_CREDIT:'SMS ব্যালেন্স শেষ, রিচার্জ করুন',PROVIDER_UNREACHABLE:'SMS কোম্পানির সাথে যোগাযোগ হয়নি'};
const smsErrorText=(code:string)=>SMS_ERROR_BN[code]??(code.startsWith('WA_')?waErrorText(code):code);
const PAY_ERROR:Record<string,string>={TOO_OLD:'২ দিনের বেশি পুরোনো',SMS_NOT_CONFIGURED:'SMS key নেই',LOG_ONLY:'টেস্ট মোড',INVALID_NUMBER:'ভুল নম্বর',...SMS_ERROR_BN};
const taka=(minor:string)=>{const n=Number(minor)/100;return Number.isFinite(n)?'৳'+n.toLocaleString('en-IN',{maximumFractionDigits:2}):'';};
const month=(p:string)=>new Date(p+'-01T00:00:00Z').toLocaleDateString('bn-BD',{month:'long',timeZone:'UTC'});
/** Settings → SMS → payment SMS (owner, 2026-12-24): on/off switch and the latest payment SMS. Admin only. */
export function PaymentSmsPanel({ready}:{ready:boolean}){
 const [log,setLog]=useState<PayLog|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[v,setV]=useState(0);
 useEffect(()=>{let live=true;managementRead<PayLog>('payment-sms-log').then(d=>{if(live){setLog(d);setError('');}}).catch(e=>{if(live)setError((e as Error).message);});return()=>{live=false;};},[v]);
 async function toggle(enabled:boolean){setBusy(true);setError('');
  try{await managementCommand('payment-sms-switch',{enabled});setV(x=>x+1);}catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 if(error&&/migration not applied/i.test(error))return <div className="sms-pay"><h4>পেমেন্টের SMS</h4><p className="studio-hint">ডেটাবেস আপডেটের পরে এই অংশ চালু হবে।</p></div>;
 return <div className="sms-pay" aria-labelledby="sms-pay-h">
  <h4 id="sms-pay-h">পেমেন্টের SMS · Payment SMS</h4>
  <label className="v4-switch"><input type="checkbox" role="switch" checked={log?.enabled??false} disabled={!log||busy} onChange={e=>void toggle(e.target.checked)}/>
   <span>ফি জমা হলে অভিভাবককে নিজে থেকে SMS<small>অভিভাবকের মূল নম্বরে, প্রতি রসিদে একটা SMS (৭০ অক্ষরের মধ্যে, ১টা SMS-এর খরচ)। যেমন: Basic Math: ID 28001, ডিসেম্বর ফি ৳1000 জমা হয়েছে। ধন্যবাদ</small></span></label>
  {!ready&&<p className="sms-pay-note">SMS key এখনো বসানো হয়নি, তাই এখন কোনো SMS যাবে না, কিছু ভাঙবেও না। Key বসানোর পরের পেমেন্ট থেকে যাবে (২ দিনের বেশি পুরোনো পেমেন্টের SMS পরে আর যাবে না)।</p>}
  <p className="studio-hint">নোটিশ SMS-এ যায় না, শুধু WhatsApp-এ। WhatsApp API চালু থাকলে পেমেন্টের মেসেজ আগে WhatsApp-এ যায়, না গেলে SMS-এ।</p>
  {log&&<div className="sms-status"><span>এ মাসে পাঠানো: {log.sentThisMonth}</span>{log.waiting>0&&<span className="is-off">অপেক্ষায়: {log.waiting}</span>}</div>}
  {error&&<p className="portal-alert" role="alert">{friendlyError(error)}</p>}
  {log?.items.length?<ul className="sms-log">{log.items.slice(0,20).map(i=><li key={i.id} className={'is-'+(i.status==='sending'?'pending':i.status)}>
   <b>{i.student||'—'}{i.studentNumber?` · ID ${i.studentNumber}`:''}</b>
   <span>{i.periods.map(month).join(', ')||'ফি'} · {taka(i.amountMinor)} · …{i.to} · {new Date(i.at).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'short',timeStyle:'short'})}</span>
   <em>{PAY_STATUS[i.status]??i.status}{i.error&&i.status!=='sent'?` (${PAY_ERROR[i.error]??smsErrorText(i.error)})`:''}</em></li>)}</ul>
  :log?<p className="studio-hint">এখনো কোনো পেমেন্টের SMS নেই।</p>:null}
 </div>;
}

/** Settings → SMS: gateway + WhatsApp status, test message and the log of every attempt (passwords masked). */
export function SmsSettings(){
 const [st,setSt]=useState<Status|null>(null),[to,setTo]=useState(''),[msg,setMsg]=useState(''),[v,setV]=useState(0);
 useEffect(()=>{let live=true;fetch('/api/v1/teacher/sms',{cache:'no-store',credentials:'same-origin'}).then(r=>readApiJson(r)).then(b=>{if(live&&b?.success)setSt(b.data);}).catch(()=>{});return()=>{live=false;};},[v]);
 async function test(){setMsg('Sending…');const r=await fetch('/api/v1/teacher/sms',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','x-musa-ui':'1'},body:JSON.stringify({to})});const b=await readApiJson(r);
  const sms=!b?.success?'':b.data.status==='sent'?'SMS sent ✓':b.data.error==='SMS_NOT_CONFIGURED'?'SMS gateway not set up yet (see below).':`SMS not sent: ${smsErrorText(b.data.error)}`;
  const wa=b?.success&&b.data.whatsapp?(b.data.whatsapp.status==='sent'?' · WhatsApp sent ✓':` · WhatsApp not sent: ${waErrorText(b.data.whatsapp.error)}`):'';
  setMsg(!b?.success?(b?.error?.code==='INVALID_NUMBER'?'Enter a Bangladesh mobile (01XXXXXXXXX).':'Test failed.'):sms+wa);setV(x=>x+1);}
 return <section className="portal-panel sms-settings" aria-labelledby="sms-h">
  <h3 id="sms-h">SMS, WhatsApp & email · এসএমএস ও হোয়াটসঅ্যাপ</h3>
  <p className="studio-hint">Login details go to the Student (or the guardian when the Student has no mobile); the profile link goes to the guardian&apos;s primary number; alerts go daily at 9 AM. One alert per Student and alert type per 7 days. When WhatsApp is set up, the same message also goes by WhatsApp automatically.</p>
  <div className="sms-status"><span className={st?.ready?'is-on':'is-off'}>{st?.ready?`SMS gateway: ${st.provider}`:'SMS gateway not set up'}</span><span className={st?.whatsapp?'is-on':'is-off'}>{st?.whatsapp?'WhatsApp on':'WhatsApp off'}</span><span className={st?.email?'is-on':'is-off'}>{st?.email?'Email on':'Email off'}</span>{st?.log&&<span>{st.log.sentThisMonth} sent this month</span>}</div>
  {!st?.ready&&<details className="sms-setup"><summary>How to switch SMS on</summary><ol><li>Open an account with a Bangladesh SMS provider (recommended: SendMySMS, non-masking, about ৳0.25 per SMS).</li><li>In Vercel → Project → Settings → Environment Variables add <code>SMS_PROVIDER=sendmysms</code>, <code>SMS_API_USER</code> (your SendMySMS username) and <code>SMS_API_KEY</code> (from its API page), and <code>CRON_SECRET</code> (any long random text) for the daily alert job. BulkSMSBD still works: <code>SMS_PROVIDER=bulksmsbd</code>, <code>SMS_API_KEY</code> and <code>SMS_SENDER_ID</code>.</li><li>Optional email: <code>RESEND_API_KEY</code> and <code>MAIL_FROM</code>.</li><li>Redeploy, then send a test below.</li></ol></details>}
  {st&&!st.whatsapp&&<details className="sms-setup"><summary>WhatsApp নিজে থেকে পাঠানো চালু করতে (waland.dev)</summary><ol><li>waland.dev-এ অ্যাকাউন্ট খুলে কোচিংয়ের WhatsApp ফোন দিয়ে QR স্ক্যান করুন (আলাদা একটা SIM ভালো)।</li><li>সেখান থেকে API key আর Session ID নিন।</li><li>Vercel-এ <code>WHATSAPP_PROVIDER=waland</code>, <code>WALAND_API_KEY</code> আর <code>WALAND_SESSION_ID</code> যোগ করে redeploy করুন, তারপর নিচে টেস্ট পাঠান।</li><li>নোটিশ, পেমেন্টের মেসেজ আর লগইনের তথ্য তখন WhatsApp-এ যাবে। যে নম্বরে WhatsApp নেই, সেখানে পেমেন্টের মেসেজ SMS-এ যাবে (SMS চালু থাকলে)।</li></ol></details>}
  {st&&!st.whatsapp&&<details className="sms-setup"><summary>Or: Meta&apos;s official WhatsApp Business API</summary><ol><li>In Meta Business (business.facebook.com) create a WhatsApp Business account and add a phone number that is <strong>not</strong> used in the normal WhatsApp app.</li><li>Create a message template named <code>basic_math_notice</code>, category <strong>Utility</strong>, language English, body: <code>Message from Basic Math coaching: {'{{1}}'}</code>, and wait for approval.</li><li>Create a System User with a permanent token (permission <code>whatsapp_business_messaging</code>).</li><li>In Vercel add <code>WHATSAPP_TOKEN</code> and <code>WHATSAPP_PHONE_NUMBER_ID</code>, redeploy, then send a test below.</li></ol></details>}
  <div className="sms-test"><input type="tel" inputMode="tel" placeholder="01XXXXXXXXX" value={to} onChange={e=>setTo(e.target.value)} aria-label="Test number"/><button type="button" className="portal-secondary" onClick={()=>void test()} disabled={!to.trim()}>Send test</button>{msg&&<small role="status">{msg}</small>}</div>
  <PaymentSmsPanel ready={!!st?.ready||(!!st?.whatsapp&&st.whatsappProvider==='waland')}/>
  {st?.log?.items?.length?<ul className="sms-log">{st.log.items.slice(0,30).map(i=><li key={i.id} className={'is-'+i.status}><b>{i.provider==='whatsapp'||i.provider==='waland'?'WhatsApp · ':''}{KIND[i.kind]??i.kind}{i.alertKind?` · ${i.alertKind.replace('_',' ')}`:''}</b><span>{i.student||'—'} · …{i.to.slice(-4)} · {new Date(i.at).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'short',timeStyle:'short'})}</span><em>{i.status}{i.error?` (${smsErrorText(i.error)})`:''}</em></li>)}</ul>:<p className="studio-hint">No SMS yet.</p>}
 </section>;
}
