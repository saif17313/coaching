import 'server-only';
/** The public website address for absolute links (sitemap, robots). Only an https origin from the environment is used. */
export function siteOrigin(){
 for(const raw of [process.env.PUBLIC_SITE_ORIGIN,process.env.NEXT_PUBLIC_SITE_ORIGIN]){
  try{if(raw){const u=new URL(raw);if(u.protocol==='https:'&&!u.username&&!u.password)return u.origin;}}catch{}
 }
 return 'https://educentre-iota.vercel.app';
}
