import {expect} from 'vitest';
import {setupDailyProgressionFixture} from './daily-progression.ts';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database,Statement} from '../../src/database.ts';
import {readWorld} from '../../src/world-repository.ts';
import {readPublicPlayer,readPublicPlayers} from '../../src/public-players-read.ts';
import {readPublicClubRoster,readPublicClubRosterContracts} from '../../src/public-club-roster-read.ts';
import {marketValueIndexVersion} from '../../src/player-market-value-index.ts';
import {createPrivateProgressionContext} from '../../src/domain/progression/private-progression-context.ts';
import {initializePrivateProgression,readPrivateProgression} from '../../src/domain/progression/private-progression-repository.ts';
import {prepareCalibratedDailyEvent} from '../../src/domain/progression/daily-allocation.ts';
import {readDailyAdmissionPage} from '../../src/domain/progression/daily-event-admission.ts';
import {prepareDestinationTrainingInput,reconcileClubTrainingConfiguration} from '../../src/domain/progression/training-configuration-repository.ts';
import {prepareIsolatedDestinationUnit,appendIsolatedDestinationMember,appendIsolatedDestinationPage,commitIsolatedDestinationMember,inspectIsolatedDestinationMember,readAttributeProgressionHistory} from '../../src/domain/progression/natural-event-repository.ts';
import {openIsolatedDailyManifest,sealIsolatedDailyManifest,beginIsolatedDailyProcessing,beginIsolatedDailyReconciliation,reconcileIsolatedDailyPage,completeIsolatedDailyEvent,isolatedDailyCompletionGuard} from '../../src/domain/progression/daily-event-manifest-repository.ts';
export async function runDailyAdmissionScenario(calibrated:boolean,domainVersion:1|2=1){
 const bindings=env as any,db=bindings.DB as Database;
 await applyD1Migrations(db,bindings.TEST_MIGRATIONS);
 const {world,club,inactive,payload,core,context,rules,training}=await setupDailyProgressionFixture(db,calibrated,domainVersion);
 // F5: compare actual persisted economic terms, not just public display values.
 const economics=async()=>Promise.all(['player_signed_contracts','player_agent_mandates','economic_transactions','payroll_claims'].map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()).results));
 const economicBefore=await economics();
 const a=await readDailyAdmissionPage(db,world,context,0,2);
 expect(a.boundary.target.day).toBe(8);expect(a.total).toBe(4);expect(a.hasMore).toBe(true);
 expect(a.members.map(m=>[m.playerId,m.trainingClub,m.initialization])).toEqual([[1,club,'present'],[2,null,'required']]);
 const b=await readDailyAdmissionPage(db,world,context,a.nextPlayerId,2);
 expect(b.scopeHash).toBe(a.scopeHash);expect(b.hasMore).toBe(false);expect(b.members.map(m=>[m.playerId,m.clubKey,m.trainingClub])).toEqual([[3,inactive,null],[6,null,null]]);
 expect(JSON.stringify([a,b])).not.toMatch(/development_aptitude|key_check|threshold|retirement_age|payload_json/);
 expect(await readWorld(db)).toEqual(world);
 expect(await db.prepare('SELECT attributes_json FROM player_progression_baselines WHERE player_id=1').first<{attributes_json:string}>()).toEqual({attributes_json:JSON.stringify(payload.attributes)});
 const cutoff=await prepareDestinationTrainingInput(db,club,1,world);
 expect(cutoff.member.contractId).toBe(a.members[0].contractId);
 expect(cutoff.configuration.assignments.map(x=>x.playerId)).toEqual([1]);
 await expect(prepareDestinationTrainingInput(db,club,6,world)).rejects.toThrow(/destination training roster/);
 await expect(prepareDestinationTrainingInput(db,inactive,3,world)).rejects.toThrow();
 const plan=await prepareIsolatedDestinationUnit(db,1,world,context,rules,training);
 expect(plan.trainingCandidateHash).toBe(cutoff.candidateHash);
 expect(plan).toEqual(await prepareIsolatedDestinationUnit(db,1,world,context,rules,training));
 const player={playerId:1,age:payload.age,careerStatus:payload.career_status,primaryPosition:payload.primary_position,secondaryPositions:payload.secondary_positions,attributes:payload.attributes,developmentAptitude:payload.development_aptitude};
 const initial=await readPrivateProgression(db,1,world,context);
 const expected=calibrated?await prepareCalibratedDailyEvent(player,payload.attributes,initial!,a.boundary.target,context,cutoff.input):null;
 if(expected)expect(plan.changeCount).toBe(expected.changes.length);
 else expect(plan.changeCount).toBeGreaterThan(0);
 await expect(prepareIsolatedDestinationUnit(db,2,world,context,rules,training)).rejects.toThrow(/not initialized/);
 await expect(prepareIsolatedDestinationUnit(db,4,world,context,rules,training)).rejects.toThrow(/not initialized/);
 await expect(prepareIsolatedDestinationUnit(db,5,world,context,rules,training)).rejects.toThrow(/not initialized/);
 expect(await db.prepare('SELECT COUNT(*) n FROM club_training_revisions').first()).toEqual({n:0});
 expect(await db.prepare('SELECT COUNT(*) n FROM club_training_frozen_sessions').first()).toEqual({n:0});
 expect(await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts').first()).toEqual({n:0});
 for(const playerId of [2,3,6])await initializePrivateProgression(db,playerId,world,context,1800000000000);
 const opened=await openIsolatedDailyManifest(db,world,context);
 const id=opened.eventId;
 expect(opened.expectedCount).toBe(4);
 expect(await openIsolatedDailyManifest(db,world,context)).toEqual(opened);
 await expect(db.prepare('UPDATE progression_generation_pins SET key_check=?').bind('a'.repeat(64)).run()).rejects.toThrow();
 await expect(appendIsolatedDestinationMember(db,2,world,context,rules,training)).rejects.toThrow();
 const first=await appendIsolatedDestinationMember(db,1,world,context,rules,training);
 expect(first).toEqual(plan);
 expect(await appendIsolatedDestinationMember(db,1,world,context,rules,training)).toEqual(first);
 await expect(sealIsolatedDailyManifest(db,world,context,rules,training)).rejects.toThrow(/incomplete/);
 await expect(appendIsolatedDestinationPage(db,world,context,rules,training,2,2)).rejects.toThrow();
 expect(await appendIsolatedDestinationPage(db,world,context,rules,training,0,2)).toEqual({count:2,nextPlayerId:2,hasMore:true});
 expect(await appendIsolatedDestinationPage(db,world,context,rules,training,0,2)).toEqual({count:2,nextPlayerId:2,hasMore:true});
 expect(await appendIsolatedDestinationPage(db,world,context,rules,training,2,2)).toEqual({count:2,nextPlayerId:6,hasMore:false});
 const before=await db.prepare('SELECT residual_units FROM player_attribute_xp_state WHERE player_id=1 AND attribute_id=?').bind('speed').first<{residual_units:number}>();
 await db.prepare("UPDATE player_attribute_xp_state SET residual_units=CASE WHEN residual_units=0 THEN 1 ELSE 0 END WHERE player_id=1 AND attribute_id='speed'").run();
 await expect(sealIsolatedDailyManifest(db,world,context,rules,training)).rejects.toThrow();
 await db.prepare("UPDATE player_attribute_xp_state SET residual_units=? WHERE player_id=1 AND attribute_id='speed'").bind(before!.residual_units).run();
 await expect(reconcileClubTrainingConfiguration(db,club)).rejects.toThrow();
 const sealed=await sealIsolatedDailyManifest(db,world,context,rules,training);
 expect(sealed.count).toBe(4);
 expect(await sealIsolatedDailyManifest(db,world,context,rules,training)).toEqual(sealed);
 await expect(db.prepare("UPDATE progression_daily_events SET phase='Completed' WHERE event_id=?").bind(id).run()).rejects.toThrow();
 await expect(db.prepare('UPDATE world_state SET generation=? WHERE id=1').bind(crypto.randomUUID()).run()).rejects.toThrow();
 expect(await readWorld(db)).toEqual(world);
 expect(await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts').first()).toEqual({n:0});
 await expect(commitIsolatedDestinationMember(db,1,world,context,rules,training)).rejects.toThrow(/not processing/);
 // A later config revision belongs to the next unfrozen day, not Day 8.
 const saved=await reconcileClubTrainingConfiguration(db,club);
 expect(saved.configuration.revision).toBe(0);
 expect(await beginIsolatedDailyProcessing(db,world,context,rules,training)).toEqual(sealed);
 await expect(db.prepare('UPDATE world_state SET day=8,revision=revision+1 WHERE id=1').run()).rejects.toThrow();
 // Inject failure ONLY in the actual mutation batch, never in admission reads.
 const receiptWrites=new WeakSet<Statement>();
 let injected=0;
 const failing:Database={prepare(sql){
  const stmt=db.prepare(sql);
  if(!sql.includes('INSERT INTO player_progression_event_receipts'))return stmt;
  return {bind(...values){const bound=stmt.bind(...values);receiptWrites.add(bound);return bound;},first:stmt.first.bind(stmt),all:stmt.all.bind(stmt),run:stmt.run.bind(stmt)};
 },batch(statements){
  if(!statements.some(s=>receiptWrites.has(s)))return db.batch(statements);
  injected++;
  return db.batch([...statements,db.prepare('INSERT INTO world_state(id,generation) VALUES(2,?)').bind(world.generation)]);
 }};
 const beforePayload=await db.prepare('SELECT payload_json FROM generated_players WHERE id=1').first();
 const beforeXp=await db.prepare('SELECT * FROM player_attribute_xp_state WHERE player_id=1 ORDER BY attribute_id').all();
 const beforeIndex=await db.prepare('SELECT * FROM player_market_values WHERE player_id=1').first();
 await expect(commitIsolatedDestinationMember(failing,1,world,context,rules,training)).rejects.toThrow();
 expect(injected).toBe(1);
 expect(await db.prepare('SELECT payload_json FROM generated_players WHERE id=1').first()).toEqual(beforePayload);
 expect((await db.prepare('SELECT * FROM player_attribute_xp_state WHERE player_id=1 ORDER BY attribute_id').all()).results).toEqual(beforeXp.results);
 expect(await db.prepare('SELECT * FROM player_market_values WHERE player_id=1').first()).toEqual(beforeIndex);
 expect(await db.prepare('SELECT COUNT(*) n FROM player_attribute_progression_history').first()).toEqual({n:0});
 expect(await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts').first()).toEqual({n:0});
 await expect(beginIsolatedDailyReconciliation(db,world,context)).rejects.toThrow();
 expect(await inspectIsolatedDestinationMember(db,1,world,context)).toEqual({playerId:1,status:'missing'});
 const committed=await commitIsolatedDestinationMember(db,1,world,context,rules,training);
 expect(committed.day).toBe(8);expect(committed.changeCount).toBe(plan.changeCount);
 if(expected){
  expect((await readPrivateProgression(db,1,world,context))!.state).toEqual(expected.state);
  const actual=JSON.parse((await db.prepare('SELECT payload_json FROM generated_players WHERE id=1').first<{payload_json:string}>())!.payload_json);
  expect(actual.attributes).toEqual(expected.attributes);
 }
 expect(await commitIsolatedDestinationMember(db,1,world,context,rules,training)).toEqual(committed);
 await expect(commitIsolatedDestinationMember(db,1,world,context,rules,{...training,baseDailyUnits:1})).rejects.toThrow(/conflicting/);
 for(const playerId of [2,3,6])await commitIsolatedDestinationMember(db,playerId,world,context,rules,training);
 expect(await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts').first()).toEqual({n:4});
 expect(await db.prepare('SELECT COUNT(*) n FROM progression_destination_training_receipts').first()).toEqual({n:1});
 expect(await readWorld(db)).toEqual(world);
 await expect(db.prepare("UPDATE progression_daily_events SET phase='Completed' WHERE event_id=?").bind(id).run()).rejects.toThrow();
 await beginIsolatedDailyReconciliation(db,world,context);
 await expect(completeIsolatedDailyEvent(db,world,context)).rejects.toThrow();
 const prior=await db.prepare("SELECT payload_json FROM generated_players WHERE id=1").first();
 await db.prepare("UPDATE player_market_values SET config_version=NULL,market_value_cc=NULL WHERE player_id=1").run();
 expect(await inspectIsolatedDestinationMember(db,1,world,context)).toEqual({playerId:1,status:'reconcile'});
 const page=await reconcileIsolatedDailyPage(db,world,context,0,2);
 expect(page).toEqual({count:2,nextPlayerId:2});
 expect(await reconcileIsolatedDailyPage(db,world,context,0,2)).toEqual(page);
 expect(await db.prepare("SELECT payload_json FROM generated_players WHERE id=1").first()).toEqual(prior);
 expect(await commitIsolatedDestinationMember(db,1,world,context,rules,training)).toEqual(committed);
 await expect(completeIsolatedDailyEvent(db,world,context)).rejects.toThrow();
 expect(await reconcileIsolatedDailyPage(db,world,context,2,2)).toEqual({count:2,nextPlayerId:6});
 const complete=await completeIsolatedDailyEvent(db,world,context);
 expect(complete.count).toBe(4);
 // After a certified derived observation, a stale index may be repaired
 // without rewriting XP, receipt, prior observation or completion roots.
 const oldProof=await db.prepare('SELECT * FROM progression_daily_reconciliation_evidence WHERE event_id=? AND player_id=1 AND proof_sequence=1').bind(id).first();
 await db.prepare("UPDATE player_market_values SET input_revision=input_revision+1,config_version=NULL,market_value_cc=NULL WHERE player_id=1").run();
 await expect(db.batch([isolatedDailyCompletionGuard(db,world,complete.manifestRoot,complete.receiptRoot)])).rejects.toThrow();
 await expect(completeIsolatedDailyEvent(db,world,context)).rejects.toThrow();
 expect(await reconcileIsolatedDailyPage(db,world,context,0,1)).toEqual({count:1,nextPlayerId:1});
 expect(await db.prepare('SELECT * FROM progression_daily_reconciliation_evidence WHERE event_id=? AND player_id=1 AND proof_sequence=1').bind(id).first()).toEqual(oldProof);
 expect(await db.prepare('SELECT COUNT(*) n FROM progression_daily_reconciliation_evidence WHERE event_id=? AND player_id=1').bind(id).first()).toEqual({n:2});
 expect(await commitIsolatedDestinationMember(db,1,world,context,rules,training)).toEqual(committed);
 expect(await completeIsolatedDailyEvent(db,world,context)).toEqual(complete);
 await db.batch([isolatedDailyCompletionGuard(db,world,complete.manifestRoot,complete.receiptRoot)]);
 await expect(db.batch([isolatedDailyCompletionGuard(db,world,complete.manifestRoot,'a'.repeat(64))])).rejects.toThrow();
 expect(await readWorld(db)).toEqual(world);
 await expect(readDailyAdmissionPage(db,{...world,revision:world.revision+1},context)).rejects.toThrow();
 const differentKey=await crypto.subtle.importKey('raw',new Uint8Array(32).fill(20),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const wrongContext=await createPrivateProgressionContext(core,'isolated-f4-key',differentKey,domainVersion);
 const wrongDomain=await createPrivateProgressionContext(core,'isolated-f4-key',differentKey,domainVersion===1?2:1);
 await expect(readDailyAdmissionPage(db,world,wrongDomain)).rejects.toThrow(/progression generation domain conflict/);
 await expect(commitIsolatedDestinationMember(db,1,world,wrongDomain,rules,training)).rejects.toThrow(/progression generation domain conflict/);
 await expect(readDailyAdmissionPage(db,world,wrongContext)).rejects.toThrow(/pin mismatch/);
 await expect(commitIsolatedDestinationMember(db,1,world,wrongContext,rules,training)).rejects.toThrow(/pin mismatch/);
 // Direct disposable-fixture clock CAS, guarded by exact completed proof.
 await expect(db.prepare('UPDATE world_state SET day=9,revision=revision+1 WHERE id=1').run()).rejects.toThrow();
 await db.batch([isolatedDailyCompletionGuard(db,world,complete.manifestRoot,complete.receiptRoot),
  db.prepare('UPDATE world_state SET day=8,revision=revision+1 WHERE id=1').bind()]);
 const day8=await readWorld(db);
 expect(day8.day).toBe(8);
 // Current effective term is now visible; capture canonical public reads at
 // this same source boundary before the Day 9 progression.
 const publicBefore=await readPublicPlayer(db,1);
 const rosterBefore=await readPublicClubRoster(db,club);
 expect(rosterBefore.players.map(p=>p.id)).toEqual([1]);
 const next=await openIsolatedDailyManifest(db,day8,context);
 expect(next.expectedCount).toBe(4);
 expect(next.eventId).not.toBe(id);
 const individual=await prepareIsolatedDestinationUnit(db,6,day8,context,rules,training);
 expect(await appendIsolatedDestinationPage(db,day8,context,rules,training)).toEqual({count:4,nextPlayerId:6,hasMore:false});
 expect(await appendIsolatedDestinationMember(db,6,day8,context,rules,training)).toEqual(individual);
 await beginIsolatedDailyProcessing(db,day8,context,rules,training);
 for(const playerId of [1,2,3,6])await commitIsolatedDestinationMember(db,playerId,day8,context,rules,training);
 await beginIsolatedDailyReconciliation(db,day8,context);
 await reconcileIsolatedDailyPage(db,day8,context);
 const nextComplete=await completeIsolatedDailyEvent(db,day8,context);
 expect(nextComplete.count).toBe(4);
 expect(await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts').first()).toEqual({n:8});
 expect(await db.prepare('SELECT COUNT(*) n FROM progression_destination_training_receipts WHERE event_id=?').bind(next.eventId).first()).toEqual({n:2});
 expect(await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts WHERE player_id=1 AND event_sequence IN (1,2)').first()).toEqual({n:2});
 expect(await readWorld(db)).toEqual(day8);
 // F5 T07/T08/T10: real cross-layer projections after two committed daily
 // events. No schema, new route or public exposure of internal history.
 expect(await economics()).toEqual(economicBefore);
 const detail=await readPublicPlayer(db,1);
 const directory=await readPublicPlayers(db,1);
 const roster=await readPublicClubRoster(db,club);
 const contracts=await readPublicClubRosterContracts(db,club);
 const canonical=JSON.parse((await db.prepare('SELECT payload_json FROM generated_players WHERE id=1').first<{payload_json:string}>())!.payload_json);
 expect(detail.player.attributes).toEqual(canonical.attributes);
 expect(directory.players.find(p=>p.id===1)?.attributes).toEqual(canonical.attributes);
 expect(roster.players.find(p=>p.id===1)?.attributes).toEqual(canonical.attributes);
 expect(contracts.players.find(p=>p.id===1)?.attributes).toEqual(canonical.attributes);
 expect(roster.players.map(p=>p.id)).toEqual([1]); // next cutoff is not current affiliation
 expect(detail.contract).toEqual(publicBefore.contract);
 expect(detail.representation).toEqual(publicBefore.representation);
 expect(detail.player.age).toBe(payload.age);
 expect(detail.player.primary_position).toBe(payload.primary_position);
 expect(detail.player.secondary_positions).toEqual(payload.secondary_positions);
 expect(await db.prepare('SELECT config_version,market_value_cc FROM player_market_values WHERE player_id=1').first()).toEqual({config_version:await marketValueIndexVersion(),market_value_cc:detail.player.marketValueBaseCc});
 for(const key of ['development_aptitude','retirement_age','initial_age','timingQuantilePpb','timing_quantile_ppb','thresholdUnits','threshold_units','residualUnits','residual_units','key_check','keyCheck','ruleset_hash','request_hash','before_hash','after_hash','position_suitability','naturalPositionSuitability','overall','frozen_xp_json','training_input_json']){
  expect(JSON.stringify([detail,directory,roster,contracts])).not.toContain('"'+key+'"');
 }
 await expect(readPublicPlayers(db,1,{attributes:[{key:'development_aptitude',min:1}]} as never)).rejects.toThrow();
 const history=await readAttributeProgressionHistory(db,1),firstPage=await readAttributeProgressionHistory(db,1,0,1);
 const secondPage=await readAttributeProgressionHistory(db,1,firstPage.nextSequence,1);
 expect(history.baseline?.attributes).toEqual(payload.attributes);
 expect([...firstPage.changes,...secondPage.changes]).toEqual(history.changes);
 const receiptRows=(await db.prepare('SELECT event_id,day,committed_at_ms,change_count FROM player_progression_event_receipts WHERE player_id=1 ORDER BY event_sequence').all<{event_id:string;day:number;committed_at_ms:number;change_count:number}>()).results;
 for(const receipt of receiptRows){
  const changes=history.changes.filter(c=>c.eventId===receipt.event_id);
  expect(changes).toHaveLength(receipt.change_count);
  for(const change of changes){
   expect(change.day).toBe(receipt.day);expect(change.committedAtMs).toBe(receipt.committed_at_ms);
   expect(change.after).toBeGreaterThan(change.before);
   expect(change.sources.length).toBeGreaterThan(0);
   expect(change.sources).not.toContain('Sporting Experience');
  }
 }
 for(const playerId of [4,5]){
  expect(await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts WHERE player_id=?').bind(playerId).first()).toEqual({n:0});
 }
}
