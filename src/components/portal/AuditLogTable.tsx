'use client';
/** Audit log (owner 2026-12-24): who did what and when, by name and in Bangladesh time, instead of raw ids. */
type Row={id:string|number;actorId:string;actorName?:string|null;action:string;entityId:string;entityName?:string|null;occurredAt:string};
const rowsOf=(data:unknown):Row[]=>{const d=data&&typeof data==='object'?(data as Record<string,unknown>):{};return Array.isArray(d.items)?(d.items as Row[]).filter(r=>r&&typeof r.action==='string'):[];};
/** "student.admission_charge" → "Student admission charge". */
export const auditActionLabel=(action:string)=>{const t=action.replace(/[._]+/g,' ').trim();return t?t[0].toUpperCase()+t.slice(1):'—';};
export const auditWhen=(iso:string)=>Number.isNaN(Date.parse(iso))?'—':new Date(iso).toLocaleString('en-GB',{timeZone:'Asia/Dhaka',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true});
export function AuditLogTable({data}:{data:unknown}){
 const rows=rowsOf(data);
 if(!rows.length)return <div className="portal-empty"><span>✓</span><h3>No activity yet</h3><p>Changes made by the admin and staff will appear here.</p></div>;
 return <div className="premium-table-wrap" role="region" aria-label="Audit log" tabIndex={0}><table className="portal-table"><caption className="sr-only">Who changed what, newest first (Bangladesh time)</caption>
  <thead><tr><th scope="col">When (Bangladesh time)</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">Record</th></tr></thead>
  <tbody>{rows.map(r=><tr key={String(r.id)}><td>{auditWhen(r.occurredAt)}</td><td>{r.actorName||'Unknown account'}</td><td>{auditActionLabel(r.action)}</td><td>{r.entityName||'—'}</td></tr>)}</tbody></table></div>;
}
