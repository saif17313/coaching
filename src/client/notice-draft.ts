/** Opens the Notices page with a notice already filled in (from the timetable or a batch month). */
export type NoticeDraft={batchIds:string[];kind:'class_off'|'batch_off'|'time_change'|'notice';from:string;to:string};
const KEY='v4.noticeDraft';
export function openNoticeDraft(draft:NoticeDraft){
 try{sessionStorage.setItem(KEY,JSON.stringify(draft));}catch{}
 window.dispatchEvent(new CustomEvent('educentre:open-tab',{detail:'notices'}));
}
export const clearNoticeDraft=()=>{try{sessionStorage.removeItem(KEY);}catch{}};
export function readNoticeDraft():NoticeDraft|null{
 try{const raw=sessionStorage.getItem(KEY);if(!raw)return null;const d=JSON.parse(raw) as NoticeDraft;
  const day=/^\d{4}-\d{2}-\d{2}$/;
  if(!Array.isArray(d.batchIds)||!d.batchIds.every(x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x))||!day.test(d.from)||!day.test(d.to)||!['class_off','batch_off','time_change','notice'].includes(d.kind))return null;
  return d;}catch{return null;}
}
