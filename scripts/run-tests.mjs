import {readdirSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
// Run application tests only. Unpacked installer payloads are not a test workspace.
function collect(directory,pattern){return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?collect(join(directory,entry.name),pattern):pattern.test(entry.name)?[join(directory,entry.name)]:[]);}
const args=process.argv.slice(2);
const run=(pre,files)=>{if(!files.length)return 0;const r=spawnSync(process.execPath,[...pre,'--test',...args,...files.sort()],{stdio:'inherit'});if(r.error)throw r.error;return r.status??1;};
// 1. EduCentre's own tests (.mjs / .cjs / .js).
const own=run([],collect('tests',/\.test\.(?:mjs|cjs|js)$/));
// 2. Tests ported with the exam stack from Shifat's Tales (TypeScript, run through tsx as in that repo).
const ported=run(['--import','./tests/exam-stack/test-env.mjs','--import','tsx'],collect('tests',/\.test\.ts$/));
process.exitCode=own||ported;
