/**
 * Printable A4 MCQ question papers (inline empty answer bubbles beside every option, set QR + code) and the
 * separate teacher answer key. Rendering is deterministic from the saved set snapshot: option order and correct
 * position come from the database, never recomputed here. No answer data is drawn on student papers.
 */
import {PDFDocument,rgb,PDFOperator,PDFOperatorNames as Ops,PDFNumber,pushGraphicsState,popGraphicsState,setLineWidth,setStrokingRgbColor,setFillingRgbColor} from 'pdf-lib';
import {GlyphPainter,measure,metrics} from './text-engine.mjs';
import {parseMath} from '../../shared/math.mjs';
import {qrMatrix} from '../../shared/qr.mjs';

const MM=72/25.4,A4={w:595.28,h:841.89};
const LABELS={bn:['ক','খ','গ','ঘ'],en:['A','B','C','D']};
const BN_DIGITS='০১২৩৪৫৬৭৮৯';
const num=(n,bn)=>bn?String(n).replace(/\d/g,d=>BN_DIGITS[d]):String(n);
const BLACK=rgb(0,0,0),GREY=rgb(0.35,0.35,0.35),LIGHT=rgb(0.86,0.86,0.86),HIGHLIGHT=rgb(0.93,0.93,0.93);
const n5=v=>PDFNumber.of(Math.round(v*1000)/1000);

/* ------------------------------------------------------------------ math boxes */
function mathBox(node,size,ctx){
 const em=size;
 const textBox=(text,style={})=>{const w=measure(text,style)*size;const {ascender,descender}=metrics();
  return {w,h:ascender*size*0.72,d:descender*size*0.55,draw:(p,x,y)=>ctx.painter.draw(p,text,x,y,size,style)};};
 const hspace=w=>({w,h:0,d:0,draw:()=>{}});
 switch(node.t){
  case 'row':{
   const boxes=[];let prev=null;
   node.c.forEach((c,idx)=>{
    if(c.t==='op'&&(c.k==='bin'||c.k==='rel')){const unary=c.k==='bin'&&(idx===0||(prev&&prev.t==='op'&&prev.k!=='ord'));const sp=unary?0:(c.k==='bin'?0.22:0.28)*em;
     if(sp)boxes.push(hspace(sp));boxes.push(mathBox(c,size,ctx));if(sp)boxes.push(hspace(sp));}
    else if(c.t==='op'&&c.k==='punct'){boxes.push(mathBox(c,size,ctx));boxes.push(hspace(0.17*em));}
    else if(c.t==='op'&&c.k==='fn'){boxes.push(mathBox(c,size,ctx));boxes.push(hspace(0.12*em));}
    else boxes.push(mathBox(c,size,ctx));
    prev=c;
   });
   const w=boxes.reduce((s,b)=>s+b.w,0),h=Math.max(0.5*em,...boxes.map(b=>b.h)),d=Math.max(0,...boxes.map(b=>b.d));
   return {w,h,d,draw:(p,x,y)=>{let cx=x;for(const b of boxes){b.draw(p,cx,y);cx+=b.w;}}};
  }
  case 'id':return textBox(node.v,{italic:!node.up&&/^[A-Za-zα-ω]$/.test(node.v)});
  case 'num':case 'text':return textBox(node.v);
  case 'op':{if(node.k==='large'){const b=textBox(node.v);const s=1.25;return {w:b.w*s,h:b.h*s,d:b.d*s+0.1*em,draw:(p,x,y)=>ctx.painter.draw(p,node.v,x,y-0.1*em,size*s)};}return textBox(node.v);}
  case 'space':return hspace(node.w*em);
  case 'frac':{
   const s=Math.max(size*0.8,6),n=mathBox(node.n,s,ctx),dn=mathBox(node.d,s,ctx);
   const axis=0.27*em,th=Math.max(0.045*em,0.5),gap=0.12*em,pad=0.1*em,w=Math.max(n.w,dn.w)+2*pad;
   return {w,h:axis+th/2+gap+n.h+n.d,d:dn.h+dn.d+gap+th/2-axis,draw:(p,x,y)=>{
    n.draw(p,x+(w-n.w)/2,y+axis+th/2+gap+n.d);dn.draw(p,x+(w-dn.w)/2,y+axis-th/2-gap-dn.h);
    p.drawRectangle({x:x+pad*0.5,y:y+axis-th/2,width:w-pad,height:th,color:BLACK});}};
  }
  case 'sqrt':{
   const b=mathBox(node.b,size,ctx),idx=node.i?mathBox(node.i,size*0.6,ctx):null;
   const lead=0.55*em,gap=0.12*em,lw=Math.max(0.05*em,0.6),T=b.h+gap,B=-b.d-0.05*em,iw=idx?Math.max(0,idx.w-0.25*em):0;
   return {w:iw+lead+b.w+0.08*em,h:T+lw+(idx?Math.max(0,idx.h+idx.d-0.2*em):0),d:Math.max(b.d,0.1*em)+0.05*em,draw:(p,x,y)=>{
    const x0=x+iw;
    p.pushOperators(pushGraphicsState(),setLineWidth(lw),setStrokingRgbColor(0,0,0),
     PDFOperator.of(Ops.MoveTo,[n5(x0),n5(y+B+0.45*(T-B))]),PDFOperator.of(Ops.LineTo,[n5(x0+0.12*em),n5(y+B+0.55*(T-B))]),
     PDFOperator.of(Ops.LineTo,[n5(x0+0.27*em),n5(y+B)]),PDFOperator.of(Ops.LineTo,[n5(x0+0.5*em),n5(y+T)]),
     PDFOperator.of(Ops.LineTo,[n5(x0+lead+b.w+0.06*em),n5(y+T)]),PDFOperator.of(Ops.StrokePath),popGraphicsState());
    if(idx)idx.draw(p,x,y+B+0.55*(T-B)+0.05*em);
    b.draw(p,x0+lead,y);}};
  }
  case 'scripts':{
   const base=mathBox(node.b,size,ctx),s=Math.max(size*0.7,5.5);
   const degree=node.sup&&node.sup.t==='row'&&node.sup.c.length===1&&node.sup.c[0].t==='op'&&node.sup.c[0].v==='∘';
   const sup=node.sup?(degree?mathBox({t:'text',v:'°'},s,ctx):mathBox(node.sup,s,ctx)):null,sub=node.sub?mathBox(node.sub,s,ctx):null;
   const supY=Math.max(0.3*em,base.h-0.42*em)+(sup?sup.d*0.35:0),subY=-(Math.max(0.14*em,base.d*0.8)+(sub?sub.h*0.35:0));
   const w=base.w+Math.max(sup?sup.w:0,sub?sub.w:0)+0.04*em;
   return {w,h:Math.max(base.h,sup?supY+sup.h:0),d:Math.max(base.d,sub?-subY+sub.d:0),draw:(p,x,y)=>{base.draw(p,x,y);if(sup)sup.draw(p,x+base.w+0.02*em,y+supY);if(sub)sub.draw(p,x+base.w+0.02*em,y+subY);}};
  }
  case 'delim':{
   const b=mathBox(node.b,size,ctx),inner=b.h+b.d,scale=Math.max(1,inner/(1.05*em));
   const ob=node.open?textBox(node.open):hspace(0),cb=node.close?textBox(node.close):hspace(0);
   const mid=(b.h-b.d)/2;
   const drawScaled=(p,ch,x,y)=>{if(!ch)return;const baseline=y+mid-(0.27*em)*scale;
    p.pushOperators(pushGraphicsState(),PDFOperator.of(Ops.ConcatTransformationMatrix,[n5(1),n5(0),n5(0),n5(scale),n5(x),n5(baseline)]));
    ctx.painter.draw(p,ch,0,0,size);p.pushOperators(popGraphicsState());};
   return {w:ob.w+b.w+cb.w,h:Math.max(b.h,mid+0.75*em*scale),d:Math.max(b.d,-mid+0.3*em*scale),draw:(p,x,y)=>{drawScaled(p,node.open,x,y);b.draw(p,x+ob.w,y);drawScaled(p,node.close,x+ob.w+b.w,y);}};
  }
  case 'accent':{
   const b=mathBox(node.b,size,ctx),lift=b.h+0.08*em,lw=Math.max(0.045*em,0.5);
   return {w:b.w,h:lift+0.22*em,d:b.d,draw:(p,x,y)=>{b.draw(p,x,y);
    if(node.k==='bar')p.drawRectangle({x:x+0.03*em,y:y+lift,width:b.w-0.06*em,height:lw,color:BLACK});
    else if(node.k==='vec'){p.drawLine({start:{x:x+0.03*em,y:y+lift+0.06*em},end:{x:x+b.w,y:y+lift+0.06*em},thickness:lw,color:BLACK});
     p.drawLine({start:{x:x+b.w-0.12*em,y:y+lift+0.13*em},end:{x:x+b.w,y:y+lift+0.06*em},thickness:lw,color:BLACK});
     p.drawLine({start:{x:x+b.w-0.12*em,y:y+lift-0.01*em},end:{x:x+b.w,y:y+lift+0.06*em},thickness:lw,color:BLACK});}
    else if(node.k==='hat')ctx.painter.draw(p,'^',x+b.w/2-0.15*em,y+lift-0.35*em,size);
    else p.drawCircle({x:x+b.w/2,y:y+lift+0.06*em,size:0.05*em,color:BLACK});}};
  }
  default:return hspace(0);
 }
}

/* ------------------------------------------------------------------ rich text lines */
function styleOf(marks=[]){return {bold:marks.includes('b'),italic:marks.includes('i'),underline:marks.includes('u'),highlight:marks.includes('h'),sup:marks.includes('sup'),sub:marks.includes('sub')};}
function atomsOf(inlines,size,ctx){
 const atoms=[];const {ascender,descender}=metrics();
 for(const n of inlines){
  if(n.t==='br'){atoms.push({k:'br'});continue;}
  if(n.t==='math'){let node;try{node=parseMath(n.v);}catch{node={t:'text',v:n.v};}
   const b=mathBox(node,size,ctx);atoms.push({k:'box',w:b.w,h:b.h,d:b.d,draw:b.draw});continue;}
  const st=styleOf(n.m),s=st.sup||st.sub?size*0.7:size,shift=st.sup?size*0.38:st.sub?-size*0.16:0;
  for(const part of n.v.split(/(\s+)/)){if(!part)continue;
   if(/^\s+$/.test(part)){atoms.push({k:'space',w:measure(' ',st)*s,st});continue;}
   const w=measure(part,st)*s;atoms.push({k:'word',text:part,st,s,shift,w,h:ascender*s*0.8+Math.max(shift,0),d:descender*s*0.7+Math.max(-shift,0)});}
 }
 return atoms;
}
/** Breaks a rich document into lines of a given width. Each line: {h,d,w,items:[{atom,x}]} */
export function layoutDoc(doc,width,size,ctx,{indentFirst=0}={}){
 const lines=[];if(!doc?.blocks)return lines;
 const push=(atoms,first)=>{let line={items:[],w:first,h:size*0.8,d:size*0.25};const out=[line];
  for(const a of atoms){
   if(a.k==='br'){line={items:[],w:0,h:size*0.8,d:size*0.25};out.push(line);continue;}
   if(a.k==='space'){if(line.items.length)line.pendingSpace=(line.pendingSpace??0)+a.w;continue;}
   const sp=line.pendingSpace??0;
   if(line.items.length&&line.w+sp+a.w>width){line={items:[],w:0,h:size*0.8,d:size*0.25};out.push(line);}
   else line.w+=line.items.length?sp:0;
   line.pendingSpace=0;line.items.push({a,x:line.w});line.w+=a.w;line.h=Math.max(line.h,a.h);line.d=Math.max(line.d,a.d);
  }
  return out;};
 doc.blocks.forEach((b,bi)=>{
  if(b.t==='p'){const ls=push(atomsOf(b.c,size,ctx),bi===0?indentFirst:0);lines.push(...ls);}
  else b.items.forEach((it,k)=>{const bullet=b.t==='ul'?'•':`${k+1}.`;const bw=measure(bullet+' ',{})*size;
   const ls=push(atomsOf(it,size,ctx),0).map(l=>({...l,items:l.items.map(i=>({...i,x:i.x+bw})),w:l.w+bw}));
   if(ls[0])ls[0].bullet={text:bullet};lines.push(...ls);});
 });
 return lines.filter((l,i,arr)=>l.items.length||l.bullet||(i>0&&i<arr.length-1));
}
function drawLines(page,lines,x,top,size,ctx,lead=1.32){
 let y=top;
 for(const l of lines){
  const lh=Math.max(l.h+l.d,size*lead*0.92);const base=y-Math.max(l.h,size*0.78)-(lh-(l.h+l.d))/2;
  if(l.bullet)ctx.painter.draw(page,l.bullet.text,x,base,size);
  for(const {a,x:ox} of l.items){
   if(a.k==='box'){a.draw(page,x+ox,base);continue;}
   if(a.st.highlight)page.drawRectangle({x:x+ox-0.5,y:base-a.s*0.28+a.shift,width:a.w+1,height:a.s*1.12,color:HIGHLIGHT});
   ctx.painter.draw(page,a.text,x+ox,base+a.shift,a.s,{bold:a.st.bold,italic:a.st.italic,skew:a.st.italic&&/[ঀ-৿]/.test(a.text)});
   if(a.st.underline)page.drawLine({start:{x:x+ox,y:base-a.s*0.12+a.shift},end:{x:x+ox+a.w,y:base-a.s*0.12+a.shift},thickness:Math.max(0.5,a.s*0.05),color:BLACK});
  }
  y-=lh;
 }
 return top-y;
}
const linesHeight=(lines,size,lead=1.32)=>lines.reduce((s,l)=>s+Math.max(l.h+l.d,size*lead*0.92),0);

/* ------------------------------------------------------------------ helpers */
function drawQr(page,text,x,y,size){
 const m=qrMatrix(text,'M'),n=m.length,cell=size/(n+2);
 page.drawRectangle({x,y,width:size,height:size,color:rgb(1,1,1)});
 const ops=[pushGraphicsState(),setFillingRgbColor(0,0,0)];
 for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(m[r][c])ops.push(PDFOperator.of(Ops.AppendRectangle,[n5(x+(c+1)*cell),n5(y+size-(r+2)*cell),n5(cell+0.02),n5(cell+0.02)]));
 ops.push(PDFOperator.of(Ops.FillNonZero),popGraphicsState());page.pushOperators(...ops);
}
async function embedImage(doc,cache,loadImage,id){
 if(cache.has(id))return cache.get(id);
 let img=null;try{const m=await loadImage(id);if(m){img=m.contentType==='image/png'?await doc.embedPng(m.bytes):m.contentType==='image/jpeg'?await doc.embedJpg(m.bytes):null;}}catch{img=null;}
 cache.set(id,img);return img;
}

/* ------------------------------------------------------------------ paper */
/**
 * @param paper result of coaching_paper_get
 * @param opts {kind:'paper'|'key', origin, loadImage:(id)=>Promise<{bytes,contentType}|null>}
 */
export async function renderPaperPdf(paper,{kind='paper',origin,loadImage}){
 const doc=await PDFDocument.create();
 doc.setTitle(`${paper.title}${kind==='key'?' — answer key':''}`);doc.setCreator('Basic Math question papers');doc.setProducer('Basic Math');
 const painter=new GlyphPainter(doc),ctx={painter},images=new Map();
 const cfg=paper.header?.settings??{};const size=Number(cfg.fontSizePt)||11,bn=(cfg.optionLabels??'bn')==='bn',labels=LABELS[bn?'bn':'en'];
 const margin=(Number(cfg.marginMm)||14)*MM,bubbleR=(Number(cfg.bubbleSizeMm)||4)*MM/2,width=A4.w-2*margin;
 const h=paper.header??{};
 for(const set of paper.sets){
  const qrUrl=`${origin}/exams/sets/verify/${set.token}`;
  let page,y,pageNo=0;const pages=[];
  const newPage=()=>{page=doc.addPage([A4.w,A4.h]);pages.push(page);pageNo++;y=A4.h-margin;
   if(pageNo===1){
    // Header: institution, title, details, set box with QR.
    const qrSize=26*MM,right=A4.w-margin;
    drawQr(page,qrUrl,right-qrSize,y-qrSize,qrSize);
    const boxW=qrSize,setY=y-qrSize-4;
    painter.draw(page,`SET ${set.label}`,right-boxW,setY-size*1.1,size*1.15,{bold:true});
    painter.draw(page,`Code ${set.code}`,right-boxW,setY-size*2.3,size*0.72);
    const tw=width-qrSize-12;
    let ty=y-size*1.2;const inst=paper.institution||'';
    if(inst){painter.draw(page,inst,margin,ty,size*1.35,{bold:true});ty-=size*1.8;}
    const title=kind==='key'?`${paper.title} — Answer key (Set ${set.label})`:paper.title;
    const tl=layoutDoc({v:1,blocks:[{t:'p',c:[{t:'text',v:title,m:['b']}]}]},tw,size*1.2,ctx);ty-=drawLines(page,tl,margin,ty+size*0.9,size*1.2,ctx);
    const details=[paper.subject&&`Subject: ${paper.subject}`,paper.batch&&`Batch: ${paper.batch}`,h.date&&`Date: ${h.date}`,h.durationMinutes&&`Time: ${h.durationMinutes} min`,h.fullMarks&&`Full marks: ${h.fullMarks}`].filter(Boolean).join('   ·   ');
    if(details){const dl=layoutDoc({v:1,blocks:[{t:'p',c:[{t:'text',v:details}]}]},tw,size*0.88,ctx);ty-=drawLines(page,dl,margin,ty,size*0.88,ctx);}
    y=Math.min(ty-6,setY-size*2.9);
    if(kind==='paper'&&cfg.showStudentFields!==false){y-=size*1.6;painter.draw(page,'Name: ______________________________   Roll: __________   Student ID: ________________',margin,y,size*0.9);y-=size*0.8;}
    const instructions=h.instructions||cfg.instructions||'';
    if(kind==='paper'&&instructions){const il=layoutDoc({v:1,blocks:[{t:'p',c:[{t:'text',v:'Instructions: ',m:['b']},{t:'text',v:instructions}]}]},width,size*0.85,ctx);y-=4;y-=drawLines(page,il,margin,y,size*0.85,ctx);}
    if(kind==='paper'){y-=4;const hint=bn?'প্রতিটি প্রশ্নের সঠিক উত্তরের পাশের বৃত্তটি কালো কলম দিয়ে সম্পূর্ণ ভরাট করো।':'Fill the circle beside the correct answer completely with a dark pen.';
     const hl=layoutDoc({v:1,blocks:[{t:'p',c:[{t:'text',v:hint,m:['i']}]}]},width,size*0.85,ctx);y-=drawLines(page,hl,margin,y,size*0.85,ctx);}
    page.drawLine({start:{x:margin,y:y-4},end:{x:A4.w-margin,y:y-4},thickness:0.8,color:BLACK});y-=12;
   }else{
    const qrSize=cfg.qrOnEveryPage!==false?14*MM:0;
    if(qrSize)drawQr(page,qrUrl,A4.w-margin-qrSize,y-qrSize,qrSize);
    painter.draw(page,`${paper.title} · Set ${set.label} · ${set.code}`,margin,y-size*0.9,size*0.8,{bold:true});
    y-=Math.max(qrSize,size*1.4)+4;page.drawLine({start:{x:margin,y},end:{x:A4.w-margin-(qrSize?qrSize+6:0),y},thickness:0.5,color:GREY});y-=10;
   }
  };
  newPage();
  const bottom=margin+size*1.6,numW=measure(num(set.items.length,bn)+'. ',{bold:true})*size+5;
  for(const item of set.items){
   const rows=await questionRows(item,{doc,ctx,size,width,labels,bn,bubbleR,kind,images,loadImage,numW});
   const total=rows.reduce((s,r)=>s+r.h,0)+size*0.6;
   if(y-total<bottom&&total<=(A4.h-2*margin-60))newPage();
   for(const r of rows){if(y-r.h<bottom)newPage();r.draw(page,margin,y);y-=r.h;}
   y-=size*0.6;
  }
  // Footer: page numbers per set.
  pages.forEach((p,i)=>{const t=`Set ${set.label} · ${set.code} · Page ${i+1} of ${pages.length}`;const w=measure(t,{})*size*0.72;
   painter.draw(p,t,(A4.w-w)/2,margin*0.55,size*0.72);});
 }
 return await doc.save({useObjectStreams:true});
}

async function questionRows(item,{doc,ctx,size,width,labels,bn,bubbleR,kind,images,loadImage,numW}){
 const c=item.content,rows=[],inner=width-numW;
 const imageRow=async(media,maxW)=>{const img=await embedImage(doc,images,loadImage,media.id);if(!img)return null;
  const sc=Math.min(maxW/img.width,170/img.height,1.2),w=img.width*sc,hh=img.height*sc;
  return {h:hh+6,draw:(p,x,y)=>p.drawImage(img,{x:x+numW,y:y-hh-3,width:w,height:hh})};};
 if(c.stimulus||c.stimulusMedia?.length){
  const sl=c.stimulus?layoutDoc(c.stimulus,inner-12,size*0.95,ctx):[];const sh=linesHeight(sl,size*0.95)+10;
  rows.push({h:sh+4,draw:(p,x,y)=>{p.drawRectangle({x:x+numW,y:y-sh,width:inner,height:sh,borderColor:LIGHT,borderWidth:0.8});drawLines(p,sl,x+numW+6,y-5,size*0.95,ctx);}});
  for(const m of c.stimulusMedia??[]){const r=await imageRow(m,inner);if(r)rows.push(r);}
 }
 const stem=layoutDoc(c.stem,inner,size,ctx);const stemH=Math.max(linesHeight(stem,size),size*1.3);
 rows.push({h:stemH+2,draw:(p,x,y)=>{ctx.painter.draw(p,`${num(item.n,bn)}.`,x,y-Math.max(stem[0]?.h??0,size*0.78)-((Math.max((stem[0]?.h??0)+(stem[0]?.d??0),size*1.21)-((stem[0]?.h??0)+(stem[0]?.d??0)))/2),size,{bold:true});drawLines(p,stem,x+numW,y,size,ctx);}});
 for(const m of c.stemMedia??[]){const r=await imageRow(m,inner*0.7);if(r)rows.push(r);}
 // Options in printed order. Bubble (empty circle) + label + content. Two columns only when all are short.
 const opts=item.optionOrder.map((id,k)=>({k,body:c.options.find(o=>o.id===id)?.body??{v:1,blocks:[]},media:c.options.find(o=>o.id===id)?.media}));
 const gutter=bubbleR*2+measure('ক. ',{})*size+6;
 const twoCol=opts.every(o=>!o.media&&layoutDoc(o.body,(inner/2)-gutter-10,size,ctx).length<=1);
 const colW=twoCol?inner/2:inner;
 const optRow=async(o)=>{const lines=layoutDoc(o.body,colW-gutter-8,size,ctx);const lh=Math.max(linesHeight(lines,size),bubbleR*2+4);
  const img=o.media?await embedImage(doc,images,loadImage,o.media.id):null;const ih=img?Math.min(90,img.height*Math.min(1,(colW-gutter)/img.width)):0;
  return {h:lh+ih+(ih?4:0),draw:(p,x,y)=>{
   const cy=y-Math.max(lines[0]?.h??size*0.78,size*0.78)+size*0.3-((Math.max((lines[0]?.h??0)+(lines[0]?.d??0),size*1.21)-((lines[0]?.h??0)+(lines[0]?.d??0)))/2);
   const filled=kind==='key'&&o.k===item.correctIndex;
   p.drawCircle({x:x+bubbleR+1,y:cy,size:bubbleR,borderColor:BLACK,borderWidth:0.9,...(filled?{color:BLACK}:{})});
   ctx.painter.draw(p,`${labels[o.k]}.`,x+bubbleR*2+5,cy-size*0.3,size,{bold:filled});
   drawLines(p,lines,x+gutter,y,size,ctx);
   if(img){const sc=Math.min(1,(colW-gutter)/img.width,90/img.height);p.drawImage(img,{x:x+gutter,y:y-lh-img.height*sc,width:img.width*sc,height:img.height*sc});}}};};
 const built=await Promise.all(opts.map(optRow));
 if(twoCol){for(let i=0;i<4;i+=2){const a=built[i],b=built[i+1];rows.push({h:Math.max(a.h,b.h)+3,draw:(p,x,y)=>{a.draw(p,x+numW,y);b.draw(p,x+numW+colW,y);}});}}
 else for(const r of built)rows.push({h:r.h+3,draw:(p,x,y)=>r.draw(p,x+numW,y)});
 if(kind==='key'){
  const ans=`Answer: ${labels[item.correctIndex]}   ·   Marks: ${Number(item.marks)}`;
  rows.push({h:size*1.4,draw:(p,x,y)=>ctx.painter.draw(p,ans,x+numW,y-size,size*0.9,{bold:true})});
  if(c.explanation){const el=layoutDoc(c.explanation,inner,size*0.9,ctx);if(el.length)rows.push({h:linesHeight(el,size*0.9)+2,draw:(p,x,y)=>drawLines(p,el,x+numW,y,size*0.9,ctx)});}
 }
 return rows;
}
