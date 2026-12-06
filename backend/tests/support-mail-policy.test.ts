import {describe,it} from 'node:test';
import assert from 'node:assert/strict';
import {SUPPORT_ADDRESS,SUPPORT_LIMITS,canonicalSupportAddress,supportReceiptFingerprint,projectSupportText,validSupportMessageId,resolveSupportThread,prepareSupportReply} from '../src/support-mail-policy.ts';
import type {SupportThreadCandidate} from '../src/support-mail-policy.ts';

describe('Support text-only source policy (#1021, no real mail)',()=>{
 const correspondent='Person+tag@example.invalid';
 const body={rawBytes:400,headerBytes:100,alternativesBytes:100,entities:2,depth:2,attachmentSizes:[20],subject:'Help',body:'Hello'};
 it('normalizes domain only; rejects malformed or ambiguous address syntax',()=>{
  assert.equal(canonicalSupportAddress('Person+tag@EXAMPLE.INVALID'),correspondent);
  for(const s of [' Person@example.invalid','A..B@example.invalid','a@-example.invalid','a@example..invalid','a@example.invalid\n','a@example.invalid,other@example.invalid','a@127.0.0.1','"Person"@example.invalid','a@é.invalid'])assert.equal(canonicalSupportAddress(s),null);
 });
 it('deduplicates exact observed bytes, preserving local-part case and environment isolation',async()=>{
  const raw=new TextEncoder().encode('Subject: Help\r\n\r\nHello');
  const hash=await supportReceiptFingerprint('preview',raw,correspondent,SUPPORT_ADDRESS);
  assert.match(hash,/^[a-f0-9]{64}$/);
  assert.equal(await supportReceiptFingerprint('preview',raw,'Person+tag@EXAMPLE.INVALID',SUPPORT_ADDRESS),hash);
  for(const other of [
   await supportReceiptFingerprint('production',raw,correspondent,SUPPORT_ADDRESS),
   await supportReceiptFingerprint('preview',raw,correspondent.toLowerCase(),SUPPORT_ADDRESS),
   await supportReceiptFingerprint('preview',new TextEncoder().encode('Subject: Help\r\n\r\nHello!'),correspondent,SUPPORT_ADDRESS)
  ])assert.notEqual(other,hash);
  await assert.rejects(supportReceiptFingerprint('preview',raw,correspondent,'notifications@footballconductor.com'),/support_invalid_envelope/);
  await assert.rejects(supportReceiptFingerprint('preview',new Uint8Array(),correspondent,SUPPORT_ADDRESS),/support_raw_limit/);
  await assert.rejects(supportReceiptFingerprint('preview',new Uint8Array(SUPPORT_LIMITS.rawBytes+1),correspondent,SUPPORT_ADDRESS),/support_raw_limit/);
 });
 it('projects only text and explicit omission count',()=>{
  assert.deepEqual(projectSupportText(body),{subject:'Help',body:'Hello',omittedAttachmentCount:1});
  assert.equal(projectSupportText({...body,attachmentSizes:[]}).omittedAttachmentCount,0);
 });
 it('enforces MIME ceilings even for discarded attachments',()=>{
  for(const patch of [{rawBytes:SUPPORT_LIMITS.rawBytes+1},{headerBytes:SUPPORT_LIMITS.headerBytes+1},{alternativesBytes:SUPPORT_LIMITS.alternativesBytes+1},{entities:51},{depth:9},{attachmentSizes:[1,1,1,1,1,1]},{attachmentSizes:[SUPPORT_LIMITS.attachmentBytes+1]},{attachmentSizes:[5*1024*1024,4*1024*1024]},{attachmentSizes:[-1]}]){
   assert.throws(()=>projectSupportText({...body,...patch}),/support_mime_limit/);
  }
  assert.throws(()=>projectSupportText({...body,body:'é'.repeat(SUPPORT_LIMITS.bodyBytes/2+1)}),/support_body_limit/);
  assert.throws(()=>projectSupportText({...body,body:null}),/support_body_unavailable/);
  assert.throws(()=>projectSupportText({...body,body:'\x00'}),/support_body_unavailable/);
  assert.throws(()=>projectSupportText({...body,subject:'Help\r\nBcc: other@example.invalid'}),/support_invalid_subject/);
 });
 it('threads only unambiguous valid reference matches for eligible same-correspondent messages',()=>{
  const ref='<a@example.invalid>';
  const c:SupportThreadCandidate={conversationId:'c1',environment:'preview',correspondent,externalMessageId:ref,eligible:true};
  assert.equal(resolveSupportThread('preview',correspondent,[ref],[c]),'c1');
  for(const candidate of [{...c,conversationId:'c2'},{...c,eligible:false},{...c,correspondent:'Other@example.invalid'}]){
   assert.equal(resolveSupportThread('preview',correspondent,[ref],[c,candidate]),null);
  }
  assert.equal(resolveSupportThread('production',correspondent,[ref],[c]),null);
  assert.equal(resolveSupportThread('preview',correspondent,['bad'],[c]),null);
  assert.equal(resolveSupportThread('preview',correspondent,[],[c]),null);
  assert.equal(validSupportMessageId('<a@example.invalid>\r\nBcc: other@example.invalid'),false);
 });
 it('builds a fixed-sender plain text reply only with separately verified recipient',()=>{
  const input={correspondent,verifiedRecipient:correspondent,subject:'Help',body:'Thank you',parentMessageId:'<a@example.invalid>'};
  assert.deepEqual(prepareSupportReply(input),{from:SUPPORT_ADDRESS,to:correspondent,subject:'Re: Help',text:'Thank you',inReplyTo:'<a@example.invalid>'});
  assert.equal(prepareSupportReply({...input,subject:'Re: Help'}).subject,'Re: Help');
  for(const patch of [{verifiedRecipient:null},{verifiedRecipient:'other@example.invalid'},{verifiedRecipient:correspondent.toLowerCase()}]){
   assert.throws(()=>prepareSupportReply({...input,...patch}),/support_reply_recipient_unverified/);
  }
  assert.throws(()=>prepareSupportReply({...input,subject:'Help\r\nBcc: other@example.invalid'}),/support_invalid_subject/);
  assert.throws(()=>prepareSupportReply({...input,body:' '}),/support_invalid_reply/);
  assert.throws(()=>prepareSupportReply({...input,parentMessageId:'unsafe'}),/support_invalid_parent/);
 });
});
