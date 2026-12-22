import {CMS_FORMS,validateSchema} from './cms-fields.mjs';
/**
 * The About page's own parts (teacher portfolio): which list each part shows, and the short form a non-technical
 * editor sees. Presentation and editor configuration only; the CMS field contract stays in cms-fields.mjs.
 */
const SECTION_HEAD={badge:'Small label above the heading',title2:'Gold words at the end of the heading'};
export const ABOUT_PARTS=Object.freeze({
 ABOUT_METRICS:{entry:'highlight',label:'Highlights in numbers',list:'metrics',heading:'Highlights in numbers',row:{value:'Number (for example 10+)',label:'What it counts',description:'Short note'}},
 ABOUT_EDUCATION:{entry:'education entry',label:'Education timeline',list:'education',heading:'Education',row:{degree:'Degree / exam (for example HSC, BSc)',institution:'Institution',year:'Year or period',gpa:'GPA / class',status:'Status (for example Completed)',description:'Details',mediaId:'Institution photo or logo'}},
 ABOUT_RESEARCH_EXP:{entry:'research entry',label:'Research experience',list:'researchData',heading:'Research experience',row:{title:'Research title',type:'Type (for example Undergraduate thesis)',year:'Year or period',supervisor:'Supervisor',coSupervisors:'Co-supervisors',summary:'Summary',focusArea:'Focus area',techniques:'Techniques',outcome:'Outcome'}},
 ABOUT_PUBLICATIONS:{entry:'publication',label:'Publications',list:'publications',heading:'Publications',row:{title:'Title',type:'Type',year:'Year',venue:'Journal / conference',status:'Status (for example Published)',location:'Location',summary:'Summary',link:'Link to the paper',doiLink:'DOI link',certificateLink:'Certificate link'}},
 ABOUT_TRAINING:{entry:'training',label:'Training and workshops',list:'training',heading:'Training',row:{title:'Training title',institution:'Organization',year:'Duration or year',subtitle:'Topics covered (separate with commas)',description:'Description',mediaId:'Certificate or photo',url:'Link'}},
 ABOUT_PROJECTS:{entry:'project',label:'Projects',list:'projects',heading:'Projects',row:{title:'Project title',category:'Category (visitors can filter by it)',year:'Year',shortDescription:'Short description',fullDescription:'Full description (opens in a window)',imageUrl:'Photo',isFeatured:'Show large at the top',technologies:'Tags',metrics:'Key numbers',actionLinks:'Buttons'}},
 ABOUT_SKILLS:{entry:'area of expertise',label:'Expertise',list:'skills',heading:'Expertise',row:{title:'Area',description:'Description',skills:'Topics',progress:'Level in % (optional, for example 85)'}},
 ABOUT_ECA:{entry:'activity',label:'Activities beyond class',list:'ecaList',heading:'Beyond the classroom',row:{role:'Role',organization:'Organization / programme',tag:'Tag',startDate:'Start',endDate:'End',duration:'Duration',location:'Location',type:'Type',description:'Description',logoUrl:'Logo',coverImage:'Cover photo'}},
});
const HERO_FIELDS={imageUrl:'Photo of the teacher',headerFocalX:'Photo position, left to right (0 to 100)',headerFocalY:'Photo position, top to bottom (0 to 100)',greeting:'Greeting (for example Assalamu Alaikum, I am)',name:'Name',role:'Title (for example Mathematics teacher)',organization:'Organization and city',summary:'Biography',quote:'Quote',heroStats:'Short facts (up to 4)',phone:'Phone',email:'Email',location:'Address',socialLinks:'Social links'};
const NESTED={heroStats:{label:'Label',value:'Fact',subValue:'Short note'},socialLinks:{platform:'Platform (Facebook, YouTube, WhatsApp...)',url:'Link'},metrics:{value:'Value',label:'Label'},actionLinks:{label:'Button text',url:'Link'}};
/** Keep only the listed fields, in this order, with plain names. Values of fields left out stay stored untouched. */
function pick(schema,names){
 return {...schema,properties:Object.fromEntries(Object.entries(names).flatMap(([key,title])=>{
  const field=schema.properties?.[key];if(!field)return [];
  const items=field.items?.properties&&NESTED[key]?pick(field.items,NESTED[key]):field.items;
  return [[key,{...field,title,...(items?{items}:{})}]];}))};
}
/** Short editor form for one About part, or null when the key is not an About part. */
export function aboutEditorSchema(key,content){
 const form=CMS_FORMS[key]?.section;
 if(key==='ABOUT_HERO')return pick(form,HERO_FIELDS);
 const part=ABOUT_PARTS[key];if(!part)return null;
 let field=form.properties[part.list];
 // Training has an older single-record form; a record saved that way keeps its form, everything else is a list.
 if(field.oneOf){const saved=content?.[part.list],single=saved&&!Array.isArray(saved)&&Object.keys(saved).length>0;
  const branch=field.oneOf.find(x=>single?validateSchema(saved,x):x.type==='array');field={...branch,title:field.title};}
 const list=field.type==='array'?{...field,title:part.entry,items:pick(field.items,part.row)}:field;
 const head=form.properties.header?{header:pick({...form.properties.header,title:'Heading style'},SECTION_HEAD)}:{};
 return {...form,properties:{...head,[part.list]:list}};
}
const filled=value=>Array.isArray(value)?value.some(filled):value&&typeof value==='object'?Object.entries(value).some(([key,next])=>!['id','displayOrder','iconName','icon','colorTheme'].includes(key)&&filled(next)):typeof value==='string'&&value.trim()!=='';
/** Entries that actually say something (blank rows added by mistake never reach visitors). */
export function aboutEntries(section){
 const part=ABOUT_PARTS[section?.sectionKey];if(!part)return [];
 const raw=section.content?.[part.list],rows=Array.isArray(raw)?raw:raw&&typeof raw==='object'?[raw]:[];
 return rows.filter(row=>row&&typeof row==='object'&&!Array.isArray(row)&&filled(row));
}
export const isAboutPart=key=>Object.hasOwn(ABOUT_PARTS,key??'');
/** The About banner becomes the teacher's profile as soon as a name or photo is saved. */
export const isAboutProfile=section=>section?.sectionKey==='ABOUT_HERO'&&['name','imageUrl'].some(key=>typeof section.content?.[key]==='string'&&section.content[key].trim()!=='');
