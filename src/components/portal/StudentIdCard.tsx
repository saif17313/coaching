'use client';
import {useEffect,useMemo,useState} from 'react';
import {friendlyError,managementCommand,managementRead} from '@/client/management-api';
import {qrSvg} from '@/shared/qr.mjs';
import './v4-workspace.css';

type Card={studentId:string;name:string;studentNumber:string;className:string;token:string;issuedAt:string|null;institution:string;lifecycle?:string;accountStatus?:string;
 batches:{id:string;name:string;code:string;level:string}[];settings:{cardTitle:string;validityNote:string;publicVerification:boolean}};

export const verifyUrl=(token:string)=>`${window.location.origin}/verify/student/${token}`;

export function IdCardFace({card}:{card:Pick<Card,'name'|'studentNumber'|'className'|'token'|'institution'|'batches'|'settings'>}){
 const svg=useMemo(()=>typeof window==='undefined'?'':qrSvg(verifyUrl(card.token),{label:`Verification QR for ${card.name}`}),[card.token,card.name]);
 return <div className="v4-idcard" role="group" aria-label={`Student ID card for ${card.name}`}>
  <div className="v4-idcard-main">
   <div><div className="v4-idcard-inst">{card.institution||'Student ID'}</div><div className="v4-idcard-title">{card.settings.cardTitle||'Student ID Card'}</div></div>
   <div><div className="v4-idcard-name">{card.name||'Student'}</div><div className="v4-idcard-id">{card.studentNumber||'—'}</div>
    <div className="v4-idcard-meta">{[card.className,card.batches.map(b=>b.name).join(', ')].filter(Boolean).join(' · ')}</div></div>
   {card.settings.validityNote&&<div className="v4-idcard-meta">{card.settings.validityNote}</div>}
  </div>
  <div className="v4-idcard-qr" dangerouslySetInnerHTML={{__html:svg}}/>
 </div>;
}

/** Renders the card to a PNG (canvas) for download/sharing on phones. */
async function cardPng(card:Card):Promise<Blob>{
 const scale=3,w=342*scale,h=216*scale,c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d')!;
 const grad=g.createLinearGradient(0,0,w,h);grad.addColorStop(0,'#0b2c40');grad.addColorStop(.7,'#0a5f5a');grad.addColorStop(1,'#0b6b62');
 g.fillStyle=grad;g.beginPath();g.roundRect(0,0,w,h,16*scale);g.fill();
 const font=(px:number,weight=600)=>`${weight} ${px*scale}px "Noto Sans Bengali", system-ui, sans-serif`;
 g.fillStyle='#f3e3b8';g.font=font(10,700);g.fillText((card.institution||'Student ID').toUpperCase().slice(0,40),14*scale,24*scale);
 g.fillStyle='#ffffffcc';g.font=font(9);g.fillText(card.settings.cardTitle||'Student ID Card',14*scale,38*scale);
 g.fillStyle='#fff';g.font=font(16,800);g.fillText(card.name.slice(0,32),14*scale,120*scale);
 g.font=font(13,700);g.fillText(card.studentNumber,14*scale,142*scale);
 g.font=font(9);g.fillStyle='#ffffffe6';g.fillText([card.className,card.batches.map(b=>b.name).join(', ')].filter(Boolean).join(' · ').slice(0,60),14*scale,160*scale);
 if(card.settings.validityNote)g.fillText(card.settings.validityNote.slice(0,60),14*scale,200*scale);
 const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(qrSvg(verifyUrl(card.token)));await img.decode();
 const q=108*scale,x=w-q-14*scale,y=(h-q)/2;g.fillStyle='#fff';g.beginPath();g.roundRect(x-4*scale,y-4*scale,q+8*scale,q+8*scale,10*scale);g.fill();g.drawImage(img,x,y,q,q);
 return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('PNG failed')),'image/png'));
}

export function printCards(cards:Card[]){
 const win=window.open('','_blank');if(!win)return;
 const html=cards.map(card=>`<div class="card"><div class="main"><div><div class="inst">${esc(card.institution||'Student ID')}</div><div class="title">${esc(card.settings.cardTitle||'Student ID Card')}</div></div>
  <div><div class="name">${esc(card.name)}</div><div class="id">${esc(card.studentNumber)}</div><div class="meta">${esc([card.className,card.batches.map(b=>typeof b==='string'?b:b.name).join(', ')].filter(Boolean).join(' · '))}</div></div>
  ${card.settings.validityNote?`<div class="meta">${esc(card.settings.validityNote)}</div>`:''}</div><div class="qr">${qrSvg(verifyUrl(card.token))}</div></div>`).join('');
 win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Student ID cards</title><style>
 @page{size:A4;margin:10mm}body{margin:0;font-family:"Noto Sans Bengali",system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:6mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 .card{width:85.6mm;height:54mm;border-radius:3mm;box-sizing:border-box;padding:3.5mm;display:flex;gap:3mm;color:#fff;background:linear-gradient(135deg,#0b2c40,#0a5f5a 70%,#0b6b62);break-inside:avoid}
 .main{flex:1;display:flex;flex-direction:column;justify-content:space-between;min-width:0}.inst{font-size:7pt;letter-spacing:.12em;text-transform:uppercase;color:#f3e3b8}.title{font-size:6pt;opacity:.85}
 .name{font-size:11pt;font-weight:800}.id{font-size:9.5pt;font-weight:700;letter-spacing:.06em}.meta{font-size:6.5pt}.qr{width:26mm;height:26mm;align-self:center;background:#fff;border-radius:2mm;padding:1mm}.qr svg{width:100%;height:100%}
 </style></head><body>${html}<script>window.onload=()=>{window.print();}</script></body></html>`);win.document.close();
}
const esc=(s:string)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));

/** Student ID card with print/download. Teachers can also revoke or reissue the QR. */
export function StudentIdCardPanel({studentId,role}:{studentId?:string;role:'teacher'|'student'}){
 const [card,setCard]=useState<Card|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[version,setVersion]=useState(0),[busy,setBusy]=useState(false),[reason,setReason]=useState('');
 useEffect(()=>{const c=new AbortController();managementRead<Card>('id-card',role==='teacher'?{studentId}:{},role,c.signal).then(d=>{if(!c.signal.aborted){setCard(d);setError('');}}).catch(e=>{if(!c.signal.aborted)setError(friendlyError((e as Error).message));});return()=>c.abort();},[studentId,role,version]);
 async function download(){if(!card)return;try{const blob=await cardPng(card);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`student-id-${card.studentNumber||'card'}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}catch{setError('The card image could not be created on this device. Use Print instead.');}}
 async function token(action:'revoke'|'reissue'){if(!card)return;if(reason.trim().length<3){setError('Add a short reason (for example: card lost).');return;}
  setBusy(true);setError('');try{await managementCommand('id-token',{studentId:card.studentId,action,reason:reason.trim()});setReason('');setNotice(action==='reissue'?'A new QR was issued. The old card no longer verifies.':'The QR was revoked.');setVersion(v=>v+1);}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 if(error&&!card)return <div className="portal-alert" role="alert">{error}</div>;
 if(!card)return <div className="v4-skeleton" aria-busy="true"><span/></div>;
 return <section className="v4" aria-labelledby="idcard-title">
  <header className="v4-head"><div><span className="portal-kicker">STUDENT ID · পরিচয়পত্র</span><h3 id="idcard-title">{role==='student'?'My Student ID card':'Student ID card'}</h3>
   <p>The QR opens a verification page that shows only the name, a masked ID and class. It never shows phone, address, fees or marks. Staff scan the same QR for attendance.</p></div></header>
  <IdCardFace card={card}/>
  <div className="v4-idcard-actions"><button type="button" className="portal-primary" onClick={()=>printCards([card])}>Print card</button><button type="button" className="portal-secondary" onClick={()=>void download()}>Download PNG</button>
   <a className="portal-secondary" href={`/verify/student/${card.token}`} target="_blank" rel="noreferrer noopener">Open verification page</a></div>
  {!card.settings.publicVerification&&<p className="studio-hint">Public verification is turned off in Settings, so scanning shows “verification is off”.</p>}
  {role==='teacher'&&<details className="studio-expansion"><summary>Lost card? Revoke or reissue the QR</summary>
   <p className="studio-hint">Reissue creates a new QR and permanently invalidates the old card. Revoke only invalidates it (issue a new one later).</p>
   <label>Reason<input maxLength={300} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Card lost on 8 Dec"/></label>
   <div className="v4-idcard-actions"><button type="button" className="portal-primary" disabled={busy} onClick={()=>void token('reissue')}>Reissue new QR</button><button type="button" className="portal-secondary" disabled={busy} onClick={()=>void token('revoke')}>Revoke only</button></div></details>}
  {notice&&<div className="portal-success" role="status">{notice}</div>}{error&&<div className="portal-alert" role="alert">{error}</div>}
 </section>;
}

/** Teacher bulk print: all active Students or one batch. */
export function BulkIdCards({batches}:{batches:{id:string;name:string}[]}){
 const [batchId,setBatchId]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[count,setCount]=useState<number|null>(null);
 async function run(){setBusy(true);setError('');try{const d=await managementRead<{institution:string;settings:Card['settings'];cards:{studentId:string;name:string;studentNumber:string;className:string;token:string;batches:string[]}[]}>('id-cards',{batchId,limit:200,offset:0});
  setCount(d.cards.length);if(d.cards.length)printCards(d.cards.map(c=>({...c,issuedAt:null,institution:d.institution,settings:d.settings,batches:c.batches.map(n=>({id:'',name:n,code:'',level:''}))})));}
  catch(e){setError(friendlyError((e as Error).message));}finally{setBusy(false);}}
 return <div className="v4-manual"><label>Print ID cards for<select value={batchId} onChange={e=>setBatchId(e.target.value)}><option value="">All active Students</option>{batches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
  <button type="button" className="portal-primary" disabled={busy} onClick={()=>void run()}>{busy?'Preparing…':'Print A4 sheet'}</button>
  {count===0&&<span className="studio-hint">No active Students found.</span>}{error&&<div className="portal-alert" role="alert">{error}</div>}</div>;
}
