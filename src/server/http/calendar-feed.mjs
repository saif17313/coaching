// Academic calendar feed: routine-based class days + exam schedule. Pure request handling; ports are injected.
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const validDate=v=>typeof v==='string'&&DATE.test(v)&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v&&v>='2000-01-01'&&v<='2100-12-31';
const json=(status,body,cache='no-store')=>Response.json(body,{status,headers:{'Cache-Control':cache}});
const TIME=/^(|([01][0-9]|2[0-3]):[0-5][0-9])$/;
const str=(v,max=200)=>typeof v==='string'&&v.length<=max;
/** Validate the RPC payload so the client never renders unexpected shapes. */
export function validFeed(data,from,to){
 if(!data||typeof data!=='object'||data.from!==from||data.to!==to||!['public','student','staff'].includes(data.scope))return false;
 if(!Array.isArray(data.batches)||!Array.isArray(data.classes)||!Array.isArray(data.exams)||data.classes.length>3000||data.exams.length>500)return false;
 const okBatch=b=>b&&str(b.id,36)&&str(b.name,160)&&str(b.code,40);
 const okClass=c=>c&&validDate(c.date)&&c.date>=from&&c.date<=to&&str(c.batchId,36)&&str(c.batchName,160)&&str(c.subject)&&TIME.test(c.start)&&TIME.test(c.end)&&str(c.room,100)
  &&['scheduled','completed','cancelled'].includes(c.status)&&str(c.topic,300)&&(c.mark===null||['present','late','absent','excused'].includes(c.mark));
 const okExam=e=>e&&str(e.id,36)&&validDate(e.date)&&TIME.test(e.start)&&TIME.test(e.end)&&str(e.batchId,36)&&str(e.batchName,160)&&str(e.title,160)&&str(e.subject)&&typeof e.draft==='boolean';
 return data.batches.every(okBatch)&&data.classes.every(okClass)&&data.exams.every(okExam);
}
/** @param {{scope:'public'|'student'|'teacher',verify?:(token:string)=>Promise<{role:string}>,call:(token:string,args:object)=>Promise<unknown>}} ports */
export function createCalendarFeedRoute({scope,verify,call}){
 return async request=>{
  if(request.method!=='GET')return json(405,{success:false,error:{code:'METHOD_NOT_ALLOWED'}});
  const q=new URL(request.url).searchParams;const from=q.get('from'),to=q.get('to');
  if([...q.keys()].some(k=>k!=='from'&&k!=='to')||!validDate(from)||!validDate(to)||from>to||(Date.parse(to)-Date.parse(from))/86400000>62)
   return json(400,{success:false,error:{code:'INVALID_QUERY'}});
  let token='';
  if(scope!=='public'){
   token=/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(request.headers.get('authorization')??'')?.[1]??'';
   if(!token)return json(401,{success:false,error:{code:'UNAUTHORIZED'}});
   try{const actor=await verify(token);if(actor.role!==scope)return json(403,{success:false,error:{code:'FORBIDDEN'}});}
   catch(e){const s=e?.status===401?401:403;return json(s,{success:false,error:{code:s===401?'UNAUTHORIZED':'FORBIDDEN'}});}
  }
  try{
   const data=await call(token,{p_from:from,p_to:to});
   if(!validFeed(data,from,to))throw Error('UPSTREAM_DATA_INVALID');
   return json(200,{success:true,data},scope==='public'?'public, max-age=60, s-maxage=300, stale-while-revalidate=600':'no-store');
  }catch{return json(503,{success:false,error:{code:'CALENDAR_UNAVAILABLE'}});}
 };
}
