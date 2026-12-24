/** #822: public, read-only contract facts. No negotiation or recipient data. */
import {ApiError} from './errors.ts';
import type {Database} from './database.ts';
import {readWorld} from './world-repository.ts';
import type {WorldV1} from './types.ts';
import {assertOpeningPublished} from './opening-world-publication.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL} from './effective-player-contracts.mjs';
import {CONTRACT_POLICY,accruedSalary} from './player-contract-policy.ts';
import {PUBLIC_EFFECTIVE_SALARY_SQL,PUBLIC_EFFECTIVE_END_SQL,publicSalaryFact} from './public-signed-term-read.ts';

const DAYS=CONTRACT_POLICY.earningDays;
interface ContractRow {
 career_status:string;contract_id:number|null;club_key:string|null;
 signed_at_ms:number|null;start_tick:number|null;end_tick:number|null;
 duration_seasons:number|null;signed_salary_cc:number|null;effective_salary_cc:number|null;
 paid_cc:number;policy_version:string|null;
}
const unavailable=()=>new ApiError(503,'player_contract_unavailable');
const valid=(n:unknown,min=0):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min;

/** Current contract uses the same sporting resolver as the public roster.
 * A genuine future signed term may be displayed separately from current affiliation.
 * Payment totals are for this contract and earning season, not recipient allocations.
 */
export async function readPublicPlayerContract(db:Database,playerId:number){
 if(!valid(playerId,1))throw new ApiError(422,'invalid_public_request');
 const before=await readWorld(db);await assertOpeningPublished(db);
 const result=await readPublicPlayerContractAtWorld(db,playerId,before);
 await assertOpeningPublished(db);const after=await readWorld(db);
 if(after.generation!==before.generation||after.revision!==before.revision)throw new ApiError(409,'stale_world');
 return result;
}

/** Internal projection within the caller's publication/revision fence. */
export async function readPublicPlayerContractAtWorld(db:Database,playerId:number,before:WorldV1,effectiveContractId?:number|null){
 const first=Math.max(0,(before.seasonNumber-1)*DAYS);
 const completed=first+before.day;
 const tick=first+Math.max(before.day,1)-1;
 // A detail caller already resolved the effective term in its profile query.
 const reuseEffective=effectiveContractId!==undefined;
 const effectiveJoin=reuseEffective?'':`LEFT JOIN ${CURRENT_PLAYER_CONTRACTS_SQL} effective ON effective.player_id=p.id`;
 const effectiveId=reuseEffective?'?':'effective.contract_id';
 const args=reuseEffective?[effectiveContractId,tick,playerId]:[tick,playerId];
 const row=await db.prepare(`SELECT json_extract(p.payload_json,'$.career_status') AS career_status,
 c.id AS contract_id,c.club_key,c.signed_at_ms,c.start_tick,
 ${PUBLIC_EFFECTIVE_END_SQL} AS end_tick,
 c.duration_seasons,c.policy_version,c.annual_salary_cc AS signed_salary_cc,
 ${PUBLIC_EFFECTIVE_SALARY_SQL} AS effective_salary_cc,
 COALESCE((SELECT SUM(pc.due_cc-pc.outstanding_cc)
 FROM payroll_claim_outstanding pc JOIN payroll_runs pr ON pr.id=pc.run_id
 WHERE pc.contract_id=c.id AND pr.generation=w.generation AND pr.season=w.season_number),0) AS paid_cc
 FROM generated_players p CROSS JOIN world_state w
 ${effectiveJoin}
 LEFT JOIN player_signed_contracts c ON c.id=COALESCE(${effectiveId},(
 SELECT pending.id FROM player_signed_contracts pending WHERE pending.player_id=p.id
 AND pending.world_generation=w.generation AND pending.closed_tick IS NULL
 AND pending.start_tick>? AND json_extract(p.payload_json,'$.career_status')='active'))
 WHERE w.id=1 AND p.id=?`).bind(...args).first<ContractRow>();
 if(!row)throw new ApiError(404,'player_not_found');
 const base={schemaVersion:1,playerId,season:before.seasonNumber,day:before.day};
 if(row.career_status==='retired')return {...base,status:'retired',contract:null};
 if(row.career_status!=='active')return {...base,status:'unavailable',contract:null};
 if(row.contract_id===null)return {...base,status:'free_agent',contract:null};
 const {contract_id,club_key,signed_at_ms,start_tick,end_tick,duration_seasons,signed_salary_cc,effective_salary_cc,paid_cc,policy_version}=row;
 if(!valid(contract_id,1)||typeof club_key!=='string'||!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(club_key)
 ||!valid(signed_at_ms,1)||!valid(start_tick)||!valid(end_tick)||end_tick<=start_tick
 ||!valid(duration_seasons,1)||duration_seasons>3||!valid(signed_salary_cc,1)||!valid(effective_salary_cc,1)||!valid(paid_cc))throw unavailable();
 const pending=before.seasonNumber===0||before.day===0||start_tick>tick;
 const origin=Math.max(first,start_tick);
 const elapsed=pending?0:Math.max(0,Math.min(completed,end_tick)-origin);
 const earnedBaseCc=accruedSalary(effective_salary_cc,elapsed);
 if(paid_cc>earnedBaseCc)throw unavailable();
 return {...base,status:pending?'signed_pending':'under_contract',contract:{
  clubKey:club_key,signedAt:new Date(signed_at_ms).toISOString(),startTick:start_tick,endTick:end_tick,
  durationSeasons:duration_seasons,remainingDays:Math.max(0,end_tick-Math.max(completed,start_tick)),
  ...publicSalaryFact('signedSalary',signed_salary_cc,policy_version),...publicSalaryFact('currentSeasonalSalary',effective_salary_cc,policy_version),
  earnedThisSeasonBaseCc:earnedBaseCc,paidThisSeasonBaseCc:paid_cc
 }};
}

/** #579: genuine signing events including closed terms; never infer from affiliations. */
export async function readPublicPlayerContractHistory(db:Database,playerId:number){
 if(!valid(playerId,1))throw new ApiError(422,'invalid_public_request');
 const before=await readWorld(db);await assertOpeningPublished(db);
 const exists=await db.prepare('SELECT id FROM generated_players WHERE id=?').bind(playerId).first<{id:number}>();
 if(!exists)throw new ApiError(404,'player_not_found');
 const rows=(await db.prepare('SELECT c.id,c.club_key,c.duration_seasons,c.signed_at_ms,c.start_tick,c.scheduled_end_tick FROM player_signed_contracts c WHERE c.player_id=? ORDER BY c.signed_at_ms DESC,c.id DESC').bind(playerId).all<{id:number;club_key:string;duration_seasons:number;signed_at_ms:number;start_tick:number;scheduled_end_tick:number}>()).results;
 await assertOpeningPublished(db);const after=await readWorld(db);
 if(after.generation!==before.generation||after.revision!==before.revision)throw new ApiError(409,'stale_world');
 const seen=new Set<number>();
 const contracts=rows.map(row=>{
  if(!valid(row.id,1)||seen.has(row.id)||typeof row.club_key!=='string'||!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(row.club_key)
   ||!valid(row.duration_seasons,1)||row.duration_seasons>3||!valid(row.signed_at_ms,1)||!Number.isFinite(new Date(row.signed_at_ms).getTime()))throw unavailable();
  // History records the term as signed, not a later release or retirement adjustment.
  if(!valid(row.start_tick)||!valid(row.scheduled_end_tick,1)||row.scheduled_end_tick<=row.start_tick)throw unavailable();
  const startSeason=Math.floor(row.start_tick/DAYS)+1,expirySeason=Math.ceil(row.scheduled_end_tick/DAYS);
  if(expirySeason-startSeason+1!==row.duration_seasons)throw unavailable();
  const signedAt=new Date(row.signed_at_ms).toISOString();
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(signedAt))throw unavailable();
  seen.add(row.id);
  return {id:row.id,clubKey:row.club_key,startSeason,expirySeason,durationSeasons:row.duration_seasons,signedAt};
 });
 return {schemaVersion:1,playerId,status:contracts.length?'available':'empty',contracts};
}
