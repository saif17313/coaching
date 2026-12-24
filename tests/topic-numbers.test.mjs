import test from 'node:test';
import assert from 'node:assert/strict';
import {leadingNumber,siblingNumbers,topicLabel,subtopicLabel,topicNumber} from '../src/shared/topic-numbers.mjs';
import {presetBook,topicLabelOf,matchChapter} from '../src/client/preset-syllabus.mjs';

// SSC chapter 5 as it is in the shared list: topic names carry no number of their own.
const T={classes:[{id:'ssc',parentId:null,name:'নবম-দশম (SSC)',chapterNo:null}],
 subjects:[{id:'gm',parentId:'ssc',name:'সাধারণ গণিত',chapterNo:null}],
 chapters:[{id:'c5',parentId:'gm',name:'এক চলকবিশিষ্ট সমীকরণ',chapterNo:5},{id:'cx',parentId:'gm',name:'নম্বর ছাড়া',chapterNo:null},{id:'c1',parentId:'gm',name:'স্বাভাবিক সংখ্যা',chapterNo:1}],
 topics:[{id:'a',parentId:'c5',name:'চলক, সমীকরণ ও অভেদ'},{id:'b',parentId:'c5',name:'এক চলকবিশিষ্ট সরল সমীকরণ'},{id:'c',parentId:'c5',name:'বাস্তব সমস্যা থেকে সরল সমীকরণ'},
  {id:'x1',parentId:'cx',name:'কিছু'},{id:'k3',parentId:'c1',name:'১.৩ গ.সা.গু. ও ল.সা.গু.'},{id:'k4',parentId:'c1',name:'১.৪ ভগ্নাংশ'}],
 subtopics:[{id:'s1',parentId:'b',name:'প্রথম'},{id:'s2',parentId:'b',name:'দ্বিতীয়'},{id:'s3',parentId:'k3',name:'গ.সা.গু.'}]};

test('topics of a chapter are numbered by chapter: chapter 5 gives ৫.১, ৫.২, ৫.৩ in list order',()=>{
 assert.deepEqual(T.topics.filter(t=>t.parentId==='c5').map(t=>topicLabel(T,t)),['৫.১ চলক, সমীকরণ ও অভেদ','৫.২ এক চলকবিশিষ্ট সরল সমীকরণ','৫.৩ বাস্তব সমস্যা থেকে সরল সমীকরণ']);
 assert.equal(topicNumber(T,T.topics[1]),'৫.২');
});
test('subtopics carry their topic number',()=>{
 assert.equal(subtopicLabel(T,T.subtopics[0]),'৫.২.১ প্রথম');assert.equal(subtopicLabel(T,T.subtopics[1]),'৫.২.২ দ্বিতীয়');
 assert.equal(subtopicLabel(T,T.subtopics[2]),'১.৩.১ গ.সা.গু.');
});
test('book numbers already in a name are kept, never mixed with counted numbers; no chapter number, no numbers',()=>{
 assert.equal(leadingNumber('১.৩ গ.সা.গু.'),'১.৩');assert.equal(leadingNumber('5.2 Sets'),'5.2');assert.equal(leadingNumber('২০২৬ সাল'),'');
 assert.equal(topicLabel(T,T.topics[4]),'১.৩ গ.সা.গু. ও ল.সা.গু.');assert.equal(topicLabel(T,T.topics[5]),'১.৪ ভগ্নাংশ');
 assert.equal(topicLabel(T,T.topics[3]),'কিছু');
 assert.equal(siblingNumbers('৫',[{id:'p',name:'১.১ x'},{id:'q',name:'y'}]).size,0);
});
test('the portal syllabus lists the same numbers, and saved topics keep their plain titles',()=>{
 const book=presetBook(T,'Class 9',{title:'General Mathematics'});
 const ch=matchChapter(book,'অধ্যায় ৫: এক চলকবিশিষ্ট সমীকরণ');
 assert.deepEqual(ch.topics.map(t=>[t.title,t.label]),[['চলক, সমীকরণ ও অভেদ','৫.১ চলক, সমীকরণ ও অভেদ'],['এক চলকবিশিষ্ট সরল সমীকরণ','৫.২ এক চলকবিশিষ্ট সরল সমীকরণ'],['বাস্তব সমস্যা থেকে সরল সমীকরণ','৫.৩ বাস্তব সমস্যা থেকে সরল সমীকরণ']]);
 assert.equal(topicLabelOf(ch,'এক চলকবিশিষ্ট সরল সমীকরণ'),'৫.২ এক চলকবিশিষ্ট সরল সমীকরণ');
 assert.equal(topicLabelOf(ch,'নিজের লেখা টপিক'),'নিজের লেখা টপিক');
 assert.deepEqual(ch.topics[1].subtopics,['৫.২.১ প্রথম','৫.২.২ দ্বিতীয়']);
});
