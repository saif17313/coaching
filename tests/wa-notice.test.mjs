import test from 'node:test';
import assert from 'node:assert/strict';
import {NAME_TOKEN,bnNum,joinNames,waText,waLink,showNumber,planQueue,queueHeader} from '../src/client/wa-notice.mjs';

test('Bangla numbers and names',()=>{
 assert.equal(bnNum(45),'৪৫');assert.equal(bnNum('2/5'),'২/৫');
 assert.equal(joinNames(['Rafi']),'Rafi');
 assert.equal(joinNames(['Rafi','Bina']),'Rafi ও Bina');
 assert.equal(joinNames(['A','B','C']),'A, B ও C');
 assert.equal(joinNames(['A','B','C','D','E']),'A, B, C ও আরও ২ জন');
 assert.equal(joinNames([]),'');
 assert.equal(queueHeader(1,5,45,70),'ব্যাচ ২/৫ · ৪৫/৭০');
});

test('every guardian gets a different text with the Student name',()=>{
 const a=waText('শুক্রবার পরীক্ষা।',['Rafi']),b=waText('শুক্রবার পরীক্ষা।',['Bina']);
 assert.equal(a,'প্রিয় Rafi-এর অভিভাবক,\n\nশুক্রবার পরীক্ষা।\n\nBasic Math');
 assert.notEqual(a,b);
 assert.equal(waText(`${NAME_TOKEN}-এর শুক্রবার পরীক্ষা।`,['Rafi','Bina']),'Rafi ও Bina-এর শুক্রবার পরীক্ষা।\n\nBasic Math','{নাম} is replaced, no extra greeting');
 assert.equal(waText('Hi',[]),'প্রিয় অভিভাবক,\n\nHi\n\nBasic Math');
});

test('wa.me link only for a Bangladesh mobile, with the text encoded',()=>{
 const link=waLink('8801711111111','প্রিয় অভিভাবক,\n\nহ্যাঁ & না');
 assert.ok(link.startsWith('https://wa.me/8801711111111?text='));
 assert.equal(decodeURIComponent(link.split('text=')[1]),'প্রিয় অভিভাবক,\n\nহ্যাঁ & না');
 assert.equal(waLink('01711111111','x'),'');assert.equal(waLink('',''),'');
 assert.equal(showNumber('8801711111111'),'01711-111111');
});

test('send list: batch by batch, next waiting number, no-number Students apart',()=>{
 const items=[
  {id:'1',batchId:'c',position:1,to:'8801711111111',status:'opened',names:['Bina','Rafi']},
  {id:'2',batchId:'c',position:2,to:'8801833333333',status:'skipped',names:['Zara']},
  {id:'3',batchId:'m',position:3,to:'8801722222222',status:'waiting',names:['Arif']},
  {id:'4',batchId:'m',position:4,to:'8801911000000',status:'waiting',names:['Rafi']},
  {id:'5',batchId:'m',position:5,to:'',status:'no_number',names:['Nadia']}];
 const p=planQueue(items,[{id:'c',name:'Chemistry 9'},{id:'m',name:'Math 9'}]);
 assert.deepEqual(p.groups.map(g=>[g.name,g.items.length]),[['Chemistry 9',2],['Math 9',2]]);
 assert.deepEqual([p.total,p.opened,p.skipped,p.done],[4,1,1,2]);
 assert.deepEqual([p.next?.group,p.next?.index,p.next?.item.id],[1,0,'3']);
 assert.deepEqual(p.noNumber.map(i=>[i.names[0],i.batchName]),[['Nadia','Math 9']]);
 assert.deepEqual(p.skippedItems.map(i=>i.id),['2']);
 const done=planQueue(items.map(i=>i.status==='waiting'?{...i,status:'opened'}:i),[]);
 assert.equal(done.next,null);
});
