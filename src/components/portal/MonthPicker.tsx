'use client';
import {useEffect,useId,useRef,useState} from 'react';
import './batch-billing.css';

/** Modern month picker (replaces the browser's month input): a button that opens a year switcher and a 12-month grid.
 * Value format stays YYYY-MM, so forms and API payloads are unchanged. Keyboard: arrows move, Enter picks, Escape closes. */
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const LONG=['January','February','March','April','May','June','July','August','September','October','November','December'];
const nowPeriod=()=>new Date(Date.now()+6*3600000).toISOString().slice(0,7);
export const monthLabel=(p:string)=>/^\d{4}-\d{2}$/.test(p)?`${LONG[Number(p.slice(5))-1]} ${p.slice(0,4)}`:'';

export function MonthPicker({value,onChange,label,optional=false,min,max,disabled=false,placeholder='Choose a month'}:{value:string;onChange:(v:string)=>void;label:string;optional?:boolean;min?:string;max?:string;disabled?:boolean;placeholder?:string}){
 const [open,setOpen]=useState(false),[year,setYear]=useState(()=>Number((value||nowPeriod()).slice(0,4))),[focus,setFocus]=useState(()=>Number((value||nowPeriod()).slice(5))-1);
 const root=useRef<HTMLDivElement>(null),grid=useRef<HTMLDivElement>(null),id=useId();
 useEffect(()=>{if(!open)return;const close=(e:MouseEvent)=>{if(root.current&&!root.current.contains(e.target as Node))setOpen(false);};document.addEventListener('mousedown',close);return()=>document.removeEventListener('mousedown',close);},[open]);
 useEffect(()=>{if(open)grid.current?.querySelector<HTMLButtonElement>(`[data-m="${focus}"]`)?.focus();},[open,focus,year]);
 const period=(m:number)=>`${year}-${String(m+1).padStart(2,'0')}`;
 const blocked=(p:string)=>Boolean((min&&p<min)||(max&&p>max));
 const toggle=()=>{if(disabled)return;const base=value||nowPeriod();setYear(Number(base.slice(0,4)));setFocus(Number(base.slice(5))-1);setOpen(o=>!o);};
 const pick=(m:number)=>{const p=period(m);if(blocked(p))return;onChange(p);setOpen(false);};
 const key=(e:React.KeyboardEvent)=>{
  if(e.key==='Escape'){e.preventDefault();setOpen(false);root.current?.querySelector<HTMLButtonElement>('.mp-trigger')?.focus();return;}
  const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-4,ArrowDown:4}[e.key];
  if(step){e.preventDefault();let m=focus+step;if(m<0){m+=12;setYear(y=>y-1);}else if(m>11){m-=12;setYear(y=>y+1);}setFocus(m);}
 };
 return <div className={'mp'+(open?' is-open':'')} ref={root}>
  <button type="button" className="mp-trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={id} aria-label={`${label}: ${monthLabel(value)||placeholder}`} disabled={disabled} onClick={toggle}>
   <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>
   <span className={value?'':'mp-placeholder'}>{monthLabel(value)||placeholder}</span><i aria-hidden="true">▾</i>
  </button>
  {open&&<div className="mp-pop" id={id} role="dialog" aria-label={`Choose ${label}`} onKeyDown={key}>
   <div className="mp-year"><button type="button" aria-label="Previous year" onClick={()=>setYear(y=>y-1)}>‹</button><strong>{year}</strong><button type="button" aria-label="Next year" onClick={()=>setYear(y=>y+1)}>›</button></div>
   <div className="mp-grid" ref={grid}>{MONTHS.map((m,i)=>{const p=period(i);return <button key={m} type="button" data-m={i} tabIndex={i===focus?0:-1} disabled={blocked(p)}
    className={(p===value?'is-on ':'')+(p===nowPeriod()?'is-now':'')} aria-pressed={p===value} aria-label={`${LONG[i]} ${year}`} onClick={()=>pick(i)}>{m}</button>;})}</div>
   <div className="mp-foot">{optional?<button type="button" onClick={()=>{onChange('');setOpen(false);}}>Clear</button>:<span/>}<button type="button" onClick={()=>{const p=nowPeriod();if(!blocked(p)){onChange(p);setOpen(false);}}}>This month</button></div>
  </div>}
 </div>;
}
