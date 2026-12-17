/** Older CMS titles still carry the previous names; the tab always shows the current brand (owner, 2026-12-10). */
export const BRAND='Basic Math';
export function brandTitle(t){return String(t??'').replace(/\s+Demo$/i,'').replace(/\b(Musa\s+Sir|EduCentre)\b(['’]s)?(\s+Coaching)?/gi,BRAND).trim()||BRAND;}
/** Browser-tab title: the layout template adds " | Basic Math" once, so a CMS title that already ends with the brand is trimmed. */
export function tabTitle(t){const full=brandTitle(t),core=full.replace(new RegExp('\\s*[|·\\-–—]\\s*'+BRAND+'\\s*$','i'),'').trim();return core&&core.toLowerCase()!==BRAND.toLowerCase()?core:{absolute:BRAND};}
