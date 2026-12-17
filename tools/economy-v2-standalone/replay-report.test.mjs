import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeReplayJson,makeReplayReport} from './replay-report.mjs';
import {makeReplayFixture} from './replay-fixture.mjs';
import {digest} from './genesis.mjs';

test('offline replay preserves large integer amounts and rejects ambiguous envelopes',()=>{
 const parsed=decodeReplayJson('{"amount":{"$cc":"9007199254740993"}}');
 assert.equal(parsed.amount,9007199254740993n);
 assert.throws(()=>decodeReplayJson('{"$cc":"-0"}'),/canonico/);
 assert.throws(()=>decodeReplayJson('{"$cc":"42","other":true}'),/canonico/);
 assert.throws(()=>decodeReplayJson('{"__proto__":{}}'),/riservata/);
});

test('offline replay rejects a mismatched revision before opening genesis',async()=>{
 const input={schema:'ecov2-offline-replay-v1',scope:'synthetic-CC-only',revision:'old'};
 await assert.rejects(makeReplayReport(input,'expected'),/revisione/);
});

test('offline replay applies a participation receipt and rejects rehashed changes to opening authority',async()=>{
 const revision='fixture-revision',C=globalThis.ECOV2,E=globalThis.ECOV2_EXT;
 const {body,sealed,input}=await makeReplayFixture(revision);
 const report=await makeReplayReport(decodeReplayJson(E.serialize(input)),revision);
 assert.equal(report.status,'MATCH');
 assert.equal(report.receipts,1);
 assert.equal(report.certification,'NOT_CERTIFIED');
 assert.equal(report.fixtureKind,'ledger-only');
 const {reportDigest,...result}=report;
 assert.equal(reportDigest,await digest(result));

 async function rejects(change,diagnostic){
  const modified=structuredClone(body);
  change(modified);
  await assert.rejects(async()=>makeReplayReport({...input,genesis:await sealed(modified)},revision),diagnostic);
 }
 await rejects(body=>body.clubs[0].country='XX',/club authority/);
 await rejects(body=>body.slots[0].role='invalid',/slot authority/);
 await rejects(body=>body.players[0].registered=false,/registration authority/);
 await rejects(body=>body.fixtures.pop(),/sporting fixture authority/);
 await rejects(body=>body.rights[0].availableAt=C.instant(1,2),/participation authority/);
 await rejects(body=>delete body.fixtureKind,/generated population authority/);
 await rejects(body=>{body.players[0].attributes={};},/ledger-only fixture profile/);
 const advance={...input.commands[0],id:'forbidden-day',kind:'ADVANCE_DAY',at:C.instant(1,2)};
 const blocked=await makeReplayReport({...input,commands:[advance]},revision);
 assert.equal(blocked.status,'BLOCKED');assert.equal(blocked.receipts,0);assert.match(blocked.reason,/ledger-only/);
});
