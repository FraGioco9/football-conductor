/** R3 V2 REVIEW ONLY. Prepare, never execute, a Pending -> Frozen CAS.
 * The caller supplies canonical source/calculation; no official hook.
 * Requires the reviewed historical views and independent epoch/term lineage.
 * Final set-wise checks rely on immutable manifest rows and pinned facts;
 * native D1, complete receipt lifecycle and activation remain separate gates. */
import type {Database} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {readOrderedTrainingSnapshot} from '../../ordered-training-snapshot-reader.ts';
import {verifyOrderedManifestPage} from './ordered-manifest-append.ts';
import {beginDailyManifest,appendDailyManifestPage,completeDailyManifest,type NextDailyBoundary} from './daily-event-policy.ts';
type Source=Parameters<typeof verifyOrderedManifestPage>[1];
type Compute=Parameters<typeof verifyOrderedManifestPage>[2];
const bad=():never=>{throw Error('ordered_manifest_seal_unavailable')};
export async function prepareOrderedManifestSeal(db:Database,source:Source,next:NextDailyBoundary,compute:Compute){
 const s={boundary:{...source.boundary},baseScopeHash:source.baseScopeHash,activeClubs:[...source.activeClubs],training:source.training,generationPin:{...source.generationPin},guards:[...source.guards]};
 const b=s.boundary,g=s.generationPin;
 if(b.generation!==next.target.generation||b.season!==next.target.season||b.day!==next.target.day||b.sourceRevision!==next.source.revision||s.training!==next.training||!s.guards.length)return bad();
 const e=await readOrderedTrainingSnapshot(db,b,s.baseScopeHash),id=e.pin.eventId;
 if(id!==next.eventId)return bad();
 let p=await beginDailyManifest(next,e.scopeHash,e.expectedCount);
 // Recompute in bounded pages, requiring every exact persisted row. The
 // empty tail is checked too. Do not retain thousands of per-unit statements.
 for(;;){
  const page=await verifyOrderedManifestPage(db,s,compute,p.lastPlayerId,10);
  if(page.eventId!==id||page.scopeHash!==e.scopeHash||page.total!==e.expectedCount||page.count!==page.units.length)return bad();
  if(page.units.length)p=await appendDailyManifestPage(p,p.lastPlayerId,page.units);
  if(page.nextPlayerId!==p.lastPlayerId||(!page.count&&page.hasMore))return bad();
  if(!page.hasMore)break;
 }
 completeDailyManifest(p);
 const checks=['progression_stale_daily_scope','progression_stale_daily_payload','progression_stale_daily_scope_sequence','progression_stale_daily_xp','pc_f4_ordered_stale_contract_review','pc_f4_ordered_stale_episode_review','pc_f4_ordered_stale_config_review'];
 const statements=[...s.guards,...e.guards,
  abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Pending' AND manifest_root IS NULL AND scope_hash=? AND expected_count=? AND source_revision=?",[id,e.scopeHash,p.count,b.sourceRevision]),
  abortUnless(db,'SELECT 1 FROM progression_generation_pins WHERE generation=? AND ruleset_version=? AND draw_key_version=? AND key_check=? AND ruleset_hash=?',[b.generation,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash]),
  abortUnless(db,`SELECT 1 FROM progression_daily_events d WHERE d.event_id=? AND d.expected_count=(SELECT COUNT(*) FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active')
   AND d.expected_count=(SELECT COUNT(*) FROM progression_daily_manifest m WHERE m.event_id=d.event_id)
   AND NOT EXISTS(SELECT 1 FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active' AND NOT EXISTS(SELECT 1 FROM progression_daily_manifest m WHERE m.event_id=d.event_id AND m.player_id=p.id))`,[id]),
  abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_manifest m JOIN progression_daily_events d ON d.event_id=m.event_id
   LEFT JOIN generated_players p ON p.id=m.player_id LEFT JOIN player_progression_state h ON h.player_id=m.player_id LEFT JOIN player_progression_baselines a ON a.player_id=m.player_id
   WHERE m.event_id=? AND (p.id IS NULL OR h.player_id IS NULL OR a.player_id IS NULL OR p.entry_season>d.season OR p.world_generation IS NOT m.origin_generation
    OR h.ruleset_version IS NOT ? OR h.draw_key_version IS NOT ? OR h.key_check IS NOT ? OR h.ruleset_hash IS NOT ?
    OR m.training_club IS NOT CASE WHEN ?=1 AND m.club_key IN (SELECT value FROM json_each(?)) THEN m.club_key ELSE NULL END))`,[id,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash,s.training?1:0,JSON.stringify(s.activeClubs)]),
  ...checks.map(view=>abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ${view} WHERE event_id=?)`,[id])),
  db.prepare("UPDATE progression_daily_events SET phase='Frozen',manifest_root=? WHERE event_id=? AND phase='Pending'").bind(p.root,id),
  abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Frozen' AND manifest_root=? AND scope_hash=? AND expected_count=?",[id,p.root,e.scopeHash,p.count])];
 return {eventId:id,count:p.count,manifestRoot:p.root,statements};
}
