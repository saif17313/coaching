import {notFound} from 'next/navigation';
import Link from '@/components/common/ProgressLink';
import Image from '@/components/website/SiteImage';
import {SitePresentation} from '@/components/website/SitePresentation';
import {publicPageContent,publicText} from '@/client/public-content-policy.mjs';
import {tabTitle} from '@/shared/brand-title.mjs';
import type {Metadata} from 'next';
import {publicPage,publicSettings,publicNavigation} from '@/server/website/public-site';
import {ItemDetails} from '@/components/website/TypedContent';
import {AlbumView} from '@/components/website/GalleryAlbums';
// ISR: served from the cache and re-rendered at most every 60 s, or at once after a publish (public-cache.ts).
export const revalidate=60;
// No pages are built ahead of time; each one is rendered on its first visit and then cached.
export async function generateStaticParams(){return [];}
export async function generateMetadata({params}:{params:Promise<{slug:string;itemId:string}>}):Promise<Metadata>{
 const {slug,itemId}=await params;if(!/^[0-9a-f-]{36}$/.test(itemId))return {title:'Not found',robots:{index:false,follow:false}};
 const page=publicPageContent(await publicPage(slug)),item=page?.sections.flatMap(s=>s.items).find(i=>i.id===itemId);
 if(!page||!item)return {title:'Not found',robots:{index:false,follow:false}};
 const section=tabTitle(publicText(page.seoTitle)||page.title),title=typeof section==='string'?`${item.title} · ${section}`:item.title;
 return {title,description:publicText(item.description).slice(0,300)||undefined,robots:{index:true,follow:true}};
}
export default async function PublishedItem({params}:{params:Promise<{slug:string;itemId:string}>}){
 const {slug,itemId}=await params;
 if(!/^[0-9a-f-]{36}$/.test(itemId))notFound();
 const page=publicPageContent(await publicPage(slug)),section=page?.sections.find(s=>s.items.some(i=>i.id===itemId)),item=section?.items.find(i=>i.id===itemId);
 if(!page||!section||!item)notFound();
 const [settings,navigation,home]=await Promise.all([publicSettings(),publicNavigation(),publicPage('home')]);
 if(section.kind==='gallery')return <SitePresentation page={page} settings={settings} navigation={navigation} related={{home}}><div className="tale-item-page ga-item-page"><AlbumView item={item} backHref={`/site/${slug}`}/></div></SitePresentation>;
 return <SitePresentation page={page} settings={settings} navigation={navigation} related={{home}}><div className="tale-item-page"><Link href={`/site/${slug}`}>← {page.title}</Link><article className="tale-block"><h1>{item.title}</h1>{item.mediaId&&<Image unoptimized src={`/api/v1/public/media/${item.mediaId}`} alt={item.title} width={960} height={640}/>}<p>{item.description}</p>{item.metadata&&<ItemDetails section={section} value={item.metadata}/>}</article></div></SitePresentation>;
}
