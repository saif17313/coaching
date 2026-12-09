import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMath,mathError,mathToText,MATH_LIMITS} from '../src/shared/math.mjs';
import {mathHtml,docHtml} from '../src/shared/math-html.mjs';
import {docFromText,docProblems,questionIssues,emptyQuestion,isDocEmpty,normalizeDoc} from '../src/shared/rich-text.mjs';

test('math subset parses fractions, roots, scripts, delimiters and symbols',()=>{
 for(const src of [String.raw`\frac{1}{2}+x^{2}`,String.raw`\sqrt[3]{x^{2}}`,String.raw`\sum_{i=1}^{n} i`,String.raw`\left( \frac{a}{b} \right)^{2}`,String.raw`\vec{F}=m\vec{a}`,
  String.raw`\alpha+\beta\le 90\degree`,String.raw`2.5\times 10^{-3}`,String.raw`\lim_{x\to 0}\frac{\sin x}{x}`,'১২ + ৩','H_{2}O'])assert.equal(mathError(src),null,src);
 assert.equal(mathToText(parseMath(String.raw`\frac{1}{2}`)),'(1)/(2)');
});

test('unknown commands, unclosed groups and oversized input are rejected',()=>{
 assert.match(mathError(String.raw`\input{secret}`),/MATH_UNKNOWN_COMMAND/);
 assert.equal(mathError(String.raw`\frac{1}{2`),'MATH_UNCLOSED');
 assert.equal(mathError('x'.repeat(MATH_LIMITS.maxLength+1)),'MATH_TOO_LONG');
 assert.equal(mathError('{'.repeat(20)+'x'+'}'.repeat(20)),'MATH_TOO_DEEP');
 assert.equal(mathError(String.raw`\frac{1}`),'MATH_MISSING_ARGUMENT');
});

test('HTML output escapes everything; scripts or tags cannot be injected through text or math',()=>{
 const html=docHtml({v:1,blocks:[{t:'p',c:[{t:'text',v:'<img src=x onerror=alert(1)>',m:['b']},{t:'math',v:'x<y'}]}]});
 assert.ok(!html.includes('<img'));assert.ok(html.includes('&lt;img'));
 assert.ok(mathHtml(String.raw`\text{<script>}`).includes('&lt;script&gt;'));
});

test('rich documents validate like the database schema',()=>{
 assert.deepEqual(docProblems({v:1,blocks:[{t:'p',c:[{t:'text',v:'ok',m:['b','h']}]}]}),[]);
 assert.ok(docProblems({v:1,blocks:[{t:'p',c:[{t:'html',v:'<b>'}]}]}).includes('DOC_INVALID'));
 assert.ok(docProblems({v:2,blocks:[]}).includes('DOC_INVALID'));
 assert.ok(docProblems({v:1,blocks:[{t:'p',c:[{t:'math',v:String.raw`\bad`}]}]})[0].startsWith('MATH_UNKNOWN_COMMAND'));
});

test('plain/OCR text becomes a document; $..$ becomes math only when valid',()=>{
 const d=docFromText('মান কত? $\\frac{1}{2}$ এবং $not \\valid$');
 const c=d.blocks[0].c;assert.equal(c.filter(n=>n.t==='math').length,1);assert.ok(c.some(n=>n.t==='text'&&n.v.includes('$not')));
 assert.equal(isDocEmpty(normalizeDoc({v:1,blocks:[{t:'p',c:[{t:'text',v:'  '}]}]})),true);
});

test('question readiness: four non-empty distinct options and a chosen answer',()=>{
 const q=emptyQuestion();assert.deepEqual(questionIssues(q).sort(),['ANSWER_UNSET','OPTION_EMPTY','STEM_EMPTY'].sort());
 q.stem=docFromText('2+2?');q.options=q.options.map((o,i)=>({...o,body:docFromText(String(i+3))}));q.answer='b';
 assert.deepEqual(questionIssues(q),[]);
 q.options[1].body=docFromText('3');assert.ok(questionIssues(q).includes('OPTION_DUPLICATE'));
});
