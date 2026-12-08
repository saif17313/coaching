// npm run test:db — runs every *.db.mjs scenario against a fresh local PGlite database.
import {readdirSync} from 'node:fs';
const files=readdirSync(new URL('.',import.meta.url)).filter(f=>f.endsWith('.db.mjs')).sort();
let failed=0;
for(const f of files){
 const t=Date.now();
 try{await import('./'+f);console.log(`ok   ${f} (${Date.now()-t}ms)`);}
 catch(e){failed++;console.log(`FAIL ${f}: ${e?.message?.slice(0,500)} ${e?.where?('| '+e.where.slice(0,300)):''}`);}
}
console.log(`${files.length-failed}/${files.length} DB scenario files passed`);
process.exit(failed?1:0);
