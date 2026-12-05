/** Read-only private canonical destination-day inventory. Not a freeze or
 * official event admission: no mutation, no grant, no browser/HTTP caller.
 * A later persistent manifest must protect ALL pages against concurrent edits. */
import type {Database} from '../../database.ts';
import {readWorld} from '../../world-repository.ts';
import type {WorldV1} from '../../types.ts';
import {NEXT_MATCH_PLAYER_CONTRACTS_SQL} from '../../effective-player-contracts.mjs';
import {loadSeasonSnapshotAuthority} from '../../season-snapshot-authority.ts';
import {canonicalHash} from '../../catalogue-snapshot.ts';
import {abortUnless} from '../../atomic-guard.ts';
import {requirePrivateProgressionContext,progressionDigest,type ProgressionContext} from './private-progression-context.ts';
import {nextDailyBoundary,DAILY_MANIFEST_PAGE_SIZE} from './daily-event-policy.ts';
type Row={player_id:number;origin:string;entry_season:number;payload_json:string;contract_id:number|null;club_key:string|null;initialized_id:number|null;ruleset_version:string|null;draw_key_version:string|null;key_check:string|null;ruleset_hash:string|null};
const check=(c:unknown,m:string)=>{if(!c)throw Error(m);};
const whole=(n:number,min=0)=>Number.isSafeInteger(n)&&n>=min;
const population=`FROM generated_players p JOIN world_state w ON w.id=1
 WHERE p.entry_season<=w.season_number AND json_extract(p.payload_json,'$.career_status')='active'`;
/** Canonical common source evidence, independent of any contract page. */
export async function readDailyAdmissionSource(db:Database,source:WorldV1,context:ProgressionContext){
 const boundary=nextDailyBoundary(source),world=await readWorld(db),bound=requirePrivateProgressionContext(context);
 check(JSON.stringify(world)===JSON.stringify(boundary.source),'stale daily inventory');
 const authority=await loadSeasonSnapshotAuthority(db,world);
 const stored=await db.prepare('SELECT generation,participants_hash,rules_hash,snapshot_json FROM seasons WHERE season_number=?').bind(world.seasonNumber).first<{generation:string;participants_hash:string;rules_hash:string;snapshot_json:string}>();
 const snapshot=authority.snapshot,snapshotHash=await canonicalHash(snapshot);
 if(!stored||stored.generation!==world.generation||stored.participants_hash!==snapshot.participantsHash||stored.rules_hash!==snapshot.rulesHash||await canonicalHash(JSON.parse(stored.snapshot_json))!==snapshotHash)throw Error('uncertified daily season snapshot');
 const clubs=[...new Set(snapshot.bindings.filter(b=>!b.competitionId.startsWith('int-')).flatMap(b=>b.clubIds))].sort();
 check(clubs.length===256,'invalid active club membership');
 const active=new Set(clubs);
 const scopeHash=await progressionDigest(['fa-daily-admission-v1',boundary.eventId,world.revision,snapshotHash,clubs,bound.rulesetHash,bound.keyVersion,bound.keyCheck]);
 const guards=[
  ...authority.guards,
  abortUnless(db,'SELECT 1 FROM world_state WHERE id=1 AND generation=? AND revision=? AND season_number=? AND day=? AND phase=?',[world.generation,world.revision,world.seasonNumber,world.day,world.phase]),
  abortUnless(db,'SELECT 1 FROM seasons WHERE season_number=? AND generation=? AND participants_hash=? AND rules_hash=? AND snapshot_json=?',[world.seasonNumber,stored.generation,stored.participants_hash,stored.rules_hash,stored.snapshot_json]),
  abortUnless(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM opening_world_staging)',[]),
  abortUnless(db,`SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM generated_players p JOIN world_state w ON w.id=1 WHERE p.entry_season<=w.season_number AND COALESCE(json_extract(p.payload_json,'$.career_status'),'') NOT IN ('active','retired'))`,[])
 ];
 return {boundary,world,bound,stored,snapshotHash,active,scopeHash,guards};
}
export async function readDailyAdmissionEvidence(db:Database,source:WorldV1,context:ProgressionContext,afterPlayerId=0,limit=DAILY_MANIFEST_PAGE_SIZE){
 check(whole(afterPlayerId)&&whole(limit,1)&&limit<=DAILY_MANIFEST_PAGE_SIZE,'invalid daily inventory page');
 const {boundary,world,bound,snapshotHash,active,scopeHash,guards}=await readDailyAdmissionSource(db,source,context);
 const result=await db.batch([...guards,
  db.prepare('SELECT COUNT(*) AS n '+population),
  db.prepare(`SELECT p.id AS player_id,p.world_generation AS origin,p.entry_season,p.payload_json,a.contract_id,a.club_key,
   h.player_id AS initialized_id,h.ruleset_version,h.draw_key_version,h.key_check,h.ruleset_hash
   FROM generated_players p JOIN world_state w ON w.id=1
   LEFT JOIN ${NEXT_MATCH_PLAYER_CONTRACTS_SQL} a ON a.player_id=p.id
   LEFT JOIN player_progression_state h ON h.player_id=p.id
   WHERE p.id>? AND p.entry_season<=w.season_number AND json_extract(p.payload_json,'$.career_status')='active'
   ORDER BY p.id LIMIT ?`).bind(afterPlayerId,limit+1)
 ]);
 const total=Number(result.at(-2)!.results[0]?.n),rows=result.at(-1)!.results as unknown as Row[];
 check(whole(total)&&rows.length<=limit+1,'invalid daily inventory count');
 let previous=afterPlayerId;
 for(const row of rows){
  check(whole(row.player_id,1)&&row.player_id>previous&&whole(row.entry_season)&&row.entry_season<=world.seasonNumber,'duplicate or invalid daily admission');
  check((row.contract_id===null)===(row.club_key===null)&&(row.contract_id===null||whole(row.contract_id,1)),'invalid effective contract evidence');
  if(row.initialized_id!==null)check(row.initialized_id===row.player_id&&row.ruleset_version===bound.rules.version&&row.draw_key_version===bound.keyVersion&&row.key_check===bound.keyCheck&&row.ruleset_hash===bound.rulesetHash,'daily progression pin mismatch');
  previous=row.player_id;
 }
 const selected=rows.slice(0,limit);
 const members=await Promise.all(selected.map(async row=>Object.freeze({
  playerId:row.player_id,originGeneration:row.origin,entrySeason:row.entry_season,
  payloadHash:await progressionDigest(['fa-training-player-v1',row.payload_json]),
  initialization:row.initialized_id===null?'required' as const:'present' as const,
  contractId:row.contract_id,clubKey:row.club_key,
  trainingClub:boundary.training&&row.club_key!==null&&active.has(row.club_key)?row.club_key:null
 })));
 // Never return the payload, private key verifier or predictor to a wire view.
 return {page:Object.freeze({boundary,scopeHash,snapshotHash,total,afterPlayerId,members:Object.freeze(members),nextPlayerId:members.at(-1)?.playerId??afterPlayerId,hasMore:rows.length>limit}),guards:[...guards,abortUnless(db,'SELECT 1 WHERE (SELECT COUNT(*) '+population+')=?',[total])]};
}
export async function readDailyAdmissionPage(db:Database,source:WorldV1,context:ProgressionContext,afterPlayerId=0,limit=DAILY_MANIFEST_PAGE_SIZE){
 return (await readDailyAdmissionEvidence(db,source,context,afterPlayerId,limit)).page;
}
