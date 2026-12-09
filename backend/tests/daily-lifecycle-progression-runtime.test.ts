import {test,expect} from 'vitest';
import {env} from 'cloudflare:workers';
import {applyD1Migrations} from 'cloudflare:test';
import type {Database} from '../src/database.ts';
import {setupDailyProgressionFixture} from './fixtures/daily-progression.ts';
import {readWorld} from '../src/world-repository.ts';
import {initializePrivateProgression,readPrivateProgression,listPendingProgressionInitialization} from '../src/domain/progression/private-progression-repository.ts';
import {readDailyAdmissionPage} from '../src/domain/progression/daily-event-admission.ts';
import {nextDailyBoundary} from '../src/domain/progression/daily-event-policy.ts';
import {appendIsolatedDestinationPage,commitIsolatedDestinationMember,readAttributeProgressionHistory} from '../src/domain/progression/natural-event-repository.ts';
import {openIsolatedDailyManifest,beginIsolatedDailyProcessing,beginIsolatedDailyReconciliation,reconcileIsolatedDailyPage,completeIsolatedDailyEvent,isolatedDailyCompletionGuard} from '../src/domain/progression/daily-event-manifest-repository.ts';
import {readPublicPlayer} from '../src/public-players-read.ts';
import {readPublicClubRoster} from '../src/public-club-roster-read.ts';
import {refreshMarketValueIndexBatch,marketValueIndexVersion} from '../src/player-market-value-index.ts';

test.each([false,true])('F5: Day 56 Natural, exact completed population and canonical S1-to-S2 lifecycle trigger preserve private progression and genuine history (calibrated=%s)',async(calibrated)=>{
 const bindings=env as any,db=bindings.DB as Database;
 await applyD1Migrations(db,bindings.TEST_MIGRATIONS);
 const {world,club,inactive,context,rules,training}=await setupDailyProgressionFixture(db,calibrated);
 // This deliberately positions a disposable fixture at Day 55. It does NOT
 // certify all preceding days, official fixtures, settlement or prepare-next
 // authority. The actual merged 0046 lifecycle trigger runs below on native D1.
 await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.age',37) WHERE id=3").run();
 const now=1800000000;
 await db.prepare('INSERT INTO player_accounts(id,email_normalized,password_verifier,credential_version,email_verified_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind('f5-agent','f5-agent@example.invalid','fixture',1,now,'active',now,now).run();
 await db.prepare('INSERT INTO player_agent_mandates(player_id,world_generation,account_id,start_tick,acquired_at_ms,acquisition_key) VALUES(?,?,?,?,?,?)').bind(3,world.generation,'f5-agent',54,now*1000,'f5-mandate-3').run();
 for(const id of [2,3,6])await initializePrivateProgression(db,id,world,context,now*1000);
 await db.prepare('UPDATE world_state SET day=55,revision=revision+1 WHERE id=1').run();
 const source=await readWorld(db);
 expect(nextDailyBoundary(source).target.day).toBe(56);
 expect(nextDailyBoundary(source).training).toBe(false);
 const admission=await readDailyAdmissionPage(db,source,context);
 expect(admission.members.map(m=>[m.playerId,m.trainingClub])).toEqual([[1,null],[2,null],[3,null],[6,null]]);
 const event=await openIsolatedDailyManifest(db,source,context);
 expect(event.expectedCount).toBe(4);
 expect(await appendIsolatedDestinationPage(db,source,context,rules,training)).toEqual({count:4,nextPlayerId:6,hasMore:false});
 await beginIsolatedDailyProcessing(db,source,context,rules,training);
 const receipts=[];
 for(const id of [1,2,3,6])receipts.push(await commitIsolatedDestinationMember(db,id,source,context,rules,training));
 await beginIsolatedDailyReconciliation(db,source,context);
 await reconcileIsolatedDailyPage(db,source,context);
 const complete=await completeIsolatedDailyEvent(db,source,context);
 expect(complete.count).toBe(4);
 expect(await db.prepare('SELECT COUNT(*) n FROM progression_destination_training_receipts WHERE event_id=?').bind(event.eventId).first()).toEqual({n:0});
 // An outsider becoming eligible after completion must not pass the dependent
 // consumer transaction, even though no existing proof or receipt changed.
 const outsider=(await db.prepare('SELECT payload_json FROM generated_players WHERE id=4').first<{payload_json:string}>())!.payload_json;
 await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.career_status','active') WHERE id=4").run();
 const consume=()=>db.batch([isolatedDailyCompletionGuard(db,source,complete.manifestRoot,complete.receiptRoot),
  db.prepare('UPDATE world_state SET day=56,revision=revision+1 WHERE id=1').bind()]);
 await expect(consume()).rejects.toThrow();
 expect(await readWorld(db)).toEqual(source);
 // 0063 must reject a direct SQL bypass even when every existing receipt
 // and reconciliation proof remains valid. No-op source updates are harmless.
 await db.prepare('UPDATE world_state SET day=day WHERE id=1').run();
 await expect(db.prepare('UPDATE world_state SET day=56,revision=revision+1 WHERE id=1').run()).rejects.toThrow(/completed progression population count/);
 expect(await readWorld(db)).toEqual(source);
 // A future entrant crossing the eligibility boundary is blocked as well.
 await db.prepare('UPDATE generated_players SET payload_json=? WHERE id=4').bind(outsider).run();
 await db.prepare('UPDATE generated_players SET entry_season=1 WHERE id=5').run();
 await expect(db.prepare('UPDATE world_state SET day=56,revision=revision+1 WHERE id=1').run()).rejects.toThrow(/completed progression population count/);
 await db.prepare('UPDATE generated_players SET entry_season=2 WHERE id=5').run();
 // Same-count replacement must also fail; count equality is not set equality.
 const admitted=(await db.prepare('SELECT payload_json FROM generated_players WHERE id=2').first<{payload_json:string}>())!.payload_json;
 await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.career_status','retired') WHERE id=2").run();
 await db.prepare("UPDATE generated_players SET payload_json=json_set(payload_json,'$.career_status','active') WHERE id=4").run();
 expect(await db.prepare("SELECT COUNT(*) n FROM generated_players WHERE entry_season<=1 AND json_extract(payload_json,'$.career_status')='active'").first()).toEqual({n:4});
 await expect(consume()).rejects.toThrow();
 // The existing 0061 proof fence may independently reject this replacement.
 await expect(db.prepare('UPDATE world_state SET day=56,revision=revision+1 WHERE id=1').run()).rejects.toThrow();
 expect(await readWorld(db)).toEqual(source);
 await db.prepare('UPDATE generated_players SET payload_json=? WHERE id=4').bind(outsider).run();
 await db.prepare('UPDATE generated_players SET payload_json=? WHERE id=2').bind(admitted).run();
 // Restoring the actual member payload invalidates its derived index; use
 // canonical reconciliation rather than rewriting the immutable proof/receipt.
 await reconcileIsolatedDailyPage(db,source,context);
 expect(await completeIsolatedDailyEvent(db,source,context)).toEqual(complete);
 await consume();
 const day56=await readWorld(db);
 expect(day56.day).toBe(56);
 expect(()=>nextDailyBoundary(day56)).toThrow();
 // Capture the entire progression store and actual signed terms before aging.
 const capture=async()=>Promise.all(['player_progression_state','player_progression_baselines','player_attribute_xp_state','player_progression_event_receipts','player_attribute_progression_history','progression_generation_pins','progression_daily_events','progression_daily_manifest','progression_daily_reconciliation_evidence','club_training_revisions','player_training_applied_sessions'].map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY 1,2').all()).results));
 const store=await capture();
 const privateBefore=await Promise.all([1,2,3,6].map(id=>readPrivateProgression(db,id,day56,context)));
 const historyBefore=await Promise.all([1,2,3,6].map(id=>readAttributeProgressionHistory(db,id)));
 const payloads=async()=> (await db.prepare('SELECT id,payload_json FROM generated_players ORDER BY id').all<{id:number;payload_json:string}>()).results.map(p=>({id:p.id,data:JSON.parse(p.payload_json)}));
 const before=await payloads();
 const terms=async()=> (await db.prepare('SELECT * FROM player_signed_contracts ORDER BY id').all<Record<string,unknown>>()).results;
 const termsBefore=await terms();
 const ledger=async()=>Promise.all(['economic_transactions','economic_entries','payroll_claims','payroll_allocations'].map(async table=>(await db.prepare('SELECT * FROM '+table+' ORDER BY 1,2').all()).results));
 const ledgerBefore=await ledger();
 // Fixture-only closure and a staged Season 2 snapshot. This exercises the
 // canonical SQL lifecycle trigger, not the authenticated approval writer.
 await db.prepare("UPDATE world_state SET phase='closed',revision=revision+1 WHERE id=1").run();
 const closed=await readWorld(db);
 expect(()=>nextDailyBoundary(closed)).toThrow();
 const transition=()=>[
  db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) SELECT 2,generation,participants_hash,rules_hash,snapshot_json,created_at FROM seasons WHERE season_number=1').bind(),
  db.prepare("UPDATE world_state SET season_number=2,day=0,phase='preparing',revision=revision+1 WHERE id=1 AND generation=? AND revision=? AND day=56 AND phase='closed'").bind(closed.generation,closed.revision)
 ];
 // Failure after the actual transition must roll back aging, closure, snapshot,
 // and all other writes. This is intentionally a disposable fixture.
 await expect(db.batch([...transition(),db.prepare('INSERT INTO world_state(id,generation) VALUES(2,?)').bind(closed.generation)])).rejects.toThrow();
 expect(await readWorld(db)).toEqual(closed);
 expect(await payloads()).toEqual(before);
 expect(await terms()).toEqual(termsBefore);
 expect(await capture()).toEqual(store);
 expect(await db.prepare('SELECT COUNT(*) n FROM seasons WHERE season_number=2').first()).toEqual({n:0});
 await db.batch(transition());
 const prepared=await readWorld(db);
 expect([prepared.seasonNumber,prepared.day,prepared.phase,prepared.revision]).toEqual([2,0,'preparing',closed.revision+1]);
 expect(nextDailyBoundary(prepared).target.day).toBe(1);
 expect(await payloads()).toEqual(before.map(p=>({id:p.id,data:[1,2,3,6].includes(p.id)?{...p.data,age:p.data.age+1,career_status:p.id===3?'retired':'active'}:p.data})));
 expect(await terms()).toEqual(termsBefore.map(term=>({...term,closed_tick:56,close_reason:term.player_id===3?'retirement':'expiry'})));
 expect(await db.prepare('SELECT end_tick FROM player_agent_mandates WHERE player_id=3').first()).toEqual({end_tick:56});
 expect(await ledger()).toEqual(ledgerBefore);
 expect(await capture()).toEqual(store);
 expect(await Promise.all([1,2,3,6].map(id=>readPrivateProgression(db,id,prepared,context)))).toEqual(privateBefore);
 expect(await Promise.all([1,2,3,6].map(id=>readAttributeProgressionHistory(db,id)))).toEqual(historyBefore);
 // Both retirement and expiry preserve previously committed receipt timestamps.
 for(const [i,id] of [1,2,3,6].entries())expect(await commitIsolatedDestinationMember(db,id,source,context,rules,training)).toEqual(receipts[i]);
 expect(await readPublicClubRoster(db,club)).toMatchObject({count:0});
 expect(await readPublicClubRoster(db,inactive)).toMatchObject({count:0});
 const retired=await readPublicPlayer(db,3);
 expect(retired.player.career_status).toBe('retired');expect(retired.player.age).toBe(38);
 expect(retired.player.attributes).toEqual(before.find(p=>p.id===3)!.data.attributes);
 for(const id of [1,2,3,6]){
  expect(await db.prepare('SELECT config_version,market_value_cc FROM player_market_values WHERE player_id=?').bind(id).first()).toEqual({config_version:null,market_value_cc:null});
 }
 await refreshMarketValueIndexBatch(db);
 expect(await db.prepare('SELECT config_version,market_value_cc FROM player_market_values WHERE player_id=3').first()).toEqual({config_version:await marketValueIndexVersion(),market_value_cc:retired.player.marketValueBaseCc});
 expect(await listPendingProgressionInitialization(db,prepared)).toEqual([5]);
 await expect(initializePrivateProgression(db,4,prepared,context,now*1000)).rejects.toThrow(/eligible/);
 // New entry only initializes at its actual introduction; no pre-entry XP or history.
 const entrant=await initializePrivateProgression(db,5,prepared,context,now*1000+1000);
 expect(entrant.baseline.season).toBe(2);expect(entrant.baseline.day).toBe(0);
 expect((await readAttributeProgressionHistory(db,5)).changes).toEqual([]);
 expect(await db.prepare('SELECT COUNT(*) n FROM player_progression_event_receipts').first()).toEqual({n:4});
 expect(await readWorld(db)).toEqual(prepared);
});
