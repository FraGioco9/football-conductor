import {expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../../src/database.ts';
import {loadApprovedSnapshot} from '../../src/approved-season-one.ts';
import {canonicalHash} from '../../src/catalogue-snapshot.ts';
import {prepareOrderedBaselineCapture as capture} from '../../src/ordered-epoch-baseline.ts';
import {prepareOrderedMixedV2WriteCandidate as candidate} from '../../src/ordered-v2-mixed-write-candidate.ts';
import {prepareOrderedV3WriteCandidate as v3} from '../../src/ordered-v3-write-candidate.ts';
import {prepareOrderedV2ReceiptEvidence as verifyV2} from '../../src/ordered-contract-fact-plan.ts';
import {prepareOrderedHistoryReview as review} from '../../src/ordered-history-review.ts';
import {boundedMixedWriterReview,boundedMixedMandateTransferReview,boundedMixedFreeAgentReview,boundedMixedReleaseReview,boundedMixedClubTransferReview,boundedMixedPrecontractReview,boundedMixedPrecontractDissolutionReview,boundedMixedIntegratedRenewalReleaseReview,boundedMixedIntegratedRenewalTransferReview,boundedMixedEffectiveRenewalResignReview,boundedMixedCanceledRenewalTransferReview,boundedMixedCanceledRenewalResignReview,boundedMixedDeepGenealogyReview} from './v3-writer-review.ts';
import {prepareOrderedStructuralReceiptBatch,type StructuralRequest,type StructuralReceipt} from '../../src/ordered-contract-fact-plan.ts';
import {profileReviewDatabase} from './ordered-resource-profile.ts';
import {prepareOrderedOperationPrefix as readPrefix} from '../../src/ordered-operation-prefix.ts';
import {prepareOrderedOrdinaryLineageEvidence as normalize} from '../../src/ordered-renewal-normalization.ts';
import {createOrderedCheckpointReviewSession as checkpointSession} from '../../src/ordered-checkpoint-review.ts';
import {abortUnless,packReviewGuards} from '../../src/atomic-guard.ts';
import {installDurableCheckpointReview,readDurableCheckpointPlayer,recoverDurableCheckpoint,type ReviewTrustTip} from './ordered-checkpoint-durable-review.ts';
import {createReviewTrustRegistry} from './ordered-checkpoint-trust-registry.ts';
import {createReviewReconciler} from './ordered-checkpoint-reconciliation.ts';
import {prepareOrderedMixedAdmission,type MixedAdmissionIdentity} from '../../src/ordered-mixed-admission.ts';
import {prepareOrderedRenewalReceipt} from '../../src/ordered-renewal-receipt.ts';
import {buildOrderedPlayerIndex,type PlayerIndexProof} from '../../src/ordered-checkpoint-player-index.ts';
import type {Checkpoint} from '../../src/ordered-checkpoint-protocol.ts';

export async function runMixedCandidate(transfer:boolean,signing=false,release=false,clubTransfer=false,precontract=false,dissolve=false,effectiveRelease=false,effectiveTransfer=false,effectiveResign=false,canceledAction:'release'|'transfer'|'resign'|null=null,canceledMultiple=false,effectiveCanceled=false,genealogyProbe=false,genealogyAction:'release'|'transfer'|'resign'|null=null,rootChanged=false,soleResign=false,resourceProbe=false,checkpointProbe=false,incrementalProbe=false,packedProbe=false,indexedProbe=false,durableProbe=false,recoveryProbe=false,trustProbe=false,reconcileProbe=false,admissionProbe=false){
 if(effectiveCanceled&&!effectiveRelease&&!effectiveTransfer)throw Error('effective canceled fixture requires closure');
 if(effectiveResign&&!effectiveRelease)throw Error('re-sign fixture requires effective release');
 if(dissolve&&!precontract)throw Error('dissolution fixture requires precontract');
 const bindings=env as unknown as {DB:Database;TEST_MIGRATIONS:Parameters<typeof applyD1Migrations>[1]};
 const db=bindings.DB;
 await applyD1Migrations(db as Parameters<typeof applyD1Migrations>[0],bindings.TEST_MIGRATIONS);
 const gen=(await db.prepare('SELECT generation FROM world_state WHERE id=1').first<{generation:string}>())!.generation;
 const batch=crypto.randomUUID(),agent=crypto.randomUUID(),operator=crypto.randomUUID(),now=1800000000,h='a'.repeat(64),root='b'.repeat(64);
 const population=resourceProbe?130:precontract?6:clubTransfer||release?5:signing?3:2;
 const run=(sql:string,...args:unknown[])=>db.prepare(sql).bind(...args).run();
 const rows=async(sql:string,...args:unknown[])=>(await db.prepare(sql).bind(...args).all()).results;
 await run("INSERT INTO player_generation_drafts(id,world_generation,season_number,account_id,options_json,candidates_json,count,seed,status,created_at,expires_at,committed_at) VALUES(?,?,0,'fixture','{}','[]',?,'fixture','committed',?,?,?)",batch,gen,population,now,now+3600,now);
 for(let id=1;id<=population;id++)await run('INSERT INTO generated_players(id,batch_id,world_generation,entry_season,payload_json,created_at) VALUES(?,?,?,0,?,?)',id,batch,gen,JSON.stringify({id,age:22,retirement_age:40,career_status:'active'}),now);
 await run("INSERT INTO player_signed_contracts(player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(1,?,'IT-1',?,0,1,56,125,40,100,200,'contract-draft-v1',125,'review-v3-baseline')",gen,now*1000);
 if(release||clubTransfer||precontract)for(const id of [4,5])await run("INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(?,?,?,'IT-1',?,0,1,56,125,40,100,200,'contract-draft-v1',125,?)",id+1000,id,gen,now*1000,'canonical-release-baseline-'+id);
 if(precontract)await run("INSERT INTO player_signed_contracts(id,player_id,world_generation,club_key,signed_at_ms,start_tick,duration_seasons,scheduled_end_tick,annual_salary_cc,minimum_cc,reference_cc,maximum_cc,policy_version,ai_demand_cc,signing_key) VALUES(1006,6,?,'IT-1',?,0,2,112,125,40,100,200,'contract-draft-v1',125,'canonical-precontract-long-baseline')",gen,now*1000);
 await run("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",agent,agent+'@example.invalid','fixture',now,now,now);
 await run('INSERT INTO admin_accounts(id,email_normalized,password_verifier,created_at) VALUES(?,?,?,?)',operator,operator+'@example.invalid','fixture',now);
 const old=(await db.prepare('SELECT id FROM player_signed_contracts WHERE player_id=1').first<{id:number}>())!.id;
 const snapshot=await loadApprovedSnapshot();
 await run('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(1,?,?,?,?,?)',gen,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now);
 await run("UPDATE world_state SET season_number=1,day=0,phase='preparing',revision=6401 WHERE id=1");
 // Synthetic publication evidence solely for the baseline reader. The real
 // publication writer requires 6400 slots and finance; do not claim parity.
 // Suspend only the two journal tables' triggers inside ONE isolated batch,
 // then restore byte-identical definitions before capturing the manifest.
 const triggerSql="SELECT name,sql FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('opening_world_runs','admin_operations') ORDER BY name";
 const triggers=(await db.prepare(triggerSql).all<{name:string;sql:string}>()).results;
 expect(triggers.length).toBeGreaterThan(0);
 expect(triggers.every(t=>/^[a-zA-Z0-9_]+$/.test(t.name)&&typeof t.sql==='string')).toBe(true);
 const opening=db.prepare('INSERT INTO opening_world_runs(run_key,world_generation,batch_index,request_hash,before_high_water,after_high_water,payload_json,draft_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)');
 // All synthetic batch rows use the reuse-only shape: no ID allocation
 // and no generated draft. Preserve the real table CHECK constraints.
 const high=population;
 const journal=[opening.bind(root,gen,-1,root,high,high,JSON.stringify({schema:'opening-persistence-v2',runKey:root,worldGeneration:gen,worldRevision:0,slotCount:6400,batchSize:25,initialHighWater:high,batchIntentHashes:Array(256).fill(h),contractClubs:Array.from({length:256},(_,i)=>'fixture-'+i),contractTerms:Array(6400).fill(1),baseline:[]}),null,now),
  ...Array.from({length:256},(_,i)=>opening.bind(root,gen,i,h,high,high,JSON.stringify({schema:'opening-batch-v1',runKey:root,index:i}),null,now)),
  opening.bind(root,gen,256,h,high,high,JSON.stringify({schema:'opening-publication-v1',runKey:root}),null,now)];
 await db.batch([...triggers.map(t=>db.prepare('DROP TRIGGER '+t.name)),...journal,
  db.prepare('INSERT INTO admin_operations(id,generation,idempotency_key,request_hash,account_id,command,expected_revision,resulting_revision,outcome_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind('review-publication',gen,'review-publication',h,operator,'publish-opening-world-v1',6400,6401,JSON.stringify({openingRunKey:root}),now),
  ...triggers.map(t=>db.prepare(t.sql))]);
 expect(await rows(triggerSql)).toEqual(triggers);
 expect(await rows('SELECT batch_index,before_high_water,after_high_water,draft_id FROM opening_world_runs ORDER BY batch_index')).toEqual(Array.from({length:258},(_,i)=>({batch_index:i-1,before_high_water:high,after_high_water:high,draft_id:null})));
 expect(await rows('SELECT * FROM opening_world_staging')).toEqual([]);
 const baseline=await capture(db,{generation:gen,revision:6401,seasonNumber:1},h);await db.batch(baseline.guards);
 expect(baseline.manifest.players.length).toBe(population);expect(baseline.manifest.terms.count).toBe(precontract?4:release||clubTransfer?3:1);expect(baseline.manifest.mandates.count).toBe(0);
 await db.batch(['player_contract_clock_epochs_hold_insert','player_contract_day_cutoffs_hold_insert'].map(n=>db.prepare('DROP TRIGGER '+n)));
 await run("INSERT INTO player_contract_clock_epochs VALUES(?,0,6401,?,?,'contract-clock-v2')",gen,baseline.digest,now*1000);
 await run("UPDATE world_state SET day=1,phase='active',revision=6402 WHERE id=1");
 await run("INSERT INTO player_contract_day_cutoffs VALUES(?,0,0,6402,?,'contract-clock-v2')",gen,now*1000);
 const scope={generation:gen,revision:6402,seasonNumber:1,day:1,phase:'active' as const,watermark:0};
 const acquire=(playerId:number,key:string,accountId:string=agent)=>({generation:gen,playerId,operationKey:key,consentDigest:h,action:{kind:'mandate_acquire' as const,accountId}});
 const make=(q:StructuralRequest,watermark:number,time:number)=>candidate(db,baseline.manifest,{...scope,watermark},q,now*1000+time);
 const tables=['player_signed_contracts','player_agent_mandates','player_contract_clock_operations','pc_contract_term_events','pc_clock_fact_obligations','pc_clock_fact_completions','player_contract_clock_renewal_overrides','economic_transactions','world_state'];
 const facts=()=>Promise.all(tables.map(t=>rows('SELECT * FROM '+t+' ORDER BY 1')));
 const reject=async(action:()=>Promise<unknown>)=>{const before=await facts();let error:unknown;try{await action()}catch(e){error=e}expect(error).toBeDefined();expect(String(error)).not.toMatch(/Expression tree is too large|SQLITE_ERROR: near|no such table|no such column/i);expect(await facts()).toEqual(before)};
 let checkpointFaultTriggers:{name:string}[]=[];
 let checkpointFault=false;
 const checkpointDb:Database={prepare:sql=>db.prepare(sql),batch:statements=>checkpointFault?db.batch([...checkpointFaultTriggers.map(t=>db.prepare('DROP TRIGGER '+t.name)),db.prepare("UPDATE player_contract_clock_operations SET result_json=result_json||' ' WHERE generation=? AND operation_order=1").bind(gen),...statements]):db.batch(statements)};
 const checkpointProfile=profileReviewDatabase(checkpointDb);
 const durable=durableProbe?await installDurableCheckpointReview(db):null;
 const durableFacts=()=>Promise.all(['artifact','proof','completion','head'].map(t=>rows('SELECT * FROM review_cp_'+t+' ORDER BY 1,2')));
 let trustTip:ReviewTrustTip|null=null;
 const trust=trustProbe?await createReviewTrustRegistry(gen,baseline.digest):null;
 const reconciler=reconcileProbe&&trust&&durable?createReviewReconciler(db,baseline.manifest,trust,durable.publish):null;
 const publisher=reconciler?.publish??durable?.publish;
 const recoverTrusted=async()=>{if(!trust)throw Error('trust fixture disabled');const records=trust.read(),tips=await trust.verifyCurrent(records);const result=await recoverDurableCheckpoint(db,tips[tips.length-1],tips);await trust.verifyCurrent(records);return result;};
 let checkpoints=checkpointProbe?checkpointSession(checkpointProfile.db,baseline.manifest,indexedProbe?'indexed-review':packedProbe?'retained-packed':incrementalProbe?'retained':'full',publisher):null;
 const compareIndexedAdmission=async(session:NonNullable<typeof checkpoints>,s:typeof scope,i:MixedAdmissionIdentity)=>{
  const prior=session.current();if(!prior)throw Error('missing admission checkpoint');
  const proof=JSON.parse(JSON.stringify(session.playerProof(i.playerId))) as PlayerIndexProof;
  const fullProfile=profileReviewDatabase(db),full=await prepareOrderedMixedAdmission(fullProfile.db,baseline.manifest,s,i);
  const fullReads=fullProfile.snapshot().readCalls,start=checkpointProfile.snapshot().readCalls;
  const indexed=await session.admit(s,i,proof),indexedReads=checkpointProfile.snapshot().readCalls-start;
  expect(indexed.kind).toBe(full.kind);expect(indexed.guards.length).toBe(full.guards.length);
  if(full.kind==='fresh'&&indexed.kind==='fresh'){
   const {guards:fg,...fh}=full.history,{guards:ig,...ih}=indexed.history;
   expect(ih).toEqual(fh);expect(ig.length).toBe(fg.length);
   expect(indexed.identity).toEqual(full.identity);expect(indexed.operationOrder).toBe(full.operationOrder);expect(indexed.observedTick).toBe(full.observedTick);
  }else if(full.kind==='replay'&&indexed.kind==='replay'){
   expect(indexed.version).toBe(full.version);expect(indexed.receipt).toEqual(full.receipt);
  }else throw Error('indexed admission mismatch');
  if(prior.checkpoint.scope.watermark>0)expect(indexedReads).toBeLessThan(fullReads);else expect(indexedReads).toBe(fullReads);
  const before=await facts();await fullProfile.db.batch(full.guards);await checkpointProfile.db.batch(indexed.guards);expect(await facts()).toEqual(before);
  await reject(()=>session.admit(s,i,{...proof,evidence:{...proof.evidence,careerStatus:proof.evidence.careerStatus==='active'?'retired':'active'}}));
  await reject(()=>session.admit(s,{...i,playerId:3-i.playerId},proof));
  if(prior.checkpoint.scope.watermark>0){
   // Even cached historical evidence is pinned in the final batch.
   checkpointFaultTriggers=(await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='player_contract_clock_operations' AND upper(sql) LIKE '%BEFORE UPDATE%' ORDER BY name").all<{name:string}>()).results;
   expect(checkpointFaultTriggers.length).toBeGreaterThan(0);
   checkpointFault=true;try{await reject(()=>checkpointProfile.db.batch(indexed.guards));}finally{checkpointFault=false;}
   expect(await facts()).toEqual(before);
  }
  console.log('PC_F1_CHECKPOINT_ADMISSION '+JSON.stringify({kind:indexed.kind,version:i.version,watermark:s.watermark,previous:prior.checkpoint.scope.watermark,playerId:i.playerId,fullReads,indexedReads,guards:indexed.guards.length}));
 };
 // Real V3 replay receipts, not invented structural operation keys.
 const indexedV3History:unknown[]=[];
 const compareIndexedV3Replays=async(session:NonNullable<typeof checkpoints>,s:typeof scope)=>{
  const prior=session.current();if(!prior)throw Error('missing V3 replay checkpoint');
  for(const request of indexedV3History){
   const encoded=await prepareOrderedRenewalReceipt(db,request),r=encoded.receipt,q=r.request;
   if(r.operationOrder>s.watermark)throw Error('uncommitted V3 replay fixture');
   const identity:MixedAdmissionIdentity={generation:q.generation,playerId:q.playerId,operationKey:q.operationKey,requestHash:encoded.requestHash,version:'v3',kind:q.kind};
   const proof=JSON.parse(JSON.stringify(session.playerProof(q.playerId))) as PlayerIndexProof;
   const fullProfile=profileReviewDatabase(db),full=await prepareOrderedMixedAdmission(fullProfile.db,baseline.manifest,s,identity);
   const fullReads=fullProfile.snapshot().readCalls,start=checkpointProfile.snapshot().readCalls;
   const indexed=await session.admit(s,identity,proof),indexedReads=checkpointProfile.snapshot().readCalls-start;
   const actualCandidate=await v3(db,baseline.manifest,s,request);
   if(full.kind!=='replay'||full.version!=='v3'||indexed.kind!=='replay'||indexed.version!=='v3'||actualCandidate.kind!=='replay')throw Error('V3 replay required');
   expect(indexed.receipt).toEqual(r);expect(full.receipt).toEqual(r);expect(actualCandidate.result).toEqual(r);
   expect(indexed.guards.length).toBe(full.guards.length);expect(actualCandidate.statements.length).toBe(full.guards.length);
   if(prior.checkpoint.scope.watermark>0)expect(indexedReads).toBeLessThan(fullReads);else expect(indexedReads).toBe(fullReads);
   const before=await facts();await db.batch(actualCandidate.statements);await fullProfile.db.batch(full.guards);await checkpointProfile.db.batch(indexed.guards);
   expect(await facts()).toEqual(before);
   await reject(()=>session.admit(s,{...identity,requestHash:'f'.repeat(64)},proof));
   await reject(()=>session.admit(s,{...identity,kind:q.kind==='renewal'?'renewal_cancel':'renewal'},proof));
   await reject(()=>session.admit(s,identity,{...proof,evidence:{...proof.evidence,careerStatus:'retired'}}));
   // A historical signature cannot be silently rewritten after a valid later
   // mandate, retraction, replacement or release. Corrupt within the batch
   // and require all historical receipt/fact guards to roll back the mutation.
   if(prior.checkpoint.scope.watermark>0){
    checkpointFaultTriggers=(await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='player_contract_clock_operations' AND upper(sql) LIKE '%BEFORE UPDATE%' ORDER BY name").all<{name:string}>()).results;
    expect(checkpointFaultTriggers.length).toBeGreaterThan(0);
    checkpointFault=true;try{await reject(()=>checkpointProfile.db.batch(indexed.guards));}finally{checkpointFault=false;}
    expect(await facts()).toEqual(before);
   }
   console.log('PC_F1_CHECKPOINT_V3_REPLAY '+JSON.stringify({kind:q.kind,order:r.operationOrder,watermark:s.watermark,previous:prior.checkpoint.scope.watermark,fullReads,indexedReads,guards:indexed.guards.length}));
  }
 };
 const checkpointAt=async(s:typeof scope)=>{
  const session=checkpoints;
  if(!session)throw Error('checkpoint fixture disabled');
  if(admissionProbe&&session.current()){
   await compareIndexedAdmission(session,s,{generation:gen,playerId:1,operationKey:'indexed-fresh-v2-'+s.watermark,requestHash:h,version:'v2',kind:'mutual_release'});
   await compareIndexedAdmission(session,s,{generation:gen,playerId:2,operationKey:'indexed-fresh-v3-'+s.watermark,requestHash:h,version:'v3',kind:'renewal'});
   const request=acquire(1,'canonical-before-v3'),requestHash=await canonicalHash(['contract-structural-request-v2',request]);
   await compareIndexedAdmission(session,s,{generation:gen,playerId:1,operationKey:request.operationKey,requestHash,version:'v2',kind:'mandate_acquire'});
   await compareIndexedV3Replays(session,s);
  }
  const before=await facts(),reference=await review(db,baseline.manifest,s,[1,2]);await db.batch(reference.guards);
  const initialReads=checkpointProfile.snapshot().readCalls,preview=await session.prepare(s),incrementalReads=checkpointProfile.snapshot().readCalls-initialReads;
  expect(preview.players).toEqual(reference.players);expect(preview.historyDigest).toBe(reference.digest);
  expect(preview.prefixDigest).toBe(reference.prefixDigest);expect(preview.cutoffDigest).toBe(reference.cutoffDigest);
  expect(preview.checkpoint.roots.population).toBe(reference.populationDigest);
  expect(preview.checkpoint.roots.authority).toBe(h);
  expect(preview.populationCount).toBe(2);
  const prior=session.current(),priorIndex=session.currentIndex();
  const priorProof=indexedProbe&&priorIndex?session.playerProof(1):null;
  expect(preview.checkpoint.previousDigest).toBe(prior?.digest??baseline.digest);
  expect(preview.checkpoint.sequence).toBe((prior?.checkpoint.sequence??0)+1);
  // Independently rebuild the exact full scope, not from checkpoint state.
  const fullProfile=profileReviewDatabase(db),fresh=checkpointSession(fullProfile.db,baseline.manifest),full=await fresh.prepare(s),fullReads=fullProfile.snapshot().readCalls;
  if(incrementalProbe){
   if(!recoveryProbe&&(prior?.checkpoint.scope.watermark??0)>0)expect(incrementalReads).toBeLessThan(fullReads);else if(!recoveryProbe||!prior)expect(incrementalReads).toBe(fullReads);
   console.log('PC_F1_CHECKPOINT_SUFFIX '+JSON.stringify({watermark:s.watermark,previous:prior?.checkpoint.scope.watermark??0,incrementalReads,fullReads}));
  }
  expect(full.checkpoint.roots).toEqual(preview.checkpoint.roots);expect(full.players).toEqual(preview.players);
  expect(full.historyDigest).toBe(preview.historyDigest);await fresh.accept(full);
  await reject(()=>session.accept(full)); // foreign session object
  const corrupted=await session.prepare(s);corrupted.checkpoint={...corrupted.checkpoint,roots:{...corrupted.checkpoint.roots,terms:'f'.repeat(64)}};
  await reject(()=>session.accept(corrupted));expect(session.current()).toEqual(prior);
  if(incrementalProbe&&(prior?.checkpoint.scope.watermark??0)>0){
   // Tamper with a COVERED raw V2 receipt inside the same transaction.
   // No order/revision change; retained exact guards detect the mutation.
   checkpointFaultTriggers=(await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='player_contract_clock_operations' AND upper(sql) LIKE '%BEFORE UPDATE%' ORDER BY name").all<{name:string}>()).results;
   expect(checkpointFaultTriggers.length).toBeGreaterThan(0);
   expect(checkpointFaultTriggers.every(t=>/^[a-zA-Z0-9_]+$/.test(t.name))).toBe(true);
   checkpointFault=true;
   try{await reject(()=>session.accept(preview));}finally{checkpointFault=false;}
   expect(session.current()).toEqual(prior);
   expect((await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='player_contract_clock_operations' AND upper(sql) LIKE '%BEFORE UPDATE%' ORDER BY name").all<{name:string}>()).results).toEqual(checkpointFaultTriggers);
  }
  if(durable){
   const stored=await durableFacts();durable.injectFailure(true);
   try{await reject(()=>session.accept(preview));}finally{durable.injectFailure(false);}
   expect(await durableFacts()).toEqual(stored);expect(session.current()).toEqual(prior);
   if(reconciler){const intent=reconciler.pending(),records=trust!.read();expect(intent?.tip.digest).toBe(preview.digest);await reject(()=>reconciler.reconcile());await reject(()=>reconciler.abandon(preview.digest));expect(reconciler.pending()).toEqual(intent);expect(trust!.read()).toEqual(records);}
  }
  const beforeAccept=checkpointProfile.snapshot();
  const accepted=await session.accept(preview);expect(accepted.digest).toBe(preview.digest);
  if(packedProbe)console.log('PC_F1_CHECKPOINT_PACKED '+JSON.stringify({watermark:s.watermark,statements:checkpointProfile.snapshot().batchStatements-beforeAccept.batchStatements}));
  if(indexedProbe){
   const index=session.currentIndex();expect(index).not.toBeNull();expect(index!.anchor.context.checkpointDigest).toBe(accepted.digest);expect(index!.anchor.count).toBe(2);
   if(priorProof)await reject(()=>session.verifyPlayer(1,priorProof));
   for(const id of [1,2]){
    const proof=JSON.parse(JSON.stringify(session.playerProof(id)));
    const evidence=await session.verifyPlayer(id,proof);
    const {playerId,entrySeason,...projection}=reference.players[id-1];
    expect(evidence.history).toEqual(projection);expect(evidence.identity[0]).toBe(playerId);expect(evidence.identity[1]).toBe(entrySeason);
    await reject(()=>session.verifyPlayer(3-id,proof));
    await reject(()=>session.verifyPlayer(id,{...proof,evidence:{...proof.evidence,careerStatus:'retired'}}));
    await reject(()=>session.verifyPlayer(id,{...proof,siblings:['f'.repeat(64)]}));
    await reject(()=>session.verifyPlayer(id,{...proof,anchor:{...proof.anchor,count:3}}));
   }
   expect(()=>session.playerProof(3)).toThrow('ordered_checkpoint_player_index_invalid');
   console.log('PC_F1_CHECKPOINT_INDEX '+JSON.stringify({watermark:s.watermark,count:index!.anchor.count,proofDepth:session.playerProof(1).siblings.length}));
   if(durable){
    const n=accepted.checkpoint.sequence,stored=await durableFacts();
    expect(stored.map(x=>x.length)).toEqual([n,n*2,n,1]);
    for(const id of [1,2]){
     const recovered=await readDurableCheckpointPlayer(db,gen,id);
     expect(recovered.checkpoint).toEqual(accepted.checkpoint);expect(recovered.digest).toBe(accepted.digest);expect(recovered.anchorDigest).toBe(index!.anchorDigest);
     expect(recovered.evidence).toEqual(await session.verifyPlayer(id,session.playerProof(id)));
    }
    await reject(()=>readDurableCheckpointPlayer(db,gen,3));
    await reject(()=>readDurableCheckpointPlayer(db,crypto.randomUUID(),1));
    await reject(()=>run('UPDATE review_cp_artifact SET digest=? WHERE generation=? AND sequence=?','f'.repeat(64),gen,n));
    await reject(()=>run('DELETE FROM review_cp_completion WHERE generation=? AND sequence=?',gen,n));
    await reject(()=>run('UPDATE review_cp_head SET sequence=? WHERE generation=?',n-1,gen));
    // Simulate a competing writer replaying the previously accepted CAS.
    const competing=await durable.publish(db,{previous:prior,artifact:accepted,anchorDigest:index!.anchorDigest,proofs:[session.playerProof(1),session.playerProof(2)]});
    await reject(()=>db.batch(competing));
    expect(await durableFacts()).toEqual(stored);
    console.log('PC_F1_CHECKPOINT_DURABLE '+JSON.stringify({watermark:s.watermark,sequence:n,artifacts:n,proofs:n*2,completions:n,head:1}));
    if(recoveryProbe){
     const nextTip:ReviewTrustTip={generation:gen,sequence:n,digest:accepted.digest,anchorDigest:index!.anchorDigest};
     if(trustTip)await reject(()=>recoverDurableCheckpoint(db,trustTip!));
     await reject(()=>recoverDurableCheckpoint(db,{...nextTip,digest:'f'.repeat(64)}));
     await reject(()=>recoverDurableCheckpoint(db,{...nextTip,anchorDigest:'f'.repeat(64)}));
     if(trust){
      // D1 is already committed, independent authority not yet advanced.
      // No automatic promotion from SQL; the old registry tip must fail.
      const previousRecords=trust.read();await reject(recoverTrusted);
      const expected=previousRecords.length?await canonicalHash(previousRecords[previousRecords.length-1]):baseline.digest;
      await reject(()=>trust.advance(expected,{...nextTip,sequence:n+1},accepted.checkpoint.previousDigest));
      await reject(()=>trust.advance('f'.repeat(64),nextTip,accepted.checkpoint.previousDigest));
      let signed;
      if(reconciler){
       const intent=reconciler.pending();expect(intent?.tip).toEqual(nextTip);await reject(()=>reconciler.abandon(nextTip.digest));expect(reconciler.pending()).toEqual(intent);
       // Failed publication and lost response are modeled by a fresh
       // recovery invocation using only the independently retained intent.
       // Corrupt the pending target's stored proof and reject before signing.
       const saved=await db.prepare('SELECT proof_json FROM review_cp_proof WHERE generation=? AND sequence=? AND player_id=1').bind(gen,n).first<{proof_json:string}>();
       const trigger=await db.prepare("SELECT sql FROM sqlite_master WHERE name='review_cp_proof_no_update'").first<{sql:string}>();
       if(!saved||!trigger)throw Error('missing review proof');
       const replace=async(value:string)=>db.batch([db.prepare('DROP TRIGGER review_cp_proof_no_update'),db.prepare('UPDATE review_cp_proof SET proof_json=? WHERE generation=? AND sequence=? AND player_id=1').bind(value,gen,n),db.prepare(trigger.sql)]);
       const bad=JSON.parse(saved.proof_json) as PlayerIndexProof;
       await replace(JSON.stringify({...bad,siblings:['f'.repeat(64)]}));
       try{await reject(()=>reconciler.reconcile());expect(trust.read()).toEqual(previousRecords);expect(reconciler.pending()).toEqual(intent);}finally{await replace(saved.proof_json);}
       signed=await reconciler.reconcile();expect(reconciler.pending()).toBeNull();
       expect(await reconciler.reconcile()).toEqual(signed); // lost ack retry
       expect(await durableFacts()).toEqual(stored);
       console.log('PC_F1_CHECKPOINT_RECONCILE '+JSON.stringify({sequence:n,rollback:'hold',corruptPending:'hold',reconciled:'pass',retry:'idempotent'}));
      }else signed=await trust.advance(expected,nextTip,accepted.checkpoint.previousDigest);
      await reject(()=>trust.advance(expected,nextTip,accepted.checkpoint.previousDigest));
      const records=trust.read();expect(records.length).toBe(n);expect(records[n-1]).toEqual(signed);
      if(previousRecords.length)await reject(()=>trust.verifyCurrent(previousRecords));
      const corrupt=structuredClone(records);corrupt[0]={...corrupt[0],signature:'f'.repeat(64)};
      await reject(()=>trust.verifyCurrent(corrupt));
      const altered=structuredClone(records);altered[0]={...altered[0],body:{...altered[0].body,tip:{...altered[0].body.tip,anchorDigest:'f'.repeat(64)}}};
      await reject(()=>trust.verifyCurrent(altered));
      expect((await trust.verifyCurrent(records)).length).toBe(n);
     }
     const recovered=trust?await recoverTrusted():await recoverDurableCheckpoint(db,nextTip);
     expect(recovered.artifact).toEqual(accepted);expect(recovered.headers.length).toBe(s.watermark);
     expect(recovered.proofs.length).toBe(2);
     // New producer instance, no retained prefix, statements or previous
     // session cache. Authority tip is external to the disposable SQL DB.
     const restarted=checkpointSession(checkpointProfile.db,baseline.manifest,'indexed-review',publisher);
     await restarted.restore(trust?recoverTrusted:()=>recoverDurableCheckpoint(db,nextTip));
     expect(restarted.current()).toEqual(accepted);expect(restarted.currentIndex()).toEqual(index);
     for(const id of [1,2])expect(await restarted.verifyPlayer(id,restarted.playerProof(id))).toEqual(await session.verifyPlayer(id,session.playerProof(id)));
     await reject(()=>restarted.restore(()=>recoverDurableCheckpoint(db,nextTip)));
     if(trust&&n===6){
      // Replace an earlier index and all its proofs with a self-consistent
      // alternative, keeping the current checkpoint and anchor unchanged.
      const oldArtifact=await db.prepare('SELECT checkpoint_json,digest,anchor_digest FROM review_cp_artifact WHERE generation=? AND sequence=1').bind(gen).first<{checkpoint_json:string;digest:string;anchor_digest:string}>();
      if(!oldArtifact)throw Error('missing historical checkpoint');
      const oldProofs=(await db.prepare('SELECT player_id,proof_json FROM review_cp_proof WHERE generation=? AND sequence=1 ORDER BY player_id').bind(gen).all<{player_id:number;proof_json:string}>()).results;
      const c=JSON.parse(oldArtifact.checkpoint_json) as Checkpoint;
      const evidence=oldProofs.map(row=>(JSON.parse(row.proof_json) as PlayerIndexProof).evidence);
      const alternative=await buildOrderedPlayerIndex(c,oldArtifact.digest,[{...evidence[0],careerStatus:evidence[0].careerStatus==='active'?'retired':'active'},...evidence.slice(1)]);
      expect(alternative.anchorDigest).not.toBe(oldArtifact.anchor_digest);
      const triggers=(await db.prepare("SELECT name,sql FROM sqlite_master WHERE name IN ('review_cp_artifact_no_update','review_cp_proof_no_update','review_cp_completion_no_update') ORDER BY name").all<{name:string;sql:string}>()).results;
      expect(triggers.length).toBe(3);
      const replaceIndex=async(anchorDigest:string,proofJson:(id:number)=>string)=>{
       await db.batch([...triggers.map(t=>db.prepare('DROP TRIGGER '+t.name)),db.prepare('UPDATE review_cp_artifact SET anchor_digest=? WHERE generation=? AND sequence=1').bind(anchorDigest,gen),db.prepare('UPDATE review_cp_completion SET anchor_digest=? WHERE generation=? AND sequence=1').bind(anchorDigest,gen),...oldProofs.map(row=>db.prepare('UPDATE review_cp_proof SET proof_json=? WHERE generation=? AND sequence=1 AND player_id=?').bind(proofJson(row.player_id),gen,row.player_id)),...triggers.map(t=>db.prepare(t.sql))]);
      };
      await replaceIndex(alternative.anchorDigest,id=>JSON.stringify(alternative.proof(id)));
      try{
       expect((await recoverDurableCheckpoint(db,nextTip)).artifact).toEqual(accepted);
       await reject(recoverTrusted);
      }finally{await replaceIndex(oldArtifact.anchor_digest,id=>oldProofs.find(row=>row.player_id===id)!.proof_json);}
      expect(await durableFacts()).toEqual(stored);
      expect((await recoverTrusted()).artifact).toEqual(accepted);
      console.log('PC_F1_CHECKPOINT_TRUST '+JSON.stringify({sequence:n,signedRecords:trust.read().length,oldAnchorForgery:'rejected',staleRegistry:'rejected',gap:'hold'}));
     }
     trustTip=nextTip;
     console.log('PC_F1_CHECKPOINT_RECOVERY '+JSON.stringify({watermark:s.watermark,sequence:n,headers:recovered.headers.length,seals:recovered.seals.length,proofs:recovered.proofs.length}));
     // Replace only after replay/negative checks on original session.
     await reject(()=>session.accept(preview));await reject(()=>restarted.accept(preview));checkpoints=restarted;
    }
   }
  }
  if(admissionProbe){
   await compareIndexedAdmission(session,s,{generation:gen,playerId:1,operationKey:'indexed-exact-'+s.watermark,requestHash:h,version:'v2',kind:'mutual_release'});
   await compareIndexedV3Replays(session,s);
   if(s.watermark>0)await reject(()=>session.admit({...s,watermark:s.watermark-1},{generation:gen,playerId:1,operationKey:'indexed-stale',requestHash:h,version:'v2',kind:'mutual_release'},session.playerProof(1)));
  }
  await reject(()=>session.accept(preview));expect(session.current()).toEqual(accepted);
  expect(await facts()).toEqual(before);
  return accepted;
 };
 if(checkpoints)await checkpointAt(scope);
 if(incrementalProbe){const p=await readPrefix(db,scope);await reject(()=>readPrefix(db,scope,{...p}));}
 const seed=await make(acquire(1,'canonical-before-v3'),0,1);expect(seed.kind).toBe('fresh');
 await reject(()=>db.batch(seed.statements)); // Installed HOLD must refuse.
 const initial=await facts();
 await db.batch((genealogyAction?boundedMixedDeepGenealogyReview():genealogyProbe?boundedMixedEffectiveRenewalResignReview():canceledAction==='resign'?boundedMixedCanceledRenewalResignReview():canceledAction?boundedMixedCanceledRenewalTransferReview():effectiveResign?boundedMixedEffectiveRenewalResignReview():effectiveTransfer?boundedMixedIntegratedRenewalTransferReview():effectiveRelease?boundedMixedIntegratedRenewalReleaseReview():dissolve?boundedMixedPrecontractDissolutionReview():precontract?boundedMixedPrecontractReview():clubTransfer?boundedMixedClubTransferReview():release?boundedMixedReleaseReview():signing?boundedMixedFreeAgentReview():transfer?boundedMixedMandateTransferReview():boundedMixedWriterReview()).map(s=>db.prepare(s)));
 expect(await facts()).toEqual(initial);
 await db.batch(seed.statements);
 const first=await verifyV2(db,gen,1);expect(first.acquiredMandateId).not.toBeNull();await db.batch(first.guards);
 const renewal={schema:'contract-renewal-facts-v3' as const,operationOrder:2,observedTick:0,worldRevision:6402,recordedAtMs:now*1000+2,successorContractId:old+1,
  request:{generation:gen,playerId:1,clubKey:'IT-1',operationKey:'canonical-v3-renew',consentDigest:h,oldContractId:old,kind:'renewal' as const,terms:{durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',signedMandateId:first.acquiredMandateId}}};
 const renew=await v3(db,baseline.manifest,{...scope,watermark:1},renewal);expect(renew.kind).toBe('fresh');await db.batch(renew.statements);
 if(admissionProbe)indexedV3History.push(renewal);
 const q=acquire(2,'canonical-after-v3');
 const next=await make(q,2,3),race=await make(q,2,3);expect(next.kind).toBe('fresh');if(next.kind!=='fresh')throw Error('fresh required');
 const expected={schema:'contract-facts-v2',generation:gen,playerId:2,kind:'mandate_acquire',operationOrder:3,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:null,newMandate:[2,agent,0],signingKey:null,acquisitionKey:'pc-clock:'+gen+':3:mandate'};
 expect(next.result).toEqual(expected);expect(next.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',q]));expect(next.resultDigest).toBe(await canonicalHash(expected));
 await reject(()=>make(q,1,3));
 await reject(()=>make(acquire(1,'duplicate-mandate'),2,3));
 await reject(()=>make(acquire(2,'missing-account','missing'),2,3));
 await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>make(q,2,3));await reject(()=>db.batch(next.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
 await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_v2_writer'),...next.statements]));
 await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'candidate fault'); END"),...next.statements]));
 const terms=await rows('SELECT * FROM player_signed_contracts ORDER BY id'),edges=await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order');
 await db.batch(next.statements);await reject(()=>db.batch(race.statements));
 const proof=await verifyV2(db,gen,3);expect(proof.receipt).toEqual(expected);await db.batch(proof.guards);
 const replay=await make(q,3,4);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(expected);await db.batch(replay.statements);
 await reject(()=>make({...q,consentDigest:'c'.repeat(64)},3,4));await reject(()=>make(acquire(2,'re-acquire'),3,4));
 const live=await review(db,baseline.manifest,{...scope,watermark:3},[1,2]);expect(live.players[0].future?.id).toBe(old+1);expect(live.players[1].mandate?.id).toBe(proof.acquiredMandateId);await db.batch(live.guards);
 const sealed=await review(db,baseline.manifest,{...scope,watermark:3},[1,2],{kind:'sealed',tick:0});expect(sealed.players[0].future).toBeNull();expect(sealed.players[1].mandate).toBeNull();await db.batch(sealed.guards);
 expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(terms);expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);
 if(resourceProbe){
  // The actual migrated schema and bounded receipt-owned writer create
  // every fact. Bulk seed uses canonical receipt serialization with the
  // existing SQL admission, deliberately not the full admission reader
  // for every synthetic seed (that would benchmark fixture construction).
  // Every measured read still verifies the complete baseline/prefix.
  const metrics:Record<string,unknown>[]=[];
  const selected=(n:number)=>Array.from({length:n},(_,i)=>i+1);
  const measure=async(w:number,n:number)=>{
   const p=profileReviewDatabase(db),s={...scope,watermark:w};
   const t=performance.now(),h=await review(p.db,baseline.manifest,s,selected(n));
   const preparationMs=performance.now()-t,prep=p.snapshot(),guards=h.guards.length;
   const before=performance.now();await p.db.batch(h.guards);const commitMs=performance.now()-before;
   const total=p.snapshot();
   expect(h.scope.watermark).toBe(w);expect(h.populationCount).toBe(130);expect(h.players.length).toBe(n);
   expect(h.players[0].current?.id).toBe(old);expect(h.players[0].future?.id).toBe(old+1);
   expect(h.players.every(v=>v.watermark===w)).toBe(true);
   // Exact certified R3.2a fixture coefficients, minus one read per
   // ordinary operation; all atomic guard predicates/counts are preserved.
   expect(prep.readCalls).toBe(10+2*w+Math.ceil(w/16)+n);
   expect(guards).toBe(12*w+12+n);
   expect(prep.batchStatements).toBe(11);
   expect(total.batchStatements-prep.batchStatements).toBe(guards);
   const item={kind:'history',watermark:w,selected:n,guards,preparationMs,commitMs,prep,total,digest:h.digest};
   metrics.push(item);console.log('PC_F1_R3_2 '+JSON.stringify(item));return item;
  };
  const measureCandidate=async(w:number,request:StructuralRequest,replaying:boolean)=>{
   const p=profileReviewDatabase(db),start=performance.now();
   const plan=await candidate(p.db,baseline.manifest,{...scope,watermark:w},request,now*1000+w+1);
   const preparationMs=performance.now()-start,prep=p.snapshot();
   expect(plan.kind).toBe(replaying?'replay':'fresh');
   const before=performance.now();await p.db.batch(plan.statements);const commitMs=performance.now()-before;
   const total=p.snapshot(),item={kind:replaying?'replay':'fresh',watermark:w,selected:1,guardsAndWriteStatements:plan.statements.length,preparationMs,commitMs,prep,total};
   expect(total.batchStatements-prep.batchStatements).toBe(plan.statements.length);
   metrics.push(item);console.log('PC_F1_R3_2 '+JSON.stringify(item));return item;
  };
  // Independent ordinary reader remains the reference for each paged
  // dispatch. Verify the same normalized event, ownership IDs and guard
  // cardinality, including the exact previously fetched raw JSON predicate.
  const compareDispatch=async(w:number)=>{
   const p=await readPrefix(db,{...scope,watermark:w});await db.batch(p.guards);
   const snapshots=await db.prepare('SELECT operation_order,kind,result_json FROM player_contract_clock_operations WHERE generation=? ORDER BY operation_order').bind(gen).all<{operation_order:number;kind:string;result_json:string}>();
   expect(snapshots.results.length).toBe(w);
   for(const row of snapshots.results){
    const direct=await normalize(db,gen,row.operation_order),paged=await normalize(db,gen,row.operation_order,{kind:row.kind,result_json:row.result_json});
    const {guards:d,...a}=direct,{guards:b,...c}=paged;
    expect(c).toEqual(a);expect(p.operations[row.operation_order-1]).toEqual(a);expect(b.length).toBe(d.length);await db.batch([...d,...b]);
   }
   const first=snapshots.results[0],renew=snapshots.results[1];
   // A valid but differently encoded V2 result is not the pinned raw row.
   await reject(async()=>{const bad=await normalize(db,gen,1,{kind:first.kind,result_json:' '+first.result_json});await db.batch(bad.guards)});
   await reject(()=>normalize(db,gen,1,{kind:'transfer',result_json:first.result_json}));
   await reject(()=>normalize(db,gen,1,{kind:first.kind,result_json:renew.result_json}));
   await reject(()=>normalize(db,gen,2,{kind:renew.kind,result_json:' '+renew.result_json}));
   await reject(()=>normalize(db,gen,1,{kind:'season_boundary',result_json:first.result_json}));
  };
  await compareDispatch(3);
  // A separate prefix-only measurement reuses the same DB adapter and
  // private prefix identity. The 130-player resource fixture intentionally
  // exceeds the complete checkpoint-producer's 64-player cohort bound.
  const retainedProfile=profileReviewDatabase(db);
  let retainedPrefix:Awaited<ReturnType<typeof readPrefix>>|undefined;
  const measurePacked=async(w:number)=>{
   const previous=retainedPrefix?.scope.watermark??0,s={...scope,watermark:w};
   const p=profileReviewDatabase(db),full=await readPrefix(p.db,s);
   const fullReads=p.snapshot().readCalls;
   await p.db.batch(full.guards);
   const before=retainedProfile.snapshot(),next=await readPrefix(retainedProfile.db,s,retainedPrefix);
   const incrementalReads=retainedProfile.snapshot().readCalls-before.readCalls;
   expect(next.digest).toBe(full.digest);expect(next.headers).toEqual(full.headers);expect(next.operations).toEqual(full.operations);
   expect(next.guards.length).toBe(full.guards.length);
   if(previous>0)expect(incrementalReads).toBeLessThan(fullReads);else expect(incrementalReads).toBe(fullReads);
   const packed=packReviewGuards(retainedProfile.db,next.guards);
   expect(packed.length).toBeLessThan(next.guards.length);
   const oldFacts=await facts();await retainedProfile.db.batch(packed);expect(await facts()).toEqual(oldFacts);
   retainedPrefix=next;
   console.log('PC_F1_PREFIX_PACKED '+JSON.stringify({watermark:w,previous,fullReads,incrementalReads,guards:next.guards.length,packedStatements:packed.length}));
   return next;
  };
  if(packedProbe){
   // Exhaustively fail each position of a four-condition pack, including
   // SQL NULL/empty results. An unknown statement stays in its own place.
   const pass=()=>abortUnless(db,'SELECT 1 WHERE ?=1',[1]);
   const untouched=db.prepare('SELECT 1');
   const pair=packReviewGuards(db,[pass(),pass(),untouched,pass(),pass()]);
   expect(pair.length).toBe(3);expect(pair[1]).toBe(untouched);await db.batch(pair);
   for(let i=0;i<4;i++){
    const p=packReviewGuards(db,Array.from({length:4},(_,j)=>j===i?abortUnless(db,'SELECT 1 WHERE ?=1',[null]):pass()));
    expect(p.length).toBe(1);await reject(()=>db.batch(p));
   }
   await measurePacked(3);
  }
  const firstMetric=await measure(3,1),multi=await measure(3,64);
  expect(multi.guards-firstMetric.guards).toBe(63);expect(multi.prep.readCalls-firstMetric.prep.readCalls).toBe(63);
  await measureCandidate(3,q,true);
  let w=3;
  const seedMore=async(target:number)=>{
   while(w<target){
    const order=w+1,playerId=order-1,request=acquire(playerId,'resource-seed-'+order);
    const result:StructuralReceipt={schema:'contract-facts-v2',generation:gen,playerId,kind:'mandate_acquire',operationOrder:order,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:null,newMandate:[playerId,agent,0],signingKey:null,acquisitionKey:'pc-clock:'+gen+':'+order+':mandate'};
    const plan=await prepareOrderedStructuralReceiptBatch(db,request,result,now*1000+order,[]);
    await db.batch(plan.statements);w=order;
   }
  };
  let previous=firstMetric;
  for(const target of [16,32,64,127]){
   await seedMore(target);const m=await measure(target,1);if(packedProbe)await measurePacked(target);
   expect(m.prep.readCalls).toBeGreaterThan(previous.prep.readCalls);expect(m.guards).toBeGreaterThan(previous.guards);previous=m;
  }
  const capRequest=acquire(127,'resource-final-canonical');
  await measureCandidate(127,capRequest,false);w=128;
  const cap=await measure(w,1),capMulti=await measure(w,64);
  expect(cap.guards).toBeGreaterThan(previous.guards);
  expect(capMulti.guards-cap.guards).toBe(63);expect(capMulti.prep.readCalls-cap.prep.readCalls).toBe(63);
  await measureCandidate(w,capRequest,true);
  await compareDispatch(w);
  if(packedProbe){
   const next=await measurePacked(w),packed=packReviewGuards(retainedProfile.db,next.guards);
   // Inject a change to an old raw receipt without advancing order or
   // revision; packed historical predicates must still reject the batch.
   const triggers=(await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='player_contract_clock_operations' AND upper(sql) LIKE '%BEFORE UPDATE%' ORDER BY name").all<{name:string}>()).results;
   expect(triggers.length).toBeGreaterThan(0);expect(triggers.every(t=>/^[a-zA-Z0-9_]+$/.test(t.name))).toBe(true);
   // The profiled adapter owns its statements. Use a fresh direct prefix
   // for the injected transaction rather than mixing adapter identities.
   const direct=await readPrefix(db,{...scope,watermark:w}),compressed=packReviewGuards(db,direct.guards);
   expect(compressed.length).toBe(packed.length);
   await reject(()=>db.batch([...triggers.map(t=>db.prepare('DROP TRIGGER '+t.name)),db.prepare("UPDATE player_contract_clock_operations SET result_json=result_json||' ' WHERE generation=? AND operation_order=1").bind(gen),...compressed]));
   expect((await db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='player_contract_clock_operations' AND upper(sql) LIKE '%BEFORE UPDATE%' ORDER BY name").all<{name:string}>()).results).toEqual(triggers);
  }
  const before=await facts();
  // No cap relaxation or partial prefix fallback. Fresh 129 and selection
  // beyond 64 fail closed; an existing receipt remains replayable at 128.
  await expect(make(acquire(128,'resource-over-cap'),128,129)).rejects.toThrow('ordered_mixed_admission_clock_scope');
  await expect(review(db,baseline.manifest,{...scope,watermark:129},[1])).rejects.toThrow('ordered_operation_prefix_invalid');
  await expect(review(db,baseline.manifest,{...scope,watermark:128},selected(65))).rejects.toThrow('ordered_history_review_invalid');
  expect(await facts()).toEqual(before);
  expect((await rows('SELECT operation_order FROM player_contract_clock_operations ORDER BY operation_order')).map(x=>x.operation_order)).toEqual(Array.from({length:128},(_,i)=>i+1));
  expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);
  expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(terms);
  expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toHaveLength(127);
  expect(metrics.length).toBe(11);
  console.log('PC_F1_R3_2_BOUNDARY '+JSON.stringify({population,watermark:128,maxSelected:64,fresh129:'rejected',prefix129:'rejected',selected65:'rejected',replay128:'pass',metrics:metrics.length}));
 }
 if(canceledAction){
  const move=canceledAction==='transfer';
  const moveTerms={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
  const close:StructuralRequest={generation:gen,playerId:1,operationKey:'canonical-canceled-'+canceledAction,consentDigest:h,action:move?{kind:'transfer',terms:moveTerms}:{kind:'mutual_release'}};
  await reject(()=>make(close,3,4));
  const retract={schema:'contract-renewal-facts-v3' as const,operationOrder:4,observedTick:0,worldRevision:6402,recordedAtMs:now*1000+4,successorContractId:old+1,
   request:{generation:gen,playerId:1,clubKey:'IT-1',operationKey:'canonical-v3-retract',consentDigest:h,oldContractId:old,kind:'renewal_cancel' as const,renewalOrder:2,successorContractId:old+1}};
  const cancel=await v3(db,baseline.manifest,{...scope,watermark:3},retract);expect(cancel.kind).toBe('fresh');await db.batch(cancel.statements);
  const signTerms=moveTerms;
  const resign:StructuralRequest={generation:gen,playerId:1,operationKey:'canonical-canceled-resign-final',consentDigest:h,action:{kind:'free_agent_sign',terms:signTerms}};
  let watermark=4;
  const historyRequests=[renewal,retract];
  if(canceledMultiple){
   const second={...renewal,operationOrder:5,recordedAtMs:now*1000+5,successorContractId:old+2,request:{...renewal.request,operationKey:'canonical-v3-renew-second'}};
   const secondPlan=await v3(db,baseline.manifest,{...scope,watermark:4},second);expect(secondPlan.kind).toBe('fresh');await db.batch(secondPlan.statements);
   await reject(()=>make(close,5,6));await reject(()=>make(resign,5,6));
   const secondRetract={...retract,operationOrder:6,recordedAtMs:now*1000+6,successorContractId:old+2,request:{...retract.request,operationKey:'canonical-v3-retract-second',renewalOrder:5,successorContractId:old+2}};
   const secondCancel=await v3(db,baseline.manifest,{...scope,watermark:5},secondRetract);expect(secondCancel.kind).toBe('fresh');await db.batch(secondCancel.statements);
   historyRequests.push(second,secondRetract);watermark=6;
  }
  let terminalAgent:string=agent,terminalMandate=first.acquiredMandateId;
  if(rootChanged){
   if(!canceledMultiple)throw Error('root change requires multiple cancellations');
   terminalAgent=crypto.randomUUID();
   await run("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",terminalAgent,terminalAgent+'@example.invalid','fixture',now,now,now);
   const change:StructuralRequest={generation:gen,playerId:1,operationKey:'canonical-root-change-agent',consentDigest:h,action:{kind:'mandate_transfer',accountId:terminalAgent}};
   const changed=await make(change,watermark,watermark+1);expect(changed.kind).toBe('fresh');await db.batch(changed.statements);watermark++;
   const changeProof=await verifyV2(db,gen,watermark);await db.batch(changeProof.guards);terminalMandate=changeProof.acquiredMandateId;
   expect(terminalMandate).not.toBeNull();expect(terminalMandate).not.toBe(first.acquiredMandateId);
   const third={...renewal,operationOrder:watermark+1,recordedAtMs:now*1000+watermark+1,successorContractId:old+3,request:{...renewal.request,operationKey:'canonical-v3-renew-third',terms:{...renewal.request.terms,signedMandateId:terminalMandate!}}};
   const thirdPlan=await v3(db,baseline.manifest,{...scope,watermark},third);expect(thirdPlan.kind).toBe('fresh');await db.batch(thirdPlan.statements);watermark++;
   await reject(()=>make(close,watermark,watermark+1));await reject(()=>make(resign,watermark,watermark+1));
   const thirdRetract={...retract,operationOrder:watermark+1,recordedAtMs:now*1000+watermark+1,successorContractId:old+3,request:{...retract.request,operationKey:'canonical-v3-retract-third',renewalOrder:watermark,successorContractId:old+3}};
   const thirdCancel=await v3(db,baseline.manifest,{...scope,watermark},thirdRetract);expect(thirdCancel.kind).toBe('fresh');await db.batch(thirdCancel.statements);watermark++;
   historyRequests.push(third,thirdRetract);
   const replay=await make(change,watermark,watermark+1);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(changeProof.receipt);await db.batch(replay.statements);
   expect(await rows('SELECT id,signed_mandate_id FROM player_signed_contracts WHERE id IN (?,?,?) ORDER BY id',old+1,old+2,old+3)).toEqual([{id:old+1,signed_mandate_id:first.acquiredMandateId},{id:old+2,signed_mandate_id:first.acquiredMandateId},{id:old+3,signed_mandate_id:terminalMandate}]);
  }
  const closeOrder=watermark+1;
  const canceled=await review(db,baseline.manifest,{...scope,watermark},[1,2]);await db.batch(canceled.guards);
  expect(canceled.players[0].current?.id).toBe(old);expect(canceled.players[0].current?.end).toEqual({tick:56,order:0});expect(canceled.players[0].future).toBeNull();
  const priorTerms=await rows('SELECT * FROM player_signed_contracts ORDER BY id'),priorEdges=await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order'),mandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  expect(priorTerms.filter(c=>c.id!==old+2&&c.id!==old+3)).toEqual(terms);expect(priorTerms.length).toBe(rootChanged?4:canceledMultiple?3:2);expect(priorEdges.length).toBe(rootChanged?6:canceledMultiple?4:2);expect(canceled.players[0].mandate?.id).toBe(terminalMandate);
  if(canceledAction==='resign')await reject(()=>make(resign,watermark,closeOrder));
  const planned=await make(close,watermark,closeOrder),race=await make(close,watermark,closeOrder);if(planned.kind!=='fresh')throw Error('fresh canceled-history closure required');
  const expectedClose={schema:'contract-facts-v2',generation:gen,playerId:1,kind:move?'transfer':'mutual_release',operationOrder:closeOrder,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:old,oldMandateId:null,termClosure:{id:old,tick:0,order:closeOrder,kind:move?'transfer':'release',storage:'primary'},mandateClosure:null,newTerm:move?[1,'IT-2',0,closeOrder,2,112,100,40,100,200,'contract-draft-v1',terminalMandate,null]:null,newMandate:null,signingKey:move?'pc-clock:'+gen+':'+closeOrder+':term':null,acquisitionKey:null};
  expect(planned.result).toEqual(expectedClose);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',close]));expect(planned.resultDigest).toBe(await canonicalHash(expectedClose));
  await reject(()=>make(close,watermark-1,closeOrder));await reject(()=>make({...close,playerId:2},watermark,closeOrder));
  if(move){
   await reject(()=>make({...close,action:{kind:'transfer',terms:{...moveTerms,clubKey:'IT-1'}}},watermark,closeOrder));
   await reject(()=>make({...close,action:{kind:'transfer',terms:{...moveTerms,annualSalaryCc:125,aiDemandCc:125}}},watermark,closeOrder));
  }
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",terminalAgent);await reject(()=>make(close,watermark,closeOrder));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",terminalAgent);
  await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",terminalAgent);await reject(()=>make(close,watermark,closeOrder));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,terminalAgent);
  await reject(()=>db.batch([db.prepare('DROP TRIGGER '+(move?'review_mixed_transfer_writer':'review_mixed_release_writer')),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_canceled_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'canceled closure completion fault'); END"),...planned.statements]));
  if(move)await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_canceled_sign_fault BEFORE INSERT ON player_signed_contracts BEGIN SELECT RAISE(FAIL,'canceled closure signature fault'); END"),...planned.statements]));
  await db.batch(planned.statements);await reject(()=>db.batch(race.statements));
  const closed=await verifyV2(db,gen,closeOrder);expect(closed.receipt).toEqual(expectedClose);await db.batch(closed.guards);
  const latest=await review(db,baseline.manifest,{...scope,watermark:closeOrder},[1,2]);await db.batch(latest.guards);
  if(move){expect(closed.successorContractId).not.toBeNull();expect(latest.players[0].current?.id).toBe(closed.successorContractId);expect(latest.players[0].current?.start).toEqual({tick:0,order:closeOrder});expect(latest.players[0].current?.clubKey).toBe('IT-2');}
  else{expect(closed.successorContractId).toBeNull();expect(latest.players[0].current).toBeNull();}
  expect(latest.players[0].future).toBeNull();expect(latest.players[0].mandate).toEqual(canceled.players[0].mandate);expect(latest.players[1]).toEqual({...canceled.players[1],point:{tick:0,order:closeOrder},watermark:closeOrder});
  const oldSeal=await review(db,baseline.manifest,{...scope,watermark:closeOrder},[1,2],{kind:'sealed',tick:0});await db.batch(oldSeal.guards);expect(oldSeal.players).toEqual(sealed.players);
  const again=await make(close,closeOrder,closeOrder+1);expect(again.kind).toBe('replay');expect(again.result).toEqual(expectedClose);await db.batch(again.statements);
  for(const request of historyRequests){const replay=await v3(db,baseline.manifest,{...scope,watermark:closeOrder},request);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(request);await db.batch(replay.statements);}
  await reject(()=>make({...close,operationKey:close.operationKey+'-again'},closeOrder,closeOrder+1));await reject(()=>make({...close,consentDigest:'c'.repeat(64)},closeOrder,closeOrder+1));
  const finalTerms=await rows('SELECT * FROM player_signed_contracts ORDER BY id');expect(finalTerms.length).toBe(priorTerms.length+(move?1:0));expect(finalTerms.filter(c=>c.id!==closed.successorContractId)).toEqual(priorTerms.map(c=>c.id===old?{...c,clock_end_tick:0,clock_end_order:closeOrder,clock_end_event_order:closeOrder,clock_end_kind:move?'transfer':'release'}:c));
  expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(priorEdges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);
  if(canceledAction==='resign'){
   const signOrder=closeOrder+1;
   const sign=await make(resign,closeOrder,signOrder),signRace=await make(resign,closeOrder,signOrder);if(sign.kind!=='fresh')throw Error('fresh canceled-history re-sign required');
   const expectedSign={schema:'contract-facts-v2',generation:gen,playerId:1,kind:'free_agent_sign',operationOrder:signOrder,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[1,'IT-2',1,0,2,112,100,40,100,200,'contract-draft-v1',terminalMandate,null],newMandate:null,signingKey:'pc-clock:'+gen+':'+signOrder+':term',acquisitionKey:null};
   expect(sign.result).toEqual(expectedSign);expect(sign.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',resign]));expect(sign.resultDigest).toBe(await canonicalHash(expectedSign));
   await reject(()=>make(resign,closeOrder-1,signOrder));await reject(()=>make({...resign,action:{kind:'free_agent_sign',terms:{...signTerms,annualSalaryCc:125,aiDemandCc:125}}},closeOrder,signOrder));
   await run("UPDATE player_accounts SET status='disabled' WHERE id=?",terminalAgent);await reject(()=>make(resign,closeOrder,signOrder));await reject(()=>db.batch(sign.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",terminalAgent);
   await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",terminalAgent);await reject(()=>make(resign,closeOrder,signOrder));await reject(()=>db.batch(sign.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,terminalAgent);
   await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_free_agent_writer'),...sign.statements]));
   await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_canceled_resign_candidate_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'canceled re-sign fault'); END"),...sign.statements]));
   await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_canceled_resign_signature_fault BEFORE INSERT ON player_signed_contracts BEGIN SELECT RAISE(FAIL,'canceled re-sign signature fault'); END"),...sign.statements]));
   await db.batch(sign.statements);await reject(()=>db.batch(signRace.statements));
   const proof=await verifyV2(db,gen,signOrder);expect(proof.receipt).toEqual(expectedSign);expect(proof.successorContractId).not.toBeNull();await db.batch(proof.guards);
   const live=await review(db,baseline.manifest,{...scope,watermark:signOrder},[1,2]);await db.batch(live.guards);
   expect(live.players[0].current).toBeNull();expect(live.players[0].future?.id).toBe(proof.successorContractId);expect(live.players[0].future?.start).toEqual({tick:1,order:0});expect(live.players[0].mandate).toEqual(canceled.players[0].mandate);
   const seal=await review(db,baseline.manifest,{...scope,watermark:signOrder},[1,2],{kind:'sealed',tick:0});await db.batch(seal.guards);expect(seal.players).toEqual(sealed.players);
   for(const [request,result] of [[resign,expectedSign],[close,expectedClose]] as const){const replay=await make(request,signOrder,signOrder+1);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(result);await db.batch(replay.statements);}
   for(const request of historyRequests){const replay=await v3(db,baseline.manifest,{...scope,watermark:signOrder},request);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(request);await db.batch(replay.statements);}
   await reject(()=>make({...resign,operationKey:'repeat-canceled-resign'},signOrder,signOrder+1));await reject(()=>make({...resign,consentDigest:'c'.repeat(64)},signOrder,signOrder+1));
   const signed=await rows('SELECT * FROM player_signed_contracts ORDER BY id');expect(signed.length).toBe(finalTerms.length+1);expect(signed.filter(c=>c.id!==proof.successorContractId)).toEqual(finalTerms);
   expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(priorEdges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);
  }
 }
 if(transfer){
  const target=crypto.randomUUID();
  await run("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",target,target+'@example.invalid','fixture',now,now,now);
  const oldMandate=first.acquiredMandateId;if(!oldMandate)throw Error('missing first mandate');
  const move:StructuralRequest={generation:gen,playerId:1,operationKey:'canonical-transfer-after-v3',consentDigest:h,action:{kind:'mandate_transfer',accountId:target}};
  const planned=await make(move,3,4),competing=await make(move,3,4);
  expect(planned.kind).toBe('fresh');if(planned.kind!=='fresh')throw Error('fresh transfer required');
  const result={schema:'contract-facts-v2',generation:gen,playerId:1,kind:'mandate_transfer',operationOrder:4,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:null,oldMandateId:oldMandate,termClosure:null,mandateClosure:{id:oldMandate,tick:0,order:4,kind:'transfer'},newTerm:null,newMandate:[1,target,0],signingKey:null,acquisitionKey:'pc-clock:'+gen+':4:mandate'};
  expect(planned.result).toEqual(result);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',move]));expect(planned.resultDigest).toBe(await canonicalHash(result));
  await reject(()=>make(move,2,4));
  await reject(()=>make({...move,action:{kind:'mandate_transfer',accountId:agent}},3,4));
  await reject(()=>make({...move,action:{kind:'mandate_transfer',accountId:'missing'}},3,4));
  await reject(()=>make(acquire(1,'acquire-again',target),3,4));
  for(const account of [agent,target]){
   await run("UPDATE player_accounts SET status='disabled' WHERE id=?",account);
   await reject(()=>make(move,3,4));await reject(()=>db.batch(planned.statements));
   await run("UPDATE player_accounts SET status='active' WHERE id=?",account);
   await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",account);
   await reject(()=>make(move,3,4));await reject(()=>db.batch(planned.statements));
   await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,account);
  }
  await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_v2_writer'),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_transfer_fault BEFORE INSERT ON player_agent_mandates BEGIN SELECT RAISE(FAIL,'transfer fault'); END"),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_transfer_pair_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'transfer completion fault'); END"),...planned.statements]));
  const mandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  await db.batch(planned.statements);await reject(()=>db.batch(competing.statements));
  const moved=await verifyV2(db,gen,4);expect(moved.receipt).toEqual(result);expect(moved.acquiredMandateId).not.toBeNull();await db.batch(moved.guards);
  const updated=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  expect(updated.filter(m=>m.id!==moved.acquiredMandateId)).toEqual(mandates.map(m=>m.id===oldMandate?{...m,clock_end_tick:0,clock_end_order:4,clock_end_event_order:4,clock_end_kind:'transfer'}:m));
  expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(terms);expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);
  const latest=await review(db,baseline.manifest,{...scope,watermark:4},[1,2]);
  expect(latest.players[0].mandate?.id).toBe(moved.acquiredMandateId);expect(latest.players[0].mandate?.accountId).toBe(target);
  expect(latest.players[0].future?.id).toBe(old+1);expect(latest.players[1].mandate).toEqual(live.players[1].mandate);await db.batch(latest.guards);
  expect(await db.prepare('SELECT signed_mandate_id FROM player_signed_contracts WHERE id=?').bind(old+1).first()).toEqual({signed_mandate_id:oldMandate});
  const sealed4=await review(db,baseline.manifest,{...scope,watermark:4},[1,2],{kind:'sealed',tick:0});expect(sealed4.players).toEqual(sealed.players);await db.batch(sealed4.guards);
  const replay4=await make(move,4,5);expect(replay4.kind).toBe('replay');expect(replay4.result).toEqual(result);await db.batch(replay4.statements);
  await reject(()=>make({...move,consentDigest:'c'.repeat(64)},4,5));
  await reject(()=>make({...move,operationKey:'same-agent-again'},4,5));
  await db.batch((await verifyV2(db,gen,1)).guards);
  // A prior signature remains bound to its original mandate even after the
  // current representation changes. Verify its canonical V3 replay.
  const priorRenew=await v3(db,baseline.manifest,{...scope,watermark:4},renewal);
  expect(priorRenew.kind).toBe('replay');expect(priorRenew.result).toEqual(renewal);await db.batch(priorRenew.statements);
 }
 if(signing){
  const humanTerms={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
  const aiTerms={...humanTerms,clubKey:'IT-3',annualSalaryCc:125,aiDemandCc:125};
  const human:StructuralRequest={generation:gen,playerId:2,operationKey:'canonical-first-human-sign',consentDigest:h,action:{kind:'free_agent_sign',terms:humanTerms}};
  const ai:StructuralRequest={generation:gen,playerId:3,operationKey:'canonical-first-ai-sign',consentDigest:h,action:{kind:'free_agent_sign',terms:aiTerms}};
  const planned=await make(human,3,4),competing=await make(human,3,4);
  expect(planned.kind).toBe('fresh');if(planned.kind!=='fresh')throw Error('fresh signing required');
  const expectedSign=(playerId:number,order:number,t:typeof humanTerms|typeof aiTerms,signedMandateId:number|null)=>({schema:'contract-facts-v2',generation:gen,playerId,kind:'free_agent_sign',operationOrder:order,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[playerId,t.clubKey,1,0,t.durationSeasons,112,t.annualSalaryCc,t.minimumCc,t.referenceCc,t.maximumCc,t.policyVersion,signedMandateId,t.aiDemandCc],newMandate:null,signingKey:'pc-clock:'+gen+':'+order+':term',acquisitionKey:null});
  const expectedHuman=expectedSign(2,4,humanTerms,proof.acquiredMandateId);
  expect(planned.result).toEqual(expectedHuman);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',human]));expect(planned.resultDigest).toBe(await canonicalHash(expectedHuman));
  await reject(()=>make(human,2,4));
  await reject(()=>make({...human,playerId:1},3,4));
  await reject(()=>make({...human,action:{kind:'free_agent_sign',terms:aiTerms}},3,4));
  await reject(()=>make({...ai,action:{kind:'free_agent_sign',terms:humanTerms}},3,4));
  await reject(()=>make({...human,action:{kind:'free_agent_sign',terms:{...humanTerms,maximumCc:201}}},3,4));
  await reject(()=>make({...human,action:{kind:'renewal',terms:humanTerms}},3,4));
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>make(human,3,4));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
  await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",agent);await reject(()=>make(human,3,4));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,agent);
  await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_free_agent_writer'),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_sign_fault BEFORE INSERT ON player_signed_contracts BEGIN SELECT RAISE(FAIL,'sign fault'); END"),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_sign_pair_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'sign completion fault'); END"),...planned.statements]));
  const mandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  await db.batch(planned.statements);await reject(()=>db.batch(competing.statements));
  const signedHuman=await verifyV2(db,gen,4);expect(signedHuman.receipt).toEqual(expectedHuman);expect(signedHuman.successorContractId).not.toBeNull();await db.batch(signedHuman.guards);
  const aiPlan=await make(ai,4,5);if(aiPlan.kind!=='fresh')throw Error('fresh AI signing required');
  const expectedAi=expectedSign(3,5,aiTerms,null);expect(aiPlan.result).toEqual(expectedAi);expect(aiPlan.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',ai]));expect(aiPlan.resultDigest).toBe(await canonicalHash(expectedAi));
  await db.batch(aiPlan.statements);const signedAi=await verifyV2(db,gen,5);expect(signedAi.receipt).toEqual(expectedAi);expect(signedAi.successorContractId).not.toBeNull();await db.batch(signedAi.guards);
  for(const [request,result] of [[human,expectedHuman],[ai,expectedAi]] as const){
   const replay=await make(request,5,6);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(result);await db.batch(replay.statements);
   await reject(()=>make({...request,operationKey:request.operationKey+'-again'},5,6));
   await reject(()=>make({...request,consentDigest:'c'.repeat(64)},5,6));
  }
  const latest=await review(db,baseline.manifest,{...scope,watermark:5},[1,2,3]);await db.batch(latest.guards);
  expect(latest.players[0].future?.id).toBe(old+1);
  expect(latest.players[1].current).toBeNull();expect(latest.players[1].future?.id).toBe(signedHuman.successorContractId);expect(latest.players[1].future?.start).toEqual({tick:1,order:0});expect(latest.players[1].future?.end.tick).toBe(112);expect(latest.players[1].mandate).toEqual(live.players[1].mandate);
  expect(latest.players[2].current).toBeNull();expect(latest.players[2].future?.id).toBe(signedAi.successorContractId);expect(latest.players[2].future?.start).toEqual({tick:1,order:0});expect(latest.players[2].mandate).toBeNull();
  const sealed5=await review(db,baseline.manifest,{...scope,watermark:5},[1,2,3],{kind:'sealed',tick:0});await db.batch(sealed5.guards);expect(sealed5.players.slice(0,2)).toEqual(sealed.players);expect(sealed5.players[2].future).toBeNull();
  const signed=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
  expect(signed.filter(row=>row.id!==signedHuman.successorContractId&&row.id!==signedAi.successorContractId)).toEqual(terms);expect(signed.length).toBe(terms.length+2);
  expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);
 }
 if(release){
  const humanAcquire=acquire(4,'canonical-release-agent');
  const assigned=await make(humanAcquire,3,4);expect(assigned.kind).toBe('fresh');await db.batch(assigned.statements);
  const assignedProof=await verifyV2(db,gen,4);expect(assignedProof.acquiredMandateId).not.toBeNull();await db.batch(assignedProof.guards);
  const close=(playerId:number,key:string):StructuralRequest=>({generation:gen,playerId,operationKey:key,consentDigest:h,action:{kind:'mutual_release'}});
  const human=close(4,'canonical-release-human'),ai=close(5,'canonical-release-ai');
  const planned=await make(human,4,5),race=await make(human,4,5);if(planned.kind!=='fresh')throw Error('fresh release required');
  const expectedClose=(playerId:number,id:number,order:number)=>({schema:'contract-facts-v2',generation:gen,playerId,kind:'mutual_release',operationOrder:order,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:id,oldMandateId:null,termClosure:{id,tick:0,order,kind:'release',storage:'primary'},mandateClosure:null,newTerm:null,newMandate:null,signingKey:null,acquisitionKey:null});
  const expectedHuman=expectedClose(4,1004,5);
  expect(planned.result).toEqual(expectedHuman);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',human]));expect(planned.resultDigest).toBe(await canonicalHash(expectedHuman));
  await reject(()=>make(human,3,5));
  await reject(()=>make(close(1,'pending-v3-release'),4,5));
  await reject(()=>make(close(2,'no-current-release'),4,5));
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>make(human,4,5));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
  await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",agent);await reject(()=>make(human,4,5));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,agent);
  await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_release_writer'),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_release_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'release completion fault'); END"),...planned.statements]));
  const before=await review(db,baseline.manifest,{...scope,watermark:4},[1,2,4,5]);await db.batch(before.guards);
  const mandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  await db.batch(planned.statements);await reject(()=>db.batch(race.statements));
  const proofHuman=await verifyV2(db,gen,5);expect(proofHuman.receipt).toEqual(expectedHuman);expect(proofHuman.successorContractId).toBeNull();await db.batch(proofHuman.guards);
  const aiPlan=await make(ai,5,6);if(aiPlan.kind!=='fresh')throw Error('fresh AI release required');
  const expectedAi=expectedClose(5,1005,6);expect(aiPlan.result).toEqual(expectedAi);expect(aiPlan.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',ai]));expect(aiPlan.resultDigest).toBe(await canonicalHash(expectedAi));
  await db.batch(aiPlan.statements);const proofAi=await verifyV2(db,gen,6);expect(proofAi.receipt).toEqual(expectedAi);await db.batch(proofAi.guards);
  for(const [request,result] of [[human,expectedHuman],[ai,expectedAi]] as const){
   const replay=await make(request,6,7);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(result);await db.batch(replay.statements);
   await reject(()=>make({...request,operationKey:request.operationKey+'-again'},6,7));
   await reject(()=>make({...request,consentDigest:'c'.repeat(64)},6,7));
  }
  const latest=await review(db,baseline.manifest,{...scope,watermark:6},[1,2,4,5]);await db.batch(latest.guards);
  expect(latest.players[0].future?.id).toBe(old+1);expect(latest.players[1].mandate).toEqual(before.players[1].mandate);
  for(const i of [2,3]){expect(latest.players[i].current).toBeNull();expect(latest.players[i].future).toBeNull();expect(latest.players[i].mandate).toEqual(before.players[i].mandate);}
  const sealed6=await review(db,baseline.manifest,{...scope,watermark:6},[1,2,4,5],{kind:'sealed',tick:0});await db.batch(sealed6.guards);
  expect(sealed6.players.slice(0,2)).toEqual(sealed.players);expect(sealed6.players[2].current?.id).toBe(1004);expect(sealed6.players[3].current?.id).toBe(1005);expect(sealed6.players[2].mandate).toBeNull();
  expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(terms.map(c=>c.id===1004||c.id===1005?{...c,clock_end_tick:0,clock_end_order:c.id===1004?5:6,clock_end_event_order:c.id===1004?5:6,clock_end_kind:'release'}:c));
  expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);
  if(soleResign){
   const prior=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
   const humanTerms={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
   const aiTerms={...humanTerms,clubKey:'IT-3',annualSalaryCc:125,aiDemandCc:125};
   const humanSign:StructuralRequest={...human,operationKey:'canonical-sole-human-resign',action:{kind:'free_agent_sign',terms:humanTerms}};
   const aiSign:StructuralRequest={...ai,operationKey:'canonical-sole-ai-resign',action:{kind:'free_agent_sign',terms:aiTerms}};
   const cases=[[humanSign,humanTerms,assignedProof.acquiredMandateId],[aiSign,aiTerms,null]] as const;
   let w=6;
   for(const [request,t,m] of cases){
    const order=w+1,sign=await make(request,w,order),race=await make(request,w,order);if(sign.kind!=='fresh')throw Error('fresh sole re-sign required');
    const expected={schema:'contract-facts-v2',generation:gen,playerId:request.playerId,kind:'free_agent_sign',operationOrder:order,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[request.playerId,t.clubKey,1,0,2,112,t.annualSalaryCc,t.minimumCc,t.referenceCc,t.maximumCc,t.policyVersion,m,t.aiDemandCc],newMandate:null,signingKey:'pc-clock:'+gen+':'+order+':term',acquisitionKey:null};
    expect(sign.result).toEqual(expected);expect(sign.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',request]));expect(sign.resultDigest).toBe(await canonicalHash(expected));
    await reject(()=>make(request,w-1,order));
    await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_free_agent_writer'),...sign.statements]));
    await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_sole_resign_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'sole resign fault'); END"),...sign.statements]));
    await db.batch(sign.statements);await reject(()=>db.batch(race.statements));w=order;
    const proof=await verifyV2(db,gen,w);expect(proof.receipt).toEqual(expected);await db.batch(proof.guards);
    const latest=await review(db,baseline.manifest,{...scope,watermark:w},[request.playerId]);await db.batch(latest.guards);
    expect(latest.players[0].current).toBeNull();expect(latest.players[0].future?.id).toBe(proof.successorContractId);expect(latest.players[0].future?.start).toEqual({tick:1,order:0});
    const replay=await make(request,w,w+1);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(expected);await db.batch(replay.statements);
    await reject(()=>make({...request,operationKey:request.operationKey+'-again'},w,w+1));
   }
   const all=await rows('SELECT * FROM player_signed_contracts ORDER BY id');expect(all.length).toBe(prior.length+2);expect(all.filter(c=>prior.some(p=>p.id===c.id))).toEqual(prior);
   const history=await review(db,baseline.manifest,{...scope,watermark:w},[1,2,4,5],{kind:'sealed',tick:0});await db.batch(history.guards);expect(history.players).toEqual(sealed6.players);
   expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);
  }
 }
 if(clubTransfer){
  const assigned=await make(acquire(4,'canonical-club-transfer-agent'),3,4);expect(assigned.kind).toBe('fresh');await db.batch(assigned.statements);
  const assignedProof=await verifyV2(db,gen,4);expect(assignedProof.acquiredMandateId).not.toBeNull();await db.batch(assignedProof.guards);
  const humanTerms={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
  const aiTerms={...humanTerms,clubKey:'IT-3',annualSalaryCc:125,aiDemandCc:125};
  const human:StructuralRequest={generation:gen,playerId:4,operationKey:'canonical-club-transfer-human',consentDigest:h,action:{kind:'transfer',terms:humanTerms}};
  const ai:StructuralRequest={generation:gen,playerId:5,operationKey:'canonical-club-transfer-ai',consentDigest:h,action:{kind:'transfer',terms:aiTerms}};
  const planned=await make(human,4,5),race=await make(human,4,5);if(planned.kind!=='fresh')throw Error('fresh transfer required');
  const expectedMove=(playerId:number,id:number,order:number,t:typeof humanTerms|typeof aiTerms,signedMandateId:number|null)=>({schema:'contract-facts-v2',generation:gen,playerId,kind:'transfer',operationOrder:order,observedTick:0,worldRevision:6402,consentDigest:h,oldContractId:id,oldMandateId:null,termClosure:{id,tick:0,order,kind:'transfer',storage:'primary'},mandateClosure:null,newTerm:[playerId,t.clubKey,0,order,t.durationSeasons,112,t.annualSalaryCc,t.minimumCc,t.referenceCc,t.maximumCc,t.policyVersion,signedMandateId,t.aiDemandCc],newMandate:null,signingKey:'pc-clock:'+gen+':'+order+':term',acquisitionKey:null});
  const expectedHuman=expectedMove(4,1004,5,humanTerms,assignedProof.acquiredMandateId);
  expect(planned.result).toEqual(expectedHuman);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',human]));expect(planned.resultDigest).toBe(await canonicalHash(expectedHuman));
  await reject(()=>make(human,3,5));
  await reject(()=>make({...human,playerId:1},4,5));
  await reject(()=>make({...human,playerId:2},4,5));
  await reject(()=>make({...human,action:{kind:'transfer',terms:{...humanTerms,clubKey:'IT-1'}}},4,5));
  await reject(()=>make({...human,action:{kind:'transfer',terms:aiTerms}},4,5));
  await reject(()=>make({...ai,action:{kind:'transfer',terms:humanTerms}},4,5));
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>make(human,4,5));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
  await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",agent);await reject(()=>make(human,4,5));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,agent);
  await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_transfer_writer'),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_club_transfer_fault BEFORE INSERT ON player_signed_contracts BEGIN SELECT RAISE(FAIL,'transfer successor fault'); END"),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_club_transfer_pair_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'transfer completion fault'); END"),...planned.statements]));
  const before=await review(db,baseline.manifest,{...scope,watermark:4},[1,2,4,5]);await db.batch(before.guards);
  const mandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  await db.batch(planned.statements);await reject(()=>db.batch(race.statements));
  const proofHuman=await verifyV2(db,gen,5);expect(proofHuman.receipt).toEqual(expectedHuman);expect(proofHuman.successorContractId).not.toBeNull();await db.batch(proofHuman.guards);
  const aiPlan=await make(ai,5,6);if(aiPlan.kind!=='fresh')throw Error('fresh AI transfer required');
  const expectedAi=expectedMove(5,1005,6,aiTerms,null);expect(aiPlan.result).toEqual(expectedAi);expect(aiPlan.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',ai]));expect(aiPlan.resultDigest).toBe(await canonicalHash(expectedAi));
  await db.batch(aiPlan.statements);const proofAi=await verifyV2(db,gen,6);expect(proofAi.receipt).toEqual(expectedAi);expect(proofAi.successorContractId).not.toBeNull();await db.batch(proofAi.guards);
  for(const [request,result] of [[human,expectedHuman],[ai,expectedAi]] as const){
   const replay=await make(request,6,7);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(result);await db.batch(replay.statements);
   await reject(()=>make({...request,operationKey:request.operationKey+'-again'},6,7));
   await reject(()=>make({...request,consentDigest:'c'.repeat(64)},6,7));
  }
  await reject(()=>make({...human,operationKey:'unsupported-successor-transfer',action:{kind:'transfer',terms:{...humanTerms,clubKey:'IT-4'}}},6,7));
  const latest=await review(db,baseline.manifest,{...scope,watermark:6},[1,2,4,5]);await db.batch(latest.guards);
  expect(latest.players[0].future?.id).toBe(old+1);expect(latest.players[1].mandate).toEqual(before.players[1].mandate);
  for(const [i,p,club,order] of [[2,proofHuman,'IT-2',5],[3,proofAi,'IT-3',6]] as const){
   expect(latest.players[i].current?.id).toBe(p.successorContractId);expect(latest.players[i].current?.clubKey).toBe(club);expect(latest.players[i].current?.start).toEqual({tick:0,order});expect(latest.players[i].current?.end.tick).toBe(112);expect(latest.players[i].future).toBeNull();expect(latest.players[i].mandate).toEqual(before.players[i].mandate);
  }
  const sealed6=await review(db,baseline.manifest,{...scope,watermark:6},[1,2,4,5],{kind:'sealed',tick:0});await db.batch(sealed6.guards);
  expect(sealed6.players.slice(0,2)).toEqual(sealed.players);expect(sealed6.players[2].current?.id).toBe(1004);expect(sealed6.players[3].current?.id).toBe(1005);expect(sealed6.players[2].mandate).toBeNull();
  const signed=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
  expect(signed.filter(c=>c.id!==proofHuman.successorContractId&&c.id!==proofAi.successorContractId)).toEqual(terms.map(c=>c.id===1004||c.id===1005?{...c,clock_end_tick:0,clock_end_order:c.id===1004?5:6,clock_end_event_order:c.id===1004?5:6,clock_end_kind:'transfer'}:c));expect(signed.length).toBe(terms.length+2);
  expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);
  expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(initial[8]);
  // Advance a disposable complete seal chain to day 13, outside the two
  // windows. No operation changes the sporting world in a real caller.
  for(let day=2;day<=13;day++){
   await run('UPDATE world_state SET day=?,revision=? WHERE id=1',day,6401+day);
   await run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,?,?,?,'contract-clock-v2')",gen,day-1,6,6401+day,now*1000+day);
  }
  // Existing signed V3 renewal on player 1 is active now; a different
  // destination still cannot pass the out-of-window check.
  await expect(candidate(db,baseline.manifest,{...scope,day:13,revision:6414,watermark:6},{...human,playerId:1,operationKey:'closed-window-transfer'},now*1000+7)).rejects.toThrow('transfer_scope');
  expect(await rows('SELECT * FROM player_contract_clock_operations ORDER BY operation_order')).toHaveLength(6);
  // World advancement belongs only to this final negative probe.
 } 
 if(precontract){
  const humanTerms={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
  const aiTerms={...humanTerms,clubKey:'IT-3',annualSalaryCc:125,aiDemandCc:125};
  const human:StructuralRequest={generation:gen,playerId:4,operationKey:'canonical-precontract-human',consentDigest:h,action:{kind:'precontract_sign',terms:humanTerms}};
  const ai:StructuralRequest={generation:gen,playerId:5,operationKey:'canonical-precontract-ai',consentDigest:h,action:{kind:'precontract_sign',terms:aiTerms}};
  const assigned=await make(acquire(4,'canonical-precontract-agent'),3,4);expect(assigned.kind).toBe('fresh');await db.batch(assigned.statements);
  const assignedProof=await verifyV2(db,gen,4);expect(assignedProof.acquiredMandateId).not.toBeNull();await db.batch(assignedProof.guards);
  await expect(make(human,4,5)).rejects.toThrow('precontract_scope');
  expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(initial[8]);
  for(let day=2;day<=32;day++){
   await run('UPDATE world_state SET day=?,revision=? WHERE id=1',day,6401+day);
   await run("INSERT INTO player_contract_day_cutoffs VALUES(?,?,?,?,?,'contract-clock-v2')",gen,day-1,4,6401+day,now*1000+day);
  }
  const winter={...scope,day:32,revision:6433,watermark:4};
  const winterMake=(q:StructuralRequest,watermark:number,time:number)=>candidate(db,baseline.manifest,{...winter,watermark},q,now*1000+time);
  const winterWorld=await rows('SELECT * FROM world_state ORDER BY 1');
  const planned=await winterMake(human,4,40),race=await winterMake(human,4,40);if(planned.kind!=='fresh')throw Error('fresh precontract required');
  const expectedSign=(playerId:number,order:number,t:typeof humanTerms|typeof aiTerms,signedMandateId:number|null)=>({schema:'contract-facts-v2',generation:gen,playerId,kind:'precontract_sign',operationOrder:order,observedTick:31,worldRevision:6433,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[playerId,t.clubKey,56,0,t.durationSeasons,168,t.annualSalaryCc,t.minimumCc,t.referenceCc,t.maximumCc,t.policyVersion,signedMandateId,t.aiDemandCc],newMandate:null,signingKey:'pc-clock:'+gen+':'+order+':term',acquisitionKey:null});
  const expectedHuman=expectedSign(4,5,humanTerms,assignedProof.acquiredMandateId);
  expect(planned.result).toEqual(expectedHuman);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',human]));expect(planned.resultDigest).toBe(await canonicalHash(expectedHuman));
  await reject(()=>winterMake(human,3,40));
  await reject(()=>winterMake({...human,playerId:2},4,40));
  await reject(()=>winterMake({...ai,playerId:6},4,40));
  await reject(()=>winterMake({...human,action:{kind:'precontract_sign',terms:{...humanTerms,clubKey:'IT-1'}}},4,40));
  await reject(()=>winterMake({...human,action:{kind:'precontract_sign',terms:aiTerms}},4,40));
  await reject(()=>winterMake({...ai,action:{kind:'precontract_sign',terms:humanTerms}},4,40));
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>winterMake(human,4,40));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
  await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_precontract_writer'),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_precontract_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'precontract completion fault'); END"),...planned.statements]));
  const before=await review(db,baseline.manifest,winter,[1,2,4,5,6]);await db.batch(before.guards);
  const mandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  await db.batch(planned.statements);await reject(()=>db.batch(race.statements));
  const proofHuman=await verifyV2(db,gen,5);expect(proofHuman.receipt).toEqual(expectedHuman);expect(proofHuman.successorContractId).not.toBeNull();await db.batch(proofHuman.guards);
  const aiPlan=await winterMake(ai,5,41);if(aiPlan.kind!=='fresh')throw Error('fresh AI precontract required');
  const expectedAi=expectedSign(5,6,aiTerms,null);expect(aiPlan.result).toEqual(expectedAi);expect(aiPlan.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',ai]));expect(aiPlan.resultDigest).toBe(await canonicalHash(expectedAi));
  await db.batch(aiPlan.statements);const proofAi=await verifyV2(db,gen,6);expect(proofAi.receipt).toEqual(expectedAi);expect(proofAi.successorContractId).not.toBeNull();await db.batch(proofAi.guards);
  for(const [request,result] of [[human,expectedHuman],[ai,expectedAi]] as const){
   const replay=await winterMake(request,6,42);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(result);await db.batch(replay.statements);
   await reject(()=>winterMake({...request,operationKey:request.operationKey+'-again'},6,42));
   await reject(()=>winterMake({...request,consentDigest:'c'.repeat(64)},6,42));
  }
  await reject(()=>winterMake({...human,operationKey:'binding-precontract-release',action:{kind:'mutual_release'}},6,42));
  const latest=await review(db,baseline.manifest,{...winter,watermark:6},[1,2,4,5,6]);await db.batch(latest.guards);
  for(const [i,p,club] of [[2,proofHuman,'IT-2'],[3,proofAi,'IT-3']] as const){
   expect(latest.players[i].current).toEqual(before.players[i].current);expect(latest.players[i].future?.id).toBe(p.successorContractId);expect(latest.players[i].future?.clubKey).toBe(club);expect(latest.players[i].future?.start).toEqual({tick:56,order:0});expect(latest.players[i].future?.end.tick).toBe(168);expect(latest.players[i].mandate).toEqual(before.players[i].mandate);
  }
  const sealed31=await review(db,baseline.manifest,{...winter,watermark:6},[1,2,4,5,6],{kind:'sealed',tick:31});await db.batch(sealed31.guards);for(let i=0;i<before.players.length;i++){expect(sealed31.players[i].current).toEqual(before.players[i].current);expect(sealed31.players[i].future).toEqual(before.players[i].future);expect(sealed31.players[i].mandate).toEqual(before.players[i].mandate);}
  const signed=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
  expect(signed.filter(c=>c.id!==proofHuman.successorContractId&&c.id!==proofAi.successorContractId)).toEqual(terms);expect(signed.length).toBe(terms.length+2);
  expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(winterWorld);
  if(dissolve){
   const close=(playerId:number,key:string):StructuralRequest=>({generation:gen,playerId,operationKey:key,consentDigest:h,action:{kind:'precontract_dissolve'}});
   const cancelHuman=close(4,'canonical-dissolve-human'),cancelAi=close(5,'canonical-dissolve-ai');
   const humanId=proofHuman.successorContractId,aiId=proofAi.successorContractId;if(!humanId||!aiId)throw Error('missing precontract ids');
   const expectedClose=(playerId:number,id:number,order:number)=>({schema:'contract-facts-v2',generation:gen,playerId,kind:'precontract_dissolve',operationOrder:order,observedTick:31,worldRevision:6433,consentDigest:h,oldContractId:id,oldMandateId:null,termClosure:{id,tick:31,order,kind:'future_dissolution',storage:'primary'},mandateClosure:null,newTerm:null,newMandate:null,signingKey:null,acquisitionKey:null});
   const plannedClose=await winterMake(cancelHuman,6,43),raceClose=await winterMake(cancelHuman,6,43);if(plannedClose.kind!=='fresh')throw Error('fresh dissolution required');
   const expectedHumanClose=expectedClose(4,humanId,7);
   expect(plannedClose.result).toEqual(expectedHumanClose);expect(plannedClose.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',cancelHuman]));expect(plannedClose.resultDigest).toBe(await canonicalHash(expectedHumanClose));
   await reject(()=>winterMake(cancelHuman,5,43));
   for(const id of [1,2,6])await reject(()=>winterMake(close(id,'no-future-'+id),6,43));
   await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>winterMake(cancelHuman,6,43));await reject(()=>db.batch(plannedClose.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
   await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",agent);await reject(()=>winterMake(cancelHuman,6,43));await reject(()=>db.batch(plannedClose.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,agent);
   await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_dissolution_writer'),...plannedClose.statements]));
   await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_dissolution_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'dissolution completion fault'); END"),...plannedClose.statements]));
   await db.batch(plannedClose.statements);await reject(()=>db.batch(raceClose.statements));
   const closedHuman=await verifyV2(db,gen,7);expect(closedHuman.receipt).toEqual(expectedHumanClose);expect(closedHuman.successorContractId).toBeNull();await db.batch(closedHuman.guards);
   const aiClose=await winterMake(cancelAi,7,44);if(aiClose.kind!=='fresh')throw Error('fresh AI dissolution required');
   const expectedAiClose=expectedClose(5,aiId,8);expect(aiClose.result).toEqual(expectedAiClose);expect(aiClose.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',cancelAi]));expect(aiClose.resultDigest).toBe(await canonicalHash(expectedAiClose));
   await db.batch(aiClose.statements);const closedAi=await verifyV2(db,gen,8);expect(closedAi.receipt).toEqual(expectedAiClose);await db.batch(closedAi.guards);
   for(const [request,result] of [[cancelHuman,expectedHumanClose],[cancelAi,expectedAiClose],[human,expectedHuman],[ai,expectedAi]] as const){
    const replay=await winterMake(request,8,45);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(result);await db.batch(replay.statements);
    await reject(()=>winterMake({...request,operationKey:request.operationKey+'-again'},8,45));
    await reject(()=>winterMake({...request,consentDigest:'c'.repeat(64)},8,45));
   }
   const final=await review(db,baseline.manifest,{...winter,watermark:8},[1,2,4,5,6]);await db.batch(final.guards);
   for(let i=0;i<before.players.length;i++){expect(final.players[i].current).toEqual(before.players[i].current);expect(final.players[i].future).toEqual(before.players[i].future);expect(final.players[i].mandate).toEqual(before.players[i].mandate);}
   const sealed8=await review(db,baseline.manifest,{...winter,watermark:8},[1,2,4,5,6],{kind:'sealed',tick:31});await db.batch(sealed8.guards);expect(sealed8.players).toEqual(sealed31.players);
   expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(signed.map(c=>c.id===humanId||c.id===aiId?{...c,clock_end_tick:31,clock_end_order:c.id===humanId?7:8,clock_end_event_order:c.id===humanId?7:8,clock_end_kind:'future_dissolution'}:c));
   expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(edges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(winterWorld);
  }
 }
 if(genealogyProbe){
  if(checkpoints)await checkpointAt({...scope,watermark:3});
  // Canonical multi-day mixed history: original -> effective first renewal
  // -> canceled second renewal -> effective replacement, with a different
  // current human mandate. Never rewrite a historical signature.
  const agent2=crypto.randomUUID();
  await run("INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,1,?,'active',?,?)",agent2,agent2+'@example.invalid','fixture',now,now,now);
  await run('UPDATE world_state SET day=2,revision=6403 WHERE id=1');
  await run("INSERT INTO player_contract_day_cutoffs VALUES(?,1,3,6403,?,'contract-clock-v2')",gen,now*1000+4);
  const day2={...scope,day:2,revision:6403,watermark:3};
  const day2Make=(q:StructuralRequest,watermark:number,time:number)=>candidate(db,baseline.manifest,{...day2,watermark},q,now*1000+time);
  const before=await review(db,baseline.manifest,day2,[1,2]);await db.batch(before.guards);
  expect(before.players[0].current?.id).toBe(old+1);expect(before.players[0].episodeId).toBe(old);expect(before.players[0].future).toBeNull();
  const move:StructuralRequest={generation:gen,playerId:1,operationKey:'genealogy-mandate-transfer',consentDigest:h,action:{kind:'mandate_transfer',accountId:agent2}};
  const movePlan=await day2Make(move,3,5);expect(movePlan.kind).toBe('fresh');await db.batch(movePlan.statements);
  const moved=await verifyV2(db,gen,4);await db.batch(moved.guards);const newMandate=moved.acquiredMandateId;
  if(!newMandate||newMandate===first.acquiredMandateId)throw Error('missing distinct mandate');
  expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(terms);
  const movedHistory=await review(db,baseline.manifest,{...day2,watermark:4},[1,2]);await db.batch(movedHistory.guards);
  expect(movedHistory.players[0].current?.id).toBe(old+1);expect(movedHistory.players[0].episodeId).toBe(old);expect(movedHistory.players[0].mandate?.id).toBe(newMandate);
  const next={...renewal,operationOrder:5,observedTick:1,worldRevision:6403,recordedAtMs:now*1000+6,successorContractId:old+2,
   request:{...renewal.request,oldContractId:old+1,operationKey:'genealogy-second-renewal',terms:{...renewal.request.terms,durationSeasons:3,signedMandateId:newMandate}}};
  const planV3=(q:unknown,watermark:number)=>v3(db,baseline.manifest,{...day2,watermark},q);
  await reject(()=>planV3({...next,request:{...next.request,terms:{...next.request.terms,signedMandateId:first.acquiredMandateId}}},4));
  await reject(()=>planV3({...next,request:{...next.request,oldContractId:old}},4));
  await reject(()=>planV3({...next,request:{...next.request,terms:{...next.request.terms,durationSeasons:2}}},4));
  const staleCheckpoint=checkpoints?await checkpoints.prepare({...day2,watermark:4}):null;
  const nextPlan=await planV3(next,4),nextRace=await planV3(next,4);expect(nextPlan.kind).toBe('fresh');
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent2);await reject(()=>planV3(next,4));await reject(()=>db.batch(nextPlan.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent2);
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_genealogy_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'genealogy renewal fault'); END"),...nextPlan.statements]));
  await db.batch(nextPlan.statements);await reject(()=>db.batch(nextRace.statements));
  if(admissionProbe)indexedV3History.push(next);
  if(checkpoints&&staleCheckpoint){
   const session=checkpoints,prior=session.current();await reject(()=>session.accept(staleCheckpoint));expect(session.current()).toEqual(prior);
   if(reconciler){
    const stale=reconciler.pending();expect(stale?.tip.digest).toBe(staleCheckpoint.digest);
    const stored=await durableFacts(),records=trust!.read();
    await reject(()=>reconciler.reconcile());
    await reject(()=>reconciler.abandon('f'.repeat(64)));
    // A genuinely new reservation is not allowed until explicit fenced
    // abandonment of the stale, never-committed candidate.
    const replacement=await session.prepare({...day2,watermark:5});
    await reject(()=>session.accept(replacement));expect(reconciler.pending()).toEqual(stale);
    expect(await reconciler.abandon(staleCheckpoint.digest)).toEqual(stale);expect(reconciler.pending()).toBeNull();
    expect(await rows('SELECT * FROM review_cp_abandoned WHERE generation=? ORDER BY sequence,digest',gen)).toEqual([{generation:gen,sequence:staleCheckpoint.checkpoint.sequence,digest:staleCheckpoint.digest}]);
    await reject(()=>session.accept(staleCheckpoint));expect(reconciler.pending()).toBeNull();
    await reject(()=>run('DELETE FROM review_cp_abandoned WHERE generation=?',gen));
    expect(await durableFacts()).toEqual(stored);expect(trust!.read()).toEqual(records);
    console.log('PC_F1_CHECKPOINT_ABANDON '+JSON.stringify({sequence:staleCheckpoint.checkpoint.sequence,watermark:4,replacementWatermark:5,stale:'fenced',registry:'unchanged'}));
   }
   await checkpointAt({...day2,watermark:5});
  }
  const pending=await review(db,baseline.manifest,{...day2,watermark:5},[1,2]);await db.batch(pending.guards);
  expect(pending.players[0].current?.id).toBe(old+1);expect(pending.players[0].current?.end).toEqual({tick:2,order:0});expect(pending.players[0].future?.id).toBe(old+2);expect(pending.players[0].episodeId).toBe(old);
  const close:StructuralRequest={generation:gen,playerId:1,operationKey:'genealogy-close-hold',consentDigest:h,action:{kind:'mutual_release'}};
  const transferRequest:StructuralRequest={...close,operationKey:'genealogy-transfer-hold',action:{kind:'transfer',terms:{clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null}}};
  await reject(()=>day2Make(close,5,7));await reject(()=>day2Make(transferRequest,5,7));
  const retract={schema:'contract-renewal-facts-v3' as const,operationOrder:6,observedTick:1,worldRevision:6403,recordedAtMs:now*1000+7,successorContractId:old+2,
   request:{generation:gen,playerId:1,clubKey:'IT-1',operationKey:'genealogy-cancel-second',consentDigest:h,oldContractId:old+1,kind:'renewal_cancel' as const,renewalOrder:5,successorContractId:old+2}};
  const retractPlan=await planV3(retract,5);expect(retractPlan.kind).toBe('fresh');
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_genealogy_retract_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'genealogy retract fault'); END"),...retractPlan.statements]));
  await db.batch(retractPlan.statements);
  if(admissionProbe)indexedV3History.push(retract);
  if(checkpoints)await checkpointAt({...day2,watermark:6});
  const retracted=await review(db,baseline.manifest,{...day2,watermark:6},[1,2]);await db.batch(retracted.guards);
  expect(retracted.players[0].current?.id).toBe(old+1);expect(retracted.players[0].current?.end).toEqual({tick:112,order:0});expect(retracted.players[0].future).toBeNull();expect(retracted.players[0].mandate?.id).toBe(newMandate);
  // A changed current mandate is not the historical signing mandate.
  // Terminal V2 operations must remain closed until independently certified.
  if(!genealogyAction){await reject(async()=>db.batch((await day2Make(close,6,8)).statements));await reject(async()=>db.batch((await day2Make(transferRequest,6,8)).statements));}
  const replacement={...next,operationOrder:7,recordedAtMs:now*1000+8,successorContractId:old+3,request:{...next.request,operationKey:'genealogy-replacement'}};
  const replacementPlan=await planV3(replacement,6);expect(replacementPlan.kind).toBe('fresh');await db.batch(replacementPlan.statements);
  if(admissionProbe)indexedV3History.push(replacement);
  const cutoff=await review(db,baseline.manifest,{...day2,watermark:7},[1,2]);await db.batch(cutoff.guards);
  expect(cutoff.players[0].current?.id).toBe(old+1);expect(cutoff.players[0].future?.id).toBe(old+3);
  const frozenTerms=await rows('SELECT * FROM player_signed_contracts ORDER BY id'),frozenEdges=await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order'),frozenMandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  expect(frozenTerms.length).toBe(4);expect(frozenEdges.length).toBe(4);expect(frozenTerms.filter(c=>c.id===old||c.id===old+1)).toEqual(terms);
  expect(await rows('SELECT id,signed_mandate_id FROM player_signed_contracts WHERE id IN (?,?,?) ORDER BY id',old+1,old+2,old+3)).toEqual([{id:old+1,signed_mandate_id:first.acquiredMandateId},{id:old+2,signed_mandate_id:newMandate},{id:old+3,signed_mandate_id:newMandate}]);
  await run('UPDATE world_state SET day=3,revision=6404 WHERE id=1');
  await run("INSERT INTO player_contract_day_cutoffs VALUES(?,2,7,6404,?,'contract-clock-v2')",gen,now*1000+9);
  const day3={...scope,day:3,revision:6404,watermark:7};
  if(checkpoints)await checkpointAt(day3);
  const latest=await review(db,baseline.manifest,day3,[1,2]);await db.batch(latest.guards);
  expect(latest.players[0].current?.id).toBe(old+3);expect(latest.players[0].current?.start).toEqual({tick:2,order:0});expect(latest.players[0].current?.end).toEqual({tick:168,order:0});expect(latest.players[0].future).toBeNull();expect(latest.players[0].episodeId).toBe(old);expect(latest.players[0].mandate?.id).toBe(newMandate);
  const seal1=await review(db,baseline.manifest,day3,[1,2],{kind:'sealed',tick:0});await db.batch(seal1.guards);expect(seal1.players).toEqual(sealed.players);
  const seal2=await review(db,baseline.manifest,day3,[1,2],{kind:'sealed',tick:1});await db.batch(seal2.guards);expect(seal2.players).toEqual(before.players);
  const seal3=await review(db,baseline.manifest,day3,[1,2],{kind:'sealed',tick:2});await db.batch(seal3.guards);expect(seal3.players).toEqual(latest.players);
  for(const oldRequest of [renewal,next,retract,replacement]){const replay=await v3(db,baseline.manifest,day3,oldRequest);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(oldRequest);await db.batch(replay.statements);}
  const moveReplay=await candidate(db,baseline.manifest,day3,move,now*1000+10);expect(moveReplay.kind).toBe('replay');expect(moveReplay.result).toEqual(moved.receipt);await db.batch(moveReplay.statements);
  if(!genealogyAction)for(const request of [close,transferRequest])await reject(async()=>db.batch((await candidate(db,baseline.manifest,day3,request,now*1000+10)).statements));
  await reject(()=>candidate(db,baseline.manifest,day3,{...close,operationKey:'genealogy-premature-resign',action:{kind:'free_agent_sign',terms:{clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null}}},now*1000+10));
  expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(frozenTerms);expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(frozenEdges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(frozenMandates);
  if(genealogyAction){
   // Transfer representation again AFTER the terminal term was signed.
   // The historical signing mandate remains immutable; current mandate
   // alone supplies the new signature/eligibility.
   const back:StructuralRequest={...move,operationKey:'genealogy-third-mandate',action:{kind:'mandate_transfer',accountId:agent}};
   const make3=(q:StructuralRequest,w:number,time:number)=>candidate(db,baseline.manifest,{...day3,watermark:w},q,now*1000+time);
   const backPlan=await make3(back,7,10);expect(backPlan.kind).toBe('fresh');await db.batch(backPlan.statements);
   const backProof=await verifyV2(db,gen,8);await db.batch(backProof.guards);const activeMandate=backProof.acquiredMandateId;
   expect(activeMandate).not.toBeNull();expect(activeMandate).not.toBe(newMandate);
   const active=await review(db,baseline.manifest,{...day3,watermark:8},[1,2]);expect(active.players[0].mandate?.id).toBe(activeMandate);expect(active.players[0].current?.id).toBe(old+3);await db.batch(active.guards);
   const moving=genealogyAction==='transfer',request=moving?transferRequest:close;
   const planned=await make3(request,8,11),race=await make3(request,8,11);if(planned.kind!=='fresh')throw Error('fresh deep closure');
   const expected={schema:'contract-facts-v2',generation:gen,playerId:1,kind:moving?'transfer':'mutual_release',operationOrder:9,observedTick:2,worldRevision:6404,consentDigest:h,oldContractId:old+3,oldMandateId:null,termClosure:{id:old+3,tick:2,order:9,kind:moving?'transfer':'release',storage:'primary'},mandateClosure:null,newTerm:moving?[1,'IT-2',2,9,2,112,100,40,100,200,'contract-draft-v1',activeMandate,null]:null,newMandate:null,signingKey:moving?'pc-clock:'+gen+':9:term':null,acquisitionKey:null};
   expect(planned.result).toEqual(expected);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',request]));expect(planned.resultDigest).toBe(await canonicalHash(expected));
   await reject(()=>make3(request,7,11));await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>make3(request,8,11));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
   await reject(()=>db.batch([db.prepare('DROP TRIGGER '+(moving?'review_mixed_transfer_writer':'review_mixed_release_writer')),...planned.statements]));
   await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_deep_terminal_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'deep terminal fault'); END"),...planned.statements]));
   if(moving)await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_deep_terminal_signature_fault BEFORE INSERT ON player_signed_contracts BEGIN SELECT RAISE(FAIL,'deep signature fault'); END"),...planned.statements]));
   const mandates3=await rows('SELECT * FROM player_agent_mandates ORDER BY id'),world3=await rows('SELECT * FROM world_state ORDER BY 1');
   await db.batch(planned.statements);await reject(()=>db.batch(race.statements));
   const done=await verifyV2(db,gen,9);expect(done.receipt).toEqual(expected);await db.batch(done.guards);
   const after=await review(db,baseline.manifest,{...day3,watermark:9},[1,2]);await db.batch(after.guards);
   expect(after.players[0].current?.id??null).toBe(moving?done.successorContractId:null);expect(after.players[0].future).toBeNull();expect(after.players[0].mandate?.id).toBe(activeMandate);
   const prior=await rows('SELECT * FROM player_signed_contracts ORDER BY id');expect(prior.length).toBe(frozenTerms.length+(moving?1:0));expect(prior.filter(c=>c.id!==done.successorContractId)).toEqual(frozenTerms.map(c=>c.id===old+3?{...c,clock_end_tick:2,clock_end_order:9,clock_end_event_order:9,clock_end_kind:moving?'transfer':'release'}:c));
   const replay=await make3(request,9,12);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(expected);await db.batch(replay.statements);
   if(genealogyAction==='resign'){
    const resign:StructuralRequest={...transferRequest,operationKey:'genealogy-resign',action:{kind:'free_agent_sign',terms:{clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null}}};
    const sign=await make3(resign,9,12),signRace=await make3(resign,9,12);if(sign.kind!=='fresh')throw Error('fresh deep re-sign');
    const expectedSign={schema:'contract-facts-v2',generation:gen,playerId:1,kind:'free_agent_sign',operationOrder:10,observedTick:2,worldRevision:6404,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[1,'IT-2',3,0,2,112,100,40,100,200,'contract-draft-v1',activeMandate,null],newMandate:null,signingKey:'pc-clock:'+gen+':10:term',acquisitionKey:null};
    expect(sign.result).toEqual(expectedSign);expect(sign.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',resign]));expect(sign.resultDigest).toBe(await canonicalHash(expectedSign));
    await reject(()=>make3(resign,8,12));await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_free_agent_writer'),...sign.statements]));await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_deep_resign_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'deep resign fault'); END"),...sign.statements]));
    await db.batch(sign.statements);await reject(()=>db.batch(signRace.statements));
    const signed=await verifyV2(db,gen,10);expect(signed.receipt).toEqual(expectedSign);await db.batch(signed.guards);
    const latest=await review(db,baseline.manifest,{...day3,watermark:10},[1,2]);await db.batch(latest.guards);
    expect(latest.players[0].current).toBeNull();expect(latest.players[0].future?.id).toBe(signed.successorContractId);expect(latest.players[0].future?.start).toEqual({tick:3,order:0});
    const allTerms=await rows('SELECT * FROM player_signed_contracts ORDER BY id');expect(allTerms.length).toBe(prior.length+1);expect(allTerms.filter(c=>c.id!==signed.successorContractId)).toEqual(prior);
    const again=await make3(resign,10,13);expect(again.kind).toBe('replay');expect(again.result).toEqual(expectedSign);await db.batch(again.statements);
   }
   const finalWatermark=genealogyAction==='resign'?10:9;
   if(checkpoints){const result=await checkpointAt({...day3,watermark:finalWatermark});expect(result.checkpoint.sequence).toBe(6);const session=checkpoints;await reject(()=>session.prepare({...day3,watermark:finalWatermark}));}
   const historical=await review(db,baseline.manifest,{...day3,watermark:finalWatermark},[1,2],{kind:'sealed',tick:2});await db.batch(historical.guards);expect(historical.players).toEqual(latest.players);
   for(const historicalRequest of [renewal,next,retract,replacement]){const past=await v3(db,baseline.manifest,{...day3,watermark:finalWatermark},historicalRequest);expect(past.kind).toBe('replay');expect(past.result).toEqual(historicalRequest);await db.batch(past.statements);}
   expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(frozenEdges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates3);expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(world3);
  }
 }
 let effectiveWatermark=3,effectiveId=old+1;
 let effectiveTerms=terms,effectiveEdges=edges;
 const effectiveRequests:unknown[]=[renewal];
 if(effectiveCanceled){
  for(let i=0;i<2;i++){
   const renewalOrder=i===0?2:5,cancelOrder=4+2*i,nextOrder=cancelOrder+1;
   const retract={schema:'contract-renewal-facts-v3' as const,operationOrder:cancelOrder,observedTick:0,worldRevision:6402,recordedAtMs:now*1000+cancelOrder,successorContractId:old+1+i,
    request:{generation:gen,playerId:1,clubKey:'IT-1',operationKey:'effective-cancel-'+i,consentDigest:h,oldContractId:old,kind:'renewal_cancel' as const,renewalOrder,successorContractId:old+1+i}};
   const cancel=await v3(db,baseline.manifest,{...scope,watermark:effectiveWatermark},retract);expect(cancel.kind).toBe('fresh');await db.batch(cancel.statements);
   const nextRenewal={...renewal,operationOrder:nextOrder,recordedAtMs:now*1000+nextOrder,successorContractId:old+2+i,request:{...renewal.request,operationKey:'effective-renew-'+i}};
   const nextPlan=await v3(db,baseline.manifest,{...scope,watermark:cancelOrder},nextRenewal);expect(nextPlan.kind).toBe('fresh');await db.batch(nextPlan.statements);
   effectiveRequests.push(retract,nextRenewal);effectiveWatermark=nextOrder;effectiveId=old+2+i;
  }
  effectiveTerms=await rows('SELECT * FROM player_signed_contracts ORDER BY id');effectiveEdges=await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order');
  expect(effectiveTerms.length).toBe(4);expect(effectiveEdges.length).toBe(5);
 }
 const effectiveCloseOrder=effectiveWatermark+1,effectiveSignOrder=effectiveWatermark+2,effectiveOffset=effectiveWatermark-3;
 if(effectiveRelease){
  const close:StructuralRequest={generation:gen,playerId:1,operationKey:'canonical-effective-v3-release',consentDigest:h,action:{kind:'mutual_release'}};
  const resignTerms={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
  const resign:StructuralRequest={generation:gen,playerId:1,operationKey:'canonical-effective-v3-resign',consentDigest:h,action:{kind:'free_agent_sign',terms:resignTerms}};
  await expect(make(close,effectiveWatermark,4+effectiveOffset)).rejects.toThrow('release_scope');
  if(effectiveResign)await reject(()=>make(resign,effectiveWatermark,4+effectiveOffset));
  await run('UPDATE world_state SET day=2,revision=6403 WHERE id=1');
  await run("INSERT INTO player_contract_day_cutoffs VALUES(?,1,?,6403,?,'contract-clock-v2')",gen,effectiveWatermark,now*1000+4+effectiveOffset);
  const day2={...scope,day:2,revision:6403,watermark:effectiveWatermark};
  const day2Make=(q:StructuralRequest,watermark:number,time:number)=>candidate(db,baseline.manifest,{...day2,watermark},q,now*1000+time+effectiveOffset);
  const before=await review(db,baseline.manifest,day2,[1,2]);await db.batch(before.guards);
  expect(before.players[0].current?.id).toBe(effectiveId);expect(before.players[0].future).toBeNull();
  const day2World=await rows('SELECT * FROM world_state ORDER BY 1'),mandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  if(effectiveResign)await reject(()=>day2Make(resign,effectiveWatermark,5));
  const planned=await day2Make(close,effectiveWatermark,5),race=await day2Make(close,effectiveWatermark,5);if(planned.kind!=='fresh')throw Error('fresh renewed release required');
  const expectedRelease={schema:'contract-facts-v2',generation:gen,playerId:1,kind:'mutual_release',operationOrder:effectiveCloseOrder,observedTick:1,worldRevision:6403,consentDigest:h,oldContractId:effectiveId,oldMandateId:null,termClosure:{id:effectiveId,tick:1,order:effectiveCloseOrder,kind:'release',storage:'primary'},mandateClosure:null,newTerm:null,newMandate:null,signingKey:null,acquisitionKey:null};
  expect(planned.result).toEqual(expectedRelease);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',close]));expect(planned.resultDigest).toBe(await canonicalHash(expectedRelease));
  await reject(()=>day2Make(close,effectiveWatermark-1,5));await reject(()=>day2Make({...close,playerId:2},effectiveWatermark,5));
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>day2Make(close,effectiveWatermark,5));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
  await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",agent);await reject(()=>day2Make(close,effectiveWatermark,5));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,agent);
  await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_release_writer'),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_effective_release_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'effective release completion fault'); END"),...planned.statements]));
  await db.batch(planned.statements);await reject(()=>db.batch(race.statements));
  const closed=await verifyV2(db,gen,effectiveCloseOrder);expect(closed.receipt).toEqual(expectedRelease);expect(closed.successorContractId).toBeNull();await db.batch(closed.guards);
  const after=await review(db,baseline.manifest,{...day2,watermark:effectiveCloseOrder},[1,2]);await db.batch(after.guards);
  expect(after.players[0].current).toBeNull();expect(after.players[0].future).toBeNull();expect(after.players[0].mandate).toEqual(before.players[0].mandate);expect(after.players[1]).toEqual({...before.players[1],point:{tick:1,order:effectiveCloseOrder},watermark:effectiveCloseOrder});
  const sealed2=await review(db,baseline.manifest,{...day2,watermark:effectiveCloseOrder},[1,2],{kind:'sealed',tick:1});await db.batch(sealed2.guards);expect(sealed2.players).toEqual(before.players);
  const replay=await day2Make(close,effectiveCloseOrder,6);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(expectedRelease);await db.batch(replay.statements);
  for(const prior of effectiveRequests){const replayRenew=await v3(db,baseline.manifest,{...day2,watermark:effectiveCloseOrder},prior);expect(replayRenew.kind).toBe('replay');expect(replayRenew.result).toEqual(prior);await db.batch(replayRenew.statements);}
  await reject(()=>day2Make({...close,operationKey:'repeat-effective-release'},effectiveCloseOrder,6));await reject(()=>day2Make({...close,consentDigest:'c'.repeat(64)},effectiveCloseOrder,6));
  expect(await rows('SELECT * FROM player_signed_contracts ORDER BY id')).toEqual(effectiveTerms.map(c=>c.id===effectiveId?{...c,clock_end_tick:1,clock_end_order:effectiveCloseOrder,clock_end_event_order:effectiveCloseOrder,clock_end_kind:'release'}:c));
  expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(effectiveEdges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(day2World);
  if(effectiveResign){
   const signedBefore=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
   const sign=await day2Make(resign,effectiveCloseOrder,7),signRace=await day2Make(resign,effectiveCloseOrder,7);if(sign.kind!=='fresh')throw Error('fresh re-sign required');
   const expectedSign={schema:'contract-facts-v2',generation:gen,playerId:1,kind:'free_agent_sign',operationOrder:effectiveSignOrder,observedTick:1,worldRevision:6403,consentDigest:h,oldContractId:null,oldMandateId:null,termClosure:null,mandateClosure:null,newTerm:[1,'IT-2',2,0,2,112,100,40,100,200,'contract-draft-v1',first.acquiredMandateId,null],newMandate:null,signingKey:'pc-clock:'+gen+':'+effectiveSignOrder+':term',acquisitionKey:null};
   expect(sign.result).toEqual(expectedSign);expect(sign.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',resign]));expect(sign.resultDigest).toBe(await canonicalHash(expectedSign));
   await reject(()=>day2Make(resign,effectiveWatermark,7));
   await reject(()=>day2Make({...resign,action:{kind:'free_agent_sign',terms:{...resignTerms,annualSalaryCc:125,aiDemandCc:125}}},effectiveCloseOrder,7));
   await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>day2Make(resign,effectiveCloseOrder,7));await reject(()=>db.batch(sign.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
   await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",agent);await reject(()=>day2Make(resign,effectiveCloseOrder,7));await reject(()=>db.batch(sign.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,agent);
   await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_free_agent_writer'),...sign.statements]));
   await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_effective_resign_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'effective re-sign completion fault'); END"),...sign.statements]));
   await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_effective_resign_signature_fault BEFORE INSERT ON player_signed_contracts BEGIN SELECT RAISE(FAIL,'effective re-sign signature fault'); END"),...sign.statements]));
   await db.batch(sign.statements);await reject(()=>db.batch(signRace.statements));
   const proof=await verifyV2(db,gen,effectiveSignOrder);expect(proof.receipt).toEqual(expectedSign);expect(proof.successorContractId).not.toBeNull();await db.batch(proof.guards);
   const latest=await review(db,baseline.manifest,{...day2,watermark:effectiveSignOrder},[1,2]);await db.batch(latest.guards);
   expect(latest.players[0].current).toBeNull();expect(latest.players[0].future?.id).toBe(proof.successorContractId);expect(latest.players[0].future?.start).toEqual({tick:2,order:0});expect(latest.players[0].future?.end).toEqual({tick:112,order:0});expect(latest.players[0].mandate).toEqual(before.players[0].mandate);expect(latest.players[1]).toEqual({...after.players[1],point:{tick:1,order:effectiveSignOrder},watermark:effectiveSignOrder});
   const sealed5=await review(db,baseline.manifest,{...day2,watermark:effectiveSignOrder},[1,2],{kind:'sealed',tick:1});await db.batch(sealed5.guards);expect(sealed5.players).toEqual(before.players);
   for(const [request,result] of [[resign,expectedSign],[close,expectedRelease]] as const){const again=await day2Make(request,effectiveSignOrder,8);expect(again.kind).toBe('replay');expect(again.result).toEqual(result);await db.batch(again.statements);}
   for(const prior of effectiveRequests){const historicalRenewal=await v3(db,baseline.manifest,{...day2,watermark:effectiveSignOrder},prior);expect(historicalRenewal.kind).toBe('replay');expect(historicalRenewal.result).toEqual(prior);await db.batch(historicalRenewal.statements);}
   await reject(()=>day2Make({...resign,operationKey:'repeat-effective-resign'},effectiveSignOrder,8));await reject(()=>day2Make({...resign,consentDigest:'c'.repeat(64)},effectiveSignOrder,8));
   const signedAfter=await rows('SELECT * FROM player_signed_contracts ORDER BY id');expect(signedAfter.length).toBe(signedBefore.length+1);expect(signedAfter.filter(c=>c.id!==proof.successorContractId)).toEqual(signedBefore);
   expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(effectiveEdges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(day2World);
  }
 }
 if(effectiveTransfer){
  const transferTerms={clubKey:'IT-2',durationSeasons:2,annualSalaryCc:100,minimumCc:40,referenceCc:100,maximumCc:200,policyVersion:'contract-draft-v1',aiDemandCc:null};
  const close:StructuralRequest={generation:gen,playerId:1,operationKey:'canonical-effective-v3-transfer',consentDigest:h,action:{kind:'transfer',terms:transferTerms}};
  await expect(make(close,effectiveWatermark,4+effectiveOffset)).rejects.toThrow('transfer_scope');
  await run('UPDATE world_state SET day=2,revision=6403 WHERE id=1');
  await run("INSERT INTO player_contract_day_cutoffs VALUES(?,1,?,6403,?,'contract-clock-v2')",gen,effectiveWatermark,now*1000+4+effectiveOffset);
  const day2={...scope,day:2,revision:6403,watermark:effectiveWatermark};
  const day2Make=(q:StructuralRequest,watermark:number,time:number)=>candidate(db,baseline.manifest,{...day2,watermark},q,now*1000+time+effectiveOffset);
  const before=await review(db,baseline.manifest,day2,[1,2]);await db.batch(before.guards);
  expect(before.players[0].current?.id).toBe(effectiveId);expect(before.players[0].future).toBeNull();
  const day2World=await rows('SELECT * FROM world_state ORDER BY 1'),mandates=await rows('SELECT * FROM player_agent_mandates ORDER BY id');
  const planned=await day2Make(close,effectiveWatermark,5),race=await day2Make(close,effectiveWatermark,5);if(planned.kind!=='fresh')throw Error('fresh renewed transfer required');
  const expectedTransfer={schema:'contract-facts-v2',generation:gen,playerId:1,kind:'transfer',operationOrder:effectiveCloseOrder,observedTick:1,worldRevision:6403,consentDigest:h,oldContractId:effectiveId,oldMandateId:null,termClosure:{id:effectiveId,tick:1,order:effectiveCloseOrder,kind:'transfer',storage:'primary'},mandateClosure:null,newTerm:[1,'IT-2',1,effectiveCloseOrder,2,112,100,40,100,200,'contract-draft-v1',first.acquiredMandateId,null],newMandate:null,signingKey:'pc-clock:'+gen+':'+effectiveCloseOrder+':term',acquisitionKey:null};
  expect(planned.result).toEqual(expectedTransfer);expect(planned.requestHash).toBe(await canonicalHash(['contract-structural-request-v2',close]));expect(planned.resultDigest).toBe(await canonicalHash(expectedTransfer));
  await reject(()=>day2Make(close,effectiveWatermark-1,5));await reject(()=>day2Make({...close,playerId:2},effectiveWatermark,5));
  await reject(()=>day2Make({...close,action:{kind:'transfer',terms:{...transferTerms,clubKey:'IT-1'}}},effectiveWatermark,5));
  await reject(()=>day2Make({...close,action:{kind:'transfer',terms:{...transferTerms,annualSalaryCc:125,aiDemandCc:125}}},effectiveWatermark,5));
  await run("UPDATE player_accounts SET status='disabled' WHERE id=?",agent);await reject(()=>day2Make(close,effectiveWatermark,5));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET status='active' WHERE id=?",agent);
  await run("UPDATE player_accounts SET email_verified_at=NULL WHERE id=?",agent);await reject(()=>day2Make(close,effectiveWatermark,5));await reject(()=>db.batch(planned.statements));await run("UPDATE player_accounts SET email_verified_at=? WHERE id=?",now,agent);
  await reject(()=>db.batch([db.prepare('DROP TRIGGER review_mixed_transfer_writer'),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_effective_transfer_fault BEFORE INSERT ON pc_clock_fact_completions BEGIN SELECT RAISE(FAIL,'effective transfer completion fault'); END"),...planned.statements]));
  await reject(()=>db.batch([db.prepare("CREATE TRIGGER review_candidate_effective_transfer_signature_fault BEFORE INSERT ON player_signed_contracts BEGIN SELECT RAISE(FAIL,'effective transfer successor fault'); END"),...planned.statements]));
  await db.batch(planned.statements);await reject(()=>db.batch(race.statements));
  const closed=await verifyV2(db,gen,effectiveCloseOrder);expect(closed.receipt).toEqual(expectedTransfer);expect(closed.successorContractId).not.toBeNull();await db.batch(closed.guards);
  const after=await review(db,baseline.manifest,{...day2,watermark:effectiveCloseOrder},[1,2]);await db.batch(after.guards);
  expect(after.players[0].current?.id).toBe(closed.successorContractId);expect(after.players[0].current?.clubKey).toBe('IT-2');expect(after.players[0].current?.start).toEqual({tick:1,order:effectiveCloseOrder});expect(after.players[0].current?.end).toEqual({tick:112,order:0});expect(after.players[0].future).toBeNull();expect(after.players[0].mandate).toEqual(before.players[0].mandate);expect(after.players[1]).toEqual({...before.players[1],point:{tick:1,order:effectiveCloseOrder},watermark:effectiveCloseOrder});
  const sealed2=await review(db,baseline.manifest,{...day2,watermark:effectiveCloseOrder},[1,2],{kind:'sealed',tick:1});await db.batch(sealed2.guards);expect(sealed2.players).toEqual(before.players);
  const replay=await day2Make(close,effectiveCloseOrder,6);expect(replay.kind).toBe('replay');expect(replay.result).toEqual(expectedTransfer);await db.batch(replay.statements);
  for(const prior of effectiveRequests){const replayRenew=await v3(db,baseline.manifest,{...day2,watermark:effectiveCloseOrder},prior);expect(replayRenew.kind).toBe('replay');expect(replayRenew.result).toEqual(prior);await db.batch(replayRenew.statements);}
  await reject(()=>day2Make({...close,operationKey:'repeat-effective-transfer'},effectiveCloseOrder,6));await reject(()=>day2Make({...close,consentDigest:'c'.repeat(64)},effectiveCloseOrder,6));
  const signed=await rows('SELECT * FROM player_signed_contracts ORDER BY id');
  expect(signed.length).toBe(effectiveTerms.length+1);expect(signed.filter(c=>c.id!==closed.successorContractId)).toEqual(effectiveTerms.map(c=>c.id===effectiveId?{...c,clock_end_tick:1,clock_end_order:effectiveCloseOrder,clock_end_event_order:effectiveCloseOrder,clock_end_kind:'transfer'}:c));
  expect(await rows('SELECT * FROM pc_contract_term_events ORDER BY operation_order')).toEqual(effectiveEdges);expect(await rows('SELECT * FROM player_agent_mandates ORDER BY id')).toEqual(mandates);expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(day2World);
 }
 expect(await rows('SELECT * FROM economic_transactions ORDER BY 1')).toEqual(initial[7]);if(!clubTransfer&&!precontract&&!effectiveRelease&&!effectiveTransfer&&!genealogyProbe)expect(await rows('SELECT * FROM world_state ORDER BY 1')).toEqual(initial[8]);expect(await rows('PRAGMA foreign_key_check')).toEqual([]);
}
