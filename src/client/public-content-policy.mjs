/** Only explicitly disclosed sample cards may be published as demonstration content. */
export function isPublishedSample(value){return typeof value?.title==='string'&&value.title.startsWith('[SAMPLE] ')&&typeof value.description==='string'&&value.description.startsWith('Illustrative sample');}
export function isPlaceholderRecord(value){return value?.metadata?.demo===true||value?.demo===true||/\b(?:DEMO|PLACEHOLDER|sample entry|illustrative only|not a real|not a scheduled|not a real student)\b/i.test([value?.title,value?.description].filter(Boolean).join(' '));}
const copy=new Map([
 ['Explore sample courses','Find your next learning path'],
 ['Replace with real subjects and current batch details.','Explore courses and choose the right learning space.'],
 ['A sample outline: explain first principles, practice actively, review thoughtfully, and build independent problem-solving habits.','Understand the principles. Practice with purpose. Build independent problem-solving habits.'],
 ['Build a stronger foundation.Learn with direction.Testing...','Build a stronger foundation. Learn with direction.'],
 ['DEMO PREVIEW - A sample learning space for physics, mathematics, class and exam preparation. Actual enrollment and dates will be announced by the coaching team.','Explore structured learning in physics, mathematics and exam preparation. Contact the coaching team for current batches and admission details.'],
 ['Sample themes to customize.','Clear explanations, purposeful practice and thoughtful feedback.'],
]);
export function publicText(value){if(typeof value!=='string')return value;const exact=copy.get(value.trim());if(exact)return exact;if(/\b(?:DEMO PREVIEW|DEMO ONLY|DEMO data|DEMO PLACEHOLDER|Replace with|Sample placeholder)/i.test(value.trim()))return '';
 // Editor instructions typed into public fields are meant for administrators, never for visitors.
 if(/^(?:Update (?:the )?global CMS settings|Admin note:)/i.test(value.trim()))return '';return value;}
export function publicContactEmail(value){return typeof value==='string'&&!/@(?:example\.(?:invalid|com|org|net)|test\.com)$/i.test(value.trim())?value:'';}
/** A record the Teacher marked as DEMO on purpose (the DEMO checkbox, or a name starting "DEMO "). It is shown with a visible Demo label, never as a real claim. */
export function isLabelledDemo(value){return value?.metadata?.demo===true||value?.demo===true||/^DEMO\s/.test(typeof value?.title==='string'?value.title:'')||/^DEMO\s/.test(typeof value?.name==='string'?value.name:'');}
const publishable=value=>!value?.title?.startsWith?.('[SAMPLE] ')&&(!isPlaceholderRecord(value)||isLabelledDemo(value));
function clean(value){if(Array.isArray(value))return value.filter(publishable).map(clean);if(value&&typeof value==='object'){if(!publishable(value))return null;return Object.fromEntries(Object.entries(value).map(([key,next])=>[key,['email','contactEmail'].includes(key)?publicContactEmail(next):['title','heading','body','description','headline','tagline','teacherBio','subtitle','title1','title2','footerText'].includes(key)?publicText(next):clean(next)]));}return value;}
export function publicPageContent(page){if(!page)return page;return {...page,title:publicText(page.title),sections:page.sections.map(section=>({...section,heading:publicText(section.heading),body:publicText(section.body),content:clean(section.content),items:section.items.filter(publishable).map(item=>({...item,title:publicText(item.title),description:publicText(item.description),metadata:clean(item.metadata)}))})).filter(section=>!['results','reviews','gallery','news'].includes(section.kind)||section.items.length>0||section.sectionKey==='REVIEWS_ITEMS'||(page.slug==='reviews'&&section.kind==='reviews')||section.sectionKey&&section.content&&Object.values(section.content).some(value=>Array.isArray(value)&&value.length>0))};}
