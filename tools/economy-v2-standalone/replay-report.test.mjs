import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeReplayJson,makeReplayReport} from './replay-report.mjs';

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
 const {auditGenesisFinance,bootstrapClubs,digest,openingSport}=await import('./genesis.mjs');
 const {openGenesis,dispatchSynthetic}=await import('./runtime.mjs');
 const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT;
 const scope='synthetic-CC-only',seed=52841542,revision='fixture-revision';
 const generation='ECOV2-CC-SYN-v1:'+seed,clubs=bootstrapClubs();
 const plan=await E.planSlots(seed,clubs);
 // Ledger-only profiles exercise replay at canonical S0 cardinality. Player
 // generation and progression are outside this fixture.
 const players=plan.slots.map((slot,i)=>({
  id:'synthetic:'+generation+':'+(i+1),numericId:i+1,scope,owner:slot.club,sportingClub:slot.club,
  primaryRole:slot.role,originTier:slot.tier,age:slot.age,active:true,registered:i===0,available:true,
  loan:null,contract:{annual:55000n,startSeason:1,startDay:1,endSeason:slot.term,term:slot.term},
 }));
 const slots=plan.slots.map((slot,i)=>({
  id:slot.id,club:slot.club,role:slot.role,age:slot.age,plannedTier:slot.tier,originTier:slot.tier,
  source:'new',playerId:players[i].id,term:slot.term,annual:55000n,
 }));
 const rights=clubs.filter(club=>club.active).map(club=>({
  id:'S1:participation:'+club.id,club:club.id,season:1,kind:'participation',
  amount:club.division===1?7500000n:1500000n,irrevocable:true,credited:false,
 }));
 const body={
  scope,version:C.config.version,status:'SYNTHETIC_ADMISSION_ARITHMETIC_OK',seed,generation,
  clubs,players,slots,rights,...await openingSport(seed),sourcePins:C.config.pins,
  admission:auditGenesisFinance({clubs,players,rights}),
  registrationDigest:await digest({scope,slotIds:[slots[0].id]}),
 };
 const sealed=async body=>({...body,manifestDigest:await digest(body)});
 const genesis=await sealed(body);
 const initial=await openGenesis(genesis);
 const right=rights.find(right=>right.amount===7500000n);
 const command={scope,seed,id:'participation-fixture',actor:'SYSTEM',kind:'CREDIT_RIGHT',
  right:right.id,at:C.instant(1,1),order:1,expectedRevision:0};
 const applied=await dispatchSynthetic(initial,command);
 assert.equal(applied.status,'APPLIED');
 const cash=state=>state.clubs.find(club=>club.id===right.club).cash;
 assert.equal(cash(applied.state)-cash(initial),7500000n);
 const input={schema:'ecov2-offline-replay-v1',scope,revision,genesis,
  commands:[command,command],expectedDigest:await digest(applied.state)};
 const report=await makeReplayReport(decodeReplayJson(E.serialize(input)),revision);
 assert.equal(report.status,'MATCH');
 assert.equal(report.receipts,1);
 assert.equal(report.certification,'NOT_CERTIFIED');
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
});
