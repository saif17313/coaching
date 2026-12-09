import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateSkew} from '../src/shared/deskew.mjs';

function page(deg,w=600,h=800){
 const g=new Uint8Array(w*h).fill(255),t=Math.tan(deg*Math.PI/180);
 for(let y0=60;y0<h-60;y0+=36)for(let x=40;x<w-40;x++){if((x>>3)%5===4)continue;for(let k=0;k<4;k++){const y=Math.round(y0+k-(x-w/2)*t);if(y>=0&&y<h)g[y*w+x]=20;}}
 return g;
}
test('estimates page tilt from text lines (counter-clockwise positive)',()=>{
 for(const d of [0,2.5,-3,6,-8])assert.ok(Math.abs(estimateSkew(page(d),600,800)-d)<=0.3,`expected ≈${d}, got ${estimateSkew(page(d),600,800)}`);
});
test('blank or tiny images return 0',()=>{
 assert.equal(estimateSkew(new Uint8Array(100*100).fill(255),100,100),0);
 assert.equal(estimateSkew(new Uint8Array(4),2,2),0);
});
