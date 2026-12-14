import {Cormorant_Garamond,Fraunces,Hind_Siliguri,Manrope,Noto_Serif_Bengali} from 'next/font/google';

/** Public website typefaces, self-hosted by next/font. The Website Admin chooses the heading style (Look & effects). */
export const siteSerif=Fraunces({subsets:['latin'],axes:['opsz','SOFT'],display:'swap',preload:false,variable:'--font-site-serif'});
/** Editorial high-contrast serif for the "editorial" heading style (default), with italics for accent words. */
export const siteEditorial=Cormorant_Garamond({subsets:['latin'],weight:'variable',style:['normal','italic'],display:'swap',variable:'--font-site-editorial'});
export const siteSans=Manrope({subsets:['latin'],display:'swap',variable:'--font-site-sans'});
/** Bangla: only the Bengali subset, so the files download only on pages that actually contain Bangla text. */
export const siteBangla=Hind_Siliguri({subsets:['bengali'],weight:['400','500','600','700'],display:'swap',preload:false,variable:'--font-site-bn'});
export const siteBanglaSerif=Noto_Serif_Bengali({subsets:['bengali'],weight:['500','600','700'],display:'swap',preload:false,variable:'--font-site-bn-serif'});
export const siteFontVariables=[siteSerif,siteEditorial,siteSans,siteBangla,siteBanglaSerif].map(font=>font.variable).join(' ');
