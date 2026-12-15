import {publicText} from '@/client/public-content-policy.mjs';
import {brandTitle} from '@/shared/brand-title.mjs';
import {SiteExperience} from '@/components/website/SiteExperience';
import {publicNavigation,publicPage,publicSettings} from '@/server/website/public-site';
import type {Metadata} from 'next';
// ISR: served from the cache and re-rendered at most every 60 s, or at once after a publish (public-cache.ts).
export const revalidate=60;
export async function generateMetadata():Promise<Metadata>{
 const [page,settings]=await Promise.all([publicPage('home'),publicSettings()]);
 // Falls back to the published tagline / footer text when the home page has no SEO description.
 const description=publicText(page?.seoDescription??'')||publicText(settings?.settings.tagline??'')||publicText(settings?.settings.footerText??'');
 return page?{title:brandTitle(publicText(page.seoTitle)),description:description||undefined,robots:{index:true,follow:true}}:{title:'Basic Math | Learning Studio',robots:{index:false,follow:false}};
}
export default async function HomePage(){const [page,settings,navigation]=await Promise.all([publicPage('home'),publicSettings(),publicNavigation()]);const slugs=['about','courses','results','reviews','news-events','gallery'];const loaded=await Promise.all(slugs.map(slug=>publicPage(slug)));const related=Object.fromEntries(slugs.map((slug,i)=>[slug,loaded[i]]));return <SiteExperience page={page} settings={settings} navigation={navigation} related={related}/>;}
