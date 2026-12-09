'use client';
import Image,{type ImageProps} from 'next/image';
import {createContext,useContext,type ReactNode,type CSSProperties} from 'react';
import {useCmsDesign} from './CmsDesignScope';
import {mediaAt} from '@/client/public-media';
const PreviewMedia=createContext(false);
export function DraftMediaScope({children}:{children:ReactNode}){return <PreviewMedia.Provider value>{children}</PreviewMedia.Provider>;}
export default function SiteImage({src,alt,...props}:ImageProps){const preview=useContext(PreviewMedia),design=useCmsDesign();const match=typeof src==='string'?/^\/api\/v1\/public\/media\/([0-9a-f-]{36})$/.exec(src):null;const image=match?design.images?.[match[1]]:undefined;// Public pages get a resized WebP (about 2x the rendered width); the CMS draft preview keeps the original.
 const target=Math.min(1920,Math.max(320,Number(props.width??960)*2));
 const source=preview&&match?`/api/v1/teacher/website/media/${match[1]}/preview`:match?mediaAt(match[1],target):src;// Published media: real srcset through the resized route so phones download a small file.
 const responsive=!preview&&match?{loader:({width}:{width:number})=>mediaAt(match[1],width),unoptimized:false,sizes:props.sizes??'(max-width:700px) 92vw, (max-width:1200px) 50vw, 640px'}:{};
 if(!image)return <Image {...props} {...responsive} alt={alt} src={source}/>;const position=image.horizontal??'center',style:CSSProperties&Record<string,string|number|undefined>={width:image.width?image.width+'px':'100%',height:image.height||undefined,aspectRatio:image.aspect==='auto'?undefined:image.aspect,borderRadius:image.radius??0,marginLeft:position==='left'?0:'auto',marginRight:position==='right'?0:'auto','--cms-mobile-image-width':(image.mobileWidth??100)+'%'};return <span className="cms-image-frame" style={style}><Image {...props} {...responsive} alt={alt} src={source} style={{...props.style,width:'100%',height:image.height||image.aspect&&image.aspect!=='auto'?'100%':'auto',objectFit:image.fit??'cover',objectPosition:(image.focalX??(image.horizontal==='left'?0:image.horizontal==='right'?100:50))+'% '+(image.focalY??(image.vertical==='top'?0:image.vertical==='bottom'?100:50))+'%',transform:'scale('+((image.scale??100)/100)+')',transformOrigin:(image.horizontal??'center')+' '+(image.vertical??'center')}}/></span>;}
