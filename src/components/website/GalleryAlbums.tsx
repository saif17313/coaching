'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from '@/components/common/ProgressLink';
import type {SiteItem} from '@/server/website/public-site';
import './gallery-albums.css';

const MEDIA=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const src=(id:string)=>`/api/v1/public/media/${id}`;
type Photo={mediaId:string;alt:string;caption:string};
/** An album = cover + its photo list (typed albums), or a single photo card (classic gallery sections). */
export function albumOf(item:SiteItem){
 const m=item.metadata??{},raw=Array.isArray(m.images)?m.images as Record<string,unknown>[]:[];
 const photos:Photo[]=raw.flatMap(x=>typeof x?.mediaId==='string'&&MEDIA.test(x.mediaId)?[{mediaId:x.mediaId,alt:String(x.alt??''),caption:String(x.caption??'')}]:[]);
 const cover=item.mediaId&&MEDIA.test(item.mediaId)?item.mediaId:photos[0]?.mediaId??null;
 if(cover&&!photos.some(p=>p.mediaId===cover))photos.unshift({mediaId:cover,alt:item.title,caption:''});
 const date=typeof m.date==='string'?m.date:'';
 return {id:item.id,title:item.title,description:item.description,category:typeof m.category==='string'?m.category.trim():'',date,cover,photos};
}
const nice=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)?new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):d;

/** Album “holders”: a stack of photos per album, category chips and search. */
export function GalleryAlbums({items,slug,limit,filters=true}:{items:SiteItem[];slug:string;limit?:number;filters?:boolean}){
 const albums=useMemo(()=>items.map(albumOf).filter(a=>a.cover),[items]);
 const cats=useMemo(()=>[...new Set(albums.map(a=>a.category).filter(Boolean))],[albums]);
 const [cat,setCat]=useState(''),[q,setQ]=useState('');
 const shown=albums.filter(a=>(!cat||a.category===cat)&&(!q.trim()||(a.title+' '+a.date+' '+a.category+' '+a.description).toLowerCase().includes(q.trim().toLowerCase()))).slice(0,limit??60);
 return <div className="ga">
  {filters&&albums.length>1&&<div className="ga-bar"><div className="ga-chips" role="tablist" aria-label="Album categories">{['',...cats].map(c=><button key={c||'all'} type="button" role="tab" aria-selected={cat===c} className={cat===c?'is-on':''} onClick={()=>setCat(c)}>{c||'All'}</button>)}</div>
   <label className="ga-search"><span className="sr-only">Search albums</span><span aria-hidden="true">⌕</span><input type="search" placeholder="Search by name, date or year…" value={q} onChange={e=>setQ(e.target.value)}/></label></div>}
  {shown.length===0&&<p className="ga-empty">No albums match.</p>}
  <div className="ga-grid">{shown.map(a=><Link key={a.id} href={`/site/${slug}/${a.id}`} className="ga-album" aria-label={`${a.title}, ${a.photos.length} photo${a.photos.length===1?'':'s'}`}>
   <span className="ga-holder">{a.photos.slice(1,3).map((p,i)=><span key={p.mediaId} className={'ga-back ga-back-'+(i+1)} style={{backgroundImage:`url(${src(p.mediaId)})`}} aria-hidden="true"/>)}
    {/* eslint-disable-next-line @next/next/no-img-element */}<img className="ga-cover" src={src(a.cover!)} alt="" loading="lazy"/>
    <span className="ga-count">▣ {a.photos.length} Photo{a.photos.length===1?'':'s'}</span>{a.category&&<span className="ga-cat">{a.category}</span>}</span>
   <strong>{a.title}</strong>{a.date&&<small className="ga-date">📅 {nice(a.date)}</small>}{a.description&&<span className="ga-desc">{a.description}</span>}</Link>)}</div>
 </div>;
}

/** Album page: cover banner, photo grid and a lightbox with previous / next. */
export function AlbumView({item,backHref}:{item:SiteItem;backHref:string}){
 const a=albumOf(item),[open,setOpen]=useState<number|null>(null),dialog=useRef<HTMLDialogElement>(null);
 const go=useCallback((d:number)=>setOpen(i=>i===null?i:(i+d+a.photos.length)%a.photos.length),[a.photos.length]);
 useEffect(()=>{const d=dialog.current;if(!d)return;if(open!==null&&!d.open)d.showModal();if(open===null&&d.open)d.close();},[open]);
 useEffect(()=>{if(open===null)return;const key=(e:KeyboardEvent)=>{if(e.key==='ArrowRight')go(1);if(e.key==='ArrowLeft')go(-1);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[open,go]);
 const photo=open===null?null:a.photos[open];
 return <div className="ga-page">
  <header className="ga-hero" style={a.cover?{backgroundImage:`linear-gradient(90deg,#0b2c40f2 0%,#0b2c40cc 45%,#0b2c4033 100%),url(${src(a.cover)})`}:undefined}>
   {a.category&&<span className="ga-hero-tag">{a.category}</span>}<h1>Album: <span>{a.title}</span></h1>
   <nav aria-label="Breadcrumb"><Link href="/">Home</Link> › <Link href={backHref}>Gallery</Link> › <span>{a.title}</span></nav>{a.description&&<p>{a.description}</p>}</header>
  <div className="ga-meta"><Link className="ga-back-link" href={backHref}>← Back to Albums</Link><div>{a.date&&<span className="ga-pill">📅 {nice(a.date)}</span>}<span className="ga-pill is-strong">{a.photos.length} Photo{a.photos.length===1?'':'s'} in this Album</span></div></div>
  <div className="ga-photos">{a.photos.map((p,i)=><button key={p.mediaId} type="button" className="ga-photo" onClick={()=>setOpen(i)} aria-label={`Open photo ${i+1}${p.caption?': '+p.caption:''}`}>
   {/* eslint-disable-next-line @next/next/no-img-element */}<img src={src(p.mediaId)} alt={p.alt||p.caption||a.title} loading="lazy"/>{p.caption&&<span>{p.caption}</span>}</button>)}</div>
  <dialog ref={dialog} className="ga-lightbox" aria-label="Photo viewer" onClose={()=>setOpen(null)} onClick={e=>{if(e.target===e.currentTarget)setOpen(null);}}>
   {photo&&<><button type="button" className="ga-lb-close" aria-label="Close" onClick={()=>setOpen(null)}>✕</button>
    {a.photos.length>1&&<button type="button" className="ga-lb-nav is-prev" aria-label="Previous photo" onClick={()=>go(-1)}>‹</button>}
    <figure>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={src(photo.mediaId)} alt={photo.alt||photo.caption||a.title}/><figcaption>{photo.caption||a.title} · {open!+1}/{a.photos.length}</figcaption></figure>
    {a.photos.length>1&&<button type="button" className="ga-lb-nav is-next" aria-label="Next photo" onClick={()=>go(1)}>›</button>}</>}
  </dialog>
 </div>;
}
