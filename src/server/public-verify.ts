import 'server-only';
/** Anonymous, allow-listed verification lookups (Student ID card, question-paper set). No auth, no personal data beyond the projection. */
const ALLOWED=new Set(['coaching_public_verify_student','coaching_public_verify_paper_set','coaching_public_guardian_view']);
function config(){const raw=process.env.SUPABASE_URL,key=process.env.SUPABASE_ANON_KEY;
 if(!raw||!key||key.length>4096||/[\x00-\x20\x7f]/.test(key))return null;
 let root:URL;try{root=new URL(raw);}catch{return null;}
 const hosted=root.protocol==='https:'&&/^[a-z0-9-]+\.supabase\.co$/.test(root.hostname)&&!root.port;
 const local=process.env.NODE_ENV==='development'&&process.env.COACHING_LOCAL_SUPABASE_TESTING==='allow-loopback-54321'&&root.protocol==='http:'&&root.hostname==='127.0.0.1'&&root.port==='54321';
 if(!(hosted||local)||root.username||root.password||root.pathname!=='/'||root.search||root.hash)return null;return {root,key};}
export const TOKEN_PATTERN=/^[A-Za-z0-9_-]{40,64}$/;
export async function publicVerify(name:'coaching_public_verify_student'|'coaching_public_verify_paper_set'|'coaching_public_guardian_view',token:string):Promise<Record<string,unknown>|null>{
 if(!ALLOWED.has(name))return null;
 if(!TOKEN_PATTERN.test(token))return {status:'invalid'};
 const c=config();if(!c)return null;
 try{
  const res=await fetch(new URL(`/rest/v1/rpc/${name}`,c.root),{method:'POST',headers:{apikey:c.key,Authorization:`Bearer ${c.key}`,'Content-Type':'application/json'},
   body:JSON.stringify({p_token:token}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!res.ok)return null;const body:unknown=await res.json();
  return body&&typeof body==='object'&&!Array.isArray(body)?body as Record<string,unknown>:null;
 }catch{return null;}
}
/** Small in-memory limiter per instance (best effort on serverless). */
const hits=new Map<string,{n:number;t:number}>();
export function rateLimited(key:string,max=30,windowMs=60000){
 const now=Date.now(),h=hits.get(key);
 if(!h||now-h.t>windowMs){hits.set(key,{n:1,t:now});if(hits.size>5000)hits.clear();return false;}
 h.n++;return h.n>max;
}
