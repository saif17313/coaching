import Link from '@/components/common/ProgressLink';
import Image from './SiteImage';
import type {SiteItem} from '@/server/website/public-site';
import {dateBadge} from './NewsSpotlight';
import './news-board.css';

const MEDIA=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAMPLE=/^\[SAMPLE\]\s*/;
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const Pin=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z" fill="none" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="10" r="2.5" fill="currentColor"/></svg>;
const Clock=()=><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>;
const Arrow=()=><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
/** Decorative art for a notice without a photograph: a maths glyph on the brand gradient. */
const GLYPHS=['Σ','π','∫','√','∞','Δ'];

function NewsCard({item,featured,index,label}:{item:SiteItem;featured:boolean;index:number;label:string|null}){
 const m=item.metadata??{},badge=dateBadge(m),photo=item.mediaId&&MEDIA.test(item.mediaId)?item.mediaId:null;
 const excerpt=text(m.excerpt)||item.description.trim(),category=text(m.category),time=text(m.time),place=text(m.location);
 const more=text(m.fullContent)&&text(m.fullContent)!==excerpt;
 return <article id={`item-${item.id.toLowerCase()}`} className={'nb-card'+(featured?' nb-featured':'')+(photo?' has-photo':' no-photo')}>
  <div className="nb-media">
   {photo?<Image unoptimized src={`/api/v1/public/media/${photo}`} alt="" width={featured?1100:720} height={featured?740:480} sizes={featured?'(max-width:860px) 100vw, 640px':'(max-width:620px) 100vw, (max-width:980px) 50vw, 380px'}/>
    :<span className="nb-art" aria-hidden="true"><span className="nb-art-glyph">{GLYPHS[index%GLYPHS.length]}</span><span className="nb-art-ring"/></span>}
   {badge&&<span className="nb-date"><b>{badge.day}</b><small>{badge.mon}</small></span>}
   {featured&&<span className="nb-flag">✦ Featured</span>}
  </div>
  <div className="nb-body">
   <div className="nb-tags">{category&&<span className="nb-chip">{category}</span>}{label&&<span className="nb-chip nb-chip-demo">{label}</span>}</div>
   <h3><Link href={`/site/news-events/${item.id}`} className="nb-title-link">{item.title.replace(SAMPLE,'')}</Link></h3>
   {excerpt&&<p className="nb-excerpt">{excerpt}</p>}
   {(time||place)&&<p className="nb-meta">{time&&<span><Clock/>{time}</span>}{place&&<span><Pin/>{place}</span>}</p>}
   <span className="nb-more" aria-hidden="true">{more||featured?'Read full story':'View details'} <Arrow/></span>
  </div>
 </article>;
}

/** News & events page: a featured story, then a grid of premium notice cards. Every word comes from the published CMS cards. */
export function NewsBoard({items,label}:{items:SiteItem[];label:(item:SiteItem)=>string|null}){
 if(!items.length)return null;
 const leadIndex=Math.max(0,items.findIndex(i=>i.metadata?.isFeatured===true));
 const ordered=[items[leadIndex],...items.filter((_,i)=>i!==leadIndex)];
 return <div className="nb-board" data-count={ordered.length}>
  <NewsCard item={ordered[0]} featured={ordered.length>1} index={0} label={label(ordered[0])}/>
  {ordered.length>1&&<div className="nb-grid">{ordered.slice(1).map((item,i)=><NewsCard key={item.id} item={item} featured={false} index={i+1} label={label(item)}/>)}</div>}
 </div>;
}
