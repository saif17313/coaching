import test from 'node:test';
import assert from 'node:assert/strict';
import {applyBatchCourses,courseItem,timeChangeText} from '../src/components/website/batch-courses.ts';

const manual={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',order:0,title:'Typed course card',description:'',mediaId:null,url:null};
const page=slug=>({schemaVersion:1,slug,revision:1,title:slug,seoTitle:'',seoDescription:'',sections:[
 {id:'s1',kind:'courses',order:0,heading:'Courses',body:'',items:[manual]},
 {id:'s2',kind:'rich-text',order:1,heading:'About',body:'',items:[]}]});
const batch=(id,featured=false)=>({id,name:'Physics '+id.slice(0,1),subject:'Physics',level:'Class 9',session:'2027',description:'',coverMediaId:null,scheduleDays:[0,2],
 classStartMinute:960,classEndMinute:1050,startsOn:'2027-01-01',endsOn:'2027-12-31',admissionOpen:true,status:'open',featured,order:0,monthlyFeeMinor:150000,admissionFeeMinor:null});

test('typed course cards are hidden (not deleted) once the website reads batches, even when none is chosen',()=>{
 const p=page('courses'),out=applyBatchCourses(p,[]);
 assert.deepEqual(out.sections[0].items,[]);
 assert.equal(p.sections[0].items.length,1,'the original page data is unchanged');
 assert.equal(out.sections[1],p.sections[1]);
});
test('chosen batches become the course cards; featured ones go on the homepage',()=>{
 const a=batch('11111111-1111-4111-8111-111111111111',true),b=batch('22222222-2222-4222-8222-222222222222');
 assert.deepEqual(applyBatchCourses(page('courses'),[a,b]).sections[0].items.map(i=>i.id),[a.id,b.id]);
 assert.deepEqual(applyBatchCourses(page('home'),[a,b]).sections[0].items.map(i=>i.id),[a.id]);
 const card=applyBatchCourses(page('courses'),[b]).sections[0].items[0];
 assert.equal(card.metadata.schedule,'Sun, Tue · 4:00 PM–5:30 PM');
 assert.ok(card.metadata.features.includes('Monthly fee ৳1,500'));
});
test('when the database cannot say which batches are chosen, the page is left as it was',()=>{
 const p=page('courses');assert.equal(applyBatchCourses(p,null),p);
 const other=page('about');assert.equal(applyBatchCourses(other,[]),other);
});

test('a running or coming time change is the first line on the course card',()=>{
 assert.equal(timeChangeText({from:'2027-03-01',to:'2027-03-31',startMinute:1230,endMinute:1320,scheduleDays:null}),'New time 1–31 Mar: 8:30 PM–10:00 PM');
 assert.equal(timeChangeText({from:'2027-02-28',to:'2027-03-06',startMinute:540,endMinute:600,scheduleDays:[2,0]}),'New time 28 Feb – 6 Mar: 9:00 AM–10:00 AM (Sun, Tue)');
 const b=batch('b2b2b2b2-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 assert.match(courseItem({...b,timeChange:{from:'2027-03-01',to:'2027-03-31',startMinute:1230,endMinute:1320,scheduleDays:null}},0).metadata.features[0],/^New time 1–31 Mar/);
 assert.equal(courseItem(b,0).metadata.features[0],'Monthly fee ৳1,500');
});
