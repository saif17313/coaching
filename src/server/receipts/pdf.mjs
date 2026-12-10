import 'regenerator-runtime/runtime.js';
import {PDFDocument,pushGraphicsState,popGraphicsState,concatTransformationMatrix} from 'pdf-lib';
// Text is shaped with HarfBuzz (src/server/pdf/text-engine.mjs): pdf-lib alone breaks Bengali conjuncts in Student names.
import {GlyphPainter,measure} from '../pdf/text-engine.mjs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {validateReceipt} from '../../client/payment-receipt.mjs';
export {validateReceipt} from '../../client/payment-receipt.mjs';
const localTime=value=>new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Dhaka'}).format(new Date(value))+' (Bangladesh time)';
function money(value){const n=BigInt(value),abs=n<0n?-n:n;return (n<0n?'-':'')+(abs/100n).toLocaleString('en-US')+'.'+String(abs%100n).padStart(2,'0');}
export async function receiptPdf(value){
 const {snapshot:s,adjustments}=validateReceipt(value),doc=await PDFDocument.create(),painter=new GlyphPainter(doc);
 const width=(text,size)=>measure(text,{})*size;
 doc.setTitle(s.demo?'SAMPLE Basic Math payment receipt': 'Basic Math payment receipt '+s.receiptNumber);doc.setAuthor('Basic Math');doc.setSubject('Verified payment; immutable issuance snapshot');doc.setCreationDate(new Date(s.issuedAt));
 const ink=[.08,.19,.24],teal=[.02,.40,.38],muted=[.34,.42,.46];let page,y;
 function fresh(){page=doc.addPage([595.28,841.89]);y=785;page.drawRectangle({x:0,y:825,width:595.28,height:17,color:{type:'RGB',red:teal[0],green:teal[1],blue:teal[2]}});
  if(s.demo){const c=Math.cos(35*Math.PI/180),sn=Math.sin(35*Math.PI/180);page.pushOperators(pushGraphicsState(),concatTransformationMatrix(c,sn,-sn,c,80,360));painter.draw(page,'SAMPLE / DEMO',0,0,44,{color:[.88,.92,.91]});page.pushOperators(popGraphicsState());}}
 function line(text,size=10,color=ink){if(y<65)fresh();painter.draw(page,text,44,y,size,{color});y-=size+10;}
 function wrapped(text,size=10){let row='';for(const word of text.split(/\s+/)){if(width(row+' '+word,size)>500&&row){line(row,size);row='';}if(width(word,size)>500){for(const ch of word){if(width(row+ch,size)>500){line(row,size);row='';}row+=ch;}}else row+=(row?' ':'')+word;}if(row)line(row,size);}
 fresh();const logo=await doc.embedPng(await readFile(join(process.cwd(),'public/brand/icon-192.png')));page.drawImage(logo,{x:483,y:744,width:64,height:64});line('Basic Math',25,teal);line('ACADEMIC CARE · STUDENT SUCCESS',9,muted);y-=12;line(s.demo?'SAMPLE PAYMENT RECEIPT':'PAYMENT RECEIPT',18);line(s.receiptNumber,10,muted);line('VERIFIED PAYMENT',10,teal);
 if(s.demo){y-=8;line('SAMPLE / DEMO — NOT A VALID PAYMENT RECEIPT',11,teal);}y-=12;
 for(const [label,content] of [['Student',s.studentName],[/^(?:[1-9][0-9]{3}|[1-9][0-9]{9})$/.test(s.admissionRoll)?'Student ID':'Admission reference',s.admissionRoll||s.studentId],['Class / batch',s.className?s.className+' - '+s.batchName:s.batchName],['Charge',s.chargeLabel+' · '+s.billPeriod],['Payment recorded',localTime(s.paidAt)],['Receipt issued',localTime(s.issuedAt)],['Collected / verified by',s.issuerName],['Method',s.method.replaceAll('_',' ')],['Transaction reference',s.reference||'Not supplied']])wrapped(label+': '+content);
 y-=12;line('PAYMENT RECEIVED   BDT '+money(s.paymentMinor),16,teal);y-=8;line('Previously paid   BDT '+money((BigInt(s.paidMinor)-BigInt(s.paymentMinor)).toString()),11);
 for(const [label,key] of [['Original charge','chargeMinor'],['Cumulative verified payments','paidMinor'],['Waivers','waivedMinor'],['Refunds','refundedMinor'],['Signed corrections','correctionMinor'],['Balance after this payment','balanceMinor']])line(label+'   BDT '+money(s[key]),11);
 y-=12;wrapped('The figures above are frozen ledger facts at the payment recording time. Later adjustments do not rewrite this receipt.',9);
 if(adjustments.length){y-=12;line('CORRECTION / ADJUSTMENT TRAIL AT DOWNLOAD',11,teal);for(const a of adjustments){wrapped(a.kind+' · BDT '+money(a.amountMinor)+' · '+a.recordedAt,9);wrapped(a.reason,9);}}
 y-=10;wrapped('System-issued record. Confirm payment identity and later ledger adjustments with Basic Math.',9);
 const pages=doc.getPages();for(let i=0;i<pages.length;i++)painter.draw(pages[i],'Basic Math · '+s.receiptNumber+' · '+(i+1)+' / '+pages.length,44,32,7,{color:muted});
 return doc.save();
}
