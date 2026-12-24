import test from 'node:test';
import assert from 'node:assert/strict';
import {presetBook,bookFor,listClassFor,chapterTitle,missingChapters,missingTopics,matchChapter,subtopicsOf} from '../src/client/preset-syllabus.mjs';

const T={classes:[{id:'c6',parentId:null,name:'ষষ্ঠ শ্রেণি',chapterNo:null},{id:'ssc',parentId:null,name:'নবম-দশম (SSC)',chapterNo:null}],
 subjects:[{id:'m6',parentId:'c6',name:'গণিত',chapterNo:null},{id:'hm',parentId:'ssc',name:'উচ্চতর গণিত',chapterNo:null}],
 chapters:[{id:'ch1',parentId:'m6',name:'স্বাভাবিক সংখ্যা ও ভগ্নাংশ',chapterNo:1},{id:'ch3',parentId:'m6',name:'পূর্ণসংখ্যা',chapterNo:3}],
 topics:[{id:'t13',parentId:'ch1',name:'১.৩ গ.সা.গু. ও ল.সা.গু.',chapterNo:null}],
 subtopics:[{id:'s1',parentId:'t13',name:'গ.সা.গু.',chapterNo:null},{id:'s2',parentId:'t13',name:'ল.সা.গু.',chapterNo:null}]};

test('a batch class and subject find their book',()=>{
 assert.equal(listClassFor('Class 10'),'নবম-দশম (SSC)');assert.equal(listClassFor('Class 11'),'');
 assert.equal(bookFor({title:'Mathematics'}),'গণিত');assert.equal(bookFor({title:'x',code:'HM'}),'উচ্চতর গণিত');assert.equal(bookFor({title:'Physics'}),'');
 const book=presetBook(T,'Class 6',{title:'Mathematics',code:'MATH'});
 assert.equal(book?.chapters.length,2);assert.equal(book?.chapters[1].title,'অধ্যায় ৩: পূর্ণসংখ্যা');
 assert.equal(presetBook(T,'Class 7',{title:'Mathematics'}),null);assert.equal(presetBook(T,'Class 6',{title:'Physics'}),null);
});
test('only chapters and topics not yet in the syllabus are offered; subtopics show under their topic',()=>{
 const book=presetBook(T,'Class 6',{title:'Mathematics'});
 assert.deepEqual(missingChapters(book,[{title:'অধ্যায় ১: স্বাভাবিক সংখ্যা ও ভগ্নাংশ'}]).map(c=>c.id),['ch3']);
 assert.deepEqual(missingChapters(book,[{title:'পূর্ণসংখ্যা'}]).map(c=>c.id),['ch1']);
 const ch=matchChapter(book,'অধ্যায় ১: স্বাভাবিক সংখ্যা ও ভগ্নাংশ');
 assert.equal(missingTopics(ch,[]).length,1);assert.equal(missingTopics(ch,[{title:'১.৩ গ.সা.গু. ও ল.সা.গু.'}]).length,0);
 assert.deepEqual(subtopicsOf(ch,'১.৩ গ.সা.গু. ও ল.সা.গু.'),['১.৩.১ গ.সা.গু.','১.৩.২ ল.সা.গু.']);
 assert.equal(chapterTitle({name:'সেট',chapterNo:7}),'অধ্যায় ৭: সেট');
});
