/** Older CMS titles still carry the previous names; the tab always shows the current brand (owner, 2026-12-10). */
export const BRAND='Basic Math';
export function brandTitle(t){return String(t??'').replace(/\s+Demo$/i,'').replace(/\b(Musa\s+Sir|EduCentre)\b(['’]s)?(\s+Coaching)?/gi,BRAND).trim()||BRAND;}
