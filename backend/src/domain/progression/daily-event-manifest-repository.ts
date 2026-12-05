/** Private isolated durable prospective manifest. Not an XP authority.
 * No scheduler, clock mutation or public route. */
import type {Database} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import type {WorldV1} from '../../types.ts';
import {canonicalHash} from '../../catalogue-snapshot.ts';
import {readDailyAdmissionPage,readDailyAdmissionSource} from './daily-event-admission.ts';
import {prepareOrderedDailyManifestHeader} from './ordered-daily-manifest-header.ts';
import {prepareOrderedManifestProcessing,readOrderedFrozenScope} from './ordered-manifest-processing.ts';
import {prepareOrderedReconciliation,prepareOrderedCompletion,prepareOrderedCompletionBarrier} from './ordered-manifest-completion.ts';
import {beginDailyManifest,appendDailyManifestPage,completeDailyManifest,nextDailyBoundary,DAILY_MANIFEST_PAGE_SIZE,reconcileDailyManifestPage,proposeDailyCompletion} from './daily-event-policy.ts';
import {verifyIsolatedDestinationPage,reconcileIsolatedDestinationMember,reconcileOrderedIsolatedDestinationMember,prepareOrderedIsolatedDestinationSeal} from './natural-event-repository.ts';
import type {NaturalNumericalRules} from './natural-development.ts';
import type {TrainingNumericalRules} from './training-daily.ts';
import {requirePrivateProgressionContext,type ProgressionContext} from './private-progression-context.ts';
type Header={event_id:string;source_revision:number;scope_hash:string;expected_count:number;phase:string;manifest_root:string|null;receipt_root:string|null;completed_at_ms:number|null};
type Member={player_id:number;request_hash:string;before_hash:string;after_hash:string;history_hash:string;derived_hash:string;change_count:number;training_freeze_hash:string|null};
const check=(v:unknown,m:string)=>{if(!v)throw Error(m);};
const header=(db:Database,id:string)=>db.prepare('SELECT * FROM progression_daily_events WHERE event_id=?').bind(id).first<Header>();
/** Ordered-only REVIEW preparation. Returns the complete batch plan but
 * never executes it; the existing v1 open/seal/receipt paths remain unchanged.
 * Only isolated native F4 rehearsal may consume this after all dependent
 * historical member and phase guards are ready. */
export async function prepareOrderedIsolatedDailyManifestOpen(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await readDailyAdmissionSource(db,source,context);
 return prepareOrderedDailyManifestHeader(db,{
  boundary:{...a.boundary.target,sourceRevision:a.world.revision},
  baseScopeHash:a.scopeHash,snapshot:a.stored,
  generationPin:{rulesetVersion:a.bound.rules.version,keyVersion:a.bound.keyVersion,keyCheck:a.bound.keyCheck,rulesetHash:a.bound.rulesetHash},
  guards:a.guards
 });
}
/** REVIEW ONLY: ordered Pending -> Frozen plan. Caller must execute the
 * returned batch atomically in the disposable rehearsal. No live activation. */
export async function prepareOrderedIsolatedDailyManifestSeal(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 return prepareOrderedIsolatedDestinationSeal(db,source,context,rules,training);
}
/** REVIEW ONLY: Frozen retry / Frozen -> Processing plan. No XP grant or
 * official hook; caller executes the complete plan on the disposable DB. */
export async function prepareOrderedIsolatedDailyProcessing(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await readDailyAdmissionSource(db,source,context),next=a.boundary;
 return prepareOrderedManifestProcessing(db,{
  boundary:{...next.target,sourceRevision:a.world.revision},baseScopeHash:a.scopeHash,activeClubs:[...a.active],training:next.training,
  generationPin:{rulesetVersion:a.bound.rules.version,keyVersion:a.bound.keyVersion,keyCheck:a.bound.keyCheck,rulesetHash:a.bound.rulesetHash},guards:a.guards
 },next);
}
export async function openIsolatedDailyManifest(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await readDailyAdmissionPage(db,source,context,0,1),b=requirePrivateProgressionContext(context),id=a.boundary.eventId;
 const prior=await header(db,id);
 if(!prior){
  const s=await db.prepare('SELECT generation,participants_hash,rules_hash,snapshot_json FROM seasons WHERE season_number=?').bind(source.seasonNumber).first<{generation:string;participants_hash:string;rules_hash:string;snapshot_json:string}>();
  if(!s||s.generation!==source.generation||await canonicalHash(JSON.parse(s.snapshot_json))!==a.snapshotHash)throw Error('daily source snapshot changed');
  const snapshot=JSON.parse(s.snapshot_json);
  check(snapshot.participantsHash===s.participants_hash&&snapshot.rulesHash===s.rules_hash,'daily source hashes changed');
  await db.batch([
   db.prepare('INSERT OR IGNORE INTO progression_generation_pins(generation,ruleset_version,draw_key_version,key_check,ruleset_hash) VALUES(?,?,?,?,?)').bind(source.generation,b.rules.version,b.keyVersion,b.keyCheck,b.rulesetHash),
   abortUnless(db,'SELECT 1 FROM progression_generation_pins WHERE generation=? AND ruleset_version=? AND draw_key_version=? AND key_check=? AND ruleset_hash=?',[source.generation,b.rules.version,b.keyVersion,b.keyCheck,b.rulesetHash]),
   db.prepare('INSERT INTO progression_daily_events(event_id,generation,season,day,source_revision,scope_hash,expected_count,source_snapshot_json,source_participants_hash,source_rules_hash) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,source.generation,a.boundary.target.season,a.boundary.target.day,source.revision,a.scopeHash,a.total,s.snapshot_json,s.participants_hash,s.rules_hash)
  ]);
 }
 const stored=await header(db,id);
 check(stored&&stored.source_revision===source.revision&&stored.scope_hash===a.scopeHash&&stored.expected_count===a.total,'conflicting daily manifest header');
 return {eventId:id,expectedCount:a.total};
}
/** Recompute the root from actual immutable rows in bounded keyset pages.
 * SQL independently checks membership, XP, payload, contract and config
 * revision at the final CAS. No caller-provided digest can certify coverage. */
export async function sealIsolatedDailyManifest(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 const boundary=nextDailyBoundary(source),id=boundary.eventId,a=await readDailyAdmissionPage(db,source,context,0,1),h=await header(db,id);
 if(!h||h.source_revision!==source.revision||h.scope_hash!==a.scopeHash||h.expected_count!==a.total||!['Pending','Frozen'].includes(h.phase))throw Error('invalid daily manifest header');
 let p=await beginDailyManifest(boundary,h.scope_hash,h.expected_count);
 for(;;){
  const {results}=await db.prepare('SELECT player_id,request_hash,before_hash,after_hash,history_hash,derived_hash,change_count,training_freeze_hash FROM progression_daily_manifest WHERE event_id=? AND player_id>? ORDER BY player_id LIMIT ?').bind(id,p.lastPlayerId,DAILY_MANIFEST_PAGE_SIZE).all<Member>();
  if(!results.length)break;
  p=await appendDailyManifestPage(p,p.lastPlayerId,results.map(m=>({playerId:m.player_id,requestHash:m.request_hash,beforeHash:m.before_hash,afterHash:m.after_hash,historyHash:m.history_hash,derivedHash:m.derived_hash,changeCount:m.change_count,trainingFreezeHash:m.training_freeze_hash})));
 }
 completeDailyManifest(p);
 if(h.phase==='Pending'){
  let last=0,count=0;
  for(;;){
   const page=await verifyIsolatedDestinationPage(db,source,context,rules,training,last);
   count+=page.count;last=page.nextPlayerId;
   if(!page.hasMore)break;
  }
  check(count===p.count,'invalid freeze coverage');
 }
 await db.batch([
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_scope WHERE event_id=?)',[id]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_payload WHERE event_id=?)',[id]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_scope_sequence WHERE event_id=?)',[id]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_xp WHERE event_id=?)',[id]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_contract WHERE event_id=?)',[id]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_episode WHERE event_id=?)',[id]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_config WHERE event_id=?)',[id]),
  ...(h.phase==='Pending'?[db.prepare("UPDATE progression_daily_events SET phase='Frozen',manifest_root=? WHERE event_id=? AND phase='Pending'").bind(p.root,id)]:[]),
  abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Frozen' AND manifest_root=? AND expected_count=?",[id,p.root,p.count])
 ]);
 return {eventId:id,count:p.count,manifestRoot:p.root};
}

/** Freeze verifies every candidate before the cutoff. Processing checks
 * the sealed rows without rereading later Coach choices. No calendar hook. */
export async function beginIsolatedDailyProcessing(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 const id=nextDailyBoundary(source).eventId,h=await header(db,id);
 if(!h||h.source_revision!==source.revision)throw Error('invalid daily processing source');
 if(h.phase==='Processing'){
  const a=await readDailyAdmissionPage(db,source,context,0,1);
  check(a.scopeHash===h.scope_hash&&a.total===h.expected_count,'conflicting daily processing retry');
  return {eventId:id,manifestRoot:h.manifest_root,count:h.expected_count};
 }
 const sealed=await sealIsolatedDailyManifest(db,source,context,rules,training);
 await db.batch([
  db.prepare("UPDATE progression_daily_events SET phase='Processing' WHERE event_id=? AND phase='Frozen' AND manifest_root=?").bind(id,sealed.manifestRoot),
  abortUnless(db,"SELECT 1 FROM progression_daily_events WHERE event_id=? AND phase='Processing' AND manifest_root=?",[id,sealed.manifestRoot])
 ]);
 return sealed;
}

/** All units need a matching immutable receipt before reconciliation begins. */
/** REVIEW ONLY: canonical ordered source for post-grant phases. */
async function orderedPostReceiptSource(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await readDailyAdmissionSource(db,source,context);
 return {next:a.boundary,orderedSource:{boundary:{...a.boundary.target,sourceRevision:a.world.revision},baseScopeHash:a.scopeHash,activeClubs:[...a.active],training:a.boundary.training,generationPin:{rulesetVersion:a.bound.rules.version,keyVersion:a.bound.keyVersion,keyCheck:a.bound.keyCheck,rulesetHash:a.bound.rulesetHash},guards:a.guards}};
}
export async function prepareOrderedIsolatedDailyReconciliation(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await orderedPostReceiptSource(db,source,context);
 return prepareOrderedReconciliation(db,a.orderedSource,a.next);
}
export async function reconcileOrderedIsolatedDailyPage(db:Database,source:WorldV1,context:ProgressionContext,afterPlayerId=0,limit=DAILY_MANIFEST_PAGE_SIZE){
 check(Number.isSafeInteger(afterPlayerId)&&afterPlayerId>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=DAILY_MANIFEST_PAGE_SIZE,'invalid reconciliation page');
 const a=await orderedPostReceiptSource(db,source,context),f=await readOrderedFrozenScope(db,a.orderedSource,a.next);
 check(['Reconciliation','Completed'].includes(f.h.phase),'ordered reconciliation unavailable');
 const {results}=await db.prepare('SELECT player_id FROM progression_daily_manifest WHERE event_id=? AND player_id>? ORDER BY player_id LIMIT ?').bind(f.id,afterPlayerId,limit).all<{player_id:number}>();
 await db.batch(f.guards);
 for(const m of results)await reconcileOrderedIsolatedDestinationMember(db,m.player_id,source,context);
 return {count:results.length,nextPlayerId:results.at(-1)?.player_id??afterPlayerId};
}
export async function prepareOrderedIsolatedDailyCompletion(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await orderedPostReceiptSource(db,source,context);
 return prepareOrderedCompletion(db,a.orderedSource,a.next);
}
export async function prepareOrderedIsolatedDailyCompletionBarrier(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await orderedPostReceiptSource(db,source,context);
 return prepareOrderedCompletionBarrier(db,a.orderedSource,a.next);
}
export async function beginIsolatedDailyReconciliation(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await readDailyAdmissionPage(db,source,context,0,1),id=a.boundary.eventId,h=await header(db,id);
 if(!h||h.scope_hash!==a.scopeHash||h.source_revision!==source.revision||h.expected_count!==a.total||!['Processing','Reconciliation'].includes(h.phase))throw Error('invalid reconciliation source');
 await db.batch([
  ...(h.phase==='Processing'?[db.prepare("UPDATE progression_daily_events SET phase='Reconciliation' WHERE event_id=? AND phase='Processing'").bind(id)]:[]),
  abortUnless(db,"SELECT 1 FROM progression_daily_events d WHERE d.event_id=? AND d.phase='Reconciliation' AND NOT EXISTS(SELECT 1 FROM progression_missing_daily_receipts x WHERE x.event_id=d.event_id)",[id])
 ]);
 return {eventId:id,count:h.expected_count};
}
type ProofRow=Member&{state_hash:string;observed_history_hash:string;observed_derived_hash:string;committed_at_ms:number};
/** One bounded page of actual reconciliation, resumable from the member IDs. */
export async function reconcileIsolatedDailyPage(db:Database,source:WorldV1,context:ProgressionContext,afterPlayerId=0,limit=DAILY_MANIFEST_PAGE_SIZE){
 check(Number.isSafeInteger(afterPlayerId)&&afterPlayerId>=0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=DAILY_MANIFEST_PAGE_SIZE,'invalid reconciliation page');
 const id=nextDailyBoundary(source).eventId,h=await header(db,id);
 if(!h||!['Reconciliation','Completed'].includes(h.phase)||h.source_revision!==source.revision)throw Error('daily reconciliation unavailable');
 const {results}=await db.prepare('SELECT player_id FROM progression_daily_manifest WHERE event_id=? AND player_id>? ORDER BY player_id LIMIT ?').bind(id,afterPlayerId,limit).all<{player_id:number}>();
 for(const m of results)await reconcileIsolatedDestinationMember(db,m.player_id,source,context);
 return {count:results.length,nextPlayerId:results.at(-1)?.player_id??afterPlayerId};
}
/** Recompute both roots from immutable persisted coverage. No caller-supplied
 * hashes can authorize completion. No official consumer is wired to this. */
export async function completeIsolatedDailyEvent(db:Database,source:WorldV1,context:ProgressionContext){
 const a=await readDailyAdmissionPage(db,source,context,0,1),id=a.boundary.eventId,h=await header(db,id);
 if(!h||h.scope_hash!==a.scopeHash||h.expected_count!==a.total||h.source_revision!==source.revision||!['Reconciliation','Completed'].includes(h.phase))throw Error('invalid completion source');
 let p=await beginDailyManifest(a.boundary,h.scope_hash,h.expected_count);
 const pages=[];
 for(;;){
  const {results}=await db.prepare(`SELECT m.player_id,m.request_hash,m.before_hash,m.after_hash,m.history_hash,m.derived_hash,m.change_count,m.training_freeze_hash,
 q.state_hash,q.history_hash AS observed_history_hash,q.derived_hash AS observed_derived_hash,q.committed_at_ms
 FROM progression_daily_manifest m JOIN progression_daily_reconciliation q ON q.event_id=m.event_id AND q.player_id=m.player_id
 WHERE m.event_id=? AND m.player_id>? ORDER BY m.player_id LIMIT ?`).bind(id,p.lastPlayerId,DAILY_MANIFEST_PAGE_SIZE).all<ProofRow>();
  if(!results.length)break;
  const units=results.map(m=>({playerId:m.player_id,requestHash:m.request_hash,beforeHash:m.before_hash,afterHash:m.after_hash,historyHash:m.history_hash,derivedHash:m.derived_hash,changeCount:m.change_count,trainingFreezeHash:m.training_freeze_hash}));
  const observed=results.map(m=>({playerId:m.player_id,stateHash:m.state_hash,historyHash:m.observed_history_hash,derivedHash:m.observed_derived_hash,receipt:{eventId:id,playerId:m.player_id,requestHash:m.request_hash,beforeHash:m.before_hash,afterHash:m.after_hash,changeCount:m.change_count,trainingFreezeHash:m.training_freeze_hash,committedAtMs:m.committed_at_ms}}));
  pages.push(await reconcileDailyManifestPage(id,p.lastPlayerId,units,observed));
  p=await appendDailyManifestPage(p,p.lastPlayerId,units);
 }
 const proof=await proposeDailyCompletion(p,pages);
 check(proof.manifestRoot===h.manifest_root,'completion manifest mismatch');
 await db.batch([
  ...(h.phase==='Reconciliation'?[db.prepare("UPDATE progression_daily_events SET phase='Completed',receipt_root=?,completed_at_ms=CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER) WHERE event_id=? AND phase='Reconciliation' AND manifest_root=?").bind(proof.receiptRoot,id,proof.manifestRoot)]:[]),
  isolatedDailyCompletionGuard(db,source,proof.manifestRoot,proof.receiptRoot)
 ]);
 const stored=await header(db,id);
 return {...proof,completedAtMs:stored!.completed_at_ms};
}
/** Internal isolated dependent consumer fence; must be included in the SAME
 * mutation batch as any future dependent consumer. Not an official hook. */
export function isolatedDailyCompletionGuard(db:Database,source:WorldV1,manifestRoot:string,receiptRoot:string){
 const id=nextDailyBoundary(source).eventId;
 return abortUnless(db,`SELECT 1 FROM progression_daily_events d JOIN world_state w ON w.id=1
 WHERE d.event_id=? AND d.phase='Completed' AND d.manifest_root=? AND d.receipt_root=?
 AND w.generation=d.generation AND w.revision=d.source_revision AND w.season_number=d.season AND w.day+1=d.day
 AND d.source_revision=? AND w.phase=?
 AND d.expected_count=(SELECT COUNT(*) FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active')
 AND NOT EXISTS(SELECT 1 FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active'
 AND NOT EXISTS(SELECT 1 FROM progression_daily_manifest m WHERE m.event_id=d.event_id AND m.player_id=p.id))
 AND d.expected_count=(SELECT COUNT(*) FROM progression_daily_reconciliation q WHERE q.event_id=d.event_id)
 AND d.expected_count=(SELECT COUNT(*) FROM player_progression_event_receipts r WHERE r.event_id=d.event_id)
 AND NOT EXISTS(SELECT 1 FROM progression_stale_daily_scope s WHERE s.event_id=d.event_id)
 AND NOT EXISTS(SELECT 1 FROM progression_missing_daily_receipts x WHERE x.event_id=d.event_id)
 AND NOT EXISTS(SELECT 1 FROM progression_stale_daily_reconciliation x WHERE x.event_id=d.event_id)`,[id,manifestRoot,receiptRoot,source.revision,source.phase]);
}
