import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WEBSITE_TASKS,staffWebsiteTargets,FULL_EDITOR_TARGET} from '../../src/components/portal/website-tasks';

test('website: the four jobs from the brief, in this order', ()=>{
 assert.deepEqual(WEBSITE_TASKS.map(t=>t.title),['ছবি দিন','নোটিশ দিন','ফল দেখান','রিভিউ অনুমোদন']);
});

test('each job is a short form; the full editor is under উন্নত and only for the admin', ()=>{
 const src=readFileSync('src/components/portal/WebsiteSimple.tsx','utf8');
 for(const form of ['<PhotoForm','<NewsForm','<StudentForm','<ReviewInbox','<ReviewForm'])assert.ok(src.includes(form),form);
 assert.match(src,/\{admin&&<details className="web-more"><summary>উন্নত/);
 assert.match(src,/onOpenEditor\(FULL_EDITOR_TARGET\)/);assert.equal(FULL_EDITOR_TARGET,'website-overview-all-published-pages');
 assert.equal(staffWebsiteTargets.size,0,'staff never open the full editor');
 const client=readFileSync('src/components/portal/PortalClient.tsx','utf8');
 assert.match(client,/<WebsiteSimple admin=\{!isStaff\}/);
 assert.match(client,/if\(isStaff&&!staffWebsiteTargets\.has\(id\)\)\{changeTab\('website'\);return;\}/);
 assert.match(client,/\(isStaff\|\|cmsSimple\?\[\]:WEBSITE_MENU\)/,'the long page tree shows only in the admin full editor');
});

test('photo album form adds to the gallery albums and the forms speak Bangla', ()=>{
 const q=readFileSync('src/components/portal/WebsiteQuickContent.tsx','utf8');
 assert.match(q,/addCard\('gallery','GALLERY_ALBUMS','gallery'/);
 assert.doesNotMatch(q,/>(Approve|Reject|Hide)</);
 assert.doesNotMatch(q,/title="(Add a review|Add a top student|Add news)"/);
});

test('a Bangla photo title does not break the upload header', async ()=>{
 const {headerSafe}=await import('../../src/components/portal/website-tasks');
 assert.equal(headerSafe('Annual prize 2026'),'Annual prize 2026');
 assert.equal(headerSafe('বার্ষিক পুরস্কার'),'Website photo');
});
