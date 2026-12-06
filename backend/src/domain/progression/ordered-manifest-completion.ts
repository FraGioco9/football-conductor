/** R3 V2 REVIEW ONLY. Ordered post-receipt barriers; no calendar hook.
 * Requires immutable manifest/receipts, historical lineage and stale routing. */
import type {Database} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {readOrderedFrozenScope,orderedExistingReceiptCoverage} from './ordered-manifest-processing.ts';
import {beginDailyManifest,appendDailyManifestPage,reconcileDailyManifestPage,proposeDailyCompletion,DAILY_MANIFEST_PAGE_SIZE,type NextDailyBoundary} from './daily-event-policy.ts';
type Source=Parameters<typeof readOrderedFrozenScope>[1];
type Evidence=Awaited<ReturnType<typeof readOrderedFrozenScope>>;
type ProofRow={player_id:number;request_hash:string;before_hash:string;after_hash:string;history_hash:string;derived_hash:string;change_count:number;training_freeze_hash:string|null;state_hash:string;observed_history_hash:string;observed_derived_hash:string;committed_at_ms:number};
const bad=():never=>{throw Error('ordered_completion_unavailable')};
function coverage(db:Database,a:Evidence){
 const {id,source:s}=a,g=s.generationPin;
 return [abortUnless(db,`SELECT 1 FROM progression_daily_events d WHERE d.event_id=?
 AND d.expected_count=(SELECT COUNT(*) FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active')
 AND d.expected_count=(SELECT COUNT(*) FROM progression_daily_manifest m WHERE m.event_id=d.event_id)
 AND d.expected_count=(SELECT COUNT(*) FROM player_progression_event_receipts r WHERE r.event_id=d.event_id)
 AND NOT EXISTS(SELECT 1 FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active' AND NOT EXISTS(SELECT 1 FROM progression_daily_manifest m WHERE m.event_id=d.event_id AND m.player_id=p.id))`,[id]),
 abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_manifest m LEFT JOIN generated_players p ON p.id=m.player_id LEFT JOIN player_progression_state h ON h.player_id=m.player_id LEFT JOIN player_progression_baselines b ON b.player_id=m.player_id WHERE m.event_id=? AND (p.id IS NULL OR p.world_generation IS NOT m.origin_generation OR p.entry_season IS NOT m.entry_season OR h.player_id IS NULL OR b.player_id IS NULL OR h.ruleset_version IS NOT ? OR h.draw_key_version IS NOT ? OR h.key_check IS NOT ? OR h.ruleset_hash IS NOT ? OR m.training_club IS NOT CASE WHEN ?=1 AND m.club_key IN (SELECT value FROM json_each(?)) THEN m.club_key ELSE NULL END))`,[id,g.rulesetVersion,g.keyVersion,g.keyCheck,g.rulesetHash,s.training?1:0,JSON.stringify(s.activeClubs)]),
 orderedExistingReceiptCoverage(db,id),
 ...['pc_f4_ordered_stale_contract_review','pc_f4_ordered_stale_episode_review','pc_f4_ordered_stale_config_review','progression_missing_daily_receipts'].map(v=>abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ${v} WHERE event_id=?)`,[id]))];
}
function observedCoverage(db:Database,id:string){
 return [abortUnless(db,'SELECT 1 FROM progression_daily_events d WHERE d.event_id=? AND d.expected_count=(SELECT COUNT(*) FROM progression_daily_reconciliation q WHERE q.event_id=d.event_id)',[id]),abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_reconciliation WHERE event_id=?)',[id])];
}
export async function prepareOrderedReconciliation(db:Database,source:Source,next:NextDailyBoundary){
 const a=await readOrderedFrozenScope(db,source,next),{id,h}=a;
 if(!['Processing','Reconciliation'].includes(h.phase))return bad();
 const statements=[...a.guards,...coverage(db,a),...(h.phase==='Processing'?[db.prepare("UPDATE progression_daily_events SET phase='Reconciliation' WHERE event_id=? AND phase='Processing' AND manifest_root=?").bind(id,h.manifest_root)]:[]),abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Reconciliation' AND manifest_root=?",[id,h.manifest_root])];
 return {eventId:id,count:h.expected_count,statements};
}
/** Roots from immutable manifest and latest verified observations. The final
 * transaction rechecks exact receipts and observed state. Superseding proofs
 * may repair derived index facts only, never alter the root-bearing fields. */
export async function prepareOrderedCompletion(db:Database,source:Source,next:NextDailyBoundary){
 const a=await readOrderedFrozenScope(db,source,next),{id,h}=a;
 if(!['Reconciliation','Completed'].includes(h.phase))return bad();
 let p=await beginDailyManifest(next,h.scope_hash,h.expected_count);
 const pages=[];
 for(;;){
  const {results}=await db.prepare(`SELECT m.player_id,m.request_hash,m.before_hash,m.after_hash,m.history_hash,m.derived_hash,m.change_count,m.training_freeze_hash,q.state_hash,q.history_hash AS observed_history_hash,q.derived_hash AS observed_derived_hash,q.committed_at_ms FROM progression_daily_manifest m JOIN progression_daily_reconciliation q ON q.event_id=m.event_id AND q.player_id=m.player_id WHERE m.event_id=? AND m.player_id>? ORDER BY m.player_id LIMIT ?`).bind(id,p.lastPlayerId,DAILY_MANIFEST_PAGE_SIZE).all<ProofRow>();
  if(!results.length)break;
  const units=results.map(m=>({playerId:m.player_id,requestHash:m.request_hash,beforeHash:m.before_hash,afterHash:m.after_hash,historyHash:m.history_hash,derivedHash:m.derived_hash,changeCount:m.change_count,trainingFreezeHash:m.training_freeze_hash}));
  const observed=results.map(m=>({playerId:m.player_id,stateHash:m.state_hash,historyHash:m.observed_history_hash,derivedHash:m.observed_derived_hash,receipt:{eventId:id,playerId:m.player_id,requestHash:m.request_hash,beforeHash:m.before_hash,afterHash:m.after_hash,changeCount:m.change_count,trainingFreezeHash:m.training_freeze_hash,committedAtMs:m.committed_at_ms}}));
  pages.push(await reconcileDailyManifestPage(id,p.lastPlayerId,units,observed));
  p=await appendDailyManifestPage(p,p.lastPlayerId,units);
 }
 const proof=await proposeDailyCompletion(p,pages);
 if(proof.manifestRoot!==h.manifest_root)return bad();
 const statements=[...a.guards,...coverage(db,a),...observedCoverage(db,id),...(h.phase==='Reconciliation'?[db.prepare("UPDATE progression_daily_events SET phase='Completed',receipt_root=?,completed_at_ms=CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER) WHERE event_id=? AND phase='Reconciliation' AND manifest_root=?").bind(proof.receiptRoot,id,proof.manifestRoot)]:[]),abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Completed' AND manifest_root=? AND receipt_root=? AND completed_at_ms>0",[id,proof.manifestRoot,proof.receiptRoot])];
 return {...proof,statements};
}
/** Recompute the completed proof independently; returned guards must execute
 * in the same batch BEFORE any dependent clock/fixture mutation. */
export async function prepareOrderedCompletionBarrier(db:Database,source:Source,next:NextDailyBoundary){
 const a=await readOrderedFrozenScope(db,source,next);
 if(a.h.phase!=='Completed')return bad();
 const p=await prepareOrderedCompletion(db,source,next);
 // No writes from a Completed proof; pin the initial Completed phase too.
 // Reject if a concurrently read proof does not match the initial manifest.
 if(p.manifestRoot!==a.h.manifest_root)return bad();
 return {...p,eventId:a.id,operationWatermark:a.operationWatermark,statements:[...a.guards,...p.statements]};
}

/** F4 supplies the order already pinned in the verified destination manifest.
 * Keep its completion guards and require the current operation tip to match. */
export async function prepareOrderedCompletedDailyCutoffPin(db:Database,source:Source,next:NextDailyBoundary){
 const completed=await prepareOrderedCompletionBarrier(db,source,next);
 const s=next.source;
 const latest=completed.operationWatermark;
 const sql=`SELECT 1 FROM world_state w WHERE w.id=1 AND w.generation=? AND w.revision=?
  AND w.season_number=? AND w.day=? AND w.phase=?
  AND (SELECT COUNT(*) FROM player_contract_clock_operations o WHERE o.generation=w.generation)=?
  AND (SELECT COALESCE(MAX(o.operation_order),0) FROM player_contract_clock_operations o WHERE o.generation=w.generation)=?
  AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation
   AND (d.phase<>'Completed' OR (d.season=w.season_number AND d.day=w.day+1 AND d.event_id<>?)))`;
 const args=[s.generation,s.revision,s.seasonNumber,s.day,s.phase,latest,latest,completed.eventId];
 if(!await db.prepare(sql).bind(...args).first())return bad();
 return {source:s,latestOrder:latest,destinationTick:(s.seasonNumber-1)*56+s.day,
  guards:[...completed.statements,abortUnless(db,sql,args)]};
}
