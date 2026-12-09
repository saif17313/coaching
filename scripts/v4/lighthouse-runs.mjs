// Lighthouse lab runs (3 per page and form factor) with medians. Dev tool; public pages only.
// Usage: node scripts/v4/lighthouse-runs.mjs <baseUrl> <outFile> [paths...]   (needs `lighthouse` resolvable and CHROME_PATH)
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const [,,base,out,...paths]=process.argv;
const LH=process.env.LIGHTHOUSE_BIN??'lighthouse';
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
const results=[];
for(const path of paths.length?paths:['/']){
 for(const form of ['mobile','desktop']){
  const runs=[];
  for(let i=0;i<3;i++){
   const dir=mkdtempSync(join(tmpdir(),'lh-'));const file=join(dir,'r.json');
   const args=[base+path,'--quiet','--output=json','--output-path='+file,'--only-categories=performance,accessibility,best-practices,seo','--chrome-flags=--headless=new --no-sandbox'];
   if(form==='desktop')args.push('--preset=desktop');
   const r=spawnSync(process.execPath,[LH,...args],{encoding:'utf8',timeout:240000});
   try{const j=JSON.parse(readFileSync(file,'utf8'));const a=j.audits,c=j.categories;
    runs.push({perf:Math.round(c.performance.score*100),a11y:Math.round(c.accessibility.score*100),bp:Math.round(c['best-practices'].score*100),seo:Math.round(c.seo.score*100),
     lcp:a['largest-contentful-paint'].numericValue,cls:a['cumulative-layout-shift'].numericValue,tbt:a['total-blocking-time'].numericValue,fcp:a['first-contentful-paint'].numericValue,
     bytes:a['total-byte-weight'].numericValue,requests:(a['network-requests']?.details?.items??[]).length,lcpElement:a['largest-contentful-paint-element']?.details?.items?.[0]?.items?.[0]?.node?.snippet?.slice(0,120)??''});}
   catch{runs.push({error:(r.stderr||r.stdout||'no output').slice(0,300)});}
  }
  const ok=runs.filter(x=>!x.error);
  const m=k=>ok.length?median(ok.map(x=>x[k])):null;
  results.push({path,form,runs:ok.length,perf:m('perf'),perfWorst:ok.length?Math.min(...ok.map(x=>x.perf)):null,a11y:m('a11y'),bp:m('bp'),seo:m('seo'),
   lcpMs:Math.round(m('lcp')??0),cls:+(m('cls')??0).toFixed(3),tbtMs:Math.round(m('tbt')??0),fcpMs:Math.round(m('fcp')??0),kb:Math.round((m('bytes')??0)/1024),requests:m('requests'),
   lcpElement:ok[0]?.lcpElement??'',errors:runs.filter(x=>x.error).map(x=>x.error)});
  console.log(JSON.stringify(results.at(-1)));
 }
}
writeFileSync(out,JSON.stringify({date:new Date().toISOString(),base,lighthouse:'12.8.2',results},null,1));
