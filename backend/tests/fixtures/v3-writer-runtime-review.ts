import {expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../../src/database.ts';
import {loadApprovedSnapshot} from '../../src/approved-season-one.ts';
import {prepareOrderedRenewalReceipt as prepare,readOrderedRenewalReceipt as read,type RenewalReceiptV3} from '../../src/ordered-renewal-receipt.ts';
import {prepareOrderedOperationPrefix as prefix} from '../../src/ordered-operation-prefix.ts';
import {prepareOrderedPlayerHistory as history} from '../../src/ordered-player-history.ts';
import {v3WriterReview,boundedMixedWriterReview,boundedMixedMandateTransferReview,boundedMixedFreeAgentReview,boundedMixedReleaseReview,boundedMixedClubTransferReview,boundedMixedPrecontractReview,boundedMixedPrecontractDissolutionReview,boundedMixedEffectiveRenewalReleaseReview,boundedMixedIntegratedRenewalReleaseReview,boundedMixedIntegratedRenewalTransferReview,boundedMixedCanceledRenewalReleaseReview,boundedMixedCanceledRenewalTransferReview,boundedMixedCanceledRenewalResignReview,boundedMixedEffectiveRenewalResignReview} from './v3-writer-review.ts';
import {canonicalHash} from '../../src/catalogue-snapshot.ts';
import {prepareOrderedStructuralWriteCandidate as prepareV2,prepareOrderedV2ReceiptEvidence as verifyV2} from '../../src/ordered-contract-fact-plan.ts';
import {readOrderedContractEvidence as readV2} from '../../src/ordered-contract-evidence.ts';

// Keep the V3-only negative control and separately exercise one canonical
// V2 mandate acquisition followed by V3 term facts in the same generation.
// Mixed mode additionally exercises the bounded two-version dispatch after
// the historical seed. This is not a full ordinary writer cutover.
export async function runV3WriterReview(mixed:boolean,transfer=false,freeAgent=false,release=false,clubTransfer=false,precontract=false,dissolution=false,humanPrecontract=false,renewalRelease=false,integratedRelease=false,renewalTransfer=false,pendingRenewal=false,canceledRelease=false,canceledTransfer=false,canceledResign=false,effectiveResign=false){
 if(effectiveResign&&(!integratedRelease||renewalTransfer||pendingRenewal))throw Error('effective re-sign requires integrated release fixture');
 if(canceledResign&&(!canceledRelease||canceledTransfer))throw Error('re-sign requires original release fixture');
 if(canceledTransfer&&!canceledRelease)throw Error('canceled transfer requires canceled release fixture');
 if(canceledRelease&&!pendingRenewal)throw Error('canceled release requires pending renewal fixture');
 if(pendingRenewal&&!renewalTransfer)throw Error('pending renewal review requires integrated transfer fixture');
 if(renewalTransfer&&!integratedRelease)throw Error('renewed transfer requires integrated fixture');
 if(integratedRelease&&!renewalRelease)throw Error('integrated release requires renewed-term fixture');
 if(renewalRelease&&!humanPrecontract)throw Error('effective renewal release requires mixed lifecycle fixture');
 if(humanPrecontract&&!dissolution)throw Error('human precontract requires dissolution fixture');
 if(dissolution&&!precontract)throw Error('dissolution requires precontract fixture');
 if(precontract&&!clubTransfer)throw Error('precontract requires club-transfer fixture');
 if(clubTransfer&&!release)throw Error('club transfer requires release fixture');
 if(release&&!freeAgent)throw Error('release requires first-signing fixture');
 if(freeAgent&&!transfer)throw Error('free agent requires transfer fixture');
 if(transfer&&!mixed)throw Error('transfer requires mixed fixture');
 const offset=mixed?1:0;
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],bindings.TEST_MIGRATIONS);
 const gen=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
 const batch=crypto.randomUUID(),agent=crypto.randomUUID(),now=1800000000,h='a'.repeat(64);
 const run=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args).run();
 const rows=async(sql:string,...args:unknown[])=>(await db.prepare(sql).bind(...args).all()).results;
 await run("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',?,'fixture','committed',?,?,?)",batch,gen,humanPrecontract?8:precontract?7:clubTransfer?5:release?4:freeAgent?3:mixed?2:1,now,now+3600,now);
 await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(1,?,?,0,?,?)',batch,gen,JSON.stringify({id:1,age:22,retirement_age:40,career_status:'active'}),now);
 if(mixed)await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(2,?,?,0,?,?)',batch,gen,JSON.stringify({id:2,age:22,retirement_age:40,career_status:'active'}),now);
 if(freeAgent)await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(3,?,?,0,?,?)',batch,gen,JSON.stringify({id:3,age:22,retirement_age:40,career_status:'active'}),now);
 await run("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(1,?,'IT-1',?,0,1,56,125,40,100,200,'contract-draft-v1',125,'review-v3-baseline')",gen,now*1000);
 await run("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",agent,agent+'@example.invalid','fixture',now,now,now);
 if(release){
  await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(4,?,?,0,?,?)',batch,gen,JSON.stringify({id:4,age:22,retirement_age:40,career_status:'active'}),now);
  await run("INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(1000,4,?,'IT-1',?,0,1,56,125,40,100,200,'contract-draft-v1',125,'review-release-baseline')",gen,now*1000);
 }
 if(clubTransfer){
  await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(5,?,?,0,?,?)',batch,gen,JSON.stringify({id:5,age:22,retirement_age:40,career_status:'active'}),now);
  await run("INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(1001,5,?,'IT-1',?,0,1,56,125,40,100,200,'contract-draft-v1',125,'review-transfer-baseline')",gen,now*1000);
 }
 if(precontract){
  for(const [id,duration] of (humanPrecontract?[[6,1],[7,2],[8,1]]:[[6,1],[7,2]])){
   await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,?)',id,batch,gen,JSON.stringify({id,age:22,retirement_age:40,career_status:'active'}),now);
   await run("INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(?,?,?,'IT-1',?,0,?,?,125,40,100,200,'contract-draft-v1',125,?)",1000+id,id,gen,now*1000,duration,duration*56,'review-precontract-baseline-'+id);
  }
 }
 if(!mixed)await run("INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(1,?,?,0,?,'review-v3-mandate')",gen,agent,now*1000);
 const old=(await db.prepare('SELECT id FROM player_signed_contracts WHERE player_id=1').first<{id:number}>())!.id;
 // Fresh isolated database: the first mandate will be created by the V2
 // receipt-owned seed below. Assert the real allocated identity before use.
 const mandate=mixed?1:(await db.prepare('SELECT id FROM player_agent_mandates WHERE player_id=1').first<{id:number}>())!.id;
 const snapshot=await loadApprovedSnapshot();
 await run('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)',gen,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now);
 await run("UPDATE world_state SET season_number=1,day=0,phase='preparing',revision=1 WHERE id=1");
 await run("UPDATE world_state SET day=1,phase='active',revision=2 WHERE id=1");
 const receipt=(sequence:number,kind:'renewal'|'renewal_cancel',successor:number,renewalSequence=1):RenewalReceiptV3=>{
  const order=sequence+offset,renewalOrder=renewalSequence+offset;return {
  schema:'contract-renewal-facts-v3',operationOrder:order,observedTick:0,worldRevision:2,recordedAtMs:now*1000+order,successorContractId:successor,
  request:{generation:gen,playerId:1,clubKey:'IT-1',operationKey:'v3-review-'+order,consentDigest:h,oldContractId:old,
   ...(kind==='renewal'?{kind,terms:{durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',signedMandateId:mandate}}:{kind,renewalOrder,successorContractId:successor})}
 }};
 const write=async(input:RenewalReceiptV3,mode='')=>{
  const e=await prepare(db,input),p=e.receipt,q=p.request;
  return {e,insert:db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,p.operationOrder,q.operationKey,e.requestHash,p.observedTick,p.worldRevision,p.recordedAtMs,q.kind,e.resultJson,e.resultDigest)};
 };
 const first=receipt(1,'renewal',old+1);
 const original=await rows('SELECT * FROM player_signed_contracts WHERE player_id=1');
 const tables=['player_signed_contracts','player_agent_mandates','player_contract_clock_operations','pc_contract_term_events','pc_clock_fact_obligations','pc_clock_fact_completions','player_contract_clock_renewal_overrides','economic_transactions','world_state'];
 const facts=()=>Promise.all(tables.map(t=>rows('SELECT * FROM '+t+' ORDER BY 1')));
 const reject=async(action:()=>Promise<unknown>)=>{const before=await facts();await expect(action()).rejects.toThrow();expect(await facts()).toEqual(before)};
 const a=await write(first);
 await expect(db.batch([a.insert])).rejects.toThrow('contract clock HOLD');
 // Synthetic epoch/seal, not an actual opening-world certification.
 await db.batch(['player_contract_clock_epochs_hold_insert','player_contract_day_cutoffs_hold_insert'].map(n=>db.prepare('DROP TRIGGER '+n)));
 await run("INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,?,'contract-clock-v2')",gen,h,now*1000);
 await run("INSERT INTO player_contract_day_cutoffs VALUES(?,0,0,2,?,'contract-clock-v2')",gen,now*1000);
 const v2Request={generation:gen,playerId:1,operationKey:'v2-before-v3',consentDigest:h,action:{kind:'mandate_acquire' as const,accountId:agent}};
 if(mixed){
  const seed=await prepareV2(db,v2Request,now*1000+1);
  if(seed.kind!=='fresh')throw Error('expected fresh V2 review seed');
  expect(seed.result.operationOrder).toBe(1);
  // Only for the disposable historical seed: restore the exact original
  // HOLD definitions in the same transaction. The canonical V2 planner
  // supplies the receipt and postconditions; this narrow seed trigger is
  // not the full approved ordinary writer or production admission SQL.
  const names=['player_contract_clock_operations_hold_insert','player_agent_mandates_clock_hold_insert','pc_clock_fact_obligations_storage_hold_insert','pc_clock_fact_completions_storage_hold_insert'];
  const originalHolds=await Promise.all(names.map(n=>db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name=?").bind(n).first<{sql:string}>()));
  expect(originalHolds.every(t=>typeof t?.sql==='string')).toBe(true);
  const seedWriter=`CREATE TRIGGER review_v2_mandate_seed AFTER INSERT ON player_contract_clock_operations BEGIN
   SELECT RAISE(ABORT,'review V2 seed scope') WHERE NEW.operation_order<>1 OR NEW.kind<>'mandate_acquire' OR json_extract(NEW.result_json,'$.schema') IS NOT 'contract-facts-v2';
   INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key,clock_start_order)
    VALUES(json_extract(NEW.result_json,'$.newMandate[0]'),NEW.generation,json_extract(NEW.result_json,'$.newMandate[1]'),json_extract(NEW.result_json,'$.newMandate[2]'),NEW.recorded_at_ms,json_extract(NEW.result_json,'$.acquisitionKey'),NEW.operation_order);
   INSERT INTO pc_clock_fact_obligations VALUES(NEW.generation,NEW.operation_order);
   INSERT INTO pc_clock_fact_completions VALUES(NEW.generation,NEW.operation_order);
  END`;
  await db.batch([...names.map(n=>db.prepare('DROP TRIGGER '+n)),db.prepare(seedWriter),...seed.statements,db.prepare('DROP TRIGGER review_v2_mandate_seed'),...originalHolds.map(t=>db.prepare(t!.sql))]);
  const v2=await verifyV2(db,gen,1);
  expect(v2.acquiredMandateId).toBe(mandate);await db.batch(v2.guards);
  expect((await readV2(db,1,{kind:'current'})).mandate?.id).toBe(mandate);
 }
 const initial=await facts();
 // V3-only negative control versus the bounded mixed dispatch fixture.
 const review=effectiveResign?boundedMixedEffectiveRenewalResignReview():canceledResign?boundedMixedCanceledRenewalResignReview():canceledTransfer?boundedMixedCanceledRenewalTransferReview():canceledRelease?boundedMixedCanceledRenewalReleaseReview():renewalTransfer?boundedMixedIntegratedRenewalTransferReview():integratedRelease?boundedMixedIntegratedRenewalReleaseReview():dissolution?boundedMixedPrecontractDissolutionReview():precontract?boundedMixedPrecontractReview():clubTransfer?boundedMixedClubTransferReview():release?boundedMixedReleaseReview():freeAgent?boundedMixedFreeAgentReview():transfer?boundedMixedMandateTransferReview():mixed?boundedMixedWriterReview():v3WriterReview;
 await db.batch(review.map(s=>db.prepare(s)));
 expect(await facts()).toEqual(initial);
 // No receipt writer, no facts: reciprocal FK prevents commit.
 await reject(()=>db.batch([db.prepare('DROP TRIGGER review_v3_writer'),a.insert]));
 // Independent SQL admission binds current account and world.
 await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);
 await reject(()=>db.batch([a.insert]));
 await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
 await db.batch([a.insert,...a.e.guards]);
 expect((await read(db,gen,1+offset)).receipt).toEqual(first);
 for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
  const duplicate=await write(first,mode);await reject(()=>db.batch([duplicate.insert]));
  const double=await write(receipt(2,'renewal',old+2),mode);await reject(()=>db.batch([double.insert]));
 }
 const scope={generation:gen,revision:2,seasonNumber:1,day:1,phase:'active' as const,watermark:1+offset};
 const latest=await history(db,await prefix(db,scope),1);
 expect(latest.current?.end.tick).toBe(1);expect(latest.future?.id).toBe(old+1);await db.batch(latest.guards);
 const sealed=await history(db,await prefix(db,scope),1,{kind:'sealed',tick:0});
 expect(sealed.current?.end.tick).toBe(56);expect(sealed.future).toBeNull();
 const cancel=receipt(2,'renewal_cancel',old+1),c=await write(cancel);
 // Force failure after the actual term event has been written.
 await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_v3_fail BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'review failure'); END"),c.insert,...c.e.guards]));
 await db.batch([c.insert,...c.e.guards]);
 expect((await read(db,gen,2+offset)).receipt).toEqual(cancel);
 await expect(db.batch(latest.guards)).rejects.toThrow();
 const after=await history(db,await prefix(db,{...scope,watermark:2+offset}),1);
 expect(after.current?.end.tick).toBe(56);expect(after.future).toBeNull();
 const again=await history(db,await prefix(db,{...scope,watermark:2+offset}),1,{kind:'sealed',tick:0});
 expect(again.current).toEqual(sealed.current);expect(again.future).toEqual(sealed.future);await db.batch(again.guards);
 const repeat=await write(receipt(3,'renewal_cancel',old+1));await reject(()=>db.batch([repeat.insert]));
 for(const sql of ['UPDATE player_signed_contracts SET annual_salary_cc=annual_salary_cc','DELETE FROM player_signed_contracts','UPDATE pc_contract_term_events SET effective_tick=effective_tick','DELETE FROM pc_contract_term_events','DELETE FROM pc_clock_fact_obligations','DELETE FROM pc_clock_fact_completions'])await reject(()=>run(sql));
 const next=await write(receipt(3,'renewal',old+2));await db.batch([next.insert,...next.e.guards]);
 const complete=await prefix(db,{...scope,watermark:3+offset});
 expect(complete.operations.map(o=>o.version)).toEqual(mixed?['v2','v3','v3','v3']:['v3','v3','v3']);
 const final=await history(db,complete,1);
 expect(final.future?.id).toBe(old+2);
 expect(final.mandate?.id).toBe(mandate);await db.batch(final.guards);
 if(mixed){
  expect(sealed.mandate).toBeNull();
  const saved=await facts();
  const v2=await verifyV2(db,gen,1);expect(v2.acquiredMandateId).toBe(mandate);await db.batch(v2.guards);
  const replay=await prepareV2(db,v2Request,now*1000+9);expect(replay.kind).toBe('replay');await db.batch(replay.statements);
  await expect(readV2(db,1,{kind:'current'})).rejects.toThrow('ordered_contract_evidence_unavailable');
  await expect(prepareV2(db,{...v2Request,operationKey:'fresh-v2-after-v3',action:{kind:'mutual_release'}},now*1000+10)).rejects.toThrow();
  expect(await facts()).toEqual(saved);
  // A fresh V2 mandate acquisition after V3 must use its own writer and
  // pair proof, never the term-event writer. Canonical request and receipt
  // are test proposals, not a live authenticated business command.
  const order=5,request={generation:gen,playerId:2,operationKey:'v2-after-v3',consentDigest:h,action:{kind:'mandate_acquire' as const,accountId:agent}};
  const requestHash=await canonicalHash(['contract-structural-request-v2',request]);
  const r={schema:'contract-facts-v2',generation:gen,playerId:2,kind:'mandate_acquire',operationOrder:order,observedTick:0,worldRevision:2,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:null,newMandate:[2,agent,0],signingKey:null,acquisitionKey:'pc-clock:'+gen+':5:mandate'};
  const raw=async(mode='',result:unknown=r,kind='mandate_acquire')=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,order,request.operationKey,requestHash,0,2,now*1000+5,kind,JSON.stringify(result),await canonicalHash(result));
  for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
   await reject(async()=>db.batch([await raw(mode,{...r,newMandate:[1,agent,0]})]));
   await reject(async()=>db.batch([await raw(mode,{...r,schema:'unknown-version'})]));
   await reject(async()=>db.batch([await raw(mode,r,'renewal')]));
   await reject(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_v2_writer'),await raw(mode)]));
  }
  await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_mixed_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'mixed failure'); END"),await raw()]));
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(async()=>db.batch([await raw()]));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
  await reject(()=>run("INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key,clock_start_order) VALUES(2,?,?,0,?,'unowned',5)",gen,agent,now*1000+5));
  await db.batch([await raw()]);
  const proof=await verifyV2(db,gen,order);expect(proof.receipt).toEqual(r);expect(proof.acquiredMandateId).not.toBeNull();await db.batch(proof.guards);
  for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await reject(async()=>db.batch([await raw(mode)]));
  const middle=await prefix(db,{...scope,watermark:5});
  expect(middle.operations.map(o=>o.version)).toEqual(['v2','v3','v3','v3','v2']);
  const second=await history(db,middle,2);expect(second.mandate?.id).toBe(proof.acquiredMandateId);await db.batch(second.guards);
  expect((await history(db,middle,2,{kind:'sealed',tick:0})).mandate).toBeNull();
  // Return to the V3 writer, canceling its latest renewal across an
  // unrelated intervening V2 receipt. Both histories stay verifiable.
  const crossCancel=receipt(5,'renewal_cancel',old+2,3),cross=await write(crossCancel);
  await db.batch([cross.insert,...cross.e.guards]);
  const end=await prefix(db,{...scope,watermark:6});
  expect(end.operations.map(o=>o.version)).toEqual(['v2','v3','v3','v3','v2','v3']);
  const last=await history(db,end,1);expect(last.current?.end.tick).toBe(56);expect(last.future).toBeNull();await db.batch(last.guards);
  expect((await history(db,end,2)).mandate).toEqual(second.mandate);
  await db.batch((await verifyV2(db,gen,5)).guards);await db.batch((await verifyV2(db,gen,1)).guards);
  expect((await read(db,gen,6)).receipt).toEqual(crossCancel);
  if(transfer){
   const target=crypto.randomUUID();
   await run("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",target,target+'@example.invalid','fixture',now,now,now);
   const request={generation:gen,playerId:1,operationKey:'mixed-transfer-7',consentDigest:h,action:{kind:'mandate_transfer' as const,accountId:target}};
   const hash=await canonicalHash(['contract-structural-request-v2',request]);
   const transferReceipt={schema:'contract-facts-v2',generation:gen,playerId:1,kind:'mandate_transfer',operationOrder:7,observedTick:0,worldRevision:2,consentDigest:h,oldContractId:null,oldMandateId:mandate,termClosure:null,mandateClosure:{id:mandate,tick:0,order:7,kind:'transfer'},newTerm:null,newMandate:[1,target,0],signingKey:null,acquisitionKey:'pc-clock:'+gen+':7:mandate'};
   const insert=async(mode='',result:unknown=transferReceipt)=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,7,request.operationKey,hash,0,2,now*1000+7,'mandate_transfer',JSON.stringify(result),await canonicalHash(result));
   for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
    await reject(async()=>db.batch([await insert(mode,{...transferReceipt,oldMandateId:proof.acquiredMandateId})]));
    await reject(async()=>db.batch([await insert(mode,{...transferReceipt,mandateClosure:{...transferReceipt.mandateClosure,order:6}})]));
    await reject(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_v2_writer'),await insert(mode)]));
   }
   for(const account of [agent,target]){
    await run("UPDATE player_accounts SET status='disabled' WHERE id=?",account);await reject(async()=>db.batch([await insert()]));await run("UPDATE player_accounts SET status='active' WHERE id=?",account);
   }
   await reject(()=>run("UPDATE player_agent_mandates SET clock_end_tick=0,clock_end_order=7,clock_end_event_order=7,clock_end_kind='transfer' WHERE id=?",mandate));
   await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_transfer_fault BEFORE INSERT ON player_agent_mandates BEGIN SELECT RAISE(FAIL,'transfer fault'); END"),await insert()]));
   await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_transfer_pair_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'transfer pair fault'); END"),await insert()]));
   const signatures=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
   await db.batch([await insert()]);
   const e=await verifyV2(db,gen,7);expect(e.receipt).toEqual(transferReceipt);expect(e.acquiredMandateId).not.toBeNull();await db.batch(e.guards);
   expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(signatures);
   const current=await prefix(db,{...scope,watermark:7}),live=await history(db,current,1);
   expect(live.mandate?.accountId).toBe(target);expect(live.mandate?.id).toBe(e.acquiredMandateId);await db.batch(live.guards);
   expect((await history(db,current,1,{kind:'sealed',tick:0})).mandate).toBeNull();
   await db.batch((await verifyV2(db,gen,1)).guards);
   const replay=await prepareV2(db,request,now*1000+10);expect(replay.kind).toBe('replay');await db.batch(replay.statements);
   for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await reject(async()=>db.batch([await insert(mode)]));
   const nextRenewal=receipt(7,'renewal',old+3);
   if(nextRenewal.request.kind!=='renewal'||!e.acquiredMandateId)throw Error('missing transfer proof');
   const wrong=await write(nextRenewal);await reject(()=>db.batch([wrong.insert]));
   const renewal={...nextRenewal,request:{...nextRenewal.request,terms:{...nextRenewal.request.terms,signedMandateId:e.acquiredMandateId}}};
   const right=await write(renewal);await db.batch([right.insert,...right.e.guards]);
   const afterTransfer=await prefix(db,{...scope,watermark:8}),renewed=await history(db,afterTransfer,1);
   expect(afterTransfer.operations.map(o=>o.version)).toEqual(['v2','v3','v3','v3','v2','v3','v2','v3']);
   expect(renewed.future?.id).toBe(old+3);expect(renewed.mandate?.id).toBe(e.acquiredMandateId);await db.batch(renewed.guards);
   await db.batch((await verifyV2(db,gen,1)).guards);await db.batch((await verifyV2(db,gen,7)).guards);
   expect((await read(db,gen,2)).receipt).toEqual(first);
   if(pendingRenewal){
    // Full integrated writer installed, but still on the same day as the
    // last renewal. A binding successor must not be mistaken for an active
    // term or for a precontract. Keep direct compound close/transfer HOLD.
    const installed=await rows("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name");
    const frozen=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
    const beforeMandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
    expect(renewed.current?.id).toBe(old);expect(renewed.current?.end).toEqual({tick:1,order:0});
    expect(renewed.future?.id).toBe(old+3);expect(renewed.future?.start).toEqual({tick:1,order:0});
    const pendingTerms={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
    const rejectPending=async(action:()=>Promise<unknown>)=>{const before=await facts();let error:unknown;try{await action()}catch(e){error=e}expect(error).toBeDefined();expect(String(error)).not.toMatch(/Expression tree is too large|SQLITE_ERROR: near|no such table|no such column/i);expect(await facts()).toEqual(before)};
    const forbidden=async(kind:'mutual_release'|'transfer'|'precontract_dissolve',id:number,mode:string)=>{
     const q={generation:gen,playerId:1,operationKey:'pending-renewal-'+kind,consentDigest:h,action:kind==='transfer'?{kind,terms:pendingTerms}:{kind}};
     const r={schema:'contract-facts-v2',generation:gen,playerId:1,kind,operationOrder:9,observedTick:0,worldRevision:2,consentDigest:h,oldContractId:id,oldMandateId:null,termClosure:{id,tick:0,order:9,kind:kind==='transfer'?'transfer':kind==='mutual_release'?'release':'future_dissolution',storage:'primary'},mandateClosure:null,newTerm:kind==='transfer'?[1,'IT-2',0,9,2,112,100,40,100,200,'contract-draft-v1',e.acquiredMandateId,null]:null,newMandate:null,signingKey:kind==='transfer'?'pc-clock:'+gen+':9:term':null,acquisitionKey:null};
     return db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,9,q.operationKey,await canonicalHash(['contract-structural-request-v2',q]),0,2,now*1000+9,kind,JSON.stringify(r),await canonicalHash(r));
    };
    for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
     for(const kind of ['mutual_release','transfer','precontract_dissolve'] as const){
      for(const id of [old,old+3])await rejectPending(async()=>db.batch([await forbidden(kind,id,mode)]));
     }
    }
    const retract=receipt(8,'renewal_cancel',old+3,7),cancelPending=await write(retract);
    await run("UPDATE player_accounts SET status='disabled' WHERE id=?",target);
    await rejectPending(()=>db.batch([cancelPending.insert,...cancelPending.e.guards]));
    await run("UPDATE player_accounts SET status='active' WHERE id=?",target);
    await rejectPending(()=>db.batch([db.prepare("CREATE TRIGGER review_pending_cancel_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'pending cancel fault'); END"),cancelPending.insert,...cancelPending.e.guards]));
    await db.batch([cancelPending.insert,...cancelPending.e.guards]);
    const canceledPrefix=await prefix(db,{...scope,watermark:9}),canceled=await history(db,canceledPrefix,1);
    expect(canceled.current?.id).toBe(old);expect(canceled.current?.end).toEqual({tick:56,order:0});expect(canceled.future).toBeNull();expect(canceled.mandate).toEqual(renewed.mandate);await db.batch(canceled.guards);
    await expect(db.batch(renewed.guards)).rejects.toThrow();
    const oldSeal=await history(db,canceledPrefix,1,{kind:'sealed',tick:0});expect(oldSeal.current).toEqual(sealed.current);expect(oldSeal.future).toBeNull();expect(oldSeal.mandate).toBeNull();await db.batch(oldSeal.guards);
    expect((await read(db,gen,8)).receipt).toEqual(renewal);expect((await read(db,gen,9)).receipt).toEqual(retract);
    for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){const duplicate=await write(retract,mode);await rejectPending(()=>db.batch([duplicate.insert]));}
    expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(frozen);
    expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(beforeMandates);
    if(canceledRelease){
     const q10={generation:gen,playerId:1,operationKey:canceledTransfer?'transfer-after-retractions':'release-after-retractions',consentDigest:h,action:canceledTransfer?{kind:'transfer' as const,terms:pendingTerms}:{kind:'mutual_release' as const}};
     const r10={schema:'contract-facts-v2',generation:gen,playerId:1,kind:canceledTransfer?'transfer':'mutual_release',operationOrder:10,observedTick:0,worldRevision:2,consentDigest:h,oldContractId:old,oldMandateId:null,termClosure:{id:old,tick:0,order:10,kind:canceledTransfer?'transfer':'release',storage:'primary'},mandateClosure:null,newTerm:canceledTransfer?[1,'IT-2',0,10,2,112,100,40,100,200,'contract-draft-v1',e.acquiredMandateId,null]:null,newMandate:null,signingKey:canceledTransfer?'pc-clock:'+gen+':10:term':null,acquisitionKey:null};
     const close=async(mode='',result:unknown=r10)=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,10,q10.operationKey,await canonicalHash(['contract-structural-request-v2',q10]),0,2,now*1000+10,r10.kind,JSON.stringify(result),await canonicalHash(result));
     for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
      for(const id of [old+1,old+2,old+3])await rejectPending(async()=>db.batch([await close(mode,{...r10,oldContractId:id,termClosure:{...r10.termClosure,id}})]));
      await rejectPending(async()=>db.batch([await close(mode,{...r10,termClosure:{...r10.termClosure,storage:'override'}})]));
      await rejectPending(async()=>db.batch([db.prepare('DROP TRIGGER '+(canceledTransfer?'review_mixed_transfer_writer':'review_mixed_release_writer')),await close(mode)]));
      if(canceledTransfer){
       const same=[...r10.newTerm!];same[1]='IT-1';await rejectPending(async()=>db.batch([await close(mode,{...r10,newTerm:same})]));
       const wrong=[...r10.newTerm!];wrong[11]=mandate;await rejectPending(async()=>db.batch([await close(mode,{...r10,newTerm:wrong})]));
       const future=[...r10.newTerm!];future[2]=1;future[3]=0;await rejectPending(async()=>db.batch([await close(mode,{...r10,newTerm:future})]));
      }
     }
     await run("UPDATE player_accounts SET status='disabled' WHERE id=?",target);
     await rejectPending(async()=>db.batch([await close()]));
     await run("UPDATE player_accounts SET status='active' WHERE id=?",target);
     await rejectPending(async()=>db.batch([db.prepare("CREATE TRIGGER review_canceled_release_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'canceled release fault'); END"),await close()]));
     const edges=await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order');
     const makeResign=async(order:number,mode='',change:Record<string,unknown>={})=>{
      const q={generation:gen,playerId:1,operationKey:'re-sign-after-retractions-'+order,consentDigest:h,action:{kind:'free_agent_sign' as const,terms:pendingTerms}};
      const r={schema:'contract-facts-v2',generation:gen,playerId:1,kind:'free_agent_sign',operationOrder:order,observedTick:0,worldRevision:2,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[1,'IT-2',1,0,2,112,100,40,100,200,'contract-draft-v1',e.acquiredMandateId,null],newMandate:null,signingKey:'pc-clock:'+gen+':'+order+':term',acquisitionKey:null};
      const result={...r,...change};
      return {q,r,insert:db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,order,q.operationKey,await canonicalHash(['contract-structural-request-v2',q]),0,2,now*1000+order,r.kind,JSON.stringify(result),await canonicalHash(result))};
     };
     if(canceledResign)for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await rejectPending(async()=>db.batch([(await makeResign(10,mode)).insert]));
     await db.batch([await close()]);
     const proof10=await verifyV2(db,gen,10);expect(proof10.receipt).toEqual(r10);await db.batch(proof10.guards);
     const finalPrefix=await prefix(db,{...scope,watermark:10}),released=await history(db,finalPrefix,1);
     if(canceledTransfer){expect(proof10.successorContractId).not.toBeNull();expect(released.current?.id).toBe(proof10.successorContractId);expect(released.current?.clubKey).toBe('IT-2');expect(released.current?.start).toEqual({tick:0,order:10});expect(released.current?.end.tick).toBe(112)}else expect(released.current).toBeNull();expect(released.future).toBeNull();expect(released.mandate).toEqual(canceled.mandate);await db.batch(released.guards);
     const finalSeal=await history(db,finalPrefix,1,{kind:'sealed',tick:0});expect(finalSeal.current).toEqual(sealed.current);expect(finalSeal.future).toBeNull();await db.batch(finalSeal.guards);
     const signedAfter=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
     expect(signedAfter.filter(row=>!canceledTransfer||row.id!==proof10.successorContractId)).toEqual(frozen.map(row=>row.id===old?{...row,clock_end_tick:0,clock_end_order:10,clock_end_event_order:10,clock_end_kind:canceledTransfer?'transfer':'release'}:row));
     expect(signedAfter.length).toBe(frozen.length+(canceledTransfer?1:0));
     expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);
     expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(beforeMandates);
     expect((await read(db,gen,8)).receipt).toEqual(renewal);expect((await read(db,gen,9)).receipt).toEqual(retract);
     const replay=await prepareV2(db,q10,now*1000+11);expect(replay.kind).toBe('replay');await db.batch(replay.statements);
     for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await rejectPending(async()=>db.batch([await close(mode)]));
     if(canceledResign){
      const sign=await makeResign(11);
      for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
       const wrong=[...sign.r.newTerm];wrong[11]=mandate;await rejectPending(async()=>db.batch([(await makeResign(11,mode,{newTerm:wrong})).insert]));
       const immediate=[...sign.r.newTerm];immediate[2]=0;immediate[3]=11;await rejectPending(async()=>db.batch([(await makeResign(11,mode,{newTerm:immediate})).insert]));
       await rejectPending(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_free_agent_writer'),(await makeResign(11,mode)).insert]));
      }
      await run("UPDATE player_accounts SET status='disabled' WHERE id=?",target);
      await rejectPending(()=>db.batch([sign.insert]));
      await run("UPDATE player_accounts SET status='active' WHERE id=?",target);
      await rejectPending(()=>db.batch([db.prepare("CREATE TRIGGER review_canceled_resign_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'canceled re-sign fault'); END"),sign.insert]));
      await db.batch([sign.insert]);
      const proof11=await verifyV2(db,gen,11);expect(proof11.receipt).toEqual(sign.r);await db.batch(proof11.guards);
      const tail=await prefix(db,{...scope,watermark:11}),latest=await history(db,tail,1);
      expect(latest.current).toBeNull();expect(latest.future?.id).toBe(proof11.successorContractId);expect(latest.future?.clubKey).toBe('IT-2');expect(latest.future?.start).toEqual({tick:1,order:0});expect(latest.future?.end.tick).toBe(112);expect(latest.mandate).toEqual(canceled.mandate);await db.batch(latest.guards);
      const seal11=await history(db,tail,1,{kind:'sealed',tick:0});expect(seal11.current).toEqual(sealed.current);expect(seal11.future).toBeNull();await db.batch(seal11.guards);
      const afterSign=await rows('SELECT * FROM player_signed_contracts ORDER BY id');expect(afterSign.filter(row=>row.id!==proof11.successorContractId)).toEqual(signedAfter);expect(afterSign.length).toBe(signedAfter.length+1);
      expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(beforeMandates);
      await db.batch((await verifyV2(db,gen,10)).guards);
      const replay11=await prepareV2(db,sign.q,now*1000+12);expect(replay11.kind).toBe('replay');await db.batch(replay11.statements);
      for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await rejectPending(async()=>db.batch([(await makeResign(11,mode)).insert]));
      await rejectPending(async()=>db.batch([(await makeResign(12)).insert]));
     }
    }
    expect(await rows("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name")).toEqual(installed);
    expect(await rows('SELECT * FROM economic_transactions ORDER BY 1')).toEqual(initial[7]);
    expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(initial[8]);
    expect(await rows('PRAGMA foreign_key_check')).toEqual([]);
    return;
   }
   if(freeAgent){
    if(!proof.acquiredMandateId)throw Error('missing human mandate');
    const before=await facts();
    const make=async(playerId:number,order:number,mandateId:number|null)=>{
     const ai=mandateId===null?125:null,terms={clubKey:'IT-2',durationSeasons:1,annualSalaryCc:ai??100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:ai};
     const q={generation:gen,playerId,operationKey:'mixed-free-'+order,consentDigest:h,action:{kind:'free_agent_sign' as const,terms}};
     const hash=await canonicalHash(['contract-structural-request-v2',q]);
     const r={schema:'contract-facts-v2',generation:gen,playerId,kind:'free_agent_sign',operationOrder:order,observedTick:0,worldRevision:2,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[playerId,terms.clubKey,1,0,1,56,terms.annualSalaryCc,40,100,200,terms.policyVersion,mandateId,ai],newMandate:null,signingKey:'pc-clock:'+gen+':'+order+':term',acquisitionKey:null};
     const insert=async(mode='',result:unknown=r)=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,order,q.operationKey,hash,0,2,now*1000+order,r.kind,JSON.stringify(result),await canonicalHash(result));
     return {r,q,insert};
    };
    const human=await make(2,9,proof.acquiredMandateId);
    for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
     const invalid=[...human.r.newTerm];invalid[11]=e.acquiredMandateId;
     await reject(async()=>db.batch([await human.insert(mode,{...human.r,newTerm:invalid})]));
     await reject(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_free_agent_writer'),await human.insert(mode)]));
    }
    await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_free_agent_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'first signing fault'); END"),await human.insert()]));
    await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(async()=>db.batch([await human.insert()]));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
    expect(await facts()).toEqual(before);
    await db.batch([await human.insert()]);
    const hp=await verifyV2(db,gen,9);expect(hp.receipt).toEqual(human.r);await db.batch(hp.guards);
    const ai=await make(3,10,null);await db.batch([await ai.insert()]);
    const ap=await verifyV2(db,gen,10);expect(ap.receipt).toEqual(ai.r);await db.batch(ap.guards);
    const both=await prefix(db,{...scope,watermark:10});
    for(const [id,p] of [[2,hp],[3,ap]] as const){
     const latest=await history(db,both,id);expect(latest.current).toBeNull();expect(latest.future?.id).toBe(p.successorContractId);expect(latest.future?.start).toEqual({tick:1,order:0});await db.batch(latest.guards);
     const sealed=await history(db,both,id,{kind:'sealed',tick:0});expect(sealed.future).toBeNull();await db.batch(sealed.guards);
    }
    for(const q of [human.q,ai.q]){const replay=await prepareV2(db,q,now*1000+11);expect(replay.kind).toBe('replay');await db.batch(replay.statements);}
    const duplicate=await make(2,11,proof.acquiredMandateId);await reject(async()=>db.batch([await duplicate.insert()]));
    const wrongAI=await make(2,11,null);await reject(async()=>db.batch([await wrongAI.insert()]));
    for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await reject(async()=>db.batch([await ai.insert(mode)]));
    if(release){
     const oldTerm=(await rows('SELECT * FROM player_signed_contracts WHERE id=1000'))[0];
     const q={generation:gen,playerId:4,operationKey:'mixed-release-11',consentDigest:h,action:{kind:'mutual_release' as const}};
     const hash=await canonicalHash(['contract-structural-request-v2',q]);
     const r={schema:'contract-facts-v2',generation:gen,playerId:4,kind:'mutual_release',operationOrder:11,observedTick:0,worldRevision:2,consentDigest:h,oldContractId:1000,oldMandateId:null,termClosure:{id:1000,tick:0,order:11,kind:'release',storage:'primary'},mandateClosure:null,newTerm:null,newMandate:null,signingKey:null,acquisitionKey:null};
     const insert=async(mode='',result:unknown=r)=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,11,q.operationKey,hash,0,2,now*1000+11,r.kind,JSON.stringify(result),await canonicalHash(result));
     const early=await make(4,11,null);await reject(async()=>db.batch([await early.insert()]));
     await reject(()=>run("UPDATE player_signed_contracts SET clock_end_tick=0,clock_end_order=11,clock_end_event_order=11,clock_end_kind='release' WHERE id=1000"));
     for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
      await reject(async()=>db.batch([await insert(mode,{...r,termClosure:{...r.termClosure,storage:'override'}})]));
      await reject(async()=>db.batch([await insert(mode,{...r,oldContractId:old,termClosure:{...r.termClosure,id:old}})]));
      await reject(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_release_writer'),await insert(mode)]));
     }
     await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_release_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'release fault'); END"),await insert()]));
     await db.batch([await insert()]);
     const rp=await verifyV2(db,gen,11);expect(rp.receipt).toEqual(r);await db.batch(rp.guards);
     expect((await rows('SELECT * FROM player_signed_contracts WHERE id=1000'))[0]).toEqual({...oldTerm,clock_end_tick:0,clock_end_order:11,clock_end_event_order:11,clock_end_kind:'release'});
     const released=await prefix(db,{...scope,watermark:11}),latest=await history(db,released,4);
     expect(latest.current).toBeNull();expect(latest.future).toBeNull();await db.batch(latest.guards);
     const sealed=await history(db,released,4,{kind:'sealed',tick:0});expect(sealed.current?.id).toBe(1000);expect(sealed.current?.end.tick).toBe(56);await db.batch(sealed.guards);
     const resign=await make(4,12,null);await db.batch([await resign.insert()]);
     const sp=await verifyV2(db,gen,12);expect(sp.receipt).toEqual(resign.r);await db.batch(sp.guards);
     const end=await prefix(db,{...scope,watermark:12}),rehired=await history(db,end,4);
     expect(rehired.current).toBeNull();expect(rehired.future?.id).toBe(sp.successorContractId);await db.batch(rehired.guards);
     expect((await history(db,end,4,{kind:'sealed',tick:0})).current).toEqual(sealed.current);
     for(const cmd of [q,resign.q]){const replay=await prepareV2(db,cmd,now*1000+13);expect(replay.kind).toBe('replay');await db.batch(replay.statements);}
     for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await reject(async()=>db.batch([await insert(mode)]));
     await db.batch((await verifyV2(db,gen,9)).guards);await db.batch((await verifyV2(db,gen,10)).guards);
     if(clubTransfer){
      const predecessor=(await rows('SELECT * FROM player_signed_contracts WHERE id=1001'))[0];
      const terms={clubKey:'IT-2',durationSeasons:1,annualSalaryCc:125,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:125};
      const q={generation:gen,playerId:5,operationKey:'mixed-club-transfer-13',consentDigest:h,action:{kind:'transfer' as const,terms}};
      const hash=await canonicalHash(['contract-structural-request-v2',q]);
      const r={schema:'contract-facts-v2',generation:gen,playerId:5,kind:'transfer',operationOrder:13,observedTick:0,worldRevision:2,consentDigest:h,oldContractId:1001,oldMandateId:null,termClosure:{id:1001,tick:0,order:13,kind:'transfer',storage:'primary'},mandateClosure:null,newTerm:[5,'IT-2',0,13,1,56,125,40,100,200,'contract-draft-v1',null,125],newMandate:null,signingKey:'pc-clock:'+gen+':13:term',acquisitionKey:null};
      const insert=async(mode='',result:unknown=r)=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,13,q.operationKey,hash,0,2,now*1000+13,r.kind,JSON.stringify(result),await canonicalHash(result));
      for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
       const same=[...r.newTerm];same[1]='IT-1';await reject(async()=>db.batch([await insert(mode,{...r,newTerm:same})]));
       const badStart=[...r.newTerm];badStart[3]=0;await reject(async()=>db.batch([await insert(mode,{...r,newTerm:badStart})]));
       await reject(async()=>db.batch([await insert(mode,{...r,termClosure:{...r.termClosure,storage:'override'}})]));
       await reject(async()=>db.batch([await insert(mode,{...r,oldContractId:old,termClosure:{...r.termClosure,id:old}})]));
       await reject(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_transfer_writer'),await insert(mode)]));
      }
      await reject(()=>run("UPDATE player_signed_contracts SET clock_end_tick=0,clock_end_order=13,clock_end_event_order=13,clock_end_kind='transfer' WHERE id=1001"));
      await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_transfer_signature_fault BEFORE INSERT ON player_signed_contracts BEGIN SELECT RAISE(FAIL,'transfer successor fault'); END"),await insert()]));
      await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_transfer_completion_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'transfer completion fault'); END"),await insert()]));
      await db.batch([await insert()]);
      const tp=await verifyV2(db,gen,13);expect(tp.receipt).toEqual(r);expect(tp.successorContractId).not.toBeNull();await db.batch(tp.guards);
      expect((await rows('SELECT * FROM player_signed_contracts WHERE id=1001'))[0]).toEqual({...predecessor,clock_end_tick:0,clock_end_order:13,clock_end_event_order:13,clock_end_kind:'transfer'});
      const mixedPrefix=await prefix(db,{...scope,watermark:13}),moved=await history(db,mixedPrefix,5);
      expect(moved.current?.id).toBe(tp.successorContractId);expect(moved.current?.clubKey).toBe('IT-2');expect(moved.current?.start).toEqual({tick:0,order:13});expect(moved.future).toBeNull();await db.batch(moved.guards);
      const oldSeal=await history(db,mixedPrefix,5,{kind:'sealed',tick:0});expect(oldSeal.current?.id).toBe(1001);expect(oldSeal.current?.end.tick).toBe(56);await db.batch(oldSeal.guards);
      const replay=await prepareV2(db,q,now*1000+14);expect(replay.kind).toBe('replay');await db.batch(replay.statements);
      for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await reject(async()=>db.batch([await insert(mode)]));
      await db.batch((await verifyV2(db,gen,11)).guards);await db.batch((await verifyV2(db,gen,12)).guards);
      if(precontract){
       const makePre=async(playerId:number,order:number,tick:number,revision:number)=>{
        const terms={clubKey:'IT-2',durationSeasons:1,annualSalaryCc:125,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:125};
        const q={generation:gen,playerId,operationKey:'mixed-precontract-'+order,consentDigest:h,action:{kind:'precontract_sign' as const,terms}};
        const hash=await canonicalHash(['contract-structural-request-v2',q]);
        const r={schema:'contract-facts-v2',generation:gen,playerId,kind:'precontract_sign',operationOrder:order,observedTick:tick,worldRevision:revision,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[playerId,'IT-2',56,0,1,112,125,40,100,200,'contract-draft-v1',null,125],newMandate:null,signingKey:'pc-clock:'+gen+':'+order+':term',acquisitionKey:null};
        const insert=async(mode='',result:unknown=r)=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,order,q.operationKey,hash,tick,revision,now*1000+order,r.kind,JSON.stringify(result),await canonicalHash(result));
        return {r,q,insert};
       };
       const tooEarly=await makePre(6,14,0,2);await reject(async()=>db.batch([await tooEarly.insert()]));
       // Synthetic isolated sporting-day advance, not lifecycle execution.
       await run("UPDATE world_state SET day=32,revision=33 WHERE id=1");
       await run("INSERT INTO player_contract_day_cutoffs VALUES(?,31,13,33,?,'contract-clock-v2')",gen,now*1000+14);
       const winter={...scope,day:32,revision:33,watermark:13};
       const before=await history(db,await prefix(db,winter),6);expect(before.current?.id).toBe(1006);expect(before.future).toBeNull();await db.batch(before.guards);
       const signed=await makePre(6,14,31,33),notExpiring=await makePre(7,14,31,33);
       await reject(async()=>db.batch([await notExpiring.insert()]));
       await reject(async()=>db.batch([await tooEarly.insert()]));
       for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
        const same=[...signed.r.newTerm];same[1]='IT-1';await reject(async()=>db.batch([await signed.insert(mode,{...signed.r,newTerm:same})]));
        const bad=[...signed.r.newTerm];bad[2]=32;bad[5]=56;await reject(async()=>db.batch([await signed.insert(mode,{...signed.r,newTerm:bad})]));
        await reject(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_precontract_writer'),await signed.insert(mode)]));
       }
       await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_precontract_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'precontract fault'); END"),await signed.insert()]));
       const oldSignature=await rows('SELECT * FROM player_signed_contracts WHERE id=1006');
       await db.batch([await signed.insert()]);
       const pp=await verifyV2(db,gen,14);expect(pp.receipt).toEqual(signed.r);expect(pp.successorContractId).not.toBeNull();await db.batch(pp.guards);
       expect(await rows('SELECT * FROM player_signed_contracts WHERE id=1006')).toEqual(oldSignature);
       const latestPrefix=await prefix(db,{...winter,watermark:14}),latest=await history(db,latestPrefix,6);
       expect(latest.current).toEqual(before.current);expect(latest.future?.id).toBe(pp.successorContractId);expect(latest.future?.start).toEqual({tick:56,order:0});expect(latest.future?.end.tick).toBe(112);await db.batch(latest.guards);
       const sealed=await history(db,latestPrefix,6,{kind:'sealed',tick:31});expect(sealed.current).toEqual(before.current);expect(sealed.future).toBeNull();await db.batch(sealed.guards);
       const replay=await prepareV2(db,signed.q,now*1000+15);expect(replay.kind).toBe('replay');await db.batch(replay.statements);
       const duplicate=await makePre(6,15,31,33);await reject(async()=>db.batch([await duplicate.insert()]));
       for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await reject(async()=>db.batch([await signed.insert(mode)]));
       await db.batch((await verifyV2(db,gen,13)).guards);

       if(dissolution){
        const id=pp.successorContractId!;
        const q={generation:gen,playerId:6,operationKey:'mixed-precontract-dissolution',consentDigest:h,action:{kind:'precontract_dissolve' as const}};
        const r={schema:'contract-facts-v2',generation:gen,playerId:6,kind:'precontract_dissolve',operationOrder:15,observedTick:31,worldRevision:33,consentDigest:h,oldContractId:id,oldMandateId:null,termClosure:{id,tick:31,order:15,kind:'future_dissolution',storage:'primary'},mandateClosure:null,newTerm:null,newMandate:null,signingKey:null,acquisitionKey:null};
        const hash=await canonicalHash(['contract-structural-request-v2',q]);
        const insert=async(mode='',result:unknown=r)=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,15,q.operationKey,hash,31,33,now*1000+15,r.kind,JSON.stringify(result),await canonicalHash(result));
        for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
         await reject(async()=>db.batch([await insert(mode,{...r,oldContractId:1006,termClosure:{...r.termClosure,id:1006}})]));
         await reject(async()=>db.batch([await insert(mode,{...r,oldContractId:1007,termClosure:{...r.termClosure,id:1007}})]));
         await reject(async()=>db.batch([await insert(mode,{...r,termClosure:{...r.termClosure,order:14}})]));
         await reject(async()=>db.batch([await insert(mode,{...r,termClosure:{...r.termClosure,storage:'override'}})]));
         await reject(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_dissolution_writer'),await insert(mode)]));
        }
        await reject(async()=>db.batch([db.prepare("CREATE TRIGGER review_dissolution_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'dissolution fault'); END"),await insert()]));
        const originalFuture=await rows('SELECT * FROM player_signed_contracts WHERE id=?',id);
        await db.batch([await insert()]);
        const proof=await verifyV2(db,gen,15);expect(proof.receipt).toEqual(r);await db.batch(proof.guards);
        expect(await rows('SELECT * FROM player_signed_contracts WHERE id=?',id)).toEqual(originalFuture.map(row=>({...row,clock_end_tick:31,clock_end_order:15,clock_end_event_order:15,clock_end_kind:'future_dissolution'})));
        expect(await rows('SELECT * FROM player_signed_contracts WHERE id=1006')).toEqual(oldSignature);
        const afterPrefix=await prefix(db,{...winter,watermark:15}),after=await history(db,afterPrefix,6);
        expect(after.current).toEqual(before.current);expect(after.future).toBeNull();await db.batch(after.guards);
        const stillSealed=await history(db,afterPrefix,6,{kind:'sealed',tick:31});expect(stillSealed.current).toEqual(before.current);expect(stillSealed.future).toBeNull();await db.batch(stillSealed.guards);
        const again=await prepareV2(db,q,now*1000+16);expect(again.kind).toBe('replay');await db.batch(again.statements);
        const signReplay=await prepareV2(db,signed.q,now*1000+16);expect(signReplay.kind).toBe('replay');await db.batch(signReplay.statements);
        for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await reject(async()=>db.batch([await insert(mode)]));
        await db.batch((await verifyV2(db,gen,14)).guards);

        if(humanPrecontract){
         const q16={generation:gen,playerId:8,operationKey:'human-precontract-mandate',consentDigest:h,action:{kind:'mandate_acquire' as const,accountId:agent}};
         const r16={schema:'contract-facts-v2',generation:gen,playerId:8,kind:'mandate_acquire',operationOrder:16,observedTick:31,worldRevision:33,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:null,newMandate:[8,agent,31],signingKey:null,acquisitionKey:'pc-clock:'+gen+':16:mandate'};
         const raw=async(order:number,key:string,request:unknown,kind:string,result:unknown,mode='')=>db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,order,key,await canonicalHash(['contract-structural-request-v2',request]),31,33,now*1000+order,kind,JSON.stringify(result),await canonicalHash(result));
         const acquire=()=>raw(16,q16.operationKey,q16,r16.kind,r16);
         await db.batch([await acquire()]);
         const m=await verifyV2(db,gen,16);expect(m.receipt).toEqual(r16);expect(m.acquiredMandateId).not.toBeNull();await db.batch(m.guards);
         const mh=await history(db,await prefix(db,{...winter,watermark:16}),8);expect(mh.current?.id).toBe(1008);expect(mh.future).toBeNull();expect(mh.mandate?.id).toBe(m.acquiredMandateId);await db.batch(mh.guards);
         const terms={clubKey:'IT-2',durationSeasons:1,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
         const q17={generation:gen,playerId:8,operationKey:'human-precontract-sign',consentDigest:h,action:{kind:'precontract_sign' as const,terms}};
         const r17={schema:'contract-facts-v2',generation:gen,playerId:8,kind:'precontract_sign',operationOrder:17,observedTick:31,worldRevision:33,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[8,'IT-2',56,0,1,112,100,40,100,200,'contract-draft-v1',m.acquiredMandateId,null],newMandate:null,signingKey:'pc-clock:'+gen+':17:term',acquisitionKey:null};
         const sign=async(mode='',result:unknown=r17)=>raw(17,q17.operationKey,q17,r17.kind,result,mode);
         const ai=[...r17.newTerm];ai[6]=125;ai[11]=null;ai[12]=125;
         const wrong=[...r17.newTerm];wrong[11]=mandate;
         const absent=[...r17.newTerm];absent[11]=null;
         for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
          await reject(async()=>db.batch([await sign(mode,{...r17,newTerm:ai})]));
          await reject(async()=>db.batch([await sign(mode,{...r17,newTerm:wrong})]));
          await reject(async()=>db.batch([await sign(mode,{...r17,newTerm:absent})]));
         }
         await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);
         await reject(async()=>db.batch([await sign()]));
         await reject(async()=>db.batch([await sign('',{...r17,newTerm:ai})]));
         await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
         const currentBytes=await rows('SELECT * FROM player_signed_contracts WHERE id=1008');
         const mandateBytes=await rows('SELECT * FROM player_agent_mandates WHERE id=?',m.acquiredMandateId);
         await db.batch([await sign()]);
         const sp=await verifyV2(db,gen,17);expect(sp.receipt).toEqual(r17);expect(sp.successorContractId).not.toBeNull();await db.batch(sp.guards);
         const sh=await history(db,await prefix(db,{...winter,watermark:17}),8);
         expect(sh.current).toEqual(mh.current);expect(sh.future?.id).toBe(sp.successorContractId);expect(sh.mandate).toEqual(mh.mandate);await db.batch(sh.guards);
         const q18={generation:gen,playerId:8,operationKey:'human-precontract-dissolve',consentDigest:h,action:{kind:'precontract_dissolve' as const}};
         const r18={schema:'contract-facts-v2',generation:gen,playerId:8,kind:'precontract_dissolve',operationOrder:18,observedTick:31,worldRevision:33,consentDigest:h,oldContractId:sp.successorContractId,oldMandateId:null,termClosure:{id:sp.successorContractId,tick:31,order:18,kind:'future_dissolution',storage:'primary'},mandateClosure:null,newTerm:null,newMandate:null,signingKey:null,acquisitionKey:null};
         const dissolve=()=>raw(18,q18.operationKey,q18,r18.kind,r18);
         await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);
         await reject(async()=>db.batch([await dissolve()]));
         await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
         await db.batch([await dissolve()]);
         const dp=await verifyV2(db,gen,18);expect(dp.receipt).toEqual(r18);await db.batch(dp.guards);
         const finalPrefix=await prefix(db,{...winter,watermark:18}),dh=await history(db,finalPrefix,8);
         expect(dh.current).toEqual(mh.current);expect(dh.future).toBeNull();expect(dh.mandate).toEqual(mh.mandate);await db.batch(dh.guards);
         const hs=await history(db,finalPrefix,8,{kind:'sealed',tick:31});expect(hs.current).toEqual(mh.current);expect(hs.future).toBeNull();expect(hs.mandate).toBeNull();await db.batch(hs.guards);
         expect(await rows('SELECT * FROM player_signed_contracts WHERE id=1008')).toEqual(currentBytes);
         expect(await rows('SELECT * FROM player_agent_mandates WHERE id=?',m.acquiredMandateId)).toEqual(mandateBytes);
         for(const q of [q16,q17,q18]){const replay=await prepareV2(db,q,now*1000+19);expect(replay.kind).toBe('replay');await db.batch(replay.statements);}

         if(renewalRelease){
          const id=old+3,prior=await history(db,finalPrefix,1);
          const beforeTerminal=await facts();
          const installedBefore=await rows("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name");
          if(!integratedRelease)await db.batch(boundedMixedEffectiveRenewalReleaseReview().map(s=>db.prepare(s)));
          expect(await facts()).toEqual(beforeTerminal);
          if(integratedRelease)expect(await rows("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name")).toEqual(installedBefore);
          expect(await rows('SELECT id,player_id,clock_signed_order,tick FROM review_effective_renewal_release_sources ORDER BY id')).toEqual([{id,player_id:1,clock_signed_order:8,tick:31}]);
          expect(prior.current?.id).toBe(id);expect(prior.future).toBeNull();expect(prior.mandate?.id).toBe(e.acquiredMandateId);await db.batch(prior.guards);
          const terms19={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
          const q19={generation:gen,playerId:1,operationKey:renewalTransfer?'effective-renewal-transfer':'effective-renewal-release',consentDigest:h,action:renewalTransfer?{kind:'transfer' as const,terms:terms19}:{kind:'mutual_release' as const}};
          const r19={schema:'contract-facts-v2',generation:gen,playerId:1,kind:renewalTransfer?'transfer':'mutual_release',operationOrder:19,observedTick:31,worldRevision:33,consentDigest:h,oldContractId:id,oldMandateId:null,termClosure:{id,tick:31,order:19,kind:renewalTransfer?'transfer':'release',storage:'primary'},mandateClosure:null,newTerm:renewalTransfer?[1,'IT-2',31,19,2,112,100,40,100,200,'contract-draft-v1',e.acquiredMandateId,null]:null,newMandate:null,signingKey:renewalTransfer?'pc-clock:'+gen+':19:term':null,acquisitionKey:null};
          const close=async(mode='',result:unknown=r19)=>raw(19,q19.operationKey,q19,r19.kind,result,mode);
          const rejectTerminal=async(action:()=>Promise<unknown>)=>{const before=await facts();let error:unknown;try{await action()}catch(e){error=e}expect(error).toBeDefined();expect(String(error)).not.toMatch(/Expression tree is too large|SQLITE_ERROR: near|no such table|no such column/i);expect(await facts()).toEqual(before)};
          await rejectTerminal(async()=>db.batch([await raw(19,'terminal-forbidden-mandate',q16,r16.kind,{...r16,operationOrder:19})]));
          await rejectTerminal(()=>run("UPDATE player_signed_contracts SET clock_end_tick=31,clock_end_order=19,clock_end_event_order=19,clock_end_kind='release' WHERE id=?",id));
          await rejectTerminal(()=>run('UPDATE player_agent_mandates SET account_id=account_id WHERE id=?',e.acquiredMandateId));
          for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
           for(const wrong of [old,old+1,old+2])await rejectTerminal(async()=>db.batch([await close(mode,{...r19,oldContractId:wrong,termClosure:{...r19.termClosure,id:wrong}})]));
           await rejectTerminal(async()=>db.batch([await close(mode,{...r19,termClosure:{...r19.termClosure,storage:'override'}})]));
           await rejectTerminal(async()=>db.batch([db.prepare('DROP TRIGGER '+(renewalTransfer?'review_mixed_transfer_writer':'review_mixed_release_writer')),await close(mode)]));
           if(renewalTransfer){
            const same=[...r19.newTerm!];same[1]='IT-1';await rejectTerminal(async()=>db.batch([await close(mode,{...r19,newTerm:same})]));
            const wrongMandate=[...r19.newTerm!];wrongMandate[11]=mandate;await rejectTerminal(async()=>db.batch([await close(mode,{...r19,newTerm:wrongMandate})]));
            const future=[...r19.newTerm!];future[2]=32;future[3]=0;await rejectTerminal(async()=>db.batch([await close(mode,{...r19,newTerm:future})]));
           }
          }
          await run("UPDATE player_accounts SET status='disabled' WHERE id=?",target);
          await rejectTerminal(async()=>db.batch([await close()]));
          await run("UPDATE player_accounts SET status='active' WHERE id=?",target);
          await rejectTerminal(async()=>db.batch([db.prepare("CREATE TRIGGER review_renewal_release_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'renewal release fault'); END"),await close()]));
          const bytes=await rows('SELECT * FROM player_signed_contracts WHERE id=?',id);
          const edges=await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order');
          const qSign=(order:number)=>({generation:gen,playerId:1,operationKey:'effective-renewal-resign-'+order,consentDigest:h,action:{kind:'free_agent_sign' as const,terms:terms19}});
          const rSign=(order:number)=>({schema:'contract-facts-v2',generation:gen,playerId:1,kind:'free_agent_sign',operationOrder:order,observedTick:31,worldRevision:33,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[1,'IT-2',32,0,2,112,100,40,100,200,'contract-draft-v1',e.acquiredMandateId,null],newMandate:null,signingKey:'pc-clock:'+gen+':'+order+':term',acquisitionKey:null});
          const sign=async(order:number,mode='',result:unknown=rSign(order))=>raw(order,qSign(order).operationKey,qSign(order),'free_agent_sign',result,mode);
          if(effectiveResign)for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await rejectTerminal(async()=>db.batch([await sign(19,mode)]));
          await db.batch([await close()]);
          const rp=await verifyV2(db,gen,19);expect(rp.receipt).toEqual(r19);await db.batch(rp.guards);
          expect(await rows('SELECT * FROM player_signed_contracts WHERE id=?',id)).toEqual(bytes.map(row=>({...row,clock_end_tick:31,clock_end_order:19,clock_end_event_order:19,clock_end_kind:renewalTransfer?'transfer':'release'})));
          expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);
          const end=await prefix(db,{...winter,watermark:19}),released=await history(db,end,1);
          if(renewalTransfer){expect(rp.successorContractId).not.toBeNull();expect(released.current?.id).toBe(rp.successorContractId);expect(released.current?.clubKey).toBe('IT-2');expect(released.current?.start).toEqual({tick:31,order:19});expect(released.current?.end.tick).toBe(112)}else expect(released.current).toBeNull();expect(released.future).toBeNull();expect(released.mandate).toEqual(prior.mandate);await db.batch(released.guards);
          const atSeal=await history(db,end,1,{kind:'sealed',tick:31});expect(atSeal.current).toEqual(prior.current);expect(atSeal.future).toBeNull();await db.batch(atSeal.guards);
          expect((await read(db,gen,8)).receipt).toEqual(renewal);
          const rr=await prepareV2(db,q19,now*1000+20);expect(rr.kind).toBe('replay');await db.batch(rr.statements);
          for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await rejectTerminal(async()=>db.batch([await close(mode)]));
          if(integratedRelease){
           const q20={generation:gen,playerId:7,operationKey:'after-renewed-release-mandate',consentDigest:h,action:{kind:'mandate_acquire' as const,accountId:agent}};
           const r20={...r16,playerId:7,operationOrder:20,newMandate:[7,agent,31],acquisitionKey:'pc-clock:'+gen+':20:mandate'};
           await db.batch([await raw(20,q20.operationKey,q20,r20.kind,r20)]);
           const next=await verifyV2(db,gen,20);expect(next.receipt).toEqual(r20);await db.batch(next.guards);
           const tail=await prefix(db,{...winter,watermark:20}),other=await history(db,tail,7),same=await history(db,tail,1);
           expect(other.current?.id).toBe(1007);expect(other.mandate?.id).toBe(next.acquiredMandateId);await db.batch(other.guards);
           expect(same.current).toEqual(released.current);expect(same.future).toBeNull();expect(same.mandate).toEqual(released.mandate);await db.batch(same.guards);
           expect(await rows("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name")).toEqual(installedBefore);
           await db.batch((await verifyV2(db,gen,19)).guards);
           const replay20=await prepareV2(db,q20,now*1000+21);expect(replay20.kind).toBe('replay');await db.batch(replay20.statements);
           if(effectiveResign){
            const beforeSign=await rows('SELECT * FROM player_signed_contracts ORDER BY id'),mandatesBeforeSign=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
            const receipt=rSign(21);
            for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
             const wrong=[...receipt.newTerm];wrong[11]=mandate;await rejectTerminal(async()=>db.batch([await sign(21,mode,{...receipt,newTerm:wrong})]));
             const early=[...receipt.newTerm];early[2]=31;early[3]=21;await rejectTerminal(async()=>db.batch([await sign(21,mode,{...receipt,newTerm:early})]));
             await rejectTerminal(async()=>db.batch([db.prepare('DROP TRIGGER review_mixed_free_agent_writer'),await sign(21,mode)]));
            }
            await run("UPDATE player_accounts SET status='disabled' WHERE id=?",target);await rejectTerminal(async()=>db.batch([await sign(21)]));await run("UPDATE player_accounts SET status='active' WHERE id=?",target);
            await rejectTerminal(async()=>db.batch([db.prepare("CREATE TRIGGER review_effective_resign_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'effective re-sign fault'); END"),await sign(21)]));
            await db.batch([await sign(21)]);
            const proof21=await verifyV2(db,gen,21);expect(proof21.receipt).toEqual(receipt);await db.batch(proof21.guards);
            const after=await prefix(db,{...winter,watermark:21}),latest=await history(db,after,1);
            expect(latest.current).toBeNull();expect(latest.future?.id).toBe(proof21.successorContractId);expect(latest.future?.clubKey).toBe('IT-2');expect(latest.future?.start).toEqual({tick:32,order:0});expect(latest.future?.end.tick).toBe(112);expect(latest.mandate).toEqual(prior.mandate);await db.batch(latest.guards);
            const sealed21=await history(db,after,1,{kind:'sealed',tick:31});expect(sealed21.current).toEqual(prior.current);expect(sealed21.future).toBeNull();await db.batch(sealed21.guards);
            const signed=await rows('SELECT * FROM player_signed_contracts ORDER BY id');expect(signed.filter(row=>row.id!==proof21.successorContractId)).toEqual(beforeSign);expect(signed.length).toBe(beforeSign.length+1);
            expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandatesBeforeSign);
            expect(await rows("SELECT name,sql FROM sqlite_master WHERE type='trigger' ORDER BY name")).toEqual(installedBefore);
            await db.batch((await verifyV2(db,gen,19)).guards);expect((await read(db,gen,8)).receipt).toEqual(renewal);
            const replay21=await prepareV2(db,qSign(21),now*1000+22);expect(replay21.kind).toBe('replay');await db.batch(replay21.statements);
            for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await rejectTerminal(async()=>db.batch([await sign(21,mode)]));
            await rejectTerminal(async()=>db.batch([await sign(22)]));
           }
          }
         }

        }

       }

      }
     }
    }
   }
  }
 }
 expect(await rows('SELECT * FROM player_signed_contracts WHERE id=?',old)).toEqual(original);
 expect(await rows('SELECT * FROM economic_transactions ORDER BY 1')).toEqual(initial[7]);
 expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(precontract?initial[8].map(row=>({...row,day:32,revision:33})):initial[8]);
 expect(await rows('PRAGMA foreign_key_check')).toEqual([]);
}
