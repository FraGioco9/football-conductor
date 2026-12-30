import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalDatabase} from '../tools/operator-local.mts';
import {prepareSeason} from '../src/commands.ts';
import {resetWorld} from '../src/reset-world-command.ts';
import {captureRetainedOpeningEvidence,verifyRetainedOpeningEvidence,rebaseLocalRetainedPlayers} from '../src/opening-world-retained.ts';
import {readWorld} from '../src/world-repository.ts';
import * as snapshots from '../src/catalogue-snapshot.ts';
import {syntheticApproval} from './fixtures/synthetic-approval.ts';
import {openLocalOpeningRehearsal,buildLocalOpeningManifest} from '../tools/opening-world-local.mts';
import {previewPlayerGeneration,commitPlayerGeneration} from '../src/players-generation-command.ts';
import {readOpeningObservation} from '../src/opening-world-store.ts';
import {readLocalOpeningInventory} from '../src/opening-world-inventory.ts';
import {fundOpeningFixture} from './fixtures/opening-funding.ts';

test('committed prepare and idempotency outcome survive local D1 close and reopen',async()=>{
 const state=await mkdtemp(join(tmpdir(),'fc-prepare-persist-')),now=Math.floor(Date.now()/1000);
 const session={actor:{id:'fixture',email:'fixture@example.invalid'},digest:'c'.repeat(64),credentialVersion:1,csrfDigest:'d'.repeat(64),unified:{playerId:'fixture-player',sessionDigest:'c'.repeat(64),csrfDigest:'d'.repeat(64)}};
 let handle=await openLocalDatabase(state);
 try{
  await handle.db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(session.actor.id,session.actor.email,'synthetic',now).run();
  await handle.db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind('fixture-player',session.actor.email,'synthetic',1,now,'active',now,now).run();
  await handle.db.prepare('INSERT INTO player_admin_operator_links(player_account_id,legacy_admin_account_id,linked_at) VALUES(?,?,?)').bind('fixture-player',session.actor.id,now).run();
  await handle.db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)').bind(session.digest,'fixture-player',1,session.csrfDigest,now,now,now+1000).run();
  await handle.db.batch(['admin.access','admin.world.read','admin.world.write'].map(permission=>handle.db.prepare('INSERT INTO account_permissions(account_id,permission,granted_at) VALUES(?,?,?)').bind('fixture-player',permission,now)));
  const youth=await previewPlayerGeneration(handle.db,session,{options:{count:1,seed:'retained-reset-fixture',age:18,primaryNationality:'ITA',primaryPosition:'ST'}},now);
  await commitPlayerGeneration(handle.db,session,{draftId:youth.draftId,confirmation:'GENERATE PLAYERS'},now);
  const world=await readWorld(handle.db),command={expectedGeneration:world.generation,expectedRevision:0};
  const result=await prepareSeason(handle.db,session,command,'synthetic-persistence-01',await syntheticApproval(snapshots),now);
  await handle.close();handle=await openLocalDatabase(state);
  assert.deepEqual(await readWorld(handle.db),result.world);
  assert.deepEqual(await prepareSeason(handle.db,session,command,'synthetic-persistence-01',await syntheticApproval(snapshots),now),result);
  assert.equal((await handle.db.prepare('SELECT COUNT(*) AS n FROM admin_operations').first<{n:number}>())!.n,1);
  const evidence=await captureRetainedOpeningEvidence(handle.db);
  assert.equal(evidence.players.length,1);
  assert.equal(evidence.players[0].originalGeneration,world.generation);
  assert.deepEqual(await captureRetainedOpeningEvidence(handle.db),evidence);
  await assert.rejects(verifyRetainedOpeningEvidence(handle.db,evidence,'not-reset'),/fresh reset world/);
  const reset=await resetWorld(handle.db,session,{expectedGeneration:result.world.generation,expectedRevision:result.world.revision,confirmation:'RESET SEASON 0'},'retained-reset-fixture',now);
  await handle.close();handle=await openLocalDatabase(state);
  await assert.rejects(verifyRetainedOpeningEvidence(handle.db,{...evidence,idHighWater:evidence.idHighWater+1},reset.operationId),/digest/);
  await assert.rejects(verifyRetainedOpeningEvidence(handle.db,evidence,'not-reset'),/audit mismatch/);
  const preserved=await verifyRetainedOpeningEvidence(handle.db,evidence,reset.operationId);
  assert.equal(preserved.preservedPlayers,1);
  assert.equal(preserved.eligibleForAutomaticReuse,false);
  assert.equal(preserved.worldGeneration,reset.world.generation);
  const after=await readOpeningObservation(handle.db);
  assert.deepEqual(after.rows,[{id:evidence.players[0].id,fingerprint:evidence.players[0].fingerprint}]);
  assert.equal(after.rawRows[0].world_generation,evidence.players[0].originalGeneration);
  // Existing strict automatic-reuse policy must remain closed until reviewed integration.
  assert.equal((await readLocalOpeningInventory(handle.db)).players[0].readyForReuse,false);
  await assert.rejects(readLocalOpeningInventory(handle.db,{evidence,resetOperationId:reset.operationId}),/metadata must be rebased/);
  const rebased=await rebaseLocalRetainedPlayers(handle.db,session,evidence,reset.operationId,now);
  assert.equal(rebased.metadataRebased,true);
  assert.equal(rebased.alreadyRebased,false);
  assert.equal((await rebaseLocalRetainedPlayers(handle.db,session,evidence,reset.operationId,now)).alreadyRebased,true);
  const reviewed=await readLocalOpeningInventory(handle.db,{evidence,resetOperationId:reset.operationId});
  assert.equal(reviewed.players[0].readyForReuse,true);
  assert.equal(reviewed.players[0].hasSportingHistory,false);
  const changed=await readOpeningObservation(handle.db);
  assert.equal(changed.rawRows[0].world_generation,reset.world.generation);
  assert.deepEqual({...changed.rawRows[0],world_generation:after.rawRows[0].world_generation,entry_season:after.rawRows[0].entry_season},after.rawRows[0]);
  await assert.rejects(readLocalOpeningInventory(handle.db,{evidence,resetOperationId:'wrong'}),/audit mismatch/);
 }finally{await handle.close();await rm(state,{recursive:true,force:true})}
});

test('opening world local plan and receipts survive close/reopen without rematching existing youth', {timeout:180000},async()=>{
 const state=await mkdtemp(join(tmpdir(),'fc-opening-persist-')),now=Math.floor(Date.now()/1000);
 const session={actor:{id:'opening-restart-fixture',email:'opening-restart@example.invalid'},digest:'c'.repeat(64),credentialVersion:1,csrfDigest:'d'.repeat(64),unified:{playerId:'opening-restart-player',sessionDigest:'c'.repeat(64),csrfDigest:'d'.repeat(64)}};
 let setup:Awaited<ReturnType<typeof openLocalDatabase>>|undefined,run:Awaited<ReturnType<typeof openLocalOpeningRehearsal>>|undefined;
 try{
  setup=await openLocalDatabase(state);
  const db=setup.db;
  await db.prepare('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)').bind(session.actor.id,session.actor.email,'synthetic',now).run();
  await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind(session.unified.playerId,session.actor.email,'synthetic',1,now,'active',now,now).run();
  await db.prepare('INSERT INTO player_admin_operator_links(player_account_id,legacy_admin_account_id,linked_at) VALUES(?,?,?)').bind(session.unified.playerId,session.actor.id,now).run();
  await db.prepare('INSERT INTO player_sessions(token_digest,account_id,credential_version,csrf_digest,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?,?,?)').bind(session.digest,session.unified.playerId,1,session.csrfDigest,now,now,now+1000).run();
  await db.batch(['admin.access','admin.world.read','admin.world.write'].map(permission=>db.prepare('INSERT INTO account_permissions(account_id,permission,granted_at) VALUES(?,?,?)').bind(session.unified.playerId,permission,now)));
  const seed='local-restart-fixture',world=await readWorld(db),manifest=await buildLocalOpeningManifest(world,seed);
  assert.equal(manifest.clubs.length,320);assert.equal(manifest.clubs.filter(c=>c.active).length,256);assert.equal(manifest.slots.length,6400);
  const slot=manifest.slots.find(s=>['ITA','GER','ENG'].includes(s.primaryNationality)&&s.age<=19)!;assert.ok(slot);
  const preview=await previewPlayerGeneration(db,session,{options:{count:1,seed:'existing-youth-fixture',age:slot.age,primaryNationality:slot.primaryNationality,primaryPosition:slot.primaryPosition}},now);
  await commitPlayerGeneration(db,session,{draftId:preview.draftId,confirmation:'GENERATE PLAYERS'},now);
  const before=await readOpeningObservation(db);
  assert.equal(before.rows.length,1);
  await fundOpeningFixture(db,now);
  await setup.close();setup=undefined;
  run=await openLocalOpeningRehearsal(state);
  const plan=await run.prepare(seed);assert.equal(plan.reused,1);assert.equal(plan.newPlayers,6399);assert.equal(plan.batches,256);
  await assert.rejects(run.prepare(seed),/EEXIST/);
  // Crash/reopen after private plan creation, before the root transaction.
  await run.close();run=undefined;
  run=await openLocalOpeningRehearsal(state);
  const started=await run.start(session,now);assert.equal(started.completedSlots,0);
  assert.deepEqual(await run.start(session,now),started);
  await assert.rejects(run.start(session,now+1001));
  await assert.rejects(run.reconcile(),/opening population incomplete/);
  await assert.rejects(run.signNextClub(session,now),/opening population incomplete/);
  await assert.rejects(run.publish(session,now),/opening population incomplete/);
  const first=await run.step(session,now);assert.equal(first.completedSlots,25);
  await run.close();run=undefined;
  run=await openLocalOpeningRehearsal(state);
  assert.deepEqual(await run.inspect(),first);
  // Lost response/replayed start after a durable batch must not recreate the root,
  // recertify a changed catalogue, allocate IDs, or bypass live authorization.
  await assert.rejects(run.start(session,now+1001));
  assert.deepEqual(await run.start(session,now),first);
  assert.deepEqual(await run.inspect(),first);
  const second=await run.step(session,now);assert.equal(second.completedSlots,50);
  assert.equal(second.committedBatches,2);assert.equal(second.readyForReconciliation,false);
  await assert.rejects(run.reconcile(),/opening population incomplete/);
  await run.close();run=undefined;
  setup=await openLocalDatabase(state,{requireExisting:true,migrate:false});
  const after=await readOpeningObservation(setup.db);
  assert.deepEqual(after.rows.find(row=>row.id===before.rows[0].id),before.rows[0]);
  assert.equal(after.world.seasonNumber,0);
  assert.equal((await setup.db.prepare('SELECT COUNT(*) AS n FROM opening_world_runs').first<{n:number}>())!.n,3);
  await assert.rejects(setup.db.prepare("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(?,?,'IT-1',?,0,2,112,50,40,40,80,'contract-draft-v1',50,'fixture-locked-contract')").bind(before.rows[0].id,world.generation,now*1000).run(),/opening world staging lock/);
  await setup.close();setup=undefined;
  // Original input is required on reopen; a different seed must fail closed.
  const path=join(state,'opening-world-plan.private.json'),saved=JSON.parse(await readFile(path,'utf8'));
  await writeFile(path,JSON.stringify({...saved,seed:'tampered'}));
  run=await openLocalOpeningRehearsal(state);
  await assert.rejects(run.inspect(),/opening plan or canonical source changed|unallocated existing player/);
 }finally{try{if(run)await run.close();if(setup)await setup.close()}finally{await rm(state,{recursive:true,force:true})}}
});

// D12-F4: copy the entire CLOSED disposable local D1 persistence directory,
 // never restore individual tables, bypass triggers or touch a user database.
test('isolated progression checkpoint survives whole-database restore and resumes exactly once', {timeout:180000},async()=>{
 const root=await mkdtemp(join(tmpdir(),'fc-daily-restore-')),original=join(root,'original'),restored=join(root,'restored');
 const {setupDailyProgressionFixture}=await import('./fixtures/daily-progression.ts');
 const {initializePrivateProgression}=await import('../src/domain/progression/private-progression-repository.ts');
 const {appendIsolatedDestinationMember,commitIsolatedDestinationMember}=await import('../src/domain/progression/natural-event-repository.ts');
 const {openIsolatedDailyManifest,beginIsolatedDailyProcessing,beginIsolatedDailyReconciliation,reconcileIsolatedDailyPage,completeIsolatedDailyEvent,isolatedDailyCompletionGuard}=await import('../src/domain/progression/daily-event-manifest-repository.ts');
 let handle:Awaited<ReturnType<typeof openLocalDatabase>>|undefined;
 // Exact private evidence inventory from the quiescent synthetic database.
 const tables=[
 ['world_state','id'],['seasons','season_number'],['generated_players','id'],['player_generation_drafts','id'],
 ['player_signed_contracts','id'],['player_market_values','player_id'],['player_progression_state','player_id'],
 ['player_attribute_xp_state','player_id,attribute_id'],['player_progression_baselines','player_id'],
 ['player_progression_event_receipts','player_id,event_sequence'],['player_attribute_progression_history','player_id,event_id,attribute_id'],
 ['club_training_revisions','generation,club_key,revision'],['club_training_frozen_sessions','generation,club_key,season,day'],
 ['player_training_applied_sessions','player_id,event_id'],['progression_generation_pins','generation'],
 ['progression_daily_events','event_id'],['progression_daily_manifest','event_id,player_id'],
 ['progression_daily_reconciliation_evidence','event_id,player_id,proof_sequence']
 ] as const;
 const capture=async()=>Object.fromEntries(await Promise.all(tables.map(async ([name,order])=>[name,(await handle!.db.prepare('SELECT * FROM '+name+' ORDER BY '+order).all()).results])));
 try{
  handle=await openLocalDatabase(original);
  const {world,context,rules,training}=await setupDailyProgressionFixture(handle.db);
  for(const id of [2,3,6])await initializePrivateProgression(handle.db,id,world,context,1800000000000);
  const event=await openIsolatedDailyManifest(handle.db,world,context);
  for(const id of [1,2,3,6])await appendIsolatedDestinationMember(handle.db,id,world,context,rules,training);
  await beginIsolatedDailyProcessing(handle.db,world,context,rules,training);
  const first=await commitIsolatedDestinationMember(handle.db,1,world,context,rules,training);
  const before=await capture();
  await handle.close();handle=undefined;
  await cp(original,restored,{recursive:true,errorOnExist:true,force:false});
  handle=await openLocalDatabase(restored,{requireExisting:true,migrate:false});
  assert.deepEqual(await capture(),before);
  assert.deepEqual(await readWorld(handle.db),world);
  assert.deepEqual(await commitIsolatedDestinationMember(handle.db,1,world,context,rules,training),first);
  await assert.rejects(beginIsolatedDailyReconciliation(handle.db,world,context));
  await assert.rejects(handle.db.prepare('UPDATE world_state SET generation=? WHERE id=1').bind(crypto.randomUUID()).run());
  for(const id of [2,3,6])await commitIsolatedDestinationMember(handle.db,id,world,context,rules,training);
  await beginIsolatedDailyReconciliation(handle.db,world,context);
  await reconcileIsolatedDailyPage(handle.db,world,context);
  const complete=await completeIsolatedDailyEvent(handle.db,world,context);
  assert.equal(complete.eventId,event.eventId);assert.equal(complete.count,4);
  assert.equal((await handle.db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts').first<{n:number}>())!.n,4);
  const finished=await capture();
  await handle.close();handle=undefined;
  handle=await openLocalDatabase(restored,{requireExisting:true,migrate:false});
  assert.deepEqual(await capture(),finished);
  assert.deepEqual(await completeIsolatedDailyEvent(handle.db,world,context),complete);
  await handle.db.batch([isolatedDailyCompletionGuard(handle.db,world,complete.manifestRoot,complete.receiptRoot)]);
  await handle.close();handle=undefined;
  // The checkpoint origin is unchanged: no destructive restore or row import.
  handle=await openLocalDatabase(original,{requireExisting:true,migrate:false});
  assert.deepEqual(await capture(),before);
 }finally{try{await handle?.close()}finally{await rm(root,{recursive:true,force:true})}}
});

test('coefficient publications and live snapshots survive a whole-store copy and resume independently', async () => {
 const {readSportingCoefficients}=await import('../src/coefficient-read.ts');
 const {coefficientPublicationWrite,coefficientSnapshotWrite}=await import('../src/coefficient-storage.ts');
 const root=await mkdtemp(join(tmpdir(),'fc-coefficient-restore-'));
 const original=join(root,'original'), restored=join(root,'restored');
 const calendarHash='a'.repeat(64), archiveHash='b'.repeat(64);
 const countries=['BR','DE','ENG','ES','FR','IT','NL','PT'];
 let handle:Awaited<ReturnType<typeof openLocalDatabase>>|undefined;
 try{
  handle=await openLocalDatabase(original);
  const initial=await readWorld(handle.db);
  const generation=initial.generation;
  const seedSeason=async(season:number)=>{
   const {db}=handle!;
   await db.prepare('INSERT INTO seasons VALUES(?,?,?,?,?,1)')
    .bind(season,generation,calendarHash,calendarHash,'{}').run();
  };
  const publishDay=async(season:number,day:number,revision:number)=>{
   const {db}=handle!;
   const payload={schemaVersion:2 as const,simulationVersion:'temporary-lineup-v1' as const,
    generation,season,day,calendarHash,results:[]};
   const hash=await snapshots.canonicalHash(payload);
   const world={...initial,seasonNumber:season,day,revision,phase:'active' as const};
   const evidence={season,throughDay:day,clubs:countries.flatMap(countryId=>
    Array.from({length:32},(_,i)=>({clubId:`${countryId}-${i+1}`,countryId,
     domesticUnits:3000-i*80+day,internationalUnits:0}))),
    countries:countries.map(countryId=>({countryId,units:{numerator:0n,denominator:6n}}))};
   await db.batch([
    db.prepare(`INSERT INTO season_lineup_day_outcomes
     (season_number,generation,day,calendar_hash,simulation_version,outcome_hash,outcome_json,created_at)
     VALUES(?,?,?,?,?,?,?,1)`).bind(season,generation,day,calendarHash,payload.simulationVersion,hash,JSON.stringify(payload)),
    db.prepare("UPDATE world_state SET season_number=?,day=?,revision=?,phase='active' WHERE id=1").bind(season,day,revision),
    await coefficientSnapshotWrite(db,world,{payload,hash},evidence),
   ]);
  };
  await seedSeason(1);
  await publishDay(1,56,56);
  await handle.db.batch([
   handle.db.prepare('INSERT INTO season_archives VALUES(1,?,?,?,?,?,4082,56,54,1)')
    .bind(generation,calendarHash,calendarHash,calendarHash,archiveHash),
   handle.db.prepare("UPDATE world_state SET revision=57,phase='closed' WHERE id=1"),
   coefficientPublicationWrite(handle.db,{...initial,seasonNumber:1,day:56,revision:57,phase:'closed'},archiveHash),
  ]);
  await seedSeason(2);
  await publishDay(2,1,58);
  const official=await readSportingCoefficients(handle.db,{mode:'official'});
  const live=await readSportingCoefficients(handle.db,{mode:'live'});
  assert.deepEqual(official?.seasons,[1]);
  assert.deepEqual(live?.seasons,[2,1]);

  await handle.close();
  handle=undefined;
  await cp(original,restored,{recursive:true,errorOnExist:true,force:false});
  handle=await openLocalDatabase(restored,{requireExisting:true,migrate:false});
  assert.deepEqual(await readSportingCoefficients(handle.db,{mode:'official'}),official);
  assert.deepEqual(await readSportingCoefficients(handle.db,{mode:'live'}),live);
  await publishDay(2,2,59);
  const preseason=await readSportingCoefficients(handle.db,{mode:'live'});
  assert.equal(preseason?.day,2);
  assert.deepEqual(preseason?.clubs,live?.clubs,'Administrative days cannot create sporting points');
  // Day 13 is the first sporting day; the local fixture now provides verified
  // day evidence to exercise the live-ranking change, not administrative time.
  await publishDay(2,13,60);
  const resumed=await readSportingCoefficients(handle.db,{mode:'live'});
  assert.equal(resumed?.day,13);
  assert.notDeepEqual(resumed?.clubs,live?.clubs);
  assert.deepEqual((await readSportingCoefficients(handle.db,{mode:'official'}))?.clubs,official?.clubs);

  const {seedUnifiedOperator}=await import('./fixtures/unified-operator.ts');
  const now=Math.floor(Date.now()/1000);
  const {session}=await seedUnifiedOperator(handle.db,'coefficient-reset','coefficient-reset@example.invalid',now,'e'.repeat(64));
  const reset=await resetWorld(handle.db,session,{
   expectedGeneration:generation,expectedRevision:60,confirmation:'RESET SEASON 0',
  },'coefficient-restored-reset-0001',now);
  assert.notEqual(reset.world.generation,generation);
  assert.equal(await readSportingCoefficients(handle.db,{mode:'live'}),null);
  for(const table of ['sporting_coefficient_publications','sporting_coefficient_snapshots']){
   const count:{n:number}|null=await handle.db.prepare('SELECT COUNT(*) AS n FROM '+table).first<{n:number}>();
   assert.equal(count?.n,0);
  }

  await handle.close();
  handle=undefined;
  handle=await openLocalDatabase(original,{requireExisting:true,migrate:false});
  assert.deepEqual(await readSportingCoefficients(handle.db,{mode:'live'}),live);
 }finally{
  await handle?.close();
  await rm(root,{recursive:true,force:true});
 }
});
