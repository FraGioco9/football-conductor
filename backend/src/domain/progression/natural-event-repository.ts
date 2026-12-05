/** Isolated F2 per-player atomic persistence; deliberately NO HTTP or calendar hook.
 * F4 must establish frozen event manifest/admission and world-wide barrier before
 * production use. F3 must combine Natural + Training into the same daily receipt. */
import type {Database,Statement} from '../../database.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {marketValueIndexVersion,marketValueIndexUpdate,marketValueIndexWrite} from '../../player-market-value-index.ts';
import type {InternalFootballer} from '../../footballer-public-projection.ts';
import {PROGRESSION_ATTRIBUTES,type PrivateProgression} from './attribute-xp.ts';
import {requirePrivateProgressionContext,progressionDigest,type ProgressionContext} from './private-progression-context.ts';
import {readPrivateProgressionSnapshot} from './private-progression-repository.ts';
import {affectedWorldUpdates,dailyProgressionEventId,naturalNumericalRulesHash,prepareNaturalDevelopment,verifiedIntroductionBaseline,type DailyBoundary,type NaturalNumericalRules,type NaturalPlayer} from './natural-development.ts';
import {validateProgressionAttributes} from './position-allocation.ts';
import {prepareJointDailyDevelopment,type TrainingNumericalRules} from './training-daily.ts';
import {readFrozenTrainingInput,prepareDestinationTrainingInput,prepareDestinationTrainingClub,destinationTrainingMember} from './training-configuration-repository.ts';
import {prepareNaturalOnlyEligibilityGuards} from './training-authority.ts';
import {NEXT_MATCH_PLAYER_CONTRACTS_SQL} from '../../effective-player-contracts.mjs';
import {readDailyAdmissionPage,readDailyAdmissionEvidence,readDailyAdmissionSource} from './daily-event-admission.ts';
import {classifyDailyUnit,nextDailyBoundary,type ObservedUnit,type FrozenDailyUnit} from './daily-event-policy.ts';
import {appendOrderedManifestPage,verifyOrderedManifestPage} from './ordered-manifest-append.ts';
import {prepareOrderedManifestSeal} from './ordered-manifest-seal.ts';
import {readOrderedFrozenScope,orderedReceiptGuards} from './ordered-manifest-processing.ts';
import type {WorldV1} from '../../types.ts';
import type {StoredProgression} from './private-progression-repository.ts';
import type {FrozenTrainingInput} from './training-daily.ts';
type Boundary=DailyBoundary&Readonly<{revision:number}>;
type Attributes=Readonly<Record<string,number>>;
type ReceiptRow={event_id:string;event_sequence:number;world_generation:string;world_revision:number;season:number;day:number;request_hash:string;before_hash:string;after_hash:string;committed_at_ms:number;change_count:number};
type BaselineRow={attributes_json:string};
type DestinationMember={event_id:string;player_id:number;frozen_payload_json:string;frozen_xp_json:string;origin_generation:string;entry_season:number;prior_sequence:number;training_revision:number|null;training_config_json:string|null;contract_id:number|null;club_key:string|null;training_club:string|null;affiliation_episode:string|null;training_input_json:string|null;training_freeze_hash:string|null;request_hash:string;before_hash:string;after_hash:string;history_hash:string;derived_hash:string;change_count:number;scope_hash:string;phase:string;source_revision:number};
type DestinationCommit={source:WorldV1;member:DestinationMember;training:TrainingNumericalRules;orderedGuards?:Statement[]};
const destinationMember=(db:Database,eventId:string,playerId:number)=>db.prepare('SELECT m.*,d.scope_hash,d.phase,d.source_revision FROM progression_daily_manifest m JOIN progression_daily_events d ON d.event_id=m.event_id WHERE m.event_id=? AND m.player_id=?').bind(eventId,playerId).first<DestinationMember>();
async function destinationRequestHash(eventId:string,revision:number,playerId:number,scopeHash:string,payloadHash:string,contractId:number|null,rulesetHash:string,naturalHash:string,trainingHash:string|null,inputJson:string|null,training:TrainingNumericalRules,beforeHash:string,afterHash:string,historyHash:string,derivedHash:string){
 return progressionDigest(['fa-destination-candidate-v2',eventId,revision,playerId,scopeHash,payloadHash,contractId,rulesetHash,naturalHash,trainingHash?[trainingHash,inputJson,training.version,training.mode,training.baseDailyUnits]:null,beforeHash,afterHash,historyHash,derivedHash]);
}
type CanonicalPlayer=InternalFootballer&{age:number;career_status:string;attributes:Record<string,number>;development_aptitude:number;secondary_positions:string[]};
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const whole=(n:number,min=0)=>Number.isSafeInteger(n)&&n>=min;
function xpRows(state:PrivateProgression){
 return PROGRESSION_ATTRIBUTES.flatMap(attribute=>{
  const x=state.byAttribute[attribute];
  return x?[{attribute,residual:x.residualUnits,threshold:x.thresholdUnits,sequence:x.sequence}]:[];
 });
}
async function stateHash(attributes:Attributes,state:PrivateProgression){
 return progressionDigest(['fa-progression-state-v1',state.identity.originGeneration,state.identity.playerId,state.rulesetVersion,PROGRESSION_ATTRIBUTES.map(a=>[a,attributes[a]]),xpRows(state)]);
}
function exactXpGuard(db:Database,playerId:number,state:PrivateProgression):Statement{
 const rows=xpRows(state);
 return abortUnless(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM player_attribute_xp_state WHERE player_id=?)=?
 AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN player_attribute_xp_state a
 ON a.player_id=? AND a.attribute_id=json_extract(j.value,'$.attribute')
 WHERE a.attribute_id IS NULL OR a.residual_units<>json_extract(j.value,'$.residual')
 OR a.threshold_units<>json_extract(j.value,'$.threshold') OR a.threshold_sequence<>json_extract(j.value,'$.sequence'))`,[playerId,rows.length,JSON.stringify(rows),playerId]);
}
const receipt=(db:Database,id:number,event:string)=>db.prepare('SELECT * FROM player_progression_event_receipts WHERE player_id=? AND event_id=?').bind(id,event).first<ReceiptRow>();
function result(r:ReceiptRow){
 return {eventId:r.event_id,season:r.season,day:r.day,committedAtMs:r.committed_at_ms,changeCount:r.change_count};
}
/** Receipt-first replay; a different key/ruleset/revision cannot reuse the ID.
 * No public API exposes the request or state fingerprints. */
export async function commitIsolatedNaturalEvent(db:Database,playerId:number,boundary:Boundary,context:ProgressionContext,rules:NaturalNumericalRules){
 return commitDailyEvent(db,playerId,boundary,context,rules);
}
/** Joint eligible session uses the exact same atomic writer as Natural-only.
 * No public API or independent Training grant. F4 owns official admission. */
export async function commitIsolatedJointEvent(db:Database,playerId:number,boundary:Boundary,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules,clubKey:string){
 const freeze=await readFrozenTrainingInput(db,clubKey,playerId,boundary);
 return commitDailyEvent(db,playerId,boundary,context,rules,{freeze,training});
}
type Joint={freeze:Awaited<ReturnType<typeof readFrozenTrainingInput>>;training:TrainingNumericalRules};
/** One planner shared by the existing isolated writer and the prospective
 * destination-day path. No second application of thresholds. */
async function prepareDailyPlan(player:NaturalPlayer,stored:StoredProgression,boundary:Boundary,context:ProgressionContext,rules:NaturalNumericalRules,joint?:{input:FrozenTrainingInput;training:TrainingNumericalRules}){
 return joint?prepareJointDailyDevelopment(player,stored,boundary,context,rules,joint.training,joint.input):prepareNaturalDevelopment(player,stored,boundary,context,rules);
}
function naturalPlayer(playerId:number,payload:CanonicalPlayer):NaturalPlayer{
 return {playerId,age:payload.age,careerStatus:payload.career_status,primaryPosition:payload.primary_position,secondaryPositions:payload.secondary_positions,attributes:payload.attributes,developmentAptitude:payload.development_aptitude};
}
/** Private, read-only destination plan. Derives eligibility from canonical
 * next-day admission; caller cannot choose Natural-only or a training mode.
 * Candidate hashes are not a persisted freeze, receipt or authority token. */
type AdmissionPage=Awaited<ReturnType<typeof readDailyAdmissionPage>>;
type PagePreparation={admission:AdmissionPage;cutoffs:Map<string,Awaited<ReturnType<typeof prepareDestinationTrainingClub>>>};
/** Shared computation: identical canonical private XP, baseline, history and
 * digest path for v1 and ordered F4. Eligibility and CAS belong to the caller. */
type CalculationMember=AdmissionPage['members'][number];
type CalculationCutoff=Readonly<{member:Readonly<{contractId:number;payloadHash:string}>;input:FrozenTrainingInput;candidateHash:string}>;
async function computeDestinationCalculation<C extends CalculationCutoff>(db:Database,next:ReturnType<typeof nextDailyBoundary>,member:CalculationMember,scopeHash:string,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules,resolveCutoff:()=>Promise<C|null>){
 const playerId=member.playerId,boundary={...next.target,revision:next.source.revision};
 check(member.initialization==='present','player not initialized or admitted');
 const snapshot=await readPrivateProgressionSnapshot(db,playerId,boundary,context),stored=snapshot.stored;
 if(!stored)throw Error('player progression not initialized');
 check(member.payloadHash===await progressionDigest(['fa-training-player-v1',snapshot.first.payload_json]),'destination player changed');
 const player=naturalPlayer(playerId,JSON.parse(snapshot.first.payload_json) as CanonicalPlayer);
 const reads=await db.batch([db.prepare('SELECT attributes_json FROM player_progression_baselines WHERE player_id=?').bind(playerId),db.prepare('SELECT * FROM player_progression_event_receipts WHERE player_id=? ORDER BY event_sequence DESC LIMIT 1').bind(playerId)]);
 const baseline=reads[0].results[0] as unknown as BaselineRow|undefined;
 const last=reads[1].results[0] as unknown as ReceiptRow|undefined;
 if(!baseline)throw Error('missing introduction baseline');
 await verifiedIntroductionBaseline(stored,JSON.parse(baseline.attributes_json) as Attributes);
 const beforeHash=await stateHash(player.attributes,stored.state);
 if(last)check(last.after_hash===beforeHash&&last.world_generation===boundary.generation&&(last.season<boundary.season||(last.season===boundary.season&&last.day<boundary.day)),'progression history continuity conflict');
 else await verifiedIntroductionBaseline(stored,player.attributes);
 const cutoff=await resolveCutoff();
 check((cutoff===null)===(member.trainingClub===null),'missing destination cutoff');
 if(cutoff)check(cutoff.member.contractId===member.contractId&&cutoff.member.payloadHash===member.payloadHash,'destination cutoff changed');
 const plan=await prepareDailyPlan(player,stored,boundary,context,rules,cutoff?{input:cutoff.input,training}:undefined);
 const afterHash=await stateHash(plan.attributes,plan.state);
 const history=plan.changes.map(c=>[c.attribute,c.before,c.after,c.sources.reduce((m,s)=>m|(1<<labels.indexOf(s)),0)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
 const historyHash=await progressionDigest(['fa-daily-history-v1',history]);
 const projectedDerivedHash=await progressionDigest(['fa-daily-projected-derived-v1',plan.worldUpdates]);
 const bound=requirePrivateProgressionContext(context);
 const requestHash=await destinationRequestHash(next.eventId,next.source.revision,playerId,scopeHash,member.payloadHash,member.contractId,bound.rulesetHash,await naturalNumericalRulesHash(rules),cutoff?.candidateHash??null,cutoff?JSON.stringify(cutoff.input):null,training,beforeHash,afterHash,historyHash,projectedDerivedHash);
 return {snapshot,stored,baseline,last,cutoff,plan,requestHash,beforeHash,afterHash,historyHash,projectedDerivedHash};
}
async function destinationEvidence(db:Database,playerId:number,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules,shared?:PagePreparation){
 check(whole(playerId,1),'invalid destination player');
 const next=nextDailyBoundary(source);
 const admission=shared?.admission??await readDailyAdmissionPage(db,next.source,context,playerId-1,1);
 const member=admission.members.find(m=>m.playerId===playerId);
 if(!member||member.playerId!==playerId||member.initialization!=='present')throw Error('player not initialized or admitted');
 const {snapshot,stored,last,cutoff,plan,requestHash,beforeHash,afterHash,historyHash,projectedDerivedHash}=await computeDestinationCalculation(db,next,member,admission.scopeHash,context,rules,training,async()=>member.trainingClub===null?null:shared?await destinationTrainingMember(shared.cutoffs.get(member.trainingClub)!,playerId):await prepareDestinationTrainingInput(db,member.trainingClub,playerId,next.source));
 // Recheck the exact XP and payload rows; admission is reread to detect
 // affiliation/canonical scope drift. This is still not an atomic world freeze.
 const guards=[abortUnless(db,'SELECT 1 FROM generated_players p JOIN world_state w ON w.id=1 WHERE p.id=? AND p.payload_json=? AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=? AND w.phase=?',[playerId,snapshot.first.payload_json,source.generation,source.revision,source.seasonNumber,source.day,source.phase]),exactXpGuard(db,playerId,stored.state),...(cutoff?.guards??[]),
 abortUnless(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM ${NEXT_MATCH_PLAYER_CONTRACTS_SQL} a WHERE a.player_id=?)=?
 AND (? IS NULL OR EXISTS(SELECT 1 FROM ${NEXT_MATCH_PLAYER_CONTRACTS_SQL} a WHERE a.player_id=? AND a.contract_id=? AND a.club_key=?))`,[playerId,member.contractId===null?0:1,member.contractId,playerId,member.contractId,member.clubKey]),
 abortUnless(db,'SELECT 1 WHERE (SELECT COALESCE(MAX(event_sequence),0) FROM player_progression_event_receipts WHERE player_id=?)=?',[playerId,last?.event_sequence??0])];
 if(!shared){
  await db.batch(guards);
  const confirmed=await readDailyAdmissionPage(db,next.source,context,playerId-1,1);
  check(confirmed.scopeHash===admission.scopeHash&&JSON.stringify(confirmed.members[0])===JSON.stringify(member),'destination admission changed');
 }
 const unit=Object.freeze({eventId:next.eventId,playerId,requestHash,beforeHash,afterHash,historyHash,projectedDerivedHash,changeCount:plan.changes.length,trainingCandidateHash:cutoff?.candidateHash??null});
 return {unit,guards,scopeHash:admission.scopeHash,member,payloadJson:snapshot.first.payload_json,xpJson:JSON.stringify(xpRows(stored.state)),priorSequence:last?.event_sequence??0,cutoff};
}
/** REVIEW ONLY: canonical ordered Pending append. No runtime caller or
 * activation. Uses the same calculation as the legacy manifest and receipt
 * writer, but eligibility comes exclusively from the historical pin.
 * Full epoch/receipt lineage and ordered phase guards remain separate gates. */
async function prepareOrderedDestinationCalculationSource(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 const a=await readDailyAdmissionSource(db,source,context),next=a.boundary;
 const orderedSource:Parameters<typeof appendOrderedManifestPage>[1]={
  boundary:{...next.target,sourceRevision:a.world.revision},baseScopeHash:a.scopeHash,activeClubs:[...a.active],training:next.training,
  generationPin:{rulesetVersion:a.bound.rules.version,keyVersion:a.bound.keyVersion,keyCheck:a.bound.keyCheck,rulesetHash:a.bound.rulesetHash},guards:a.guards
 };
 const compute:Parameters<typeof appendOrderedManifestPage>[2]=async (unit,scopeHash,eventId)=>{
  check(eventId===next.eventId,'ordered destination event mismatch');
  const m=unit.member;
  const e=await computeDestinationCalculation(db,next,m,scopeHash,context,rules,training,async()=>unit.cutoff);
  const p=e.snapshot.first,h=e.stored,l=e.last;
  check(p.origin===m.originGeneration&&p.entry_season===m.entrySeason,'ordered destination identity changed');
  const guards=[
   exactXpGuard(db,m.playerId,h.state),
   abortUnless(db,'SELECT 1 FROM player_progression_baselines WHERE player_id=? AND attributes_json=?',[m.playerId,e.baseline.attributes_json]),
   abortUnless(db,`SELECT 1 FROM player_progression_state WHERE player_id=? AND origin_generation=? AND ruleset_version=? AND draw_key_version=? AND key_check=? AND ruleset_hash=?
    AND baseline_attribute_hash=? AND baseline_world_generation=? AND baseline_world_revision=? AND baseline_season=? AND baseline_day=? AND timing_quantile_ppb=? AND initialized_at_ms=?`,[
     m.playerId,h.state.identity.originGeneration,h.state.rulesetVersion,h.drawKeyVersion,a.bound.keyCheck,a.bound.rulesetHash,h.baseline.attributeHash,h.baseline.generation,h.baseline.revision,h.baseline.season,h.baseline.day,h.timingQuantilePpb,h.initializedAtMs]),
   abortUnless(db,'SELECT 1 WHERE (SELECT COALESCE(MAX(event_sequence),0) FROM player_progression_event_receipts WHERE player_id=?)=?',[m.playerId,l?.event_sequence??0]),
   ...(l?[abortUnless(db,`SELECT 1 FROM player_progression_event_receipts WHERE player_id=? AND event_id=? AND event_sequence=? AND world_generation=? AND world_revision=?
    AND season=? AND day=? AND request_hash=? AND before_hash=? AND after_hash=? AND committed_at_ms=? AND change_count=?`,[m.playerId,l.event_id,l.event_sequence,l.world_generation,l.world_revision,l.season,l.day,l.request_hash,l.before_hash,l.after_hash,l.committed_at_ms,l.change_count])]:[])
  ];
  return {payloadJson:p.payload_json,xpJson:JSON.stringify(xpRows(h.state)),priorSequence:l?.event_sequence??0,requestHash:e.requestHash,beforeHash:e.beforeHash,afterHash:e.afterHash,historyHash:e.historyHash,derivedHash:e.projectedDerivedHash,changeCount:e.plan.changes.length,guards};
 };
 return {orderedSource,compute,next};
}
export async function appendOrderedIsolatedDestinationPage(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules,afterPlayerId=0,limit=10){
 const {orderedSource,compute}=await prepareOrderedDestinationCalculationSource(db,source,context,rules,training);
 return appendOrderedManifestPage(db,orderedSource,compute,afterPlayerId,limit);
}
/** Review-only exact Pending verification; no insert or grant. */
export async function verifyOrderedIsolatedDestinationPage(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules,afterPlayerId=0,limit=10){
 const {orderedSource,compute}=await prepareOrderedDestinationCalculationSource(db,source,context,rules,training);
 return verifyOrderedManifestPage(db,orderedSource,compute,afterPlayerId,limit);
}
/** Review-only Pending seal plan, with the canonical calculator and source. */
export async function prepareOrderedIsolatedDestinationSeal(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 const {orderedSource,compute,next}=await prepareOrderedDestinationCalculationSource(db,source,context,rules,training);
 return prepareOrderedManifestSeal(db,orderedSource,next,compute);
}
export async function prepareIsolatedDestinationUnit(db:Database,playerId:number,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 return (await destinationEvidence(db,playerId,source,context,rules,training)).unit;
}
/** Append exactly the next canonical admitted member. No caller-supplied
 * hashes or XP. The actual mutation batch repeats all per-unit evidence
 * guards; the global seal independently checks persisted coverage. */
export async function appendIsolatedDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 const e=await destinationEvidence(db,playerId,source,context,rules,training),u=e.unit;
 const prior=await destinationMember(db,u.eventId,playerId);
 if(prior){
  check(matchesDestinationEvidence(prior,e),'conflicting frozen member retry');return u;
 }
 await db.batch([...e.guards,...destinationManifestWrites(db,e)]);
 return u;
}
type DestinationEvidence=Awaited<ReturnType<typeof destinationEvidence>>;
function destinationManifestWrites(db:Database,e:DestinationEvidence){
 const u=e.unit,m=e.member,playerId=u.playerId;
 const guard=abortUnless(db,`SELECT 1 FROM progression_daily_events d WHERE d.event_id=? AND d.phase='Pending' AND d.scope_hash=?
 AND ?=(SELECT MIN(p.id) FROM generated_players p WHERE p.entry_season<=d.season AND json_extract(p.payload_json,'$.career_status')='active'
 AND p.id>COALESCE((SELECT MAX(player_id) FROM progression_daily_manifest WHERE event_id=d.event_id),0))`,[u.eventId,e.scopeHash,playerId]);
 const write=db.prepare(`INSERT INTO progression_daily_manifest(event_id,player_id,frozen_payload_json,frozen_xp_json,origin_generation,entry_season,prior_sequence,contract_id,club_key,training_club,affiliation_episode,training_revision,training_config_json,training_input_json,request_hash,before_hash,after_hash,history_hash,derived_hash,change_count,training_freeze_hash)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(u.eventId,playerId,e.payloadJson,e.xpJson,m.originGeneration,m.entrySeason,e.priorSequence,m.contractId,m.clubKey,m.trainingClub,e.cutoff?.member.affiliationEpisode??null,e.cutoff?.sourceRevision??null,e.cutoff?.sourceConfigJson??null,e.cutoff?JSON.stringify(e.cutoff.input):null,u.requestHash,u.beforeHash,u.afterHash,u.historyHash,u.projectedDerivedHash,u.changeCount,u.trainingCandidateHash);
 return [guard,write];
}
function matchesDestinationEvidence(m:DestinationMember|undefined|null,e:DestinationEvidence){
 const u=e.unit;
 return !!m&&m.event_id===u.eventId&&m.player_id===u.playerId&&m.scope_hash===e.scopeHash&&m.request_hash===u.requestHash
 &&m.frozen_payload_json===e.payloadJson&&m.frozen_xp_json===e.xpJson&&m.origin_generation===e.member.originGeneration&&m.entry_season===e.member.entrySeason
 &&m.prior_sequence===e.priorSequence&&m.contract_id===e.member.contractId&&m.club_key===e.member.clubKey&&m.training_club===e.member.trainingClub
 &&m.affiliation_episode===(e.cutoff?.member.affiliationEpisode??null)&&m.training_revision===(e.cutoff?.sourceRevision??null)
 &&m.training_config_json===(e.cutoff?.sourceConfigJson??null)&&m.training_input_json===(e.cutoff?JSON.stringify(e.cutoff.input):null)
 &&m.before_hash===u.beforeHash&&m.after_hash===u.afterHash&&m.history_hash===u.historyHash&&m.derived_hash===u.projectedDerivedHash
 &&m.change_count===u.changeCount&&m.training_freeze_hash===u.trainingCandidateHash;
}
// A bounded page only; no external cache, caller-supplied hash, or world transaction.
// 10 members limit worst-case statement count and retained roster proof payloads.
export const DAILY_DESTINATION_PAGE_SIZE=10;
async function prepareDestinationPage(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules,afterPlayerId:number,limit:number){
 check(whole(limit,1)&&limit<=DAILY_DESTINATION_PAGE_SIZE,'invalid destination evidence page');
 const {page:admission,guards:scopeGuards}=await readDailyAdmissionEvidence(db,source,context,afterPlayerId,limit);
 const cutoffs:PagePreparation['cutoffs']=new Map();
 for(const club of new Set(admission.members.flatMap(m=>m.trainingClub===null?[]:[m.trainingClub]))){
  cutoffs.set(club,await prepareDestinationTrainingClub(db,club,source));
 }
 const evidence:DestinationEvidence[]=[];
 for(const m of admission.members)evidence.push(await destinationEvidence(db,m.playerId,source,context,rules,training,{admission,cutoffs}));
 const guards=[...new Set([...scopeGuards,...evidence.flatMap(e=>e.guards)])];
 const {results}=await db.prepare(`SELECT m.*,d.scope_hash,d.phase,d.source_revision FROM progression_daily_manifest m
 JOIN progression_daily_events d ON d.event_id=m.event_id WHERE m.event_id=? AND m.player_id>? AND m.player_id<=? ORDER BY m.player_id`).bind(admission.boundary.eventId,afterPlayerId,admission.nextPlayerId).all<DestinationMember>();
 const persisted=new Map(results.map(m=>[m.player_id,m]));
 check(results.every(m=>evidence.some(e=>e.unit.playerId===m.player_id)),'unexpected persisted destination member');
 return {admission,evidence,guards,persisted};
}
/** Atomic append of a bounded canonical page; existing identical rows replay.
 * Exact per-player and shared club/season guards are in the same mutation batch.
 * A later page cannot skip a player: the existing next-ID write guard is reused. */
export async function appendIsolatedDestinationPage(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules,afterPlayerId=0,limit=DAILY_DESTINATION_PAGE_SIZE){
 const p=await prepareDestinationPage(db,source,context,rules,training,afterPlayerId,limit),writes:Statement[]=[];
 for(const e of p.evidence){
  const prior=p.persisted.get(e.unit.playerId);
  if(prior)check(matchesDestinationEvidence(prior,e),'conflicting frozen member retry');
  else writes.push(...destinationManifestWrites(db,e));
 }
 await db.batch([...p.guards,...writes]);
 return {count:p.evidence.length,nextPlayerId:p.admission.nextPlayerId,hasMore:p.admission.hasMore};
}
/** Recompute every member using canonical rules, with common evidence only once
 * per bounded page. A changed input causes the whole verification page to fail. */
export async function verifyIsolatedDestinationPage(db:Database,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules,afterPlayerId=0,limit=DAILY_DESTINATION_PAGE_SIZE){
 const p=await prepareDestinationPage(db,source,context,rules,training,afterPlayerId,limit);
 for(const e of p.evidence)check(matchesDestinationEvidence(p.persisted.get(e.unit.playerId),e),'invalid sealed destination member');
 await db.batch(p.guards);
 return {count:p.evidence.length,nextPlayerId:p.admission.nextPlayerId,hasMore:p.admission.hasMore};
}
/** Validate stored cutoff before any units can be granted. A replay uses the
 * immutable request, not a recalculation from already changed roster values. */
export async function verifyIsolatedDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 const e=await destinationEvidence(db,playerId,source,context,rules,training),m=await destinationMember(db,e.unit.eventId,playerId);
 check(matchesDestinationEvidence(m,e),'invalid sealed destination member');
}
export async function commitIsolatedDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 const next=nextDailyBoundary(source),m=await destinationMember(db,next.eventId,playerId);
 if(!m||m.source_revision!==source.revision||!['Processing','Reconciliation','Completed'].includes(m.phase))throw Error('destination manifest not processing');
 if(m.phase!=='Processing'&&!(await receipt(db,playerId,next.eventId)))throw Error('destination manifest not processing');
 const b=requirePrivateProgressionContext(context);
 const pin=await db.prepare('SELECT generation FROM progression_generation_pins WHERE generation=? AND ruleset_version=? AND draw_key_version=? AND key_check=? AND ruleset_hash=?').bind(source.generation,b.rules.version,b.keyVersion,b.keyCheck,b.rulesetHash).first();
 check(pin,'destination progression pin mismatch');
 return commitDailyEvent(db,playerId,{...next.target,revision:source.revision},context,rules,undefined,{source:next.source,member:m,training});
}
/** REVIEW ONLY: same single receipt/XP writer, with pinned historical eligibility.
 * No reconstruction of a current club roster after Frozen. No runtime hook. */
export async function commitOrderedIsolatedDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext,rules:NaturalNumericalRules,training:TrainingNumericalRules){
 const a=await readDailyAdmissionSource(db,source,context),next=a.boundary;
 const orderedSource={boundary:{...next.target,sourceRevision:a.world.revision},baseScopeHash:a.scopeHash,activeClubs:[...a.active],training:next.training,
  generationPin:{rulesetVersion:a.bound.rules.version,keyVersion:a.bound.keyVersion,keyCheck:a.bound.keyCheck,rulesetHash:a.bound.rulesetHash},guards:a.guards};
 const frozen=await readOrderedFrozenScope(db,orderedSource,next);
 const m=await destinationMember(db,next.eventId,playerId);
 if(!m||m.scope_hash!==frozen.h.scope_hash||m.phase!==frozen.h.phase||m.source_revision!==a.world.revision)throw Error('ordered destination manifest unavailable');
 // Bind the receipt's redundant rules metadata to the actual supplied rules.
 // Missing receipt is allowed before Processing's first atomic grant only.
 const numericalHash=await naturalNumericalRulesHash(rules);
 const rulesGuard=abortUnless(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM player_progression_event_receipts WHERE event_id=? AND player_id=? AND (ruleset_version IS NOT ? OR natural_rules_hash IS NOT ?))",[next.eventId,playerId,a.bound.rules.version,numericalHash]);
 const guards=[...orderedReceiptGuards(db,frozen,playerId,m.request_hash),rulesGuard];
 // Receipt-first paths also require independently verified pinned identity.
 await db.batch(guards);
 const committed=await commitDailyEvent(db,playerId,{...next.target,revision:a.world.revision},context,rules,undefined,{source:next.source,member:m,training,orderedGuards:guards});
 const confirmed=await readOrderedFrozenScope(db,orderedSource,next);
 await db.batch([...orderedReceiptGuards(db,confirmed,playerId,m.request_hash),rulesGuard]);
 return committed;
}
async function commitDailyEvent(db:Database,playerId:number,boundary:Boundary,context:ProgressionContext,rules:NaturalNumericalRules,joint?:Joint,destination?:DestinationCommit){
 check(whole(playerId,1)&&whole(boundary.revision),'invalid progression request');
 const eventId=dailyProgressionEventId(boundary),bound=requirePrivateProgressionContext(context);
 const naturalHash=await naturalNumericalRulesHash(rules);
 const dm=destination?.member;
 const requestHash=dm?await destinationRequestHash(eventId,boundary.revision,playerId,dm.scope_hash,await progressionDigest(['fa-training-player-v1',dm.frozen_payload_json]),dm.contract_id,bound.rulesetHash,naturalHash,dm.training_freeze_hash,dm.training_input_json,destination!.training,dm.before_hash,dm.after_hash,dm.history_hash,dm.derived_hash):await progressionDigest(joint?
  ['fa-isolated-joint-event-v1',playerId,eventId,boundary.revision,bound.keyVersion,bound.keyCheck,bound.rulesetHash,naturalHash,joint.freeze.freezeHash,joint.training.version,joint.training.mode,joint.training.baseDailyUnits]:
  ['fa-isolated-natural-event-v1',playerId,eventId,boundary.revision,bound.keyVersion,bound.keyCheck,bound.rulesetHash,naturalHash]);
 if(dm)check(dm.request_hash===requestHash,'conflicting destination request');
 const prior=await receipt(db,playerId,eventId);
 if(prior){check(prior.request_hash===requestHash,'conflicting progression retry');return result(prior);}
 try{
 const snapshot=await readPrivateProgressionSnapshot(db,playerId,boundary,context);
 const stored=snapshot.stored;
 if(!stored)throw Error('player progression not initialized');
 check(snapshot.first.season_number===boundary.season&&snapshot.first.day===(destination?destination.source.day:boundary.day)&&snapshot.first.entry_season<=boundary.season,'stale or ineligible sporting boundary');
 const payload=JSON.parse(snapshot.first.payload_json) as CanonicalPlayer;
 const player=naturalPlayer(playerId,payload);
 const beforeHash=await stateHash(player.attributes,stored.state);
 const last=await db.prepare('SELECT * FROM player_progression_event_receipts WHERE player_id=? ORDER BY event_sequence DESC LIMIT 1').bind(playerId).first<ReceiptRow>();
 if(last){
  check(last.after_hash===beforeHash&&last.world_generation===boundary.generation&&(last.season<boundary.season||(last.season===boundary.season&&last.day<boundary.day)),'progression history continuity conflict');
 }
 const sequence=(last?.event_sequence??0)+1;
 check(whole(sequence,1),'unsafe progression sequence');
 const baseline=await db.prepare('SELECT attributes_json FROM player_progression_baselines WHERE player_id=?').bind(playerId).first<BaselineRow>();
 const baselineVector=baseline?JSON.parse(baseline.attributes_json) as Attributes:player.attributes;
 await verifiedIntroductionBaseline(stored,baselineVector);
 if(!last)await verifiedIntroductionBaseline(stored,player.attributes);
 check(!last||baseline,'missing progression baseline');
 if(joint)check(joint.freeze.member.payloadHash===await progressionDigest(['fa-training-player-v1',snapshot.first.payload_json]),'frozen training player changed');
 const frozenInput=dm?.training_input_json?JSON.parse(dm.training_input_json) as FrozenTrainingInput:null;
 if(dm){
  check(dm.frozen_payload_json===snapshot.first.payload_json&&dm.frozen_xp_json===JSON.stringify(xpRows(stored.state))&&dm.before_hash===beforeHash&&dm.prior_sequence===sequence-1,'stale destination member');
  if(!destination!.orderedGuards){
   const a=await readDailyAdmissionPage(db,destination!.source,context,playerId-1,1),m=a.members[0];
   check(a.scopeHash===dm.scope_hash&&m?.playerId===playerId&&m.contractId===dm.contract_id&&m.clubKey===dm.club_key&&m.trainingClub===dm.training_club,'destination eligibility changed');
  }
 }
 const eligibilityGuards=dm?[...(destination?.orderedGuards??[]),abortUnless(db,`SELECT 1 FROM progression_daily_events d JOIN progression_daily_manifest m ON m.event_id=d.event_id
 WHERE d.event_id=? AND d.phase='Processing' AND d.source_revision=? AND d.scope_hash=? AND m.player_id=? AND m.request_hash=?
`,[eventId,boundary.revision,dm.scope_hash,playerId,requestHash]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_payload WHERE event_id=? AND player_id=?)',[eventId,playerId]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_scope_sequence WHERE event_id=? AND player_id=?)',[eventId,playerId]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_xp WHERE event_id=? AND player_id=?)',[eventId,playerId]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_contract WHERE event_id=? AND player_id=?)',[eventId,playerId]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_episode WHERE event_id=? AND player_id=?)',[eventId,playerId]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_stale_daily_config WHERE event_id=? AND player_id=?)',[eventId,playerId])]:joint?joint.freeze.guards:await prepareNaturalOnlyEligibilityGuards(db,playerId,boundary);
 const jointPlan=joint?{input:joint.freeze.input,training:joint.training}:frozenInput?{input:frozenInput,training:destination!.training}:undefined;
 const plan=await prepareDailyPlan(player,stored,boundary,context,rules,jointPlan);
 if(!jointPlan)check('naturalRulesHash' in plan&&plan.naturalRulesHash===naturalHash,'natural rules changed');
 const afterHash=await stateHash(plan.attributes,plan.state);
 if(dm){
  const history=plan.changes.map(c=>[c.attribute,c.before,c.after,c.sources.reduce((m,s)=>m|(1<<labels.indexOf(s)),0)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  check(afterHash===dm.after_hash&&plan.changes.length===dm.change_count&&await progressionDigest(['fa-daily-history-v1',history])===dm.history_hash&&await progressionDigest(['fa-daily-projected-derived-v1',plan.worldUpdates])===dm.derived_hash,'destination plan changed');
 }
 const changed=plan.changes.length>0;
 const index=changed?await db.prepare('SELECT input_revision FROM player_market_values WHERE player_id=?').bind(playerId).first<{input_revision:number}>():null;
 if(changed)check(index&&whole(index.input_revision)&&index.input_revision<Number.MAX_SAFE_INTEGER,'missing or invalid market index');
 const nextPayload=changed?JSON.stringify({...payload,attributes:plan.attributes}):snapshot.first.payload_json;
 const indexVersion=changed?await marketValueIndexVersion():null;
 const update=changed?marketValueIndexUpdate(playerId,index!.input_revision+1,null,{...payload,attributes:plan.attributes}):null;
 if(changed)check(update?.value===plan.worldUpdates?.marketValueBaseCc,'market value projection mismatch');
 const statements:Statement[]=[
  abortUnless(db,`SELECT 1 FROM generated_players p JOIN world_state w ON w.id=1
   JOIN player_progression_state h ON h.player_id=p.id
   WHERE p.id=? AND p.payload_json=? AND p.world_generation=? AND p.entry_season=?
   AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=? AND w.phase=?
   AND h.ruleset_hash=? AND h.key_check=?
   AND NOT EXISTS(SELECT 1 FROM player_progression_event_receipts WHERE player_id=p.id AND event_id=?)
   AND (SELECT COALESCE(MAX(event_sequence),0) FROM player_progression_event_receipts WHERE player_id=p.id)=?`,
   [playerId,snapshot.first.payload_json,stored.state.identity.originGeneration,snapshot.first.entry_season,boundary.generation,boundary.revision,boundary.season,destination?destination.source.day:boundary.day,destination?destination.source.phase:'active',bound.rulesetHash,bound.keyCheck,eventId,sequence-1]),
  exactXpGuard(db,playerId,stored.state),
  ...eligibilityGuards,
  ...(!joint?[abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM club_training_frozen_sessions f JOIN json_each(f.members_json) m
   WHERE f.generation=? AND f.season=? AND f.day=? AND json_extract(m.value,'$.playerId')=?)`,[boundary.generation,boundary.season,boundary.day,playerId])]:[]),
  ...(baseline?[abortUnless(db,'SELECT 1 FROM player_progression_baselines WHERE player_id=? AND attributes_json=?',[playerId,baseline.attributes_json])]:
   [db.prepare('INSERT INTO player_progression_baselines(player_id,attributes_json) VALUES(?,?)').bind(playerId,JSON.stringify(baselineVector))]),
  // Database UTC clock supplies one real timestamp, shared by every change.
  db.prepare(`INSERT INTO player_progression_event_receipts(player_id,event_id,event_sequence,world_generation,world_revision,season,day,request_hash,before_hash,after_hash,ruleset_version,natural_rules_hash,change_count)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(playerId,eventId,sequence,boundary.generation,boundary.revision,boundary.season,boundary.day,requestHash,beforeHash,afterHash,bound.rules.version,naturalHash,plan.changes.length),
  db.prepare('DELETE FROM player_attribute_xp_state WHERE player_id=?').bind(playerId),
  db.prepare(`INSERT INTO player_attribute_xp_state(player_id,attribute_id,residual_units,threshold_units,threshold_sequence)
   SELECT ?,json_extract(value,'$.attribute'),json_extract(value,'$.residual'),json_extract(value,'$.threshold'),json_extract(value,'$.sequence') FROM json_each(?)`).bind(playerId,JSON.stringify(xpRows(plan.state)))
 ];
 if(changed){
  statements.push(abortUnless(db,'SELECT 1 FROM player_market_values WHERE player_id=? AND input_revision=?',[playerId,index!.input_revision]),
   db.prepare('UPDATE generated_players SET payload_json=? WHERE id=? AND payload_json=?').bind(nextPayload,playerId,snapshot.first.payload_json),
   marketValueIndexWrite(db,indexVersion!,[update!]),
   abortUnless(db,'SELECT 1 FROM player_market_values WHERE player_id=? AND input_revision=? AND config_version=? AND market_value_cc IS ?',[playerId,update!.revision,indexVersion,update!.value]));
 }
 for(const change of plan.changes){
  const mask=change.sources.reduce((m,s)=>m|(1<<labels.indexOf(s)),0);
  statements.push(db.prepare('INSERT INTO player_attribute_progression_history(player_id,event_id,attribute_id,before_value,after_value,source_mask) VALUES(?,?,?,?,?,?)').bind(playerId,eventId,change.attribute,change.before,change.after,mask));
 }
 if(joint)statements.push(joint.freeze.link(eventId));
 statements.push(exactXpGuard(db,playerId,plan.state),
  abortUnless(db,`SELECT 1 FROM generated_players p JOIN player_progression_event_receipts r ON r.player_id=p.id
   WHERE p.id=? AND p.payload_json=? AND r.event_id=? AND r.request_hash=?
   AND r.change_count=(SELECT COUNT(*) FROM player_attribute_progression_history c WHERE c.player_id=r.player_id AND c.event_id=r.event_id)`,[playerId,nextPayload,eventId,requestHash]));
 try{await db.batch(statements);}
 catch(error){
  const winner=await receipt(db,playerId,eventId);
  if(winner&&winner.request_hash===requestHash&&winner.before_hash===beforeHash)return result(winner);
  throw error;
 }
 const committed=await receipt(db,playerId,eventId);
 if(!committed||committed.request_hash!==requestHash)throw Error('progression receipt unavailable');
 return result(committed);
 }catch(error){
  // A concurrent identical request can commit between ANY preflight reads,
  // not just during the final D1 batch. The immutable request binding is
  // sufficient for receipt-first replay; a different request stays rejected.
  const winner=await receipt(db,playerId,eventId);
  if(winner&&winner.request_hash===requestHash)return result(winner);
  throw error;
 }
}
const labels=['Natural Development','Group Training','Individual Training','Sporting Experience'] as const;
type IndexRow={input_revision:number;config_version:string|null;market_value_cc:number|null};
function expectedDailyUnit(m:DestinationMember):FrozenDailyUnit{
 return {playerId:m.player_id,requestHash:m.request_hash,beforeHash:m.before_hash,afterHash:m.after_hash,historyHash:m.history_hash,derivedHash:m.derived_hash,changeCount:m.change_count,trainingFreezeHash:m.training_freeze_hash};
}
/** Independently observe actual committed rows. Only the derived market index
 * is repairable; conflicting receipt, private state or history fails closed. */
async function observeDestination(db:Database,playerId:number,source:WorldV1,context:ProgressionContext,ordered=false){
 const next=nextDailyBoundary(source),m=await destinationMember(db,next.eventId,playerId);
 if(!m||m.source_revision!==source.revision||!['Processing','Reconciliation','Completed'].includes(m.phase))throw Error('destination observation unavailable');
 let orderedGuards:Statement[]=[];
 if(ordered){
  const a=await readDailyAdmissionSource(db,source,context);
  const frozen=await readOrderedFrozenScope(db,{boundary:{...a.boundary.target,sourceRevision:a.world.revision},baseScopeHash:a.scopeHash,activeClubs:[...a.active],training:a.boundary.training,generationPin:{rulesetVersion:a.bound.rules.version,keyVersion:a.bound.keyVersion,keyCheck:a.bound.keyCheck,rulesetHash:a.bound.rulesetHash},guards:a.guards},a.boundary);
  check(m.scope_hash===frozen.h.scope_hash&&m.phase===frozen.h.phase,'ordered observation scope changed');
  orderedGuards=orderedReceiptGuards(db,frozen,playerId,m.request_hash);
  await db.batch(orderedGuards);
 }else{
 const a=await readDailyAdmissionPage(db,source,context,playerId-1,1);
 check(a.scopeHash===m.scope_hash&&a.members[0]?.playerId===playerId&&a.members[0].contractId===m.contract_id&&a.members[0].clubKey===m.club_key&&a.members[0].trainingClub===m.training_club,'destination scope changed');
 }
 const snapshot=await readPrivateProgressionSnapshot(db,playerId,source,context),stored=snapshot.stored;
 if(!stored)throw Error('missing destination state');
 const p=JSON.parse(snapshot.first.payload_json) as CanonicalPlayer;
 const r=await receipt(db,playerId,next.eventId);
 const history=(await db.prepare('SELECT attribute_id,before_value,after_value,source_mask FROM player_attribute_progression_history WHERE player_id=? AND event_id=?').bind(playerId,next.eventId).all<{attribute_id:string;before_value:number;after_value:number;source_mask:number}>()).results.map(x=>[x.attribute_id,x.before_value,x.after_value,x.source_mask]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
 const before=JSON.parse(m.frozen_payload_json) as CanonicalPlayer;
 const changed=PROGRESSION_ATTRIBUTES.filter(k=>before.attributes[k]!==p.attributes[k]);
 if(r){
  check(JSON.stringify({...before,attributes:p.attributes})===snapshot.first.payload_json&&changed.length===history.length&&history.every(row=>before.attributes[String(row[0])]===row[1]&&p.attributes[String(row[0])]===row[2]),'inconsistent destination history or payload');
  check(r.event_sequence===m.prior_sequence+1&&r.world_generation===source.generation&&r.world_revision===source.revision&&r.season===next.target.season&&r.day===next.target.day,'conflicting receipt boundary');
 }
 const version=await marketValueIndexVersion();
 const index=await db.prepare('SELECT input_revision,config_version,market_value_cc FROM player_market_values WHERE player_id=?').bind(playerId).first<IndexRow>();
 if(!index||!whole(index.input_revision))throw Error('missing destination market index');
 const update=marketValueIndexUpdate(playerId,index.input_revision,index.config_version,p);
 const projected=r&&m.change_count>0?affectedWorldUpdates(naturalPlayer(playerId,p),p.attributes):null;
 const indexReady=index.config_version===version&&index.market_value_cc===update.value;
 const projectedHash=await progressionDigest(['fa-daily-projected-derived-v1',projected]);
 const actual:ObservedUnit={playerId,stateHash:await stateHash(p.attributes,stored.state),historyHash:await progressionDigest(['fa-daily-history-v1',history]),derivedHash:indexReady?projectedHash:await progressionDigest(['fa-daily-stale-derived-v1',index]),receipt:r?{eventId:r.event_id,playerId,requestHash:r.request_hash,beforeHash:r.before_hash,afterHash:r.after_hash,changeCount:r.change_count,committedAtMs:r.committed_at_ms,trainingFreezeHash:m.training_freeze_hash}:null};
 const expected=expectedDailyUnit(m),status=classifyDailyUnit(next.eventId,expected,actual);
 if(r)check(projectedHash===expected.derivedHash,'canonical derived projection changed');
 const guards=[...orderedGuards,abortUnless(db,`SELECT 1 FROM generated_players p JOIN progression_daily_events d ON d.event_id=?
 JOIN world_state w ON w.id=1 WHERE p.id=? AND p.payload_json=? AND d.phase IN ('Reconciliation','Completed')
 AND w.generation=d.generation AND w.revision=d.source_revision AND w.season_number=d.season AND w.day+1=d.day`,[next.eventId,playerId,snapshot.first.payload_json]),exactXpGuard(db,playerId,stored.state)];
 return {m,expected,actual,status,guards,history,payloadJson:snapshot.first.payload_json,xpJson:JSON.stringify(xpRows(stored.state)),index,version,update};
}
/** Internal-only observation for bounded recovery. No private values returned
 * beyond hashes and receipt metadata; never calls an XP writer. */
export async function inspectIsolatedDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext){
 const o=await observeDestination(db,playerId,source,context);
 return {playerId,status:o.status};
}
/** Reconcile a committed unit; repair a stale index via CAS only. */
/** REVIEW ONLY: observe a pinned member without reconstructing the roster. */
export async function inspectOrderedIsolatedDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext){
 const o=await observeDestination(db,playerId,source,context,true);
 return {playerId,status:o.status};
}
export async function reconcileOrderedIsolatedDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext){
 return reconcileDestinationMember(db,playerId,source,context,true);
}
export async function reconcileIsolatedDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext){
 return reconcileDestinationMember(db,playerId,source,context,false);
}
async function reconcileDestinationMember(db:Database,playerId:number,source:WorldV1,context:ProgressionContext,ordered:boolean){
 let o=await observeDestination(db,playerId,source,context,ordered);
 if(o.status==='missing'||!['Reconciliation','Completed'].includes(o.m.phase))throw Error('daily unit not ready for reconciliation');
 if(o.status==='reconcile'){
  await db.batch([...o.guards,abortUnless(db,'SELECT 1 FROM player_progression_event_receipts WHERE event_id=? AND player_id=? AND request_hash=? AND committed_at_ms=?',[o.m.event_id,playerId,o.m.request_hash,o.actual.receipt!.committedAtMs]),
   abortUnless(db,'SELECT 1 FROM player_market_values WHERE player_id=? AND input_revision=? AND config_version IS ? AND market_value_cc IS ?',[playerId,o.index.input_revision,o.index.config_version,o.index.market_value_cc]),
   marketValueIndexWrite(db,o.version,[o.update]),
   abortUnless(db,'SELECT 1 FROM player_market_values WHERE player_id=? AND input_revision=? AND config_version=? AND market_value_cc IS ?',[playerId,o.index.input_revision,o.version,o.update.value])]);
  o=await observeDestination(db,playerId,source,context,ordered);
 }
 check(o.status==='complete','daily reconciliation incomplete');
 const x=o.actual,values=[o.m.event_id,playerId,o.payloadJson,o.xpJson,JSON.stringify(o.history),x.stateHash,x.historyHash,x.derivedHash,x.receipt!.committedAtMs,o.index.input_revision,o.version,o.index.market_value_cc];
 await db.batch([...o.guards,
  db.prepare(`INSERT INTO progression_daily_reconciliation_evidence(event_id,player_id,observed_payload_json,observed_xp_json,observed_history_json,state_hash,history_hash,derived_hash,committed_at_ms,index_revision,index_version,index_value,proof_sequence)
 SELECT ?,?,?,?,?,?,?,?,?,?,?,?,COALESCE((SELECT MAX(proof_sequence) FROM progression_daily_reconciliation_evidence WHERE event_id=? AND player_id=?),0)+1
 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_reconciliation q WHERE q.event_id=? AND q.player_id=? AND q.observed_payload_json=? AND q.observed_xp_json=? AND q.observed_history_json=? AND q.state_hash=? AND q.history_hash=? AND q.derived_hash=? AND q.committed_at_ms=? AND q.index_revision=? AND q.index_version=? AND q.index_value IS ?)`).bind(...values,o.m.event_id,playerId,...values),
  abortUnless(db,`SELECT 1 FROM progression_daily_reconciliation q WHERE q.event_id=? AND q.player_id=? AND q.observed_payload_json=? AND q.observed_xp_json=? AND q.observed_history_json=? AND q.state_hash=? AND q.history_hash=? AND q.derived_hash=? AND q.committed_at_ms=? AND q.index_revision=? AND q.index_version=? AND q.index_value IS ?
 AND NOT EXISTS(SELECT 1 FROM progression_stale_daily_reconciliation s WHERE s.event_id=q.event_id AND s.player_id=q.player_id)`,values)]);
 return {playerId,status:'complete' as const};
}
/** Internal bounded allowlisted history read model; no HTTP route or UI contract.
 * Internal sequence cursor selects complete change-bearing events; it is not a public wire field. */
export async function readAttributeProgressionHistory(db:Database,playerId:number,afterSequence=0,limitEvents=20){
 check(whole(playerId,1)&&whole(afterSequence)&&whole(limitEvents,1)&&limitEvents<=100,'invalid history page');
 const [baselineResult,changeResult]=await db.batch([
  db.prepare(`SELECT b.attributes_json,h.baseline_world_generation AS generation,h.baseline_season AS season,h.baseline_day AS day,h.initialized_at_ms AS observed_at_ms
   FROM player_progression_baselines b JOIN player_progression_state h ON h.player_id=b.player_id WHERE b.player_id=?`).bind(playerId),
  db.prepare(`SELECT r.event_id,r.event_sequence,r.season,r.day,r.committed_at_ms,c.attribute_id,c.before_value,c.after_value,c.source_mask
   FROM (SELECT * FROM player_progression_event_receipts WHERE player_id=? AND event_sequence>? AND change_count>0 ORDER BY event_sequence LIMIT ?) r
   JOIN player_attribute_progression_history c ON c.player_id=r.player_id AND c.event_id=r.event_id ORDER BY r.event_sequence,c.attribute_id`).bind(playerId,afterSequence,limitEvents)
 ]);
 const b=baselineResult.results[0] as unknown as ({attributes_json:string;generation:string;season:number;day:number;observed_at_ms:number}|undefined);
 const rows=changeResult.results as unknown as {event_id:string;event_sequence:number;season:number;day:number;committed_at_ms:number;attribute_id:string;before_value:number;after_value:number;source_mask:number}[];
 const attributes=b?JSON.parse(b.attributes_json) as Attributes:null;
 if(attributes)validateProgressionAttributes(attributes);
 const changes=rows.map(c=>({eventId:c.event_id,season:c.season,day:c.day,committedAtMs:c.committed_at_ms,attribute:c.attribute_id,before:c.before_value,after:c.after_value,sources:labels.filter((_,i)=>(c.source_mask&(1<<i))!==0)}));
 return {baseline:b?{playerId,generation:b.generation,season:b.season,day:b.day,observedAtMs:b.observed_at_ms,attributes}:null,changes,nextSequence:rows.at(-1)?.event_sequence??afterSequence};
}
