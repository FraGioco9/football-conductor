import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {parseSupportMime} from '../src/support-mime.ts';
import {SUPPORT_ADDRESS,SUPPORT_LIMITS as L} from '../src/support-mail-policy.ts';

const sender='Person@example.invalid';
const prefix='From: Person <'+sender+'>\r\nSubject: Help\r\n';
const encode=(value:string)=>new TextEncoder().encode(value);
const parse=(value:string)=>parseSupportMime(encode(value),sender,SUPPORT_ADDRESS);
const multi=(parts:string[],boundary='boundary123',kind='mixed')=>
 'Content-Type: multipart/'+kind+'; boundary="'+boundary+'"\r\n\r\n'+parts.map(p=>'--'+boundary+'\r\n'+p+'\r\n').join('')+'--'+boundary+'--\r\n';
const plain=(text:string)=>'Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n'+text;
const html=(text:string)=>'Content-Type: text/html; charset=utf-8\r\n\r\n'+text;
const attachment='Content-Type: application/pdf; name="file.pdf"\r\nContent-Disposition: attachment; filename="file.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\nYWJj';
describe('bounded Support MIME text parser (#1021)',()=>{
 it('decodes plain UTF-8, folded headers, encoded subject and safe thread references',()=>{
  const result=parse('From: Person <'+sender+'>\r\nSubject: =?UTF-8?B?Q2Fmw6k=?=\r\n\t=?UTF-8?Q?_help?=\r\nMessage-ID: <a@example.invalid>\r\nIn-Reply-To: <b@example.invalid>\r\nReferences: <c@example.invalid>\r\n'+plain('Café'));
  assert.equal(result.parsed.subject,'Café help');
  assert.equal(result.parsed.body,'Café');
  assert.equal(result.externalMessageId,'<a@example.invalid>');
  assert.deepEqual(result.references,['<b@example.invalid>','<c@example.invalid>']);
 });
 it('decodes quoted-printable and base64 without retaining attachment content',()=>{
  const result=parse(prefix+multi(['Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nCaf=C3=A9=\r\n help',attachment]));
  assert.equal(result.parsed.body,'Café help');assert.deepEqual(result.parsed.attachmentSizes,[3]);
  assert.equal(JSON.stringify(result).includes('YWJj'),false);
  assert.equal(parse(prefix+'Content-Transfer-Encoding: base64\r\n\r\naGVsbG8=').parsed.body,'hello');
 });
 it('prefers plain alternatives and extracts inert HTML text when needed',()=>{
  assert.equal(parse(prefix+multi([html('<p>HTML</p>'),plain('Plain')],'alt','alternative')).parsed.body,'Plain');
  const body=parse(prefix+html('<html><head><title>hidden</title></head><body><p>Hello &amp; welcome</p><script>window.alert(1)</script><style>.secret{color:red}</style><img src="https://example.invalid/x"><p>Thanks</p></body></html>')).parsed.body!;
  assert.match(body,/Hello & welcome/);assert.match(body,/Thanks/);
  for(const s of ['window.alert','secret','https://','<img','hidden'])assert.equal(body.includes(s),false);
  assert.equal(parse(prefix+html('<p>&lt;script&gt;</p>')).parsed.body,'<script>'); // literal text, never HTML rendering
 });
 it('rejects sender ambiguity and wrong envelope without trusting Reply-To',()=>{
  for(const header of ['From: Other <other@example.invalid>\r\n','From: '+sender+'\r\nFrom: other@example.invalid\r\n','From: '+sender+', other@example.invalid\r\n','From: '+sender+'\r\nReply-To: other@example.invalid\r\n']){
   assert.throws(()=>parse(header+'\r\nHello'),/support_/);
  }
  assert.throws(()=>parseSupportMime(encode(prefix+'\r\nHello'),sender,'notifications@footballconductor.com'),/support_invalid_envelope/);
  assert.throws(()=>parseSupportMime(encode(prefix+'\r\nHello'),'',SUPPORT_ADDRESS),/support_invalid_envelope/);
 });
 it('rejects missing body, malformed boundaries, unsupported encodings and nested message attachments',()=>{
  for(const input of [prefix+'\r\n',prefix+'Content-Type: multipart/mixed; boundary=x\r\n\r\n--x\r\n\r\nHello',prefix+'Content-Transfer-Encoding: gzip\r\n\r\nabc',prefix+'Content-Transfer-Encoding: base64\r\n\r\nabc=',prefix+multi([plain('Hi'),'Content-Type: message/rfc822\r\n\r\nFrom: x@example.invalid\r\n\r\nhello']),prefix+multi([attachment]),prefix+html('<p>Unclosed <script>hidden')]){
   // abc= is valid base64; decoded bytes fail the default ASCII charset.
   assert.throws(()=>parse(input),/support_/);
  }
 });
 it('enforces header, entity, nesting, attachment count and decoded body budgets',()=>{
  assert.throws(()=>parse(prefix+'X-Test: '+'a'.repeat(L.headerBytes)+'\r\n\r\nHello'),/support_mime_limit/);
  assert.throws(()=>parse(prefix+multi([plain('Hi'),...Array(6).fill(attachment)])),/support_mime_limit/);
  assert.throws(()=>parse(prefix+multi(Array(50).fill(plain('a')))),/support_mime_limit/);
  let nested=plain('Hi');for(let i=0;i<L.depth;i++)nested=multi([nested],'b'+i);
  assert.throws(()=>parse(prefix+nested),/support_mime_limit/);
  assert.throws(()=>parse(prefix+plain('a'.repeat(L.bodyBytes+1))),/support_body_limit/);
  assert.throws(()=>parse(prefix+multi([plain('a'.repeat(L.alternativesBytes)),plain('b')],'alt','alternative')),/support_mime_limit/);
  assert.throws(()=>parse(prefix+multi([plain('Hi'),'Content-Type: application/octet-stream\r\nContent-Transfer-Encoding: base64\r\n\r\n'+'AAAA'.repeat(Math.floor(L.attachmentBytes/3)+1)])),/support_mime_limit/);
 });
 it('does not thread invalid references or expose unparsed external IDs',()=>{
  const result=parse(prefix+'Message-ID: invalid\r\nReferences: <valid@example.invalid> bad\r\n\r\nHello');
  assert.equal(result.externalMessageId,null);assert.deepEqual(result.references,[]);
 });
});
