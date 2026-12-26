import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {settingsPlan} from '../../src/components/portal/settings-plan';
import {ADMIN_ONLY_TEACHER_PAGES,teacherGroupsFor} from '../../src/components/portal/portal-nav-groups';

test('admin: three plain cards, technical ones under উন্নত', ()=>{
 const plan=settingsPlan(false);
 assert.deepEqual(plan.filter(c=>!c.advanced).map(c=>c.id),['me','staff','sms']);
 assert.deepEqual(plan.filter(c=>c.advanced).map(c=>c.id),['scanner','features','demo','audit']);
});

test('staff: only their own profile and the scanner phone, nothing under উন্নত', ()=>{
 const plan=settingsPlan(true);
 assert.deepEqual(plan.map(c=>c.id),['me','scanner']);
 assert.ok(plan.every(c=>!c.advanced));
});

test('every old settings part still has a place (nothing removed)', ()=>{
 const client=readFileSync('src/components/portal/PortalClient.tsx','utf8');
 for(const part of ['<TeacherAccountSettings','<StaffAccounts/>','<SmsSettings/>','<ScannerPhoneSettings/>','<FeatureSettings/>','<DemoDataPanel/>'])assert.ok(client.includes(part),part);
});

test('audit stays admin-only and moves under আরও in the menu', ()=>{
 assert.ok(ADMIN_ONLY_TEACHER_PAGES.includes('audit'));
 const admin=teacherGroupsFor('admin').find(g=>g.id==='admin')!;
 assert.equal(admin.items.find(i=>i.id==='audit')?.more,true);
 assert.equal(teacherGroupsFor('staff').find(g=>g.id==='admin')?.items.some(i=>i.id==='audit')??false,false);
});
