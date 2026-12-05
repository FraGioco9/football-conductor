import {expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../../src/database.ts';
import {loadApprovedSnapshot} from '../../src/approved-season-one.ts';
import {hashText} from '../../src/auth.ts';
import {canonicalHash} from '../../src/catalogue-snapshot.ts';
import {abortUnless} from '../../src/atomic-guard.ts';
import {readOrderedContractEvidence as read} from '../../src/ordered-contract-evidence.ts';
import {prepareOrderedStructuralWriteCandidate as prepareWrite,type StructuralRequest} from '../../src/ordered-contract-fact-plan.ts';
import {prepareOrderedOrdinaryLineageEvidence as normalize} from '../../src/ordered-renewal-normalization.ts';
import {prepareOrderedOperationPrefix} from '../../src/ordered-operation-prefix.ts';
import {prepareOrderedPlayerHistory} from '../../src/ordered-player-history.ts';
import {prepareOrderedCutoffChain} from '../../src/ordered-cutoff-chain.ts';
import {prepareOrderedDailyOrderPin as pin} from '../../src/ordered-contract-operation-fence.ts';
import {ordinaryWriterReviewGzip} from './ordinary-writer-review.ts';
import {checkpointFactFences} from './checkpoint-history-fences.ts';
import {receiptPairMigrationChain} from './receipt-pair.ts';

const approvedDigest='e0d1b969a7920eaa5c59cec19ce2ada6c690ca11f2774491ead374a50ee8678b';
async function exactReviewStatements(){
 const bytes=Uint8Array.from(atob(ordinaryWriterReviewGzip),c=>c.charCodeAt(0));
 const decoded=await new Response(new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'))).text();
 const sql:unknown=JSON.parse(decoded);
 if(!Array.isArray(sql)||sql.length!==37||!sql.every(s=>typeof s==='string'&&s.trimEnd().endsWith(';'))||
    await hashText(sql.join(''))!==approvedDigest)throw Error('ordinary writer review digest or statement boundaries mismatch');
 return sql as string[];
}

// Owner-approved isolated review only. Full repository migration chain,
// including 0061/0062; synthetic S1/D33 coordinates, NOT a certified sporting
// history or actual opening world. The review SQL is not an active migration.
export async function runOrdinaryWriterReview(reverse:boolean){
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 const chain=receiptPairMigrationChain(bindings.TEST_MIGRATIONS);
 // Historical negative control versus the real forward migration chain.
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],reverse?bindings.TEST_MIGRATIONS:chain.historical);
 const receiptFks=(await db.prepare('PRAGMA foreign_key_list(player_contract_clock_operations)').all()).results;
 expect(receiptFks.filter(f=>f.table==='pc_clock_fact_obligations').map(f=>[f.from,f.to])).toEqual(reverse?[['generation','generation'],['operation_order','operation_order']]:[]);
 const gen=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
 const batch=crypto.randomUUID(),agentA=crypto.randomUUID(),agentB=crypto.randomUUID(),now=1800000000,h='a'.repeat(64);
 const run=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args).run();
 const rows=async(sql:string,...args:unknown[])=>(await db.prepare(sql).bind(...args).all()).results;
 const count=async(table:string)=>(await db.prepare('SELECT COUNT(*) AS n FROM '+table).first<{n:number}>())!.n;
 const factTables=['player_signed_contracts','player_agent_mandates','player_contract_clock_operations','pc_clock_fact_obligations','pc_clock_fact_completions','player_contract_clock_renewal_overrides'];
 const facts=async()=>Promise.all(factTables.map(t=>rows('SELECT * FROM '+t+' ORDER BY 1,2')));
 const rejectUnchanged=async(action:()=>Promise<unknown>)=>{const before=await facts();await expect(action()).rejects.toThrow();expect(await facts()).toEqual(before)};
 const current={kind:'current'} as const,next={kind:'next'} as const,sealed={kind:'sealed',tick:32} as const;
 await run("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',5,'fixture','committed',?,?,?)",batch,gen,now,now+3600,now);
 for(let player=1;player<=5;player++)await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,?)',player,batch,gen,JSON.stringify({id:player,age:22,retirement_age:40,career_status:'active'}),now);
 const legacySign=(p:number)=>run("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(?,?,'IT-1',?,0,1,56,125,40,100,200,'contract-draft-v1',125,?)",p,gen,now*1000,'review-legacy-'+p);
 for(let p=1;p<=4;p++)await legacySign(p);
 for(const a of [agentA,agentB])await run("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",a,a+'@example.invalid','fixture',now,now,now);
 const snapshot=await loadApprovedSnapshot();
 await run('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)',gen,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now);
 await run("UPDATE world_state SET season_number=1,day=0,phase='preparing',revision=1 WHERE id=1");
 // Intentionally synthetic fixture clock, before the hypothetical epoch:
 // no claim of actual D1-D33 sporting results or funded payroll.
 await run("UPDATE world_state SET day=33,phase='active',revision=34 WHERE id=1");
 const original=await facts(),journal=await rows('SELECT * FROM economic_transactions ORDER BY id'),world=await rows('SELECT * FROM world_state');
 const sql=await exactReviewStatements();
 await db.batch(sql.map(s=>db.prepare(s)));
 expect(await facts()).toEqual(original);
 // Pre-epoch legacy behavior still works, while metadata remains held.
 await legacySign(5);
 await rejectUnchanged(()=>run("UPDATE player_signed_contracts SET clock_signed_order=1,closed_tick=32,close_reason='release' WHERE player_id=5"));
 await run("UPDATE player_signed_contracts SET closed_tick=32,close_reason='release' WHERE player_id=5");
 expect((await rows('SELECT closed_tick,close_reason FROM player_signed_contracts WHERE player_id=5'))[0]).toMatchObject({closed_tick:32,close_reason:'release'});
 const epoch="INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,?,'contract-clock-v2')";
 await expect(run(epoch,gen,h,now*1000)).rejects.toThrow('contract clock HOLD');
 await expect(run("INSERT INTO player_contract_day_cutoffs VALUES(?,0,0,2,?,'contract-clock-v2')",gen,now*1000)).rejects.toThrow('contract clock HOLD');
 // Only in this disposable DB, remove precisely these two INSERT HOLD
 // triggers to seed a hypothetical epoch and 33 artificial day seals.
 // The approved SQL itself keeps both installed.
 for(const name of ['player_contract_clock_epochs_hold_insert','player_contract_day_cutoffs_hold_insert'])await run('DROP TRIGGER '+name);
 await run(epoch,gen,h,now*1000);
 await db.batch(Array.from({length:33},(_,tick)=>db.prepare("INSERT INTO player_contract_day_cutoffs VALUES(?,?,0,?,?,'contract-clock-v2')").bind(gen,tick,tick+2,now*1000)));
 // Synthetic fence anchor only: this fixture has no authenticated opening
 // baseline. Install the same test-only triggers used by the SQLite suite
 // against actual migrated D1 tables before executing the approved writer.
 await db.batch([
  db.prepare('CREATE TABLE pc_review_checkpoints(generation TEXT NOT NULL,sequence INTEGER NOT NULL,digest TEXT NOT NULL,checkpoint_json TEXT NOT NULL,population_high_id INTEGER NOT NULL,PRIMARY KEY(generation,sequence,digest))'),
  db.prepare('CREATE TABLE pc_review_checkpoint_completions(generation TEXT NOT NULL,sequence INTEGER NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(generation,sequence,digest))'),
  db.prepare('INSERT INTO pc_review_checkpoints VALUES(?,1,?,?,5)').bind(gen,h,JSON.stringify({scope:{watermark:0},lastSeal:[32,0,34,now*1000]})),
  db.prepare('INSERT INTO pc_review_checkpoint_completions VALUES(?,1,?)').bind(gen,h),
  // An unrelated completed generation with a larger sequence/watermark
  // must not shadow the current synthetic anchor or stop legitimate writes.
  db.prepare('INSERT INTO pc_review_checkpoints VALUES(?,99,?,?,99999)').bind('00000000-0000-4000-8000-000000000099',h,JSON.stringify({scope:{watermark:99999},lastSeal:[99999,0,34,now*1000]})),
  db.prepare('INSERT INTO pc_review_checkpoint_completions VALUES(?,99,?)').bind('00000000-0000-4000-8000-000000000099',h)
 ]);
 const fenceSql=checkpointFactFences();await db.batch(fenceSql.map(s=>db.prepare(s)));
 expect(await rows("SELECT name FROM sqlite_master WHERE type='trigger' AND name GLOB 'review_fence_*'")).toHaveLength(fenceSql.length);
 const request=(playerId:number,operationKey:string,action:StructuralRequest['action']):StructuralRequest=>({generation:gen,playerId,operationKey,consentDigest:h,action});
 const terms=(clubKey:string,durationSeasons=1)=>({clubKey,durationSeasons,annualSalaryCc:125,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:125});
 const time=now*1000+1;
 const prepare=(q:StructuralRequest)=>prepareWrite(db,q,time);
 const execute=async(q:StructuralRequest)=>{const a=await prepare(q);if(a.kind!=='fresh')throw Error('expected fresh receipt');await db.batch(a.statements);return a};
 const raw=(a:Awaited<ReturnType<typeof execute>>,q:StructuralRequest,mode='',result=a.result,digest=a.resultDigest)=>run('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)',gen,result.operationOrder,q.operationKey,a.requestHash,result.observedTick,result.worldRevision,time,result.kind,JSON.stringify(result),digest);
 await rejectUnchanged(()=>run("UPDATE player_signed_contracts SET closed_tick=32,close_reason='release' WHERE player_id=4"));
 await rejectUnchanged(()=>run("UPDATE player_signed_contracts SET clock_end_tick=32,clock_end_order=1,clock_end_event_order=1,clock_end_kind='release' WHERE player_id=4"));
 await rejectUnchanged(()=>run('INSERT INTO pc_clock_fact_completions VALUES(?,1)',gen));
 await rejectUnchanged(()=>run('INSERT INTO pc_clock_fact_obligations VALUES(?,1)',gen));
 const pre=request(1,'review-precontract',{kind:'precontract_sign',terms:terms('IT-2')});
 const preReceipt=await execute(pre);
 expect((await read(db,1,current)).current?.clubKey).toBe('IT-1');
 expect((await read(db,1,current)).future?.start).toEqual({tick:56,order:0});
 await rejectUnchanged(()=>prepare(request(1,'review-conflict',{kind:'renewal',terms:terms('IT-1',2)})));
 await execute(request(1,'review-release',{kind:'mutual_release'}));
 expect((await read(db,1,current)).current).toBeNull();
 expect((await read(db,1,current)).future?.start.tick).toBe(56);
 await execute(request(1,'review-dissolve',{kind:'precontract_dissolve'}));
 expect((await read(db,1,current)).future).toBeNull();
 await execute(request(1,'review-free-agent',{kind:'free_agent_sign',terms:terms('IT-3')}));
 expect((await read(db,1,current)).current).toBeNull();
 expect((await read(db,1,next)).current?.clubKey).toBe('IT-3');
 const renewal=request(2,'review-renewal',{kind:'renewal',terms:terms('IT-1',2)});
 const renewed=await execute(renewal);
 expect((await read(db,2,next)).current?.end.tick).toBe(112);
 const override=await execute(request(2,'review-renewal-release',{kind:'mutual_release'}));
 expect(override.result.termClosure?.storage).toBe('override');
 expect((await read(db,2,current)).current).toBeNull();
 expect(await count('player_contract_clock_renewal_overrides')).toBe(1);
 await execute(request(3,'review-transfer',{kind:'transfer',terms:terms('IT-2')}));
 await execute(request(3,'review-agent-acquire',{kind:'mandate_acquire',accountId:agentA}));
 await execute(request(3,'review-agent-transfer',{kind:'mandate_transfer',accountId:agentB}));
 const historical=await read(db,3,sealed),live=await read(db,3,current);
 expect(historical.current?.clubKey).toBe('IT-1');expect(historical.mandate).toBeNull();
 expect(live.current?.clubKey).toBe('IT-2');expect(live.mandate?.accountId).toBe(agentB);expect(live.latestOrder).toBe(9);
 // An old valid replay must survive a later closure/override; never
 // append facts or recompute historical entitlement on replay.
 for(const q of [pre,renewal]){const replay=await prepare(q);expect(replay.kind).toBe('replay');const before=await facts();await db.batch(replay.statements);expect(await facts()).toEqual(before)}
 for(const mode of ['OR REPLACE','OR IGNORE','OR FAIL'])await rejectUnchanged(()=>raw(preReceipt,pre,mode));
 await rejectUnchanged(()=>run('UPDATE player_signed_contracts SET annual_salary_cc=126 WHERE player_id=3'));
 await rejectUnchanged(()=>run('DELETE FROM pc_clock_fact_completions WHERE operation_order=1'));
 const late=request(4,'review-late-check',{kind:'renewal',terms:terms('IT-1',2)});
 const candidate=await prepare(late);if(candidate.kind!=='fresh')throw Error('expected fresh rollback fixture');
 const malformed=structuredClone(candidate.result);malformed.newTerm![6]=126;
 const digest=await canonicalHash(malformed);
 for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE'])await rejectUnchanged(()=>raw(candidate,late,mode,malformed,digest));
 await rejectUnchanged(()=>db.batch([...candidate.statements,abortUnless(db,'SELECT 1 WHERE 0',[])]));
 if(reverse){
  // Fault injection: remove the exact INSERT-owned writer in the same
  // transaction as a valid raw receipt. No caller postcondition is used:
  // the reverse deferred FK alone must reject the incomplete commit.
  const writerBefore=await rows("SELECT sql FROM sqlite_master WHERE name='pc_review_apply'");
  expect(writerBefore).toHaveLength(1);
  for(const mode of ['','OR FAIL','OR IGNORE','OR REPLACE']){
   const receipt=db.prepare('INSERT '+mode+' INTO player_contract_clock_operations VALUES(?,?,?,?,?,?,?,?,?,?)').bind(gen,candidate.result.operationOrder,late.operationKey,candidate.requestHash,candidate.result.observedTick,candidate.result.worldRevision,time,candidate.result.kind,JSON.stringify(candidate.result),candidate.resultDigest);
   await rejectUnchanged(()=>db.batch([db.prepare('DROP TRIGGER pc_review_apply'),receipt]));
   expect(await rows("SELECT sql FROM sqlite_master WHERE name='pc_review_apply'")).toEqual(writerBefore);
  }
  expect(await rows('PRAGMA foreign_key_check')).toEqual([]);
 }
 expect(await count('player_contract_clock_operations')).toBe(9);
 expect(await count('pc_clock_fact_obligations')).toBe(9);
 expect(await count('pc_clock_fact_completions')).toBe(9);
 expect(renewed.result.operationOrder).toBe(5);
 // Reconstruct each v2 request from the actual receipt-owned facts, even
 // after later closures. Normalization preserves original history, not live affiliation.
 const evidence=await Promise.all(Array.from({length:9},(_,i)=>normalize(db,gen,i+1)));
 const persisted=await facts();
 for(const e of evidence){expect(e.version).toBe('v2');await db.batch(e.guards)}
 expect(await facts()).toEqual(persisted);
 expect(evidence.map(e=>e.playerId)).toEqual([1,1,1,1,2,2,3,3,3]);
 expect(evidence.map(e=>e.event?.kind??null)).toEqual([null,'close','close',null,'renewal','close','close',null,null]);
 expect(evidence[4].event).toEqual({kind:'renewal',oldId:renewed.result.oldContractId,newId:evidence[4].successorContractId,order:5,tick:32});
 expect(evidence[5].event).toEqual({kind:'close',termId:override.result.oldContractId,reason:'release',order:6,tick:32});
 expect(evidence[4].successorContractId).not.toBeNull();
 // Audit the entire actual v2 prefix, including the two mandate operations.
 const prefixScope={generation:gen,revision:34,seasonNumber:1,day:33,phase:'active' as const,watermark:9};
 const prefix=await prepareOrderedOperationPrefix(db,prefixScope);
 await db.batch(prefix.guards);
 const cutoffChain=await prepareOrderedCutoffChain(db,prefix);
 expect(cutoffChain.cutoffs).toHaveLength(33);
 expect(cutoffChain.cutoffs.map(c=>c[1])).toEqual(Array(33).fill(0));
 expect(cutoffChain.cutoffs[32].slice(0,3)).toEqual([32,0,34]);
 await db.batch(cutoffChain.guards);
 expect(prefix.operations).toHaveLength(9);
 expect(prefix.operations.map(o=>o.version)).toEqual(Array(9).fill('v2'));
 expect(prefix.operations.filter(o=>o.version!=='boundary-v1').map(o=>o.acquiredMandateId)).toEqual([null,null,null,null,null,null,null,evidence[7].acquiredMandateId,evidence[8].acquiredMandateId]);
 expect(evidence[7].acquiredMandateId).not.toBeNull();
 expect(evidence[8].closedMandateId).toBe(evidence[7].acquiredMandateId);
 expect(evidence[8].acquiredMandateId).not.toBe(evidence[7].acquiredMandateId);
 expect((await prepareOrderedOperationPrefix(db,prefixScope)).digest).toBe(prefix.digest);
 // Independently enumerate each actual signed-term/mandate set and replay the
 // certified global receipt stream, including the historic sealed day.
 for(const playerId of [1,2,3,4]){
  const projected=await prepareOrderedPlayerHistory(db,prefix,playerId);
  const old=await read(db,playerId,current);
  expect(projected.current).toEqual(old.current);
  expect(projected.future).toEqual(old.future);
  expect(projected.mandate).toEqual(old.mandate);
  await db.batch(projected.guards);
 }
 const sealedHistory=await prepareOrderedPlayerHistory(db,prefix,3,sealed);
 expect(sealedHistory.current).toEqual(historical.current);
 expect(sealedHistory.mandate).toEqual(historical.mandate);
 expect(sealedHistory.watermark).toBe(0);
 await db.batch(sealedHistory.guards);
 // Player 5 intentionally has a synthetic legacy closure after epoch tick 0.
 // It cannot be silently incorporated as certified pre-epoch history.
 await expect(prepareOrderedPlayerHistory(db,prefix,5)).rejects.toThrow();
 await expect(prepareOrderedPlayerHistory(db,prefix,99)).rejects.toThrow();
 for(const bad of [{...prefixScope,watermark:8},{...prefixScope,watermark:10},{...prefixScope,revision:35},{...prefixScope,watermark:129}])await expect(prepareOrderedOperationPrefix(db,bad)).rejects.toThrow();
 expect(await facts()).toEqual(persisted);
 // Try bypassing immutable rows with a *different* explicit primary key
 // while reusing the actual UNIQUE signing/acquisition key. Also probe
 // direct writes to completed receipt-owned closure/override facts.
 for(const action of [
  ()=>run("INSERT OR REPLACE INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,clock_signed_order,clock_start_order) SELECT 99999,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,signed_mandate_id,ai_demand_cc,signing_key,clock_signed_order,clock_start_order FROM player_signed_contracts WHERE world_generation=? AND clock_signed_order=7",gen),
  ()=>run("INSERT OR REPLACE INTO player_agent_mandates(id,player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key,clock_start_order) SELECT 99999,player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key,clock_start_order FROM player_agent_mandates WHERE world_generation=? AND clock_start_order=9",gen),
  ()=>run("UPDATE player_contract_clock_renewal_overrides SET end_tick=end_tick+1 WHERE generation=?",gen),
  ()=>run("INSERT OR REPLACE INTO pc_clock_fact_obligations SELECT * FROM pc_clock_fact_obligations WHERE generation=? AND operation_order=1",gen),
  ()=>run("INSERT OR REPLACE INTO pc_clock_fact_completions SELECT * FROM pc_clock_fact_completions WHERE generation=? AND operation_order=1",gen)
 ])await rejectUnchanged(action);
 const sealsBefore=await rows('SELECT * FROM player_contract_day_cutoffs ORDER BY tick');
 await expect(run("UPDATE player_contract_day_cutoffs SET sealed_at_ms=sealed_at_ms+1 WHERE generation=? AND tick=0",gen)).rejects.toThrow();
 await expect(run("INSERT OR REPLACE INTO player_contract_day_cutoffs SELECT * FROM player_contract_day_cutoffs WHERE generation=? AND tick=0",gen)).rejects.toThrow();
 expect(await rows('SELECT * FROM player_contract_day_cutoffs ORDER BY tick')).toEqual(sealsBefore);
 const playersBefore=await rows('SELECT * FROM generated_players ORDER BY id');
 await expect(run("UPDATE generated_players SET created_at=created_at+1 WHERE id=4")).rejects.toThrow();
 expect(await rows('SELECT * FROM generated_players ORDER BY id')).toEqual(playersBefore);
 await expect(normalize(db,gen,10)).rejects.toThrow();
 await expect(normalize(db,'00000000-0000-4000-8000-000000000002',1)).rejects.toThrow();

 // Actual 0061 admission: an immutable Pending destination header blocks
 // both the planner/CAS and the raw receipt-owned structural writer.
 const orderPin=await pin(db,{generation:gen,revision:34,seasonNumber:1,day:33,phase:'active'});
 expect(orderPin.latestOrder).toBe(9);
 await run('INSERT INTO progression_generation_pins VALUES(?,?,?,?,?)',gen,'fixture','fixture',h,h);
 const eventId=JSON.stringify(['progression-daily-v1',gen,1,34]);
 await db.batch([...orderPin.guards,db.prepare('INSERT INTO progression_daily_events(event_id,generation,season,day,source_revision,scope_hash,expected_count,source_snapshot_json,source_participants_hash,source_rules_hash) VALUES(?,?,1,34,34,?,5,?,?,?)').bind(eventId,gen,h,JSON.stringify(snapshot),snapshot.participantsHash,snapshot.rulesHash)]);
 await rejectUnchanged(()=>db.batch(candidate.statements));
 await rejectUnchanged(()=>raw(candidate,late));
 await rejectUnchanged(()=>prepare(late));
 await expect(run("UPDATE world_state SET day=34,revision=35 WHERE id=1")).rejects.toThrow();
 const oldReplay=await prepare(pre);expect(oldReplay.kind).toBe('replay');await db.batch(oldReplay.statements);
 expect(await rows('SELECT * FROM world_state')).toEqual(world);
 expect(await rows('SELECT * FROM economic_transactions ORDER BY id')).toEqual(journal);
 expect(await count('payroll_canonical_proofs')).toBe(0);
 expect(await count('player_contract_day_cutoffs')).toBe(33);
 console.log('PC_F1_I54_EXACT_ORDINARY_REVIEW',JSON.stringify({digest:approvedDigest,statements:sql.length,ordinaryKinds:8,operations:9,cutoffs:33,historyFenceTriggers:fenceSql.length,reverseDeferredReceiptFK:reverse,worldUnchanged:true,journalUnchanged:true,reviewOnly:true}));
}
