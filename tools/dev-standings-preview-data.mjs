import {DEBUG_MAX_SEASON} from "./dev-world-clock.mjs";
// Deterministic fictional fixtures with canonical simulated outcomes for isolated DEV only.
// This module is NOT on the publication-guard allowlist. Never use as sports data.
import "../assets/competition-model.js";
import "../assets/world-calendar-model.js";
import "../assets/competition-rules.js";
import domesticDefinitions from "../data/divisions.json" with {type:'json'};
const configuredRules=globalThis.fcCompetitionRules;
const previewDefinition=division=>configuredRules.normalizeCompetition({...domesticDefinitions.find(d=>d.id===division.id),...(division.rules?{rules:division.rules}:{}),capacity:division.capacity});
export const competitionModel=globalThis.fcCompetitionModel;
const {capacity}=competitionModel.profile;
const {rounds}=competitionModel.schedule;
// Fictional scoring only. Official rules remain undefined in the shared profile.
export const PREVIEW_RULES=Object.freeze({win:3,draw:1,loss:0});
export const comparePreviewRows=(a,b)=>b.pts-a.pts||b.gd-a.gd||b.gf-a.gf||a.club.clubId-b.club.clubId;
// v3 replaces fictional score generation with the protected canonical simulator dataset.
export const PREVIEW_SCHEMA_VERSION = 3;
export const DEBUG_MAX_MATCHDAY = competitionModel.schedule.rounds + 3;
const DIVISION_ID = /^(IT|ENG|ES|DE|FR|PT|NL|BR)-[12]$/;

function assertDivision(division) {
  if (!division || !DIVISION_ID.test(division.id) ||
      !Array.isArray(division.clubs) || division.clubs.length !== capacity || division.capacity !== capacity ||
      ![1,2].includes(division.tier) || division.id !== division.countryId + "-" + division.tier) {
    throw Error("Invalid DEV division");
  }
  const ids = new Set();
  for (const club of division.clubs) {
    if (!Number.isInteger(club.clubId) || club.clubId < 1 || club.clubId > 32 ||
        club.countryId !== division.countryId ||
        typeof club.primaryName !== "string" || !club.primaryName.trim() ||
        ids.has(club.clubId)) throw Error("Invalid or repeated DEV club identity");
    ids.add(club.clubId);
  }
}

function randomSource(key) {
  let state = 2166136261;
  for (const letter of key) {
    state ^= letter.codePointAt(0);
    state = Math.imul(state, 16777619) >>> 0;
  }
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function* previewStandingsPlan(division, matchdays = 15, season = 1) {
  if (!Number.isInteger(season) || season < 1 || season > DEBUG_MAX_SEASON) throw Error("Invalid DEV season");
  assertDivision(division);
  const definition=previewDefinition(division),phase=definition.rules.phases.find(p=>p.type==='roundRobin');
  const {rounds,matchesPerRound,matches}=definition.metrics.phases[phase.id];
  const capacity=definition.capacity,roundsPerLeg=capacity-1,pairingCount=capacity*(capacity-1)/2;
  if (!Number.isInteger(matchdays) || matchdays < 0 || matchdays > rounds) throw Error("Invalid DEV matchday count");
  const clubs = [...division.clubs].sort((a, b) => a.clubId - b.clubId);
  const rotation = clubs.map(c => c.clubId);
  const fixtures = [];
  const byId = new Map(clubs.map(club => [club.clubId, {
    club, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0,
    gd: 0, pts: 0, recent: []
  }]));
  const pairings = new Set();

  for (let round = 1; round <= roundsPerLeg; round++) {
    for (let index = 0; index < matchesPerRound; index++) {
      const a = rotation[index], b = rotation[capacity-1-index];
      const homeId = (round + index) % 2 === 0 ? a : b;
      const awayId = homeId === a ? b : a;
      const pair = [a, b].sort((x, y) => x - y).join(":");
      if (a === b || pairings.has(pair)) throw Error("Invalid DEV schedule pairing");
      pairings.add(pair);
      fixtures.push({round,homeId,awayId});
      fixtures.push({round:round+roundsPerLeg,homeId:awayId,awayId:homeId});
    }
    rotation.splice(1, 0, rotation.pop());
  }
  const playedFixtures=fixtures.filter(game=>game.round<=matchdays);
  const outcomes=yield playedFixtures.map(game=>matchRequest(season,division.id,'league:'+game.round,
    division.countryId+'-'+game.homeId,division.countryId+'-'+game.awayId,{mode:'regulation'}));
  for(const [index,fixture] of playedFixtures.entries()){
    const score=outcomes[index];
    Object.assign(fixture,{homeGoals:score.homeGoals,awayGoals:score.awayGoals});
      const {homeId,awayId,homeGoals,awayGoals}=fixture;
      const h = byId.get(homeId), v = byId.get(awayId);
      h.played++; v.played++;
      h.gf += homeGoals; h.ga += awayGoals;
      v.gf += awayGoals; v.ga += homeGoals;
      const homeForm = homeGoals > awayGoals ? "W" : homeGoals < awayGoals ? "L" : "D";
      const awayForm = homeForm === "W" ? "L" : homeForm === "L" ? "W" : "D";
      if (homeForm === "W") { h.won++; v.lost++; }
      else if (homeForm === "L") { v.won++; h.lost++; }
      else { h.drawn++; v.drawn++; }
      h.recent.push({ ...fixture, result: homeForm, isHome: true });
      v.recent.push({ ...fixture, result: awayForm, isHome: false });
  }
  const rows = [...byId.values()].map(row => {
    row.gd = row.gf - row.ga;
    row.pts = phase.points.win*row.won+phase.points.draw*row.drawn+phase.points.loss*row.lost;
    row.recent = row.recent.slice(-5).reverse();
    if (row.played !== matchdays || row.won + row.drawn + row.lost !== matchdays ||
        row.recent.length !== Math.min(5,matchdays)) throw Error("Incomplete DEV club results");
    return row;
  }).sort(comparePreviewRows);
  if (fixtures.length !== matches || pairings.size !== pairingCount || rows.length !== capacity ||
      rows.reduce((n, x) => n + x.gf, 0) !== rows.reduce((n, x) => n + x.ga, 0) ||
      rows.reduce((n, x) => n + x.won, 0) !== rows.reduce((n, x) => n + x.lost, 0)) {
    throw Error("Unbalanced DEV fixture model");
  }
  return { divisionId: division.id, season, rows, fixtures:fixtures.filter(game=>game.round<=matchdays), clubs,
    rulesVersion:definition.rules.version,rulesSnapshot:JSON.parse(JSON.stringify(definition.rules)) };
}

// The selected season/day is a progress boundary, never a catalogue of future results.
export function createPreviewHistory(division, season, matchdays, savedSeasons=[]) {
  const leagueDays=previewSeasonMatchdays(season,{season,matchdays});
  const definition=previewDefinition(division),saved=new Map();
  if(!Array.isArray(savedSeasons))throw Error('Invalid saved season history');
  for(const record of savedSeasons){
    if(!Number.isSafeInteger(record?.season)||record.season<1||saved.has(record.season)||record.divisionId!==division.id||!Array.isArray(record.rows)||!Array.isArray(record.fixtures)||!competitionModel.resolveSeasonRules(definition,record))throw Error('Invalid saved season history');
    saved.set(record.season,record);
  }
  const completed=[],played=[];
  for(let year=1;year<=season;year++){
    const archived=year<season;
    const applicable=archived?competitionModel.resolveSeasonDefinition(definition,{season:year,formatId:'domestic-league-v1'}):definition;
    if(!applicable)throw Error('Unavailable historical rules');
    const phase=applicable.rules.phases.find(p=>p.type==='roundRobin'),total=applicable.metrics.phases[phase.id];
    const record=saved.get(year)||createPreviewStandings({...division,rules:applicable.rules},archived?total.rounds:leagueDays,year);
    const resolved=competitionModel.resolveSeasonDefinition(definition,record),league=resolved?.rules.phases.find(p=>p.type==='roundRobin');
    if(!resolved||!league||record.rows.length!==resolved.capacity)throw Error('Invalid saved season history');
    const metrics=resolved.metrics.phases[league.id];
    if(record.fixtures.length)played.push(record);
    if(record.fixtures.length===metrics.matches&&record.rows.every(row=>row.played===metrics.rounds))completed.push(record);
  }
  return {completed,played};
}

export function readPreviewProgress(storage) {
  const read=(key,min,max,fallback)=>{
    try{const raw=storage.getItem(key),value=raw===null||raw.trim()===""?NaN:Number(raw);
      return Number.isInteger(value)&&value>=min&&value<=max?value:fallback;
    }catch{return fallback}
  };
  const season=read("football-conductor:standings-dev-season",0,DEBUG_MAX_SEASON,1);
  return {season,matchdays:season===0?0:read("football-conductor:standings-dev-matchdays",0,DEBUG_MAX_MATCHDAY,0)};
}
// A completed or not-yet-reached season has no upcoming matchday shortcut.
// The league calendar still ends at 30; days 31–33 belong only to post-season brackets.
export function previewCurrentMatchday(season,progress) {
  const played=previewSeasonMatchdays(season,progress);
  return season>progress.season || played===rounds ? null : played+1;
}

export function previewSeasonProgress(season,progress) {
  if(!Number.isInteger(season)||season<1||season>DEBUG_MAX_SEASON||
    !Number.isInteger(progress?.season)||progress.season<0||progress.season>DEBUG_MAX_SEASON||
    !Number.isInteger(progress.matchdays)||progress.matchdays<0||progress.matchdays>DEBUG_MAX_MATCHDAY)
    throw Error("Invalid DEV progress");
  return season<progress.season?DEBUG_MAX_MATCHDAY:season===progress.season?progress.matchdays:0;
}


// Keep league tables, fixture navigation and statistics bounded independently of Debug progress.
export function previewSeasonMatchdays(season,progress) {
  return Math.min(rounds,previewSeasonProgress(season,progress));
}

// Fictional post-season results are private, deterministic and revealed only at their played stage.
function* previewPostseasonPlan(division,matchday,season=1) {
  assertDivision(division);
  const definition=previewDefinition(division),phase=definition.rules.phases.find(p=>p.type==='knockout');
  previewSeasonProgress(season,{season,matchdays:matchday});
  const result={divisionId:division.id,season,matchday,ties:[],final:null,winnerId:null};
  if(matchday<rounds)return result;
  const rows=(yield* previewStandingsPlan(division,rounds,season)).rows;
  const clubAt=position=>rows[position-1].club.clubId;
  function* game(id,homeId,awayId,context){
    const [score]=yield [matchRequest(season,division.id,id,division.countryId+'-'+homeId,
      division.countryId+'-'+awayId,context)];
    return {homeId,awayId,homeGoals:score.homeGoals,awayGoals:score.awayGoals,
      afterExtraTime:score.afterExtraTime,penalties:score.penalties?{
        homeId,awayId,homeGoals:score.penalties.homeGoals,awayGoals:score.penalties.awayGoals}:null,
      winnerId:score.winnerClubId===division.countryId+'-'+homeId?homeId:
        score.winnerClubId===division.countryId+'-'+awayId?awayId:null};
  }
  function* tie(id,betterPosition,lowerPosition) {
    const better=clubAt(betterPosition),lower=clubAt(lowerPosition);
    const first=matchday>=31?yield* game('postseason:'+id+':1',lower,better,{mode:'regulation'}):null;
    const second=matchday>=32?yield* game('postseason:'+id+':2',better,lower,{
      mode:'second-leg',firstLegHomeGoals:first.homeGoals,firstLegAwayGoals:first.awayGoals}):null;
    const aggregate=second?[first.awayGoals+second.homeGoals,first.homeGoals+second.awayGoals]:
      first?[first.awayGoals,first.homeGoals]:null;
    const leg=game=>{
      if(!game)return null;
      const {winnerId,...fixture}=game;
      return fixture;
    };
    return {id,seedPositions:[betterPosition,lowerPosition],clubIds:[better,lower],
      legs:[leg(first),leg(second)],aggregate,winnerId:second?.winnerId??null};
  }
  const legacyTieId=id=>({semi36:'semi-one',semi45:'semi-two'}[id]||id);
  for(const t of phase.ties.filter(t=>t.participants.every(ref=>ref.rank))){
    const homeFirst=configuredRules.homeOrder(definition,t.id,configuredRules.tieParticipants(definition,t.id,rows,[]),rows);
    const positions=[...homeFirst].reverse().map(club=>rows.findIndex(row=>row.club.clubId===club.clubId)+1);
    result.ties.push(yield* tie(legacyTieId(t.id),...positions));
  }
  const finalConfig=phase.ties.find(t=>t.legs===1);
  if(!finalConfig){
    result.winnerId=result.ties[0].winnerId;
    return result;
  }
  if(matchday>=32){
    const completed=result.ties.map(t=>({...t,id:phase.ties.find(config=>legacyTieId(config.id)===t.id).id}));
    const finalists=configuredRules.homeOrder(definition,finalConfig.id,configuredRules.tieParticipants(definition,finalConfig.id,rows,completed),rows).map(club=>club.clubId);
    result.final=matchday>=33?yield* game('postseason:final:1',finalists[0],finalists[1],{mode:'single-knockout'}):
      {homeId:finalists[0],awayId:finalists[1],homeGoals:null,awayGoals:null,afterExtraTime:false,penalties:null,winnerId:null};
    result.winnerId=result.final.winnerId;
  }
  return result;
}

/** Protected Debug World History, derived only from the sealed seasonal corpus.
 * A current season is historical only at the final 33rd domestic sporting slot,
 * when both international finals are also completed.
 */
export function createPreviewWorldHistory(manifest,progress){
 if(!competitionModel.validManifest(manifest)||!Array.isArray(manifest.divisions)||
    !Number.isInteger(progress?.season)||progress.season<0||progress.season>DEBUG_MAX_SEASON||
    !Number.isInteger(progress?.matchdays)||progress.matchdays<0||progress.matchdays>DEBUG_MAX_MATCHDAY)
  throw Error('Invalid DEV World History input');
 const countries=['IT','ENG','ES','DE','FR','PT','NL','BR'];
 const divisions=countries.flatMap(country=>[1,2].map(tier=>{
  const id=country+'-'+tier;
  const division=manifest.divisions.find(d=>d.id===id);
  if(!division)throw Error('Missing DEV World History division: '+id);
  assertDivision(division);
  return division;
 }));
 const last=progress.season===0?0:progress.season-1+
  (progress.matchdays===DEBUG_MAX_MATCHDAY?1:0);
 const seasons=[];
 for(let season=last;season>=1;season--){
  const champions=divisions.map(division=>{
   const result=createPreviewStandings(division,rounds,season);
   if(result.fixtures.length!==rounds*(division.capacity/2)||
      result.rows.length!==division.capacity||result.rows.some(row=>row.played!==rounds))
    throw Error('Incomplete DEV World History standings');
   const championClubId=division.countryId+'-'+result.rows[0].club.clubId;
   return {competitionId:division.id,championClubId};
  });
  for(const competitionId of ['int-1','int-2']){
   const cup=createPreviewCupSeasonData(manifest,competitionId,season,56);
   const championClubId=cup.results.find(t=>t.id==='final')?.winnerId;
   if(!championClubId||!cup.participants.some(c=>c.countryId+'-'+c.clubId===championClubId))
    throw Error('Incomplete DEV World History cup');
   champions.push({competitionId,championClubId});
  }
  const current=divisions.map(d=>previewSeasonDivision(d,season));
  const tables=new Map(current.map(d=>[d.id,createPreviewStandings(d,rounds,season).rows.map(r=>r.club)]));
  const brackets=new Map(current.map(d=>[d.id,createPreviewPostseason(d,DEBUG_MAX_MATCHDAY,season)]));
  const next=nextDebugDivisions(current,tables,brackets);
  const movements=countries.map(countryId=>{
   const top=current.find(d=>d.id===countryId+'-1'),after=next.find(d=>d.id===top.id);
   const beforeIds=new Set(top.clubs.map(c=>c.clubId)),afterIds=new Set(after.clubs.map(c=>c.clubId));
   return {countryId,promoted:after.clubs.filter(c=>!beforeIds.has(c.clubId)).map(c=>countryId+'-'+c.clubId),
    relegated:top.clubs.filter(c=>!afterIds.has(c.clubId)).map(c=>countryId+'-'+c.clubId)};
  });
  seasons.push({seasonNumber:season,champions,movements});
 }
 return {schemaVersion:1,providerId:'dev-world-history',status:seasons.length?'available':'empty',
  world:{seasonNumber:progress.season,phase:progress.season===0?'unstarted':'active'},
  provenance:{kind:'fictional',sourceRef:'dev-fictional-preview',approved:false},
  coverage:'all-competitions',seasons};
}

// Read-only club projection: reuse league/post-season engines and expose no future scores.
export function createPreviewClubSummary(division,clubId,progress){
 if(progress?.season===0)return null;
 division=previewClubDivision(division,clubId,progress.season);
 const played=previewSeasonMatchdays(progress.season,progress);
 const table=createPreviewStandings(division,played,progress.season);
 const position=table.rows.findIndex(row=>row.club.clubId===clubId);
 if(position<0)throw Error("Unknown DEV club");
 let nextMatch=null;
 if(progress.matchdays<30){
  const fixture=createPreviewStandings(division,30,progress.season).fixtures.find(game=>
   game.round===played+1&&(game.homeId===clubId||game.awayId===clubId));
  if(fixture)nextMatch={round:fixture.round,homeId:fixture.homeId,awayId:fixture.awayId};
 }else{
  const bracket=createPreviewPostseason(division,progress.matchdays,progress.season);
  if(progress.matchdays<32){
   const tie=bracket.ties.find(tie=>tie.clubIds.includes(clubId));
   if(tie){const [better,lower]=tie.clubIds;nextMatch={round:progress.matchdays+1,
    homeId:progress.matchdays===30?lower:better,awayId:progress.matchdays===30?better:lower};}
  }else if(progress.matchdays===32&&bracket.final&&[bracket.final.homeId,bracket.final.awayId].includes(clubId))
   nextMatch={round:33,homeId:bracket.final.homeId,awayId:bracket.final.awayId};
 }
 return {source:'dev',divisionId:division.id,clubId,season:progress.season,
  position:played===0?null:position+1,points:table.rows[position].pts,nextMatch};
}
export function readPreviewClubProgress(storage){
 const progress=readPreviewProgress(storage);
 if(progress.season===0)return progress;
 try{
  const day=Number(storage.getItem('football-conductor:calendar-dev-world-day'));
  if(Number.isInteger(day)&&day>=1&&day<=56)
   progress.matchdays=globalThis.fcWorldCalendarModel.createSeason(progress.season).days
    .filter(item=>item.day<=day&&item.events.some(event=>event.family==='national')).length;
 }catch{}
 return progress;
}


/** Club History on the isolated DEV preview. A single season's final/partial
 * results come from the same deterministic league and postseason readers as
 * other DEV pages, never from the public/official history endpoints.
 */
export function createPreviewClubHistory(division,clubId,progress,{manifest,day}={}){
 assertDivision(division);
 if(!Number.isInteger(clubId)||clubId<1||clubId>32||
   !Number.isInteger(progress?.season)||progress.season<0||progress.season>DEBUG_MAX_SEASON||
   !Number.isInteger(progress?.matchdays)||progress.matchdays<0||progress.matchdays>DEBUG_MAX_MATCHDAY)
  throw Error('Invalid DEV club History progress');
 const clubKey=division.countryId+'-'+clubId;
 const seasons=[];
 const initialDivision=division;
 for(let season=1;season<=progress.season;season++){
  division=previewClubDivision(initialDivision,clubId,season);
  const phaseProgress=previewSeasonProgress(season,progress);
  const leagueDays=previewSeasonMatchdays(season,progress);
  const league=createPreviewStandings(division,leagueDays,season);
  const rank=league.rows.findIndex(row=>row.club.clubId===clubId);
  if(rank<0||league.rows[rank].played!==leagueDays)throw Error('Unverified DEV club season');
  const played=[...league.fixtures];
  if(phaseProgress>rounds){
   const knockout=createPreviewPostseason(division,phaseProgress,season);
   for(const tie of knockout.ties)for(const leg of tie.legs){
    if(leg&&Number.isSafeInteger(leg.homeGoals)&&Number.isSafeInteger(leg.awayGoals))
     played.push(leg);
   }
   if(knockout.final&&Number.isSafeInteger(knockout.final.homeGoals)&&
     Number.isSafeInteger(knockout.final.awayGoals))played.push(knockout.final);
  }
  const totals={played:0,won:0,drawn:0,lost:0,goalsFor:0,goalsAgainst:0,goalDifference:0,cleanSheets:0};
  for(const match of played){
   if(match.homeId!==clubId&&match.awayId!==clubId)continue;
   const home=match.homeId===clubId;
   const gf=home?match.homeGoals:match.awayGoals;
   const ga=home?match.awayGoals:match.homeGoals;
   if(!Number.isSafeInteger(gf)||gf<0||!Number.isSafeInteger(ga)||ga<0)
    throw Error('Invalid DEV match history');
   totals.played++;totals.goalsFor+=gf;totals.goalsAgainst+=ga;
   if(gf>ga)totals.won++;
   else if(gf<ga)totals.lost++;
   else totals.drawn++;
   if(ga===0)totals.cleanSheets++;
  }
  totals.goalDifference=totals.goalsFor-totals.goalsAgainst;
  const leagueRow=league.rows[rank];
  if(leagueRow.played!==leagueDays||
    leagueRow.gf>totals.goalsFor||leagueRow.ga>totals.goalsAgainst||
    leagueRow.won>totals.won||leagueRow.drawn>totals.drawn||leagueRow.lost>totals.lost||
    totals.played!==totals.won+totals.drawn+totals.lost)
   throw Error('Inconsistent DEV club History totals');
  const membership=Object.freeze({competitionId:division.id,category:'domestic',name:division.name||division.id,
   season,position:leagueDays===0?null:rank+1,points:leagueRow.pts,leagueGoalsAgainst:leagueRow.ga,cupStatus:null,nextMatch:null,
   stats:Object.freeze(totals)});
  const recordProgress={season:progress.season,day:Number.isInteger(day)&&day>=1?day:(markerDay(progress.season,nationalMarker(progress.matchdays))??1),matchdays:progress.matchdays};
  const matchRows=playedDebugMatches(recordProgress,e=>e.season===season&&(manifest||!e.competitionId.startsWith('int-'))&&(e.homeClubId===clubKey||e.awayClubId===clubKey));
  const playerRows=new Map();
  const matches=matchRows.map(m=>{const side=m.homeClubId===clubKey?'home':'away',other=side==='home'?'away':'home';
   for(const p of m.playerStatistics[side].players){let row=playerRows.get(p.playerId);if(!row){row={...emptyPlayerCounters(),id:p.playerId,name:p.name};playerRows.set(p.playerId,row);}addDebugAppearance(row,p,m.playerStatistics.mvp,clubKey);}
   return {matchId:m.matchId,competitionId:m.competitionId,opponent:m[other+'ClubId'],venue:m.neutral?'neutral':side,scored:m.result[side+'Goals'],conceded:m.result[other+'Goals']};
  });
  seasons.push(Object.freeze({season,ongoing:season===progress.season&&phaseProgress<DEBUG_MAX_MATCHDAY,matches,players:[...playerRows.values()].map(p=>({...p,clean:p.cleanSheets})),
   memberships:Object.freeze([membership,...(manifest?previewClubCups(manifest,clubKey,season,season===progress.season?day:56):[])])}));
 }
 return Object.freeze({schemaVersion:1,source:'dev',clubKey,
  provenance:Object.freeze({kind:'fictional',sourceRef:'dev-fictional-preview',approved:false}),
  currentSeason:progress.season,matchdays:progress.matchdays,
  coverage:seasons.some(s=>s.memberships.some(m=>m.stats.played>0))?'complete':'empty',
  seasons:Object.freeze(seasons)});
}

// Club-only read of the same protected deterministic schedule. Never published.
export function createPreviewClubFixtures(division,clubId,progress,season,day,manifest=null){
 assertDivision(division);
 if(Number.isInteger(season)&&season>=1&&season<=progress.season)
  division=previewClubDivision(division,clubId,season);
 const definition=previewDefinition(division),clubKey=division.countryId+'-'+clubId;
 const base={source:'dev',clubKey,season,currentSeason:progress.season,day,competitions:[definition],rows:[],
  provenance:{kind:'fictional',sourceRef:'dev-fictional-preview',approved:false}};
 if(progress.season===0||season===0)return {...base,coverage:'unstarted'};
 if(!Number.isInteger(season)||season<1||season>progress.season||!Number.isInteger(day)||day<0||day>56)
  return {...base,coverage:'unavailable'};
 const viewedDay=season===progress.season?day:56;
 const national=globalThis.fcWorldCalendarModel.createSeason(season).days.flatMap(d=>d.events.filter(e=>e.family==='national').map(e=>({day:d.day,...e})));
 const games=createPreviewStandings(division,30,season).fixtures.map(g=>({...g,phaseId:'league'}));
 const stage=definition.rules.phases.find(p=>p.type==='knockout');
 const bracket=createPreviewPostseason(division,previewSeasonProgress(season,progress),season);
 for(const tie of bracket.ties)for(const i of [0,1])games.push({round:31+i,phaseId:stage.id,tieId:tie.id,leg:i+1,
  homeId:tie.clubIds[i===0?1:0],awayId:tie.clubIds[i===0?0:1],homeGoals:null,awayGoals:null,...tie.legs[i]});
 if(bracket.final)games.push({...bracket.final,round:33,phaseId:stage.id,leg:1,tieId:'final'});
 const rows=games.filter(g=>[g.homeId,g.awayId].includes(clubId)).map(g=>{
  const sportingDay=national.find(e=>e.round===g.round)?.day;
  if(!sportingDay)throw Error('Missing canonical DEV sporting day');
  const home=g.homeId===clubId,played=sportingDay<=viewedDay&&g.homeGoals!==null;
  return {id:'dev:'+season+':'+division.id+':'+g.round+':'+g.homeId+':'+g.awayId,
   matchId:debugMatchIdForFixture(season,division.id,g),competitionId:division.id,
   season,day:sportingDay,round:g.round,phaseId:g.phaseId,tieId:g.tieId??null,leg:g.leg??null,
   opponentId:division.countryId+'-'+(home?g.awayId:g.homeId),venue:home?'home':'away',
   goalsFor:played?(home?g.homeGoals:g.awayGoals):null,goalsAgainst:played?(home?g.awayGoals:g.homeGoals):null,
   resolution:!played?null:g.penalties?'penalties':g.afterExtraTime?'extra-time':'regulation',
   penalties:played&&g.penalties?{for:home?g.penalties.homeGoals:g.penalties.awayGoals,against:home?g.penalties.awayGoals:g.penalties.homeGoals}:null};
 }).sort((a,b)=>a.day-b.day||a.id.localeCompare(b.id,'en'));
 if(manifest){
  for(const id of ['int-1','int-2']){
   const definition=manifest.competitions.find(c=>c.id===id);
   const cup=createPreviewCupSeasonData(manifest,id,season,viewedDay);
   if(!cup.participants.some(c=>c.countryId+'-'+c.clubId===clubKey))continue;
   base.competitions.push(definition);
   for(const g of cup.fixtures.filter(f=>f.homeId===clubKey||f.awayId===clubKey)){
    const home=g.homeId===clubKey,played=g.homeGoals!==null&&g.awayGoals!==null;
    const matchId=debugMatchIdForFixture(season,id,g);
    if(!matchId)throw Error('Missing Debug international fixture link');
    rows.push({id:'dev:'+season+':'+id+':'+matchId,matchId,competitionId:id,season,day:g.day,round:g.round,
     phaseId:g.phaseId,tieId:g.tieId,leg:g.leg,opponentId:home?g.awayId:g.homeId,venue:g.neutral?'neutral':home?'home':'away',
     goalsFor:played?(home?g.homeGoals:g.awayGoals):null,goalsAgainst:played?(home?g.awayGoals:g.homeGoals):null,
     resolution:!played?null:g.penalties?'penalties':g.afterExtraTime?'extra-time':'regulation',
     penalties:played&&g.penalties?{for:home?g.penalties.homeGoals:g.penalties.awayGoals,against:home?g.penalties.awayGoals:g.penalties.homeGoals}:null});
   }
  }
  rows.sort((a,b)=>a.day-b.day||a.id.localeCompare(b.id,'en'));
 }
 return {...base,rows,coverage:'partial',linkAuthority:'debug-match-dataset-v1',unavailable:manifest?[]:['int-1','int-2']};
}

/**
 * Fictional international fixtures for Debug only. The canonical cup rules
 * supply the calendar, league cutoffs and knockout links. The draw stays
 * isolated; scores are read exclusively from the canonical Debug dataset.
 */
function* previewInternationalCupPlan(definition, entrants, season, throughDay) {
 const days=new Map(globalThis.fcWorldCalendarModel.createSeason(season).days.flatMap(day=>
  day.events.filter(event=>event.competitionIds.includes(definition.id)).map(event=>[event.marker,day.day])));
 const random=randomSource('DEV-COEF:'+definition.id+':'+season);
 const groups=new Map();
 for(const id of entrants){
  const country=id.split('-')[0];
  const group=groups.get(country)??[];
  group.push(id);
  groups.set(country,group);
 }
 if(groups.size!==8||[...groups.values()].some(group=>group.length!==3)||new Set(entrants).size!==24)
  throw Error('Invalid DEV cup entrants');
 const shuffle=items=>items.map(value=>({value,key:random()})).sort((a,b)=>a.key-b.key).map(item=>item.value);
 const ordered=shuffle([...groups.values()]).flatMap(shuffle);
 const ranks=new Map(ordered.map(id=>[id,{pts:0,gf:0,ga:0,w:0,drawn:0,awayGoals:0,awayWins:0,opponents:[],matchUnits:0,bonus:0,recent:[]}]));
 const fixtures=[],schedule=[],results=[];
 const multiplier=definition.id==='int-1'?30:15;
 const [league,...knockouts]=definition.rules.phases;
 function* play(marker,home,away,phase,detail,context){
  const day=days.get(marker),played=day<=throughDay;
  const fixture={day,marker,home,away,phase,homeGoals:null,awayGoals:null,...detail};
  if(played){
   const [score]=yield [matchRequest(season,definition.id,phase+':'+marker+':'+(detail.tieId??'league'),
    home,away,context)];
   Object.assign(fixture,{homeGoals:score.homeGoals,awayGoals:score.awayGoals,
    afterExtraTime:score.afterExtraTime,penalties:score.penalties,winnerClubId:score.winnerClubId});
   if(score.penalties)fixture.shootoutWinner=score.winnerClubId;
   fixtures.push(fixture);
  }
  schedule.push(fixture);
  return fixture;
 }
 const credit=({home,away,homeGoals,awayGoals})=>{
  ranks.get(home).matchUnits+=homeGoals>awayGoals?2:homeGoals===awayGoals?1:0;
  ranks.get(away).matchUnits+=awayGoals>homeGoals?2:homeGoals===awayGoals?1:0;
 };
 for(const [round,marker] of league.calendarEvents.entries()){
  // Three odd offsets between country blocks give three home and three away games against six
  // distinct opponents. Alternate parity splits each offset into two rounds.
  const offset=2*Math.floor(round/2)+3;
  for(let i=round%2;i<ordered.length;i+=2){
   const fixture=yield* play(marker,ordered[i],ordered[(i+offset)%ordered.length],'league',{round:round+1},{mode:'regulation'});
   if(fixture.homeGoals===null)continue;
   credit(fixture);
   const {home,away,homeGoals,awayGoals}=fixture,h=ranks.get(home),a=ranks.get(away);
   h.gf+=homeGoals;h.ga+=awayGoals;h.opponents.push(away);
   a.gf+=awayGoals;a.ga+=homeGoals;a.opponents.push(home);a.awayGoals+=awayGoals;
   if(homeGoals>awayGoals){h.pts+=3;h.w++;}
   else if(awayGoals>homeGoals){a.pts+=3;a.w++;a.awayWins++;}
   else{h.pts++;a.pts++;h.drawn++;a.drawn++;}
   h.recent.unshift({result:homeGoals>awayGoals?'W':homeGoals===awayGoals?'D':'L',round:round+1,homeId:home,awayId:away});
   a.recent.unshift({result:awayGoals>homeGoals?'W':awayGoals===homeGoals?'D':'L',round:round+1,homeId:home,awayId:away});
  }
 }
 const values=id=>{
   const r=ranks.get(id),opponents=r.opponents.map(opponent=>ranks.get(opponent));
   return [r.pts,r.gf-r.ga,r.gf,r.w,r.awayGoals,r.awayWins,
    opponents.reduce((sum,o)=>sum+o.pts,0),opponents.reduce((sum,o)=>sum+o.gf-o.ga,0),
    opponents.reduce((sum,o)=>sum+o.gf,0)];
  };
  const table=[...ordered].sort((a,b)=>{
   const av=values(a),bv=values(b);
   for(const [i,value] of av.entries())if(value!==bv[i])return bv[i]-value;
   return a<b?-1:a>b?1:0;
  });
 if(days.get(league.calendarEvents.at(-1))<=throughDay){
  for(const [index,id] of table.slice(0,12).entries())ranks.get(id).bonus=index<4?6:1;
  const winners=new Map();
  const bonuses={playoffs:1,quarterfinals:2,semifinals:4,final:8};
  for(const phase of knockouts){
   for(const tie of phase.ties){
    const clubs=tie.participants.map(source=>source.tieId?winners.get(source.tieId):table[source.rank-1]);
    if(clubs.some(id=>!id))continue;
    if(tie.homePolicy!=='neutral')clubs.sort((a,b)=>table.indexOf(a)-table.indexOf(b));
    let winnerId=null;
    const legs=[];
    for(const [leg, marker] of phase.calendarEvents.entries()){
     const [home,away]=tie.legs===2&&leg===0?[clubs[1],clubs[0]]:clubs;
     const context=tie.legs===1?(tie.homePolicy==='neutral'?{mode:'single-knockout',neutral:true}:{mode:'single-knockout'}):
       leg===0?{mode:'regulation'}:{mode:'second-leg',
        firstLegHomeGoals:legs[0]?.homeGoals,firstLegAwayGoals:legs[0]?.awayGoals};
     const fixture=yield* play(marker,home,away,phase.id,{round:phase.id+':'+(leg+1),tieId:tie.id,leg:leg+1,neutral:tie.homePolicy==='neutral'},context);
     legs.push(fixture.homeGoals===null?null:fixture);
     if(fixture.homeGoals===null)continue;
     if(leg===tie.legs-1){
      const winner=fixture.winnerClubId;
      if(!clubs.includes(winner))throw Error('Missing canonical DEV knockout winner');
      winnerId=winner;
      winners.set(tie.id,winner);
      ranks.get(winner).bonus+=bonuses[phase.id];
     }
     credit(fixture);
    }
    results.push({id:tie.id,tieId:tie.id,winnerId,legs});
   }
  }
 }
 return {fixtures,schedule,results,ranks,table,units:new Map([...ranks].map(([id,fact])=>[id,(fact.matchUnits+fact.bonus)*multiplier]))};
}

// Protected adaptation of the approved ChampionAwareV1 allocation policy.
const CUP_IDS=['int-1','int-2'];
const COUNTRY_IDS=['IT','ENG','ES','DE','FR','PT','NL','BR'];
const clubKey=c=>c.countryId+'-'+c.clubId;
export function allocateDebugCupEntrants(initial,holders=[]){
 const cups=Object.fromEntries(CUP_IDS.map(id=>[id,[...(initial[id]??[])]]));
 const valid=()=>CUP_IDS.every(id=>cups[id].length===24&&COUNTRY_IDS.every(c=>cups[id].filter(k=>k.startsWith(c+'-')).length===3))&&new Set(CUP_IDS.flatMap(id=>cups[id])).size===48;
 if(!valid()||(holders.length!==0&&holders.length!==2)||new Set(holders.map(h=>h.championClubId)).size!==holders.length)throw Error('Invalid Debug cup allocation');
 const protectedIds=new Set(holders.map(h=>h.championClubId));
 for(const id of CUP_IDS){
  if(!holders.length)break;
  const holder=holders.find(h=>h.competitionId===id),key=holder?.championClubId;
  if(!key||!COUNTRY_IDS.includes(key.split('-')[0]))throw Error('Invalid Debug titleholder');
  const target=cups[id],other=cups[id==='int-1'?'int-2':'int-1'];
  if(target.includes(key))continue;
  const country=key.split('-')[0];
  const displaced=target.filter(k=>k.startsWith(country+'-')&&!protectedIds.has(k)).at(-1);
  if(!displaced)throw Error('No eligible Debug titleholder slot');
  const previous=other.indexOf(key);
  target[target.indexOf(displaced)]=key;
  if(previous>=0)other[previous]=displaced;
 }
 if(!valid()||holders.some(h=>!cups[h.competitionId]?.includes(h.championClubId)))throw Error('Unbalanced Debug titleholder allocation');
 return cups;
}
function previewCupEntrants(manifest, season, index){
 const catalogue=new Map(manifest.divisions.flatMap(d=>d.clubs.map(c=>[clubKey(c),c])));
 const ids=debugMatchDataset.cupEntrants[season]?.[CUP_IDS[index]];
 if(!ids)throw Error('Missing sealed Debug cup entrants');
 return ids.map(id=>{const club=catalogue.get(id);if(!club)throw Error('Unknown Debug cup entrant');return club;});
}

/** Read-only projection for the Debug Cup page, sharing the rankings' results. */
export function createPreviewCupSeasonData(manifest, id, season, day){
 const definition=manifest.competitions.find(competition=>competition.id===id);
 if(!definition||!['int-1','int-2'].includes(id))throw Error('Invalid DEV cup');
 const participants=previewCupEntrants(manifest,season,id==='int-1'?0:1);
 const byId=new Map(participants.map(club=>[club.countryId+'-'+club.clubId,club]));
 const cup=createPreviewInternationalCup(definition,[...byId.keys()],season,day);
 const fixture=g=>({
  day:g.day,marker:g.marker,round:g.round,phaseId:g.phase,tieId:g.tieId??null,leg:g.leg??null,neutral:g.neutral??false,
  homeId:g.home,awayId:g.away,homeGoals:g.homeGoals,awayGoals:g.awayGoals,kickoff:null,
  afterExtraTime:g.afterExtraTime??false,
  penalties:g.penalties??null,
 });
 const standings=cup.table.map(id=>{
  const r=cup.ranks.get(id),played=r.opponents.length;
  return {club:byId.get(id),played,won:r.w,drawn:r.drawn,lost:played-r.w-r.drawn,
   gf:r.gf,ga:r.ga,gd:r.gf-r.ga,pts:r.pts,recent:r.recent.slice(0,5)};
 });
 const totalGoals=cup.fixtures.reduce((total,game)=>total+game.homeGoals+game.awayGoals,0);
 const matchesPlayed=cup.fixtures.length;
 const next=cup.schedule.filter(g=>g.day>day).sort((a,b)=>a.day-b.day)[0];
 return {season,rulesVersion:definition.rules.version,participants,fixtures:cup.schedule.map(fixture),
  results:cup.results.map(tie=>({...tie,legs:tie.legs.map(game=>game?fixture(game):null)})),
  statistics:{standings,...readDebugCompetitionStatistics(season,id,{season,day,matchdays:DEBUG_MAX_MATCHDAY})},
  currentMatchday:next?.round??null,status:'partial',provenance:{kind:'fictional'}};
}

/** Coefficient preview for the existing domestic and fictional international results. */
export function createPreviewCoefficientRankings(manifest, {season, day, matchdays}) {
 if(season===0)return null;
 if(!competitionModel.validManifest(manifest))throw Error('Invalid DEV coefficient catalogue');
 const seasons=Array.from({length:Math.min(5,season)},(_,index)=>season-index);
 const weights=[6,5,4,3,2].slice(0,seasons.length);
 const weightSum=weights.reduce((sum,weight)=>sum+weight,0);
 // Match the official club coefficient: rescale the 42-point cup maximum to 100.
 const internationalMax=42,domesticMax=100;
 const perSeason=seasons.map(number=>{
  const played=previewSeasonMatchdays(number,{season,matchdays});
  const clubs=new Map(),countries=new Map();
  for(const division of manifest.divisions){
   const {countryId,tier}=division;
   const standings=createPreviewStandings(division,played,number);
   for(const [index,{club,played:games}] of standings.rows.entries()){
    clubs.set(countryId+'-'+club.clubId,games>0?2*internationalMax*((tier===1?3000:1500)-100*index):0);
   }
   if(tier===1)countries.set(countryId,0);
  }
  for(const [i,id] of ['int-1','int-2'].entries()){
   const definition=manifest.competitions.find(competition=>competition.id===id);
   const entrants=previewCupEntrants(manifest,number,i).map(club=>club.countryId+'-'+club.clubId);
   if(!definition)throw Error('Incomplete DEV international competition');
   const cup=createPreviewInternationalCup(definition,entrants,number,number===season?day:56);
   for(const [clubId,units] of cup.units){
    const countryId=clubId.split('-')[0];
    clubs.set(clubId,clubs.get(clubId)+domesticMax*units);
    countries.set(countryId,countries.get(countryId)+units);
   }
  }
  return {clubs,countries};
 });
 const exact=(numerator,denominator)=>({numerator:String(numerator),denominator:String(denominator)});
 const rank=(kind,divisor)=>{
  const entries=[...perSeason[0][kind].keys()].map(id=>{
   const units=perSeason.map(facts=>facts[kind].get(id)??0);
   return {id,units,total:units.reduce((sum,score,index)=>sum+score*weights[index],0)};
  });
  entries.sort((a,b)=>{
   if(a.total!==b.total)return b.total-a.total;
   for(const [index,units] of a.units.entries())if(units!==b.units[index])return b.units[index]-units;
   return a.id<b.id?-1:a.id>b.id?1:0;
  });
  return entries.map(({id,units,total},index)=>({
   id,rank:index+1,points:exact(total,30*weightSum*divisor),seasonPoints:units.map(score=>exact(score,30*divisor)),
  }));
 };
 return {mode:'live',season,day,seasons,clubs:rank('clubs',3*internationalMax),
  countries:rank('countries',6)};
}

export function previewClubCups(manifest,clubKey,season,day){
 return ['int-1','int-2'].flatMap((competitionId,index)=>{
  if(!previewCupEntrants(manifest,season,index).some(c=>c.countryId+'-'+c.clubId===clubKey))return [];
  const cup=createPreviewCupSeasonData(manifest,competitionId,season,day);
  const position=cup.statistics.standings.findIndex(r=>r.club.countryId+'-'+r.club.clubId===clubKey);
  const row=cup.statistics.standings[position];
  const games=cup.fixtures.filter(f=>[f.homeId,f.awayId].includes(clubKey)).sort((a,b)=>a.day-b.day);
  const stats={played:0,won:0,drawn:0,lost:0,goalsFor:0,goalsAgainst:0,goalDifference:0,cleanSheets:0};
  const played=games.filter(f=>f.homeGoals!==null);
  for(const f of played){
   const [gf,ga]=f.homeId===clubKey?[f.homeGoals,f.awayGoals]:[f.awayGoals,f.homeGoals];
   stats.played++;stats.goalsFor+=gf;stats.goalsAgainst+=ga;stats.goalDifference+=gf-ga;
   if(gf>ga)stats.won++;else if(gf<ga)stats.lost++;else stats.drawn++;
   if(ga===0)stats.cleanSheets++;
  }
  const nextMatch=games.find(f=>f.homeGoals===null)??null;
  const phase=nextMatch?.phaseId??played.at(-1)?.phaseId;
  const final=cup.results.find(t=>t.id==='final');
  const cupStatus=played.at(-1)?.phaseId==='final'&&final?.winnerId?
   (final.winnerId===clubKey?'winner':'runnerUp'):phase&&phase!=='league'?phase:'groupStage';
  return [{competitionId,category:'international',name:manifest.competitions.find(c=>c.id===competitionId).name,
   season,position:row.played?position+1:null,points:row.pts,cupStatus,nextMatch,stats}];
 });
}

// DS-02/03: the same fixture planner is driven asynchronously by the canonical
// simulator at build time and synchronously by the sealed lookup at read time.
// No score RNG, alternate scoring formula or network access in the browser.
const DATASET_SEED='FC-DEBUG-MATCH-DATASET-v2';
const DATASET_VERSION='debug-match-dataset-v4';
const SIMULATOR_VERSION='temporary-lineup-v1';
const RATING_VERSION='test-rating-v1';
const MVP_VERSION='match-mvp-v1';
const EMBEDDED_DEBUG_MATCH_DATASET = null; // replaced only in the protected artifact/local DEV response
function matchRequest(season,competitionId,fixtureId,homeClubId,awayClubId,context){
 return {season,competitionId,fixtureId,homeClubId,awayClubId,context};
}
function outcomeKey(request){
 return JSON.stringify([request.season,request.competitionId,request.fixtureId,
  request.homeClubId,request.awayClubId,request.context]);
}
const DEBUG_PLAYER_BASE=1000000000000;
const START_ROLES=['GK','RB','CB','CB','LB','CM','DM','CM','RW','ST','LW'];
const firstPlayerId=key=>{const [country,club]=key.split('-');return DEBUG_PLAYER_BASE+(COUNTRY_IDS.indexOf(country)*40+Number(club)-1)*11;};
const timelineKinds=['goal','pass','yellow','red','role_change','substitution'];
const timelineFields=['assistingPlayerId','goalId','creation','fromPlayerId','toPlayerId','purpose','reason','secondYellowSequence','fromRole','toRole','outPlayerId','inPlayerId','outRole','inRole','window'];
// Store verified events losslessly in a compact protected representation.
function packTimeline(events,real=false){
 const base=real?0:DEBUG_PLAYER_BASE;
 return events.map(e=>{
  const {type,side,minute,playerId,ordinal,period,...rest}=e;
  if(!timelineKinds.includes(type)||!['home','away'].includes(side))throw Error('Unsupported Debug event');
  const extra=Object.entries(rest).flatMap(([k,v])=>{
   const index=timelineFields.indexOf(k);if(index<0)throw Error('Unknown Debug event field');
   return [index,k.endsWith('PlayerId')&&v!==null?v-base:v];
  });
  return [timelineKinds.indexOf(type),side==='home'?0:1,minute,playerId-base,period==='regulation'?0:1,...(extra.length?[extra]:[])];
 });
}
export function unpackTimeline(rows,real=false){
 const base=real?0:DEBUG_PLAYER_BASE;
 if(!Array.isArray(rows))throw Error('Missing Debug timeline');
 return rows.map(([type,side,minute,actor,period,extra],ordinal)=>{
  if(!timelineKinds[type]||![0,1].includes(side)||!Number.isInteger(actor)||actor<0||!Number.isInteger(minute)||minute<1||minute>120)throw Error('Invalid Debug timeline');
  return {type:timelineKinds[type],side:side===0?'home':'away',minute,playerId:base+actor,period:period===0?'regulation':'extra-time',ordinal,
   ...Object.fromEntries((extra??[]).flatMap((v,i,a)=>i%2?[]:[[timelineFields[v],timelineFields[v].endsWith('PlayerId')&&a[i+1]!==null?a[i+1]+base:a[i+1]]]))};
 });
}
// Currently the isolated roster is XI-only. Freeze canonical appearance facts,
// including per-player ratings (tenths in 40..100) for highest-rating MVP derivation.
function deriveDebugMatchMvp(home,away,homeClubId,awayClubId){
 const eligible=[];
 for(const [side,team,clubId] of [['home',home,homeClubId],['away',away,awayClubId]]){
  if(team.kind!=='real_xi')continue;
  for(const p of team.players)if(typeof p.rating==='number'&&Number.isFinite(p.rating)&&p.rating>=4&&p.rating<=10)
   eligible.push({playerId:p.playerId,clubId,side,rating:p.rating,minutes:p.minutes,goals:p.goals,assists:p.assists});
 }
 if(!eligible.length)return {status:'none'};
 eligible.sort((a,b)=>b.rating-a.rating||b.minutes-a.minutes||b.goals-a.goals||b.assists-a.assists||a.playerId-b.playerId);
 const {playerId,clubId,side,rating}=eligible[0];
 return {status:'awarded',playerId,clubId,side,rating};
}
function packPlayerStatistics(score,real=false){
 if(score.playerStatistics.ratingVersion!==RATING_VERSION)throw Error('Missing protected match ratings');
 return ['home','away'].map(side=>{
  const players=score.playerStatistics[side].players,first=firstPlayerId(score[side+'ClubId']);
  if(real&&score.playerStatistics[side].kind==='team_fallback'&&players.length===0)return null;
  if(players.length!==11)throw Error('Incomplete protected XI');
  const bytes=[...players].sort((a,b)=>a.playerId-b.playerId).flatMap((p,i)=>{
   const ratingTenths=typeof p.rating==='number'&&Number.isFinite(p.rating)?Math.round(p.rating*10):-1;
   if((!real&&p.playerId!==first+i)||p.started!==true||!Number.isInteger(p.startingSlot)||p.startingSlot<1||p.startingSlot>11||p.subAppearances!==0||
      ratingTenths<40||ratingTenths>100||Math.abs(p.rating*10-ratingTenths)>=1e-9)throw Error('Unsupported protected appearance');
   const row=[p.minutes,p.goals,p.assists,p.yellowCards,p.redCards,p.cleanSheets??2,START_ROLES.indexOf(p.role),p.startingSlot,ratingTenths];
   if(row.some(n=>!Number.isInteger(n)||n<0||n>255))throw Error('Invalid protected appearance');
   return row;
  });
  const packed=btoa(String.fromCharCode(...bytes));
  return real?[players.map(p=>p.playerId).sort((a,b)=>a-b),packed]:packed;
 });
}
export function unpackPlayerStatistics(record,homeClubId,awayClubId,profiles){
 const result={ratingVersion:RATING_VERSION,mvp:{status:'none'}};
 for(const [index,side] of ['home','away'].entries()){
  const clubKey=index===0?homeClubId:awayClubId,first=firstPlayerId(clubKey),packed=record[9][index];
  if(packed===null){
   result[side]={kind:'team_fallback',formation:null,unattributedGoals:record[index]+(record[index+2]??0),players:[]};
   continue;
  }
  const real=Array.isArray(packed),ids=real?packed[0]:null,bytes=atob(real?packed[1]:packed);
  if(real&&(!Array.isArray(ids)||ids.length!==11||new Set(ids).size!==11))throw Error('Invalid DEV database appearance IDs');
  if(bytes.length!==99)throw Error('Invalid protected appearance record');
  const players=START_ROLES.map((_,i)=>{
   const [minutes,goals,assists,yellowCards,redCards,clean,role,startingSlot,ratingTenths]=Array.from(bytes.slice(i*9,i*9+9),c=>c.charCodeAt(0));
   const playerId=real?ids[i]:first+i,profile=profiles[playerId];
   if(!profile||profile[1]!==clubKey||minutes<1||minutes>120||clean>2||!START_ROLES[role]||redCards>1||yellowCards>2||startingSlot<1||startingSlot>11||ratingTenths<40||ratingTenths>100)throw Error('Invalid protected appearance facts');
   return {playerId,name:profile[0],nationality:profile[3],clubKey,role:START_ROLES[role],startingRole:START_ROLES[startingSlot-1],startingSlot,
    started:true,subAppearances:0,minutes,goals,assists,yellowCards,redCards,cleanSheets:clean===2?null:clean,rating:ratingTenths/10,...(real?{portraitApproved:profile[5]===true}:{})};
  });
  result[side]={kind:'real_xi',formation:'4-3-3',unattributedGoals:0,players};
 }
 result.mvp=deriveDebugMatchMvp(result.home,result.away,homeClubId,awayClubId);
 return result;
}
export function packOutcome(score,real=false){
 if(score.simulatorVersion!==SIMULATOR_VERSION||score.datasetVersion!==DATASET_VERSION||
    (!real&&score.mode!=='xi_vs_xi'))throw Error('Unexpected canonical Debug match provenance');
 return [score.regulation.home,score.regulation.away,score.extraTime?.home??null,score.extraTime?.away??null,
  score.penalties?.homeGoals??null,score.penalties?.awayGoals??null,score.winnerClubId,
  ['home','away'].map(side=>score.eventSummary[side].events.map(e=>[e.minute,e.name,e.type==='goal'?(e.ownGoal?'own_goal':e.penalty?'penalty':'goal'):e.reason,e.playerId])),
  packTimeline(score.recordedTimeline,real),packPlayerStatistics(score,real)];
}
export function unpackDebugEvents(packed,duration,homeGoals,awayGoals,homeClubId,awayClubId,profiles=null,coverage=null){
 if(!Array.isArray(packed)||packed.length!==2)throw Error('Missing Debug directory events');
 return Object.fromEntries(['home','away'].map((side,index)=>{
  if(!Array.isArray(packed[index]))throw Error('Invalid Debug event side');
  if(coverage&&coverage[index]===null){
   if(packed[index].length)throw Error('Unexpected fallback events');
   return [side,{goalsRecorded:false,redCardsRecorded:false,events:[]}];
  }
  let prior=0,goals=0;
  const events=packed[index].map(record=>{
   if(!Array.isArray(record)||record.length!==4)throw Error('Invalid Debug event');
   const [minute,name,kind,playerId]=record;
   const actorClub=kind==='own_goal'?(index===0?awayClubId:homeClubId):(index===0?homeClubId:awayClubId);
   const [country,club]=actorClub.split('-');
   const firstId=1000000000000+(['IT','ENG','ES','DE','FR','PT','NL','BR'].indexOf(country)*40+Number(club)-1)*11;
   if(!Number.isSafeInteger(playerId)||(profiles?profiles[playerId]?.[1]!==actorClub||profiles[playerId]?.[0]!==name:playerId<firstId||playerId>=firstId+11))throw Error('Invalid Debug actor');
   if(!Number.isInteger(minute)||minute<1||minute>duration||minute<prior||
    typeof name!=='string'||!name.trim()||!['goal','penalty','own_goal','direct','second_yellow'].includes(kind))
    throw Error('Invalid Debug event');
   prior=minute;
   if(['goal','penalty','own_goal'].includes(kind)){goals++;return {type:'goal',minute,name,playerId,penalty:kind==='penalty',ownGoal:kind==='own_goal'};}
   return {type:'red',minute,name,playerId,reason:kind};
  });
  if(goals!==(index===0?homeGoals:awayGoals))throw Error('Debug goal count mismatch');
  return [side,{goalsRecorded:true,redCardsRecorded:true,events}];
 }));
}
function unpackOutcome(request,record,profiles=null){
 if(!Array.isArray(record)||record.length!==10)throw Error('Missing canonical Debug match outcome: '+outcomeKey(request));
 const [rh,ra,eh,ea,ph,pa,winnerClubId,events]=record;
 if(![rh,ra].every(n=>Number.isSafeInteger(n)&&n>=0)||
    (eh===null)!==(ea===null)||(ph===null)!==(pa===null)||
    [eh,ea,ph,pa].some(n=>n!==null&&(!Number.isSafeInteger(n)||n<0))||
    (ph!==null&&(eh===null||ph===pa))||
    (winnerClubId!==null&&![request.homeClubId,request.awayClubId].includes(winnerClubId)))
  throw Error('Invalid canonical Debug match outcome: '+outcomeKey(request));
 const homeGoals=rh+(eh??0),awayGoals=ra+(ea??0);
 unpackDebugEvents(events,eh===null?90:120,homeGoals,awayGoals,request.homeClubId,request.awayClubId,profiles,profiles?record[9]:null);
 const {context}=request;
 const offset=context.mode==='second-leg'?context.firstLegAwayGoals-context.firstLegHomeGoals:0;
 const regulationDifference=rh-ra+offset,finalDifference=homeGoals-awayGoals+offset;
 if((context.mode==='regulation'&&eh!==null)||
    (context.mode!=='regulation'&&((regulationDifference===0)!==(eh!==null)||
      (finalDifference===0)!==(ph!==null)))||
    winnerClubId!==((ph===null?finalDifference:ph-pa)>0?request.homeClubId:
      (ph===null?finalDifference:ph-pa)<0?request.awayClubId:null))
  throw Error('Inconsistent canonical Debug match resolution: '+outcomeKey(request));
 return {homeGoals,awayGoals,afterExtraTime:eh!==null,
  penalties:ph===null?null:{homeId:request.homeClubId,awayId:request.awayClubId,homeGoals:ph,awayGoals:pa},
  winnerClubId};
}
function runPlan(plan,dataset){
 let step=plan.next();
 while(!step.done)step=plan.next(step.value.map(request=>unpackOutcome(request,dataset.outcomes[outcomeKey(request)],dataset.rosterSource==='dev-database'?dataset.profiles:null)));
 return step.value;
}
async function runPlanAsync(plan,resolve){
 let step=plan.next();
 while(!step.done)step=plan.next(await Promise.all(step.value.map(resolve)));
 return step.value;
}
async function canonicalOutcomeResolver(outcomes,profiles,simulate,rosters=null){
 const {debugRoster}=await import('./dev-match-rosters.mjs');
 return async request=>{
  const key=outcomeKey(request);
  if(!Object.hasOwn(outcomes,key)){
   const [homeRoster,awayRoster]=rosters?[rosters.get(request.homeClubId)??[],rosters.get(request.awayClubId)??[]]:await Promise.all([debugRoster(request.homeClubId),debugRoster(request.awayClubId)]);
   for(const [clubId,roster] of [[request.homeClubId,homeRoster],[request.awayClubId,awayRoster]])
    for(const p of roster)if(!Object.hasOwn(profiles,p.id))profiles[p.id]=[p.name,clubId,p.primary_position,p.nationality,...(rosters?[p.portraitApproved===true,p.secondary_positions]:[])];
   outcomes[key]=packOutcome(await simulate({...request,datasetSeed:DATASET_SEED,...(rosters?{homeRoster,awayRoster}:{})}),!!rosters);
  }
  return unpackOutcome(request,outcomes[key],rosters?profiles:null);
 };
}
export async function generateDebugMatchDataset(manifest,threads,snapshot=null){
 if(!competitionModel.validManifest(manifest))throw Error('Invalid DEV dataset manifest');
 const {createDebugMatchPool}=await import('./dev-match-pool.mjs');
 const rosters=snapshot?(await import('./dev-match-rosters.mjs')).databaseDebugRosters(snapshot):null;
 const pool=createDebugMatchPool(threads);
 try{return await buildDebugMatchDataset(manifest,pool.simulate,rosters,snapshot);}
 finally{await pool.close();}
}
async function buildDebugMatchDataset(manifest,simulate,rosters,snapshot){
 const outcomes=Object.create(null),profiles=Object.create(null),resolve=await canonicalOutcomeResolver(outcomes,profiles,simulate,rosters);
 const clubNames=new Map(manifest.divisions.flatMap(d=>d.clubs.map(c=>[c.countryId+'-'+c.clubId,c.primaryName])));
 const previousTables=new Map(),memberships=Object.create(null),cupEntrants=Object.create(null);
 let holders=[];
 let divisions=manifest.divisions;
 for(let season=1;season<=DEBUG_MAX_SEASON;season++){
  const tables=new Map(),brackets=new Map();
  memberships[season]=Object.fromEntries(divisions.map(d=>[d.id,d.clubs]));
  // Divisions are independent of each other; the cups need every final table.
  await Promise.all(divisions.map(async division=>{
   const table=await runPlanAsync(previewStandingsPlan(division,rounds,season),resolve);
   tables.set(division.id,table.rows.map(row=>row.club));
   brackets.set(division.id,await runPlanAsync(previewPostseasonPlan(division,DEBUG_MAX_MATCHDAY,season),resolve));
  }));
  const initial=Object.fromEntries(CUP_IDS.map((id,index)=>[id,manifest.divisions.filter(d=>d.tier===1).flatMap(d=>
    (season===1?d.clubs:previousTables.get(d.id)).slice(index*3,index*3+3)).map(clubKey)]));
  cupEntrants[season]=allocateDebugCupEntrants(initial,holders);
  const nextHolders=[];
  for(const id of CUP_IDS){
   const definition=manifest.competitions.find(competition=>competition.id===id);
   if(!definition)throw Error('Missing DEV cup definition');
   const entrants=cupEntrants[season][id];
   const cup=await runPlanAsync(previewInternationalCupPlan(definition,entrants,season,56),resolve);
   const championClubId=cup.results.find(t=>t.id==='final')?.winnerId;
   if(!entrants.includes(championClubId))throw Error('Missing resolved Debug titleholder');
   nextHolders.push({competitionId:id,championClubId});
  }
  holders=nextHolders;
  previousTables.clear();
  for(const [id,table] of tables)previousTables.set(id,table);
  divisions=nextDebugDivisions(divisions,tables,brackets);
 }
 // Canonical key ordering makes the corpus independent of async completion order.
 return {version:DATASET_VERSION,simulator:SIMULATOR_VERSION,ratingVersion:RATING_VERSION,mvpVersion:MVP_VERSION,seed:DATASET_SEED,
  rosterMode:rosters?'database-xi-or-team-fallback':'xi_vs_xi',...(rosters?{rosterSource:'dev-database',rosterGeneration:snapshot.generation,rosterRevision:snapshot.revision}:{}),seasons:DEBUG_MAX_SEASON,membershipVersion:1,memberships,cupEntrants,eventStatisticsVersion:1,
  profiles:Object.fromEntries(Object.keys(profiles).sort().map(key=>[key,[...profiles[key].slice(0,4),clubNames.get(profiles[key][1]),...(rosters?[profiles[key][4],profiles[key][5]]:[])]])),
  outcomes:Object.fromEntries(Object.keys(outcomes).sort().map(key=>[key,outcomes[key]]))};
}
// The completed playout loser and promotion final winner are the third movements.
// This is the protected equivalent of the results-derived membership proposal.
function nextDebugDivisions(divisions,tables,brackets){
 const byId=new Map(divisions.map(d=>[d.id,d]));
 const next=new Map();
 for(const country of new Set(divisions.map(d=>d.countryId))){
  const top=byId.get(country+'-1'),second=byId.get(country+'-2');
  const topRows=tables.get(top.id),secondRows=tables.get(second.id);
  const stay=brackets.get(top.id).winnerId,up=brackets.get(second.id).winnerId;
  if(!topRows.slice(12,14).some(c=>c.clubId===stay)||!secondRows.slice(2,6).some(c=>c.clubId===up))
   throw Error('Unresolved Debug domestic transition');
  const downIds=new Set([...topRows.slice(14).map(c=>c.clubId),...topRows.slice(12,14).filter(c=>c.clubId!==stay).map(c=>c.clubId)]);
  const upIds=new Set([...secondRows.slice(0,2).map(c=>c.clubId),up]);
  const down=topRows.filter(c=>downIds.has(c.clubId)),promoted=secondRows.filter(c=>upIds.has(c.clubId));
  const move=(d,remove,add)=>({...d,clubs:[...d.clubs.filter(c=>!remove.has(c.clubId)),...add].sort((a,b)=>a.clubId-b.clubId)});
  const a=move(top,downIds,promoted),b=move(second,upIds,down);
  assertDivision(a);assertDivision(b);
  if(down.length!==3||promoted.length!==3||new Set([...a.clubs,...b.clubs].map(c=>c.clubId)).size!==32)
   throw Error('Unbalanced Debug domestic transition');
  next.set(a.id,a);next.set(b.id,b);
 }
 return divisions.map(d=>next.get(d.id));
}
async function loadDebugDataset(){
 if(EMBEDDED_DEBUG_MATCH_DATASET!==null)return EMBEDDED_DEBUG_MATCH_DATASET;
 if(typeof process==='undefined'||!process.versions?.node)throw Error('Protected canonical Debug dataset missing');
 const {readFile}=await import('node:fs/promises');
 const manifest=JSON.parse(await readFile(new URL('../competitions/_shared/manifest.json',import.meta.url),'utf8'));
 return generateDebugMatchDataset(manifest,undefined,globalThis.__fcDebugRosterSnapshot??null);
}
export const debugMatchDataset=await loadDebugDataset();
const databaseDataset=debugMatchDataset.rosterSource==='dev-database';
if(debugMatchDataset.version!==DATASET_VERSION||debugMatchDataset.simulator!==SIMULATOR_VERSION||
 debugMatchDataset.ratingVersion!==RATING_VERSION||debugMatchDataset.mvpVersion!==MVP_VERSION||
 debugMatchDataset.seed!==DATASET_SEED||debugMatchDataset.rosterMode!==(databaseDataset?'database-xi-or-team-fallback':'xi_vs_xi')||
 debugMatchDataset.seasons!==DEBUG_MAX_SEASON||debugMatchDataset.membershipVersion!==1||!debugMatchDataset.memberships||!debugMatchDataset.cupEntrants||debugMatchDataset.eventStatisticsVersion!==1||!debugMatchDataset.outcomes||
 !debugMatchDataset.profiles||(databaseDataset?Object.keys(debugMatchDataset.profiles).length>2816:Object.keys(debugMatchDataset.profiles).length!==2816)||
 Object.keys(debugMatchDataset.outcomes).length!==24492)
 throw Error('Invalid protected canonical Debug dataset');
for(const record of Object.values(debugMatchDataset.outcomes)){
 for(const side of record[7]){
  for(const event of side){
   const profile=debugMatchDataset.profiles[event[3]];
   if(!profile||profile[0]!==event[1])throw Error('Unknown Debug actor profile');
   Object.freeze(event);
  }
  Object.freeze(side);
 }
 Object.freeze(record[7]);
 for(const row of record[8]){if(row[5])Object.freeze(row[5]);Object.freeze(row);}
 Object.freeze(record[8]);for(const packed of record[9])if(Array.isArray(packed)){Object.freeze(packed[0]);Object.freeze(packed);}Object.freeze(record[9]);Object.freeze(record);
}
for(const profile of Object.values(debugMatchDataset.profiles))Object.freeze(profile);
Object.freeze(debugMatchDataset.profiles);
Object.freeze(debugMatchDataset.outcomes);
for(let season=1;season<=DEBUG_MAX_SEASON;season++){
 const membership=debugMatchDataset.memberships[season];
 if(!membership||Object.keys(membership).length!==16)throw Error('Missing Debug season membership');
 const seen=new Set();
 for(const definition of domesticDefinitions){
  const clubs=membership[definition.id];
  assertDivision({...definition,clubs});
  for(const club of clubs){
   const key=club.countryId+'-'+club.clubId;
   if(seen.has(key))throw Error('Duplicate Debug season membership');
   seen.add(key);Object.freeze(club);
  }
  Object.freeze(clubs);
 }
 if(seen.size!==256)throw Error('Incomplete Debug season membership');
 Object.freeze(membership);
 const cups=debugMatchDataset.cupEntrants[season];
 allocateDebugCupEntrants(cups);
 for(const ids of Object.values(cups)){if(ids.some(id=>!seen.has(id)))throw Error('Inactive Debug cup entrant');Object.freeze(ids);}
 Object.freeze(cups);
}
Object.freeze(debugMatchDataset.memberships);
Object.freeze(debugMatchDataset.cupEntrants);
Object.freeze(debugMatchDataset);

// Resolve participants by season without rewriting the official catalogue.
export function previewSeasonDivision(division,season){
 assertDivision(division);
 if(!Number.isInteger(season)||season<1||season>DEBUG_MAX_SEASON)throw Error('Invalid DEV season');
 const clubs=debugMatchDataset.memberships[season][division.id];
 const submitted=division.clubs.map(c=>c.clubId).sort((a,b)=>a-b).join(',');
 const initial=debugMatchDataset.memberships[1][division.id].map(c=>c.clubId).sort((a,b)=>a-b).join(',');
 const expected=clubs.map(c=>c.clubId).sort((a,b)=>a-b).join(',');
 if(submitted!==initial&&submitted!==expected)throw Error('Invalid DEV division membership');
 return {...division,clubs};
}
export function previewClubDivision(division,clubId,season){
 assertDivision(division);
 if(!Number.isInteger(season)||season<1||season>DEBUG_MAX_SEASON)throw Error('Invalid DEV season');
 const id=[division.countryId+'-1',division.countryId+'-2'].find(id=>debugMatchDataset.memberships[season][id].some(c=>c.clubId===clubId));
 if(!id)throw Error('Unknown DEV club');
 const definition=domesticDefinitions.find(d=>d.id===id);
 return {...definition,clubs:debugMatchDataset.memberships[season][id]};
}

// Profiles are resolved only from the isolated, protected roster snapshots.
/** Validate a single read-only DEV database XI projection. A missing/malformed
 * snapshot is never replaced with synthetic player identities in the directory. */
export function readDevMatchPlayerSlots(snapshot){
 if(!snapshot||snapshot.schemaVersion!==1||snapshot.source!=='dev-database'||
  typeof snapshot.generation!=='string'||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||
  !snapshot.slots||typeof snapshot.slots!=='object'||Array.isArray(snapshot.slots))return null;
 const slots=new Map(),seen=new Set();
 for(const [club,players] of Object.entries(snapshot.slots)){
  if(!/^(?:IT|ENG|ES|DE|FR|PT|NL|BR)-(?:[1-9]|[1-3][0-9]|40)$/.test(club)||
     !Array.isArray(players)||players.length!==11)return null;
  const identities=[];
  for(const p of players){
   if(!p||!Number.isSafeInteger(p.id)||p.id<=0||p.id>=1000000000000||seen.has(p.id)||
    typeof p.name!=='string'||!p.name.trim()||p.name.trim()!==p.name)return null;
   seen.add(p.id);identities.push({id:p.id,name:p.name,...(typeof p.nationality==='string'&&p.nationality.trim()?{nationality:p.nationality}:{}),...(p.portraitApproved===true?{portraitApproved:true}:{})});
  }
  slots.set(club,identities);
 }
 return slots;
}
// Resolve the same validated database XI on every player-facing Debug view.
export async function loadDevMatchPlayerSlots(){
 if(typeof window==='undefined'||window.fcDevPreviewMode!==true||window.fcDebugEnabled!==true)return null;
 if(databaseDataset){
  const slots=new Map();
  for(const [id,p] of Object.entries(debugMatchDataset.profiles)){
   if(!slots.has(p[1]))slots.set(p[1],[]);
   slots.get(p[1]).push({id:Number(id),name:p[0],nationality:p[3],portraitApproved:p[5]===true});
  }
  return slots;
 }
 try{return readDevMatchPlayerSlots(await window.fcDevMatchRosterLoader?.());}catch{return null;}
}
function databaseIdentity(slots,syntheticId){
 const profile=debugMatchDataset.profiles[syntheticId];
 const ordinal=(syntheticId-DEBUG_PLAYER_BASE)%11;
 return profile&&Number.isInteger(ordinal)&&ordinal>=0?slots?.get(profile[1])?.[ordinal]??null:null;
}
function internalIdentity(slots,id){
 for(const [club,players] of slots??[]){
  const ordinal=players.findIndex(p=>p.id===id);
  if(ordinal>=0)return firstPlayerId(club)+ordinal;
 }
 return null;
}
export function projectDebugMatchPlayers(match,slots){
 if(databaseDataset)return match;
 if(!match?.result)return match;
 const projected=projectDebugDirectoryPlayers([match],slots)[0];
 // If a side has no verified XI, retain the score but no invented players.
 const stats=match.playerStatistics;
 const playerStatistics=stats?(()=>{
  const sides=Object.fromEntries(['home','away'].map(side=>{
   const players=stats[side].players.map(p=>{
    const person=databaseIdentity(slots,p.playerId);
    return person?{...p,playerId:person.id,name:person.name,nationality:person.nationality??null,portraitApproved:person.portraitApproved===true}:null;
   });
   return [side,players.every(Boolean)?{...stats[side],players}:null];
  }));
  const mvp=stats.mvp?.status==='awarded'
   ?(()=>{const person=databaseIdentity(slots,stats.mvp.playerId);return person&&sides[stats.mvp.side]?{...stats.mvp,playerId:person.id}:{status:'none'};})()
   :stats.mvp;
  return {...stats,...sides,mvp};
 })():null;
 const timeline=match.recordedTimeline?.map(event=>{
  const next={...event};
  for(const key of Object.keys(next))if((key==='playerId'||key.endsWith('PlayerId'))&&next[key]!==null)
   next[key]=databaseIdentity(slots,next[key])?.id??null;
  return next;
 }).filter(event=>event.playerId!==null)??null;
 return {...projected,playerStatistics,recordedTimeline:timeline};
}
export function projectDebugCompetitionPlayers(statistics,slots){
 if(databaseDataset)return statistics;
 return {...statistics,players:statistics.players.flatMap(row=>{
  const person=databaseIdentity(slots,row.playerId);
  return person?[{...row,playerId:person.id,name:person.name}]:[];
 })};
}
export function readDatabaseDebugPlayerStats(id,progress,slots){
 if(databaseDataset)return readDebugPlayerStats(id,progress);
 const internal=internalIdentity(slots,id);
 const result=internal===null?null:readDebugPlayerStats(internal,progress);
 return result?{...result,playerId:id}:null;
}
export function readDatabaseDebugPlayerMatchPage(id,progress,filters,slots){
 if(databaseDataset)return readDebugPlayerMatchPage(id,progress,filters);
 const internal=internalIdentity(slots,id);
 const result=internal===null?null:readDebugPlayerMatchPage(internal,progress,filters);
 return result?{...result,playerId:id,items:result.items.map(row=>({...row,performance:{...row.performance,playerId:id,name:databaseIdentity(slots,internal).name,nationality:databaseIdentity(slots,internal).nationality??null}}))}:null;
}
export function projectDebugClubRosterPlayers(raw,slots,roster){
 if(databaseDataset)return raw;
 if(!raw||!Array.isArray(roster))return null;
 const byId=new Map(roster.map(p=>[p.id,p]));
 const players=raw.players.flatMap(row=>{
  const person=databaseIdentity(slots,row.id),actual=person&&byId.get(person.id);
  if(!actual||actual.display_name!==person.name)return [];
  return [{...row,id:actual.id,display_name:actual.display_name,nationality:actual.nationality,primary_position:actual.primary_position,secondary_positions:actual.secondary_positions}];
 }).sort((a,b)=>a.id-b.id);
 return {...raw,count:players.length,players};
}
/** Reuse the already generated score, time and event type; only associate the
 * isolated positional actor slot with the current DEV XI on the correct side.
 * Own goals display the conceding club's actor. No current-DB identity is written
 * into the embedded corpus or an official receipt. */
export function projectDebugDirectoryPlayers(fixtures,slots){
 if(databaseDataset)return fixtures;
 return fixtures.map(f=>{
  if(!f.eventSummary)return f;
  const eventSummary=Object.fromEntries(['home','away'].map(side=>{
   const summary=f.eventSummary[side];
   return [side,{...summary,events:summary.events.map(e=>{
    const actorSide=e.ownGoal?(side==='home'?'away':'home'):side;
    const club=f[actorSide+'ClubId'];
    const synthetic=debugMatchDataset.profiles[e.playerId];
    const ordinal=(e.playerId-1000000000000)%11;
    const person=synthetic?.[1]===club&&Number.isInteger(ordinal)&&ordinal>=0?slots?.get(club)?.[ordinal]:null;
    return {...e,playerId:person?.id??null,name:person?.name??null};
   })}];
  }));
  return {...f,eventSummary};
 });
}
export function createPreviewStandings(division,matchdays=15,season=1){
 return runPlan(previewStandingsPlan(previewSeasonDivision(division,season),matchdays,season),debugMatchDataset);
}
export function createPreviewPostseason(division,matchday,season=1){
 return runPlan(previewPostseasonPlan(previewSeasonDivision(division,season),matchday,season),debugMatchDataset);
}
export function createPreviewInternationalCup(definition,entrants,season,throughDay){
 return runPlan(previewInternationalCupPlan(definition,entrants,season,throughDay),debugMatchDataset);
}
// Explicit isolated generation for rule-configuration tests, never a browser fallback.
export async function generatePreviewPostseason(division,matchday,season=1){
 const {simulateDebugMatchRequest}=await import('./dev-match-pool.mjs');
 return runPlanAsync(previewPostseasonPlan(division,matchday,season),
  await canonicalOutcomeResolver(Object.create(null),Object.create(null),simulateDebugMatchRequest));
}

// DS-05: chronological Debug match IDs. This is a separate namespace from
// published official match numbers; never send these IDs to the official API.
const debugCompetitionOrder=['IT','ENG','ES','DE','FR','PT','NL','BR'].flatMap(c=>[c+'-1',c+'-2']).concat(['int-1','int-2']);
const debugCalendars=new Map(Array.from({length:DEBUG_MAX_SEASON},(_,i)=>[i+1,
 globalThis.fcWorldCalendarModel.createSeason(i+1).days]));
const markerDay=(season,marker)=>debugCalendars.get(season)?.find(d=>d.events.some(e=>e.marker===marker))?.day;
const nationalMarker=round=>'N'+String(round).padStart(2,'0');
const cupMarker=round=>'I'+String(round).padStart(2,'0');
const numericClub=id=>Number(id.split('-')[1]);
const clubOrder=id=>debugCompetitionOrder.indexOf(id.split('-')[0]+'-1');
const compareText=(a,b)=>a<b?-1:a>b?1:0;
function describeDebugKey(key){
 const [season,competitionId,fixtureId,homeClubId,awayClubId,context]=JSON.parse(key);
 const [kind,part,last]=fixtureId.split(':');
 const cup=competitionId.startsWith('int-');
 const round=cup?(kind==='league'?Number(part.slice(1)):null):
  kind==='league'?Number(part):part==='final'?33:30+Number(last);
 const marker=cup?part:nationalMarker(round);
 const day=markerDay(season,marker);
 if(!day)throw Error('Missing Debug match calendar marker: '+key);
 const phaseId=cup?kind:kind==='league'?'league':competitionId.endsWith('-1')?'playout':'promotionPlayoffs';
 const tieId=kind==='league'?null:cup?last:({ 'semi-one':'semi36','semi-two':'semi45'}[part]??part);
 const leg=kind==='league'?null:cup?(kind==='final'?1:(Number(part.slice(1))%2?1:2)):part==='final'?1:Number(last);
 return {key,season,competitionId,fixtureId,homeClubId,awayClubId,context,round,marker,day,phaseId,tieId,leg};
}
const debugMatchRecords=Object.keys(debugMatchDataset.outcomes).map(describeDebugKey).sort((a,b)=>
 a.season-b.season||a.day-b.day||debugCompetitionOrder.indexOf(a.competitionId)-debugCompetitionOrder.indexOf(b.competitionId)||
 compareText(a.fixtureId,b.fixtureId)||clubOrder(a.homeClubId)-clubOrder(b.homeClubId)||
 numericClub(a.homeClubId)-numericClub(b.homeClubId)||clubOrder(a.awayClubId)-clubOrder(b.awayClubId)||
 numericClub(a.awayClubId)-numericClub(b.awayClubId));
const debugFixtureIds=new Map(),debugSlotIds=new Map();
const slotKey=(season,competitionId,phaseId,tieId,leg)=>JSON.stringify([season,competitionId,phaseId,tieId,leg]);
const debugDayRecords=new Map();
const fixtureLookupKey=(season,competitionId,marker,home,away)=>JSON.stringify([season,competitionId,marker,home,away]);
for(const [index,entry] of debugMatchRecords.entries()){
 entry.matchId=String(index+1);
 Object.freeze(entry.context);Object.freeze(entry);
 const key=fixtureLookupKey(entry.season,entry.competitionId,entry.marker,entry.homeClubId,entry.awayClubId);
 if(debugFixtureIds.has(key))throw Error('Duplicate Debug fixture identity');
 debugFixtureIds.set(key,entry.matchId);
 if(entry.phaseId!=='league'){
  const slot=slotKey(entry.season,entry.competitionId,entry.phaseId,entry.tieId,entry.leg);
  if(debugSlotIds.has(slot))throw Error('Duplicate Debug knockout slot');
  debugSlotIds.set(slot,entry.matchId);
 }
 const dayKey=entry.season+':'+entry.day;
 if(!debugDayRecords.has(dayKey))debugDayRecords.set(dayKey,[]);
 debugDayRecords.get(dayKey).push(entry);
}
Object.freeze(debugMatchRecords);
export const DEBUG_MATCH_COUNT=debugMatchRecords.length;
export function debugMatchIdForFixture(season,competitionId,game){
 if(!game||!Number.isSafeInteger(season)||!game.homeId||!game.awayId)return null;
 const cup=competitionId.startsWith('int-'),country=competitionId.split('-')[0];
 const marker=cup?(game.marker??(Number.isInteger(game.round)?cupMarker(game.round):null)):nationalMarker(game.round);
 if(!marker)return null;
 return debugFixtureIds.get(fixtureLookupKey(season,competitionId,marker,
  cup?game.homeId:country+'-'+game.homeId,cup?game.awayId:country+'-'+game.awayId))??null;
}
// A configured bracket slot is stable even while participants are unknown.
export function debugMatchIdForSlot(season,competitionId,phaseId,tieId,leg,progress){
 if(!Number.isInteger(season)||season<1||season>progress?.season||
    !Number.isInteger(leg)||leg<1||leg>2||phaseId==='league')return null;
 const id=debugSlotIds.get(slotKey(season,competitionId,phaseId,tieId,leg));
 return id&&readDebugMatch(id,progress)?id:null;
}
export function readDebugMatchProgress(storage){
 const progress=readPreviewClubProgress(storage);
 let day=1;
 try{const raw=Number(storage.getItem('football-conductor:calendar-dev-world-day'));
  if(Number.isInteger(raw)&&raw>=1&&raw<=56)day=raw;
  else if(progress.matchdays>0)day=markerDay(progress.season,nationalMarker(progress.matchdays))??1;
 }catch{}
 return {...progress,day};
}
function projectDebugMatch(entry,progress){
 if(!entry||!progress||!Number.isSafeInteger(progress.season)||progress.season<entry.season||
    progress.season>DEBUG_MAX_SEASON||!Number.isInteger(progress.day)||progress.day<1||progress.day>56||
    !Number.isInteger(progress.matchdays)||progress.matchdays<0||progress.matchdays>DEBUG_MAX_MATCHDAY)return null;
 const past=entry.season<progress.season,cup=entry.competitionId.startsWith('int-');
 const day=past?56:progress.day,roundsPlayed=past?DEBUG_MAX_MATCHDAY:progress.matchdays;
 const played=cup?entry.day<=day:entry.round<=roundsPlayed;
 // Do not leak future qualifying clubs through an early numeric deep link.
 const reveal=cup?entry.phaseId==='league'?0:entry.phaseId==='playoffs'?markerDay(entry.season,'I06'):
   entry.phaseId==='quarterfinals'?markerDay(entry.season,'I08'):
   entry.phaseId==='semifinals'?markerDay(entry.season,'I10'):markerDay(entry.season,'I12'):
   entry.phaseId==='league'?0:entry.round===33?32:30;
 const known=cup?day>=reveal:roundsPlayed>=reveal;
 const record=debugMatchDataset.outcomes[entry.key];
 const [rh,ra,eh,ea,ph,pa,winnerClubId,events]=record;
 const score=played&&known?{homeGoals:rh+(eh??0),awayGoals:ra+(ea??0),
  regulation:{home:rh,away:ra},extraTime:eh===null?null:{home:eh,away:ea},
  penalties:ph===null?null:{home:ph,away:pa},winnerClubId,
  resolution:ph!==null?'penalties':eh!==null?'extra-time':'regulation',
  ...(entry.context.mode==='second-leg'?{aggregate:{home:rh+(eh??0)+entry.context.firstLegAwayGoals,
   away:ra+(ea??0)+entry.context.firstLegHomeGoals}}:{})}:null;
 const homeClubId=known?entry.homeClubId:null,awayClubId=known?entry.awayClubId:null;
 return {schemaVersion:1,providerId:'debug-match-dataset-v1',matchId:entry.matchId,
  season:entry.season,competitionId:entry.competitionId,day:entry.day,round:entry.round,
  marker:entry.marker,stageId:entry.phaseId,phaseId:entry.phaseId,tieId:entry.tieId,leg:entry.leg,
  neutral:entry.context.neutral===true,kickoff:null,venue:null,
  homeClubId,awayClubId,homeParticipant:homeClubId?{clubId:homeClubId}:null,
  awayParticipant:awayClubId?{clubId:awayClubId}:null,
  status:!known?'awaiting_participants':score?'completed':'scheduled',result:score,
  eventSummary:score?unpackDebugEvents(events,eh===null?90:120,score.homeGoals,score.awayGoals,entry.homeClubId,entry.awayClubId,databaseDataset?debugMatchDataset.profiles:null,databaseDataset?record[9]:null):null,
  recordedTimeline:score?unpackTimeline(record[8],databaseDataset):null,
  playerStatistics:score?unpackPlayerStatistics(record,entry.homeClubId,entry.awayClubId,debugMatchDataset.profiles):null,
  provenance:{kind:'fictional',sourceRef:'debug-match-dataset-v1',approved:false,datasetVersion:DATASET_VERSION,rosterMode:debugMatchDataset.rosterMode}};
}
export function readDebugMatch(matchId,progress){
 if(typeof matchId!=='string'||!/^[1-9][0-9]*$/.test(matchId)||!Number.isSafeInteger(Number(matchId)))return null;
 return projectDebugMatch(debugMatchRecords[Number(matchId)-1],progress);
}
export function readDebugMembership(season,progress){
 if(!Number.isInteger(season)||season<1||season>progress?.season||season>DEBUG_MAX_SEASON)return null;
 return Object.freeze(Object.fromEntries(Object.entries(debugMatchDataset.memberships[season]).flatMap(([id,clubs])=>clubs.map(c=>[c.countryId+'-'+c.clubId,id]))));
}
export function readDebugMatchDay(season,day,progress){
 if(!Number.isInteger(season)||!Number.isInteger(day)||day<1||day>56||season<1||season>progress.season)return [];
 return (debugDayRecords.get(season+':'+day)??[]).map(entry=>projectDebugMatch(entry,progress)).filter(Boolean);
}
if(typeof window!=='undefined'&&window.fcDevPreviewMode===true){
 window.fcDevMatchIdForFixture=(season,competitionId,game)=>{
  if(window.fcDebugEnabled!==true)return null;
  const progress=readDebugMatchProgress(sessionStorage);
  const id=debugMatchIdForFixture(season,competitionId,game),match=id&&readDebugMatch(id,progress);
  if(match?.homeClubId&&match?.awayClubId)return id;
  // A reserved slot can be opened before qualification; do not authorize
  // a mismatching resolved pairing just because its slot exists.
  if(game?.homeId==null&&game?.awayId==null)
   return debugMatchIdForSlot(season,competitionId,game.phaseId,game.tieId,game.leg,progress);
  return null;
 };
 window.fcDevMatchIdForSlot=(season,competitionId,phaseId,tieId,leg)=>
  window.fcDebugEnabled===true?debugMatchIdForSlot(season,competitionId,phaseId,tieId,leg,
   readDebugMatchProgress(sessionStorage)):null;
}


// The same progress-masked ledger serves competition, match and player statistics.
const emptyPlayerCounters=()=>({appearances:0,starts:0,subAppearances:0,minutes:0,goals:0,assists:0,yellowCards:0,redCards:0,gkAppearances:0,cleanSheets:null,ratingSum:0,ratedAppearances:0,averageRating:null,mvpAwards:0,mvpCoveredAppearances:0});
function addDebugAppearance(total,p,mvp=null,clubId=null){
 total.appearances++;total.starts+=Number(p.started);total.subAppearances+=p.subAppearances;
 for(const key of ['minutes','goals','assists','yellowCards','redCards'])total[key]+=p[key];
 if(p.cleanSheets!==null){total.gkAppearances++;total.cleanSheets=(total.cleanSheets??0)+p.cleanSheets;}
 if(typeof p.rating==='number'&&Number.isFinite(p.rating)){
  total.ratedAppearances++;
  total.ratingSum=Math.round((total.ratingSum+p.rating)*10)/10;
  total.averageRating=Math.round(total.ratingSum/total.ratedAppearances*100)/100;
 }
 if(mvp&&mvp.status!=='unavailable'){
  total.mvpCoveredAppearances++;
  if(mvp.status==='awarded'&&mvp.playerId===p.playerId&&mvp.clubId===clubId)total.mvpAwards=(total.mvpAwards??0)+1;
 }
 return total;
}
function playedDebugMatches(progress,predicate){
 if(!progress||progress.season<1)return [];
 return debugMatchRecords.filter(predicate).map(e=>projectDebugMatch(e,progress)).filter(m=>m?.status==='completed');
}
export function readDebugCompetitionStatistics(season,competitionId,progress){
 const games=playedDebugMatches(progress,e=>e.season===season&&e.competitionId===competitionId);
 const players=new Map(),teams=new Map();
 let totalGoals=0;
 for(const m of games){
  const r=m.result;totalGoals+=r.homeGoals+r.awayGoals;
  for(const [side,other] of [['home','away'],['away','home']]){
   const clubKey=m[side+'ClubId'],gf=r[side+'Goals'],ga=r[other+'Goals'];
   let team=teams.get(clubKey);
   if(!team){team={clubKey,clubName:m.playerStatistics[side].players.length?debugMatchDataset.profiles[m.playerStatistics[side].players[0].playerId][4]:clubKey,mp:0,gf:0,ga:0,w:0,cs:0,ppg:0,gd:0,unbeatenStreak:0,points:0};teams.set(clubKey,team);}
   team.mp++;team.gf+=gf;team.ga+=ga;team.w+=Number(gf>ga);team.cs+=Number(ga===0);team.points+=gf>ga?3:gf===ga?1:0;team.unbeatenStreak=gf>=ga?team.unbeatenStreak+1:0;
   for(const p of m.playerStatistics[side].players){
    let row=players.get(p.playerId);
    if(!row){row={...emptyPlayerCounters(),playerId:p.playerId,name:p.name,clubKey};players.set(p.playerId,row);}
    addDebugAppearance(row,p,m.playerStatistics.mvp,clubKey);
   }
  }
 }
 return {overview:{matchesPlayed:games.length,totalGoals,goalsPerMatch:games.length?totalGoals/games.length:0},
  teams:[...teams.values()].map(t=>({...t,ppg:t.points/t.mp,gd:t.gf-t.ga})),
  players:[...players.values()].map(p=>({...p,goalsAssistsPer90:p.minutes?(p.goals+p.assists)*90/p.minutes:null}))};
}
export function readDebugPlayerProfile(playerId){
 const p=debugMatchDataset.profiles[playerId];
 if(!Number.isSafeInteger(playerId)||playerId<(databaseDataset?1:DEBUG_PLAYER_BASE)||!p)return null;
 return {playerId,display_name:p[0],clubId:p[1],primary_position:p[2],nationality:p[3],clubName:p[4],source:'debug'};
}
function playerDebugMatches(playerId,progress){
 const p=readDebugPlayerProfile(playerId);if(!p)return [];
 return playedDebugMatches(progress,e=>e.season<=progress.season&&(e.homeClubId===p.clubId||e.awayClubId===p.clubId)).map(m=>{
  const side=m.homeClubId===p.clubId?'home':'away',other=side==='home'?'away':'home';
  const appearance=m.playerStatistics[side].players.find(row=>row.playerId===playerId);
  const mvpProof=m.playerStatistics.mvp;
  const performance=appearance?{...appearance,
   ratingVersion:m.playerStatistics.ratingVersion??null,
   mvp:mvpProof.status==='unavailable'?null:mvpProof.status==='awarded'&&mvpProof.playerId===playerId&&mvpProof.clubId===p.clubId}:null;
  return {matchId:m.matchId,season:m.season,day:m.day,competitionId:m.competitionId,clubId:p.clubId,opponentId:m[other+'ClubId'],side,venue:m.neutral?'neutral':side,result:m.result,
   performance,matchMvp:mvpProof};
 }).filter(m=>m.performance);
}
export function readDebugPlayerStats(playerId,progress){
 if(!readDebugPlayerProfile(playerId))return null;
 const matches=playerDebugMatches(playerId,progress);
 const seasons=Array.from({length:progress.season},(_,i)=>progress.season-i).map(season=>{
  const rows=matches.filter(m=>m.season===season),total=emptyPlayerCounters(),groups=new Map();
  for(const m of rows){
   let group=groups.get(m.competitionId);if(!group){group={...emptyPlayerCounters(),competitionId:m.competitionId,clubId:m.clubId};groups.set(m.competitionId,group);}
   addDebugAppearance(group,m.performance,m.matchMvp,m.clubId);addDebugAppearance(total,m.performance,m.matchMvp,m.clubId);
  }
  return rows.length?{season,status:season===progress.season?'partial':'available',data:{total,competitions:[...groups.values()]}}:{season,status:'empty',reason:'debug-preseason-no-games',data:null};
 });
 return {playerId,providerId:'debug-preview',status:seasons.length?'available':'empty',seasons};
}
export function readDebugPlayerMatchPage(playerId,progress,{season='all',competition='all',limit=20,cursor=null}={}){
 if(!readDebugPlayerProfile(playerId))return null;
 const all=playerDebugMatches(playerId,progress).reverse().map(({matchMvp,...row})=>row),filters={seasons:[...new Set(all.map(m=>m.season))],competitions:[...new Set(all.map(m=>m.competitionId))]};
 const rows=all.filter(m=>(season==='all'||m.season===season)&&(competition==='all'||m.competitionId===competition));
 const offset=cursor===null?0:Number(cursor);
 if(!Number.isInteger(offset)||offset<0||offset>rows.length||limit!==20)throw Error('Invalid Debug page');
 return {providerId:'debug-preview',playerId,status:rows.length?'available':'empty',world:{generation:'protected-debug',revision:progress.matchdays,seasonNumber:progress.season,day:progress.day,phase:'debug'},filters,total:rows.length,items:rows.slice(offset,offset+limit),nextCursor:offset+limit<rows.length?String(offset+limit):null};
}

export function readDebugClubRosterStats(clubKey,season,progress){
 if(!Number.isInteger(season)||season<0||season>progress.season)return null;
 const first=firstPlayerId(clubKey);
 const profiles=databaseDataset?Object.keys(debugMatchDataset.profiles).map(Number).filter(id=>debugMatchDataset.profiles[id][1]===clubKey).sort((a,b)=>a-b).map(readDebugPlayerProfile):Array.from({length:11},(_,i)=>readDebugPlayerProfile(first+i)).filter(p=>p?.clubId===clubKey);
 if(!databaseDataset&&profiles.length!==11)return null;
 const matches=playedDebugMatches(progress,e=>e.season===season&&(e.homeClubId===clubKey||e.awayClubId===clubKey));
 const competitions=[...new Set(matches.map(m=>m.competitionId))];
 const totals=new Map(profiles.map(p=>[p.playerId,{stats:emptyPlayerCounters(),competitionStats:Object.fromEntries(competitions.map(id=>[id,emptyPlayerCounters()]))}]));
 for(const m of matches){
  const side=m.homeClubId===clubKey?'home':'away';
  for(const p of m.playerStatistics[side].players){
   const row=totals.get(p.playerId);
   if(!row)throw Error('Missing Debug club appearance');
   addDebugAppearance(row.stats,p,m.playerStatistics.mvp,clubKey);addDebugAppearance(row.competitionStats[m.competitionId],p,m.playerStatistics.mvp,clubKey);
  }
 }
 const rate=s=>({...s,goalsAssistsPer90:s.minutes?(s.goals+s.assists)*90/s.minutes:null});
 return {clubKey,season,count:profiles.length,competitions,players:profiles.map(p=>{
  const row=totals.get(p.playerId);
  return {id:p.playerId,display_name:p.display_name,nationality:p.nationality,primary_position:p.primary_position,secondary_positions:databaseDataset?debugMatchDataset.profiles[p.playerId][6]:[],stats:rate(row.stats),competitionStats:Object.fromEntries(Object.entries(row.competitionStats).map(([k,v])=>[k,rate(v)]))};
 })};
}
