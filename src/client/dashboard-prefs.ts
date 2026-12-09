'use client';
import {useSyncExternalStore} from 'react';
import {managementCommand,managementRead} from '@/client/management-api';

/** Quick actions the Today panel can show, in catalogue order (ids are the portal page ids they open). */
export const QUICK_ACTIONS:Record<string,{label:string;icon:string}>={
 attendance:{label:'Take attendance',icon:'routine'},questions:{label:'Question bank',icon:'subjects'},admission:{label:'New admission',icon:'profile'},
 students:{label:'Find Student',icon:'search'},collect:{label:'Collect fees',icon:'finance'},'verify-payments':{label:'Verify payments',icon:'check'},
 cashclose:{label:'Cash close',icon:'payments'},alerts:{label:'Alerts',icon:'notifications'},announcements:{label:'Notice',icon:'mail'},
 idcards:{label:'ID cards & QR',icon:'profile'},ledger:{label:'Payment history',icon:'ledger'},
};
/** Overview sections the owner may hide (the data stays reachable from each section's own page). */
export const DASHBOARD_SECTIONS:Record<string,string>={analytics:'Live analytics',admissions:'Admissions & collections',trend:'12-month finance trend',
 activity:'Recent activity',schedule:'Class schedule',announcements:'Announcements',cashflow:'Income & expense summary'};
export const DEFAULT_PREFS={quickActions:['attendance','questions','admission','students','collect','verify-payments','cashclose'],hiddenSections:[] as string[]};
export type DashboardPrefs={quickActions:string[];hiddenSections:string[];revision:number;editable:boolean};

const FALLBACK:DashboardPrefs={...DEFAULT_PREFS,revision:0,editable:false};
let state:DashboardPrefs=FALLBACK,loading:Promise<void>|null=null;
const listeners=new Set<()=>void>();
const emit=()=>listeners.forEach(l=>l());
const clean=(ids:unknown,allowed:Record<string,unknown>)=>Array.isArray(ids)?[...new Set(ids.filter((x):x is string=>typeof x==='string'&&x in allowed))]:null;

/** Loads once per page view; `editable` is false until the dashboard setting exists in the database. */
export function loadDashboardPrefs(force=false){
 if(loading&&!force)return loading;
 loading=managementRead<Record<string,{value:Record<string,unknown>;revision:number}>>('settings',{}).then(all=>{
  const d=all?.dashboard;if(!d){state=FALLBACK;emit();return;}
  state={quickActions:clean(d.value.quickActions,QUICK_ACTIONS)??DEFAULT_PREFS.quickActions,hiddenSections:clean(d.value.hiddenSections,DASHBOARD_SECTIONS)??[],revision:Number(d.revision)||0,editable:true};emit();
 }).catch(()=>{state=FALLBACK;emit();});
 return loading;
}
export async function saveDashboardPrefs(next:{quickActions:string[];hiddenSections:string[]}){
 await managementCommand('settings-write',{key:'dashboard',patch:next,revision:state.revision});
 await loadDashboardPrefs(true);
}
export function useDashboardPrefs(){
 return useSyncExternalStore(l=>{listeners.add(l);if(!loading)void loadDashboardPrefs();return()=>{listeners.delete(l);};},()=>state,()=>FALLBACK);
}
