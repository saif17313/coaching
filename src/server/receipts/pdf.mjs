import 'regenerator-runtime/runtime.js';
import {PDFDocument,pushGraphicsState,popGraphicsState,concatTransformationMatrix} from 'pdf-lib';
// Text is shaped with HarfBuzz (src/server/pdf/text-engine.mjs): pdf-lib alone breaks Bengali conjuncts in Student names.
import {GlyphPainter,measure} from '../pdf/text-engine.mjs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {RECEIPT_BRAND} from '../../shared/receipt-brand.mjs';
import {validateReceipt} from '../../client/payment-receipt.mjs';
export {validateReceipt} from '../../client/payment-receipt.mjs';
const localTime=value=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Dhaka'}).format(new Date(value))+' (Bangladesh time)';
function money(value){const n=BigInt(value),abs=n<0n?-n:n;return (n<0n?'-':'')+(abs/100n).toLocaleString('en-US')+'.'+String(abs%100n).padStart(2,'0');}
/**
 * One-page receipt, A5 landscape (two fit on an A4 sheet), in the centre's teal design: wave header with logo,
 * Student details on the left, payment summary on the right, PAID / PARTIAL stamp, receipt number, address footer.
 */
export async function receiptPdf(value){
 const {snapshot:s,adjustments}=validateReceipt(value),doc=await PDFDocument.create(),painter=new GlyphPainter(doc);
 const W=595.28,H=419.53;
 doc.setTitle(s.demo?'SAMPLE Basic Math payment receipt':'Basic Math payment receipt '+s.receiptNumber);doc.setAuthor('Basic Math');doc.setSubject('Verified payment; immutable issuance snapshot');doc.setCreationDate(new Date(s.issuedAt));
 const rgb=(r,g,b)=>({type:'RGB',red:r/255,green:g/255,blue:b/255});
 const C={teal:rgb(11,107,98),tealLight:rgb(62,168,152),wash:rgb(227,243,240),line:rgb(198,226,220),navy:rgb(15,31,58),ink:rgb(32,45,56),muted:rgb(96,112,122),white:rgb(255,255,255),blue:rgb(43,59,191),amber:rgb(196,120,10)};
 const arr=c=>[c.red,c.green,c.blue];
 const page=doc.addPage([W,H]);
 const width=(text,size,style={})=>measure(text,style)*size;
 const text=(t,x,y,size,color,style={})=>painter.draw(page,t,x,y,size,{...style,color:arr(color)});
 const right=(t,x,y,size,color,style={})=>text(t,x-width(t,size,style),y,size,color,style);
 const center=(t,x,y,size,color,style={})=>text(t,x-width(t,size,style)/2,y,size,color,style);
 const fit=(t,size,max,style={})=>{let v=t;while(v.length>1&&width(v,size,style)>max)v=v.slice(0,-2)+'…';return v;};
 const svg=(path,color,opacity=1)=>page.drawSvgPath(path,{x:0,y:H,color,opacity,borderWidth:0});
 const box=(x,y,w,h,r,fill,border)=>page.drawSvgPath(`M${x+r} 0 H${x+w-r} Q${x+w} 0 ${x+w} ${r} V${h-r} Q${x+w} ${h} ${x+w-r} ${h} H${x+r} Q${x} ${h} ${x} ${h-r} V${r} Q${x} 0 ${x+r} 0 Z`.replace(/(\d) (\d)/g,'$1 $2'),{x:0,y:H-y,color:fill,borderColor:border,borderWidth:border?0.8:0});
 // Header waves.
 svg('M0 0 H595.28 V62 C480 90 372 52 262 68 C160 82 72 64 0 76 Z',C.teal);
 svg('M0 0 H595.28 V44 C486 74 380 34 262 54 C164 70 66 48 0 62 Z',C.tealLight,0.45);
 svg('M300 0 H595.28 V30 C520 52 430 20 330 36 Z',C.white,0.08);
 const logo=await doc.embedPng(await readFile(join(process.cwd(),'public/brand/bm-logo-white.png')));
 page.drawImage(logo,{x:24,y:H-56,width:48,height:42});
 text(RECEIPT_BRAND.name,80,H-33,20,C.white,{bold:true});
 text(RECEIPT_BRAND.subtitle.split('').join(' '),81,H-47,7.5,C.white);
 page.drawLine({start:{x:236,y:H-16},end:{x:236,y:H-52},thickness:0.8,color:C.white,opacity:0.7});
 RECEIPT_BRAND.tagline.forEach((l,i)=>right(l,W-24,H-27-i*14,10.5,C.white,{italic:true}));
 // Title.
 const title=s.demo?'SAMPLE RECEIPT':'PAYMENT RECEIPT',tw=width(title,22,{bold:true});
 center(title,W/2,H-112,22,C.navy,{bold:true});
 page.drawLine({start:{x:W/2-tw/2-78,y:H-104},end:{x:W/2-tw/2-12,y:H-104},thickness:1.6,color:C.teal});
 page.drawLine({start:{x:W/2+tw/2+12,y:H-104},end:{x:W/2+tw/2+78,y:H-104},thickness:1.6,color:C.teal});
 // Student details (left).
 const idLabel=/^(?:[1-9][0-9]{3,5}|[1-9][0-9]{9})$/.test(s.admissionRoll)?'Student ID':'Admission ref.';
 const rows=[['Student',s.studentName],[idLabel,s.admissionRoll||s.studentId.slice(0,8)],['Batch / Class',s.className?s.className+' – '+s.batchName:s.batchName],['Charge',s.chargeLabel+' · '+s.billPeriod],
  ['Payment Date',new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Dhaka'}).format(new Date(s.paidAt))],
  ['Payment Method',s.method.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase())+(s.reference?' · '+s.reference:'')]];
 let y=H-140;const lx=24,lw=262,labelW=92,rh=22;
 for(const [label,val] of rows){
  box(lx,H-y,lw,rh-3,5,C.white,C.line);
  box(lx,H-y,labelW,rh-3,5,C.wash);
  text(label,lx+9,y-12.5,8.6,C.navy,{bold:true});
  text(fit(val,9.2,lw-labelW-14),lx+labelW+8,y-12.5,9.2,C.ink);
  y-=rh;
 }
 page.drawLine({start:{x:300,y:H-138},end:{x:300,y:y+4},thickness:1.2,color:C.teal,opacity:0.7});
 // Payment summary (right).
 text('Payment Summary',314,H-152,13,C.navy,{bold:true});
 const paidBefore=(BigInt(s.paidMinor)-BigInt(s.paymentMinor)).toString(),bal=BigInt(s.balanceMinor);
 const sum=[['Total Charge',s.chargeMinor],...(BigInt(paidBefore)>0n?[['Paid Before',paidBefore]]:[]),['Amount Paid',s.paymentMinor],...(BigInt(s.waivedMinor)>0n?[['Waived',s.waivedMinor]]:[]),...(BigInt(s.refundedMinor)>0n?[['Refunded',s.refundedMinor]]:[])];
 let sy=H-166;const sx=314,sw=170;
 box(sx,H-sy,sw,sum.length*20+4,6,C.white,C.line);
 for(const [label,minor] of sum){text(label,sx+10,sy-14,9.2,C.ink);right('BDT '+money(minor),sx+sw-10,sy-14,9.2,C.ink,{bold:true});sy-=20;page.drawLine({start:{x:sx+6,y:sy+2},end:{x:sx+sw-6,y:sy+2},thickness:0.5,color:C.line});}
 sy-=8;box(sx,H-sy,sw,28,6,C.teal);
 text('Payment Due',sx+10,sy-18.5,10.5,C.white,{bold:true});right('BDT '+money(s.balanceMinor),sx+sw-10,sy-19,12.5,C.white,{bold:true});
 // Stamp.
 const paid=bal===0n,stampColor=paid?C.blue:C.amber,cx=540,cy=H-205;
 page.drawCircle({x:cx,y:cy,size:40,borderColor:stampColor,borderWidth:2.6,opacity:0,borderOpacity:0.85});
 page.drawCircle({x:cx,y:cy,size:33,borderColor:stampColor,borderWidth:1,opacity:0,borderOpacity:0.85});
 const word=paid?'PAID':'PARTIAL',ang=-14*Math.PI/180,ww=width(word,paid?20:13,{bold:true});
 page.pushOperators(pushGraphicsState(),concatTransformationMatrix(Math.cos(ang),Math.sin(ang),-Math.sin(ang),Math.cos(ang),cx,cy));
 page.drawRectangle({x:-ww/2-7,y:-11,width:ww+14,height:22,borderColor:stampColor,borderWidth:1.8,opacity:0,borderOpacity:0.9});
 painter.draw(page,word,-ww/2,paid?-7:-4.5,paid?20:13,{bold:true,color:arr(stampColor)});
 for(const sxp of [-14,0,14]){painter.draw(page,'★',sxp-3,18,7,{color:arr(stampColor)});painter.draw(page,'★',sxp-3,-25,7,{color:arr(stampColor)});}
 page.pushOperators(popGraphicsState());
 // Receipt number and issue line.
 page.drawLine({start:{x:24,y:96},end:{x:W-24,y:96},thickness:0.7,color:C.line});
 text('Receipt No:',30,72,11,C.navy,{bold:true});
 box(104,H-82,250,18,9,C.wash,C.line);text(s.receiptNumber,114,68,9.2,C.ink);
 right('Recorded by '+fit(s.issuerName,8,150)+' · issued '+new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Dhaka'}).format(new Date(s.issuedAt)),W-24,70,7.6,C.muted);
 if(adjustments.length)right(adjustments.length+' later adjustment(s) recorded — see the ledger for the current balance.',W-24,58,7,C.muted);
 // Footer.
 svg('M0 380 C110 366 230 388 350 374 C460 362 540 378 595.28 368 V419.53 H0 Z',C.teal);
 svg('M0 392 C130 380 250 400 380 388 C480 378 548 392 595.28 384 V419.53 H0 Z',C.tealLight,0.35);
 page.drawCircle({x:34,y:17,size:4.2,color:C.white});page.drawCircle({x:34,y:17.6,size:1.6,color:C.teal});
 text(RECEIPT_BRAND.address,44,13.5,10,C.white);
 right(s.demo?'SAMPLE — NOT A VALID RECEIPT':'System-issued receipt',W-24,13.5,7.5,C.white);
 if(s.demo){const c=Math.cos(28*Math.PI/180),sn=Math.sin(28*Math.PI/180);page.pushOperators(pushGraphicsState(),concatTransformationMatrix(c,sn,-sn,c,120,150));painter.draw(page,'SAMPLE / DEMO',0,0,46,{color:[.86,.91,.9]});page.pushOperators(popGraphicsState());}
 return doc.save();
}
