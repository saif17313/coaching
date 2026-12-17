import test from 'node:test';
import assert from 'node:assert/strict';
import {tabTitle} from '../src/shared/brand-title.mjs';
// The layout template adds " | Basic Math" once (live site showed "Courses | Basic Math | Basic Math", 2026-12-17).
test('tab titles never repeat the brand',()=>{
 assert.equal(tabTitle('Courses | Basic Math'),'Courses');
 assert.equal(tabTitle('About | Musa Sir'),'About');
 assert.equal(tabTitle('News & Events'),'News & Events');
 assert.deepEqual(tabTitle('Basic Math'),{absolute:'Basic Math'});
 assert.deepEqual(tabTitle(''),{absolute:'Basic Math'});
});
