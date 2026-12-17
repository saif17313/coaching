import {publicText} from '@/client/public-content-policy.mjs';
import {tabTitle} from '@/shared/brand-title.mjs';
import {SiteExperience} from '@/components/website/SiteExperience';
import {publicNavigation,publicPage,publicSettings} from '@/server/website/public-site';
import {notFound} from 'next/navigation';
import type {Metadata} from 'next';
// ISR: served from the cache and re-rendered at most every 60 s, or at once after a publish (public-cache.ts).
export const revalidate=60;
// No pages are built ahead of time; each one is rendered on its first visit and then cached.
export async function generateStaticParams(){return [];}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{const {slug}=await params;const p=await publicPage(slug);return p?{title:tabTitle(publicText(p.seoTitle)||p.title),description:publicText(p.seoDescription),robots:{index:true,follow:true}}:{title:'Not found',robots:{index:false,follow:false}};}
export default async function SiteContentPage({params}:{params:Promise<{slug:string}>}){const {slug}=await params;const [page,settings,navigation,home]=await Promise.all([publicPage(slug),publicSettings(),publicNavigation(),publicPage('home')]);if(!page)notFound();return <SiteExperience page={page} settings={settings} navigation={navigation} related={{home}}/>;}
