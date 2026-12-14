import test from 'node:test';
import assert from 'node:assert/strict';
import {cloudinaryOn,cloudinaryUrl,mediaAt} from '../src/client/public-media.ts';

const id='11111111-1111-4111-8111-111111111111';
test('without Cloudinary settings, images keep using the site\'s own resized route',()=>{
 assert.equal(cloudinaryOn,false);
 assert.equal(mediaAt(id,700),`/api/v1/public/media/${id}/w/800`);
});
test('Cloudinary fetch URL: CDN resize of the already-public 1920px image',()=>{
 assert.equal(cloudinaryUrl(id,700,{cloud:'basicmath',site:'https://educentre-iota.vercel.app'}),
  `https://res.cloudinary.com/basicmath/image/fetch/f_auto,q_auto,c_limit,w_800/https://educentre-iota.vercel.app/api/v1/public/media/${id}/w/1920`);
});
