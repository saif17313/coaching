/**
 * PDF text engine for printable question papers and answer keys.
 * pdf-lib + fontkit cannot shape Bengali (conjuncts and pre-base vowel signs break), so text is shaped with
 * HarfBuzz (harfbuzzjs, MIT; the same shaper browsers use) and each glyph outline is written once per document
 * as a vector Form XObject, then placed by position. Output is vector (sharp at any zoom/printer).
 * Fonts: Noto Sans / Noto Sans Bengali / Noto Sans Math (SIL OFL 1.1), bundled in public/fonts/pdf.
 */
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import * as hb from 'harfbuzzjs';
import {PDFName,PDFNumber,PDFDict,PDFArray,PDFOperator,PDFOperatorNames as Ops,pushGraphicsState,popGraphicsState,concatTransformationMatrix,drawObject,setFillingRgbColor} from 'pdf-lib';

const FONT_FILES={
 latin:'NotoSans-Regular.ttf',latinB:'NotoSans-Bold.ttf',latinI:'NotoSans-Italic.ttf',latinBI:'NotoSans-BoldItalic.ttf',
 bengali:'NotoSansBengali-Regular.ttf',bengaliB:'NotoSansBengali-Bold.ttf',math:'NotoSansMath-Regular.ttf',
};
let fonts=null;
function loadFonts(){
 if(fonts)return fonts;
 const dir=join(process.cwd(),'public','fonts','pdf');fonts={};
 for(const [key,file] of Object.entries(FONT_FILES)){
  const face=new hb.Face(new hb.Blob(readFileSync(join(dir,file))));const font=new hb.Font(face);
  const ext=font.hExtents();
  fonts[key]={key,face,font,upem:face.upem,ascender:ext.ascender/face.upem,descender:-ext.descender/face.upem,cover:new Map()};
 }
 return fonts;
}
const isBengali=cp=>(cp>=0x0980&&cp<=0x09ff)||cp===0x200c||cp===0x200d||cp===0x0964||cp===0x0965;
function hasGlyph(f,cp){
 if(f.cover.has(cp))return f.cover.get(cp);
 const buf=new hb.Buffer();buf.addText(String.fromCodePoint(cp));buf.guessSegmentProperties();hb.shape(f.font,buf);
 const ok=buf.getGlyphInfos().every(g=>g.codepoint!==0);f.cover.set(cp,ok);return ok;
}
/** Picks a font for each character: Bengali script → Noto Sans Bengali, else Noto Sans, else Noto Sans Math. */
export function fontRuns(text,{bold=false,italic=false}={}){
 const F=loadFonts();const runs=[];let cur=null;
 const latin=bold&&italic?F.latinBI:bold?F.latinB:italic?F.latinI:F.latin,beng=bold?F.bengaliB:F.bengali;
 for(const ch of text){
  const cp=ch.codePointAt(0);let f;
  if(isBengali(cp))f=beng;
  else if(/\s/.test(ch))f=cur?.font??latin; // spaces stay in the current run so Bengali words shape together
  else if(hasGlyph(latin,cp))f=latin;else if(hasGlyph(F.math,cp))f=F.math;else if(hasGlyph(beng,cp))f=beng;else f=latin;
  if(cur&&cur.font===f)cur.text+=ch;else{cur={font:f,text:ch};runs.push(cur);}
 }
 return runs;
}
const shapeCache=new Map();
/** Shapes one run; returns glyphs in em units: [{gid,adv,dx,dy}]. */
export function shapeRun(font,text){
 const key=font.key+'\u0000'+text;if(shapeCache.has(key))return shapeCache.get(key);
 const buf=new hb.Buffer();buf.addText(text);buf.guessSegmentProperties();hb.shape(font.font,buf);
 const u=font.upem;
 const glyphs=buf.getGlyphInfosAndPositions().map(g=>({gid:g.codepoint,adv:(g.xAdvance??0)/u,dx:(g.xOffset??0)/u,dy:(g.yOffset??0)/u}));
 if(shapeCache.size>20000)shapeCache.clear();shapeCache.set(key,glyphs);return glyphs;
}
/** Width in em of text with the given style. */
export function measure(text,style={}){let w=0;for(const r of fontRuns(text,style))for(const g of shapeRun(r.font,r.text))w+=g.adv;return w;}
export const metrics=()=>{const F=loadFonts();return {ascender:F.latin.ascender,descender:F.latin.descender};};

/** Per-document glyph store: each (font, glyph) outline becomes one Form XObject reused everywhere. */
export class GlyphPainter{
 constructor(doc){this.doc=doc;this.refs=new Map();this.pageNames=new WeakMap();}
 ref(font,gid){
  const key=font.key+':'+gid;if(this.refs.has(key))return this.refs.get(key);
  const cmds=font.font.glyphToJson(gid);const u=font.upem,ops=[];let lx=0,ly=0;
  for(const c of cmds){const v=c.values.map(x=>x/u);
   if(c.type==='M'){ops.push(op(Ops.MoveTo,v[0],v[1]));lx=v[0];ly=v[1];}
   else if(c.type==='L'){ops.push(op(Ops.LineTo,v[0],v[1]));lx=v[0];ly=v[1];}
   else if(c.type==='Q'){const [qx,qy,x,y]=v;ops.push(op(Ops.AppendBezierCurve,lx+2/3*(qx-lx),ly+2/3*(qy-ly),x+2/3*(qx-x),y+2/3*(qy-y),x,y));lx=x;ly=y;}
   else if(c.type==='C'){ops.push(op(Ops.AppendBezierCurve,...v));lx=v[4];ly=v[5];}
   else if(c.type==='Z')ops.push(PDFOperator.of(Ops.ClosePath));
  }
  if(ops.length)ops.push(PDFOperator.of(Ops.FillNonZero));
  const ctx=this.doc.context;
  const stream=ctx.formXObject(ops,{BBox:ctx.obj([-2,-2,4,4]),Matrix:ctx.obj([1,0,0,1,0,0])});
  const r=ctx.register(stream);this.refs.set(key,r);return r;
 }
 name(page,ref){
  let map=this.pageNames.get(page);if(!map){map=new Map();this.pageNames.set(page,map);}
  if(map.has(ref))return map.get(ref);const n=page.node.newXObject('G',ref);map.set(ref,n);return n;
 }
 /** Draws text with baseline at (x,y), size in pt. Returns advance width in pt. */
 draw(page,text,x,y,size,style={}){
  let pen=x;const ops=[];
  for(const r of fontRuns(text,style)){
   for(const g of shapeRun(r.font,r.text)){
    const gx=pen+g.dx*size,gy=y+g.dy*size;
    if(r.font.font.glyphToJson(g.gid).length){
     const name=this.name(page,this.ref(r.font,g.gid));
     ops.push(pushGraphicsState(),concatTransformationMatrix(size,0,style.skew?size*0.2:0,size,gx,gy),drawObject(name),popGraphicsState());
    }
    pen+=g.adv*size;
   }
  }
  if(ops.length){if(style.color)page.pushOperators(pushGraphicsState(),setFillingRgbColor(...style.color),...ops,popGraphicsState());else page.pushOperators(...ops);}
  return pen-x;
 }
}
const op=(name,...nums)=>PDFOperator.of(name,nums.map(n=>PDFNumber.of(Math.round(n*100000)/100000)));
export {PDFName,PDFDict,PDFArray};
