import type {MetadataRoute} from 'next';
import {publicNavigation} from '@/server/website/public-site';
import {siteOrigin} from '@/server/website/site-origin';
export const revalidate=3600;
/** Every published website page (the same list as the menu), so search engines find them. */
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
 const origin=siteOrigin(),pages=await publicNavigation();
 const slugs=['home',...pages.map(p=>p.slug).filter(s=>s!=='home')];
 return slugs.map(slug=>({url:slug==='home'?`${origin}/`:`${origin}/site/${slug}`,changeFrequency:slug==='home'||slug==='news-events'?'weekly':'monthly',priority:slug==='home'?1:slug==='courses'?0.9:0.7}));
}
