/** Shared guarded transaction; local is the default, remote DEV is explicit. */
import type {Database} from '../src/database.ts';
import {abortUnless} from '../src/atomic-guard.ts';
import {parseWorldV1} from '../src/types.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL} from '../src/effective-player-contracts.mjs';
import {isFormationClubId,selectFormationClub} from '../src/player-formation-club.mjs';
import {prepareFormationBackfillPlan,formationPlanSchema,type FormationScope} from './formation-backfill-plan.mts';
import {readWorld} from '../src/world-repository.ts';
import {isDeepStrictEqual} from 'node:util';

type Plan=Awaited<ReturnType<typeof prepareFormationBackfillPlan>>;
type Row=Plan['records'][number];
const insist=(ok:unknown,message:string)=>{if(!ok)throw Error(message)};
const CHUNK=16;
export const REMOTE_FORMATION_CHUNK=128;
export function validateFormationPlan(value:unknown,scope:FormationScope='local'):Plan{
 const p=value as Plan;
 insist(p&&p.schema===formationPlanSchema(scope)&&p.localOnly===(scope==='local')&&p.applied===false&&p.sourceUnchanged===true&&p.unrelatedFieldsUnchanged===true,'invalid formation plan');
 parseWorldV1(p.world);
 insist(Array.isArray(p.records)&&p.records.length>0&&p.total===p.records.length,'invalid plan population');
 let last=0,preserved=0,withoutCurrentClub=0,eligible=0,canCurrent=0,mustCurrent=0;
 const fallbackCache=new Map<string,Set<string>>();
 for(const r of p.records){
  insist(r&&Number.isSafeInteger(r.id)&&r.id>last&&typeof r.batch_id==='string'&&typeof r.world_generation==='string'&&Number.isSafeInteger(r.entry_season)&&Number.isSafeInteger(r.created_at)&&typeof r.beforePayloadJson==='string'&&typeof r.afterPayloadJson==='string'&&isFormationClubId(r.formationClubId)&&(r.currentClubKey===null||isFormationClubId(r.currentClubKey)),'invalid plan row');
  last=r.id;
  const before=JSON.parse(r.beforePayloadJson),after=JSON.parse(r.afterPayloadJson);
  insist(before&&after&&typeof before==='object'&&typeof after==='object'&&!Array.isArray(before)&&!Array.isArray(after)&&before.id===r.id&&after.id===r.id&&typeof before.nationality==='string'&&before.nationality.length>0&&(before.secondary_nationality==null||typeof before.secondary_nationality==='string')&&after.formationClubId===r.formationClubId,'invalid payload identity');
  const {formationClubId:old,...rest}=before,{formationClubId:next,...updated}=after;
  insist(isDeepStrictEqual(rest,updated),'unrelated payload changed');
  if(old!=null){
   insist(isFormationClubId(old)&&old===next&&r.beforePayloadJson===r.afterPayloadJson,'existing formation identity changed');
   preserved++;continue;
  }
  // Check fallback membership without consuming randomness or reassigning.
  const key=JSON.stringify([before.nationality,before.secondary_nationality??null]);
  let possible=fallbackCache.get(key);
  if(!possible){possible=new Set(Array.from({length:320},(_,i)=>selectFormationClub({primaryNationality:before.nationality,secondaryNationality:before.secondary_nationality},()=> (i+0.5)/320)));fallbackCache.set(key,possible)}
  const fallback=possible.has(next);
  if(r.currentClubKey===null){withoutCurrentClub++;insist(fallback,'invalid free-agent fallback');continue}
  eligible++;
  const current=next===r.currentClubKey;
  insist(current||fallback,'invalid formation assignment');
  if(current)canCurrent++;
  if(!fallback)mustCurrent++;
 }
 const currentClub=Math.floor(eligible/2),random=p.total-preserved-currentClub;
 insist(mustCurrent<=currentClub&&currentClub<=canCurrent&&isDeepStrictEqual(p.counts,{preserved,currentClub,random,withoutCurrentClub}),'invalid plan distribution');
 return p;
}
const stateCondition=`SELECT 1 FROM world_state w WHERE w.id=1 AND w.schema_version=? AND w.generation=? AND w.revision=? AND w.season_number=? AND w.day=? AND w.phase=?
 AND (SELECT COUNT(*) FROM generated_players)=?
 AND NOT EXISTS(SELECT 1 FROM opening_world_staging)
 AND NOT EXISTS(SELECT 1 FROM progression_daily_events d WHERE d.generation=w.generation AND (d.phase<>'Completed' OR (d.source_revision=w.revision AND d.season=w.season_number AND d.day=w.day+1)))`;
function stateArgs(p:Plan){const w=p.world;return [w.schemaVersion,w.generation,w.revision,w.seasonNumber,w.day,w.phase,p.total]}
const input=`SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.batch_id') AS batch_id,
 json_extract(value,'$.world_generation') AS world_generation,json_extract(value,'$.entry_season') AS entry_season,
 json_extract(value,'$.created_at') AS created_at,json_extract(value,'$.currentClubKey') AS currentClubKey,
 json_extract(value,'$.formationClubId') AS formationClubId,json_extract(value,'$.beforePayloadJson') AS beforePayloadJson,
 json_extract(value,'$.afterPayloadJson') AS afterPayloadJson FROM json_each(?)`;
function matchCondition(which:'before'|'after',scope:FormationScope){
 const join=scope==='remote-dev'?'':`LEFT JOIN ${CURRENT_PLAYER_CONTRACTS_SQL} a ON a.player_id=j.id`;
 const clubMismatch=scope==='remote-dev'
  ? `(SELECT json_array(COUNT(*),MIN(a.club_key)) FROM ${CURRENT_PLAYER_CONTRACTS_SQL} a WHERE a.player_id=j.id) IS NOT json_array(CASE WHEN j.currentClubKey IS NULL THEN 0 ELSE 1 END,j.currentClubKey)`
  : 'a.club_key IS NOT j.currentClubKey';
 return `SELECT 1 WHERE NOT EXISTS(
 SELECT 1 FROM (${input}) j LEFT JOIN generated_players p ON p.id=j.id
 ${join}
 WHERE p.id IS NULL OR p.batch_id IS NOT j.batch_id OR p.world_generation IS NOT j.world_generation
 OR p.entry_season IS NOT j.entry_season OR p.created_at IS NOT j.created_at OR ${clubMismatch}
 OR p.payload_json IS NOT j.${which}PayloadJson
 OR json_remove(j.beforePayloadJson,'$.formationClubId') IS NOT json_remove(j.afterPayloadJson,'$.formationClubId')
 OR json_extract(j.afterPayloadJson,'$.formationClubId') IS NOT j.formationClubId
 OR (json_extract(j.beforePayloadJson,'$.formationClubId') IS NOT NULL AND j.beforePayloadJson IS NOT j.afterPayloadJson)
 OR (json_extract(j.beforePayloadJson,'$.formationClubId') IS NULL AND j.afterPayloadJson IS NOT json_set(j.beforePayloadJson,'$.formationClubId',j.formationClubId))
 )`;
}
function chunks(rows:Row[],scope:FormationScope){const result:string[]=[],size=scope==='remote-dev'?REMOTE_FORMATION_CHUNK:CHUNK;for(let i=0;i<rows.length;i+=size)result.push(JSON.stringify(rows.slice(i,i+size)));return result}
async function matches(db:Database,p:Plan,which:'before'|'after',scope:FormationScope){
 if(scope==='remote-dev'){
  // One read-only request for the entire exact-state comparison. It is not
  // the write fence: all these guards are repeated inside the atomic batch.
  const statements=[db.prepare(stateCondition).bind(...stateArgs(p)),
   ...chunks(p.records,scope).map(g=>db.prepare(matchCondition(which,scope)).bind(g))];
  const results=await db.batch(statements);
  return results.length===statements.length&&results.every(r=>r.results.length===1);
 }
 if(!await db.prepare(stateCondition).bind(...stateArgs(p)).first())return false;
 for(const group of chunks(p.records,scope))if(!await db.prepare(matchCondition(which,scope)).bind(group).first())return false;
 return true;
}
export async function inspectFormationApplication(db:Database,value:unknown,scope:FormationScope='local'){
 const p=validateFormationPlan(value,scope);
 insist(isDeepStrictEqual(await readWorld(db),p.world),'stale formation world');
 // Replay is exact, not a permissive partial update. A mixed state is rejected.
 if(await matches(db,p,'after',scope))return 'alreadyApplied' as const;
 insist(await matches(db,p,'before',scope),'stale or partially applied formation plan');
 return 'ready' as const;
}
/** Called only after an operator has verified a durable local backup.
 * Every precondition, update and postcondition is part of ONE atomic batch.
 */
export async function applyFormationBackfillPlan(db:Database,value:unknown,scope:FormationScope='local'){
 const p=validateFormationPlan(value,scope),status=await inspectFormationApplication(db,p,scope);
 const groups=chunks(p.records,scope);
 if(status==='alreadyApplied'){
  await db.batch([abortUnless(db,stateCondition,stateArgs(p)),...groups.map(g=>abortUnless(db,matchCondition('after',scope),[g]))]);
  return {total:p.total,updated:0,alreadyApplied:true,unrelatedFieldsUnchanged:true};
 }
 const updates=groups.map(g=>db.prepare(`WITH input AS (${input})
 UPDATE generated_players SET payload_json=(SELECT j.afterPayloadJson FROM input j WHERE j.id=generated_players.id)
 WHERE id IN (SELECT id FROM input WHERE beforePayloadJson IS NOT afterPayloadJson)`).bind(g));
 await db.batch([
  abortUnless(db,stateCondition,stateArgs(p)),
  ...groups.map(g=>abortUnless(db,matchCondition('before',scope),[g])),
  ...updates,
  ...groups.map(g=>abortUnless(db,matchCondition('after',scope),[g])),
  abortUnless(db,stateCondition,stateArgs(p))
 ]);
 return {total:p.total,updated:p.total-p.counts.preserved,alreadyApplied:false,unrelatedFieldsUnchanged:true};
}
