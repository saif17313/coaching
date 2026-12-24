// Admin and staff teacher accounts (owner, 2026-12-23).
// Staff admit Students, take payments, run batches and exams, and edit the website (owner, 2026-12-23: full website access).
// Only the admin opens the money records and reports, centre settings, the audit log and staff accounts. The proxy checks every admin-only request
// (below) against the database (coaching_current_teacher_access), so hiding a menu item is never the only guard.

/** Portal pages a staff account does not see (ids from the teacher page list). */
export const ADMIN_ONLY_PAGES=Object.freeze(['ledger','verify-payments','plans','fees','finance','expenses','audit']);

const ID='[^/]+';
const TEACHER='/api/v1/teacher';
/** Admin-only teacher API paths, whatever the method. */
const ADMIN_PATHS=[
 new RegExp(`^${TEACHER}/audit-logs(?:/|$)`),
 new RegExp(`^${TEACHER}/sms(?:/|$)`),
 new RegExp(`^${TEACHER}/management-summary(?:/|$)`), // money totals (Overview and Payments)
 new RegExp(`^${TEACHER}/staff(?:/|$)`),
 new RegExp(`^${TEACHER}/batches/${ID}/(?:cashflow|finance-report|expenses|fee-plans)(?:/|$)`),
 new RegExp(`^${TEACHER}/(?:expenses|fee-plans)(?:/|$)`),
 new RegExp(`^${TEACHER}/payments/${ID}/refund$`),
 new RegExp(`^${TEACHER}/dues/${ID}/(?:waive|adjustments)$`),
];
/** Allow-listed management reads (GET) and commands (POST) that belong to admin-only pages. */
const ADMIN_READS=new Set(['payment-ledger','online-payments','claims-inbox','finance-trend','dashboard','payment-sms-log']);
const ADMIN_COMMANDS=new Set([
 'claim-review',                                       // Payment verification
 'fee-rule','bill-period','billing-month','batch-month','apply-concessions', // Monthly fee setup and the billing calendar
 'batch-exam-fee','student-month-fee','student-month-fee-cancel','month-fee-adjust','admission-fee-relief', // fee changes and waivers
 'settings-write','batch-id-prefix','alert-rules',     // centre Settings
 'payment-sms-switch',                                  // Settings → SMS: payment SMS on/off
]);
const MANAGEMENT=new RegExp(`^${TEACHER}/management/([a-z0-9-]+)$`);

/** True when only an admin teacher may make this request. */
export function adminOnlyTeacherRequest(method,pathname){
 if(typeof pathname!=='string'||!pathname.startsWith(TEACHER+'/'))return false;
 const path=pathname.replace(/\/+$/,'');
 const management=MANAGEMENT.exec(path);
 if(management){
  const action=management[1];
  return String(method).toUpperCase()==='GET'?ADMIN_READS.has(action):ADMIN_COMMANDS.has(action)||ADMIN_READS.has(action);
 }
 return ADMIN_PATHS.some(pattern=>pattern.test(path));
}

/**
 * 'admin' | 'staff' for an active teacher token, null for anyone else (the route itself then refuses).
 * Before the staff migration is applied no staff account can exist, so a missing function means 'admin'.
 */
export async function readTeacherAccess(token,{root,key,fetchImpl=fetch}){
 const response=await fetchImpl(new URL('/rest/v1/rpc/coaching_current_teacher_access',root),{method:'POST',
  headers:{apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json',Accept:'application/json'},body:'{}',
  cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
 if(response.status===401)return null;
 if(!response.ok){
  const body=await response.json().catch(()=>null);
  const code=body&&typeof body==='object'?String(body.code??''):'';
  if(response.status===404&&code==='PGRST202')return 'admin';
  throw Object.assign(new Error('ACCESS_CHECK_UNAVAILABLE'),{status:503});
 }
 const value=await response.json().catch(()=>null);
 return value==='admin'||value==='staff'?value:null;
}
