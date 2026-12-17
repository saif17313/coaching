import Link from '@/components/common/ProgressLink';
import {SitePresentation} from '@/components/website/SitePresentation';
import {publicNavigation,publicPage,publicSettings} from '@/server/website/public-site';
import './not-found.css';

/** Branded 404: the site's own header, footer and a way back, instead of the framework's blank page. */
export default async function NotFound(){
 const [settings,navigation,home]=await Promise.all([publicSettings(),publicNavigation(),publicPage('home')]);
 const links=[['courses','Courses'],['class-routine','Class routine'],['academic-calendar','Academic calendar'],['contact','Contact']].filter(([slug])=>navigation.some(n=>n.slug===slug));
 return <SitePresentation page={null} settings={settings} navigation={navigation} related={{home}}>
  <section className="bm-404" aria-labelledby="bm-404-title">
   <span className="bm-404-code" aria-hidden="true">4<em>0</em>4</span>
   <h1 id="bm-404-title">This page could not be found</h1>
   <p>The link may be old or mistyped. Everything else on the website is still here.</p>
   <div className="bm-404-actions"><Link className="tale-action" href="/">Back to home <span aria-hidden="true">→</span></Link><Link prefetch={false} className="tale-action-outlined" href="/portal">Student / Teacher portal</Link></div>
   {links.length>0&&<nav aria-label="Popular pages" className="bm-404-links">{links.map(([slug,label])=><Link key={slug} href={`/site/${slug}`}>{navigation.find(n=>n.slug===slug)?.title||label}</Link>)}</nav>}
  </section>
 </SitePresentation>;
}
