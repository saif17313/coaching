'use client';
import {PortalIcon} from './PortalPrimitives';
import type {NavGroup} from './portal-nav-groups';
import {PaymentsSnapshot} from './PaymentsSnapshot';
import './portal-nav-hub.css';

/** Hub page for a main menu option: one card per sub-page. */
export function PortalNavHub({group,labelOf,onOpen,staff=false}:{group:NavGroup;labelOf:(id:string)=>string;onOpen:(id:string)=>void;staff?:boolean}){
 return <section className="nav-hub" aria-labelledby="nav-hub-title">
  <header><h2 id="nav-hub-title">{group.label}</h2>{group.intro&&<p>{group.intro}</p>}</header>
  {group.id==='payments'&&!staff&&<PaymentsSnapshot onOpen={onOpen}/>}
  <div className="nav-hub-grid">{group.items.filter(i=>!i.more&&!i.tab).map(item=><button key={item.id} type="button" className="nav-hub-card" onClick={()=>onOpen(item.id)}>
   <span className="nav-hub-icon" aria-hidden="true"><PortalIcon name={item.id} size={22}/></span><strong>{labelOf(item.id)}</strong><small>{item.hint}</small><span className="nav-hub-go" aria-hidden="true">খুলুন →</span></button>)}</div>
  {group.items.some(i=>i.more)&&<details className="nav-hub-more"><summary>আরও</summary><div className="nav-hub-grid">{group.items.filter(i=>i.more).map(item=><button key={item.id} type="button" className="nav-hub-card is-small" onClick={()=>onOpen(item.id)}>
   <strong>{labelOf(item.id)}</strong><small>{item.hint}</small></button>)}</div></details>}
 </section>;
}
