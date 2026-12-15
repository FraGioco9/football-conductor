import {readDeterministicGenerationDomains,type DeterministicDomainVersion} from '../../deterministic-generation-domains.mjs';
/** D12-F3 private config persistence and isolated per-club freeze.
 * No HTTP/scheduler. F4 must establish whole-event authority and dependency
 * barrier; this module does not certify official admission or advance time. */
import type {Database,Statement} from '../../database.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL} from '../../effective-player-contracts.mjs';
import {abortUnless} from '../../atomic-guard.ts';
import {readWorld} from '../../world-repository.ts';
import type {ClubSessionIdentity} from '../../club-role-authority.ts';
import {prepareTrainingReadEvidence,prepareTrainingSaveEvidence,prepareSystemTrainingEvidence,prepareDestinationTrainingEvidence,prepareTrainingLifecycleScope,prepareLifecycleTrainingEvidence} from './training-authority.ts';
import {initializeTrainingConfiguration,reconcileTrainingConfiguration,prepareTrainingConfigurationSave,type TrainingConfiguration} from './training-configuration.ts';
import {isTrainingDay,type FrozenTrainingInput} from './training-daily.ts';
import {progressionDomainDigest} from './private-progression-context.ts';
import type {WorldV1} from '../../types.ts';
import {nextDailyBoundary} from './daily-event-policy.ts';
import type {DailyBoundary} from './natural-development.ts';
type Evidence=Awaited<ReturnType<typeof prepareSystemTrainingEvidence>>;
type RevisionRow={revision:number;config_json:string};
type FreezeRow={generation:string;club_key:string;season:number;day:number;world_revision:number;config_revision:number;members_json:string;freeze_hash:string;config_json:string};
type Member={playerId:number;contractId:number;affiliationEpisode:string;payloadHash:string};
type Boundary=DailyBoundary&Readonly<{revision:number}>;
const check=(condition:unknown,message:string)=>{if(!condition)throw Error(message);};
const latest=(db:Database,g:string,c:string)=>db.prepare('SELECT revision,config_json FROM club_training_revisions WHERE generation=? AND club_key=? ORDER BY revision DESC LIMIT 1').bind(g,c).first<RevisionRow>();
function currentConfiguration(row:RevisionRow|null,clubKey:string,e:Evidence){
 if(!row)return initializeTrainingConfiguration(clubKey,e.roster);
 const c=JSON.parse(row.config_json) as TrainingConfiguration;
 check(c.clubKey===clubKey&&c.revision===row.revision,'invalid stored training configuration');
 return reconcileTrainingConfiguration(c,e.roster);
}
function revisionGuard(db:Database,g:string,c:string,row:RevisionRow|null){
 return abortUnless(db,`SELECT 1 WHERE (SELECT MAX(revision) FROM club_training_revisions WHERE generation=? AND club_key=?) IS ?
 AND (? IS NULL OR EXISTS(SELECT 1 FROM club_training_revisions WHERE generation=? AND club_key=? AND revision=? AND config_json=?))`,[g,c,row?.revision??null,row?.revision??null,g,c,row?.revision??null,row?.config_json??null]);
}
function insertRevision(db:Database,e:Evidence,c:TrainingConfiguration,actor:string|null,reason:'initialize'|'reconcile'|'coach-save'){
 return db.prepare('INSERT INTO club_training_revisions(generation,club_key,revision,config_json,roster_hash,actor_id,reason,world_revision) VALUES(?,?,?,?,?,?,?,?)')
 .bind(e.world.generation,c.clubKey,c.revision,JSON.stringify(c),e.rosterHash,actor,reason,e.world.revision);
}
function view(c:TrainingConfiguration,e:Evidence){
 return {configuration:c,generation:e.world.generation,worldRevision:e.world.revision,rosterHash:e.rosterHash};
}
/** Read has no side effects; use committed read projection only when reconciled.
 * A missing/stale revision is reported pending system reconciliation. */
/** Internal prospective read evidence. The caller must execute all guards
 * in the same batch as any additional read projections before publishing. */
export async function prepareClubTrainingRead(db:Database,session:ClubSessionIdentity,clubKey:string,now:number){
 const e=await prepareTrainingReadEvidence(db,session,clubKey,now),row=await latest(db,e.world.generation,clubKey),c=currentConfiguration(row,clubKey,e);
 return {e,c,committedRevision:row?.revision??null,needsReconciliation:!row||row.revision!==c.revision,
  guards:[...e.guards,revisionGuard(db,e.world.generation,clubKey,row)]};
}
export async function readClubTrainingConfiguration(db:Database,session:ClubSessionIdentity,clubKey:string,now:number){
 const p=await prepareClubTrainingRead(db,session,clubKey,now);
 await db.batch(p.guards);
 return {...view(p.c,p.e),needsReconciliation:p.needsReconciliation};
}
export async function reconcileClubTrainingConfiguration(db:Database,clubKey:string){
 const e=await prepareSystemTrainingEvidence(db,clubKey,await readWorld(db)),row=await latest(db,e.world.generation,clubKey),c=currentConfiguration(row,clubKey,e);
 await db.batch([...e.guards,revisionGuard(db,e.world.generation,clubKey,row),...(!row||row.revision!==c.revision?[insertRevision(db,e,c,null,row?'reconcile':'initialize')]:[])]);
 return view(c,e);
}
/** D13-I07 recovery boundary. These are private system entry points, not
 * HTTP handlers or a calendar scheduler. The caller must pass the committed
 * world observed after an authoritative operation; stale work fails closed.
 * Current D12-F4/#943 compatibility does NOT allow changing contracts or
 * prospective state while an unresolved destination is pinned. We never
 * alter a frozen input or unblock a legacy contract fence here. */
export const TRAINING_RECONCILIATION_PAGE_SIZE=4;
const sameWorld=(a:WorldV1,b:WorldV1)=>a.generation===b.generation&&a.revision===b.revision&&a.seasonNumber===b.seasonNumber&&a.day===b.day&&a.phase===b.phase;
async function prepareLifecycleScope(db:Database,expected:WorldV1){
 const current=await readWorld(db);
 check(sameWorld(current,expected),'stale training lifecycle world');
 const scope=await prepareTrainingLifecycleScope(db,current);
 // A completed destination is still awaiting consumption by the clock.
 // Do not infer completion of the lifecycle boundary from its phase alone.
 const guards=[...scope.guards,
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM opening_world_staging)',[]),
  abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_events WHERE generation=?
   AND (phase<>'Completed' OR season>? OR (season=? AND day>?)))`,[current.generation,current.seasonNumber,current.seasonNumber,current.day])];
 return {...scope,guards};
}
async function reconcileLifecycleSelection(db:Database,scope:Awaited<ReturnType<typeof prepareLifecycleScope>>,clubs:readonly string[]){
 const statements:Statement[]=[...scope.guards],results:{clubKey:string;revision:number;changed:boolean;members:number}[]=[];
 for(const clubKey of clubs){
  const e=await prepareLifecycleTrainingEvidence(db,scope,clubKey);
  const row=await latest(db,e.world.generation,clubKey),c=currentConfiguration(row,clubKey,e);
  const changed=!row||row.revision!==c.revision;
  statements.push(...e.guards,revisionGuard(db,e.world.generation,clubKey,row));
  if(changed)statements.push(insertRevision(db,e,c,null,row?'reconcile':'initialize'));
  results.push({clubKey,revision:c.revision,changed,members:c.assignments.length});
 }
 // One batch per bounded page. Every exact roster, revision and boundary
 // guard is evaluated in the mutation batch; a late failure rolls back
 // all its revisions. Replaying a page is a no-op if already reconciled.
 await db.batch([...new Set(statements)]);
 return results;
}
/** For a committed membership/cap event: reconcile only affected clubs;
 * no per-player writes and no actor-dependent AI behavior. */
export async function reconcileTrainingLifecycleClubs(db:Database,expected:WorldV1,clubKeys:readonly string[]){
 check(Array.isArray(clubKeys)&&clubKeys.length>=1&&clubKeys.length<=TRAINING_RECONCILIATION_PAGE_SIZE&&new Set(clubKeys).size===clubKeys.length,'invalid training lifecycle selection');
 const scope=await prepareLifecycleScope(db,expected);
 check(clubKeys.every(k=>scope.clubs.includes(k)),'inactive training lifecycle club');
 return reconcileLifecycleSelection(db,scope,[...clubKeys].sort());
}
/** Recovery/initialization sweep. Cursor belongs to one exact world, may be
 * restarted from null after a stale boundary; no durable second queue/store.
 * The active set includes AI and empty clubs. No automatic world advance. */
export async function reconcileTrainingLifecyclePage(db:Database,expected:WorldV1,afterClubKey:string|null=null,limit=TRAINING_RECONCILIATION_PAGE_SIZE){
 check(Number.isSafeInteger(limit)&&limit>=1&&limit<=TRAINING_RECONCILIATION_PAGE_SIZE,'invalid training lifecycle page size');
 const scope=await prepareLifecycleScope(db,expected);
 check(afterClubKey===null||scope.clubs.includes(afterClubKey),'invalid training lifecycle cursor');
 const offset=afterClubKey===null?0:scope.clubs.indexOf(afterClubKey)+1;
 const selected=scope.clubs.slice(offset,offset+limit);
 const clubs=await reconcileLifecycleSelection(db,scope,selected);
 return {world:scope.world,totalClubs:scope.clubs.length,clubs,nextClubKey:offset+selected.length<scope.clubs.length?selected.at(-1)!:null};
}
export type TrainingSaveExpectation=Readonly<{generation:string;worldRevision:number;rosterHash:string}>;
/** Whole-config Save: #855 session + effective-Coach proof, exact roster,
 * current revision and draft world/roster expectation. Frozen sessions are
 * immutable references to older revisions, so a save cannot alter their input.
 * A stale roster requires reconcile/reload, never silently restores departures. */
export async function saveClubTrainingConfiguration(db:Database,session:ClubSessionIdentity,clubKey:string,now:number,expected:TrainingSaveExpectation,draft:TrainingConfiguration){
 const e=await prepareTrainingSaveEvidence(db,session,clubKey,now);
 check(expected.generation===e.world.generation&&expected.worldRevision===e.world.revision&&expected.rosterHash===e.rosterHash,'stale training draft');
 const row=await latest(db,e.world.generation,clubKey),c=currentConfiguration(row,clubKey,e);
 if(!row||row.revision!==c.revision)throw Error('training configuration requires reconciliation');
 const next=prepareTrainingConfigurationSave(c,draft,e.roster);
 await db.batch([...e.guards,revisionGuard(db,e.world.generation,clubKey,row),...(next.revision===c.revision?[]:[insertRevision(db,e,next,session.actor.id,'coach-save')])]);
 return view(next,e);
}
/** Atomic D13 write, using the same canonical repository as isolated Save.
 * Prepared evidence comes only from the server. Receipt is paired with the
 * revision in one batch; no-op creates evidence but no new revision. */
export async function commitPreparedTrainingSave(db:Database,session:ClubSessionIdentity,p:Awaited<ReturnType<typeof prepareClubTrainingRead>>,next:TrainingConfiguration,cutoffGuard:Statement,requestKeyHash:string,requestHash:string){
 const {e,c}=p,w=e.world;
 check(e.canEdit&&!p.needsReconciliation&&p.committedRevision===c.revision,'invalid prepared training save');
 check(next.clubKey===c.clubKey&&(next.revision===c.revision||next.revision===c.revision+1),'invalid prepared training revision');
 await db.batch([...p.guards,cutoffGuard,
  abortUnless(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM progression_daily_events WHERE generation=? AND phase<>'Completed')",[w.generation]),
  ...(next.revision===c.revision?[]:[insertRevision(db,e,next,session.actor.id,'coach-save')]),
  db.prepare('INSERT INTO club_training_save_receipts(generation,club_key,actor_id,request_key_hash,request_hash,base_revision,result_revision,world_revision) VALUES(?,?,?,?,?,?,?,?)')
   .bind(w.generation,c.clubKey,session.actor.id,requestKeyHash,requestHash,c.revision,next.revision,w.revision)]);
}
/** Canonical prospective cutoff, not a persisted session. Source roster,
 * existing revision and next-effective affiliation are captured together.
 * Reconciliation here never changes the current Coach configuration. */
/** Internal prospective club evidence; scoped to the calling bounded page.
 * Never cached across requests or used without re-running its exact guards. */
export async function prepareDestinationTrainingClub(db:Database,clubKey:string,source:WorldV1){
 const boundary=nextDailyBoundary(source);
 const e=await prepareDestinationTrainingEvidence(db,clubKey,boundary.source);
 const row=await latest(db,source.generation,clubKey),c=currentConfiguration(row,clubKey,e);
 const candidateHash=await progressionDomainDigest('destinationTrainingCandidate',e.domainVersion,[boundary.eventId,source.revision,clubKey,row?.revision??null,row?.config_json??null,e.rosterHash,JSON.stringify(c),e.rosterFacts]);
 const guards=[...e.guards,revisionGuard(db,source.generation,clubKey,row)];
 await db.batch(guards);
 return {e,c,candidateHash,guards,sourceRevision:row?.revision??null,sourceConfigJson:row?.config_json??null};
}
export async function destinationTrainingMember(club:Awaited<ReturnType<typeof prepareDestinationTrainingClub>>,playerId:number){
 const {e,c,candidateHash,guards,sourceRevision,sourceConfigJson}=club;
 const memberIndex=e.rosterFacts.findIndex(f=>f.player_id===playerId);
 if(memberIndex<0)throw Error('player not in destination training roster');
 const fact=e.rosterFacts[memberIndex],roster=e.roster[memberIndex];
 const assignment=c.assignments.find(a=>a.playerId===playerId),group=c.groups.find(g=>g.id===assignment?.groupId);
 if(!assignment||!group||assignment.affiliationEpisode!==roster.affiliationEpisode)throw Error('invalid destination training assignment');
 const input:FrozenTrainingInput={kind:'eligible',program:group.program,individual:assignment.individual};
 const member:Member={playerId,contractId:fact.contract_id,affiliationEpisode:roster.affiliationEpisode,payloadHash:await progressionDomainDigest('trainingPlayer',e.domainVersion,[fact.payload_json])};
 return {input,member,candidateHash,configuration:c,guards,sourceRevision,sourceConfigJson};
}
export async function prepareDestinationTrainingInput(db:Database,clubKey:string,playerId:number,source:WorldV1){
 return destinationTrainingMember(await prepareDestinationTrainingClub(db,clubKey,source),playerId);
}
const frozen=(db:Database,g:string,c:string,s:number,d:number)=>db.prepare(`SELECT f.*,r.config_json FROM club_training_frozen_sessions f
 JOIN club_training_revisions r ON r.generation=f.generation AND r.club_key=f.club_key AND r.revision=f.config_revision
 WHERE f.generation=? AND f.club_key=? AND f.season=? AND f.day=?`).bind(g,c,s,d).first<FreezeRow>();
async function frozenHash(domainVersion:DeterministicDomainVersion,g:string,c:string,s:number,d:number,w:number,v:number,config:string,members:string){
 return progressionDomainDigest('trainingFreeze',domainVersion,[g,c,s,d,w,v,config,members]);
}
/** Internal isolated cutoff, one immutable session per club and day. Reuse an
 * existing freeze even after coach Save; never re-freeze a past session.
 * The current clock is checked; F4 will own global admission/manifest. */
export async function freezeIsolatedClubTraining(db:Database,clubKey:string,boundary:Boundary){
 check(isTrainingDay(boundary.day),'not a training day');
 const existing=await frozen(db,boundary.generation,clubKey,boundary.season,boundary.day);
 if(existing){check(existing.world_revision===boundary.revision,'conflicting training cutoff');return {freezeHash:existing.freeze_hash,configRevision:existing.config_revision};}
 const world=await readWorld(db);
 check(world.phase==='active'&&world.generation===boundary.generation&&world.revision===boundary.revision&&world.seasonNumber===boundary.season&&world.day===boundary.day,'stale training cutoff');
 const e=await prepareSystemTrainingEvidence(db,clubKey,world),row=await latest(db,world.generation,clubKey),c=currentConfiguration(row,clubKey,e);
 const members:Member[]=await Promise.all(e.rosterFacts.map(async (fact,i)=>({playerId:fact.player_id,contractId:fact.contract_id,affiliationEpisode:e.roster[i].affiliationEpisode,payloadHash:await progressionDomainDigest('trainingPlayer',e.domainVersion,[fact.payload_json])})));
 const config=JSON.stringify(c),memberJson=JSON.stringify(members),hash=await frozenHash(e.domainVersion,world.generation,clubKey,boundary.season,boundary.day,world.revision,c.revision,config,memberJson);
 const writes:Statement[]=[...e.guards,revisionGuard(db,world.generation,clubKey,row),...(!row||row.revision!==c.revision?[insertRevision(db,e,c,null,row?'reconcile':'initialize')]:[]),
  db.prepare('INSERT INTO club_training_frozen_sessions(generation,club_key,season,day,world_revision,config_revision,members_json,freeze_hash) VALUES(?,?,?,?,?,?,?,?)').bind(world.generation,clubKey,boundary.season,boundary.day,world.revision,c.revision,memberJson,hash)];
 try{await db.batch(writes);}catch(error){
  const winner=await frozen(db,world.generation,clubKey,boundary.season,boundary.day);
  if(winner&&winner.world_revision===boundary.revision)return {freezeHash:winner.freeze_hash,configRevision:winner.config_revision};
  throw error;
 }
 return {freezeHash:hash,configRevision:c.revision};
}
/** Resolve the immutable server-owned input and receipt binding. No caller
 * supplied program, individual mode, player attributes or eligibility flag. */
export async function readFrozenTrainingInput(db:Database,clubKey:string,playerId:number,boundary:Boundary){
 const f=await frozen(db,boundary.generation,clubKey,boundary.season,boundary.day);
 if(!f||f.world_revision!==boundary.revision)throw Error('missing or conflicting training freeze');
 const {progressionVersion:domainVersion}=await readDeterministicGenerationDomains(db,f.generation);
 check(f.freeze_hash===await frozenHash(domainVersion,f.generation,f.club_key,f.season,f.day,f.world_revision,f.config_revision,f.config_json,f.members_json),'corrupt training freeze');
 const members=JSON.parse(f.members_json) as Member[],matches=members.filter(m=>m.playerId===playerId);
 if(matches.length!==1)throw Error('player not in frozen training roster');
 const member=matches[0],c=JSON.parse(f.config_json) as TrainingConfiguration;
 const assignment=c.assignments.find(a=>a.playerId===playerId),group=c.groups.find(g=>g.id===assignment?.groupId);
 if(!assignment||!group||assignment.affiliationEpisode!==member.affiliationEpisode)throw Error('invalid frozen training assignment');
 const input:FrozenTrainingInput={kind:'eligible',program:group.program,individual:assignment.individual};
 const guards=[abortUnless(db,'SELECT 1 FROM club_training_frozen_sessions WHERE generation=? AND club_key=? AND season=? AND day=? AND world_revision=? AND config_revision=? AND members_json=? AND freeze_hash=?',[f.generation,f.club_key,f.season,f.day,f.world_revision,f.config_revision,f.members_json,f.freeze_hash]),abortUnless(db,`SELECT 1 FROM ${CURRENT_PLAYER_CONTRACTS_SQL} a WHERE a.player_id=? AND a.club_key=? AND a.contract_id=?`,[playerId,clubKey,member.contractId])];
 return {input,member,freezeHash:f.freeze_hash,guards,link:(eventId:string)=>db.prepare('INSERT INTO player_training_applied_sessions(player_id,event_id,generation,club_key,season,day,freeze_hash) VALUES(?,?,?,?,?,?,?)').bind(playerId,eventId,f.generation,f.club_key,f.season,f.day,f.freeze_hash)};
}
