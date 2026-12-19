import {PageHero,HEADER_FIELD_KEYS,type HeroFact} from './PageHero';
import {BatchRoutine} from './BatchRoutine';
import {PremiumMotion} from './PremiumMotion';
import {SiteAppLayer} from './SiteAppLayer';
import {PremiumAtmosphere} from './PremiumAtmosphere';
import {BrandSymbol} from '@/components/common/BrandSymbol';
import {publicPageContent,publicText,publicContactEmail,isPublishedSample,isLabelledDemo} from '@/client/public-content-policy.mjs';
import './premium-public.css';
import './premium-experience.css';
import './premium-depth.css';
import {CmsDesignScope} from './CmsDesignScope';
import {Fragment,Suspense,type ReactNode} from 'react';
import Link from '@/components/common/ProgressLink';

import {HOME_SECTIONS,resolveHomeSection,orderHomeKeys} from '@/client/website-composition.mjs';
import {InvitationRedirect} from '../portal/InvitationRedirect';
import {TypedContent,ItemDetails} from './TypedContent';
import {safeContentUrl} from '@/client/cms-fields.mjs';
import {HeroDepth} from './HeroDepth';
import Image from './SiteImage';
import type {NavItem,SiteItem,SitePage,SiteSection,SiteSettings} from '@/server/website/public-site';
import {PublishedVideo} from './PublishedVideo';
import {youtubeVideoId} from '@/client/cms-video.mjs';
import {SiteDiscovery} from './SiteDiscovery';
import {GuardianReviews} from './GuardianReviews';
import {ReviewSubmit} from './ReviewSubmit';
import {GalleryAlbums} from './GalleryAlbums';
import {SuccessCarousel} from './SuccessCarousel';
import {WallOfFame,type FamePeriod} from './WallOfFame';
import {VideoTheater,type TheaterClass} from './VideoTheater';
import {MathOrbit} from './MathOrbit';
import {CoursePosterFan} from './CoursePosterFan';
import {NewsSpotlight} from './NewsSpotlight';
import './site-effects.css';
import {buildPublishedDirectory} from '@/client/public-discovery.mjs';
import {publicItemLink} from '@/client/public-item-links.mjs';
import {siteFontVariables} from './site-fonts';
import {siteAppearance,type SiteAppearance} from '@/client/site-appearance.mjs';
import {BrandMonogram} from '@/components/common/BrandMonogram';
import {BrandOpening} from '@/components/common/BrandOpening';
import {EduCentrePreloader} from '@/components/common/EduCentrePreloader';
import {CinematicMotion} from './CinematicMotion';
import './studio-effects.css';
import './brand-experience.css';
import './reference-polish.css';
import './site-premium.css';
import './center-align.css';
import './image-first.css';
// Loaded only on pages that show a calendar (it brings the motion library, ~165 KB).
import {LazyAcademicCalendar as AcademicCalendar} from './LazyAcademicCalendar';
import {MotionGate} from './MotionGate';
import {dhakaToday} from '@/client/academic-calendar.mjs';

// Shifat's Tales public information architecture and homepage sequence, with independent Basic Math styling.
// All site-specific claims, images and links below come from published CMS snapshots.
type InterfaceLabels=Record<string,string>;
/** Site facts the presentation may use for honest fallbacks: published page slugs and verified contact values. */
type SiteFacts={pages?:string[];email?:string;phone?:string};
const uiText=(ui:InterfaceLabels,key:string,fallback:string)=>ui[key]??fallback;
const plainTitle=(title:string)=>title.replace(/^\[SAMPLE\]\s*/,'');
const isSampleTitle=(title?:string|null)=>Boolean(title?.startsWith('[SAMPLE] '));
const hasDetails=(item:SiteItem)=>Boolean(item.metadata&&Object.keys(item.metadata).length);
// Eyebrows describe what a section holds; CMS interface labels still override every one of them.
const KIND_EYEBROW:Record<string,[string,string]>={courses:['coursesEyebrow','LEARNING PROGRAMS'],gallery:['galleryEyebrow','OUR MOMENTS'],news:['newsEyebrow','WHAT IS NEW'],reviews:['reviewsEyebrow','STUDENT VOICES'],results:['resultsEyebrow','ACHIEVEMENTS'],'academic-calendar':['calendarEyebrow','ACADEMIC CALENDAR'],routine:['routineEyebrow','CLASS ROUTINE'],materials:['materialsEyebrow','STUDY RESOURCES'],'rich-text':['approachEyebrow','OUR APPROACH']};
const PAGE_EYEBROW:Record<string,[string,string]>={projects:['projectsEyebrow','INITIATIVES'],results:['storiesEyebrow','LEARNING STORIES'],about:['classroomEyebrow','IN THE CLASSROOM']};
const eyebrowFor=(ui:InterfaceLabels,kind:string,page?:string)=>{const [key,fallback]=KIND_EYEBROW[kind]??(kind==='cards'&&page?PAGE_EYEBROW[page]:undefined)??['benefitsEyebrow','WHY LEARN WITH US'];return uiText(ui,key,fallback);};
// Schedule-like items without verified details say so plainly instead of implying dates or downloads.
const PENDING_STATUS:Record<string,string>={'academic-calendar':'Date to be confirmed',routine:'Day & time to be confirmed'};
const href=(slug:string)=>slug==='home'?'/':`/site/${slug}`;
const ordered=(page:SitePage|null)=>(page?.sections??[]).slice().sort((a,b)=>a.order-b.order);
const visibleItems=(section?:SiteSection)=>section?.items.slice().sort((a,b)=>a.order-b.order)??[];
const ofKind=(page:SitePage|null,kind:string)=>ordered(page).find(s=>s.kind===kind&&s.sectionKey)??ordered(page).find(s=>s.kind===kind);
function featuredSection(page:SitePage,key:string,field:string,source:SitePage|null|undefined,kind:string){
 const selection=ordered(page).find(s=>s.sectionKey===key),catalog=ofKind(source??null,kind);
 if(!selection)return catalog;
 const raw=selection.content?.[field],ids=Array.isArray(raw)?raw:[];
 const items=ordered(source??null).flatMap(s=>s.items),chosen=ids.flatMap(id=>{const item=items.find(x=>x.id===id);return item?[item]:[];});
 return {...selection,sectionKey:catalog?.sectionKey,content:catalog?.content,items:chosen};
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function Media({item,large=false}:{item:SiteItem;large?:boolean}){
 if(!item.mediaId||!uuid.test(item.mediaId))return <span className="tale-media-pattern" aria-hidden="true"><i/><b/><em/></span>;
 return <Image unoptimized src={`/api/v1/public/media/${item.mediaId}`} alt={item.title||'Published gallery image'} width={large?960:560} height={large?720:420} sizes={large?'(max-width: 850px) 100vw, 50vw':'(max-width: 680px) 100vw, 33vw'} className="tale-media-picture"/>;
}
function Card({item,index=0,kind='cards',section,ui={}}:{item:SiteItem;index?:number;kind?:string;section?:SiteSection;ui?:InterfaceLabels}){
 const video=youtubeVideoId(item.url),outgoing=item.url?.startsWith('https://')&&!video?item.url:null;
 // A schedule chip appears only when the card itself says nothing; outside links are labelled as such (never as portal files).
 const status=PENDING_STATUS[kind]&&!hasDetails(item)&&!item.description.trim()?PENDING_STATUS[kind]:kind==='materials'&&outgoing?uiText(ui,'externalResource','Free resource on another website'):null;
 return <CmsDesignScope design={item.design}><article id={`item-${item.id.toLowerCase()}`} className={`tale-card tale-card-${kind}`}>
  <span className="tale-card-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
  {kind==='gallery'||item.mediaId?<div className="tale-card-media"><Media item={item}/></div>:<span className="tale-card-symbol" aria-hidden="true">{['✦','◈','◇','✳','✧'][index%5]}</span>}
  <div className="tale-card-copy">{(isPublishedSample(item)||isLabelledDemo(item)||status)&&<div className="tale-card-chips">{(isPublishedSample(item)||isLabelledDemo(item))&&<span className="tale-sample-label">{isPublishedSample(item)?'Sample · illustrative content':'Demo'}</span>}{status&&<span className="tale-status-chip">{status}</span>}</div>}{item.title&&<h3>{plainTitle(item.title)}</h3>}{item.description&&<p>{item.description}</p>}{section&&item.metadata&&<ItemDetails section={section} value={item.metadata}/>}{['news','gallery'].includes(kind)&&publicItemLink(kind,item.id)&&<Link href={publicItemLink(kind,item.id)!}>{uiText(ui,'viewCard','View on page')} →</Link>}
  {video?<PublishedVideo videoId={video} title={item.title||'Published class video'}/>:outgoing?<a href={outgoing} target="_blank" rel="noopener noreferrer">{uiText(ui,'exploreMore','Explore more')} <span aria-hidden="true">↗</span></a>:null}</div>
 </article></CmsDesignScope>;
}
/** Shown where courses would be when no Teacher portal batch is chosen for the website yet. */
function CoursesSoon(){return <p className="tale-courses-soon" role="status"><span aria-hidden="true">📚</span> Courses coming soon. New batches will appear here.</p>;}
function Cards({section,kind='cards',limit,ui={},reviewMode='grid',interval,page}:{section?:SiteSection;kind?:string;limit?:number;ui?:InterfaceLabels;reviewMode?:'grid'|'carousel';interval?:number;page?:string}){
 if(!section)return null;
 const items=visibleItems(section).slice(0,limit??30);
 return <section className={`tale-block tale-block-${kind}`} id={`section-${section.id}`} data-page={page} data-count={items.length}>
  <div className="tale-section-title"><span className="tale-eyebrow">{eyebrowFor(ui,kind,page)}</span><h2>{section.heading}</h2>{section.body&&<p>{section.body}</p>}</div><TypedContent section={section} omit={section.sectionKey==='HOME_WHY_CHOOSE'?['heading','description']:[]}/>
  {items.length===0&&kind==='courses'&&<CoursesSoon/>}
  {items.length>0&&(kind==='courses'?<CoursePosterFan items={items} motion={ui.__motion!=='off'}/>:kind==='reviews'?<GuardianReviews items={items} mode={reviewMode==='carousel'&&items.length>=3?'wall':reviewMode} intervalSeconds={interval} motion={ui.__motion!=='off'}/>:kind==='gallery'?<GalleryAlbums items={items} slug={page&&page!=='home'?page:'gallery'} limit={limit} filters={!limit}/>:kind==='results'&&reviewMode==='carousel'?<SuccessCarousel items={items} intervalSeconds={interval} motion={ui.__motion!=='off'}/>:<div className={`tale-cards tale-cards-${kind}`}>{items.map((i,index)=><Card item={i} index={index} kind={kind} section={section} ui={ui} key={i.id}/>)}</div>)}
  {kind==='reviews'&&<ReviewSubmit compact={reviewMode==='carousel'} showAllLink={page!=='reviews'}/>}
 </section>;
}
/** Contact details appear only when verified; otherwise a clear, non-deceptive status card points to what does work. */
function ContactSection({section,ui,site}:{section:SiteSection;ui:InterfaceLabels;site:SiteFacts}){
 const rows=visibleItems(section),verified=Boolean(site.email||site.phone);
 return <section id={`section-${section.id}`} className="tale-block tale-contact"><div className="tale-section-title"><span className="tale-eyebrow">{uiText(ui,'contactEyebrow','GET IN TOUCH')}</span><h2>{section.heading}</h2>{section.body&&<p>{section.body}</p>}</div><TypedContent section={section}/>
  <div className="tale-contact-grid">
   {site.phone&&<a className="tale-contact-card" href={`tel:${site.phone}`}><span aria-hidden="true">☎</span><small>{uiText(ui,'contactPhone','Call the coaching team')}</small><strong>{site.phone}</strong></a>}
   {site.email&&<a className="tale-contact-card" href={`mailto:${site.email}`}><span aria-hidden="true">✉</span><small>{uiText(ui,'contactEmail','Write to us')}</small><strong>{site.email}</strong></a>}
   {rows.map(x=><article className="tale-contact-card" key={x.id}><span aria-hidden="true">✦</span><small>{x.title}</small><p>{x.description}</p>{x.url?.startsWith('https://')&&<a href={x.url} target="_blank" rel="noopener noreferrer">{uiText(ui,'contactOpen','Open')} ↗</a>}</article>)}
   {!verified&&!rows.length&&<article className="tale-contact-pending"><span className="tale-status-chip">{uiText(ui,'contactPendingChip','Verification in progress')}</span><h3>{uiText(ui,'contactPendingTitle','Official contact details are on the way')}</h3><p>{uiText(ui,'contactPendingBody','The coaching team will publish a verified phone number, email address and classroom location here. Enrolled students can already sign in to the portal for announcements, routines and results.')}</p><div className="tale-contact-actions"><Link prefetch={false} className="tale-action" href="/portal">{uiText(ui,'portalLink','Student / Teacher portal')} <span aria-hidden="true">→</span></Link></div></article>}
  </div>
 </section>;
}
function InfoSection({section,slug,ui={},site={},pageTitle,facts}:{section:SiteSection;slug:string;ui?:InterfaceLabels;site?:SiteFacts;pageTitle?:string;facts?:HeroFact[]}){
 if(section.kind==='routine'&&section.content?.batchRoutine===true)return <BatchRoutine section={section} ui={ui}/>;
 if(section.kind==='academic-calendar')return <section className="tale-block" id={`section-${section.id}`}><AcademicCalendar events={[]} initialDate={dhakaToday()} heading={section.heading||'Academic calendar'} feedScope="public" classesOnly/>{section.body&&<p className="ec-cal-note">{section.body}</p>}</section>;
 if(!section.sectionKey&&['rich-text','materials','routine','academic-calendar'].includes(section.kind)&&section.items.some(item=>item.mediaId))return <Cards section={section} kind={section.kind} ui={ui} page={slug}/>;
 if(!section.sectionKey&&section.kind==='contact')return <ContactSection section={section} ui={ui} site={site}/>;
 // The banner's Heading and Short text (Website Admin) win; older typed title/description fields are the fallback.
 if(section.kind==='hero'){const heading=section.heading.trim()||typeof section.content?.headline==='string'&&section.content.headline||typeof section.content?.title==='string'&&section.content.title||pageTitle||'';const text=section.body.trim()||(typeof section.content?.description==='string'?section.content.description:'');
  return <PageHero section={section} slug={slug} title={heading} body={text} pageTitle={pageTitle} facts={facts}>{section.sectionKey&&<TypedContent section={section} omit={['headline','title','description','eyebrow','subtitle','highlightedText',...HEADER_FIELD_KEYS]}/>}</PageHero>;}
 if(section.sectionKey==='REVIEWS_ITEMS')return <Cards section={section} kind="reviews" ui={ui} page={slug}/>;
 // Typed catalogues keep the same card designs as the classic sections.
 if(section.sectionKey==='RESULTS_STUDENTS'||section.sectionKey==='NEWS_EVENTS_ITEMS'||section.sectionKey==='GALLERY_ALBUMS')return <Cards section={section} kind={section.kind} ui={ui} page={slug}/>;
 if(section.sectionKey)return <section className={`tale-block tale-info tale-typed-section`} id={`section-${section.id}`}><div className="tale-section-title"><h2>{section.heading}</h2>{section.body&&<p>{section.body}</p>}</div><TypedContent section={section}/>{section.items.length>0&&<div className="tale-cards">{section.items.map((item,index)=><Card key={item.id} item={item} index={index} kind={section.kind} section={section} ui={ui}/>)}</div>}</section>;

 if(section.kind==='faq')return <section id={`section-${section.id}`} className="tale-block tale-faq"><div className="tale-section-title"><span className="tale-eyebrow">HELPFUL ANSWERS</span><h2>{section.heading}</h2>{section.body&&<p>{section.body}</p>}</div><TypedContent section={section}/><div className="tale-faq-list">{visibleItems(section).map(x=><details key={x.id}><summary>{x.title}<span>+</span></summary><p>{x.description}</p></details>)}</div></section>;
 if(section.kind==='rich-text'||section.kind==='contact'||section.kind==='materials'||section.kind==='routine'||section.kind==='academic-calendar')return <section id={`section-${section.id}`} className={'tale-block tale-info'+(!visibleItems(section).length?' tale-copy-only':'')}><div className="tale-section-title"><span className="tale-eyebrow">{uiText(ui,'discoverEyebrow','DISCOVER MORE')}</span><h2>{section.heading}</h2>{section.body&&<p>{section.body}</p>}</div><TypedContent section={section}/><div className="tale-info-rows">{visibleItems(section).map((x,i)=><article key={x.id}><span>{String(i+1).padStart(2,'0')}</span><div><h3>{x.title}</h3><p>{x.description}</p></div>{x.url?.startsWith('https://')&&<a href={x.url} target="_blank" rel="noopener noreferrer">Visit ↗</a>}</article>)}</div></section>;
 if(section.kind==='cta'||section.kind==='footer'){
  const external=visibleItems(section).filter(x=>x.url?.startsWith('https://')),pages=new Set(site.pages??[]);
  // Without published buttons the banner still offers its natural next steps, linking only to pages that exist.
  const fallback=[['courses',uiText(ui,'ctaPrimary','Explore courses')],['contact',uiText(ui,'ctaSecondary','Get in touch')]].filter(([target])=>pages.has(target)&&target!==slug);
  return <section id={`section-${section.id}`} className="tale-block tale-banner"><span className="tale-banner-mark" aria-hidden="true"><BrandSymbol size={56}/></span><h2>{section.heading}</h2>{section.body&&<p>{section.body}</p>}<div className="tale-banner-actions">{external.length?external.map(x=><a key={x.id} href={x.url!} rel="noopener noreferrer" target="_blank">{x.title} ↗</a>):<>{fallback.map(([target,label],i)=><Link key={target} className={i===0?'tale-banner-primary':'tale-banner-secondary'} href={href(target)}>{label} <span aria-hidden="true">→</span></Link>)}<Link prefetch={false} className="tale-banner-secondary" href="/portal">{uiText(ui,'dashboardButton','My dashboard')} <span aria-hidden="true">↗</span></Link></>}</div></section>;
 }
 return <Cards section={section} kind={section.kind} ui={ui} page={slug}/>;
}
const LIST_KINDS=new Set(['cards','results','news','gallery','materials','faq','courses','routine']);
/** A list section with no visible cards and no text of its own has nothing to show visitors. */
function emptySection(section:SiteSection,preview=false){
 if(preview||!LIST_KINDS.has(section.kind)||section.kind==='courses')return false;
 if(section.kind==='routine'&&section.content?.batchRoutine===true)return false;
 const typed=Boolean(section.sectionKey&&section.content&&Object.values(section.content).some(v=>Array.isArray(v)?v.length>0:typeof v==='string'?v.trim()!=='':v!==null&&v!==undefined&&typeof v!=='boolean'));
 return visibleItems(section).length===0&&!section.body.trim()&&!typed;
}
const plural=(n:number,one:string,many:string)=>({value:String(n),label:n===1?one:many});
/** Banner facts counted from what the page itself publishes. */
function pageFacts(page:SitePage):HeroFact[]{
 const items=(kind:string)=>ordered(page).filter(s=>s.kind===kind).flatMap(s=>visibleItems(s));
 const facts:HeroFact[]=[];
 const courses=items('courses').length;if(courses)facts.push(plural(courses,'course','courses'));
 const albums=items('gallery');if(albums.length){facts.push(plural(albums.length,'album','albums'));const photos=albums.reduce((n,a)=>n+(Array.isArray(a.metadata?.images)?a.metadata.images.length:a.mediaId?1:0),0);if(photos)facts.push(plural(photos,'photo','photos'));}
 const reviews=items('reviews');if(reviews.length){facts.push(plural(reviews.length,'review','reviews'));const rated=reviews.map(r=>Number(r.metadata?.rating)).filter(n=>n>=1&&n<=5);if(rated.length)facts.push({value:(rated.reduce((a,b)=>a+b,0)/rated.length).toFixed(1)+'★',label:'average rating'});}
 const results=items('results').length;if(results)facts.push(plural(results,'achievement','achievements'));
 const materials=items('materials').length;if(materials)facts.push(plural(materials,'resource','resources'));
 const news=items('news').length;if(news)facts.push(plural(news,'update','updates'));
 const routine=ordered(page).find(s=>s.kind==='routine'&&s.content?.batchRoutine===true);if(routine&&visibleItems(routine).length){const b=visibleItems(routine);facts.push(plural(b.length,'running batch','running batches'));const days=new Set(b.flatMap(i=>Array.isArray(i.metadata?.days)?i.metadata.days as number[]:[]));if(days.size)facts.push(plural(days.size,'class day a week','class days a week'));}
 return facts;
}
/** Shown when a page has no published content yet, instead of a lone heading. */
function EmptyPage({ui}:{ui:InterfaceLabels}){return <section className="tale-block bm-empty-page" role="status"><span aria-hidden="true">✦</span><h2>{uiText(ui,'emptyPageTitle','Coming soon')}</h2><p>{uiText(ui,'emptyPageBody','Nothing has been published on this page yet. Please check back soon.')}</p><Link className="tale-action" href="/">{uiText(ui,'emptyPageLink','Back to home')} <span aria-hidden="true">→</span></Link></section>;}
const academic=[['academic-calendar','Academic calendar'],['class-routine','Class routine'],['courses','Courses'],['projects','Projects'],['materials','Materials'],['results','Results'],['reviews','All reviews']] as const;
const topLinks=[['home','Home'],['about','About'],['gallery','Gallery'],['news-events','News & events'],['contact','Contact me']] as const;
function Header({siteTitle,navigation,logoId,custom=[],ui={},current,monogram=false}:{siteTitle:string;navigation:NavItem[];logoId:string|null;custom:{label:string;url:string}[];ui?:InterfaceLabels;current?:string;monogram?:boolean}){
 const available=new Set(navigation.map(n=>n.slug));
 const basic=(slug:string,label:string)=>available.has(slug)?<Link href={href(slug)} key={slug} aria-current={slug===current?'page':undefined}>{navigation.find(x=>x.slug===slug)?.title||label}</Link>:null;
 return <header className="tale-header"><div className="tale-header-inner">
   <Link className="tale-brand" href="/"><span className={'tale-brand-mark'+(monogram?' is-monogram':'')}>{monogram?<BrandMonogram size={50} tile/>:logoId?<Image unoptimized src={`/api/v1/public/media/${logoId}`} alt="" width={46} height={46}/>:<BrandSymbol size={50}/>}</span><span><strong>{siteTitle}</strong><small>{uiText(ui,'brandTagline','ACADEMIC CARE · STUDENT SUCCESS')}</small></span></Link>
   <nav className="tale-desktop-nav" aria-label="Main website navigation">{custom.length>0?custom.map(link=><Link key={link.url+link.label} href={link.url}>{link.label}</Link>):<>{basic('home','Home')}{basic('about','About')}
    <details className="tale-nav-dropdown" data-current={academic.some(([slug])=>slug===current)||undefined}><summary>{uiText(ui,'academicMenu','Academic')} <span aria-hidden="true">⌄</span></summary><div className="tale-nav-menu">{academic.filter(([slug])=>available.has(slug)).map(([slug,label])=><Link key={slug} href={href(slug)} aria-current={slug===current?'page':undefined}>{label}<span>↗</span></Link>)}</div></details>
    {basic('gallery','Gallery')}{basic('news-events','News & Events')}{basic('contact','Contact Me')}
   </>}</nav>
   <Link prefetch={false} className="tale-account" href="/portal">{uiText(ui,'dashboardButton','My dashboard')} <span>↗</span></Link>
   <details className="tale-mobile-nav"><summary aria-label="Toggle website menu">☰</summary><div className="tale-mobile-menu">{custom.length>0?custom.map(link=><Link key={link.url+link.label} href={link.url}>{link.label}</Link>):<>{topLinks.map(([slug,label])=>basic(slug,label))}<span>{uiText(ui,'academicMenu','Academic')}</span>{academic.map(([slug,label])=>basic(slug,label))}</>}<Link prefetch={false} className="tale-mobile-dashboard" href="/portal">{uiText(ui,'mobileDashboard','Student / Teacher dashboard')} ↗</Link></div></details>
  </div></header>;
}
function Home({page,related,ui={},site={},look}:{page:SitePage;related:Record<string,SitePage|null>;ui?:InterfaceLabels;site?:SiteFacts;look:SiteAppearance}){
 const mapped=(key:string)=>resolveHomeSection(key,page,related)?.section??undefined;
 const hero=mapped('HOME_HERO'); const heroFields=hero?.content??{};
 const heroText=(key:string)=>typeof heroFields[key]==='string'?heroFields[key] as string:''; const stats=mapped('HOME_STATS'); const featured=featuredSection(page,'HOME_FEATURED_COURSES','selectedCourseIds',related.courses,'courses')??ofKind(page,'courses');
 // The mentor block needs its own "Meet the mentor" section; it never borrows another page's text.
 const mentorSection=mapped('HOME_TEACHER');
 const why=mapped('HOME_WHY_CHOOSE'),teacher=mentorSection?.sectionKey==='HOME_TEACHER'?mentorSection:undefined,achievements=mapped('HOME_TOP_STUDENTS'),videoSection=mapped('HOME_YOUTUBE_CLASSES');
 const results=featuredSection(page,'HOME_STUDENT_SUCCESS','selectedStudentIds',related.results,'results'),reviews=featuredSection(page,'HOME_TESTIMONIALS','selectedTestimonialIds',related.reviews,'reviews'),gallery=featuredSection(page,'HOME_GALLERY','selectedAlbumIds',related.gallery,'gallery');
 const newsSelection=ordered(page).find(s=>s.sectionKey==='HOME_NEWS_EVENTS'),newsIds=newsSelection?.content;
 const news=newsSelection?featuredSection({...page,sections:page.sections.map(s=>s===newsSelection?{...s,content:{...s.content,selectedRightIds:[...(newsIds?.featuredId?[newsIds.featuredId]:[]),...(Array.isArray(newsIds?.selectedRightIds)?newsIds.selectedRightIds:[])]}}:s)},'HOME_NEWS_EVENTS','selectedRightIds',related['news-events'],'news'):ofKind(related['news-events'],'news');
 const videos=ordered(page).flatMap(x=>visibleItems(x)).filter(x=>youtubeVideoId(x.url));
 const heroAction=visibleItems(hero).find(item=>item.url?.startsWith('https://'));
 const heroMedia=visibleItems(hero).find(item=>item.mediaId&&uuid.test(item.mediaId));
 const resultItems=new Map([...(related.results?.sections??[]).flatMap(x=>visibleItems(x)),...visibleItems(achievements)].map(x=>[x.id,x] as const));
 const months=Array.isArray(achievements?.content?.months)?achievements.content.months as {title?:unknown;description?:unknown;selectedStudentIds?:unknown}[]:[];
 const famePeriods:FamePeriod[]=months.length?months.map(m=>({title:typeof m.title==='string'?m.title:'',description:typeof m.description==='string'?m.description:'',items:(Array.isArray(m.selectedStudentIds)?m.selectedStudentIds:[]).map(id=>resultItems.get(String(id))).filter((x):x is NonNullable<typeof x>=>Boolean(x))}))
  :achievements&&visibleItems(achievements).length?[{title:achievements.heading||'This month',description:'',items:visibleItems(achievements)}]:[];
 const typedClasses:TheaterClass[]=videoSection?.sectionKey==='HOME_YOUTUBE_CLASSES'&&Array.isArray(videoSection.content?.classes)?(videoSection.content.classes as Record<string,unknown>[]).map(r=>({title:String(r.title??''),description:String(r.description??''),url:String(r.url??''),duration:String(r.duration??'')})):[];
 const theaterClasses:TheaterClass[]=typedClasses.length?typedClasses:[...new Map(videos.map(x=>[x.url??'',{title:plainTitle(x.title),description:x.description,url:x.url??'',duration:''}] as const)).values()];
 const mentorFields=teacher?.content??{};
 const mentorMedia=visibleItems(teacher).find(item=>item.mediaId&&uuid.test(item.mediaId));
 const renderedHomeIds=new Set(HOME_SECTIONS.flatMap(definition=>{const row=resolveHomeSection(definition.key,page,related);return row?.sourceSlug==='home'&&row.section?[row.section.id]:[];}));
 const blocks:Record<string,ReactNode>={
  HOME_HERO:(<section className={`tale-home-hero ${heroMedia?'tale-uses-published-hero':'tale-uses-local-hero'} ${heroFields.enableMotion===false?'tale-motion-disabled':''}`} id={hero?`section-${hero.id}`:undefined} aria-label="Featured introduction"><div className="tale-home-hero-inner"><div className="tale-home-hero-copy"><span className="tale-pill">{heroText('tagline')||'LEARN WITH PURPOSE'}</span><h1>{hero?.heading.trim()||heroText('headline')||page.title}{heroText('highlightedText')&&<em> {heroText('highlightedText')}</em>}</h1>{(hero?.body.trim()||heroText('description'))&&<p>{hero?.body.trim()||heroText('description')}</p>}{Array.isArray(heroFields.features)&&<ul>{heroFields.features.map((feature,i)=><li key={i}>{String(feature)}</li>)}</ul>}<div className="tale-hero-links">{heroText('primaryCtaUrl')&&safeContentUrl(heroText('primaryCtaUrl'))?<Link className="tale-action" href={heroText('primaryCtaUrl')}>{heroText('primaryCtaLabel')||'Explore courses'} &rarr;</Link>:heroAction?<a className="tale-action" href={heroAction.url!} target="_blank" rel="noopener noreferrer">{heroAction.title||'Explore courses'} <span>↗</span></a>:<Link className="tale-action" href={href('courses')}>Explore courses <span>↗</span></Link>}<Link className="tale-action-outlined" href={heroText('secondaryCtaUrl')&&safeContentUrl(heroText('secondaryCtaUrl'))?heroText('secondaryCtaUrl'):href('about')}>{heroText('secondaryCtaLabel')||'Meet the mentor'} <span aria-hidden="true">&rarr;</span></Link></div><div className="tale-hero-trust"> <span>✳</span> Structured academic support <i/> <span>✦</span> Guided learning</div></div>
   <div className="tale-hero-visual" aria-label="Decorative books and learning illustration"><HeroDepth enabled={heroFields.enableMotion!==false&&ui.__motion!=='off'&&look.hero3d!=='off'} scene={look.hero3d==='atom'?'atom':'geometry'}/><div className="tale-visual-orbit"><div className="tale-visual-disc"/><span className="tale-orbit-ring tale-orbit-ring-one" aria-hidden="true"/><span className="tale-orbit-ring tale-orbit-ring-two" aria-hidden="true"/>{heroText('teacherImage')?<div className="tale-visual-published"><Image preload fetchPriority="high" sizes="(max-width: 700px) 180px, 360px" src={`/api/v1/public/media/${heroText('teacherImage')}`} alt={heroText('teacherName')||'Published teacher photograph'} width={640} height={640}/></div>:heroMedia?<div className="tale-visual-published"><Media item={heroMedia} large/></div>:<div className="tale-visual-book"><Image src="/images/musa-education-hero.png" alt="" fill priority sizes="(max-width: 700px) 320px, 550px" className="tale-hero-illustration"/><span className="tale-hero-illustration-fallback">LEARN · GROW</span></div>}<span className="tale-visual-spark spark-one">✳</span><span className="tale-visual-spark spark-two">✦</span><span className="tale-visual-spark spark-three">✧</span></div><div className="tale-floating-note"><span>{heroText('teacherName')||'Learning with direction'}{heroText('teacherTitle')&&<small> / {heroText('teacherTitle')}</small>}{heroText('teacherSubtitle')&&<small> / {heroText('teacherSubtitle')}</small>}</span></div></div>
  </div>{look.introWords.length>0&&<div className="fx-marquee" aria-hidden="true"><div className="fx-marquee-track">{[0,1].map(copy=><span className="fx-marquee-set" key={copy}>{[...look.introWords,...look.introWords].map((w,i)=><span key={i}><em>{w}</em><i>✦</i></span>)}</span>)}</div></div>}</section>),

  HOME_STATS:(stats&&((stats.sectionKey&&stats.content&&Object.keys(stats.content).length>0)||(visibleItems(stats).length>0))?<section className="tale-trust-strip" id={`section-${stats.id}`} aria-label="Learning highlights">{stats.sectionKey?<TypedContent section={stats}/>:visibleItems(stats).slice(0,4).map((x,i)=><div key={x.id}><span aria-hidden="true">{['✦','◆','✳','◇'][i]}</span><div><strong>{plainTitle(x.title)}{isSampleTitle(x.title)&&<em className="tale-inline-sample">Sample</em>}</strong><small>{x.description}</small></div></div>)}</section>:null),
  HOME_FEATURED_COURSES:(featured&&<div className="tale-section-wrap"><section className="tale-block tale-block-courses" id={`section-${featured.id}`}><div className="tale-section-title"><span className="tale-eyebrow">{eyebrowFor(ui,'courses')}</span><h2>{featured.heading}</h2>{featured.body&&<p>{featured.body}</p>}</div>{visibleItems(featured).length?<CoursePosterFan items={visibleItems(featured).slice(0,12)} motion={ui.__motion!=='off'}/>:<CoursesSoon/>}</section><div className="tale-centered-link"><Link href={href('courses')}>{uiText(ui,'allCourses','View all courses')} <span>→</span></Link></div></div>),
  HOME_WHY_CHOOSE:(why&&<div className="tale-soft-panel"><Cards section={why} kind="why" limit={4} ui={ui}/></div>),
  HOME_TEACHER:(teacher&&<section className="tale-mentor" id="teacher"><div className="tale-mentor-portrait">{typeof mentorFields.teacherImage==='string'&&uuid.test(mentorFields.teacherImage)?<div className="tale-mentor-image"><Image unoptimized src={`/api/v1/public/media/${mentorFields.teacherImage}`} alt={typeof mentorFields.teacherName==='string'?mentorFields.teacherName:'Published mentor photograph'} width={640} height={640}/></div>:heroText('teacherImage')&&uuid.test(heroText('teacherImage'))?<div className="tale-mentor-image"><Image unoptimized src={`/api/v1/public/media/${heroText('teacherImage')}`} alt={heroText('teacherName').trim()||'Published mentor photograph'} width={640} height={640}/></div>:mentorMedia?<div className="tale-mentor-image"><Media item={mentorMedia} large/></div>:<span className="tale-mentor-orb" aria-hidden="true">✦</span>}<MathOrbit/><span className="tale-mentor-tag">THE MENTOR BEHIND THE JOURNEY</span></div><div><span className="tale-eyebrow">MEET THE MENTOR</span><h2>{teacher.heading}</h2><TypedContent section={teacher} omit={['teacherImage']}/>{!mentorFields.teacherBio&&teacher.body&&<p>{teacher.body}</p>}{visibleItems(teacher).slice(0,3).map(x=><div className="tale-mentor-point" key={x.id}><span>✓</span><div><strong>{plainTitle(x.title)}{isSampleTitle(x.title)&&<em className="tale-inline-sample">Sample</em>}</strong><p>{x.description}</p></div></div>)}<Link className="tale-text-link" href={href('about')}>Discover the story →</Link></div></section>),
  HOME_TOP_STUDENTS:(achievements&&famePeriods.some(p=>p.items.length)?<WallOfFame periods={famePeriods} heading={achievements.heading} intro={achievements.body||undefined}/>:achievements&&<div className="tale-top-students"><TypedContent section={achievements}/><div className="tale-compact-label">✦ STUDENT ACHIEVEMENT SPOTLIGHT</div><div className="tale-top-student-grid">{visibleItems(achievements).slice(0,3).map((item,i)=><div key={item.id}><span>#{String(i+1).padStart(2,'0')}</span><strong>{plainTitle(item.title)}</strong><small>{item.description}</small></div>)}</div></div>),
  HOME_STUDENT_SUCCESS:(results&&<Cards section={results} kind="results" limit={12} ui={ui} reviewMode="carousel"/>),
  // No published video: the block stays hidden (owner rule: no empty sections).
  HOME_YOUTUBE_CLASSES:(theaterClasses.length===0&&videos.length===0?null:<section id={videoSection?`section-${videoSection.id}`:"homepage-video-classes"} className="tale-block tale-video-showcase"><div className="tale-section-title"><span className="tale-eyebrow">{uiText(ui,'videoEyebrow','WATCH AND LEARN')}</span><h2>{videoSection?.heading||'Video classes'}</h2></div>{theaterClasses.length>0?<VideoTheater classes={theaterClasses} heading={videoSection?.heading||'Video classes'}/>:videoSection?.sectionKey==='HOME_YOUTUBE_CLASSES'&&Array.isArray(videoSection.content?.classes)&&videoSection.content.classes.length>0?<TypedContent section={videoSection}/>:videos.length>0?<div className="tale-cards tale-cards-videos">{videos.map(x=><Card item={x} kind="videos" ui={ui} key={x.id}/>)}</div>:<div className="tale-unpublished-note">{uiText(ui,'videoEmpty','Video lessons will appear here when available.')}</div>}</section>),
  HOME_TESTIMONIALS:(reviews&&<div className="tale-soft-panel"><Cards section={reviews} kind="reviews" limit={12} ui={ui} reviewMode="carousel" interval={Number(ordered(page).find(s=>s.sectionKey==='HOME_TESTIMONIALS')?.content?.autoplaySeconds)||6}/></div>),
  HOME_NEWS_EVENTS:(news&&visibleItems(news).length>0?<NewsSpotlight items={visibleItems(news).slice(0,5)} heading={news.heading||'News & events'} eyebrow={eyebrowFor(ui,'news')} link={id=>publicItemLink('news',id)} allHref={href('news-events')}/>:null),
  HOME_GALLERY:(gallery&&<div className="tale-soft-panel tale-last-gallery"><Cards section={gallery} kind="gallery" limit={4} ui={ui}/><div className="tale-centered-link"><Link href={href('gallery')}>{uiText(ui,'exploreGallery','Explore gallery')} →</Link></div></div>),
 };
 // Home's own older course section repeats the featured courses block, so it is not drawn twice.
 for(const section of ordered(page).filter(s=>s.sectionKey!=='HOME_LAYOUT'&&!renderedHomeIds.has(s.id)&&!(featured&&s.kind==='courses'&&s.id!==featured.id)&&!emptySection(s)))blocks['section:'+section.id]=<InfoSection section={section} slug="home" ui={ui} site={site} key={section.id}/>;
 // Each block is its own hydration boundary: React hydrates them in separate short tasks (phones stay responsive).
 return <>{orderHomeKeys(Object.keys(blocks),page,related).filter(key=>Boolean(blocks[key])).map((key,index)=><Suspense key={key} fallback={null}><Fragment><CmsDesignScope numeral={index+1} sectionId={(resolveHomeSection(key,page,related)?.section??page.sections.find(s=>'section:'+s.id===key))?.id} design={(resolveHomeSection(key,page,related)?.section??page.sections.find(s=>'section:'+s.id===key))?.design}>{blocks[key]}</CmsDesignScope></Fragment></Suspense>)}</>;
}
export function SitePresentation({page:rawPage,settings:rawSettings,navigation,related:rawRelated={},preview=false,children}:{children?:ReactNode;page:SitePage|null;settings:SiteSettings|null;navigation:NavItem[];related?:Record<string,SitePage|null>;preview?:boolean}){
 const page=publicPageContent(rawPage),related=Object.fromEntries(Object.entries(rawRelated).map(([key,value])=>[key,publicPageContent(value)]));
 const settings=rawSettings?{...rawSettings,settings:{...rawSettings.settings,siteTitle:rawSettings.settings.siteTitle.replace(/\s+Demo$/i,''),tagline:publicText(rawSettings.settings.tagline),footerText:publicText(rawSettings.settings.footerText),contactEmail:publicContactEmail(rawSettings.settings.contactEmail)}}:null;
 const name=settings?.settings.siteTitle||'Basic Math';
 const rawLogo=settings?.settings.logoMediaId;const logoId=rawLogo&&uuid.test(rawLogo)?rawLogo:null;
 const sections=ordered(page);const isHome=page?.slug==='home';
 // Sections with nothing to show stay hidden (owner rule: no empty headings); an empty page says so once.
 const shown=sections.filter(s=>!emptySection(s,preview));
 const pageTitle=page?(navigation.find(n=>n.slug===page.slug)?.title||page.title):'';
 const facts=page&&!isHome?pageFacts(page):[];
 const footer=ordered(isHome?page:related.home??null).find(s=>s.sectionKey==='GLOBAL_FOOTER')?.content??{};

 const ui:InterfaceLabels=Object.fromEntries(Object.entries(footer.interfaceLabels&&typeof footer.interfaceLabels==='object'?footer.interfaceLabels:{}).filter((entry):entry is [string,string]=>typeof entry[1]==='string'));
 const appearance=footer.appearance&&typeof footer.appearance==='object'?footer.appearance as Record<string,unknown>:{};
 ui.__motion=appearance.enableMotion===false?'off':'on';
 const look=siteAppearance(appearance);
 const heroSection=isHome?ordered(page).find(s=>s.sectionKey==='HOME_HERO'):undefined;
 const heroCopy=(key:string)=>typeof heroSection?.content?.[key]==='string'?(heroSection.content[key] as string).trim():'';
 const openingTagline=heroCopy('headline')?{text:heroCopy('headline'),accent:heroCopy('highlightedText')||undefined}:undefined;
 const cinematic=!preview&&look.enableMotion&&look.effectLevel==='cinematic';
 const footerText=(key:string)=>typeof footer[key]==='string'?footer[key] as string:'';
 const site:SiteFacts={pages:navigation.map(n=>n.slug),email:settings?.settings.contactEmail||'',phone:settings?.settings.contactPhone||''};
 const links=Array.isArray(footer.links)?footer.links.flatMap(entry=>{if(!entry||typeof entry!=='object')return [];const x=entry as Record<string,unknown>;return x.enabled!==false&&typeof x.label==='string'&&typeof x.url==='string'&&x.url&&safeContentUrl(x.url)?[{label:x.label,url:x.url,location:String(x.location??'both')}]:[];}):[];

 return <div className={`tale-site ${siteFontVariables}`} data-page={page?.slug} data-visual-style={appearance.visualStyle==='classic'?'classic':'premium'} data-motion={appearance.enableMotion===false?'off':'on'} data-heading-font={look.headingFont} data-fx={cinematic?'cinematic':'gentle'} data-logo={look.logoStyle}>{!preview&&look.introStyle==='monogram'&&<BrandOpening words={look.introWords} title={name} tagline={openingTagline}/>}{!preview&&look.introStyle==='classic'&&<EduCentrePreloader/>}{cinematic&&<><div className="fx-progress" aria-hidden="true"><span/></div><CinematicMotion enabled smooth={look.smoothScroll}/></>}<PremiumAtmosphere enabled={appearance.enableMotion!==false}/><PremiumMotion enabled={appearance.enableMotion!==false&&!preview}/>{!preview&&<MotionGate/>}{!preview&&<SiteAppLayer motion={appearance.enableMotion!==false}/>}{!preview&&<InvitationRedirect/>}<a className="tale-skip" href="#tale-content">{uiText(ui,'skipContent','Skip to content')}</a>{settings?.settings.tagline&&<div className="tale-topline">{settings.settings.tagline}</div>}
  <Header monogram={look.logoStyle==='monogram'} siteTitle={name} navigation={navigation} logoId={logoId} custom={links.filter(x=>x.location!=='footer')} ui={ui} current={children?undefined:page?.slug}/>
  <main id="tale-content">{children??(page?<>{isHome?<Home page={page} related={related} ui={ui} site={site} look={look}/>:<div className="tale-page-width" data-page={page.slug}>{shown.map((section,index)=><Fragment key={section.id}>{index===shown.findIndex(x=>x.kind!=='hero')&&<SiteDiscovery entries={buildPublishedDirectory(shown.filter(x=>x.kind!=='hero'))} labels={ui}/>}<Suspense fallback={null}><CmsDesignScope design={section.design} sectionId={section.id}><InfoSection section={section} slug={page.slug} ui={ui} site={site} pageTitle={pageTitle} facts={facts}/></CmsDesignScope></Suspense></Fragment>)}{!shown.some(x=>x.kind!=='hero')&&<EmptyPage ui={ui}/>}</div>}</>:<div className="tale-empty"><h1>Website content is being prepared</h1><p>Published information will appear here soon.</p></div>)}</main>
  <Suspense fallback={null}><footer id="website-footer" className="tale-footer"><div className="tale-footer-columns"><div><Link href="/" className="tale-footer-brand">{look.logoStyle==='monogram'?<BrandMonogram size={44} tile className="tale-footer-mark"/>:<BrandSymbol size={44} className="tale-footer-mark"/>}{name} <span>✦</span></Link><p>{footerText('description')||settings?.settings.tagline||uiText(ui,'footerDescription','Academic care and student success: structured lessons, guided practice and clear, caring feedback.')}</p>{settings?.settings.footerText&&<small>{settings.settings.footerText}</small>}</div><div><h3>{uiText(ui,'footerExplore','Explore')}</h3>{links.some(x=>x.location!=='header')?links.filter(x=>x.location!=='header').map(x=><Link key={x.url+x.label} href={x.url}>{x.label}</Link>):<><Link href="/site/about">About</Link><Link href="/site/courses">Courses</Link><Link href="/site/results">Results</Link><Link href="/site/gallery">Gallery</Link></>}</div><div><h3>{uiText(ui,'footerAcademics','Academics')}</h3><Link href="/site/academic-calendar">Academic calendar</Link><Link href="/site/class-routine">Class routine</Link><Link href="/site/materials">Materials</Link><Link href="/site/news-events">News & events</Link></div><div><h3>{uiText(ui,'footerContact','Get in touch')}</h3>{settings?.settings.contactEmail&&<a href={`mailto:${settings.settings.contactEmail}`}>{settings.settings.contactEmail}</a>}{settings?.settings.contactPhone&&<a href={`tel:${settings.settings.contactPhone}`}>{settings.settings.contactPhone}</a>}{!site.email&&!site.phone&&site.pages?.includes('contact')&&<Link href="/site/contact">{uiText(ui,'footerContactPage','Contact page')}</Link>}<Link prefetch={false} href="/portal">{uiText(ui,'portalLink','Student / Teacher portal')} →</Link></div></div><div className="tale-footer-bottom">© {footerText('copyrightText')||`${new Date().getFullYear()} ${name}. All rights reserved.`} <a href="#tale-content">{uiText(ui,'backToTop','Back to top')} ↑</a></div></footer></Suspense>
 </div>;
}
