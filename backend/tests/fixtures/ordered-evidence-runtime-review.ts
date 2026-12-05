import {prepareOrderedStructuralWriteCandidate as prepareWrite} from '../../src/ordered-contract-fact-plan.ts';
import {prepareOrderedOperationAdmission as admit,prepareOrderedDailyOrderPin as pin} from '../../src/ordered-contract-operation-fence.ts';
import {canonicalHash} from '../../src/catalogue-snapshot.ts';
import {expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../../src/database.ts';
import {loadApprovedSnapshot} from '../../src/approved-season-one.ts';
import {readOrderedContractEvidence as read} from '../../src/ordered-contract-evidence.ts';
import {receiptPairMigrationChain} from './receipt-pair.ts';

// Actual local Worker/D1 schema. This is a hypothetical activated READ
// fixture, not a writer/authority test or a forward activation migration.
export async function runOrderedEvidenceReview(reverse:boolean){
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 const chain=receiptPairMigrationChain(bindings.TEST_MIGRATIONS);
 // Historical negative control versus the real forward migration chain.
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],reverse?bindings.TEST_MIGRATIONS:chain.historical);
 const receiptFks=(await db.prepare('PRAGMA foreign_key_list(player_contract_clock_operations)').all()).results;
 expect(receiptFks.filter(f=>f.table==='pc_clock_fact_obligations').map(f=>[f.from,f.to])).toEqual(reverse?[['generation','generation'],['operation_order','operation_order']]:[]);
 const gen=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
 const batch=crypto.randomUUID(),owner=crypto.randomUUID(),now=1800000000,h='a'.repeat(64),player=1;
 const run=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args).run();
 const current={kind:'current'} as const,next={kind:'next'} as const,sealed={kind:'sealed',tick:0} as const;
 await run("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',1,'fixture','committed',?,?,?)",batch,gen,now,now+3600,now);
 await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,?)',player,batch,gen,JSON.stringify({id:player,age:22,retirement_age:40,career_status:'active'}),now);
 await run("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(?,?,'IT-1',?,0,1,56,125,40,100,200,'contract-draft-v1',125,'i52-baseline')",player,gen,now*1000);
 await run("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",owner,owner+'@example.invalid','fixture',now,now,now);
 await run('INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(?,?,?,0,?,?)',player,gen,owner,now*1000,'i52-baseline-mandate');
 const snapshot=await loadApprovedSnapshot();
 await run('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)',gen,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now);
 await run("UPDATE world_state SET season_number=1,day=0,phase='preparing',revision=1 WHERE id=1");
 const epoch="INSERT INTO player_contract_clock_epochs VALUES(?,0,1,?,?,'contract-clock-v2')";
 await expect(read(db,player,next)).rejects.toThrow('ordered_contract_evidence_unavailable');
 await expect(run(epoch,gen,h,now*1000)).rejects.toThrow('contract clock HOLD');
 // Only in the disposable test DB. Keep all other guards, especially the
 // legacy contract/mandate and financial protections, untouched.
 for(const name of ['player_contract_clock_epochs_hold_insert','player_contract_clock_operations_hold_insert','player_contract_day_cutoffs_hold_insert','pc_clock_fact_completions_storage_hold_insert','pc_clock_fact_obligations_storage_hold_insert'])
  await db.prepare('DROP TRIGGER '+name).run();
 await run(epoch,gen,h,now*1000);
 const d0=await read(db,player,next);
 expect(d0.current?.clubKey).toBe('IT-1');
 expect(d0.point).toEqual({tick:0,order:0});
 expect(d0.mandate?.accountId).toBe(owner);
 expect(d0.accountEligibleNow).toBe(false);
 await db.batch(d0.guards);
 await expect(read(db,player,current)).rejects.toThrow('ordered_contract_evidence_unavailable');
 await expect(read(db,player,sealed)).rejects.toThrow('ordered_contract_evidence_unavailable');
 await run("UPDATE world_state SET day=1,phase='active',revision=2 WHERE id=1");
 await expect(db.batch(d0.guards)).rejects.toThrow();
 await expect(read(db,player,current)).rejects.toThrow('ordered_contract_evidence_unavailable');
 await run("INSERT INTO player_contract_day_cutoffs VALUES(?,0,0,2,?,'contract-clock-v2')",gen,now*1000);
 const before=await read(db,player,current);
 expect(before.latestOrder).toBe(0);
 expect(before.current?.clubKey).toBe('IT-1');
 expect(before.accountEligibleNow).toBe(true);
 await db.batch(before.guards);
 const source={generation:gen,revision:2,seasonNumber:1,day:1,phase:'active' as const};
 const identity={generation:gen,playerId:player,operationKey:'i54-fresh',requestHash:h,kind:'transfer' as const};
 const initial=await admit(db,identity);
 expect(initial.kind).toBe('fresh');
 if(initial.kind!=='fresh')throw Error('expected fresh admission');
 expect(initial.operationOrder).toBe(1);
 await db.batch(initial.guards);
 const pinBefore=await pin(db,source);
 expect(pinBefore.latestOrder).toBe(0);
 expect(pinBefore.destinationTick).toBe(1);
 await db.batch(pinBefore.guards);
 // PC-F1 I5.4 structural write planning only. On the actual schema, even
 // after hypothetical epoch seeding, there is no fact writer. A candidate
 // batch must fail atomically, not leave behind a receipt or a completion.
 const structural={generation:gen,playerId:player,operationKey:'i54-structural-release',consentDigest:h,action:{kind:'mutual_release' as const}};
 const preparedWrite=await prepareWrite(db,structural,now*1000);
 expect(preparedWrite.kind).toBe('fresh');
 expect(preparedWrite.result.termClosure).toEqual({id:before.current?.id,tick:0,order:1,kind:'release',storage:'primary'});
 await expect(db.batch(preparedWrite.statements)).rejects.toThrow();
 expect((await db.prepare('SELECT COUNT(*) AS n FROM player_contract_clock_operations').first<{n:number}>())?.n).toBe(0);
 expect((await db.prepare('SELECT COUNT(*) AS n FROM pc_clock_fact_completions').first<{n:number}>())?.n).toBe(0);
 expect((await read(db,player,current)).current).toEqual(before.current);
 // A separately restored receipt HOLD also rejects the same candidate.
 await db.prepare("CREATE TRIGGER player_contract_clock_operations_hold_insert BEFORE INSERT ON player_contract_clock_operations BEGIN SELECT RAISE(ABORT,'contract clock HOLD'); END").run();
 await expect(db.batch(preparedWrite.statements)).rejects.toThrow('contract clock HOLD');
 await db.prepare('DROP TRIGGER player_contract_clock_operations_hold_insert').run();
 await db.batch(before.guards);
 const op="INSERT INTO player_contract_clock_operations VALUES(?,?,?,?,0,2,?,'mutual_release','{}',?)";
 // Synthetic unrelated operation anchors; this reader does not authenticate
 // result_json or the writer's facts. No real release/finance is performed.
 const paired=[db.prepare('INSERT INTO pc_clock_fact_completions VALUES(?,1)').bind(gen),db.prepare('INSERT INTO pc_clock_fact_obligations VALUES(?,1)').bind(gen)];
 if(reverse){
  // The new storage rejects the orphan at commit, not merely at read time.
  const receipt=()=>db.prepare(op).bind(gen,1,'i52-op-1',h,now*1000,h);
  await expect(db.batch([receipt()])).rejects.toThrow();
  for(const t of ['player_contract_clock_operations','pc_clock_fact_obligations','pc_clock_fact_completions'])
   expect((await db.prepare('SELECT COUNT(*) AS n FROM '+t).first<{n:number}>())?.n).toBe(0);
  expect((await read(db,player,current)).latestOrder).toBe(0);
  await db.batch(before.guards);
  await db.batch([receipt(),...paired]);
 }else{
  // Preserve the negative reader proof against the original 0059/0062 schema.
  await run(op,gen,1,'i52-op-1',h,now*1000,h);
  await expect(read(db,player,current)).rejects.toThrow('ordered_contract_evidence_unavailable');
  await expect(db.batch(before.guards)).rejects.toThrow();
  await db.batch(paired);
 }
 const after=await read(db,player,current);
 expect(after.world.revision).toBe(before.world.revision);
 expect(after.latestOrder).toBe(1);
 expect((await read(db,player,sealed)).watermark).toBe(0);
 await expect(db.batch(before.guards)).rejects.toThrow();
 await db.batch(after.guards);
 await run("UPDATE player_accounts SET status='disabled' WHERE id=?",owner);
 await expect(db.batch(after.guards)).rejects.toThrow();
 const disabled=await read(db,player,current);
 expect(disabled.mandate?.accountId).toBe(owner);
 expect(disabled.accountEligibleNow).toBe(false);
 expect((await read(db,player,sealed)).mandate?.accountId).toBe(owner);
 // Original approved 0061 guards remain installed. Admit a genuine
 // Pending F4 header with canonical source coordinates and population.
 await expect(db.batch(initial.guards)).rejects.toThrow();
 await expect(db.batch(pinBefore.guards)).rejects.toThrow();
 const result={playerId:player,closed:7};
 const resultDigest=await canonicalHash(result);
 const replayIdentity={...identity,operationKey:'i54-replay'};
 await db.batch([
  db.prepare("INSERT INTO player_contract_clock_operations VALUES(?,2,?,?,0,2,?,'transfer',?,?)").bind(gen,replayIdentity.operationKey,h,now*1000,JSON.stringify(result),resultDigest),
  db.prepare('INSERT INTO pc_clock_fact_completions VALUES(?,2)').bind(gen),
  db.prepare('INSERT INTO pc_clock_fact_obligations VALUES(?,2)').bind(gen)
 ]);
 const fresh=await admit(db,identity);
 const pinLatest=await pin(db,source);
 expect(fresh.kind).toBe('fresh');
 expect(pinLatest.latestOrder).toBe(2);
 await db.batch([...fresh.guards,...pinLatest.guards]);
 await run('INSERT INTO progression_generation_pins VALUES(?,?,?,?,?)',gen,'fixture','fixture',h,h);
 const eventId=JSON.stringify(['progression-daily-v1',gen,1,2]);
 await db.batch([...pinLatest.guards,db.prepare('INSERT INTO progression_daily_events(event_id,generation,season,day,source_revision,scope_hash,expected_count,source_snapshot_json,source_participants_hash,source_rules_hash) VALUES(?,?,1,2,2,?,1,?,?,?)').bind(eventId,gen,h,JSON.stringify(snapshot),snapshot.participantsHash,snapshot.rulesHash)]);
 await expect(db.batch(fresh.guards)).rejects.toThrow();
 await expect(admit(db,identity)).rejects.toThrow('ordered_operation_admission_stale_or_locked');
 await expect(pin(db,source)).rejects.toThrow('ordered_daily_admission_stale_or_locked');
 const replay=await admit(db,replayIdentity);
 expect(replay.kind).toBe('replay');
 if(replay.kind!=='replay')throw Error('expected replay');
 expect(replay.result).toEqual(result);
 await db.batch(replay.guards);
 await expect(admit(db,{...replayIdentity,requestHash:'b'.repeat(64)})).rejects.toThrow('ordered_operation_idempotency_conflict');
 expect((await db.prepare('SELECT COUNT(*) AS n FROM player_contract_clock_operations').first<{n:number}>())?.n).toBe(2);
 expect((await db.prepare("SELECT COUNT(*) AS n FROM payroll_canonical_proofs").first<{n:number}>())?.n).toBe(0);
 expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
 // A receipt with V3 schema (even without its required term event) must
 // never be projected by this V2 structural reader. This intentionally
 // malformed disposable history is not a V3 writer or authorization.
 const beforeV3=await read(db,player,current);
 await db.batch(beforeV3.guards);
 const v3=JSON.stringify({schema:'contract-renewal-facts-v3'});
 await db.batch([
  db.prepare("INSERT INTO player_contract_clock_operations VALUES(?,3,?,?,0,2,?,'renewal',?,?)").bind(gen,'i52-v3-reader-hold',h,now*1000,v3,await canonicalHash(JSON.parse(v3))),
  db.prepare('INSERT INTO pc_clock_fact_completions VALUES(?,3)').bind(gen),
  db.prepare('INSERT INTO pc_clock_fact_obligations VALUES(?,3)').bind(gen)
 ]);
 for(const target of [current,next,sealed])await expect(read(db,player,target)).rejects.toThrow('ordered_contract_evidence_unavailable');
 await expect(db.batch(beforeV3.guards)).rejects.toThrow();
 expect((await db.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
}
