// Exceptional full-scale Opening World diagnostic; not part of the operator suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openLocalDatabase} from '../tools/operator-local.mts';
import {prepareSeason} from '../src/commands.ts';
import {createOrderedCheckpointPopulationEvidenceReview} from '../src/ordered-checkpoint-population-evidence.ts';
import {prepareOrderedBaselineCapture,prepareOrderedEpochCutover} from '../src/ordered-epoch-baseline.ts';
import {readOrderedBoundaryReceipt} from '../src/ordered-season-boundary-receipt.ts';
import {createOrderedReviewBudget} from '../src/ordered-review-budget.ts';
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
import {seedUnifiedOperator,rotateUnifiedOperatorFixtureSession} from './fixtures/unified-operator.ts';
import {sessionGuard as lifecycleSessionGuard} from '../src/command-guards.ts';
import {changeClubLicense} from '../src/club-licenses.ts';
import {stepEconomicGenesis,completeEconomicGenesis,readEconomicGenesis} from '../src/economic-genesis.ts';
import {economicAssert,reconcileEconomy,financeSessionGuard} from '../src/economic-ledger.ts';
import {signStagedOpeningContract,signInitialAiContract,readOpeningSalaryAuthority} from '../src/player-club-contracts.ts';
import {preparePayrollAffordability} from '../src/payroll-affordability.ts';
import {readPublicPlayers} from '../src/public-players-read.ts';
import {readPublicClubRoster} from '../src/public-club-roster-read.ts';
import {loadApprovedSnapshot,serverCanonicalCatalogue} from '../src/approved-season-one.ts';
import type {Database,Statement} from '../src/database.ts';
import {executeDevOperator} from '../src/dev-operator.ts';
import {prepareSportingReset,executeSportingReset} from '../src/sporting-reset-preview.ts';
import {initializeAdministrativeEvents} from '../src/admin-calendar-initialize.ts';
import {advanceAdministrativeClockLineupV1,startAdministrativeClockWithOrderedCutoff,advanceAdministrativeClockWithOrderedCutoff} from '../src/admin-calendar-clock-lineup-v1.ts';
import {completeConfirmationEvent} from '../src/admin-calendar-confirm.ts';
import {stageDomesticCalendar} from '../src/admin-domestic-stage.ts';
import {executeInternationalDraw} from '../src/admin-international-draw.ts';
import {publishInternationalCalendarLineupV1} from '../src/admin-calendar-publish-lineup-v1.ts';
import {executeLineupLifecycleV1,advanceLineupLifecycleWithOrderedCutoff} from '../src/lineup-lifecycle-command.ts';
import {archiveSeasonLineupV1} from '../src/season-archive-command-lineup-v1.ts';
import {closeSeasonLineupV1} from '../src/season-close-command-lineup-v1.ts';
import {readSeasonTwoCandidate} from '../src/season-two-candidate-read.ts';
import {approveSeasonTwoSnapshot} from '../src/season-two-approval-command.ts';
import {prepareSeasonTwo,prepareSeasonTwoWithOrderedBoundary} from '../src/season-two-prepare-command.ts';
import {rewardCalendarBudget} from '../src/reward-settlement-plan.mjs';
import {prepareRewardSettlement} from '../src/reward-settlement-evidence.ts';
import {executeRewardSettlementBatch} from '../src/reward-settlement-command.ts';
import {settleNextPayrollBatch,reconcilePayrollPayday} from '../src/payroll-settlement-command.ts';
import {prepareOrderedPaydayEvidence} from '../src/ordered-payroll-evidence.ts';
import {readAdminEconomyReconciliation,readAdminEconomySummary} from '../src/admin-inspection.ts';
import {marketValueIndexReadiness,marketValueIndexVersion,marketValueIndexUpdate,refreshMarketValueIndexBatch} from '../src/player-market-value-index.ts';
import type {AdminSession} from '../src/auth.ts';

if(process.env.FA_RUN_OPENING_WORLD_FULL_REHEARSAL!==undefined)throw Error('Retired rehearsal setting; use FC_RUN_OPENING_WORLD_FULL_REHEARSAL');
if(process.env.FC_RUN_OPENING_WORLD_FULL_REHEARSAL!=='1')throw Error('Explicit Opening World rehearsal authorization required');
const pcBaselineReview=process.env.FC_RUN_PC_F1_OPENING_BASELINE_REVIEW==='1';
if(process.env.FC_RUN_PC_F1_OPENING_BASELINE_REVIEW!==undefined&&!pcBaselineReview)throw Error('PC-F1 opening baseline review requires explicit value 1');
const pcPopulationReview=process.env.FC_RUN_PC_F1_OPENING_POPULATION_REVIEW==='1';
if(process.env.FC_RUN_PC_F1_OPENING_POPULATION_REVIEW!==undefined&&(!pcPopulationReview||!pcBaselineReview))throw Error('PC-F1 opening population review requires baseline and population review flags set to 1');

const pcBoundaryReview=process.env.FC_RUN_PC_F1_OPENING_BOUNDARY_REVIEW==='1';
if(process.env.FC_RUN_PC_F1_OPENING_BOUNDARY_REVIEW!==undefined&&(!pcBoundaryReview||!pcBaselineReview||pcPopulationReview))
 throw Error('PC-F1 boundary review requires baseline review, boundary review=1 and no population-only review');

/** Measure the actual canonical calls inside the isolated adapter, without changing
 * SQL, bypassing guards or accessing a network binding. Prepared guards not
 * executed are excluded from the statement count. D1 transport latency is NOT
 * simulated by Miniflare; these observations are not a remote feasibility PASS. */
async function invokeDevAdapter(db:Database,session:AdminSession,now:number,source:string,action:string,data:Record<string,string>={},readOnly=false){
 const w=await readWorld(db),started=performance.now();
 const metrics={calls:0,statements:0,maxBatch:0,maxSqlBytes:0,maxBindCount:0,maxValueBytes:0,maxCallMs:0};
 const raw=new WeakMap<Statement,Statement>();
 const timed=async<T,>(count:number,work:()=>Promise<T>)=>{
  const start=performance.now();metrics.calls++;metrics.statements+=count;metrics.maxBatch=Math.max(metrics.maxBatch,count);
  try{return await work()}finally{metrics.maxCallMs=Math.max(metrics.maxCallMs,performance.now()-start)}
 };
 function wrap(s:Statement):Statement{
  const stmt:Statement={
   bind(...values:unknown[]){
    metrics.maxBindCount=Math.max(metrics.maxBindCount,values.length);
    for(const v of values)if(typeof v==='string')metrics.maxValueBytes=Math.max(metrics.maxValueBytes,Buffer.byteLength(v,'utf8'));
    return wrap(s.bind(...values));
   },
   first<T=Record<string,unknown>>(){return timed(1,()=>s.first<T>())},
   all<T=Record<string,unknown>>(){return timed(1,()=>s.all<T>())},
   run<T=Record<string,unknown>>(){return timed(1,()=>s.run<T>())}
  };
  raw.set(stmt,s);return stmt;
 }
 const measured:Database={
  prepare(sql){metrics.maxSqlBytes=Math.max(metrics.maxSqlBytes,Buffer.byteLength(sql,'utf8'));return wrap(db.prepare(sql))},
  batch(stmts){return timed(stmts.length,()=>db.batch(stmts.map(s=>raw.get(s)!)))}
 };
 const confirmation=readOnly?'':'DEV '+action+' '+w.generation+' '+w.seasonNumber+':'+w.day;
 const body=JSON.stringify({action,expectedGeneration:w.generation,expectedSeason:w.seasonNumber,expectedDay:w.day,confirmation,data});
 assert.ok(Buffer.byteLength(body)<8*1024*1024);
 const request=new Request('http://app.localhost:2000/api/admin/dev-operator',{method:'POST',headers:{'Content-Type':'application/json'},body});
 let result:any;
 try{result=await executeDevOperator(request,measured,session,now,source)}finally{
  console.log('DEV adapter isolated metrics:',JSON.stringify({action,season:w.seasonNumber,day:w.day,...metrics,elapsedMs:Math.round(performance.now()-started)}));
 }
 assert.ok(metrics.maxBindCount<=100,'D1 bind parameter limit');
 assert.ok(metrics.maxSqlBytes<=100000,'D1 SQL text limit');
 assert.ok(metrics.maxValueBytes<=2000000,'D1 per-value limit');
 assert.ok(metrics.maxCallMs<30000,'D1 local per-call duration budget');
 return result;
}

/** Complete end-to-end rehearsal on disposable persisted local D1. No copied
 * DEV identities or images, no direct player/contract inserts in the opening,
 * no remote binding, no synthetic shortcut for the 6,400 actual signatures. */
test('opening world end-to-end: audited 150 + 6250, all 320 treasuries, 6400 terms, restart and publication',{timeout:240*60*1000},async()=>{
 const state=await mkdtemp(join(tmpdir(),'fc-opening-full-')),now=Math.floor(Date.now()/1000);
 let handle:Awaited<ReturnType<typeof openLocalDatabase>>|undefined,runner:Awaited<ReturnType<typeof openLocalOpeningRehearsal>>|undefined;
 const n=async(db:Database,sql:string)=>(await db.prepare(sql).first<{n:number}>())!.n;
 const open=()=>openLocalDatabase(state,{requireExisting:true,migrate:false});
 try{
  handle=await openLocalDatabase(state);
  let db=handle.db;
  const {session,playerId}=await seedUnifiedOperator(db,'opening-full-fixture','opening-full@example.invalid',now,'f'.repeat(64));
  const legacy=await readWorld(db);
  const historical=await prepareSeason(db,session,{expectedGeneration:legacy.generation,expectedRevision:legacy.revision},'opening-full-old-season',await syntheticApproval(snapshots),now);
  // Actual old-world generation, exactly the previously observed national and
  // age marginal totals. Roles are spread over the canonical roster capacities.
  const groups=[['ITA',[13,20,12,5]],['GER',[13,20,11,6]],['ENG',[13,19,12,6]]] as const;
  const positions=['GK','CB','CM','ST'] as const;
  for(const [nationality,counts] of groups)for(let i=0;i<counts.length;i++){
   const preview=await previewPlayerGeneration(db,session,{options:{count:counts[i],seed:'opening-existing-'+nationality+'-'+i,age:16+i,primaryNationality:nationality,primaryPosition:positions[i]}},now);
   await commitPlayerGeneration(db,session,{draftId:preview.draftId,confirmation:'GENERATE PLAYERS'},now);
  }
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM generated_players'),150);
  // Exercise a historical ID gap like DEV's high-water 193. Fixture only.
  await db.prepare("UPDATE sqlite_sequence SET seq=193 WHERE name='generated_players'").run();
  // Synthetic approved portrait metadata only, not a real asset. Retain exact
  // approved/pending rows; no image upload or file copying.
  await db.prepare("UPDATE player_portrait_profiles SET status='approved',asset_key='synthetic/retained/'||player_id||'.webp' WHERE player_id<=26").run();
  assert.equal(await n(db,"SELECT COUNT(*) AS n FROM player_portrait_profiles WHERE status='approved'"),26);
  await changeClubLicense(db,session,{clubKey:'IT-1',accountId:playerId,expectedAccountId:null,expectedVersion:0},now);
  const old=await readOpeningObservation(db),evidence=await captureRetainedOpeningEvidence(db);
  // Preflight uses the same private projection without altering sporting rows.
  await db.prepare('INSERT INTO economic_finance_permissions VALUES(?,?,?,?)').bind(playerId,'read','fixture',now).run();
  const source='a'.repeat(40);
  const fit=await invokeDevAdapter(db,session,now,source,'fit-preview',{seed:'opening-full-rehearsal'},true);
  assert.equal(fit.retained,150);assert.equal(fit.newPlayers,6250);assert.equal(fit.projectedOnly,true);
  assert.deepEqual(await readOpeningObservation(db),old);
  assert.equal(old.rows.length,150);assert.equal(old.idHighWater,193);
  assert.equal(evidence.players.length,150);
  assert.equal(evidence.history.counts?.seasons,1);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM player_signed_contracts'),0);
  await changeClubLicense(db,session,{clubKey:'IT-1',accountId:null,expectedAccountId:playerId,expectedVersion:1},now);
  const resetPreview=await prepareSportingReset(db,session,now);
  assert.deepEqual(resetPreview.retainedEvidence,evidence);
  const reset=await executeSportingReset(db,session,{expectedGeneration:historical.world.generation,expectedRevision:historical.world.revision,confirmation:'RESET SEASON 0',expiresAt:resetPreview.expiresAt,previewToken:resetPreview.previewToken},'opening-full-reset-fixture',now);
  const retained={evidence,resetOperationId:reset.operationId};
  await handle.close();handle=await open();db=handle.db;
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM seasons'),0);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM match_lineup_result_receipts'),0);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM season_archives'),0);
  const retainedData={evidenceJson:JSON.stringify(evidence),resetReceiptJson:JSON.stringify(reset)};
  await assert.rejects(invokeDevAdapter(db,session,now,source,'rebase',{...retainedData,resetReceiptJson:JSON.stringify({...reset,world:{...reset.world,revision:1}})}));
  assert.deepEqual((await readOpeningObservation(db)).rawRows,old.rawRows);
  assert.equal((await invokeDevAdapter(db,session,now,source,'rebase',retainedData)).report.metadataRebased,true);
  assert.equal((await invokeDevAdapter(db,session,now,source,'rebase',retainedData)).report.alreadyRebased,true);
  const rebased=await readOpeningObservation(db);
  assert.equal(rebased.idHighWater,old.idHighWater);
  assert.deepEqual(rebased.rawRows,old.rawRows.map(row=>({...row,world_generation:reset.world.generation,entry_season:0})));
  // The test-local persisted runner pins the exact source-file digest rather than
  // a Git SHA. Use that same pin for its adapter samples; the Worker gate and
  // production SHA pin are exercised in the small actual HTTP boundary test.
  const manifest=await buildLocalOpeningManifest(reset.world,'opening-full-rehearsal');
  const planSource=manifest.versions.generator;
  const planned=await invokeDevAdapter(db,session,now,planSource,'prepare',{...retainedData,seed:'opening-full-rehearsal'},true);
  const plan=planned.summary,planJson=planned.planJson as string;
  await writeFile(join(state,'opening-world-plan.private.json'),planJson,{flag:'wx',mode:0o600});
  await handle.close();handle=undefined;
  runner=await openLocalOpeningRehearsal(state);
  assert.deepEqual({slots:plan.slots,reused:plan.reused,newPlayers:plan.newPlayers,batches:plan.batches},{slots:6400,reused:150,newPlayers:6250,batches:256});
  await assert.rejects(runner.start(session,now));
  await runner.close();runner=undefined;

  // Actual #802: restart during the first funding installment, then complete
  // remaining idempotent ledger postings and canonical annual Rewards hold.
  handle=await open();db=handle.db;
  // The reset is complete and retained identities have been rebased. Finance
  // authority is deliberately separate from the world operator's permissions.
  // Exercise the actual denial and grant before expensive opening generation.
  const finance=()=>['read','post'].map(capability=>financeSessionGuard(db,playerId,session.unified!.sessionDigest,session.unified!.csrfDigest,capability as 'read'|'post',now));
  await assert.rejects(db.batch(finance()),/CHECK constraint failed/);
  await db.batch(['post','fund','reserve'].map(capability=>db.prepare('INSERT INTO economic_finance_permissions VALUES(?,?,?,?)').bind(playerId,capability,'fixture',now)));
  await db.batch(finance());
  // Synthetic reserve for the second annual hold; not a gameplay policy change.
  const openingSnapshot=await loadApprovedSnapshot();
  const fundingJson=JSON.stringify({version:'synthetic-opening-world',clubs:serverCanonicalCatalogue().clubIds.map(clubKey=>({clubKey,amountBaseCc:100000})),
   freeReserveBaseCc:rewardCalendarBudget().annual,issuanceLimitBaseCc:100000000,
   expectedRewardsByClub:Object.fromEntries(openingSnapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds.map(k=>[k,1000])))});
  const preview=await invokeDevAdapter(db,session,now,planSource,'fund-preview',{planJson,fundingJson},true);
  assert.equal(preview.annualRewardsBaseCc,rewardCalendarBudget().annual);
  assert.equal(Object.hasOwn(preview,'annualRewardsArc'),false);
  const oldFunding=JSON.parse(fundingJson);
  oldFunding.freeReserveArc=oldFunding.freeReserveBaseCc;
  delete oldFunding.freeReserveBaseCc;
  await assert.rejects(invokeDevAdapter(db,session,now,planSource,'fund-preview',{planJson,fundingJson:JSON.stringify(oldFunding)},true));
  await assert.rejects(invokeDevAdapter(db,session,now,planSource,'fund',{planJson,fundingJson,approvalHash:'0'.repeat(64)}));
  const fundingData={planJson,fundingJson,approvalHash:preview.approvalHash};
  assert.equal((await invokeDevAdapter(db,session,now,planSource,'fund',fundingData)).done,false);
  const access=()=>[economicAssert(db,'SELECT 1')];
  const partial=await invokeDevAdapter(db,session,now,planSource,'fund',fundingData);
  assert.equal(partial.genesis.funded_clubs,15);
  await assert.rejects(completeEconomicGenesis(db,access(),now));
  await handle.close();handle=await open();db=handle.db;
  assert.equal((await readEconomicGenesis(db,access()))?.funded_clubs,15);
  for(let i=0;i<20;i++)await stepEconomicGenesis(db,access(),now);
  const funded=(await invokeDevAdapter(db,session,now,planSource,'fund',fundingData)).genesis;
  assert.equal(funded?.completed,1);assert.equal(funded?.funded_clubs,320);
  assert.equal(await n(db,"SELECT COUNT(*) AS n FROM economic_balances WHERE kind='CLUB_TREASURY' AND balance_cc=100000"),320);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM economic_transactions'),321);
  assert.equal((await reconcileEconomy(db,access())).ok,true);
  await assert.rejects(prepareSeason(db,session,{expectedGeneration:reset.world.generation,expectedRevision:0},'opening-full-premature-prepare',await syntheticApproval(snapshots),now));
  assert.equal((await invokeDevAdapter(db,session,now,planSource,'populate',{planJson})).completedSlots,0);
  assert.equal((await invokeDevAdapter(db,session,now,planSource,'populate',{planJson})).completedSlots,25);
  await handle.close();handle=await open();db=handle.db;
  // Resume after losing a response; no caller cursor, the durable next batch wins.
  assert.equal((await invokeDevAdapter(db,session,now,planSource,'populate',{planJson})).completedSlots,50);
  await handle.close();handle=undefined;
  runner=await openLocalOpeningRehearsal(state);
  assert.equal((await runner.start(session,now)).completedSlots,50);
  for(let batch=2;batch<256;batch++){
   const progress=await runner.step(session,now);
   assert.equal(progress.committedBatches,batch+1);
   if((batch+1)%32===0)console.log('opening full fixture: generation batches',batch+1,'/256');
  }
  const report=await runner.reconcile();
  assert.equal(report.population,6400);assert.equal(report.reused,150);assert.equal(report.generated,6250);
  assert.equal(report.clubCounts.filter(c=>c.active&&c.count===25).length,256);
  assert.equal(report.clubCounts.filter(c=>!c.active&&c.count===0).length,64);
  assert.equal(report.domestic,4160);assert.equal(report.otherPlayable,1120);assert.equal(report.otherCountries,1120);
  await assert.rejects(runner.publish(session,now),/opening contracts incomplete/);
  const handoff=await runner.contractHandoff();
  assert.equal(handoff.intents.length,6400);
  await runner.close();runner=undefined;

  // Simulate power loss halfway through the first club: call the exact shared
  // #801 primitive for a single certified slot and reopen the local database.
  handle=await open();db=handle.db;
  await assert.rejects(readPublicPlayers(db,1),{code:'opening_world_unavailable'});
  await assert.rejects(readPublicClubRoster(db,handoff.intents[0].clubKey),{code:'opening_world_unavailable'});
  const first=handoff.intents[0],input={expectedGeneration:reset.world.generation,expectedRevision:0,clubKey:first.clubKey,playerId:first.playerId,durationSeasons:first.durationSeasons};
  const wrongClub=handoff.intents.find(i=>i.clubKey!==first.clubKey)!.clubKey;
  await assert.rejects(signInitialAiContract(db,session,input,first.idempotencyKey,now,readOpeningSalaryAuthority),{code:'contract_opening_staged'});
  await assert.rejects(signStagedOpeningContract(db,session,{...input,clubKey:wrongClub},first.idempotencyKey,now,handoff.runKey),{code:'contract_opening_staged'});
  await assert.rejects(signStagedOpeningContract(db,session,{...input,durationSeasons:first.durationSeasons===1?2:1},first.idempotencyKey,now,handoff.runKey),{code:'contract_opening_staged'});
  const signed=await signStagedOpeningContract(db,session,input,first.idempotencyKey,now,handoff.runKey);
  assert.equal(signed.world.revision,1);
  await assert.rejects(db.prepare('UPDATE world_state SET revision=2 WHERE id=1').run(),/opening world staging lock/);
  await assert.rejects(db.prepare('UPDATE player_signed_contracts SET closed_tick=0 WHERE player_id=?').bind(first.playerId).run(),/opening world staging lock/);
  await handle.close();handle=await open();db=handle.db;
  assert.deepEqual(await signStagedOpeningContract(db,session,input,first.idempotencyKey,now,handoff.runKey),signed);
  const funding=await preparePayrollAffordability(db,signed.world,first.clubKey,0);
  assert.ok(funding.inputs.committedUncoveredWages>0);
  assert.equal(funding.inputs.uncreditedGuaranteedParticipation,0);
  await assert.rejects(preparePayrollAffordability(db,signed.world,first.clubKey,1000000),{code:'contract_insufficient_cash_proof'});
  const signedSample=await invokeDevAdapter(db,session,now,planSource,'sign',{planJson});
  assert.equal(signedSample.signed,6);assert.equal(signedSample.remaining,6394);
  await handle.close();handle=undefined;
  runner=await openLocalOpeningRehearsal(state);
  for(let club=0;club<256;club++){
   const progress=await runner.signNextClub(session,now);
   assert.equal(progress.signed,(club+1)*25);
   if((club+1)%32===0)console.log('opening full fixture: signed clubs',club+1,'/256');
   if(club===127){await runner.close();runner=await openLocalOpeningRehearsal(state)}
  }
  const ready=await runner.signNextClub(session,now);
  assert.equal(ready.signed,6400);assert.equal(ready.remaining,0);assert.equal(ready.readyForContractReconciliation,true);
  await runner.close();runner=undefined;
  handle=await open();db=handle.db;
  const published=(await invokeDevAdapter(db,session,now,planSource,'publish',{planJson})).publication;
  await handle.close();handle=undefined;
  assert.equal(published.population,6400);assert.equal(published.contracts,6400);assert.equal(published.world.revision,6401);
  runner=await openLocalOpeningRehearsal(state);
  assert.deepEqual(await runner.publish(session,now),published);
  assert.equal((await runner.inspect()).completedSlots,6400);
  await runner.close();runner=undefined;

  handle=await open();db=handle.db;
  const after=await readOpeningObservation(db);
  assert.equal(after.rows.length,6400);assert.equal(after.idHighWater,old.idHighWater+6250);
  assert.deepEqual(after.rawRows.slice(0,150),rebased.rawRows);
  assert.equal(await n(db,"SELECT COUNT(*) AS n FROM player_portrait_profiles WHERE status='approved'"),26);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM player_signed_contracts'),6400);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM player_signed_contracts WHERE duration_seasons NOT BETWEEN 2 AND 3 OR scheduled_end_tick<112'),0);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM player_agent_mandates'),0);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM opening_world_runs WHERE batch_index=256'),1);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM opening_world_staging'),0);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM economic_transactions'),321);
  assert.equal(await n(db,'SELECT COUNT(*) AS n FROM payroll_runs'),0);
  assert.equal((await reconcileEconomy(db,access())).ok,true);
  assert.equal((await readPublicPlayers(db,1)).count,6400);
  const catalogue=await loadApprovedSnapshot();
  const active=new Set(catalogue.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>[...b.clubIds]));
  for(const club of serverCanonicalCatalogue().clubIds)assert.equal((await readPublicClubRoster(db,club)).count,active.has(club)?25:0);
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
  const started=await prepareSeason(db,session,{expectedGeneration:published.world.generation,expectedRevision:published.world.revision},'opening-full-prepare-after-publication',catalogue,now);
  assert.equal(started.world.seasonNumber,1);assert.equal(started.world.phase,'preparing');
  console.log('opening full fixture: PASS 150 retained / 6250 new / 320 funded / 6400 signed / 256 full rosters / publication and restart');
  if(pcBaselineReview){
   const baseline=await rehearsePcOpeningBaseline(db,after,active);
   if(pcBoundaryReview){
    await handle.close();handle=undefined;
    const fork=await mkdtemp(join(tmpdir(),'fc-pc-boundary-fork-'));
    try{
     await cp(state,fork,{recursive:true});
     const isolated=await openLocalDatabase(fork,{requireExisting:true,migrate:false});
     try{
      await installBoundaryReviewFixtures(isolated.db,baseline);
      await rehearsePublishedLifecycle(isolated.db,session,now,after,catalogue,planSource,baseline);
     }finally{await isolated.close();}
    }finally{await rm(fork,{recursive:true,force:true});}
    return;
   }
   if(pcPopulationReview){
    await handle.close();handle=undefined;
    await rehearsePcOpeningPopulation(state,baseline,after);
    return;
   }
  }
  // #779: continue the SAME published local D1 (no second population, no
  // direct signing, no artificial expiry/retirement, no eligibility changes).
  await rehearsePublishedLifecycle(db,session,now,after,catalogue,planSource);

 }finally{
  try{if(runner)await runner.close();if(handle)await handle.close()}finally{await rm(state,{recursive:true,force:true})}
 }
});


/** PC-F1 Q1: actual canonical opening signatures, on the very same isolated
 * persisted DB after Prepare Season 1. Capture only; no epoch insertion,
 * trigger changes, activation, trusted authority or partial checkpoint.
 * Separate explicit opt-in preserves the existing manual rehearsal by default.
 */
async function rehearsePcOpeningBaseline(db:Database,opening:Awaited<ReturnType<typeof readOpeningObservation>>,active:ReadonlySet<string>){
 const world=await readWorld(db);
 assert.equal(world.seasonNumber,1);assert.equal(world.day,0);assert.equal(world.phase,'preparing');
 assert.equal(active.size,256);
 const source={generation:world.generation,revision:world.revision,seasonNumber:world.seasonNumber};
 const row=(sql:string)=>db.prepare(sql).bind(world.generation).first<{n:number}>();
 const counts=async()=>Promise.all([
  row('SELECT COUNT(*) AS n FROM generated_players WHERE world_generation=?'),
  row('SELECT COUNT(*) AS n FROM player_signed_contracts WHERE world_generation=?'),
  row('SELECT COUNT(*) AS n FROM player_agent_mandates WHERE world_generation=?'),
  row('SELECT COUNT(*) AS n FROM player_contract_clock_epochs WHERE generation=?'),
  row('SELECT COUNT(*) AS n FROM player_contract_clock_operations WHERE generation=?'),
  row('SELECT COUNT(*) AS n FROM player_contract_day_cutoffs WHERE generation=?'),
  row('SELECT COUNT(*) AS n FROM pc_contract_term_events WHERE generation=?')
 ]);
 const expected=[6400,6400,0,0,0,0,0];
 assert.deepEqual((await counts()).map(r=>r?.n),expected);
 const clubs=(await db.prepare('SELECT club_key,COUNT(*) AS n,COUNT(DISTINCT player_id) AS unique_players FROM player_signed_contracts WHERE world_generation=? GROUP BY club_key ORDER BY club_key').bind(world.generation).all<{club_key:string;n:number;unique_players:number}>()).results;
 assert.deepEqual(clubs.map(c=>c.club_key),[...active].sort());
 assert.ok(clubs.every(c=>c.n===25&&c.unique_players===25));
 assert.equal((await row('SELECT COUNT(DISTINCT player_id) AS n FROM player_signed_contracts WHERE world_generation=?'))?.n,6400);
 const journal=async()=>(await db.prepare('SELECT COUNT(*) AS n FROM economic_transactions').first<{n:number}>())?.n;
 const initialJournal=await journal();
 // Explicitly NON-authoritative test-domain anchor: proof of capture only.
 // Never export it as a production authority or cutover certificate.
 const reviewDigest=await snapshots.canonicalHash(['pc-f1-disposable-opening-baseline-review-v1',source,opening.idHighWater,clubs]);
 const capture=async()=>{
  const meter=createOrderedReviewBudget(db,{maxCalls:1000,maxBatchStatements:1000,maxBatchPayloadBytes:8000000});
  const started=performance.now(),a=await prepareOrderedBaselineCapture(meter.db,source,reviewDigest);
  assert.equal(a.manifest.firstTick,0);assert.equal(a.manifest.players.length,6400);
  assert.equal(a.manifest.terms.count,6400);assert.equal(a.manifest.mandates.count,0);
  assert.equal(a.manifest.authorityDigest,reviewDigest);assert.deepEqual(a.manifest.source,source);
  assert.deepEqual(a.manifest.players.map(([id,entry,batch])=>[id,entry,batch]),opening.rawRows.map(r=>[r.id,r.entry_season,r.batch_id]));
  assert.equal(a.guards.length,133);
  await meter.finish(a.guards);
  const metrics=meter.metrics();assert.equal(metrics.finished,true);assert.equal(metrics.largestBatch,133);
  console.log('PC_F1_REAL_OPENING_BASELINE '+JSON.stringify({population:6400,terms:6400,clubs:256,guards:a.guards.length,digest:a.digest,elapsedMs:Math.round(performance.now()-started),metrics,authority:'disposable-review-only'}));
  return {digest:a.digest,manifest:a.manifest};
 };
 const first=await capture(),second=await capture();
 assert.deepEqual(second,first);
 assert.deepEqual(await readWorld(db),world);assert.deepEqual((await counts()).map(r=>r?.n),expected);
 assert.equal(await journal(),initialJournal);
 assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
 console.log('PC_F1_REAL_OPENING_BASELINE_RESULT '+JSON.stringify({population:6400,terms:6400,clubs:256,repeat:'identical',scope:'S1-D0',epoch:'absent',authority:'not-certified',activation:'HOLD'}));
 return first;
}

/** Q2-D consumes the actual local opening on a private state copy. The
 * disposable epoch and first seal are fixtures for the review reader. */
async function rehearsePcOpeningPopulation(
 state:string,baseline:Awaited<ReturnType<typeof rehearsePcOpeningBaseline>>,
 opening:Awaited<ReturnType<typeof readOpeningObservation>>
){
 const fork=await mkdtemp(join(tmpdir(),'fc-q2d-fork-'));
 try{
  await cp(state,fork,{recursive:true});
  const isolated=await openLocalDatabase(fork,{requireExisting:true,migrate:false});
  try{
   const db=isolated.db,world=await readWorld(db),g=world.generation,revision=world.revision+1;
   const at=Date.now();
   // Local proof only, on a disposable copy of the exact signed opening.
   await db.batch([
    db.prepare('DROP TRIGGER player_contract_clock_epochs_hold_insert'),
    db.prepare('DROP TRIGGER player_contract_day_cutoffs_hold_insert'),
    db.prepare("INSERT INTO player_contract_clock_epochs VALUES(?,0,?,?,?,'contract-clock-v2')").bind(g,world.revision,baseline.digest,at),
    db.prepare("INSERT INTO player_contract_day_cutoffs VALUES(?,0,0,?,?,'contract-clock-v2')").bind(g,revision,at),
    db.prepare("UPDATE world_state SET day=1,phase='active',revision=? WHERE id=1").bind(revision)
   ]);
   const session=await createOrderedCheckpointPopulationEvidenceReview(db,baseline.manifest,{generation:g,seasonNumber:1,day:1,phase:'active',revision,watermark:0});
   const pages=[];
   for(let i=0;i<session.plan.pages.length;i+=8){
    pages.push(...await Promise.all(session.plan.pages.slice(i,i+8).map(page=>session.preparePage(page.ordinal))));
   }
   const aggregate=await session.assemble(pages);
   assert.equal(aggregate.populationCount,6400);
   assert.deepEqual(aggregate.players.map(p=>p.playerId),opening.rawRows.map(r=>r.id));
   assert.ok(aggregate.players.every(p=>p.current&&p.future===null&&p.mandate===null));
   const certificate=await session.certify(pages);
   assert.deepEqual(await session.certify(pages),certificate);
   console.log('PC_F1_Q2_D_CANONICAL_LOCAL '+JSON.stringify({pages:pages.length,...certificate}));
  }finally{await isolated.close();}
 }finally{await rm(fork,{recursive:true,force:true});}
}

/** Only this explicitly opted-in, private temporary fork receives review
 * DDL. Keep all update/delete and unrelated writer HOLDs in place. */
async function installBoundaryReviewFixtures(db:Database,baseline:Awaited<ReturnType<typeof rehearsePcOpeningBaseline>>){
 for(const file of ['ordered-opening-cutover.sql','ordered-boundary-lifecycle.REVIEW.sql']){
  const sql=await readFile(new URL('./fixtures/'+file,import.meta.url),'utf8');
  // Each fixture contains exactly two DROP and two CREATE TRIGGER statements.
  // Match whole trigger bodies, not semicolons inside a BEGIN/END block.
  const statements=sql.match(/^DROP TRIGGER[^\n]*;|^CREATE TRIGGER[\s\S]*?^(?:END;|BEGIN SELECT RAISE\(ABORT,[^\n]*\); END;)/gm)??[];
  assert.equal(statements.length,4,file);
  await db.batch(statements.map(q=>db.prepare(q)));
 }
 const epoch=await prepareOrderedEpochCutover(db,baseline.manifest.source,baseline.manifest.authorityDigest,baseline.digest,Date.now());
 await db.batch(epoch.statements);
 // Only season-boundary append storage is opened in this local fork; this
 // fixture has no mandate or ordinary operations. No production admission.
 await db.batch([
  db.prepare('DROP TRIGGER player_contract_clock_operations_hold_insert'),
  db.prepare('DROP TRIGGER pc_clock_fact_obligations_storage_hold_insert'),
  db.prepare('DROP TRIGGER pc_clock_fact_completions_storage_hold_insert'),
  db.prepare('DROP TRIGGER pc_contract_term_events_hold_insert')
 ]);
}

/** #779: actual full-opening local fixture, not an estimate from slot intents.
 * All monetary operations use the same isolated D1 and canonical services.
 * The original 150 rows are synthetic stand-ins for DEV, not DEV identities.
 */
async function rehearsePublishedLifecycle(
 db:Database,session:AdminSession,now:number,
 before:Awaited<ReturnType<typeof readOpeningObservation>>,
 catalogue:Awaited<ReturnType<typeof loadApprovedSnapshot>>,source:string,
 orderedBaseline?:Awaited<ReturnType<typeof rehearsePcOpeningBaseline>>
){
 type World=Awaited<ReturnType<typeof readWorld>>;
 let world=await readWorld(db);
 // Use a real clock at every command/batch boundary. The fixture's one-hour
 // credentials are not the product session lifetime; rotate, never extend
 // them in place or supply an old authorization clock to sporting commands.
 let expiresAt=now+3600;
 const finance=(s:AdminSession,at:number)=>['read','post'].map(cap=>financeSessionGuard(db,s.unified!.playerId,s.unified!.sessionDigest,s.unified!.csrfDigest,cap as 'read'|'post',at));
 const fresh=async(force=false)=>{
  now=Math.floor(Date.now()/1000);
  if(!force&&expiresAt-now>300)return;
  const previous=session;
  // The original token must fail at the exact expiry boundary.
  await assert.rejects(db.batch([lifecycleSessionGuard(db,previous,expiresAt)]));
  await assert.rejects(db.batch(finance(previous,expiresAt)));
  const next=await rotateUnifiedOperatorFixtureSession(db,previous,now);
  session=next.session;expiresAt=next.expiresAt;
  await assert.rejects(db.batch([lifecycleSessionGuard(db,previous,now)]));
  await assert.rejects(db.batch(finance(previous,now)));
  await db.batch([lifecycleSessionGuard(db,session,now),...finance(session,now)]);
  console.log('opening lifecycle fixture session rotated');
 };
 await fresh(true);
 const access=()=>[economicAssert(db,'SELECT 1')];
 const command=()=>({expectedGeneration:world.generation,expectedRevision:world.revision});
 const step=async(p:Promise<{world:World}>)=>{world=(await p).world;};
 const key=(s:string)=>'opening-lifecycle-'+world.seasonNumber+'-'+s;
 const budget=rewardCalendarBudget(),pin={rewardVersion:budget.version,configVersion:'synthetic-opening-world'};
 const count=async(sql:string)=>(await db.prepare(sql).first<{n:number}>())!.n;
 type Term={id:number;player_id:number;club_key:string;annual_salary_cc:number;scheduled_end_tick:number;closed_tick:number|null;close_reason:string|null};
 const terms=async()=>(await db.prepare("SELECT id,player_id,club_key,annual_salary_cc,scheduled_end_tick,closed_tick,close_reason FROM player_signed_contracts ORDER BY id").all<Term>()).results;
 const originalTerms=await terms();
 assert.equal(originalTerms.length,6400);
 assert.ok(originalTerms.every(t=>t.scheduled_end_tick>=112),'all opening terms cover both seasons');
 const originalPlayers=new Map(before.rawRows.map(row=>[row.id,JSON.parse(row.payload_json)]));
 const payrollClaims=async(season:number)=>(await db.prepare("SELECT c.* FROM payroll_claims c JOIN payroll_runs r ON r.id=c.run_id WHERE r.season=? ORDER BY c.id").bind(season).all()).results;
 const payday=async(day:28|56)=>{
  await fresh();
  assert.equal(world.day,day);
  console.log('opening lifecycle payday start:',JSON.stringify({season:world.seasonNumber,day}));
  await db.batch(['read','post'].map(capability=>financeSessionGuard(db,session.unified!.playerId,session.unified!.sessionDigest,session.unified!.csrfDigest,capability as 'read'|'post',now)));
  const rewardSample=await invokeDevAdapter(db,session,now,source,'settle');
  assert.equal(rewardSample.stage,'rewards');
  const prepared=await prepareRewardSettlement(db,pin);
  let complete=false;
  for(let i=0;i<100;i++){
   await fresh();
   const result=await executeRewardSettlementBatch(db,session,prepared,now);
   if(result.status==='complete'){complete=true;break;}
   assert.equal(result.status,'pending');
  }
  assert.equal(complete,true,'bounded local Rewards loop');
  await fresh();
  await executeRewardSettlementBatch(db,session,prepared,now,true);
  world=await readWorld(db);
  console.log('opening lifecycle Rewards complete:',JSON.stringify({season:world.seasonNumber,day}));
  await fresh();
  const payrollSample=await invokeDevAdapter(db,session,now,source,'settle');
  assert.equal(payrollSample.stage,'payroll');
  let finished=false;
  for(let i=0;i<1000;i++){
   await fresh();
   const result=await settleNextPayrollBatch(db,session,now);
   if(result===null){finished=true;break;}
   assert.ok(result.status==='pending'||result.status==='complete');
   if((i+1)%64===0)console.log('opening lifecycle payroll batches:',JSON.stringify({season:world.seasonNumber,day,batches:i+1}));
  }
  assert.equal(finished,true,'bounded local payroll loop');
  await fresh();
  const settlement=await invokeDevAdapter(db,session,now,source,'settle');
  assert.equal(settlement.done,true);assert.equal(settlement.stage,'reconciled');
  const report=settlement.report as Awaited<ReturnType<typeof reconcilePayrollPayday>>;
  assert.equal(report.status,'complete');assert.equal(report.clubsComplete,320);assert.equal(report.pendingBaseCc,0);
  assert.equal(report.dueBaseCc,report.paidBaseCc+report.arrearsBaseCc);
  const audit=await readAdminEconomyReconciliation(db,access()),summary=await readAdminEconomySummary(db,access());
  assert.equal(audit.report.ok,true);assert.equal(audit.domainStatus,'domain_verified');
  const row=summary.payroll.rows.find(r=>r.season===world.seasonNumber&&r.day===day)!;
  assert.equal(row.completedClubs,320);assert.equal(row.pendingBaseCc,'0');
  assert.equal(row.paidBaseCc,String(report.paidBaseCc));
  console.log('opening lifecycle payroll:',JSON.stringify({season:world.seasonNumber,day,clubs:report.clubsComplete,dueBaseCc:report.dueBaseCc,paidBaseCc:report.paidBaseCc,arrearsBaseCc:report.arrearsBaseCc}));
  if(orderedBaseline){
   const clock=await readWorld(db);
   const journal=await db.prepare('SELECT COALESCE(MAX(operation_order),0) AS watermark FROM player_contract_clock_operations WHERE generation=?').bind(clock.generation).first<{watermark:number}>();
   const watermark=journal?.watermark;
   assert.equal(clock.day,day);assert.equal(clock.seasonNumber,1);
   assert.ok(typeof watermark==='number'&&Number.isSafeInteger(watermark)&&watermark>=0);
   const ordered=await prepareOrderedPaydayEvidence(db,orderedBaseline.manifest,{
    generation:clock.generation,revision:clock.revision,seasonNumber:clock.seasonNumber,
    day,phase:'active',watermark
   });
   assert.equal(ordered.population,6400,'full ordered payroll population');
   assert.equal(ordered.claims.length,6400,'one sealed-day salary claim per signed opening player');
   const contractClubKeys=(await db.prepare('SELECT DISTINCT club_key FROM player_signed_contracts WHERE world_generation=? ORDER BY club_key').bind(clock.generation).all<{club_key:string}>()).results.map(r=>r.club_key);
   assert.deepEqual(ordered.clubs.map(([club])=>club),contractClubKeys,'ordered evidence covers every club with signed contracts');
   assert.equal(ordered.claims.reduce((sum,c)=>sum+c.dueBaseCc,0),ordered.totalDueBaseCc);
   const expected=ordered.claims.map(c=>[c.id,c.contractId,c.mandateId,c.accountId===null?'reserve':'user:'+c.accountId,
    c.fromTick,c.toTick,c.annualSalaryBaseCc,c.dueBaseCc]).sort((a,b)=>String(a[0])<String(b[0])?-1:String(a[0])>String(b[0])?1:0);
   const actual=(await db.prepare(`SELECT c.id,c.contract_id,c.mandate_id,c.recipient_id,c.from_tick,c.to_tick,c.annual_salary_cc,c.due_cc
    FROM payroll_claims c JOIN payroll_runs r ON r.id=c.run_id
    WHERE r.generation=? AND r.season=? AND r.day=? ORDER BY c.id`).bind(clock.generation,clock.seasonNumber,day)
    .all<{id:string;contract_id:number;mandate_id:number|null;recipient_id:string;from_tick:number;to_tick:number;annual_salary_cc:number;due_cc:number}>()).results;
   assert.deepEqual(actual.map(c=>[c.id,c.contract_id,c.mandate_id,c.recipient_id,c.from_tick,c.to_tick,c.annual_salary_cc,c.due_cc]),expected);
   await db.batch([...ordered.guards]);
   // Ordered evidence covers contract-bearing clubs; legacy settlement also closes empty clubs.
   assert.equal(contractClubKeys.length,256,'active opening clubs with signed contracts');
   assert.equal(ordered.clubs.length,256,'ordered contract-bearing clubs');
   assert.equal(report.clubsComplete-ordered.clubs.length,64,'legacy settlement includes inactive clubs');
   assert.equal(ordered.totalDueBaseCc,report.dueBaseCc,'ordered and legacy payday totals');
   console.log('PC_F1_FULL_OPENING_PAYDAY_EVIDENCE_RESULT '+JSON.stringify({
    season:clock.seasonNumber,day,population:ordered.population,contractBearingClubs:ordered.clubs.length,
    legacySettledClubs:report.clubsComplete,claims:ordered.claims.length,watermark,dueBaseCc:ordered.totalDueBaseCc,
    legacyParity:'exact',sourceGuards:'PASS'
   }));
  }
 };
 const play=async()=>{
  await fresh();
  await step(initializeAdministrativeEvents(db,session,command(),key('events'),now));
  await step(orderedBaseline?startAdministrativeClockWithOrderedCutoff(db,session,command(),key('start'),now,orderedBaseline.digest):
   advanceAdministrativeClockLineupV1(db,session,'start',command(),key('start'),now));
  for(const eventId of ['domestic:entrants','international:entrants']){
   // Season Zero confirmations, when present, were already carried forward.
   const event=await db.prepare("SELECT status FROM season_admin_events WHERE season_number=? AND event_id=?").bind(world.seasonNumber,eventId).first<{status:string}>();
   if(event?.status!=='completed')await step(completeConfirmationEvent(db,session,{...command(),eventId},key('confirm-'+eventId),now));
  }
  await step(orderedBaseline?advanceAdministrativeClockWithOrderedCutoff(db,session,command(),key('day2'),now,orderedBaseline.digest):
   advanceAdministrativeClockLineupV1(db,session,'advance',command(),key('day2'),now));
  await step(stageDomesticCalendar(db,session,command(),key('domestic'),now));
  await step(orderedBaseline?advanceAdministrativeClockWithOrderedCutoff(db,session,command(),key('day3'),now,orderedBaseline.digest):
   advanceAdministrativeClockLineupV1(db,session,'advance',command(),key('day3'),now));
  await step(executeInternationalDraw(db,session,command(),key('draw'),now));
  await step(publishInternationalCalendarLineupV1(db,session,command(),key('publish'),now));
  for(let day=4;day<=56;day++){
   await fresh();
   await step(orderedBaseline?advanceLineupLifecycleWithOrderedCutoff(db,session,command(),key('sport-'+day),now,orderedBaseline.digest):
    executeLineupLifecycleV1(db,session,'advance',command(),key('sport-'+day),now));
   assert.equal(world.day,day);
   if(day===28||day===56)await payday(day);
  }
  await fresh();
  await step(archiveSeasonLineupV1(db,session,command(),key('archive'),now));
  await fresh();
  await step(closeSeasonLineupV1(db,session,command(),key('close'),now));
  assert.equal(world.phase,'closed');
 };
 await play();
 const priorClaims=await payrollClaims(1);
 assert.equal(priorClaims.length,12800,'two claims per opening term (AI represented)');
 const priorReceipts=await count("SELECT COUNT(*) AS n FROM match_lineup_result_receipts WHERE season_number=1");
 assert.equal(priorReceipts,4082);
 const originalArchives=(await db.prepare("SELECT * FROM season_archives WHERE season_number=1").all()).results;
 const reviewed=await readSeasonTwoCandidate(db);
 await fresh();
 await step(approveSeasonTwoSnapshot(db,session,{...command(),snapshotHash:reviewed.snapshot.snapshotHash},key('approve-next'),now));
 await fresh();
 assert.equal((await invokeDevAdapter(db,session,now,source,'reserve-next')).done,true);
 await fresh();
 const priorWorld=command(),prepareKey=key('prepare-next');
 if(orderedBaseline){
  // The actual authenticated command owns the world transition, sporting
  // qualification, retirement/career triggers and admin receipt. Inject a
  // failure at the final admin receipt, after aging, to test D1 rollback.
  const seals=(await db.prepare('SELECT tick,sealed_order,world_revision FROM player_contract_day_cutoffs ORDER BY tick').all<{tick:number;sealed_order:number;world_revision:number}>()).results;
  assert.equal(seals.length,56);
  assert.ok(seals.every((r,i)=>r.tick===i&&r.sealed_order===0&&(i===0||r.world_revision>seals[i-1].world_revision)));
  const priorCareer=(await db.prepare('SELECT * FROM player_career_milestones ORDER BY player_id,kind').all()).results;
  const priorRetirements=(await db.prepare('SELECT * FROM player_retirement_seasons ORDER BY player_id').all()).results;
  const priorPayloads=(await db.prepare('SELECT id,payload_json FROM generated_players ORDER BY id').all<{id:number;payload_json:string}>()).results;
  const unchanged=async()=>{
   assert.deepEqual(await readWorld(db),world);
   assert.deepEqual(await terms(),originalTerms);
   assert.deepEqual((await db.prepare('SELECT id,payload_json FROM generated_players ORDER BY id').all()).results,priorPayloads);
   assert.deepEqual((await db.prepare('SELECT * FROM player_career_milestones ORDER BY player_id,kind').all()).results,priorCareer);
   assert.deepEqual((await db.prepare('SELECT * FROM player_retirement_seasons ORDER BY player_id').all()).results,priorRetirements);
   assert.deepEqual(await payrollClaims(1),priorClaims);
   for(const table of ['player_contract_clock_operations','pc_contract_term_events','pc_clock_fact_obligations','pc_clock_fact_completions'])
    assert.equal(await count('SELECT COUNT(*) AS n FROM '+table),0);
   assert.equal(await count('SELECT COUNT(*) AS n FROM seasons WHERE season_number=2'),0);
   assert.equal(await count("SELECT COUNT(*) AS n FROM season_admin_events WHERE season_number=1 AND event_id='season:next-prepare' AND status='scheduled'"),1);
  };
  await assert.rejects(prepareSeasonTwo(db,session,priorWorld,prepareKey,now));await unchanged();
  await db.prepare(`CREATE TRIGGER pc_boundary_review_abort_receipt BEFORE INSERT ON admin_operations
   WHEN NEW.command='prepare-season-two-v2' BEGIN SELECT RAISE(ABORT,'review final receipt failure'); END;`).run();
  try{
   await assert.rejects(prepareSeasonTwoWithOrderedBoundary(db,session,priorWorld,prepareKey,now,orderedBaseline.manifest));
   await unchanged();
  }finally{await db.prepare('DROP TRIGGER pc_boundary_review_abort_receipt').run();}
  await fresh();
  const started=performance.now();
  const prepared=await prepareSeasonTwoWithOrderedBoundary(db,session,priorWorld,prepareKey,now,orderedBaseline.manifest);
  assert.deepEqual(await prepareSeasonTwoWithOrderedBoundary(db,session,priorWorld,prepareKey,now,orderedBaseline.manifest),prepared);
  await assert.rejects(prepareSeasonTwo(db,session,priorWorld,prepareKey,now),{code:'idempotency_conflict'});
  world=prepared.world;assert.equal(world.seasonNumber,2);assert.equal(world.day,0);assert.equal(world.phase,'preparing');
  const retired=priorPayloads.filter(r=>{const p=JSON.parse(r.payload_json);return p.age+1>=p.retirement_age;}).map(r=>r.id);
  assert.ok(retired.length>0);
  const retirementIds=new Set(retired);
  const expectedClosures=originalTerms.filter(t=>retirementIds.has(t.player_id)||t.scheduled_end_tick===56)
   .map(t=>[t.id,t.player_id,retirementIds.has(t.player_id)?'retirement':'expiry','event']);
  const receipt=await readOrderedBoundaryReceipt(db,world.generation,1);
  assert.deepEqual(receipt.receipt.termClosures,expectedClosures);
  assert.deepEqual(receipt.receipt.mandateClosures,[]);
  assert.equal(receipt.receipt.worldRevision,priorWorld.expectedRevision);
  assert.deepEqual(await terms(),originalTerms);
  const actual=(await db.prepare('SELECT id,payload_json FROM generated_players ORDER BY id').all<{id:number;payload_json:string}>()).results;
  assert.deepEqual(actual.map(r=>({id:r.id,p:JSON.parse(r.payload_json)})),priorPayloads.map(r=>{
   const p=JSON.parse(r.payload_json);return {id:r.id,p:{...p,age:p.age+1,career_status:retirementIds.has(r.id)?'retired':'active'}};
  }));
  const milestones=(await db.prepare("SELECT player_id,season_number,age FROM player_career_milestones WHERE kind='retired' ORDER BY player_id").all<{player_id:number;season_number:number;age:number}>()).results;
  assert.deepEqual(milestones.map(m=>m.player_id),retired);
  assert.ok(milestones.every(m=>m.season_number===1&&m.age>=33&&m.age<=40));
  assert.deepEqual((await db.prepare('SELECT player_id FROM player_retirement_seasons ORDER BY player_id').all<{player_id:number}>()).results.map(r=>r.player_id),retired);
  assert.deepEqual(await payrollClaims(1),priorClaims);
  assert.deepEqual((await db.prepare("SELECT * FROM season_archives WHERE season_number=1").all()).results,originalArchives);
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
  await fresh();
  await step(initializeAdministrativeEvents(db,session,command(),key('events'),now));
  await step(startAdministrativeClockWithOrderedCutoff(db,session,command(),key('start'),now,orderedBaseline.digest,receipt.resultDigest));
  const seal=await db.prepare('SELECT sealed_order,world_revision FROM player_contract_day_cutoffs WHERE generation=? AND tick=56').bind(world.generation).first<{sealed_order:number;world_revision:number}>();
  assert.deepEqual(seal,{sealed_order:1,world_revision:world.revision});
  assert.equal(await count('SELECT COUNT(*) AS n FROM player_contract_day_cutoffs'),57);
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
  console.log('PC_F1_REAL_OPENING_BOUNDARY_RESULT '+JSON.stringify({population:actual.length,retired:retired.length,closures:expectedClosures.length,seals:57,rollback:'verified',replay:'identical',scope:'S2-D1',elapsedMs:Math.round(performance.now()-started),activation:'HOLD',authority:'disposable-review-only'}));
  // Do not play Season 2 using unconverted legacy roster/payroll readers.
  return;
 }
 const prepared=await prepareSeasonTwo(db,session,priorWorld,prepareKey,now);
 assert.deepEqual(await prepareSeasonTwo(db,session,priorWorld,prepareKey,now),prepared);
 world=prepared.world;
 assert.equal(world.seasonNumber,2);assert.equal(world.phase,'preparing');assert.equal(world.day,0);
 assert.equal(await count("SELECT COUNT(*) AS n FROM player_market_values WHERE config_version IS NULL"),6400);
 await fresh();
 const refreshed=await invokeDevAdapter(db,session,now,source,'refresh-values');
 let updated=Number(refreshed.updated);
 for(let i=0;i<40;i++){
  const result=await refreshMarketValueIndexBatch(db);
  updated+=result.updated;
  if(result.ready)break;
 }
 assert.equal(updated,6400);
 const version=await marketValueIndexVersion();
 assert.equal((await marketValueIndexReadiness(db,version).first<{ready:number}>())?.ready,1);
 const after=await readOpeningObservation(db);
 assert.equal(after.idHighWater,before.idHighWater);assert.equal(after.rawRows.length,6400);
 const retired=new Set<number>();
 let changedValues=0;
 for(let i=0;i<before.rawRows.length;i++){
  const old=before.rawRows[i],row=after.rawRows[i],p=originalPlayers.get(old.id)!;
  const retires=p.age+1>=p.retirement_age;
  if(retires)retired.add(old.id);
  assert.equal(row.id,old.id);
  assert.deepEqual(JSON.parse(row.payload_json),{...p,age:p.age+1,career_status:retires?'retired':'active'});
  assert.deepEqual({batch:row.batch_id,generation:row.world_generation,entry:row.entry_season,portrait:row.snapshot_json,status:row.status,asset:row.asset_key,schema:row.schema_version,prompt:row.prompt_version},
   {batch:old.batch_id,generation:old.world_generation,entry:old.entry_season,portrait:old.snapshot_json,status:old.status,asset:old.asset_key,schema:old.schema_version,prompt:old.prompt_version});
  assert.equal(row.input_revision,old.input_revision+1);
  assert.equal(row.config_version,version);
  assert.equal(row.market_value_cc,marketValueIndexUpdate(row.id,row.input_revision,null,JSON.parse(row.payload_json)).value);
  if(retires)assert.equal(row.market_value_cc,0);
  if(row.market_value_cc!==old.market_value_cc)changedValues++;
 }
 assert.ok(retired.size>0);assert.ok(changedValues>0);
 const actualTerms=await terms();
 const nextClubs=new Set(reviewed.snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds));
 const oldD2=new Set(catalogue.bindings.filter(b=>!b.competitionId.startsWith('int-')&&b.competitionId.endsWith('-2')).flatMap(b=>b.clubIds));
 const nextD1=new Set(reviewed.snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')&&b.competitionId.endsWith('-1')).flatMap(b=>b.clubIds));
 const promoted=new Set([...nextD1].filter(c=>oldD2.has(c)));
 const eligible=new Map<string,number[]>(),expectedRates=new Map<number,number>();
 let expiryOnly=0,overlap=0;
 for(let i=0;i<originalTerms.length;i++){
  const old=originalTerms[i],retiring=retired.has(old.player_id),expires=old.scheduled_end_tick===56;
  if(retiring&&expires)overlap++;
  if(expires&&!retiring)expiryOnly++;
  assert.deepEqual(actualTerms[i],{...old,closed_tick:retiring||expires?56:null,close_reason:retiring?'retirement':expires?'expiry':null});
  if(!retiring&&!expires){
   const ids=eligible.get(old.club_key)??[];ids.push(old.player_id);eligible.set(old.club_key,ids);
   expectedRates.set(old.id,promoted.has(old.club_key)?Math.max(40,old.annual_salary_cc):old.annual_salary_cc);
  }
 }
 const adjusted=(await db.prepare("SELECT contract_id,annual_salary_cc FROM player_contract_promotion_salary ORDER BY contract_id").all<{contract_id:number;annual_salary_cc:number}>()).results;
 assert.deepEqual(adjusted,originalTerms.filter(t=>expectedRates.has(t.id)&&expectedRates.get(t.id)!>t.annual_salary_cc).map(t=>({contract_id:t.id,annual_salary_cc:40})));
 const rosterReport:{clubKey:string;players:number;primaryGK:number;eligibleGK:number}[]=[];
 for(const clubKey of serverCanonicalCatalogue().clubIds){
  const roster=await readPublicClubRoster(db,clubKey);
  assert.deepEqual(roster.players.map(p=>p.id).sort((a,b)=>a-b),(eligible.get(clubKey)??[]).slice().sort((a,b)=>a-b));
  if(nextClubs.has(clubKey))rosterReport.push({clubKey,players:roster.count,primaryGK:roster.players.filter(p=>p.primary_position==='GK').length,eligibleGK:roster.players.filter(p=>p.primary_position==='GK'||p.secondary_positions.includes('GK')).length});
 }
 assert.equal(rosterReport.length,256);
 const report={population:6400,retained:150,retired:retired.size,expiryOnly,overlap,remaining:rosterReport.reduce((n,r)=>n+r.players,0),min:Math.min(...rosterReport.map(r=>r.players)),max:Math.max(...rosterReport.map(r=>r.players)),below11:rosterReport.filter(r=>r.players<11),withoutPrimaryGK:rosterReport.filter(r=>!r.primaryGK),withoutEligibleGK:rosterReport.filter(r=>!r.eligibleGK),adjustedContracts:adjusted.length,valuesRefreshed:updated,valuesChanged:changedValues};
 assert.equal(report.remaining,expectedRates.size);
 assert.equal(report.remaining+report.retired+report.expiryOnly,6400);
 assert.equal(report.expiryOnly,0,'no opening contract expires after Season 1');
 await fresh();
 const rosterCheck=await invokeDevAdapter(db,session,now,source,'roster-check',{},true);
 assert.equal(rosterCheck.marketValuesReady,true);
 assert.deepEqual(rosterCheck.rosters,rosterReport.map(r=>({clubKey:r.clubKey,players:r.players,goalkeepers:r.primaryGK})).sort((a,b)=>a.clubKey<b.clubKey?-1:a.clubKey>b.clubKey?1:0));
 console.log('opening lifecycle actual D1 roster report:',JSON.stringify(report));
 assert.deepEqual(await payrollClaims(1),priorClaims);
 await play();
 const nextClaims=(await db.prepare("SELECT c.contract_id,c.annual_salary_cc,c.due_cc,r.day FROM payroll_claims c JOIN payroll_runs r ON r.id=c.run_id WHERE r.season=2 ORDER BY c.contract_id,r.day").all<{contract_id:number;annual_salary_cc:number;due_cc:number;day:number}>()).results;
 assert.equal(nextClaims.length,expectedRates.size*2);
 for(const claim of nextClaims){
  const rate=expectedRates.get(claim.contract_id);
  assert.ok(rate!==undefined);
  assert.equal(claim.annual_salary_cc,rate);
  assert.equal(claim.due_cc,claim.day===28?Math.floor(rate/2):rate-Math.floor(rate/2));
 }
 assert.deepEqual(await payrollClaims(1),priorClaims);
 assert.deepEqual((await db.prepare("SELECT * FROM season_archives WHERE season_number=1").all()).results,originalArchives);
 assert.equal(await count("SELECT COUNT(*) AS n FROM payroll_runs"),1280);
 assert.equal(await count("SELECT COUNT(*) AS n FROM match_lineup_result_receipts"),8164);
 assert.equal((await reconcileEconomy(db,access())).ok,true);
 assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
 console.log('opening lifecycle full fixture: PASS actual opening, two seasons, four paydays, all identities/attributes/history/values and effective rosters');
}
