/** #613: official authenticated V2 administrative clock. */
/** Advance only after every current-day milestone has its own completed receipt. */
import {ApiError} from './errors.ts';
import {hashText,type AdminSession} from './auth.ts';
import type {Database} from './database.ts';
import {parsePrepareRequest,parseIdempotencyKey,type PrepareRequest} from './command-contract.ts';
import {abortUnless,sessionGuard,replay,type Outcome} from './command-guards.ts';
import {readWorld} from './world-repository.ts';
import {proposeAdministrativeMilestones,proposeEndSeasonMilestones,proposeRewardMilestones,assertAdministrativeDayComplete} from './domain/calendar/admin-calendar-policy.ts';
import {prepareOrderedFirstCutoff,prepareOrderedNextCutoff,prepareOrderedSeasonOpeningCutoff} from './ordered-cutoff-chain.ts';
import {planAdministrativeAdvanceLineupV1,type AdvanceEventRow} from './admin-calendar-advance-plan-lineup-v1.ts';

export async function advanceAdministrativeClockLineupV1(db:Database,session:AdminSession,action:'start'|'advance',input:PrepareRequest,keyInput:string,now:number):Promise<Outcome>{
 return executeAdministrativeClock(db,session,action,input,keyInput,now);
}

/** Source-only cutover entry point. Production callers use the ordinary clock. */
export async function startAdministrativeClockWithOrderedCutoff(
 db:Database,session:AdminSession,input:PrepareRequest,keyInput:string,now:number,baselineDigest:string,expectedBoundaryDigest?:string
):Promise<Outcome>{
 if(!/^[a-f0-9]{64}$/.test(baselineDigest))throw new ApiError(409,'calendar_event_prerequisites');
 if(expectedBoundaryDigest!==undefined&&!/^[a-f0-9]{64}$/.test(expectedBoundaryDigest))throw new ApiError(409,'calendar_event_prerequisites');
 return executeAdministrativeClock(db,session,'start',input,keyInput,now,baselineDigest,expectedBoundaryDigest);
}

/** Source-only ordered variant of the ordinary administrative advance. */
export async function advanceAdministrativeClockWithOrderedCutoff(
 db:Database,session:AdminSession,input:PrepareRequest,keyInput:string,now:number,baselineDigest:string
):Promise<Outcome>{
 if(!/^[a-f0-9]{64}$/.test(baselineDigest))throw new ApiError(409,'calendar_event_prerequisites');
 return executeAdministrativeClock(db,session,'advance',input,keyInput,now,baselineDigest);
}

async function executeAdministrativeClock(
 db:Database,session:AdminSession,action:'start'|'advance',input:PrepareRequest,keyInput:string,now:number,baselineDigest?:string,expectedBoundaryDigest?:string
):Promise<Outcome>{
 const cmd=parsePrepareRequest(input),key=parseIdempotencyKey(keyInput);
 if(!Number.isSafeInteger(now)||now<=0)throw new ApiError(503,'calendar_event_unavailable');
 const name=action==='start'?'start-admin-calendar-v1':'advance-admin-calendar-v1';
 const hash=await hashText(JSON.stringify({command:name,actor:session.actor.id,...cmd,...(baselineDigest===undefined?{}:{baselineDigest}),...(expectedBoundaryDigest===undefined?{}:{expectedBoundaryDigest})}));
 const saved=await replay(db,session,cmd,key,hash,now);if(saved)return saved;
 const world=await readWorld(db);
 if(world.generation!==cmd.expectedGeneration||world.revision!==cmd.expectedRevision)throw new ApiError(409,'stale_world');
 const starting=action==='start'&&world.phase==='preparing'&&world.day===0;
 const advancing=action==='advance'&&world.phase==='active'&&world.day>=1&&world.day<=12;
 if((world.seasonNumber<1||world.seasonNumber>1000000000)||world.revision===Number.MAX_SAFE_INTEGER||!(starting||advancing))throw new ApiError(409,'calendar_event_prerequisites');
 const rows=(await db.prepare('SELECT event_id,kind,scope,scheduled_day,event_order,status,completed_at,receipt_hash FROM season_admin_events WHERE season_number=? ORDER BY scheduled_day,event_order').bind(world.seasonNumber).all<AdvanceEventRow>()).results;
 const events=rows.map(r=>({id:r.event_id,kind:r.kind,scope:r.scope,day:r.scheduled_day,order:r.event_order,status:r.status}));
 const template=[...proposeAdministrativeMilestones(),...proposeEndSeasonMilestones(),...(events.some(e=>e.kind==='settle-rewards')?proposeRewardMilestones():[])];
 if(events.length!==template.length||events.some(e=>!template.some(t=>t.id===e.id&&t.kind===e.kind&&t.scope===e.scope)))throw new ApiError(409,'calendar_event_prerequisites');
 if(await db.prepare('SELECT season_number FROM season_calendars WHERE season_number=?').bind(world.seasonNumber).first()||
    await db.prepare('SELECT day FROM season_lineup_day_outcomes WHERE season_number=? LIMIT 1').bind(world.seasonNumber).first()||
    await db.prepare('SELECT public_match_id FROM match_lineup_result_receipts WHERE generation=? AND season_number=? LIMIT 1').bind(world.generation,world.seasonNumber).first()||
    await db.prepare('SELECT tie_id FROM season_knockout_ties WHERE season_number=? LIMIT 1').bind(world.seasonNumber).first())throw new ApiError(409,'calendar_event_prerequisites');
 assertAdministrativeDayComplete(events,world.day);
 const plan=await planAdministrativeAdvanceLineupV1(db,world,rows,world.day+1,now);
 const after={...world,phase:'active' as const,day:world.day+1,revision:world.revision+1};
 const operationId=crypto.randomUUID(),result:Outcome={world:after,operationId};
 try{
  const first=baselineDigest!==undefined&&starting&&expectedBoundaryDigest===undefined
   ?await prepareOrderedFirstCutoff(db,{...world,baselineDigest},now*1000):undefined;
  const next=baselineDigest!==undefined&&advancing
   ?await prepareOrderedNextCutoff(db,{...world,phase:'active'},baselineDigest,now*1000):undefined;
  const seasonal=baselineDigest!==undefined&&starting&&expectedBoundaryDigest!==undefined
   ?await prepareOrderedSeasonOpeningCutoff(db,{...world,baselineDigest},expectedBoundaryDigest,now*1000):undefined;
  await db.batch([
   sessionGuard(db,session,now),
   abortUnless(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND season_number=? AND phase=? AND day=?',[world.generation,world.revision,world.seasonNumber,world.phase,world.day]),
   abortUnless(db,'SELECT 1 WHERE (SELECT count(*) FROM season_admin_events WHERE season_number=?)=?',[world.seasonNumber,rows.length]),
   ...rows.map(r=>abortUnless(db,'SELECT 1 FROM season_admin_events WHERE season_number=? AND event_id=? AND kind=? AND scope=? AND scheduled_day=? AND event_order=? AND status=? AND completed_at IS ? AND receipt_hash IS ?',[world.seasonNumber,r.event_id,r.kind,r.scope,r.scheduled_day,r.event_order,r.status,r.completed_at,r.receipt_hash])),
   abortUnless(db,'SELECT 1 WHERE (SELECT count(*) FROM season_calendars WHERE season_number=?)=0',[world.seasonNumber]),
   abortUnless(db,'SELECT 1 WHERE (SELECT count(*) FROM season_lineup_day_outcomes WHERE season_number=?)=0',[world.seasonNumber]),
   abortUnless(db,'SELECT 1 WHERE (SELECT count(*) FROM match_lineup_result_receipts WHERE generation=? AND season_number=?)=0',[world.generation,world.seasonNumber]),
   abortUnless(db,'SELECT 1 WHERE (SELECT count(*) FROM season_knockout_ties WHERE season_number=?)=0',[world.seasonNumber]),
   ...plan.guards,
   ...(first?[first.beforeDayEntry]:seasonal?.beforeDayEntry??next?.beforeDayEntry??[]),
   ...plan.writes,
   db.prepare('UPDATE world_state SET phase=?,day=?,revision=revision+1 WHERE id=1 AND generation=? AND revision=?').bind(after.phase,after.day,world.generation,world.revision),
   ...(first?.afterDayEntry??seasonal?.afterDayEntry??next?.afterDayEntry??[]),
   db.prepare('INSERT INTO admin_operations(id,generation,idempotency_key,request_hash,account_id,command,expected_revision,resulting_revision,outcome_json,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').bind(operationId,world.generation,key,hash,session.actor.id,name,world.revision,after.revision,JSON.stringify(result),now),
  ]);
  return result;
 }catch{
  const winner=await replay(db,session,cmd,key,hash,now);if(winner)return winner;
  const current=await readWorld(db);
  if(current.generation!==world.generation||current.revision!==world.revision)throw new ApiError(409,'stale_world');
  throw new ApiError(503,'calendar_event_unavailable');
 }
}
