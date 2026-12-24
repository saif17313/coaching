import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';

// profiles has only these columns (phase1 core + account_status). A select of any other column fails in
// PostgREST and returns no row, which sent signed-in teachers from the exam pages back to /portal.
const COLUMNS=new Set(['id','role','full_name','created_at','updated_at','account_status']);
const files=dir=>readdirSync(dir).flatMap(name=>{const path=join(dir,name);return statSync(path).isDirectory()?files(path):/\.(ts|tsx|mjs)$/.test(name)?[path]:[];});

test('every Supabase client select on profiles asks only for columns profiles has',()=>{
 const found=[];
 for(const file of files('src')){
  const text=readFileSync(file,'utf8');
  for(const m of text.matchAll(/\.from\(\s*["']profiles["']\s*\)\s*\.select\(\s*["'`]([^"'`]*)["'`]/g)){
   found.push(file);
   for(const column of m[1].split(',').map(c=>c.trim()).filter(Boolean))assert.ok(COLUMNS.has(column),`${file} selects profiles.${column}, which does not exist`);
  }
 }
 assert.ok(found.length>=4,'expected the exam stack profile reads to be checked');
});
