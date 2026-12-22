import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

// npm test runs plain Node, so the TypeScript module is compiled here and its two imports are pointed at real URLs.
const compile=path=>ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const dataUrl=code=>`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const sheetLayout=dataUrl(compile('../src/lib/omr/sheet-layout.ts'));
const {studentLoginSchema}=await import(dataUrl(compile('../src/lib/practice/self-exam.ts')
 .replace(/from\s*["']zod["']/,()=>`from ${JSON.stringify(import.meta.resolve('zod'))}`)
 .replace(/from\s*["']@\/lib\/omr\/sheet-layout["']/,()=>`from ${JSON.stringify(sheetLayout)}`)));

const parse=body=>studentLoginSchema.safeParse({password:'secret',deviceName:'Phone',...body});
const accepts=(body,login)=>{const r=parse(body);assert.ok(r.success,JSON.stringify(body));assert.deepEqual(r.data,{login,password:'secret',deviceName:'Phone'});};
const rejects=body=>assert.equal(parse(body).success,false,JSON.stringify(body));

test('student app login takes a Student ID or an email as "login"',()=>{
 accepts({login:'1001'},'1001');
 accepts({login:'1234567890'},'1234567890');
 accepts({login:'a@b.com'},'a@b.com');
 accepts({login:'  A@B.com '},'a@b.com');
});

test('older app builds may still send either one as "email"',()=>{
 accepts({email:'1001'},'1001');
 accepts({email:'a@b.com'},'a@b.com');
});

test('"login" is used when both are sent',()=>{
 accepts({login:'a@b.com',email:'a@b.com'},'a@b.com');
 accepts({login:'1001',email:'a@b.com'},'1001');
 rejects({login:'0123',email:'a@b.com'});
});

test('a missing or malformed login is refused',()=>{
 rejects({});
 for(const login of ['','0123','123','1234567','not an email',1001,`${'a'.repeat(200)}@b.com`]){rejects({login});rejects({email:login});}
 rejects({login:'1001',password:''});
 for(const body of [null,'1001',undefined])assert.equal(studentLoginSchema.safeParse(body).success,false);
});
