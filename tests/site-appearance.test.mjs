import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {siteAppearance,APPEARANCE_DEFAULTS} from '../src/client/site-appearance.mjs';
import {validateCmsFields,APPEARANCE_EFFECT_FIELDS} from '../src/client/cms-fields.mjs';

test('Look & effects: missing or broken values fall back to the recommended defaults',()=>{
 assert.deepEqual(siteAppearance(null),{...APPEARANCE_DEFAULTS,introWords:[...APPEARANCE_DEFAULTS.introWords]});
 const a=siteAppearance({introStyle:'fireworks',hero3d:'off',headingFont:'modern',effectLevel:'gentle',smoothScroll:'yes',enableMotion:false,logoStyle:'classic',visualStyle:'classic'});
 assert.equal(a.introStyle,'monogram');assert.equal(a.hero3d,'off');assert.equal(a.headingFont,'modern');assert.equal(a.effectLevel,'gentle');
 assert.equal(a.smoothScroll,false,'only a real true switches smooth scrolling on');assert.equal(a.enableMotion,false);assert.equal(a.logoStyle,'classic');assert.equal(a.visualStyle,'classic');
});
test('Look & effects: opening words are trimmed, de-controlled and limited to six',()=>{
 const a=siteAppearance({introWords:['  বীজগণিত ','Geo\u0007metry','',7,'a','b','c','d','e']});
 assert.deepEqual(a.introWords,['বীজগণিত','Geometry','a','b','c','d']);
 assert.deepEqual(siteAppearance({introWords:[]}).introWords,APPEARANCE_DEFAULTS.introWords);
});
test('Look & effects: the CMS schema accepts the new fields and rejects unknown values',()=>{
 const ok={appearance:{visualStyle:'premium',enableMotion:true,introStyle:'off',introWords:['Algebra','জ্যামিতি'],logoStyle:'monogram',headingFont:'editorial',effectLevel:'cinematic',hero3d:'atom',smoothScroll:true}};
 assert.equal(validateCmsFields('GLOBAL_FOOTER',ok),true);
 assert.equal(validateCmsFields('GLOBAL_FOOTER',{appearance:{introStyle:'fireworks'}}),false);
 assert.equal(validateCmsFields('GLOBAL_FOOTER',{appearance:{introWords:['1','2','3','4','5','6','7']}}),false);
 assert.equal(validateCmsFields('GLOBAL_FOOTER',{appearance:{unknown:true}}),false);
});
test('Look & effects migration mirrors the client schema and is additive only',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261215120000_site_appearance_effects.sql',import.meta.url),'utf8');
 assert.ok(sql.includes(JSON.stringify(APPEARANCE_EFFECT_FIELDS)),'database schema fields match cms-fields.mjs');
 assert.doesNotMatch(sql,/delete from public\.|drop table|disable row level security/i);
});
