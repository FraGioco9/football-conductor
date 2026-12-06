/** R3 V2 REVIEW ONLY. Frozen evidence and phase transition; no XP writer.
 * Requires canonical source, immutable facts/manifest and reviewed stale routing.
 * No production hook, activation or independent epoch/lineage certification. */
import type {Database} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {readOrderedTrainingSnapshot} from '../../ordered-training-snapshot-reader.ts';
import {beginDailyManifest,appendDailyManifestPage,completeDailyManifest,DAILY_MANIFEST_PAGE_SIZE,type NextDailyBoundary} from './daily-event-policy.ts';
import type {prepareOrderedManifestSeal} from './ordered-manifest-seal.ts';
type Source=Parameters<typeof prepareOrderedManifestSeal>[1];
type Header={phase:string;manifest_root:string;scope_hash:string;expected_count:number};
type Member={player_id:number;request_hash:string;before_hash:string;after_hash:string;history_hash:string;derived_hash:string;change_count:number;training_freeze_hash:string|null};
const bad=():never=>{throw Error('ordered_frozen_manifest_unavailable')};
const hex=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const historical=['pc_f4_ordered_stale_contract_review','pc_f4_ordered_stale_episode_review','pc_f4_ordered_stale_config_review'];
const beforeGrant=['progression_stale_daily_payload','progression_stale_daily_scope_sequence','progression_stale_daily_xp'];
// The immutable receipt binds the request digest. In addition, compare the
// stored core version to its private pin and require a canonical numerical
// hash. The actual writer checks that hash against the supplied numerical rules.
const receiptMatch=`r.event_id IS m.event_id AND r.player_id IS m.player_id AND r.event_sequence IS m.prior_sequence+1 AND r.request_hash IS m.request_hash AND r.before_hash IS m.before_hash AND r.after_hash IS m.after_hash AND r.change_count IS m.change_count AND r.world_generation IS d.generation AND r.world_revision IS d.source_revision AND r.season IS d.season AND r.day IS d.day AND r.ruleset_version IS h.ruleset_version AND r.natural_rules_hash IS NOT NULL AND length(r.natural_rules_hash)=64 AND r.natural_rules_hash NOT GLOB '*[^0-9a-f]*'`;
/** Reject extra or conflicting receipts even on a partially processed retry.
 * Missing receipts are permitted only until the reconciliation coverage gate. */
export function orderedExistingReceiptCoverage(db:Database,id:string){
 return abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_progression_event_receipts r
 JOIN progression_daily_events d ON d.event_id=r.event_id
 LEFT JOIN progression_daily_manifest m ON m.event_id=r.event_id AND m.player_id=r.player_id
 LEFT JOIN player_progression_state h ON h.player_id=r.player_id
 WHERE r.event_id=? AND (m.player_id IS NULL OR h.player_id IS NULL OR NOT (${receiptMatch})))`,[id]);
}
/** Pinned scope is valid after XP changes. Never reconstruct a roster from
 * current attributes once Frozen. No caller-provided digest grants authority. */
export async function readOrderedFrozenScope(db:Database,source:Source,next:NextDailyBoundary){
 const s={boundary:{...source.boundary},baseScopeHash:source.baseScopeHash,activeClubs:[...source.activeClubs],training:source.training,generationPin:{...source.generationPin},guards:[...source.guards]};
 const b=s.boundary,g=s.generationPin;
 if(b.generation!==next.target.generation||b.season!==next.target.season||b.day!==next.target.day||b.sourceRevision!==next.source.revision||s.training!==next.training||!s.guards.length||new Set(s.activeClubs).size!==256||s.activeClubs.length!==256)return bad();
 const e=await readOrderedTrainingSnapshot(db,b,s.baseScopeHash),id=e.pin.eventId;
 const h=await db.prepare('SELECT phase,manifest_root,scope_hash,expected_count FROM progression_daily_events WHERE event_id=?').bind(id).first<Header>();
 if(id!==next.eventId||!h||!['Frozen','Processing','Reconciliation','Completed'].includes(h.phase)||!hex(h.manifest_root)||h.scope_hash!==e.scopeHash||h.expected_count!==e.expectedCount)return bad();
 const guards=[...s.guards,...e.guards,
  abortUnless(db,'SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase=? AND manifest_root=? AND scope_hash=? AND expected_count=? AND source_revision=?',[id,h.phase,h.manifest_root,e.scopeHash,e.expectedCount,b.sourceRevision]),
  abortUnless(db,'SELECT 1 FROM progression_generation_pins WHERE generation=? AND ruleset_version=? AND draw_key_version=? AND key_check=? AND ruleset_hash=?',[b.generation,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_scope WHERE event_id=?)',[id])];
 return {id,h,guards,source:s,operationWatermark:e.pin.operationWatermark};
}
/** Frozen retry and Frozen -> Processing. Reconstruct root from stored
 * immutable rows, not from a new Training cutoff or current XP. After any
 * receipt, only historical eligibility and population checks remain valid. */
export async function prepareOrderedManifestProcessing(db:Database,source:Source,next:NextDailyBoundary){
 const a=await readOrderedFrozenScope(db,source,next),{id,h}=a;
 if(!['Frozen','Processing'].includes(h.phase))return bad();
 let p=await beginDailyManifest(next,h.scope_hash,h.expected_count);
 for(;;){
  const {results}=await db.prepare('SELECT player_id,request_hash,before_hash,after_hash,history_hash,derived_hash,change_count,training_freeze_hash FROM progression_daily_manifest WHERE event_id=? AND player_id>? ORDER BY player_id LIMIT ?').bind(id,p.lastPlayerId,DAILY_MANIFEST_PAGE_SIZE).all<Member>();
  if(!results.length)break;
  p=await appendDailyManifestPage(p,p.lastPlayerId,results.map(m=>({playerId:m.player_id,requestHash:m.request_hash,beforeHash:m.before_hash,afterHash:m.after_hash,historyHash:m.history_hash,derivedHash:m.derived_hash,changeCount:m.change_count,trainingFreezeHash:m.training_freeze_hash})));
 }
 completeDailyManifest(p);if(p.root!==h.manifest_root)return bad();
 const s=a.source,g=s.generationPin;
 const statements=[...a.guards,
  abortUnless(db,`SELECT 1 FROM progression_daily_events d WHERE d.event_id=? AND d.expected_count=(SELECT COUNT(*) FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active')
   AND d.expected_count=(SELECT COUNT(*) FROM progression_daily_manifest m WHERE m.event_id=d.event_id)
   AND NOT EXISTS(SELECT 1 FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active' AND NOT EXISTS(SELECT 1 FROM progression_daily_manifest m WHERE m.event_id=d.event_id AND m.player_id=p.id))`,[id]),
  abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_manifest m LEFT JOIN generated_players p ON p.id=m.player_id LEFT JOIN player_progression_state h ON h.player_id=m.player_id LEFT JOIN player_progression_baselines b ON b.player_id=m.player_id WHERE m.event_id=? AND (p.id IS NULL OR p.world_generation IS NOT m.origin_generation OR p.entry_season IS NOT m.entry_season OR h.player_id IS NULL OR b.player_id IS NULL OR h.ruleset_version IS NOT ? OR h.draw_key_version IS NOT ? OR h.key_check IS NOT ? OR h.ruleset_hash IS NOT ? OR m.training_club IS NOT CASE WHEN ?=1 AND m.club_key IN (SELECT value FROM json_each(?)) THEN m.club_key ELSE NULL END))`,[id,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash,s.training?1:0,JSON.stringify(s.activeClubs)]),
  ...historical.map(v=>abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ${v} WHERE event_id=?)`,[id])),
  orderedExistingReceiptCoverage(db,id),
  ...(h.phase==='Frozen'?[...beforeGrant.map(v=>abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ${v} WHERE event_id=?)`,[id])),
   abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_progression_event_receipts WHERE event_id=?)',[id]),
   db.prepare("UPDATE progression_daily_events SET phase='Processing' WHERE event_id=? AND phase='Frozen' AND manifest_root=?").bind(id,p.root)]:[]),
  abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Processing' AND manifest_root=? AND scope_hash=? AND expected_count=?",[id,p.root,h.scope_hash,p.count])];
 return {eventId:id,manifestRoot:p.root,count:p.count,statements};
}
/** Same-batch guards for the existing receipt writer. Replay is receipt-first:
 * do not compare a committed member with its pre-grant payload or XP. */
export function orderedReceiptGuards(db:Database,a:Awaited<ReturnType<typeof readOrderedFrozenScope>>,playerId:number,requestHash:string){
 const {id,h,source:s}=a,g=s.generationPin;
 if(!['Processing','Reconciliation','Completed'].includes(h.phase)||!Number.isSafeInteger(playerId)||playerId<1||!hex(requestHash))return bad();
 return [...a.guards,
  abortUnless(db,`SELECT 1 FROM progression_daily_manifest m JOIN progression_daily_events d ON d.event_id=m.event_id JOIN generated_players p ON p.id=m.player_id JOIN player_progression_state h ON h.player_id=p.id JOIN player_progression_baselines b ON b.player_id=p.id
   WHERE m.event_id=? AND m.player_id=? AND m.request_hash=? AND p.world_generation=m.origin_generation AND p.entry_season=m.entry_season AND json_extract(p.payload_json,'$.career_status')='active'
   AND h.ruleset_version=? AND h.draw_key_version=? AND h.key_check=? AND h.ruleset_hash=?
   AND m.training_club IS CASE WHEN ?=1 AND m.club_key IN (SELECT value FROM json_each(?)) THEN m.club_key ELSE NULL END
   AND NOT EXISTS(SELECT 1 FROM player_progression_event_receipts r WHERE r.event_id=m.event_id AND r.player_id=m.player_id AND NOT (${receiptMatch}))
   AND (d.phase='Processing' OR EXISTS(SELECT 1 FROM player_progression_event_receipts r WHERE ${receiptMatch}))`,[id,playerId,requestHash,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash,s.training?1:0,JSON.stringify(s.activeClubs)]),
  ...historical.map(v=>abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ${v} WHERE event_id=? AND player_id=?)`,[id,playerId]))];
}
