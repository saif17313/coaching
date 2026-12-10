'use client';
import {useState} from 'react';
import {PublishedVideo} from './PublishedVideo';
import {youtubeVideoId} from '@/client/cms-video.mjs';
import './video-theater.css';

export type TheaterClass={title:string;description:string;url:string;duration:string};
/** Video classes: one large player (YouTube loads only on Play) with a playlist beside it. */
export function VideoTheater({classes,heading}:{classes:TheaterClass[];heading:string}){
 const list=classes.filter(c=>youtubeVideoId(c.url));
 const [active,setActive]=useState(0);
 if(!list.length)return null;
 const cur=list[Math.min(active,list.length-1)],id=youtubeVideoId(cur.url)!;
 return <div className="vt" aria-label={heading}>
  <div className="vt-main">
   <div className="vt-screen"><PublishedVideo key={id} videoId={id} title={cur.title}/></div>
   <div className="vt-info"><div><span className="vt-kicker">NOW PLAYING</span><h3>{cur.title}</h3>{cur.description&&<p>{cur.description}</p>}</div>{cur.duration&&<span className="vt-dur">⏱ {cur.duration}</span>}</div>
  </div>
  <div className="vt-side"><span className="vt-kicker">PLAYLIST CLASSES</span>
   <ol className="vt-list">{list.map((c,i)=><li key={c.url+i}><button type="button" className={i===active?'is-on':''} aria-current={i===active||undefined} onClick={()=>setActive(i)}>
    <span className="vt-num">{i===active?<i aria-hidden="true"><b/><b/><b/></i>:String(i+1).padStart(2,'0')}</span><span className="vt-title"><strong>{c.title}</strong>{c.description&&<small>{c.description}</small>}</span>{c.duration&&<em>{c.duration}</em>}</button></li>)}</ol>
  </div>
 </div>;
}
