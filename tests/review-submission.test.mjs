import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReviewBody} from '../src/server/review-submission.mjs';

const now=1_800_000_000_000;
const base={author:'Nusrat Jahan',relationship:'Mother',studentContext:'Class 9',rating:5,title:'Patient teaching',body:'My daughter finally enjoys algebra and weekly tests.',contact:'01700000000',website:'',startedAt:now-10000};

test('accepts a well-formed review and trims it',()=>{
 assert.deepEqual(parseReviewBody({...base,author:'  Nusrat Jahan '},now),{author:'Nusrat Jahan',relationship:'Mother',studentContext:'Class 9',rating:5,title:'Patient teaching',body:'My daughter finally enjoys algebra and weekly tests.',contact:'01700000000'});
});
test('bots: filled honeypot or a form sent too fast',()=>{
 assert.equal(parseReviewBody({...base,website:'http://spam'},now),'BOT');
 assert.equal(parseReviewBody({...base,startedAt:now-1000},now),'BOT');
 assert.equal(parseReviewBody({...base,startedAt:undefined},now),'BOT');
});
test('rejects unknown keys, bad relation, rating, short body, links and bad phone',()=>{
 for(const bad of [{...base,extra:1},{...base,relationship:'Uncle'},{...base,rating:6},{...base,rating:4.5},{...base,body:'too short'},{...base,body:'Great teacher, see https://spam.example for more'},
  {...base,title:'www.spam.test'},{...base,contact:'call me'},{...base,author:'A'},{...base,author:'Bad\u0007name'}])assert.equal(parseReviewBody(bad,now),null);
 assert.equal(parseReviewBody(null,now),null);assert.equal(parseReviewBody([],now),null);
});
