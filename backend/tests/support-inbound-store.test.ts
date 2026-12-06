import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import type {Database,Statement,SqlResult} from '../src/database.ts';
import {persistSupportInbound} from '../src/support-inbound-store.ts';
import type {SupportIngestInput} from '../src/support-inbound-store.ts';
import {readSupportRaw} from '../src/support-raw-reader.ts';
import {ingestSupportText} from '../src/support-ingest.ts';
import {SUPPORT_ADDRESS,SUPPORT_LIMITS} from '../src/support-mail-policy.ts';

const schema=readFileSync(new URL('../support-migrations/0001_support_inbox.sql',import.meta.url),'utf8');
// Actual in-memory SQLite. Emulates the D1 prepare/batch interface for
// transaction tests; not a claim of Worker/D1 runtime certification.
function fixture(environment:string|null='local'){
 const sqlite=new DatabaseSync(':memory:');
 sqlite.exec('PRAGMA foreign_keys=ON;'+schema);
 if(environment)sqlite.prepare('INSERT INTO support_store_identity VALUES(1,?)').run(environment);
 function prepare(sql:string):Statement{
  let args:any[]=[];
  return {
   bind(...values:unknown[]){args=values;return this},
   async first<T>(){return (sqlite.prepare(sql).get(...args)??null) as T|null},
   async run<T>(){const result=sqlite.prepare(sql).run(...args);return {results:[] as T[],meta:{changes:Number(result.changes)}}},
   async all<T>(){return {results:sqlite.prepare(sql).all(...args) as T[],meta:{changes:0}}}
  };
 }
 const db:Database={prepare,async batch(statements:Statement[]):Promise<SqlResult[]>{
  sqlite.exec('BEGIN');
  try{const results:SqlResult[]=[];for(const s of statements)results.push(await s.run());sqlite.exec('COMMIT');return results}
  catch(error){sqlite.exec('ROLLBACK');throw error}
 }};
 return {db,sqlite,close:()=>sqlite.close()};
}
function mail(text='Hello',references:string[]=[],sender='Person@example.invalid',now=1000):SupportIngestInput{
 const raw=new TextEncoder().encode('Subject: Help\r\n\r\n'+text);
 return {environment:'local',sender,recipient:SUPPORT_ADDRESS,raw,now,disposition:'ACCEPTED',
  parsed:{rawBytes:raw.byteLength,headerBytes:15,alternativesBytes:text.length,entities:1,depth:1,attachmentSizes:[10],subject:'Help',body:text},
  externalMessageId:'<a@example.invalid>',references};
}
const count=(db:DatabaseSync,table:string)=>Number(db.prepare('SELECT COUNT(*) AS n FROM '+table).get()?.n);
const stream=(chunks:Uint8Array[])=>new ReadableStream<Uint8Array>({start(controller){for(const c of chunks)controller.enqueue(c);controller.close()}});
describe('Support-only ingress storage and raw-byte boundary (#1021)',()=>{
 it('collects actual bounded raw bytes and rejects mismatched or oversized streams',async()=>{
  assert.deepEqual(await readSupportRaw(stream([Uint8Array.of(1),Uint8Array.of(2,3)]),3),Uint8Array.of(1,2,3));
  await assert.rejects(readSupportRaw(stream([Uint8Array.of(1)]),2),/support_raw_size_mismatch/);
  await assert.rejects(readSupportRaw(stream([Uint8Array.of(1,2)]),1),/support_raw_size_mismatch/);
  await assert.rejects(readSupportRaw(stream([])),/support_raw_size_mismatch/);
  await assert.rejects(readSupportRaw(stream([new Uint8Array(SUPPORT_LIMITS.rawBytes+1)])),/support_raw_limit/);
  await assert.rejects(readSupportRaw(stream([]),SUPPORT_LIMITS.rawBytes+1),/support_raw_limit/);
 });
 it('ingests real synthetic MIME bytes through the parser and store; rejected input writes nothing',async()=>{
  const f=fixture();
  const raw=new TextEncoder().encode('From: Person@example.invalid\r\nSubject: Help\r\n\r\nHello');
  const input={environment:'local' as const,sender:'Person@example.invalid',recipient:SUPPORT_ADDRESS,now:1000,declaredSize:raw.length};
  try{
   assert.equal((await ingestSupportText(f.db,{...input,stream:stream([raw])})).disposition,'ACCEPTED');
   assert.equal((await ingestSupportText(f.db,{...input,stream:stream([raw])})).disposition,'DUPLICATE');
   await assert.rejects(ingestSupportText(f.db,{...input,sender:'Other@example.invalid',stream:stream([raw])}),/support_ambiguous_sender/);
   assert.equal(count(f.sqlite,'support_receipts'),1);
   assert.equal(count(f.sqlite,'support_inbound_messages'),1);
  }finally{f.close()}
 });
 it('persists receipt, conversation and text atomically; identical replay adds nothing',async()=>{
  const f=fixture();
  try{
   const first=await persistSupportInbound(f.db,mail());
   assert.equal(first.disposition,'ACCEPTED');
   assert.deepEqual(await persistSupportInbound(f.db,mail()),{disposition:'DUPLICATE'});
   for(const table of ['support_receipts','support_conversations','support_inbound_messages'])assert.equal(count(f.sqlite,table),1);
   const row=f.sqlite.prepare('SELECT body,omitted_attachment_count FROM support_inbound_messages').get();
   assert.equal(row?.body,'Hello');assert.equal(row?.omitted_attachment_count,1);
  }finally{f.close()}
 });
 it('uses authoritative matching, reopens eligible resolved threads and refuses expired or mismatched matches',async()=>{
  const f=fixture();
  try{
   const first=await persistSupportInbound(f.db,mail());
   assert.equal(first.disposition,'ACCEPTED');if(first.disposition!=='ACCEPTED')return;
   f.sqlite.prepare("UPDATE support_conversations SET status='RESOLVED',resolved_at=1100,expires_at=2000 WHERE id=?").run(first.conversationId);
   const second=await persistSupportInbound(f.db,mail('Follow up',['<a@example.invalid>'],'Person@example.invalid',1500));
   assert.equal(second.disposition,'ACCEPTED');if(second.disposition!=='ACCEPTED')return;
   assert.equal(second.conversationId,first.conversationId);
   assert.equal(f.sqlite.prepare('SELECT status FROM support_conversations WHERE id=?').get(first.conversationId)?.status,'OPEN');
   f.sqlite.prepare("UPDATE support_conversations SET status='RESOLVED',resolved_at=1500,expires_at=2000 WHERE id=?").run(first.conversationId);
   const third=await persistSupportInbound(f.db,mail('After expiry',['<a@example.invalid>'],'Person@example.invalid',2000));
   assert.equal(third.disposition,'ACCEPTED');if(third.disposition!=='ACCEPTED')return;
   assert.notEqual(third.conversationId,first.conversationId);
   const fourth=await persistSupportInbound(f.db,mail('Other person',['<a@example.invalid>'],'Other@example.invalid',2100));
   assert.equal(fourth.disposition,'ACCEPTED');if(fourth.disposition!=='ACCEPTED')return;
   assert.notEqual(fourth.conversationId,third.conversationId);
   assert.equal(count(f.sqlite,'support_conversations'),3);
  }finally{f.close()}
 });
 it('rolls back the receipt and conversation if message persistence fails',async()=>{
  const f=fixture();
  try{
   f.sqlite.exec("CREATE TRIGGER test_fail BEFORE INSERT ON support_inbound_messages BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;");
   await assert.rejects(persistSupportInbound(f.db,mail()),/synthetic failure/);
   for(const table of ['support_receipts','support_conversations','support_inbound_messages'])assert.equal(count(f.sqlite,table),0);
   f.sqlite.exec('DROP TRIGGER test_fail');
   assert.equal((await persistSupportInbound(f.db,mail())).disposition,'ACCEPTED');
  }finally{f.close()}
 });
 it('retains only a bounded quarantine receipt, never normal correspondence',async()=>{
  const f=fixture();
  try{
   const input:SupportIngestInput={...mail(),disposition:'QUARANTINED',reason:'BODY_UNAVAILABLE'};
   const result=await persistSupportInbound(f.db,input);
   assert.equal(result.disposition,'QUARANTINED');
   assert.deepEqual(await persistSupportInbound(f.db,input),{disposition:'DUPLICATE'});
   assert.equal(count(f.sqlite,'support_inbound_messages'),0);
   assert.equal(count(f.sqlite,'support_conversations'),0);
   const row=f.sqlite.prepare('SELECT quarantine_reason,expires_at FROM support_receipts').get();
   assert.equal(row?.quarantine_reason,'BODY_UNAVAILABLE');assert.equal(row?.expires_at,1000+30*86400);
  }finally{f.close()}
 });
 it('fails closed without an explicit matching store identity or on a wrong recipient',async()=>{
  for(const environment of [null,'preview','production']){
   const f=fixture(environment);
   try{await assert.rejects(persistSupportInbound(f.db,mail()),/support_store_unavailable/);assert.equal(count(f.sqlite,'support_receipts'),0)}
   finally{f.close()}
  }
  const f=fixture();
  try{
   await assert.rejects(persistSupportInbound(f.db,{...mail(),recipient:'notifications@footballconductor.com'}),/support_invalid_envelope/);
   assert.equal(count(f.sqlite,'support_receipts'),0);
  }finally{f.close()}
 });
});
