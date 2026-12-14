/** Public website look & effects, read from the published GLOBAL_FOOTER.appearance JSON. Unknown or missing values use the defaults. */
export const APPEARANCE_DEFAULTS=Object.freeze({visualStyle:'premium',enableMotion:true,introStyle:'monogram',introWords:['Algebra','Geometry','Calculus','Statistics'],logoStyle:'monogram',headingFont:'editorial',effectLevel:'cinematic',hero3d:'geometry',smoothScroll:false});
const pick=(value,allowed,fallback)=>allowed.includes(value)?value:fallback;
const clean=text=>String(text).replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,40);
export function siteAppearance(raw){
 const a=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};const d=APPEARANCE_DEFAULTS;
 const words=Array.isArray(a.introWords)?a.introWords.filter(w=>typeof w==='string').map(clean).filter(Boolean).slice(0,6):[];
 return {
  visualStyle:pick(a.visualStyle,['premium','classic'],d.visualStyle),
  enableMotion:a.enableMotion!==false,
  introStyle:pick(a.introStyle,['monogram','classic','off'],d.introStyle),
  introWords:words.length?words:[...d.introWords],
  logoStyle:pick(a.logoStyle,['monogram','classic'],d.logoStyle),
  headingFont:pick(a.headingFont,['editorial','classic','modern'],d.headingFont),
  effectLevel:pick(a.effectLevel,['cinematic','gentle'],d.effectLevel),
  hero3d:pick(a.hero3d,['geometry','atom','off'],d.hero3d),
  smoothScroll:a.smoothScroll===true,
 };
}
