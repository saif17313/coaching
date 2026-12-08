export const defaultPromotions=()=>({enabled:false,delaySeconds:1,slideSeconds:6,transition:'fade',transitionMs:400,frequency:'session',posters:[]});
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x);
const text=(x,max)=>typeof x==='string'&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const stamp=x=>x===null||typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(x)&&Number.isFinite(Date.parse(x));
export function safePromotionLink(value){
 if(value==='')return true;
 if(!text(value,2048)||/[\s\\]/.test(value))return false;
 if(value.startsWith('/')&&!value.startsWith('//'))return true;
 try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password;}catch{return false;}
}
export function validatePromotions(config,{allowEmpty=false}={}){
 if(!exact(config,['enabled','delaySeconds','slideSeconds','transition','transitionMs','frequency','posters'])||typeof config.enabled!=='boolean'||!integer(config.delaySeconds,0,30)||!integer(config.slideSeconds,3,60)||!integer(config.transitionMs,0,2000)||!['fade','slide','none'].includes(config.transition)||!['visit','session','day'].includes(config.frequency)||!Array.isArray(config.posters)||config.posters.length>12)throw Error('Check the display settings. You can add up to 12 posters.');
 const seen=new Set();for(const p of config.posters){
  if(!exact(p,['id','title','imageId','alt','link','buttonLabel','startsAt','endsAt','enabled'])||!uuid(p.id)||seen.has(p.id)||!uuid(p.imageId)||!text(p.title,120)||p.title.trim().length<2||!text(p.alt,250)||p.alt.trim().length<2||!safePromotionLink(p.link)||!text(p.buttonLabel,60)||!stamp(p.startsAt)||!stamp(p.endsAt)||typeof p.enabled!=='boolean'||p.startsAt&&p.endsAt&&Date.parse(p.startsAt)>=Date.parse(p.endsAt))throw Error('Each poster needs a title, image and image description. Its end time must be after its start time.');
  seen.add(p.id);
 }
 if(!allowEmpty&&config.enabled&&!config.posters.some(p=>p.enabled))throw Error('Add and enable at least one poster, or switch off promotional offers.');
 return config;
}
export const activePosters=(config,now=Date.now())=>config.enabled?config.posters.filter(p=>p.enabled&&(!p.startsAt||Date.parse(p.startsAt)<=now)&&(!p.endsAt||Date.parse(p.endsAt)>now)):[];
/** datetime-local fields always represent Bangladesh time, independent of browser timezone. */
export function toDhakaInput(iso){return iso?new Date(Date.parse(iso)+6*3600000).toISOString().slice(0,16):'';}
export function fromDhakaInput(value){if(!value)return null;const date=new Date(value+':00+06:00');if(Number.isNaN(date.getTime()))throw Error('Choose a valid date and time.');return date.toISOString();}
export const dhakaDay=(now=Date.now())=>new Date(now+6*3600000).toISOString().slice(0,10);
export function posterSchedule(p,now=Date.now()){
 if(!p.enabled)return 'Hidden';
 if(p.endsAt&&Date.parse(p.endsAt)<=now)return 'Expired';
 if(p.startsAt&&Date.parse(p.startsAt)>now)return 'Scheduled';
 return 'Showing now';
}
