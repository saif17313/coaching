'use client';
import {useState,type ReactNode} from 'react';
import {PortalScreen} from './PortalScreen';
import {PortalIcon} from './PortalPrimitives';
import './v4-workspace.css';

/** One setting: a card on the Settings page that opens on a page of its own (owner, 2026-12-26). */
export type SettingCard={id:string;title:string;hint:string;icon:string;node?:ReactNode;open?:()=>void;advanced?:boolean};

/** Settings as a short list of cards; technical ones under "উন্নত" (only the admin gets those). One thing per page. */
export function SettingsSimple({cards}:{cards:SettingCard[]}){
 const [openId,setOpenId]=useState('');
 const current=cards.find(c=>c.id===openId&&c.node);
 const main=cards.filter(c=>!c.advanced),more=cards.filter(c=>c.advanced);
 const card=(c:SettingCard,small=false)=><button key={c.id} type="button" className={'set-card'+(small?' is-small':'')} onClick={()=>c.open?c.open():setOpenId(c.id)}>
  <span className="set-icon" aria-hidden="true"><PortalIcon name={c.icon} size={20}/></span><span className="set-text"><strong>{c.title}</strong><small>{c.hint}</small></span><span className="set-go" aria-hidden="true">›</span></button>;
 return <section className="set-simple" aria-label="সেটিং">
  <div className="set-list">{main.map(c=>card(c))}</div>
  {more.length>0&&<details className="set-more"><summary>উন্নত <small>(টেকনিক্যাল, শুধু admin)</small></summary><div className="set-list">{more.map(c=>card(c,true))}</div></details>}
  {current&&<PortalScreen trail={['সেটিং',current.title]} kicker="সেটিং" title={current.title} subtitle={current.hint} onBack={()=>setOpenId('')} backLabel="সেটিং-এ ফিরুন">{current.node}</PortalScreen>}
 </section>;
}
