'use client';
import {useEffect,useState} from 'react';
import {managementRead,taka} from '@/client/management-api';

type Figures={cashPaymentsMinor:string;cashPaymentCount:number;bankInMinor:string;mobileInMinor:string;digitalCount:number};
type Month={payments:{dues:number;paid:number;partial:number;unpaid:number;overdue:number;expectedMinor:string;collectedMinor:string;outstandingMinor:string}};
const dhaka=()=>new Date(Date.now()+6*3600000).toISOString();

/** Payments at a glance: money received today and this month, and what is still due. */
export function PaymentsSnapshot({onOpen}:{onOpen:(id:string)=>void}){
 const [today,setToday]=useState<Figures|null>(null),[month,setMonth]=useState<Month|null>(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;const now=dhaka();
  managementRead<{figures:Figures}>('cash-day',{date:now.slice(0,10)}).then(d=>{if(live)setToday(d.figures);}).catch(()=>{if(live)setError('Today’s figures are not available.');});
  managementRead<Month>('dashboard',{period:now.slice(0,7)}).then(d=>{if(live)setMonth(d);}).catch(()=>{});
  return()=>{live=false;};},[]);
 const todayIn=today?Number(today.cashPaymentsMinor)+Number(today.bankInMinor)+Number(today.mobileInMinor):null;
 const tiles:[string,string,string,string,string?][]=[
  ['Received today',todayIn===null?'…':taka(String(todayIn)),today?`${today.cashPaymentCount+today.digitalCount} payment${today.cashPaymentCount+today.digitalCount===1?'':'s'} · cash ${taka(today.cashPaymentsMinor)}`:'','ledger'],
  ['Collected this month',month?taka(month.payments.collectedMinor):'…',month?`of ${taka(month.payments.expectedMinor)} billed`:'','ledger'],
  ['Still due this month',month?taka(month.payments.outstandingMinor):'…',month?`${month.payments.unpaid+month.payments.partial} Students not fully paid`:'','dues','bad'],
  ['Overdue bills',month?String(month.payments.overdue):'…','Past the payment day','dues','bad'],
 ];
 return <section className="pay-snap" aria-label="Payments at a glance">
  <div className="pay-snap-grid">{tiles.map(([label,value,hint,target,tone])=><button key={label} type="button" className={'pay-tile'+(tone?' is-'+tone:'')} onClick={()=>target&&onOpen(target)}>
   <small>{label}</small><strong>{value}</strong>{hint&&<span>{hint}</span>}</button>)}</div>
  {error&&<p className="studio-hint">{error}</p>}
  <div className="pay-snap-actions"><button type="button" className="portal-primary" onClick={()=>onOpen('collect')}>৳ Collect a payment</button><button type="button" className="portal-secondary" onClick={()=>onOpen('ledger')}>Who paid this month · কে দিয়েছে / বাকি</button></div>
 </section>;
}
