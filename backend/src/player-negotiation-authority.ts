/** #777 PC-F1: internal authority proofs on the existing day-tick schema.
 * Not a command, HTTP route, mandate acquisition path or economic operation.
 * Ordered intraday intervals and future terms remain a separate schema gate. */
import {ApiError} from './errors.ts';
import type {Database,Statement} from './database.ts';
import {readWorld} from './world-repository.ts';
import {abortUnless} from './atomic-guard.ts';
import {clubSessionGuard,prepareClubCapabilityGuard,type ClubSessionIdentity} from './club-role-authority.ts';

const unavailable=()=>new ApiError(503,'player_mandate_authority_unavailable');
const denied=()=>new ApiError(403,'player_negotiation_forbidden');
const worldSql='SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND season_number=? AND day=? AND phase=?';
const evidenceSql=`SELECT p.id AS player_id,p.world_generation AS player_generation,
 m.id AS mandate_id,m.world_generation AS mandate_generation,m.account_id,
 m.start_tick,m.end_tick,m.acquired_at_ms,m.acquisition_key,
 a.id AS owner_id,CASE WHEN a.status='active' AND a.email_verified_at IS NOT NULL THEN 1 ELSE 0 END AS eligible
 FROM generated_players p
 LEFT JOIN player_agent_mandates m ON m.player_id=p.id AND (m.end_tick IS NULL OR m.end_tick>?)
 LEFT JOIN player_accounts a ON a.id=m.account_id
 WHERE p.id=? AND p.world_generation=? AND json_extract(p.payload_json,'$.career_status')='active'`;
const keys=['player_id','player_generation','mandate_id','mandate_generation','account_id','start_tick','end_tick','acquired_at_ms','acquisition_key','owner_id','eligible'] as const;
type Evidence={player_id:number;player_generation:string;mandate_id:number|null;mandate_generation:string|null;
 account_id:string|null;start_tick:number|null;end_tick:number|null;acquired_at_ms:number|null;acquisition_key:string|null;owner_id:string|null;eligible:number};
export type PlayerRepresentationAuthority =
 | {kind:'ai'}
 | {kind:'human';mandateId:number;accountId:string;canAct:boolean};

/** Read-only private evidence. A disabled owner retains the mandate; it must
 * never be treated as an AI representative. Unexpected overlapping/future
 * intervals fail closed until the ordered temporal schema is approved. */
export async function readPlayerRepresentationAuthority(db:Database,playerId:number){
 if(!Number.isSafeInteger(playerId)||playerId<1)throw new ApiError(422,'invalid_player');
 const world=await readWorld(db);
 const tick=world.seasonNumber===0?0:(world.seasonNumber-1)*56+Math.max(world.day,1)-1;
 if(!Number.isSafeInteger(tick)||tick<0)throw unavailable();
 const worldArgs=[world.generation,world.revision,world.seasonNumber,world.day,world.phase];
 const args=[tick,playerId,world.generation];
 const worldGuard=abortUnless(db,worldSql,worldArgs);
 let rows:Record<string,unknown>[];
 try{rows=(await db.batch([worldGuard,db.prepare(evidenceSql).bind(...args)]))[1].results}
 catch{throw unavailable()}
 if(rows.length===0)throw denied();
 if(rows.length!==1||keys.some(k=>!Object.hasOwn(rows[0],k)))throw unavailable();
 const row=rows[0] as Evidence;
 if(row.player_id!==playerId||row.player_generation!==world.generation)throw unavailable();
 let representation:PlayerRepresentationAuthority;
 if(row.mandate_id===null){
  if(keys.slice(3,10).some(k=>row[k]!==null)||row.eligible!==0)throw unavailable();
  representation={kind:'ai'};
 }else{
  if(!Number.isSafeInteger(row.mandate_id)||row.mandate_id<1||row.mandate_generation!==world.generation||
   typeof row.account_id!=='string'||!row.account_id||row.owner_id!==row.account_id||
   !Number.isSafeInteger(row.start_tick)||row.start_tick!<0||row.start_tick!>tick||
   row.end_tick!==null||!Number.isSafeInteger(row.acquired_at_ms)||row.acquired_at_ms!<=0||
   typeof row.acquisition_key!=='string'||!row.acquisition_key||![0,1].includes(row.eligible))throw unavailable();
  representation={kind:'human',mandateId:row.mandate_id,accountId:row.account_id,canAct:row.eligible===1};
 }
 // IS compares nulls as well as exact values. Recheck cardinality to reject
 // stale/ambiguous evidence rather than trusting a previously read owner.
 const exact=abortUnless(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM (${evidenceSql}))=1 AND EXISTS(
 SELECT 1 FROM (${evidenceSql}) e WHERE ${keys.map(k=>'e.'+k+' IS ?').join(' AND ')})`,
 [...args,...args,...keys.map(k=>row[k])]);
 return {world,representation,guards:[worldGuard,exact] as Statement[]};
}

/** Future negotiation callers must verify Origin/CSRF before this helper and
 * include all returned guards in the final atomic batch. Session time is UTC
 * seconds (the canonical #855 interface), not the signing timestamp in ms. */
export async function prepareAgentNegotiationGuard(db:Database,session:ClubSessionIdentity,playerId:number,now:number){
 if(!Number.isSafeInteger(now)||now<=0)throw denied();
 const proof=await readPlayerRepresentationAuthority(db,playerId);
 const rep=proof.representation;
 if(rep.kind!=='human'||!rep.canAct||rep.accountId!==session.actor.id)throw denied();
 return {world:proof.world,mandateId:rep.mandateId,guards:[clubSessionGuard(db,session,now),...proof.guards]};
}

/** The President's existing capability is the only club-side human authority.
 * A Coach-only account never obtains club-contracts through this adapter. */
export function preparePresidentNegotiationGuard(db:Database,session:ClubSessionIdentity,clubKey:string,now:number){
 return prepareClubCapabilityGuard(db,session,clubKey,'club-contracts',now);
}
