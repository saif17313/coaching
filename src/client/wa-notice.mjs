// WhatsApp notices from the office's own phone (wa.me links, free, no API). Pure helpers for the send list:
// the text for each guardian (the Student's name put in, so every text is different), the wa.me link, Bangla
// numbers, and the list grouped batch by batch with the next number to open.

export const NAME_TOKEN='{নাম}';
const BN='০১২৩৪৫৬৭৮৯';
/** 45 → "৪৫" */
export const bnNum=n=>String(n).replace(/[0-9]/g,d=>BN[Number(d)]);

/** ["Rafi"] → "Rafi"; ["Rafi","Bina"] → "Rafi ও Bina"; more than 3 → "A, B, C ও আরও 2 জন". */
export function joinNames(names){
 const list=(Array.isArray(names)?names:[]).map(n=>String(n??'').trim()).filter(Boolean);
 if(list.length<=1)return list[0]??'';
 if(list.length<=3)return `${list.slice(0,-1).join(', ')} ও ${list.at(-1)}`;
 return `${list.slice(0,3).join(', ')} ও আরও ${bnNum(list.length-3)} জন`;
}

/**
 * The text one guardian gets. With {নাম} in the notice, the names go there; otherwise a short greeting with the
 * names comes first. Ends with the centre's name.
 */
export function waText(body,names){
 const who=joinNames(names),text=String(body??'').replace(/\r\n?/g,'\n').trim();
 const main=text.includes(NAME_TOKEN)?text.replaceAll(NAME_TOKEN,who||'আপনার সন্তান'):`${who?`প্রিয় ${who}-এর অভিভাবক,`:'প্রিয় অভিভাবক,'}\n\n${text}`;
 return `${main}\n\nBasic Math`;
}

const NUMBER=/^8801[3-9][0-9]{8}$/;
/** https://wa.me/8801XXXXXXXXX?text=… , or '' for a number that is not a Bangladesh mobile. */
export function waLink(number,text){
 const n=String(number??'');
 return NUMBER.test(n)?`https://wa.me/${n}?text=${encodeURIComponent(String(text??''))}`:'';
}
/** 8801711111111 → "01711-111111" */
export const showNumber=n=>NUMBER.test(String(n??''))?`0${String(n).slice(3,7)}-${String(n).slice(7)}`:'';

/**
 * Groups the send list batch by batch (in list order) and finds the next number to open.
 * items: [{id,batchId,position,to,status,names}], batches: [{id,name}].
 */
export function planQueue(items,batches){
 const names=new Map((batches??[]).map(b=>[b.id,b.name]));
 const sorted=[...(items??[])].sort((a,b)=>a.position-b.position);
 const groups=[];const byBatch=new Map();
 for(const item of sorted){
  if(item.status==='no_number')continue;
  let g=byBatch.get(item.batchId);
  if(!g){g={batchId:item.batchId,name:names.get(item.batchId)??'',items:[]};byBatch.set(item.batchId,g);groups.push(g);}
  g.items.push(item);
 }
 const noNumber=sorted.filter(i=>i.status==='no_number').map(i=>({...i,batchName:names.get(i.batchId)??''}));
 const numbered=groups.flatMap(g=>g.items);
 const opened=numbered.filter(i=>i.status==='opened').length,skipped=numbered.filter(i=>i.status==='skipped').length;
 let next=null;
 for(let gi=0;gi<groups.length&&!next;gi++){const ii=groups[gi].items.findIndex(i=>i.status==='waiting');if(ii>=0)next={group:gi,index:ii,item:groups[gi].items[ii]};}
 return {groups,noNumber,total:numbered.length,opened,skipped,done:opened+skipped,next,
  skippedItems:numbered.filter(i=>i.status==='skipped')};
}

/** "ব্যাচ ২/৫ · ৪৫/৭০" */
export const queueHeader=(groupIndex,groupCount,done,total)=>`ব্যাচ ${bnNum(groupIndex+1)}/${bnNum(groupCount)} · ${bnNum(done)}/${bnNum(total)}`;

/** Plain Bangla for a WhatsApp API answer (waland), for the send list and the logs. */
const WA_ERRORS={WA_NOT_ON_WHATSAPP:'এই নম্বরে WhatsApp নেই',WA_BAD_KEY:'WhatsApp API key ভুল',WA_NO_SESSION:'WhatsApp ফোনটা জোড়া নেই (waland-এ আবার QR স্ক্যান করুন)',
 WA_RATE_LIMIT:'খুব দ্রুত পাঠানো হচ্ছিল, একটু পরে আবার',WA_NOT_SENT:'WhatsApp পাঠায়নি',WA_UNREACHABLE:'WhatsApp API-র সাথে যোগাযোগ হয়নি',
 WHATSAPP_NOT_CONFIGURED:'WhatsApp API চালু নেই',INVALID_NUMBER:'ভুল নম্বর',EMPTY_MESSAGE:'মেসেজ খালি',WA_TOO_FAST:'একটু অপেক্ষা'};
export const waErrorText=code=>WA_ERRORS[code]??(code?`WhatsApp পাঠায়নি (${code})`:'');
/** Errors that will fail for every number, so automatic sending stops at once. */
export const waStopsAll=code=>['WA_BAD_KEY','WA_NO_SESSION','WHATSAPP_NOT_CONFIGURED'].includes(code);
