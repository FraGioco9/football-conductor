/** Protected Season1→2 preparation; HTTP/UI callers enforce Origin and CSRF. */
import type {Database} from './database.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import type {BaselineManifest} from './ordered-epoch-baseline.ts';
import {prepareOrderedBoundaryWriteCandidate} from './ordered-boundary-cohort.ts';
import {hashText,type AdminSession} from './auth.ts';
import {ApiError} from './errors.ts';
import {parsePrepareRequest,parseIdempotencyKey,type PrepareRequest} from './command-contract.ts';
import {abortUnless,sessionGuard,replay,type Outcome} from './command-guards.ts';
import {readWorld} from './world-repository.ts';
import {prepareCoachSeasonBoundaryGuards} from './club-coach-calendar-guards.ts';
import {loadQualifiedSeasonPreparationAuthority} from './qualified-season-authority.ts';
import {rewardCalendarEnrollment} from './reward-calendar-gate.ts';
import {loadApprovedSeasonTwoAuthority} from './season-two-initial-schedule.ts';
import {seasonTwoSourceGuards} from './season-snapshot-authority.ts';
import {proposeLifecycleTransition} from './domain/lifecycle/lifecycle-policy.ts';
import {canPrepareApprovedNextSeason,type TerminalMilestoneRow} from './domain/calendar/terminal-milestone-policy.ts';
export async function prepareSeasonTwo(db:Database,session:AdminSession,input:PrepareRequest,keyInput:string,now:number):Promise<Outcome>{
 return executeSeasonTwoPreparation(db,session,input,keyInput,now);
}
/** Source-only: caller supplies the approved epoch manifest, not closure or qualification facts.
 * Not routed. Existing migration HOLDs prohibit ordered writes. */
export async function prepareSeasonTwoWithOrderedBoundary(db:Database,session:AdminSession,input:PrepareRequest,keyInput:string,now:number,manifest:BaselineManifest):Promise<Outcome>{
 if(!manifest)throw new ApiError(409,'qualification_prerequisites');
 return executeSeasonTwoPreparation(db,session,input,keyInput,now,structuredClone(manifest));
}
async function executeSeasonTwoPreparation(db:Database,session:AdminSession,input:PrepareRequest,keyInput:string,now:number,manifest?:BaselineManifest):Promise<Outcome>{
 const cmd=parsePrepareRequest(input),key=parseIdempotencyKey(keyInput);
 if(!Number.isSafeInteger(now)||now<=0)throw new ApiError(503,'prepare_next_unavailable');
 const name='prepare-season-two-v2',hash=await hashText(JSON.stringify({command:name,actor:session.actor.id,...cmd,...(manifest?{orderedBaselineDigest:await canonicalHash(manifest)}:{})}));
 const saved=await replay(db,session,cmd,key,hash,now);if(saved)return saved;
 const world=await readWorld(db);
 if(world.generation!==cmd.expectedGeneration||world.revision!==cmd.expectedRevision)throw new ApiError(409,'stale_world');
 if(world.seasonNumber!==1||world.phase!=='closed'||world.day!==56)throw new ApiError(409,'qualification_prerequisites');
 const a=await loadApprovedSeasonTwoAuthority(db);
 if(a.world.generation!==world.generation||a.world.revision!==world.revision)throw new ApiError(409,'stale_world');
 const completion=(await db.prepare("SELECT event_id,kind,scope,scheduled_day,event_order,status,receipt_hash FROM season_admin_events WHERE season_number=1 AND event_id IN ('season:archive','season:close','season:next-prepare')").all<TerminalMilestoneRow>()).results;
 if(!canPrepareApprovedNextSeason(completion,a.sourceArchiveHash))
    throw new ApiError(409,'prepare_next_prerequisites');
 const snapshot=a.snapshot;
 const proposal=proposeLifecycleTransition(world,'prepare-next',{calendarComplete:true,drawsComplete:true,dueActivitiesComplete:true,resultsComplete:true,archiveComplete:true,nextSeasonSnapshotApproved:true});
 const result:Outcome={operationId:crypto.randomUUID(),world:proposal.after};
 const coachGuards=await prepareCoachSeasonBoundaryGuards(db,world);
 try{
  const ordered=manifest?await prepareOrderedBoundaryWriteCandidate(db,manifest,world,'season-boundary:'+world.seasonNumber,
   await canonicalHash(['contract-boundary-season-two-authority-v1',world,a.sourceArchiveHash,a.snapshotHash]),now*1000):undefined;
  await db.batch([
   sessionGuard(db,session,now),...coachGuards,
   abortUnless(db,"SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND season_number=1 AND phase='closed' AND day=56",[world.generation,world.revision]),
   ...seasonTwoSourceGuards(db,a),
   ...completion.map(e=>abortUnless(db,'SELECT 1 FROM season_admin_events WHERE season_number=1 AND event_id=? AND kind=? AND scope=? AND scheduled_day=? AND event_order=? AND status=? AND receipt_hash IS ?',[e.event_id,e.kind,e.scope,e.scheduled_day,e.event_order,e.status,e.receipt_hash])),
   abortUnless(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM season_admin_events WHERE season_number=1 AND status='scheduled' AND event_id<>'season:next-prepare')",[]),
   ...['seasons','season_calendars','season_draws','season_lineup_day_outcomes','match_lineup_result_receipts','season_knockout_ties','season_archives','season_admin_events','season_domestic_stages','season_archive_summaries'].map(table=>abortUnless(db,`SELECT 1 WHERE (SELECT count(*) FROM ${table} WHERE season_number=2)=0`,[])),
   ...(ordered?.beforeAging??[]),
   db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(?,?,?,?,?,?)').bind(2,world.generation,snapshot.participantsHash,snapshot.rulesHash,JSON.stringify(snapshot),now),
   db.prepare("UPDATE season_admin_events SET status='completed',completed_at=?,receipt_hash=? WHERE season_number=1 AND event_id='season:next-prepare' AND status='scheduled'").bind(now,a.snapshotHash),
   db.prepare("UPDATE world_state SET season_number=2,day=0,phase='preparing',revision=revision+1 WHERE id=1 AND generation=? AND revision=?").bind(world.generation,world.revision),
   ...(ordered?.afterAging??[]),
   db.prepare('INSERT INTO admin_operations(id,generation,idempotency_key,request_hash,account_id,command,expected_revision,resulting_revision,outcome_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(result.operationId,world.generation,key,hash,session.actor.id,name,world.revision,result.world.revision,JSON.stringify(result),now),
  ]);return result;
 }catch{
  const winner=await replay(db,session,cmd,key,hash,now);if(winner)return winner;
  const current=await readWorld(db);if(current.generation!==world.generation||current.revision!==world.revision)throw new ApiError(409,'stale_world');
  throw new ApiError(503,'prepare_next_unavailable');
 }
}

/** #884: protected S2+ preparation; the legacy S1→S2 receipt and replay
 * contract remain unchanged. No route or automatic funding is added here. */
export async function prepareQualifiedSeason(db:Database,session:AdminSession,input:PrepareRequest,keyInput:string,now:number):Promise<Outcome>{
 return executeQualifiedSeasonPreparation(db,session,input,keyInput,now);
}
/** Source-only: caller supplies the approved epoch manifest, not closure or qualification facts.
 * Not routed. Existing migration HOLDs prohibit ordered writes. */
export async function prepareQualifiedSeasonWithOrderedBoundary(db:Database,session:AdminSession,input:PrepareRequest,keyInput:string,now:number,manifest:BaselineManifest):Promise<Outcome>{
 if(!manifest)throw new ApiError(409,'qualification_prerequisites');
 return executeQualifiedSeasonPreparation(db,session,input,keyInput,now,structuredClone(manifest));
}
async function executeQualifiedSeasonPreparation(db:Database,session:AdminSession,input:PrepareRequest,keyInput:string,now:number,manifest?:BaselineManifest):Promise<Outcome>{
 const cmd=parsePrepareRequest(input),key=parseIdempotencyKey(keyInput);
 if(!Number.isSafeInteger(now)||now<=0)throw new ApiError(503,'prepare_next_unavailable');
 const name='prepare-qualified-season-v1',hash=await hashText(JSON.stringify({command:name,actor:session.actor.id,...cmd,...(manifest?{orderedBaselineDigest:await canonicalHash(manifest)}:{})}));
 const saved=await replay(db,session,cmd,key,hash,now);if(saved)return saved;
 const world=await readWorld(db);
 if(world.generation!==cmd.expectedGeneration||world.revision!==cmd.expectedRevision)throw new ApiError(409,'stale_world');
 if(world.seasonNumber<2||world.seasonNumber>=1000000000||world.phase!=='closed'||world.day!==56)throw new ApiError(409,'qualification_prerequisites');
 const source=world.seasonNumber,target=source+1;
 const a=await loadQualifiedSeasonPreparationAuthority(db,world);
 const completion=(await db.prepare("SELECT event_id,kind,scope,scheduled_day,event_order,status,receipt_hash FROM season_admin_events WHERE season_number=? AND event_id IN ('season:archive','season:close','season:next-prepare')").bind(source).all<TerminalMilestoneRow>()).results;
 if(!canPrepareApprovedNextSeason(completion,a.sourceArchiveHash))throw new ApiError(409,'prepare_next_prerequisites');
 const proposal=proposeLifecycleTransition(world,'prepare-next',{calendarComplete:true,drawsComplete:true,dueActivitiesComplete:true,resultsComplete:true,archiveComplete:true,nextSeasonSnapshotApproved:true});
 const result:Outcome={operationId:crypto.randomUUID(),world:proposal.after};
 const coachGuards=await prepareCoachSeasonBoundaryGuards(db,world);
 // A financially enrolled world must explicitly fund the next budget before
 // transition. The existing isolated sporting-only path stays opt-in.
 const rewardCountSql="SELECT COUNT(*) AS n FROM season_admin_events WHERE season_number=? AND kind='settle-rewards'";
 const priorRewards=await db.prepare(rewardCountSql).bind(source).first<{n:number}>();
 const enrollment=await rewardCalendarEnrollment(db,result.world);
 if(!priorRewards||![0,2].includes(priorRewards.n)||priorRewards.n===2&&!enrollment.enrolled)throw new ApiError(409,'reward_budget_invalid');
 try{
  const ordered=manifest?await prepareOrderedBoundaryWriteCandidate(db,manifest,world,'season-boundary:'+source,
   await canonicalHash(['contract-boundary-qualified-authority-v1',world,a.sourceArchiveHash,a.snapshotHash,priorRewards.n,enrollment.enrolled]),now*1000):undefined;
  await db.batch([
   sessionGuard(db,session,now),...coachGuards,
   abortUnless(db,"SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND season_number=? AND phase='closed' AND day=56",[world.generation,world.revision,source]),
   ...a.guards,...enrollment.guards,
   abortUnless(db,"SELECT 1 WHERE ("+rewardCountSql+")=?",[source,priorRewards.n]),
   ...completion.map(e=>abortUnless(db,'SELECT 1 FROM season_admin_events WHERE season_number=? AND event_id=? AND kind=? AND scope=? AND scheduled_day=? AND event_order=? AND status=? AND receipt_hash IS ?',[source,e.event_id,e.kind,e.scope,e.scheduled_day,e.event_order,e.status,e.receipt_hash])),
   abortUnless(db,"SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM season_admin_events WHERE season_number=? AND status='scheduled' AND event_id<>'season:next-prepare')",[source]),
   ...['seasons','season_calendars','season_draws','season_lineup_day_outcomes','match_lineup_result_receipts','season_knockout_ties','season_archives','season_admin_events','season_domestic_stages','season_archive_summaries','season_match_slots','season_knockout_match_slots','public_match_numbers','season_player_read_seals','season_club_read_projections','season_club_read_seals'].map(table=>abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ${table} WHERE season_number=?)`,[target])),
   ...(ordered?.beforeAging??[]),
   db.prepare('INSERT INTO seasons(season_number,generation,participants_hash,rules_hash,snapshot_json,created_at) VALUES(?,?,?,?,?,?)').bind(target,world.generation,a.snapshot.participantsHash,a.snapshot.rulesHash,JSON.stringify(a.snapshot),now),
   db.prepare("UPDATE season_admin_events SET status='completed',completed_at=?,receipt_hash=? WHERE season_number=? AND event_id='season:next-prepare' AND status='scheduled'").bind(now,a.snapshotHash,source),
   db.prepare("UPDATE world_state SET season_number=?,day=0,phase='preparing',revision=revision+1 WHERE id=1 AND generation=? AND revision=?").bind(target,world.generation,world.revision),
   ...(ordered?.afterAging??[]),
   db.prepare('INSERT INTO admin_operations(id,generation,idempotency_key,request_hash,account_id,command,expected_revision,resulting_revision,outcome_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(result.operationId,world.generation,key,hash,session.actor.id,name,world.revision,result.world.revision,JSON.stringify(result),now),
  ]);return result;
 }catch{
  const winner=await replay(db,session,cmd,key,hash,now);if(winner)return winner;
  const current=await readWorld(db);if(current.generation!==world.generation||current.revision!==world.revision)throw new ApiError(409,'stale_world');
  throw new ApiError(503,'prepare_next_unavailable');
 }
}
