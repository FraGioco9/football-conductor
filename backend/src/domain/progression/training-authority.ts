import {readDeterministicGenerationDomains} from '../../deterministic-generation-domains.mjs';
/** Internal canonical roster/authority evidence, no public API.
 * Contract episodes follow contiguous same-club expiry/renewal history;
 * a gap, release or transfer breaks the episode. PC-F1+ contract semantics
 * must remain compatible before live activation. */
import type {Database,Statement} from '../../database.ts';
import {prepareClubCapabilityGuard,prepareActiveClubProof,prepareActiveClubSetProof,type ClubSessionIdentity} from '../../club-role-authority.ts';
import {CURRENT_SPORTING_ROSTER_SQL,NEXT_SPORTING_ROSTER_SQL} from '../../effective-player-contracts.mjs';
import {abortUnless} from '../../atomic-guard.ts';
import type {WorldV1} from '../../types.ts';
import {readWorld} from '../../world-repository.ts';
import {loadSeasonSnapshotAuthority} from '../../season-snapshot-authority.ts';
import type {DailyBoundary} from './natural-development.ts';
import {isTrainingDay} from './training-daily.ts';
import {progressionDomainDigest} from './private-progression-context.ts';
import type {TrainingRosterPlayer} from './training-configuration.ts';
export type RosterFact={player_id:number;contract_id:number;episode_id:number|string;payload_json:string;entry_season:number};
import {nextDailyBoundary} from './daily-event-policy.ts';
const trainingRosterSql=(relation:string)=>`WITH roster AS (
 SELECT a.player_id,a.contract_id,a.registration_id,p.payload_json,p.entry_season FROM ${relation} a
 JOIN generated_players p ON p.id=a.player_id JOIN world_state w ON w.id=1
 WHERE a.club_key=? AND p.entry_season<=w.season_number
 ), previous AS (
 SELECT c.id,c.player_id,c.club_key,c.start_tick,
 LAG(c.club_key) OVER chain AS prior_club,
 LAG(COALESCE(c.closed_tick,c.scheduled_end_tick)) OVER chain AS prior_end,
 LAG(c.close_reason) OVER chain AS prior_reason
 FROM player_signed_contracts c JOIN roster a ON a.player_id=c.player_id
 JOIN world_state w ON w.id=1 AND w.generation=c.world_generation
 WINDOW chain AS (PARTITION BY c.player_id ORDER BY c.start_tick,c.id)
 ), episodes AS (
 SELECT id,player_id,MAX(CASE WHEN prior_club=club_key AND prior_end=start_tick AND prior_reason='expiry' THEN NULL ELSE id END)
 OVER(PARTITION BY player_id ORDER BY start_tick,id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS episode_id
 FROM previous
 )
 SELECT a.*,CASE WHEN a.registration_id IS NULL THEN e.episode_id ELSE 'registration:'||a.registration_id END AS episode_id FROM roster a JOIN episodes e ON e.id=a.contract_id AND e.player_id=a.player_id ORDER BY a.player_id`;
export const TRAINING_ROSTER_SQL=trainingRosterSql(CURRENT_SPORTING_ROSTER_SQL);
const NEXT_TRAINING_ROSTER_SQL=trainingRosterSql(NEXT_SPORTING_ROSTER_SQL);
async function rosterEvidence(db:Database,clubKey:string,world:WorldV1,proof:Statement[],destination=false){
 const sql=destination?NEXT_TRAINING_ROSTER_SQL:TRAINING_ROSTER_SQL;
 const results=await db.batch([...proof,db.prepare(sql).bind(clubKey)]);
 const rows=results.at(-1)!.results as unknown as RosterFact[];
 if(rows.some((row,i)=>![row.player_id,row.contract_id].every(n=>Number.isSafeInteger(n)&&n>=1)||
   (typeof row.episode_id==='number'?(!Number.isSafeInteger(row.episode_id)||row.episode_id<1):!/^registration:[1-9][0-9]*$/.test(row.episode_id))||(i>0&&rows[i-1].player_id>=row.player_id)))throw Error('invalid effective training roster');
 const guards=[...proof,abortUnless(db,`SELECT 1 WHERE (SELECT COUNT(*) FROM (${sql}))=?
 AND NOT EXISTS(SELECT 1 FROM (${sql}) actual
 LEFT JOIN json_each(?) j ON json_extract(j.value,'$.player_id')=actual.player_id
 WHERE j.value IS NULL OR actual.contract_id IS NOT json_extract(j.value,'$.contract_id')
 OR actual.episode_id IS NOT json_extract(j.value,'$.episode_id')
 OR actual.payload_json IS NOT json_extract(j.value,'$.payload_json')
 OR actual.entry_season IS NOT json_extract(j.value,'$.entry_season'))`,[clubKey,rows.length,clubKey,JSON.stringify(rows)])];
 const roster:TrainingRosterPlayer[]=rows.map(row=>{
  const p=JSON.parse(row.payload_json);
  return {playerId:row.player_id,affiliationEpisode:JSON.stringify([world.generation,clubKey,row.episode_id]),primaryPosition:p.primary_position,secondaryPositions:p.secondary_positions,attributes:p.attributes};
 });
 const {progressionVersion:domainVersion}=await readDeterministicGenerationDomains(db,world.generation);
 const rosterHash=await progressionDomainDigest('trainingRoster',domainVersion,[rows.map((row,i)=>[row.player_id,row.contract_id,roster[i].affiliationEpisode,roster[i].primaryPosition,roster[i].secondaryPositions,roster[i].attributes])]);
 return {world,rosterFacts:rows,roster,rosterHash,guards,domainVersion};
}
export async function prepareTrainingSaveEvidence(db:Database,session:ClubSessionIdentity,clubKey:string,now:number){
 const proof=await prepareClubCapabilityGuard(db,session,clubKey,'training',now);
 return rosterEvidence(db,clubKey,proof.world,proof.guards);
}
/** President with a distinct Coach has roster/read capability but not Save.
 * Agents and ordinary accounts have neither capability for this club. */
export async function prepareTrainingReadEvidence(db:Database,session:ClubSessionIdentity,clubKey:string,now:number){
 const proof=await prepareClubCapabilityGuard(db,session,clubKey,'roster',now);
 return {...await rosterEvidence(db,clubKey,proof.world,proof.guards),canEdit:proof.capabilities.includes('training')};
}
/** Internal system only, for passive reconciliation and isolated cutoff.
 * No caller-supplied membership or role proof. */
export async function prepareSystemTrainingEvidence(db:Database,clubKey:string,world:WorldV1){
 return rosterEvidence(db,clubKey,world,await prepareActiveClubProof(db,clubKey,world));
}

/** Internal lifecycle cohort proof, reusing the exact canonical role/roster
 * authority. Constructed only from verified current-season membership. */
export async function prepareTrainingLifecycleScope(db:Database,world:WorldV1){
 const active=await prepareActiveClubSetProof(db,world);
 return {world,clubs:active.clubs,guards:active.guards};
}
export async function prepareLifecycleTrainingEvidence(db:Database,scope:Awaited<ReturnType<typeof prepareTrainingLifecycleScope>>,clubKey:string){
 if(!scope.clubs.includes(clubKey))throw Error('inactive training club');
 return rosterEvidence(db,clubKey,scope.world,scope.guards);
}

/** Prospective next-day evidence only. Keep the current roster/config view
 * unchanged; no clock mutation and no persisted cutoff in this function. */
export async function prepareDestinationTrainingEvidence(db:Database,clubKey:string,source:WorldV1){
 const boundary=nextDailyBoundary(source);
 if(!boundary.training)throw Error('not a destination training day');
 return rosterEvidence(db,clubKey,boundary.source,await prepareActiveClubProof(db,clubKey,boundary.source),true);
}

/** Natural-only entry is valid on a training date only for players without an
 * effective signed term at an active club. Never let a Natural-only grant
 * race ahead of a required Training session. Full world freeze remains F4. */
export async function prepareNaturalOnlyEligibilityGuards(db:Database,playerId:number,boundary:DailyBoundary&{revision:number}){
 if(!isTrainingDay(boundary.day))return [];
 const world=await readWorld(db);
 if(world.generation!==boundary.generation||world.revision!==boundary.revision||world.seasonNumber!==boundary.season||world.day!==boundary.day||world.phase!=='active')throw Error('stale natural-only eligibility');
 const source=await loadSeasonSnapshotAuthority(db,world);
 const clubs=[...new Set(source.snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))].sort();
 const guard=abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM ${CURRENT_SPORTING_ROSTER_SQL} a
 JOIN json_each(?) j ON j.value=a.club_key WHERE a.player_id=?)`,[JSON.stringify(clubs),playerId]);
 // Execute once in the actual mutation batch, never in a separate preflight
 // that could mask a late rollback test or race with a roster update.
 return [...source.guards,guard];
}
