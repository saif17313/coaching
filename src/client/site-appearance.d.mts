export type SiteAppearance={visualStyle:'premium'|'classic';enableMotion:boolean;introStyle:'monogram'|'classic'|'off';introWords:string[];logoStyle:'monogram'|'classic';headingFont:'editorial'|'classic'|'modern';effectLevel:'cinematic'|'gentle';hero3d:'geometry'|'atom'|'off';smoothScroll:boolean};
export const APPEARANCE_DEFAULTS:Readonly<SiteAppearance>;
export function siteAppearance(raw:unknown):SiteAppearance;
