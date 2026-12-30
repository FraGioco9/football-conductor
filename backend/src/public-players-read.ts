/** Anonymous page of persisted player identities, projected server-side. No generator metadata. */
import {ApiError} from './errors.ts';
import clubs from '../../data/clubs.json' with {type:'json'};
import type {Database} from './database.ts';
import {readWorld} from './world-repository.ts';
import {projectCareerMilestones,type CareerMilestoneFacts} from './public-player-career.ts';
import {readPublicPlayerContractAtWorld} from './public-player-contract-read.ts';
import {assertOpeningPublished} from './opening-world-publication.ts';
import {CURRENT_PLAYER_CONTRACTS_SQL} from './effective-player-contracts.mjs';
import {projectPublicFootballerDirectoryRecord,type InternalFootballer} from './footballer-public-projection.ts';
import type {PublicPlayerFilters} from './public-players-filters.mjs';
import {marketValueIndexVersion,marketValueIndexReadiness} from './player-market-value-index.ts';
import {ccRangeToBase} from '../../assets/cc-denomination.mjs';
import {DIRECTORY_CONTRACT_SUMMARY_JOIN,DIRECTORY_CONTRACT_SUMMARY_SELECT,DIRECTORY_CONTRACT_SORTS,projectDirectoryContractSummary,type DirectoryContractSummaryRow} from './public-directory-contract-summary.ts';

export const PUBLIC_PLAYER_PAGE_SIZE=50;
const clubNames=new Map(clubs.map(c=>[c.countryId+'-'+c.clubId,c.primaryName] as const));
if(clubNames.size!==320)throw Error('Invalid canonical club catalogue');
const CLUB_COUNTRIES=new Set('BR DE ENG ES FR IT NL PT'.split(' '));
const FILTER_ATTRIBUTE_KEYS=new Set('passing technique dribbling shooting crossing tackling marking heading vision positioning decisions composure speed strength stamina agility gk_reflexes gk_handling gk_positioning gk_aerial'.split(' '));
interface StoredPlayer extends InternalFootballer {age?:number}
interface StoredRow extends Partial<DirectoryContractSummaryRow> {id:number;payload_json:string;club_key:string|null}
interface RankedRow extends StoredRow {cached_market_value_cc:number|null}
interface StoredDetailRow extends StoredRow, Partial<CareerMilestoneFacts> {club_key:string|null;portrait_approved:number;effective_contract_id:number|null}

// Search needs the same public identities as the directory, without full player cards.
export async function readPublicPlayerNames(db:Database){
 const before=await readWorld(db);
 await assertOpeningPublished(db);
 const {results}=await db.prepare(`SELECT p.id,
  json_extract(p.payload_json,'$.first_name') || ' ' || json_extract(p.payload_json,'$.last_name') AS display_name,
  json_extract(p.payload_json,'$.primary_position') AS position,
  json_extract(p.payload_json,'$.nationality') AS nationality,
  json_extract(p.payload_json,'$.age') AS age,
  a.club_key AS club_key,
  CASE WHEN portrait.status='approved'
    AND ((portrait.schema_version='player-portraits-v5' AND portrait.prompt_version='player-portrait-v4.2')
     OR (portrait.schema_version='player-portraits-v6' AND portrait.prompt_version='player-portrait-v4.3')
     OR (portrait.schema_version='player-portraits-v7' AND portrait.prompt_version='player-portrait-v4.4'))
    AND portrait.asset_key=('assets/players/portraits/' || p.id || '.webp')
    THEN 1 ELSE 0 END AS portrait_approved
  FROM generated_players p
  LEFT JOIN ${CURRENT_PLAYER_CONTRACTS_SQL} a ON a.player_id=p.id
  LEFT JOIN player_portrait_profiles portrait ON portrait.player_id=p.id
  ORDER BY p.id`).all<{id:number;display_name:string;position:string|null;nationality:string|null;age:number|null;club_key:string|null;portrait_approved:number}>();
 await assertOpeningPublished(db);
 const after=await readWorld(db);
 if(after.generation!==before.generation||after.revision!==before.revision)throw new ApiError(409,'stale_world');
 return {players:results};
}

/** Count and page over the exact same server-side predicate, never a client-side 50-row filter. */
export async function readPublicPlayers(db:Database,page:number,filters:PublicPlayerFilters={},denomination?:'cc2'){
 if(!Number.isSafeInteger(page)||page<1||page>9999)throw new ApiError(422,'invalid_public_request');
 const before=await readWorld(db);await assertOpeningPublished(db);
 // Persisted player identities survive sporting world resets; the generation
 // is a concurrency guard, not a filter on player ownership or visibility.
 const predicates:string[]=[],values:(string|number)[]=[];
 // Dynamic values are bound; SQL expressions are fixed and cannot be supplied by clients.
 if(filters.name!==undefined){
  // Names are a validated literal substring: escape LIKE metacharacters defensively.
  const needle=filters.name.replace(/[\\%_]/g,ch=>'\\'+ch);
  predicates.push("(COALESCE(json_extract(payload_json,'$.display_name'),json_extract(payload_json,'$.first_name')||' '||json_extract(payload_json,'$.last_name')) LIKE ? ESCAPE '\\' COLLATE NOCASE)");
  values.push('%'+needle+'%');
 }
 if(filters.attributes?.length){
  for(const attribute of filters.attributes){
   if(!FILTER_ATTRIBUTE_KEYS.has(attribute.key))throw new ApiError(422,'invalid_public_request');
   const path='$.attributes.'+attribute.key;
   if(attribute.min!==undefined){
    predicates.push("json_extract(payload_json,'"+path+"')>=?");
    values.push(attribute.min);
   }
   if(attribute.max!==undefined){
    predicates.push("json_extract(payload_json,'"+path+"')<=?");
    values.push(attribute.max);
   }
  }
 }

 if(filters.nationality?.length){
  const inList=filters.nationality.map(()=>'?').join(',');
  const primary="json_extract(payload_json,'$.nationality') IN ("+inList+")";
  if(filters.nationalityScope==='any'){
   predicates.push("("+primary+" OR json_extract(payload_json,'$.secondary_nationality') IN ("+inList+"))");
   values.push(...filters.nationality,...filters.nationality);
  }else{predicates.push(primary);values.push(...filters.nationality);}
 }
 if(filters.position?.length){
  const inList=filters.position.map(()=>'?').join(',');
  const primary="json_extract(payload_json,'$.primary_position') IN ("+inList+")";
  if(filters.positionScope==='any'){
   predicates.push("("+primary+" OR EXISTS (SELECT 1 FROM json_each(payload_json,'$.secondary_positions') AS secondary WHERE secondary.value IN ("+inList+")))");
   values.push(...filters.position,...filters.position);
  }else{predicates.push(primary);values.push(...filters.position);}
 }
 if(filters.contractStatus!==undefined){
  if(filters.contractStatus==='under_contract')predicates.push('a.club_key IS NOT NULL');
  else if(filters.contractStatus==='free_agent')predicates.push("(a.club_key IS NULL AND json_extract(p.payload_json,'$.career_status')='active')");
  else throw new ApiError(422,'invalid_public_request');
 }
 if(filters.club?.length){
  if(filters.club.some(code=>!clubNames.has(code)))throw new ApiError(422,'invalid_public_request');
  const inList=filters.club.map(()=>'?').join(',');
  predicates.push('a.club_key IN ('+inList+')');values.push(...filters.club);
 }
 if(filters.clubCountry?.length){
  if(filters.clubCountry.some(code=>!CLUB_COUNTRIES.has(code)))throw new ApiError(422,'invalid_public_request');
  const inList=filters.clubCountry.map(()=>'?').join(',');
  predicates.push("substr(a.club_key,1,instr(a.club_key,'-')-1) IN ("+inList+')');values.push(...filters.clubCountry);
 }
 if(filters.expiresMin!==undefined){
  if(!Number.isSafeInteger(filters.expiresMin)||filters.expiresMin<1||filters.expiresMin>999)throw new ApiError(422,'invalid_public_request');
  predicates.push('(summary.term_id IS NOT NULL AND ((summary.end_tick+55)/56)>=?)');values.push(filters.expiresMin);
 }
 if(filters.expiresMax!==undefined){
  if(!Number.isSafeInteger(filters.expiresMax)||filters.expiresMax<1||filters.expiresMax>999)throw new ApiError(422,'invalid_public_request');
  predicates.push('(summary.term_id IS NOT NULL AND ((summary.end_tick+55)/56)<=?)');values.push(filters.expiresMax);
 }
 if(filters.expiresMin!==undefined&&filters.expiresMax!==undefined&&filters.expiresMin>filters.expiresMax)throw new ApiError(422,'invalid_public_request');
 if(filters.salaryMin!==undefined){
  if(!Number.isSafeInteger(filters.salaryMin)||filters.salaryMin<0)throw new ApiError(422,'invalid_public_request');
  predicates.push('(summary.term_id IS NOT NULL AND summary.salary_cc>=?)');values.push(filters.salaryMin);
 }
 if(filters.salaryMax!==undefined){
  if(!Number.isSafeInteger(filters.salaryMax)||filters.salaryMax<0)throw new ApiError(422,'invalid_public_request');
  predicates.push('(summary.term_id IS NOT NULL AND summary.salary_cc<=?)');values.push(filters.salaryMax);
 }
 if(filters.salaryMin!==undefined&&filters.salaryMax!==undefined&&filters.salaryMin>filters.salaryMax)throw new ApiError(422,'invalid_public_request');
 if(filters.ageMin!==undefined){
  predicates.push("json_extract(payload_json,'$.age')>=?");values.push(filters.ageMin);
 }
 if(filters.ageMax!==undefined){
  predicates.push("json_extract(payload_json,'$.age')<=?");values.push(filters.ageMax);
 }
 if(filters.heightMin!==undefined){
  predicates.push("json_extract(payload_json,'$.height_cm')>=?");values.push(filters.heightMin);
 }
 if(filters.heightMax!==undefined){
  predicates.push("json_extract(payload_json,'$.height_cm')<=?");values.push(filters.heightMax);
 }
 if(filters.foot!==undefined){
  predicates.push("json_extract(payload_json,'$.preferred_foot')=?");values.push(filters.foot);
 }
 // The ORDER BY expression is chosen exclusively from fixed, server-approved SQL.
 // Highest rank appears first in DESC (first click): GK, then right-to-left, rear-to-front.
 const pitchPositions=['GK','RB','RWB','CB','LWB','LB','DM','RM','CM','LM','RW','AM','LW','ST'] as const;
 const positionRank="CASE json_extract(payload_json,'$.primary_position') "+pitchPositions.map((code,index)=>"WHEN '"+code+"' THEN "+(pitchPositions.length-index)).join(' ')+" ELSE 0 END";
 const sortSql=new Map<string,string>([
  ['nationality',"json_extract(payload_json,'$.nationality')"],
  ['name',"COALESCE(json_extract(payload_json,'$.display_name'),json_extract(payload_json,'$.first_name')||' '||json_extract(payload_json,'$.last_name'))"],
  ['age',"json_extract(payload_json,'$.age')"],
  ['positions',positionRank],
  ['height',"json_extract(payload_json,'$.height_cm')"],
  ['foot',"json_extract(payload_json,'$.preferred_foot')"],
  ...[...FILTER_ATTRIBUTE_KEYS].map(key=>[key,"json_extract(payload_json,'$.attributes."+key+"')"] as [string,string])
 ]);
 if(filters.order!==undefined&&!filters.sort)throw new ApiError(422,'invalid_public_request');
 const includeSummary=filters.contractSummary===true;
 const summarySort=filters.sort!==undefined&&DIRECTORY_CONTRACT_SORTS.has(filters.sort);
 if(summarySort&&!includeSummary)throw new ApiError(422,'invalid_public_request');
 if(includeSummary)for(const [key,expr] of DIRECTORY_CONTRACT_SORTS)sortSql.set(key,expr);
 const needsAffiliationFilter=filters.contractStatus!==undefined||!!filters.club?.length||!!filters.clubCountry?.length;
 const needsSummaryFilter=filters.expiresMin!==undefined||filters.expiresMax!==undefined||filters.salaryMin!==undefined||filters.salaryMax!==undefined;
 const affiliationJoin=' LEFT JOIN '+CURRENT_PLAYER_CONTRACTS_SQL+' a ON a.player_id=p.id';
 const summaryJoin=includeSummary?DIRECTORY_CONTRACT_SUMMARY_JOIN:'';
 const pageSummaryJoin=includeSummary||needsSummaryFilter?DIRECTORY_CONTRACT_SUMMARY_JOIN:'';
 const summarySelect=includeSummary?DIRECTORY_CONTRACT_SUMMARY_SELECT:'';
 const valueSort=filters.sort==='market_value_cc';
 const valueRange=filters.valueMin!==undefined||filters.valueMax!==undefined;
 if([filters.valueMin,filters.valueMax].some(v=>v!==undefined&&(!Number.isSafeInteger(v)||v<0))||
    (filters.valueMin!==undefined&&filters.valueMax!==undefined&&filters.valueMin>filters.valueMax))throw new ApiError(422,'invalid_public_request');
 if(filters.sort!==undefined&&!valueSort&&!sortSql.has(filters.sort))throw new ApiError(422,'invalid_public_request');
 if(filters.order!==undefined&&filters.order!=='asc'&&filters.order!=='desc')throw new ApiError(422,'invalid_public_request');
 const sortExpression=filters.sort&&!valueSort?sortSql.get(filters.sort)!:null;
 const orderBy=sortExpression
  ?(summarySort?sortExpression+' IS NULL ASC,':'')+sortExpression+' COLLATE NOCASE '+(filters.order==='desc'?'DESC':'ASC')+', id ASC'
  :'id DESC';
 const where=predicates.length?' WHERE '+predicates.join(' AND '):'';
 const countSql='SELECT COUNT(*) AS n FROM generated_players p'+(needsAffiliationFilter?affiliationJoin:'')+(needsSummaryFilter?DIRECTORY_CONTRACT_SUMMARY_JOIN:'')+where;
 const pageSql='SELECT p.id,p.payload_json,a.club_key'+summarySelect+' FROM generated_players p'+affiliationJoin+pageSummaryJoin+where+' ORDER BY '+orderBy+' LIMIT ? OFFSET ?';
 const project=(row:StoredRow)=>{
   const payload=JSON.parse(row.payload_json) as StoredPlayer;
   const clubKey=row.club_key??null;
   if(clubKey!==null&&!clubNames.has(clubKey))throw new ApiError(503,'players_unavailable');
   return {...projectPublicFootballerDirectoryRecord(payload,{publicId:row.id,currentAge:payload.age}),
    clubKey,clubName:clubKey===null?null:clubNames.get(clubKey)!,
    ...(includeSummary?{contract:projectDirectoryContractSummary(row,payload.career_status)}:{})};
 };
 if(valueSort||valueRange){
  const version=await marketValueIndexVersion();
  const rankedPredicates=['v.config_version=?',...predicates],rankedValues=[version,...values];
  const bounds=denomination==='cc2'?ccRangeToBase(filters.valueMin,filters.valueMax):{min:filters.valueMin,max:filters.valueMax};
  if(bounds.min!==undefined){rankedPredicates.push('v.market_value_cc>=?');rankedValues.push(bounds.min);}
  if(bounds.max!==undefined){rankedPredicates.push('v.market_value_cc<=?');rankedValues.push(bounds.max);}
  const rankedWhere=' WHERE '+rankedPredicates.join(' AND ');
  const base=' FROM player_market_values v';
  const join=' JOIN generated_players p ON p.id=v.player_id';
  const countRanked='SELECT COUNT(*) AS n'+base+(predicates.length?join:'')+(needsAffiliationFilter?affiliationJoin:'')+(needsSummaryFilter?DIRECTORY_CONTRACT_SUMMARY_JOIN:'')+rankedWhere;
  const rankedOrder=valueSort
   ?'v.market_value_cc IS NULL ASC,v.market_value_cc '+(filters.order==='asc'?'ASC':'DESC')+',v.player_id ASC'
   :sortExpression?(summarySort?sortExpression+' IS NULL ASC,':'')+sortExpression+' COLLATE NOCASE '+(filters.order==='desc'?'DESC':'ASC')+',p.id ASC':'v.player_id DESC';
  const outerOrder=rankedOrder.replaceAll('v.','ranked.');
  const pageRanked='WITH ranked AS (SELECT v.player_id,v.market_value_cc'+base+
   (predicates.length||sortExpression?join:'')+(needsAffiliationFilter?affiliationJoin:'')+(summarySort||needsSummaryFilter?DIRECTORY_CONTRACT_SUMMARY_JOIN:'')+rankedWhere+' ORDER BY '+rankedOrder+' LIMIT ? OFFSET ?) '+
   'SELECT p.id,p.payload_json,a.club_key,ranked.market_value_cc AS cached_market_value_cc'+summarySelect+' FROM ranked JOIN generated_players p ON p.id=ranked.player_id'+
   affiliationJoin+summaryJoin+' ORDER BY '+outerOrder;
  // Readiness, count and ranked page share a single transaction snapshot.
  // Public GET never fills a cache or returns a partial/stale ranking.
  const [readyResult,countResult,pageResult]=await db.batch([
   marketValueIndexReadiness(db,version),
   db.prepare(countRanked).bind(...rankedValues),
   db.prepare(pageRanked).bind(...rankedValues,PUBLIC_PLAYER_PAGE_SIZE,(page-1)*PUBLIC_PLAYER_PAGE_SIZE)
  ]);
  const ready=(readyResult?.results?.[0] as {ready?:number}|undefined)?.ready;
  const count=(countResult?.results?.[0] as {n?:number}|undefined)?.n;
  if(ready!==1||typeof count!=='number'||!Number.isSafeInteger(count)||count<0||!pageResult?.results)
   throw new ApiError(503,'players_unavailable');
  const ranked=pageResult.results as unknown as RankedRow[];
  if(ranked.length!==Math.max(0,Math.min(PUBLIC_PLAYER_PAGE_SIZE,count-(page-1)*PUBLIC_PLAYER_PAGE_SIZE)))
   throw new ApiError(503,'players_unavailable');
  if(includeSummary&&new Set(ranked.map(row=>row.id)).size!==ranked.length)throw new ApiError(503,'players_unavailable');
  const players=ranked.map(row=>{
   const player=project(row);
   if(player.marketValueBaseCc!==row.cached_market_value_cc)throw new ApiError(503,'players_unavailable');
   return player;
  });
  await assertOpeningPublished(db);const after=await readWorld(db);
  if(after.generation!==before.generation||after.revision!==before.revision)throw new ApiError(409,'stale_world');
  return {count,page,pageSize:PUBLIC_PLAYER_PAGE_SIZE,totalPages:Math.max(1,Math.ceil(count/PUBLIC_PLAYER_PAGE_SIZE)),players};
 }
 let count:number,rows:StoredRow[];
 if(page===1){
  // The first page always needs both results, even when the directory is
  // empty. D1 batch executes them in one transaction/round trip, without
  // changing the exact count, selected public fields or 50-row contract.
  const [countResult,pageResult]=await db.batch([
   db.prepare(countSql).bind(...values),
   db.prepare(pageSql).bind(...values,PUBLIC_PLAYER_PAGE_SIZE,0)
  ]);
  const value=(countResult?.results?.[0] as {n?:number}|undefined)?.n;
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||!pageResult?.results)
   throw new ApiError(503,'players_unavailable');
  count=value;
  rows=pageResult.results as unknown as StoredRow[];
 }else{
  // Preserve the current no-page-SELECT behavior for expired deep links.
  // OFFSET pages must recount: generation alone cannot detect new players
  // or contract writes, so reusing a client-supplied count is unsafe.
  const countRow=await db.prepare(countSql).bind(...values).first<{n:number}>();
  count=countRow?.n??0;
  const totalPages=Math.max(1,Math.ceil(count/PUBLIC_PLAYER_PAGE_SIZE));
  rows=page<=totalPages
   ?(await db.prepare(pageSql).bind(...values,PUBLIC_PLAYER_PAGE_SIZE,(page-1)*PUBLIC_PLAYER_PAGE_SIZE).all<StoredRow>()).results
   :[];
 }
 const totalPages=Math.max(1,Math.ceil(count/PUBLIC_PLAYER_PAGE_SIZE));
 if(includeSummary&&(rows.length!==Math.max(0,Math.min(PUBLIC_PLAYER_PAGE_SIZE,count-(page-1)*PUBLIC_PLAYER_PAGE_SIZE))||new Set(rows.map(row=>row.id)).size!==rows.length))throw new ApiError(503,'players_unavailable');
 await assertOpeningPublished(db);const after=await readWorld(db);
 if(after.generation!==before.generation||after.revision!==before.revision)throw new ApiError(409,'stale_world');
 return {
  count,page,pageSize:PUBLIC_PLAYER_PAGE_SIZE,totalPages,
  players:rows.map(project)
 };
}

/** #1159: keep the unit chosen by the signed-term reader; at most one key is present. */
function seasonalSalary(term:{currentSeasonalSalaryBaseCc?:number;currentSeasonalSalaryProvisionalCc?:number}):{salaryPerSeasonBaseCc?:number;salaryPerSeasonProvisionalCc?:number}{
 return term.currentSeasonalSalaryProvisionalCc===undefined?{salaryPerSeasonBaseCc:term.currentSeasonalSalaryBaseCc}
  :{salaryPerSeasonProvisionalCc:term.currentSeasonalSalaryProvisionalCc};
}

/** Public single-player read, sharing the directory projection and lifetime rules. */
export async function readPublicPlayer(db:Database,id:number){
 if(!Number.isSafeInteger(id)||id<1)throw new ApiError(422,'invalid_public_request');
 const before=await readWorld(db);await assertOpeningPublished(db);
 // Effective signed term only. No legacy fallback; public payload retains nullable clubKey.
 const row=await db.prepare(`SELECT p.id,p.payload_json,a.club_key,
  pro.season_number AS pro_season,pro.age AS pro_age,pro.occurred_at AS pro_time,pro.generation AS pro_generation,
  retired.season_number AS retired_season,retired.age AS retired_age,retired.occurred_at AS retired_time,retired.generation AS retired_generation,
  legacy.last_active_season AS legacy_retirement,
  (SELECT MIN(c.closed_tick) FROM player_signed_contracts c WHERE c.player_id=p.id AND c.world_generation=w.generation AND c.close_reason='retirement') AS legacy_tick_min,
  (SELECT MAX(c.closed_tick) FROM player_signed_contracts c WHERE c.player_id=p.id AND c.world_generation=w.generation AND c.close_reason='retirement') AS legacy_tick_max,
  CASE WHEN p.entry_season=0 AND p.world_generation=w.generation AND EXISTS(
   SELECT 1 FROM admin_operations o WHERE o.generation=w.generation
   AND o.command IN ('start-admin-calendar-v1','start-season-v1')
   AND o.resulting_revision=o.expected_revision+1 AND o.resulting_revision<=w.revision
   AND o.created_at>=p.created_at
   AND json_extract(o.outcome_json,'$.world.generation')=w.generation
   AND json_extract(o.outcome_json,'$.world.seasonNumber')=1
   AND json_extract(o.outcome_json,'$.world.day')=1
   AND json_extract(o.outcome_json,'$.world.phase')='active'
   AND json_extract(o.outcome_json,'$.world.revision')=o.resulting_revision
   ) THEN 1 ELSE 0 END AS legacy_opening,
  json_extract(p.payload_json,'$.initial_age') AS legacy_initial_age,
  p.entry_season AS legacy_entry_season,p.world_generation AS legacy_generation,p.created_at AS legacy_created_at,
  a.contract_id AS effective_contract_id,
  CASE WHEN portrait.status='approved'
    AND ((portrait.schema_version='player-portraits-v5' AND portrait.prompt_version='player-portrait-v4.2')
     OR (portrait.schema_version='player-portraits-v6' AND portrait.prompt_version='player-portrait-v4.3')
     OR (portrait.schema_version='player-portraits-v7' AND portrait.prompt_version='player-portrait-v4.4'))
    AND portrait.asset_key=('assets/players/portraits/' || p.id || '.webp')
    THEN 1 ELSE 0 END AS portrait_approved
  FROM generated_players p
  LEFT JOIN ${CURRENT_PLAYER_CONTRACTS_SQL} a ON a.player_id=p.id
  LEFT JOIN player_portrait_profiles portrait ON portrait.player_id=p.id
  JOIN world_state w ON w.id=1
  LEFT JOIN player_career_milestones pro ON pro.player_id=p.id AND pro.kind='turned_pro'
  LEFT JOIN player_career_milestones retired ON retired.player_id=p.id AND retired.kind='retired'
  LEFT JOIN player_retirement_seasons legacy ON legacy.player_id=p.id AND legacy.generation=w.generation
  WHERE p.id=?`)
  .bind(id).first<StoredDetailRow>();
 // Keep profile availability independent of contract-specific projection failures.
 // Both reads are fenced by the same world revision and publication checks.
 const contractDetails=row?await readPublicPlayerContractAtWorld(db,id,before,row.effective_contract_id).catch(()=>null):null;
 await assertOpeningPublished(db);const after=await readWorld(db);
 if(after.generation!==before.generation||after.revision!==before.revision||after.seasonNumber!==before.seasonNumber||after.day!==before.day||after.phase!==before.phase)throw new ApiError(409,'stale_world');
 if(!row)throw new ApiError(404,'player_not_found');
 const payload=JSON.parse(row.payload_json) as StoredPlayer;
 // Preserve the approved player projection; expose contract details separately.
 const clubKey=row.club_key;
 if(clubKey!==null&&(!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(clubKey)))
  throw new ApiError(503,'players_unavailable');
 const term=contractDetails?.contract;
 // Only display facts cross the public wire; the internal reader still validates accrual and signed terms.
 const contract=contractDetails&&term?{
  status:contractDetails.status,clubKey:term.clubKey,signedAt:term.signedAt,
  startTick:term.startTick,endTick:term.endTick,durationSeasons:term.durationSeasons,
  remainingDays:term.remainingDays,...seasonalSalary(term),
  paidThisSeasonBaseCc:term.paidThisSeasonBaseCc
 }:{status:contractDetails?.status??'unavailable'};
 return {player:{...projectPublicFootballerDirectoryRecord(payload,{publicId:row.id,currentAge:payload.age}),
  clubKey,portraitApproved:row.portrait_approved===1,
  careerMilestones:projectCareerMilestones(row,payload,before)},contract};
}
