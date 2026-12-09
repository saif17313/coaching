'use client';
import {useEffect,useState} from 'react';
import {managementRead} from '@/client/management-api';
import './student-overview.css';

type Item={tranId:string;student:string;amountMinor:string;status:string;note:string;bankTranId:string;cardType:string;at:string};
const LABEL:Record<string,string>={paid:'Paid ✓',review:'Needs review',failed:'Failed',cancelled:'Cancelled',initiated:'Started'};
/** Office: online (SSLCommerz) payments. Paid ones are already in the ledger; "Needs review" means money arrived but was not posted. */
export function OnlinePaymentsLog(){
 const [items,setItems]=useState<Item[]|null>(null);
 useEffect(()=>{let live=true;managementRead<{items:Item[]}>('online-payments').then(d=>{if(live)setItems(d.items??[]);}).catch(()=>{if(live)setItems([]);});return()=>{live=false;};},[]);
 if(!items?.length)return null;
 return <section className="portal-panel sms-settings" aria-labelledby="op-h"><h3 id="op-h">Online payments (SSLCommerz)</h3>
  <p className="studio-hint">Paid online payments are posted to the ledger automatically. “Needs review” means the money arrived but was not posted (amount differed or the due was already settled) — check it in the SSLCommerz panel and refund or record it manually.</p>
  <ul className="sms-log">{items.slice(0,40).map(i=><li key={i.tranId} className={i.status==='paid'?'is-sent':i.status==='review'||i.status==='failed'?'is-failed':'is-skipped'}><b>{i.student} · ৳{(Number(i.amountMinor)/100).toLocaleString('en-IN')}</b>
   <span>{i.tranId}{i.cardType?` · ${i.cardType}`:''}{i.bankTranId?` · ${i.bankTranId}`:''} · {new Date(i.at).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',dateStyle:'short',timeStyle:'short'})}{i.note?` · ${i.note}`:''}</span><em>{LABEL[i.status]??i.status}</em></li>)}</ul></section>;
}
