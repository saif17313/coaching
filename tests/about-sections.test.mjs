import test from 'node:test';
import assert from 'node:assert/strict';
import {CMS_FORMS,validateSchema} from '../src/client/cms-fields.mjs';
import {ABOUT_PARTS,aboutEditorSchema,aboutEntries,isAboutPart,isAboutProfile} from '../src/client/about-sections.mjs';

test('every About part has a short form made only of fields the CMS stores',()=>{
 for(const [key,part] of Object.entries(ABOUT_PARTS)){
  const full=CMS_FORMS[key].section.properties[part.list],form=aboutEditorSchema(key,{}),list=form.properties[part.list];
  assert.equal(list.type,'array',key);
  const stored=(full.oneOf?.find(x=>x.type==='array')??full).items.properties;
  assert.deepEqual(Object.keys(list.items.properties),Object.keys(part.row),`${key}: a named field is missing from the CMS contract`);
  for(const name of Object.keys(list.items.properties))assert.ok(stored[name],`${key}.${name}`);
 }
 assert.equal(aboutEditorSchema('HOME_HERO',{}),null);
 assert.ok(aboutEditorSchema('ABOUT_HERO',{}).properties.imageUrl);
});
test('a training record saved in the old single form keeps a form that accepts it',()=>{
 const single={title:'Saved training'};
 assert.ok(validateSchema(single,aboutEditorSchema('ABOUT_TRAINING',{training:single}).properties.training));
 assert.equal(aboutEntries({sectionKey:'ABOUT_TRAINING',content:{training:single}}).length,1);
});
test('blank rows never reach visitors',()=>{
 const section={sectionKey:'ABOUT_EDUCATION',content:{education:[{id:'x',displayOrder:1,degree:' '},{degree:'HSC'},{},null]}};
 assert.deepEqual(aboutEntries(section),[{degree:'HSC'}]);
 assert.deepEqual(aboutEntries({sectionKey:'ABOUT_EDUCATION',content:{}}),[]);
 assert.deepEqual(aboutEntries({sectionKey:'ABOUT_EDUCATION',content:null}),[]);
});
test('the banner turns into the teacher profile once a name or photo is saved',()=>{
 assert.equal(isAboutProfile({sectionKey:'ABOUT_HERO',content:{name:'Teacher'}}),true);
 assert.equal(isAboutProfile({sectionKey:'ABOUT_HERO',content:{name:' '}}),false);
 assert.equal(isAboutProfile({sectionKey:'HOME_HERO',content:{name:'Teacher'}}),false);
 assert.equal(isAboutPart('ABOUT_SKILLS'),true);assert.equal(isAboutPart('ABOUT_HERO'),false);assert.equal(isAboutPart(undefined),false);
});
