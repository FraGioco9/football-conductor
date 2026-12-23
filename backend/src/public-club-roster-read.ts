/** #541: current signed contracts only, one anonymous, complete read. Never a sporting-season squad. */
import clubs from '../../data/clubs.json' with {type:'json'};
import {ApiError} from './errors.ts';
import type {Database} from './database.ts';
import {readWorld} from './world-repository.ts';
import {assertOpeningPublished} from './opening-world-publication.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL} from './effective-player-contracts.mjs';
import {PUBLIC_EFFECTIVE_SALARY_SQL,PUBLIC_EFFECTIVE_END_SQL,publicRosterContractFacts,publicContractRepresentation} from './public-signed-term-read.ts';
import {projectPublicFootballerCard,projectPublicFootballerDirectoryRecord,type InternalFootballer} from './footballer-public-projection.ts';

import {selectAutomaticXiV1,type LineupFootballerV1} from './temporary-lineup-v1.mjs';
import {ATTRIBUTES} from './players-generator-core.mjs';

const clubKeys=new Set(clubs.map(club=>club.countryId+'-'+club.clubId));
if(clubKeys.size!==320)throw Error('Invalid canonical club catalogue');
interface RosterRow {id:number;payload_json:string;mandate_id:number|null;agent_username:string|null}
interface ContractRosterRow extends RosterRow {start_tick:number;end_tick:number;effective_salary_cc:number;mandate_id:number|null;agent_username:string|null}
interface StoredPlayer extends InternalFootballer {age?:number}

/** No LIMIT or OFFSET; contract source enforces effective generation/date. The returned count is always players.length. */
export async function readPublicClubRoster(db:Database,clubKey:string){
 if(!clubKeys.has(clubKey))throw new ApiError(404,'club_not_found');
 const before=await readWorld(db);await assertOpeningPublished(db);
 const tick='CASE WHEN w.season_number=0 THEN 0 ELSE (w.season_number-1)*56+MAX(w.day,1)-1 END';
 const rows=(await db.prepare(`SELECT p.id,p.payload_json,m.id AS mandate_id,a2.username AS agent_username FROM ${CURRENT_PLAYER_CONTRACTS_SQL} a
  INNER JOIN generated_players p ON p.id=a.player_id
  INNER JOIN world_state w ON w.id=1
  LEFT JOIN player_agent_mandates m ON m.player_id=p.id AND m.world_generation=w.generation
   AND m.start_tick<=(${tick}) AND (m.end_tick IS NULL OR m.end_tick>(${tick}))
  LEFT JOIN player_accounts a2 ON a2.id=m.account_id AND a2.status='active' AND a2.email_verified_at IS NOT NULL
  WHERE a.club_key=? ORDER BY p.id ASC`).bind(clubKey).all<RosterRow>()).results;
 await assertOpeningPublished(db);const after=await readWorld(db);
 if(before.generation!==after.generation||before.revision!==after.revision)
  throw new ApiError(409,'stale_world');
 const players=rows.map((row,index)=>{
  if(index>0&&row.id<=rows[index-1].id)throw new ApiError(503,'roster_unavailable');
  const stored=JSON.parse(row.payload_json) as StoredPlayer;
  return {...projectPublicFootballerDirectoryRecord(stored,{publicId:row.id,currentAge:stored.age}),
   representation:publicContractRepresentation(row.mandate_id,row.agent_username)};
 });
 return {clubKey,count:players.length,players};
}

/** #823: one anonymous current-roster projection; public representation only; no payroll, private account or offer data. */
export async function readPublicClubRosterContracts(db:Database,clubKey:string){
 if(!clubKeys.has(clubKey))throw new ApiError(404,'club_not_found');
 const before=await readWorld(db);await assertOpeningPublished(db);
 const tick='CASE WHEN w.season_number=0 THEN 0 ELSE (w.season_number-1)*56+MAX(w.day,1)-1 END';
 const rows=(await db.prepare(`SELECT p.id,p.payload_json,c.start_tick,${PUBLIC_EFFECTIVE_END_SQL} AS end_tick,
  ${PUBLIC_EFFECTIVE_SALARY_SQL} AS effective_salary_cc,m.id AS mandate_id,a2.username AS agent_username FROM ${CURRENT_PLAYER_CONTRACTS_SQL} a
  INNER JOIN generated_players p ON p.id=a.player_id
  INNER JOIN player_signed_contracts c ON c.id=a.contract_id
  INNER JOIN world_state w ON w.id=1 AND w.generation=c.world_generation
  LEFT JOIN player_agent_mandates m ON m.player_id=p.id AND m.world_generation=w.generation
   AND m.start_tick<=(${tick}) AND (m.end_tick IS NULL OR m.end_tick>(${tick}))
  LEFT JOIN player_accounts a2 ON a2.id=m.account_id AND a2.status='active' AND a2.email_verified_at IS NOT NULL
  WHERE a.club_key=? ORDER BY p.id ASC`).bind(clubKey).all<ContractRosterRow>()).results;
 await assertOpeningPublished(db);const after=await readWorld(db);
 if(before.generation!==after.generation||before.revision!==after.revision)
  throw new ApiError(409,'stale_world');
 const players=rows.map((row,index)=>{
  if(index>0&&row.id<=rows[index-1].id)throw new ApiError(503,'roster_unavailable');
  const stored=JSON.parse(row.payload_json) as StoredPlayer;
  return {...projectPublicFootballerDirectoryRecord(stored,{publicId:row.id,currentAge:stored.age}),
   contract:{...publicRosterContractFacts(row.start_tick,row.end_tick,row.effective_salary_cc),
    representation:publicContractRepresentation(row.mandate_id,row.agent_username)}};
 });
 return {clubKey,count:players.length,players};
}

/** DEV-only identity snapshot for hypothetical match events. The HTTP owner
 * verifies the nonproduction environment before calling this read. No writes,
 * credentials, private attributes or historic affiliation reconstruction. */
export async function readDevMatchPlayerSlots(db:Database,simulation=false){
 const before=await readWorld(db);await assertOpeningPublished(db);
 const rows=(await db.prepare(`SELECT p.id,p.payload_json,a.club_key,
  CASE WHEN portrait.status='approved' AND portrait.schema_version='player-portraits-v5'
   AND portrait.prompt_version='player-portrait-v4.2' AND portrait.asset_key=('assets/players/portraits/' || p.id || '.webp') THEN 1 ELSE 0 END AS portrait_approved
  FROM ${CURRENT_PLAYER_CONTRACTS_SQL} a
  INNER JOIN generated_players p ON p.id=a.player_id
  LEFT JOIN player_portrait_profiles portrait ON portrait.player_id=p.id
  ORDER BY a.club_key ASC,p.id ASC`).all<RosterRow&{club_key:string;portrait_approved:number}>()).results;
 const byClub=new Map<string,LineupFootballerV1[]>(),names=new Map<number,{name:string;nationality:string;portraitApproved:boolean}>();
 for(const row of rows){
  if(!clubKeys.has(row.club_key)||!Number.isSafeInteger(row.id)||row.id<=0||row.id>=1000000000000||names.has(row.id))throw new ApiError(503,'roster_unavailable');
  const stored=JSON.parse(row.payload_json) as StoredPlayer;
  if(stored.career_status!=='active')throw new ApiError(503,'roster_unavailable');
  const card=projectPublicFootballerCard(stored,{publicId:row.id});
  const list=byClub.get(row.club_key)??[];
  list.push({id:row.id,career_status:'active',primary_position:stored.primary_position,
   secondary_positions:[...(stored.secondary_positions??[])],attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,(stored.attributes as Record<string,number>)[key]]))});
  byClub.set(row.club_key,list);names.set(row.id,{name:card.display_name,nationality:card.nationality,portraitApproved:row.portrait_approved===1});
 }
 const slots:Record<string,({id:number;name:string;nationality:string;portraitApproved:boolean}&Partial<LineupFootballerV1>)[]>=Object.create(null);
 for(const [club,list] of byClub){
  const xi=selectAutomaticXiV1(list);
  if(xi.starters)slots[club]=xi.starters.map(p=>({...(simulation?list.find(player=>player.id===p.playerId)!:{}),id:p.playerId,...names.get(p.playerId)!}));
 }
 await assertOpeningPublished(db);const after=await readWorld(db);
 if(before.generation!==after.generation||before.revision!==after.revision)throw new ApiError(409,'stale_world');
 return {schemaVersion:1,source:'dev-database',...(simulation?{simulationRosterVersion:1}:{}),generation:before.generation,revision:before.revision,slots};
}
