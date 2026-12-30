import {readPublicClubRoster} from './public-club-roster-read.ts';
/** #613: V2-only anonymous sporting projections from independently verified
 * immutable lineup receipts. Wired to HTTP in the Draft/HOLD branch; not deployed.
 * Never re-simulates a match or reads current affiliations on a public GET.
 */
import {lineupTeamStatisticsV1,competitionPlayerIdentities,clubRosterTotals,projectClubOverviewData,enrichClubOverviewNames} from './club-sporting-projection.ts';
export {lineupTeamStatisticsV1,deriveInternationalClubStatus,clubRosterTotals} from './club-sporting-projection.ts';
import {readArchivedClubProjectionPage} from './closed-club-read.ts';
import {aggregateFrozenPlayerSeasonStats} from './player-season-statistics.mjs';
import {collectFrozenPlayerMatches,type VerifiedPlayerMatch} from './player-match-history.mjs';
import {readPlayerSeasonInventory,readSealedPlayerCounts,readSealedPlayerReceiptPage,resolveSealedMatchBoundary,matchBoundary,compareMatchBoundary,parsePlayerMatchCursor,encodePlayerMatchCursor,type CareerBounds,type MatchBoundary} from './closed-player-receipt-read.ts';
import {ApiError} from './errors.ts';
import type {Database} from './database.ts';
import type {WorldV1} from './types.ts';
import {readWorld} from './world-repository.ts';
import {assertOpeningPublished} from './opening-world-publication.ts';
import {loadSeasonSportingEvidence} from './season-sporting-evidence.ts';
import {loadSeasonSnapshotAuthority} from './season-snapshot-authority.ts';
import {readSeasonZeroAuthority} from './season-zero-entrants.ts';
import {canonicalHash} from './catalogue-snapshot.ts';
import type {KnockoutTie} from './knockout-progression.ts';
import {replayLineupSeasonV1} from './lineup-season-replay.ts';
import {projectDirectoryEvents,type DirectoryEventSummary} from './match-directory-events.mjs';
import type {LineupSportingScoreV1} from './lineup-sporting-day-plan.ts';
import type {LineupMatchResultV1} from './temporary-lineup-v1.mjs';
import {rankLeagueTable} from './league-standings.ts';
import {withOfficialClubMatchIds} from './public-club-fixture-match-ids.ts';
import type {Fixture} from './initial-schedule.ts';
import {readSeasonCalendarHash,readSeasonArchiveSummary,readSeasonCloseReceipt} from './season-evidence-repository.ts';
interface Archive {generation:string;calendar_hash:string;results_hash:string;knockout_hash:string;archive_hash:string;results_count:number;days_count:number;ties_count:number;created_at:number}
interface DayReceiptRow {day:number;outcome_hash:string}
// The frozen replay already verifies receipt contents and generation.
// This second read only needs ordered hashes for the sealed archive proof.
async function readV2Days(db:Database,season:number):Promise<DayReceiptRow[]>{
 return (await db.prepare(
  'SELECT day,outcome_hash FROM season_lineup_day_outcomes WHERE season_number=? ORDER BY day'
 ).bind(season).all<DayReceiptRow>()).results;
}
/** Read-only, independent season evidence metadata. The caller verifies all
 * receipts against the frozen replay and archive before publishing any data.
 * No mutable cache, weakened authority check or additional D1 query. */
export async function readPublicSeasonReceiptBundle(db:Database,season:number){
 if(!Number.isSafeInteger(season)||season<1)throw new ApiError(404,'not_found');
 const receiptRead=readV2Days(db,season);
 // Only hash order and cardinality are needed here. The replay above
 // already independently validates the complete immutable knockout plans.
 const tieRead=db.prepare(
  'SELECT plan_hash FROM season_knockout_ties WHERE season_number=? ORDER BY competition_id,phase_id,tie_id'
 ).bind(season).all<{plan_hash:string}>();
 const archiveRead=db.prepare('SELECT * FROM season_archives WHERE season_number=?')
  .bind(season).first<Archive>();
 const [receipts,tieRows,archive]=await Promise.all([receiptRead,tieRead,archiveRead]);
 return {receipts,ties:tieRows.results,archive};
}
async function countV2Days(db:Database,season:number):Promise<number>{
 const row=await db.prepare('SELECT COUNT(*) AS n FROM season_lineup_day_outcomes WHERE season_number=?')
  .bind(season).first<{n:number}>();
 return row?.n??0;
}
const competitionPattern=/^(?:(?:IT|ENG|ES|DE|FR|PT|NL|BR)-[12]|int-[12])$/;
const clubPattern=/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/;
function invalid():never{throw new ApiError(503,'sporting_data_unavailable')}
async function unchanged(db:Database,before:WorldV1){
 const after=await readWorld(db);
 if(after.generation!==before.generation||after.revision!==before.revision||after.seasonNumber!==before.seasonNumber||after.day!==before.day||after.phase!==before.phase)throw new ApiError(409,'stale_world');
}
function publicScore(result:LineupSportingScoreV1){
 return {homeGoals:result.homeGoals,awayGoals:result.awayGoals,resolution:result.resolution,
  extraTime:result.extraTime?{home:result.extraTime.home,away:result.extraTime.away}:null,
  penalties:result.penalties?{home:result.penalties.home,away:result.penalties.away}:null,winnerClubId:result.winnerClubId};
}
function projectFixtures(fixtures:readonly Fixture[],plans:readonly KnockoutTie[],results:ReadonlyMap<string,LineupSportingScoreV1>){
 const metadata=new Map(plans.flatMap(plan=>plan.fixtures.map(item=>[item.fixture.id,{phaseId:plan.phaseId,tieId:plan.tieId,leg:item.leg,neutral:item.neutral}] as const)));
 return fixtures.map(f=>({...f,...(metadata.get(f.id)??{phaseId:'league',tieId:null,leg:null,neutral:false}),result:results.has(f.id)?publicScore(results.get(f.id)!):null}));
}
/** Verified INT-24 progress. A round is completed only by its decisive last-leg receipt.
 * Elimination freezes the attained phase; champion/runner-up require a played final. */
/** Published entrants are independent of any fixture draw. A completed admin
 * receipt and the exact season snapshot both have to match server approval.
 * An unconfirmed scope must never inherit the other scope's public clubs. */
type EntrantScope='domestic'|'international';
async function confirmedScopeBeforeCalendar(db:Database,world:WorldV1,scope:EntrantScope){
 if(world.phase!=='active'||world.day<1||world.day>12)return null;
 const international=scope==='international';
 const eventId=international?'international:entrants':'domestic:entrants';
 const kind=international?'confirm-international-entrants':'confirm-domestic-entrants';
 const event=await db.prepare(
  'SELECT event_id,kind,scope,scheduled_day,status,completed_at,receipt_hash FROM season_admin_events WHERE season_number=? AND event_id=?'
 ).bind(world.seasonNumber,eventId).first<{
  event_id:string;kind:string;scope:string;scheduled_day:number;status:string;completed_at:number|null;receipt_hash:string|null
 }>();
 if(!event||event.status==='scheduled')return null;
 if(event.event_id!==eventId||event.kind!==kind||event.scope!==scope||
    event.status!=='completed'||!Number.isSafeInteger(event.scheduled_day)||
    event.scheduled_day<1||event.scheduled_day>world.day||
    !Number.isSafeInteger(event.completed_at)||Number(event.completed_at)<=0)return invalid();
 const {snapshot}=await loadSeasonSnapshotAuthority(db,world);
 const season=await db.prepare(
  'SELECT generation,participants_hash,rules_hash,snapshot_json FROM seasons WHERE season_number=?'
 ).bind(world.seasonNumber).first<{generation:string;participants_hash:string;rules_hash:string;snapshot_json:string}>();
 if(!season||season.generation!==world.generation||season.participants_hash!==snapshot.participantsHash||
    season.rules_hash!==snapshot.rulesHash)return invalid();
 let recorded:unknown;
 try{recorded=JSON.parse(season.snapshot_json)}catch{return invalid()}
 if(await canonicalHash(recorded)!==await canonicalHash(snapshot))return invalid();
 const receipt=await canonicalHash({schemaVersion:1,season:world.seasonNumber,generation:world.generation,
  eventId,kind,participantsHash:snapshot.participantsHash,rulesHash:snapshot.rulesHash});
 if(event.receipt_hash!==receipt)return invalid();
 return {snapshot,participantsHash:snapshot.participantsHash};
}
async function confirmedEntrantsBeforeCalendar(db:Database,world:WorldV1,competitionId:string){
 const scope=competitionId.startsWith('int-')?'international':'domestic';
 const confirmed=await confirmedScopeBeforeCalendar(db,world,scope);
 if(!confirmed)return null;
 const binding=confirmed.snapshot.bindings.find(b=>b.competitionId===competitionId);
 if(!binding)return invalid();
 return {binding,participantsHash:confirmed.participantsHash};
}
// The exact approved scopes, never static division membership or staged draws.
function clubEntrantsFromScopes(
 clubKey:string,season:number,
 scopes:readonly ({snapshot:{bindings:readonly {competitionId:string;clubIds:readonly string[]}[]}}|null)[]
){
 const bindings=scopes.flatMap((entry,index)=>entry?.snapshot.bindings.filter(b=>
  b.competitionId.startsWith('int-')===(index===1)&&b.clubIds.includes(clubKey))??[]);
 if(bindings.length>2||bindings.filter(b=>!b.competitionId.startsWith('int-')).length>1)return invalid();
 return bindings.map(b=>({competitionId:b.competitionId,
  category:b.competitionId.startsWith('int-')?'international' as const:'domestic' as const,
  season,position:null,points:0,cupStatus:null,nextMatch:null}));
}
async function readPublicProjection(db:Database,competitionId:string,selectedSeason:number,calendarDay?:number,rosterStats=false,includeClubRecords=false,dayReceiptIds?:Map<string,number>,dayEvents?:Map<string,DirectoryEventSummary>){
 const clubKey=competitionId.startsWith('club:')?competitionId.slice('club:'.length):null;
 const fixturesClubKey=competitionId.startsWith('club-fixtures:')?competitionId.slice('club-fixtures:'.length):null;
 const playerKey=/^player(?:-matches)?:([1-9][0-9]*)$/.exec(competitionId);
 const playerMatches=competitionId.startsWith('player-matches:');
 const playerId=playerKey&&Number.isSafeInteger(Number(playerKey[1]))?Number(playerKey[1]):null;
 if((competitionId!=='world'&&!competitionPattern.test(competitionId)&&!(clubKey&&clubPattern.test(clubKey))&&!(fixturesClubKey&&clubPattern.test(fixturesClubKey))&&!playerId)||!Number.isSafeInteger(selectedSeason)||selectedSeason<1||competitionId==='world'&&(typeof calendarDay!=='number'||!Number.isInteger(calendarDay)||calendarDay<1||calendarDay>56))throw new ApiError(404,'not_found');
 const world=await readWorld(db);
 const base={schemaVersion:1 as const,providerId:'authoritative-world' as const,...(competitionId==='world'?{scope:'calendar' as const,day:calendarDay}:clubKey?{clubKey}:fixturesClubKey?{clubKey:fixturesClubKey}:playerId?{playerId}:{competitionId}),selectedSeason,world};
 const empty=async(status:'empty'|'unavailable',reason:string)=>{
  await unchanged(db,world);
  return {...base,status,reason,provenance:{kind:'none',resultAuthority:null,sourceRef:null},data:null};
 };
 // Selected seasons are never silently mapped to another season. All
 // season-scoped projections share the same verified snapshot authority.
 if(world.seasonNumber===0){
  if(selectedSeason!==1||!competitionPattern.test(competitionId))return empty('empty','season-not-prepared');
  const zero=await readSeasonZeroAuthority(db,world);
  const scope=competitionId.startsWith('int-')?'international':'domestic';
  if(!zero.approved[scope])return empty('empty','season-not-prepared');
  const binding=zero.snapshot.bindings.find(b=>b.competitionId===competitionId);
  if(!binding)invalid();
  const data={entrantsOnly:true as const,season:1,seasonState:{day:0,phase:'unstarted' as const},
   rulesVersion:binding!.rulesVersion,participants:[...binding!.clubIds]};
  await unchanged(db,world);
  return {...base,status:'partial' as const,reason:null,
   provenance:{kind:'authoritative' as const,resultAuthority:'confirmed-entrants-v1' as const,
    sourceRef:`world:${world.generation}:season:0:entrants:${scope}:${zero.snapshotHash}`},data};
 }
 if(selectedSeason>world.seasonNumber)return empty('empty','season-not-prepared');
 const viewedWorld=selectedSeason===world.seasonNumber?world:{...world,seasonNumber:selectedSeason,day:56,phase:'closed' as const};
 try{
  const published=await readSeasonCalendarHash(db,selectedSeason);
  if(!published){
   // Staged fixtures, participant lists and draw outputs remain private until publication.
   const leaked=await countV2Days(db,selectedSeason);
   if(leaked||viewedWorld.day>12||viewedWorld.phase==='closed')invalid();
   if(selectedSeason>=3){
    const {snapshot}=await loadSeasonSnapshotAuthority(db,viewedWorld);
    const stored=await db.prepare('SELECT generation,participants_hash,rules_hash,snapshot_json FROM seasons WHERE season_number=?').bind(selectedSeason).first<{generation:string;participants_hash:string;rules_hash:string;snapshot_json:string}>();
    if(!stored||stored.generation!==world.generation||stored.participants_hash!==snapshot.participantsHash||stored.rules_hash!==snapshot.rulesHash||await canonicalHash(JSON.parse(stored.snapshot_json))!==await canonicalHash(snapshot))invalid();
   }
   if(clubKey){
    const scopes=await Promise.all([
     confirmedScopeBeforeCalendar(db,viewedWorld,'domestic'),
     confirmedScopeBeforeCalendar(db,viewedWorld,'international')
    ]);
    const confirmed=scopes.find(Boolean);
    if(!confirmed)return await empty('empty','calendar-unpublished');
    const data={season:selectedSeason,entrantsOnly:true as const,
     memberships:clubEntrantsFromScopes(clubKey,selectedSeason,scopes)};
    await unchanged(db,world);
    return {...base,status:'partial' as const,reason:null,
     provenance:{kind:'authoritative' as const,resultAuthority:'confirmed-entrants-v1' as const,
      sourceRef:`club:${world.generation}:season:${selectedSeason}:entrants:${confirmed.participantsHash}`},data};
   }
   if(!competitionPattern.test(competitionId))return await empty('empty','calendar-unpublished');
   const entrants=await confirmedEntrantsBeforeCalendar(db,viewedWorld,competitionId);
   if(!entrants)return await empty('empty','calendar-unpublished');
   const data={entrantsOnly:true as const,season:selectedSeason,
    seasonState:{day:viewedWorld.day,phase:viewedWorld.phase},rulesVersion:entrants.binding.rulesVersion,
    participants:[...entrants.binding.clubIds]};
   await unchanged(db,world);
   return {...base,status:'partial' as const,reason:null,
    provenance:{kind:'authoritative' as const,resultAuthority:'confirmed-entrants-v1' as const,
     sourceRef:`world:${world.generation}:season:${selectedSeason}:entrants:${entrants.participantsHash}`},data};
  }
  const evidence=await loadSeasonSportingEvidence(db,viewedWorld);
  // One verified frozen V2 chain is authoritative for all competitions.
  // Replaying progression does not resimulate a match or consult current rosters.
  const replay=await replayLineupSeasonV1(db,viewedWorld,evidence,viewedWorld.day);
  const {receipts,ties,archive}=await readPublicSeasonReceiptBundle(db,selectedSeason);
  if(receipts.length!==replay.days.length)invalid();
  const state=replay.progression,storedResults=state.results;
  if(ties.length!==state.ties.size)invalid();
  // An archive may be sealed while its season is still active on day 56.
  // History becomes public only after the separate close event receipt.
  if(archive&&viewedWorld.phase!=='closed'&&viewedWorld.day!==56)invalid();
  if(viewedWorld.phase==='closed'){
   if(!archive||viewedWorld.day!==56||archive.generation!==world.generation||archive.calendar_hash!==evidence.calendar.calendar_hash||archive.days_count!==56||archive.results_count!==4082||archive.ties_count!==54||storedResults.size!==4082||ties.length!==54||!Number.isSafeInteger(archive.created_at)||archive.created_at<=0)invalid();
   const resultsHash=await canonicalHash(receipts.map(r=>r.outcome_hash)),knockoutHash=await canonicalHash(ties.map(t=>t.plan_hash));
   const archiveHash=await canonicalHash({schemaVersion:1,season:selectedSeason,generation:world.generation,calendarHash:evidence.calendar.calendar_hash,resultsHash,knockoutHash,resultsCount:4082,daysCount:56,tiesCount:54});
   if(archive.results_hash!==resultsHash||archive.knockout_hash!==knockoutHash||archive.archive_hash!==archiveHash)invalid();
   const summary=await readSeasonArchiveSummary(db,selectedSeason);
   const closure=await readSeasonCloseReceipt(db,selectedSeason);
   if(!summary||summary.generation!==world.generation||summary.archive_hash!==archiveHash||!closure||closure.status!=='completed'||closure.receipt_hash!==archiveHash)invalid();
   if(await canonicalHash(JSON.parse(summary.summary_json))!==summary.summary_hash)invalid();
  }else if(archive){
   if(viewedWorld.day!==56||archive.generation!==world.generation)invalid();
  }
  // #712 shares the exact Stats replay/archive and publication fences.
  // Do not query or re-simulate individual matches for a public listing.
  if(playerId&&playerMatches){
   const metadata=new Map<string,{kind:string;phaseId:string;neutral:boolean;leg:number|null;round:number;marker:string}>();
   for(const fixture of evidence.schedule.fixtures)
    metadata.set(fixture.id,{kind:'league',phaseId:'league',neutral:false,leg:null,round:fixture.round,marker:fixture.marker});
   for(const tie of state.ties.values())for(const entry of tie.fixtures)
    metadata.set(entry.fixture.id,{kind:'knockout',phaseId:tie.phaseId,neutral:entry.neutral,leg:entry.leg,
     round:entry.fixture.round,marker:entry.fixture.marker});
   const matches=collectFrozenPlayerMatches(playerId,selectedSeason,replay.frozenMatches.values(),metadata);
   await unchanged(db,world);
   return {...base,status:viewedWorld.phase==='closed'?'available' as const:'partial' as const,reason:null,
    provenance:{kind:'authoritative' as const,resultAuthority:'temporary-lineup-v1' as const,
     sourceRef:'player-matches:'+world.generation+':season:'+selectedSeason+':'+evidence.calendar.calendar_hash},
    data:{season:selectedSeason,matches}};
  }
  // Player Stats reuses this same verified season/archive replay exactly once.
  // No per-competition or per-match public calls or live-affiliation inference.
  if(playerId){
   const stats=aggregateFrozenPlayerSeasonStats(playerId,replay.frozenMatches.values());
   await unchanged(db,world);
   return {...base,status:viewedWorld.phase==='closed'?'available' as const:'partial' as const,reason:null,
    provenance:{kind:'authoritative' as const,resultAuthority:'temporary-lineup-v1' as const,
     sourceRef:'player-stats:'+world.generation+':season:'+selectedSeason+':'+evidence.calendar.calendar_hash},
    data:{season:selectedSeason,...stats}};
  }
  // Read one validated world and one season evidence set, not a club history
  // request plus a separate full projection for every competition.
  if(fixturesClubKey){
   const affiliations=evidence.snapshot.bindings.filter(b=>b.clubIds.includes(fixturesClubKey));
   const domestic=affiliations.filter(b=>!b.competitionId.startsWith('int-'));
   if((affiliations.length>0&&domestic.length!==1)||affiliations.length>2||
     new Set(affiliations.map(b=>b.competitionId)).size!==affiliations.length)invalid();
   const plans=[...state.ties.values()],competitionIds=new Set(affiliations.map(b=>b.competitionId));
   const all=[...evidence.schedule.fixtures,...plans.flatMap(p=>p.fixtures.map(item=>item.fixture))];
   const fixtures=projectFixtures(all.filter(f=>f.homeClubId===fixturesClubKey||f.awayClubId===fixturesClubKey),
    plans,storedResults).sort((a,b)=>a.day-b.day||a.competitionId.localeCompare(b.competitionId,'en')||
     a.marker.localeCompare(b.marker,'en')||a.id.localeCompare(b.id,'en'));
   if(fixtures.some(f=>!competitionIds.has(f.competitionId)||
     (f.result!==null)!==(f.day<=viewedWorld.day)))invalid();
   if(rosterStats){
    const clubFixtures=all.filter(f=>f.homeClubId===fixturesClubKey||f.awayClubId===fixturesClubKey);
    const {complete,totals}=clubRosterTotals(fixturesClubKey,clubFixtures,storedResults,replay.frozenMatches);
    const breakdown=[...competitionIds].map(id=>({id,...clubRosterTotals(fixturesClubKey,
     clubFixtures.filter(f=>f.competitionId===id),storedResults,replay.frozenMatches)}));
    await unchanged(db,world);
    return {...base,status:'available' as const,data:{complete,totals,breakdown}};
   }
   // Carry persisted public IDs in the verified club response so the client
   // does not download two full public competition match collections.
   const linked=await withOfficialClubMatchIds(db,world.generation,selectedSeason,
    fixturesClubKey,[...competitionIds],fixtures);
   const data={season:selectedSeason,seasonState:{day:viewedWorld.day,phase:viewedWorld.phase},
    competitions:[...competitionIds],fixtures:linked};
   await unchanged(db,world);
   return {...base,status:viewedWorld.phase==='closed'?'available' as const:'partial' as const,reason:null,
    provenance:{kind:'authoritative' as const,resultAuthority:'temporary-lineup-v1' as const,
     sourceRef:'club-fixtures:'+world.generation+':season:'+selectedSeason+':'+evidence.calendar.calendar_hash},data};
  }
  // One validated snapshot/progression reconstructs every current club membership.
  // Avoid four independent full competition projections and their repeated D1 reads.
  if(clubKey){
   const data=await enrichClubOverviewNames(db,await projectClubOverviewData(clubKey,evidence,replay,viewedWorld.day,includeClubRecords));
   await unchanged(db,world);
   return {...base,status:viewedWorld.phase==='closed'?'available' as const:'partial' as const,reason:null,
    provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',sourceRef:`club:${world.generation}:season:${selectedSeason}:${evidence.calendar.calendar_hash}`},data};
  }
  if(competitionId==='world'){
   const plans=[...state.ties.values()];
   const all=[...evidence.schedule.fixtures,...plans.flatMap(p=>p.fixtures.map(item=>item.fixture))].filter(f=>f.day===calendarDay);
   const canonical=(await import('../../assets/world-calendar-model.js')).default.createSeason(selectedSeason) as {days:{events:{marker:string}[]}[]};
   if(dayReceiptIds||dayEvents)for(const f of all){
    const receipt=replay.frozenMatches.get(f.id);
    if(receipt){
     dayReceiptIds?.set(f.id,receipt.matchId);
     dayEvents?.set(f.id,projectDirectoryEvents(receipt.receipt.result as unknown as LineupMatchResultV1));
    }
   }
   const priorities=new Map(canonical.days[calendarDay!-1].events.map((e,i)=>[e.marker,i]));
   all.sort((a,b)=>(Number(priorities.get(a.marker))-Number(priorities.get(b.marker)))||a.competitionId.localeCompare(b.competitionId,'en')||a.id.localeCompare(b.id,'en'));
   const data={season:selectedSeason,seasonState:{day:viewedWorld.day,phase:viewedWorld.phase},day:calendarDay,calendarHash:evidence.calendar.calendar_hash,rulesHash:evidence.snapshot.rulesHash,
    competitions:evidence.snapshot.bindings.map(b=>({id:b.competitionId,rulesVersion:b.rulesVersion,clubIds:[...b.clubIds]})),
    fixtures:projectFixtures(all,plans,storedResults)};
   await unchanged(db,world);
   return {...base,status:viewedWorld.phase==='closed'?'available' as const:'partial' as const,reason:null,
    provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',sourceRef:`world:${world.generation}:season:${selectedSeason}:${evidence.calendar.calendar_hash}`},data};
  }
  const binding=evidence.snapshot.bindings.find(b=>b.competitionId===competitionId);if(!binding)invalid();
  const leagueFixtures=evidence.schedule.fixtures.filter(f=>f.competitionId===competitionId);
  const plans=[...state.ties.values()].filter(t=>t.competitionId===competitionId);
  const fixtures=[...leagueFixtures,...plans.flatMap(t=>t.fixtures.map(f=>f.fixture))].sort((a,b)=>a.day-b.day||a.id.localeCompare(b.id,'en'));
  const table=await rankLeagueTable(competitionId,binding.clubIds,leagueFixtures,storedResults,evidence.schedule.seed,{throughDay:viewedWorld.day});
  const standings={complete:leagueFixtures.every(f=>storedResults.has(f.id)),rows:table.map(({drawKey,...row})=>row)};
  const recordedStats=lineupTeamStatisticsV1(binding.clubIds,fixtures,storedResults,replay.frozenMatches);
  const enriched=await competitionPlayerIdentities(db,recordedStats.players);
  const stats={...recordedStats,players:enriched.map((p,i)=>({...p,archivedName:recordedStats.players[i]!.displayName}))};
  const playerCoverage=fixtures.every(f=>{
   if(!storedResults.has(f.id))return true;
   const match=replay.frozenMatches.get(f.id)?.receipt.result as unknown as LineupMatchResultV1|undefined;
   return match?.home.kind==='real_xi'&&match.away.kind==='real_xi';
  });
  const final=fixtures.find(f=>f.marker===(competitionId==='int-1'?'SOVEREIGN-FINAL':'FEDERATION-FINAL'));
  const championClubId=competitionId.startsWith('int-')?(final?storedResults.get(final.id)?.winnerClubId:null):table[0]?.clubId;
  if(archive&&!championClubId)invalid();
  const data={season:selectedSeason,seasonState:{day:viewedWorld.day,phase:viewedWorld.phase},rulesVersion:binding.rulesVersion,participants:[...binding.clubIds],
   playerRecordVersion:1,playerCoverage,fixtures:projectFixtures(fixtures,plans,storedResults),standings,statistics:stats,
   calendar:Array.from({length:56},(_,i)=>({day:i+1,fixtureIds:fixtures.filter(f=>f.day===i+1).map(f=>f.id),played:fixtures.filter(f=>f.day===i+1&&storedResults.has(f.id)).length})),
   history:viewedWorld.phase==='closed'&&archive?{season:selectedSeason,archiveHash:archive.archive_hash,closedAt:archive.created_at,championClubId,playerRecordVersion:1,playerCoverage,finalStandings:standings.rows,statistics:stats}:null};
  await unchanged(db,world);
  return {...base,status:viewedWorld.phase==='closed'?'available' as const:'partial' as const,reason:null,
   provenance:{kind:'authoritative',resultAuthority:'temporary-lineup-v1',sourceRef:`world:${world.generation}:season:${selectedSeason}:${evidence.calendar.calendar_hash}`},data};
 }catch(error){if(error instanceof ApiError&&error.code==='stale_world')throw error;return invalid()}
}

export function readPublicSportingSeasonLineupV1(db:Database,competitionId:string,selectedSeason:number){
 if(!competitionPattern.test(competitionId))throw new ApiError(404,'not_found');
 return readPublicProjection(db,competitionId,selectedSeason);
}
export function readPublicCalendarDayLineupV1(db:Database,selectedSeason:number,day:number,receiptIds?:Map<string,number>,dayEvents?:Map<string,DirectoryEventSummary>){return readPublicProjection(db,'world',selectedSeason,day,false,false,receiptIds,dayEvents)}

/** One read-only, canonically validated club-season fixtures response. */
export function readPublicClubFixturesLineupV1(db:Database,clubKey:string,selectedSeason:number){
 if(!clubPattern.test(clubKey))throw new ApiError(404,'not_found');
 return readPublicProjection(db,'club-fixtures:'+clubKey,selectedSeason);
}
export async function readPublicRosterStats(db:Database,clubKey:string,season:number|null){
 const world=await readWorld(db);
 const selectedSeason=season??world.seasonNumber;
 const projection=selectedSeason>0?await readPublicProjection(db,'club-fixtures:'+clubKey,selectedSeason,undefined,true).catch(error=>{
  if(error instanceof ApiError&&error.code==='sporting_data_unavailable')return null;
  throw error;
 }):null;
 const data=projection?.data;
 const complete=data&&'complete' in data?data.complete:
  selectedSeason===0&&world.seasonNumber===0||(projection&&'reason' in projection&&projection.reason==='calendar-unpublished');
 // The standard fixtures projection does not expose roster aggregates.
 // Only the verified stats projection has these optional arrays; keep absent
 // fields separate from recorded zero-valued match statistics.
 const totals=new Map(data&&'totals' in data?(data.totals?.map(p=>[p.playerId,p])??[]):[]);
 const breakdown=data&&'breakdown' in data?(data.breakdown?.map(c=>({
  id:c.id,complete:c.complete,rows:new Map(c.totals.map(p=>[p.playerId,p]))
 }))??[]):[];
 // Preserve nullable event metrics from verified frozen receipts.
 // Missing event coverage must never become a recorded zero.
 function numbers(recorded:boolean,row:ReturnType<typeof clubRosterTotals>['totals'][number]|undefined){
  if(!recorded)return null;
  const appearances=row?.appearances??0,starts=row?.starts??0,minutes=row?.minutes??0,goals=row?.goals??0;
  const assists=row?row.assists:0,subAppearances=row?row.subAppearances:0;
  const cleanSheets=row?row.cleanSheets:0,redCards=row?row.redCards:0,yellowCards=row?row.yellowCards:0;
  const ratedAppearances=row?.ratedAppearances??0,averageRating=row?.averageRating??null;
   const mvpCoveredAppearances=row?.mvpCoveredAppearances??0,mvpAwards=row?row.mvpAwards:0;
  const goalsAssistsPer90=assists!==null&&minutes>0
   ?Math.round((goals+assists)*90/minutes*100)/100:null;
  return {appearances,starts,subAppearances,minutes,goals,assists,cleanSheets,yellowCards,redCards,
   ratedAppearances,averageRating,goalsAssistsPer90,mvpAwards,mvpCoveredAppearances};
 }
 const roster=await readPublicClubRoster(db,clubKey);
 await unchanged(db,world);
 return {...roster,season:selectedSeason,competitions:breakdown.map(c=>c.id),players:roster.players.map(player=>{
  const row=totals.get(player.id);
  const {id,display_name,nationality,primary_position,secondary_positions}=player;
  return {id,display_name,nationality,primary_position,secondary_positions,stats:numbers(!!complete,row),
   competitionStats:Object.fromEntries(breakdown.map(c=>[c.id,numbers(c.complete,c.rows.get(id))]))};
 })};
}
/** Compact, validated club overview: exactly one public HTTP request per selected season. */
export function readPublicClubOverviewLineupV1(db:Database,clubKey:string,selectedSeason:number){
 if(!clubPattern.test(clubKey))throw new ApiError(404,'not_found');
 return readPublicProjection(db,'club:'+clubKey,selectedSeason);
}


/** One read-only HTTP projection for a club's complete supported history.
 * Reuses the same authoritative, per-season receipts and club projections as
 * the public season endpoints; no independent score source or DB writes.
 */
export async function readPublicClubHistoryLineupV1(db:Database,clubKey:string){
 if(!clubPattern.test(clubKey))throw new ApiError(404,'not_found');
 const world=await readWorld(db);
 if(world.seasonNumber===0){
  const zero=await readSeasonZeroAuthority(db,world);
  const scopes=[
   zero.approved.domestic?{snapshot:zero.snapshot}:null,
   zero.approved.international?{snapshot:zero.snapshot}:null
  ];
  const confirmed=scopes.some(Boolean);
  const inaugural={schemaVersion:1 as const,providerId:'authoritative-world' as const,
   clubKey,selectedSeason:1,world,status:confirmed?'partial' as const:'empty' as const,
   reason:confirmed?null:'season-not-prepared',
   provenance:confirmed?
    {kind:'authoritative' as const,resultAuthority:'confirmed-entrants-v1' as const,
     sourceRef:`club:${world.generation}:season:1:entrants:${zero.snapshotHash}`}:
    {kind:'none' as const,resultAuthority:null,sourceRef:null},
   data:confirmed?{season:1,entrantsOnly:true as const,
    memberships:clubEntrantsFromScopes(clubKey,1,scopes)}:null};
  await unchanged(db,world);
  return {schemaVersion:1 as const,providerId:'authoritative-world' as const,clubKey,world,
   status:'available' as const,reason:null,
   provenance:{kind:'authoritative' as const,resultAuthority:'temporary-lineup-v1' as const,
    sourceRef:'club-history:'+world.generation+':revision:'+world.revision},
   data:{overviews:[],inaugural}};
 }
 const overviews=[];
 const closedThrough=world.phase==='closed'?world.seasonNumber:world.seasonNumber-1;
 let after=0;
 while(after<closedThrough){
  const page=await readArchivedClubProjectionPage(db,world,clubKey,after,closedThrough);
  if(!page.length)return invalid();
  for(const entry of page){
   if(entry.season!==after+1)return invalid();
   const overview=entry.data?{schemaVersion:1 as const,providerId:'authoritative-world' as const,clubKey,
    selectedSeason:entry.season,world,status:'available' as const,reason:null,
    provenance:{kind:'authoritative' as const,resultAuthority:'temporary-lineup-v1' as const,
     sourceRef:`club:${world.generation}:season:${entry.season}:${entry.calendarHash}`},data:await enrichClubOverviewNames(db,entry.data)}
    :await readPublicProjection(db,'club:'+clubKey,entry.season,undefined,false,true);
   overviews.push(overview);after=entry.season;
  }
 }
 if(closedThrough<world.seasonNumber)
  overviews.push(await readPublicProjection(db,'club:'+clubKey,world.seasonNumber,undefined,false,true));
 // Do not combine season snapshots across a reset, new generation, or advance.
 if(overviews.some(v=>v.world.generation!==world.generation||
   v.world.revision!==world.revision||v.world.seasonNumber!==world.seasonNumber||
   v.world.day!==world.day||v.world.phase!==world.phase))
  throw new ApiError(409,'stale_world');
 await unchanged(db,world);
 return {schemaVersion:1 as const,providerId:'authoritative-world' as const,clubKey,world,
  status:'available' as const,reason:null,
  provenance:{kind:'authoritative' as const,resultAuthority:'temporary-lineup-v1' as const,
   sourceRef:'club-history:'+world.generation+':revision:'+world.revision},
  data:{overviews}};
}

/** #578 — One batched anonymous, read-only player Stats response.
 * Each verified season replays once; current affiliation never reconstructs history.
 */
/** Sporting seasons only; lastActiveSeason must come from a recorded retirement, never an estimate. */
export function playerStatsCareerSeasons(entrySeason:number,currentSeason:number,lastActiveSeason:number|null=null){
 const first=Math.max(1,entrySeason),last=Math.min(currentSeason,lastActiveSeason??currentSeason);
 return Array.from({length:Math.max(0,last-first+1)},(_,i)=>first+i);
}
/** Current generation only. Retired identity is not deleted. Use an exact
 * recorded retirement tick when present, never infer from age or last match.
 * Legacy retirements without that record retain verified seasons rather than
 * guessing a career end; future transitions record the exact boundary.
 */
async function readCareerBounds(db:Database,world:WorldV1,playerId:number):Promise<CareerBounds&{unknownRetirement:boolean}>{
 const row=await db.prepare(`SELECT p.entry_season,p.world_generation,
  json_extract(p.payload_json,'$.career_status') AS career_status,
  (SELECT last_active_season FROM player_retirement_seasons t WHERE t.generation=? AND t.player_id=p.id) AS retirement_season,
  (SELECT MIN(c.closed_tick) FROM player_signed_contracts c WHERE c.player_id=p.id AND c.world_generation=? AND c.close_reason='retirement') AS retirement_tick,
  (SELECT MAX(c.closed_tick) FROM player_signed_contracts c WHERE c.player_id=p.id AND c.world_generation=? AND c.close_reason='retirement') AS retirement_last_tick
  FROM generated_players p WHERE p.id=?`).bind(world.generation,world.generation,world.generation,playerId)
  .first<{entry_season:number;world_generation:string;career_status:string|null;retirement_season:number|null;retirement_tick:number|null;retirement_last_tick:number|null}>();
 if(!row)throw new ApiError(404,'player_not_found');
 if(!Number.isSafeInteger(row.entry_season)||row.entry_season<0)return invalid();
 // Player identities may survive Reset Season 0. An entry season from an
 // older generation is not a career-start constraint in the new world.
 const first=row.world_generation===world.generation?Math.max(1,row.entry_season):1;
 let end=row.retirement_season;
 if(row.retirement_tick!==null){
  if(row.retirement_tick!==row.retirement_last_tick||!Number.isSafeInteger(row.retirement_tick)||row.retirement_tick<56||row.retirement_tick%56!==0)return invalid();
  const season=row.retirement_tick/56;
  if(end!==null&&end!==season)return invalid();
  end=season;
 }
 if(end!==null&&(!Number.isSafeInteger(end)||end<first||end>world.seasonNumber||row.career_status!=='retired'))return invalid();
 return {first,last:Math.min(world.seasonNumber,end??world.seasonNumber),unknownRetirement:row.career_status==='retired'&&end===null};
}
const sameProjectionWorld=(a:WorldV1,b:WorldV1)=>a.generation===b.generation&&a.revision===b.revision&&a.seasonNumber===b.seasonNumber&&a.day===b.day&&a.phase===b.phase;
async function verifiedPlayerProjection(db:Database,world:WorldV1,playerId:number,season:number,matches=false){
 const item=await readPublicProjection(db,(matches?'player-matches:':'player:')+playerId,season);
 if(!sameProjectionWorld(item.world,world))throw new ApiError(409,'stale_world');
 if(!('reason' in item)||!('provenance' in item))return invalid();
 return item;
}
/** A retired legacy identity without an authoritative boundary still owns its
 * verified appearances. Do not infer the retirement season from age or last
 * appearance; only label a later zero/unprepared season as uncertain. */
export function flagUncertainRetirementSeasons<T extends {season:number;status:string;reason?:string|null;provenance:unknown;data:unknown}>(seasons:T[],unknownRetirement:boolean){
 if(!unknownRetirement)return seasons;
 const total=(row:T)=>(row.data as {total?:{appearances?:number}}|null)?.total?.appearances;
 const latest=seasons.reduce((last,row)=>typeof total(row)==='number'&&total(row)!>0?Math.max(last,row.season):last,0);
 return seasons.map(row=>row.season>latest&&
  (total(row)===0&&['available','partial'].includes(row.status)||row.status==='empty')?
  {...row,status:'unavailable' as const,reason:'career-boundary-unknown',
   provenance:{kind:'none' as const,resultAuthority:null,sourceRef:null},data:null}:row);
}
export async function readPublicPlayerStatsLineupV1(db:Database,playerId:number){
 if(!Number.isSafeInteger(playerId)||playerId<1)throw new ApiError(422,'invalid_public_request');
 const world=await readWorld(db);
 await assertOpeningPublished(db);
 const bounds=await readCareerBounds(db,world,playerId);
 const inventory=await readPlayerSeasonInventory(db,world,bounds);
 const base={schemaVersion:1 as const,providerId:'authoritative-world' as const,playerId,world};
 // Closed archives with complete attestation are read by player index, never
 // re-simulated or fully replayed. Keep at most ONE season's raw receipts in
 // memory; aggregate as chronological keyset pages cross season boundaries.
 const indexed=new Map<number,ReturnType<typeof aggregateFrozenPlayerSeasonStats>>();
 const sealed=inventory.filter(s=>s.indexed);
 if(sealed.length){
  const counts=await readSealedPlayerCounts(db,world,playerId,bounds);
  const expected=new Map<number,number>();
  for(const row of counts)expected.set(row.season,(expected.get(row.season)??0)+row.n);
  let after:MatchBoundary|null=null,season:number|null=null,records:unknown[]=[];
  const flush=()=>{
   if(season===null)return;
   if(indexed.has(season)||records.length!==expected.get(season))return invalid();
   indexed.set(season,aggregateFrozenPlayerSeasonStats(playerId,records));records=[];
  };
  for(;;){
   const page=await readSealedPlayerReceiptPage(db,world,playerId,{...bounds,season:'all',competition:'all'},after,64);
   for(const row of page){
    const boundary=matchBoundary(row.item);
    if(after&&compareMatchBoundary(boundary,after)<=0)return invalid();
    if(row.item.season!==season){flush();season=row.item.season}
    records.push(row.record);after=boundary;
   }
   if(page.length<64)break;
  }
  flush();
  if(indexed.size!==expected.size)return invalid();
 }
 const seasons=[];
 // Unsealed legacy archives and the current season still use independent
 // canonical replay. Run sequentially, not one unbounded concurrent fan-out.
 for(const row of [...inventory].reverse()){
  if(row.indexed){
   const stats=indexed.get(row.season)??aggregateFrozenPlayerSeasonStats(playerId,[]);
   seasons.push({season:row.season,status:row.sealed?'available' as const:'partial' as const,reason:null,
    provenance:{kind:'authoritative' as const,resultAuthority:'temporary-lineup-v1' as const,
     sourceRef:'player-stats:'+world.generation+':season:'+row.season+':'+row.calendarHash},
    data:{season:row.season,...stats}});
  }else{
   const item=await verifiedPlayerProjection(db,world,playerId,row.season);
   seasons.push({season:item.selectedSeason,status:item.status,reason:item.reason,provenance:item.provenance,data:item.data});
  }
 }
 await assertOpeningPublished(db);await unchanged(db,world);
 return {...base,status:seasons.length===0?'empty' as const:'available' as const,
  reason:world.seasonNumber===0?'season-zero':seasons.length===0?'outside-career':null,seasons:flagUncertainRetirementSeasons(seasons,bounds.unknownRetirement)};
}

/** Anonymous verified match history, one bounded closed-archive keyset page.
 * Legacy/current fallback matches are merged in the same canonical ordering.
 * The opaque cursor retains the existing wire format and is checked against
 * both the filter and an actual appearance belonging to this player.
 */
export async function readPublicPlayerMatchesLineupV1(
 db:Database,playerId:number,options:{season:'all'|number;competition:string;cursor:string|null;limit:number}
){
 if(!Number.isSafeInteger(playerId)||playerId<1||!options||
  !(options.season==='all'||Number.isSafeInteger(options.season)&&options.season>=1)||
  !(options.competition==='all'||competitionPattern.test(options.competition))||
  !Number.isSafeInteger(options.limit)||options.limit<1||options.limit>100||
  !(options.cursor===null||typeof options.cursor==='string'&&options.cursor.length>0&&options.cursor.length<=512))
  throw new ApiError(422,'invalid_public_request');
 const world=await readWorld(db);
 await assertOpeningPublished(db);
 const bounds=await readCareerBounds(db,world,playerId);
 const base={schemaVersion:1 as const,providerId:'authoritative-world' as const,playerId,world};
 if(world.seasonNumber===0){
  await assertOpeningPublished(db);await unchanged(db,world);
  return {...base,status:'empty' as const,reason:'season-zero',
   filters:{seasons:[],competitions:[]},items:[],nextCursor:null,total:0};
 }
 // A positive safe integer is syntactically valid, but an explicitly
 // requested future season is not a valid match-history filter in this world.
 // Existing historical seasons with no appearances still return an empty page.
 if(options.season!=='all'&&options.season>world.seasonNumber)
  throw new ApiError(422,'invalid_public_request');
 const cursorId=parsePlayerMatchCursor(options.cursor,world,options);
 const inventory=await readPlayerSeasonInventory(db,world,bounds);
 const filter={...bounds,season:options.season,competition:options.competition};
 const matchesFilter=(item:{season:number;competitionId:string})=>
  (options.season==='all'||item.season===options.season)&&(options.competition==='all'||item.competitionId===options.competition);
 const counts=inventory.some(s=>s.indexed)?await readSealedPlayerCounts(db,world,playerId,bounds):[];
 const availableSeasons=new Set(counts.map(x=>x.season));
 const availableCompetitions=new Set(counts.map(x=>x.competitionId));
 let total=counts.filter(matchesFilter).reduce((sum,x)=>sum+x.n,0);
 let after:MatchBoundary|null=null,cursorVerified=cursorId===null;
 if(cursorId!==null){
  after=await resolveSealedMatchBoundary(db,world,playerId,filter,cursorId);
  cursorVerified=after!==null;
  if(!after){
   // Locate a legacy cursor by its immutable receipt identity only. This is
   // not proof of an appearance; the verified legacy replay below must find
   // the exact selected player/filter before a page can be returned.
   after=await db.prepare(`SELECT season_number AS season,day,public_match_id AS id
    FROM match_lineup_result_receipts WHERE public_match_id=? AND generation=?`)
    .bind(cursorId,world.generation).first<MatchBoundary>();
  }
  if(!after||after.id!==cursorId||!Number.isSafeInteger(after.season)||after.season<bounds.first||after.season>bounds.last||
    !Number.isSafeInteger(after.day)||after.day<1||after.day>56)throw new ApiError(422,'invalid_public_request');
 }
 // Legacy/unattested data still requires canonical replay, but retain only
 // one season's receipts and at most limit+1 selected appearances globally.
 // Filters and total are exact over the verified legacy and indexed sources.
 const fallback:VerifiedPlayerMatch[]=[];
 for(const row of [...inventory].reverse().filter(s=>!s.indexed)){
  const item=await verifiedPlayerProjection(db,world,playerId,row.season,true);
  if(item.status==='unavailable'){
   await assertOpeningPublished(db);await unchanged(db,world);
   return {...base,status:'unavailable' as const,reason:'incomplete-evidence',
    filters:{seasons:[],competitions:[]},items:[],nextCursor:null,total:0};
  }
  const data=item.data as {matches?:VerifiedPlayerMatch[]}|null;
  for(const match of data?.matches??[]){
   availableSeasons.add(match.season);availableCompetitions.add(match.competitionId);
   if(!matchesFilter(match))continue;
   total++;
   const boundary=matchBoundary(match);
   if(cursorId!==null&&boundary.id===cursorId&&after&&compareMatchBoundary(boundary,after)===0)cursorVerified=true;
   if(fallback.length<options.limit+1&&(!after||compareMatchBoundary(boundary,after)>0))fallback.push(match);
  }
 }
 if(!cursorVerified)throw new ApiError(422,'invalid_public_request');
 if(!Number.isSafeInteger(total)||total<0)return invalid();
 const optionsAvailable={seasons:[...availableSeasons].sort((a,b)=>b-a),competitions:[...availableCompetitions].sort()};
 const indexed=counts.some(matchesFilter)?await readSealedPlayerReceiptPage(db,world,playerId,filter,after,options.limit+1):[];
 const candidates=[...fallback,...indexed.map(x=>x.item)].sort((a,b)=>compareMatchBoundary(matchBoundary(a),matchBoundary(b)));
 if(new Set(candidates.map(x=>x.matchId)).size!==candidates.length||!after&&candidates.length<Math.min(options.limit,total))return invalid();
 const items=candidates.slice(0,options.limit),last=items.at(-1);
 const nextCursor=last&&candidates.length>options.limit?encodePlayerMatchCursor(last,world,options):null;
 await assertOpeningPublished(db);await unchanged(db,world);
 return {...base,status:total?'available' as const:'empty' as const,reason:total?null:'no-appearances',
  provenance:{kind:'authoritative' as const,resultAuthority:'temporary-lineup-v1' as const,
   sourceRef:'player-matches:'+world.generation+':revision:'+world.revision},
  filters:optionsAvailable,items,nextCursor,total};
}
