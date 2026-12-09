import {DEBUG_MAX_SEASON} from "./dev-world-clock.mjs";
// Deterministic fictional league fixtures for isolated local DEV preview only.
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
// v2 changes only fictional DEV draws; no official or stored match results are migrated.
export const PREVIEW_SCHEMA_VERSION = 2;
export const DEBUG_MAX_MATCHDAY = competitionModel.schedule.rounds + 3;
const DIVISION_ID = /^(IT|ENG|ES|DE|FR|PT|NL|BR)-[12]$/;

function assertDivision(division) {
  if (!division || !DIVISION_ID.test(division.id) ||
      !Array.isArray(division.clubs) || division.clubs.length !== capacity || division.capacity !== capacity ||
      ![1,2].includes(division.tier) || division.id !== division.countryId + "-" + division.tier) {
    throw Error("Invalid DEV division");
  }
  const ids = new Set();
  const start = competitionModel.firstClubId(division.tier);
  for (const club of division.clubs) {
    if (!Number.isInteger(club.clubId) || club.clubId !== start + ids.size ||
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

export function createPreviewStandings(division, matchdays = 15, season = 1) {
  if (!Number.isInteger(season) || season < 1 || season > DEBUG_MAX_SEASON) throw Error("Invalid DEV season");
  assertDivision(division);
  const definition=previewDefinition(division),phase=definition.rules.phases.find(p=>p.type==='roundRobin');
  const {rounds,matchesPerRound,matches}=definition.metrics.phases[phase.id];
  const capacity=definition.capacity,roundsPerLeg=capacity-1,pairingCount=capacity*(capacity-1)/2;
  if (!Number.isInteger(matchdays) || matchdays < 0 || matchdays > rounds) throw Error("Invalid DEV matchday count");
  const clubs = [...division.clubs].sort((a, b) => a.clubId - b.clubId);
  const random = randomSource("FC-STANDINGS-DEV-v" + PREVIEW_SCHEMA_VERSION + ":" +
    division.id + (season === 1 ? ":" : ":season-" + season + ":") + clubs.map(c => c.clubId).join(","));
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
      const homeGoals = Math.floor(random() * 5);
      const awayGoals = Math.floor(random() * 5);
      const fixture = { round, homeId, awayId, homeGoals, awayGoals };
      fixtures.push(fixture);
      fixtures.push({round:round+roundsPerLeg,homeId:awayId,awayId:homeId,
        homeGoals:Math.floor(random()*5),awayGoals:Math.floor(random()*5)});
    }
    rotation.splice(1, 0, rotation.pop());
  }
  for (const fixture of fixtures.filter(game=>game.round<=matchdays)) {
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
export function createPreviewPostseason(division,matchday,season=1) {
  assertDivision(division);
  const definition=previewDefinition(division),phase=definition.rules.phases.find(p=>p.type==='knockout');
  previewSeasonProgress(season,{season,matchdays:matchday});
  const result={divisionId:division.id,season,matchday,ties:[],final:null,winnerId:null};
  if(matchday<rounds)return result;
  const rows=createPreviewStandings(division,rounds,season).rows;
  const clubAt=position=>rows[position-1].club.clubId;
  const random=id=>randomSource("FC-POSTSEASON-DEV-v"+PREVIEW_SCHEMA_VERSION+":"+division.id+":"+season+":"+id);
  const game=(homeId,awayId,rng)=>({homeId,awayId,homeGoals:Math.floor(rng()*5),awayGoals:Math.floor(rng()*5),afterExtraTime:false,penalties:null});
  function resolve(game,rng,homeBase=0,awayBase=0) {
    if(homeBase+game.homeGoals!==awayBase+game.awayGoals)return;
    game.afterExtraTime=true;
    game.homeGoals+=Math.floor(rng()*2);game.awayGoals+=Math.floor(rng()*2);
    if(homeBase+game.homeGoals===awayBase+game.awayGoals){
      const homeWins=rng()<.5,winnerGoals=3+Math.floor(rng()*3);
      game.penalties={homeId:game.homeId,awayId:game.awayId,
        homeGoals:homeWins?winnerGoals:winnerGoals-1,awayGoals:homeWins?winnerGoals-1:winnerGoals};
    }
  }
  function tie(id,betterPosition,lowerPosition) {
    const better=clubAt(betterPosition),lower=clubAt(lowerPosition),rng=random(id);
    const first=game(lower,better,rng),second=game(better,lower,rng);
    resolve(second,rng,first.awayGoals,first.homeGoals);
    const aggregate=[first.awayGoals+second.homeGoals,first.homeGoals+second.awayGoals];
    const winner=aggregate[0]!==aggregate[1]?(aggregate[0]>aggregate[1]?better:lower):
      second.penalties.homeGoals>second.penalties.awayGoals?better:lower;
    return {id,seedPositions:[betterPosition,lowerPosition],clubIds:[better,lower],
      legs:[matchday>=31?first:null,matchday>=32?second:null],
      aggregate:matchday>=32?aggregate:matchday>=31?[first.awayGoals,first.homeGoals]:null,
      winnerId:matchday>=32?winner:null};
  }
  const legacyTieId=id=>({semi36:'semi-one',semi45:'semi-two'}[id]||id);
  result.ties=phase.ties.filter(t=>t.participants.every(ref=>ref.rank)).map(t=>{
    const homeFirst=configuredRules.homeOrder(definition,t.id,configuredRules.tieParticipants(definition,t.id,rows,[]),rows);
    const positions=[...homeFirst].reverse().map(club=>rows.findIndex(row=>row.club.clubId===club.clubId)+1);
    return tie(legacyTieId(t.id),...positions);
  });
  const finalConfig=phase.ties.find(t=>t.legs===1);
  if(!finalConfig){
    result.winnerId=result.ties[0].winnerId;
    return result;
  }
  if(matchday>=32){
    const completed=result.ties.map(t=>({...t,id:phase.ties.find(config=>legacyTieId(config.id)===t.id).id}));
    const finalists=configuredRules.homeOrder(definition,finalConfig.id,configuredRules.tieParticipants(definition,finalConfig.id,rows,completed),rows).map(club=>club.clubId);
    const rng=random("final"),final=game(finalists[0],finalists[1],rng);
    resolve(final,rng);
    const winner=final.homeGoals!==final.awayGoals?(final.homeGoals>final.awayGoals?final.homeId:final.awayId):
      final.penalties.homeGoals>final.penalties.awayGoals?final.homeId:final.awayId;
    result.final=matchday>=33?{...final,winnerId:winner}:{homeId:final.homeId,awayId:final.awayId,homeGoals:null,awayGoals:null,afterExtraTime:false,penalties:null,winnerId:null};
    result.winnerId=result.final.winnerId;
  }
  return result;
}

/** #581 — protected Debug-only World History. Shares domestic standings fixture
 * results; does not create fictitious international cups or publish official data.
 * A current season is historical only at the final 33rd domestic sporting slot.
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
  seasons.push({seasonNumber:season,champions});
 }
 return {schemaVersion:1,providerId:'dev-world-history',status:seasons.length?'available':'empty',
  world:{seasonNumber:progress.season,phase:progress.season===0?'unstarted':'active'},
  provenance:{kind:'fictional',sourceRef:'dev-fictional-preview',approved:false},
  coverage:'domestic-only',seasons};
}

// Read-only club projection: reuse league/post-season engines and expose no future scores.
export function createPreviewClubSummary(division,clubId,progress){
 if(progress?.season===0)return null;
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
 if(!Number.isInteger(clubId)||!division.clubs.some(c=>c.clubId===clubId)||
   !Number.isInteger(progress?.season)||progress.season<0||progress.season>DEBUG_MAX_SEASON||
   !Number.isInteger(progress?.matchdays)||progress.matchdays<0||progress.matchdays>DEBUG_MAX_MATCHDAY)
  throw Error('Invalid DEV club History progress');
 const clubKey=division.countryId+'-'+clubId;
 const seasons=[];
 for(let season=1;season<=progress.season;season++){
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
   season,position:leagueDays===0?null:rank+1,points:leagueRow.pts,cupStatus:null,nextMatch:null,
   stats:Object.freeze(totals)});
  seasons.push(Object.freeze({season,ongoing:season===progress.season&&phaseProgress<DEBUG_MAX_MATCHDAY,
   memberships:Object.freeze([membership,...(manifest?previewClubCups(manifest,clubKey,season,season===progress.season?day:56):[])])}));
 }
 return Object.freeze({schemaVersion:1,source:'dev',clubKey,
  provenance:Object.freeze({kind:'fictional',sourceRef:'dev-fictional-preview',approved:false}),
  currentSeason:progress.season,matchdays:progress.matchdays,
  coverage:seasons.some(s=>s.memberships.some(m=>m.stats.played>0))?'complete':'empty',
  seasons:Object.freeze(seasons)});
}

// Club-only read of the same protected deterministic schedule. Never published.
export function createPreviewClubFixtures(division,clubId,progress,season,day){
 assertDivision(division);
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
  return {id:'dev:'+season+':'+division.id+':'+g.round+':'+g.homeId+':'+g.awayId,competitionId:division.id,
   season,day:sportingDay,round:g.round,phaseId:g.phaseId,tieId:g.tieId??null,leg:g.leg??null,
   opponentId:division.countryId+'-'+(home?g.awayId:g.homeId),venue:home?'home':'away',
   goalsFor:played?(home?g.homeGoals:g.awayGoals):null,goalsAgainst:played?(home?g.awayGoals:g.homeGoals):null,
   resolution:!played?null:g.penalties?'penalties':g.afterExtraTime?'extra-time':'regulation',
   penalties:played&&g.penalties?{for:home?g.penalties.homeGoals:g.penalties.awayGoals,against:home?g.penalties.awayGoals:g.penalties.homeGoals}:null};
 }).sort((a,b)=>a.day-b.day||a.id.localeCompare(b.id,'en'));
 return {...base,rows,coverage:'partial',unavailable:['int-1','int-2']};
}

/**
 * Fictional international fixtures for Debug only. The canonical cup rules
 * supply the calendar, league cutoffs and knockout links. The draw and scores
 * are deterministic test data independent of the authoritative cup draws.
 */
export function createPreviewInternationalCup(definition, entrants, season, throughDay) {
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
 const play=(marker,home,away,phase,detail)=>{
  const day=days.get(marker);
  const score=randomSource('DEV-COEF-MATCH:'+definition.id+':'+season+':'+day+':'+home+':'+away);
  const played=day<=throughDay;
  const fixture={day,marker,home,away,phase,homeGoals:played?Math.floor(score()*4):null,awayGoals:played?Math.floor(score()*4):null,...detail};
  schedule.push(fixture);
  if(played)fixtures.push(fixture);
  return fixture;
 };
 const credit=({home,away,homeGoals,awayGoals})=>{
  ranks.get(home).matchUnits+=homeGoals>awayGoals?2:homeGoals===awayGoals?1:0;
  ranks.get(away).matchUnits+=awayGoals>homeGoals?2:homeGoals===awayGoals?1:0;
 };
 for(const [round,marker] of league.calendarEvents.entries()){
  // Three odd offsets between country blocks give three home and three away games against six
  // distinct opponents. Alternate parity splits each offset into two rounds.
  const offset=2*Math.floor(round/2)+3;
  for(let i=round%2;i<ordered.length;i+=2){
   const fixture=play(marker,ordered[i],ordered[(i+offset)%ordered.length],'league',{round:round+1});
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
    let balance=0,winnerId=null;
    const legs=[];
    for(const [leg, marker] of phase.calendarEvents.entries()){
     const [home,away]=tie.legs===2&&leg===0?[clubs[1],clubs[0]]:clubs;
     const fixture=play(marker,home,away,phase.id,{round:phase.id+':'+(leg+1),tieId:tie.id,leg:leg+1,neutral:tie.homePolicy==='neutral'});
     legs.push(fixture.homeGoals===null?null:fixture);
     if(fixture.homeGoals===null)continue;
     balance+=(fixture.homeGoals-fixture.awayGoals)*(home===clubs[0]?1:-1);
     if(leg===tie.legs-1){
      const shootout=randomSource('DEV-COEF-SHOOTOUT:'+definition.id+':'+season+':'+tie.id);
      const winner=balance===0?clubs[Math.floor(shootout()*2)]:clubs[balance>0?0:1];
      if(balance===0)fixture.shootoutWinner=winner;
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

function previewCupEntrants(manifest, season, index){
 return manifest.divisions.filter(division=>division.tier===1).flatMap(division=>{
  const qualified=season===1?division.clubs:createPreviewStandings(division,rounds,season-1).rows.map(row=>row.club);
  return qualified.slice(index*3,index*3+3);
 });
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
  afterExtraTime:!!g.shootoutWinner,
  penalties:g.shootoutWinner?{homeId:g.home,awayId:g.away,
   homeGoals:g.shootoutWinner===g.home?5:4,awayGoals:g.shootoutWinner===g.away?5:4}:null,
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
  statistics:{standings,overview:{matchesPlayed,totalGoals,goalsPerMatch:matchesPlayed?totalGoals/matchesPlayed:0},teams:[],players:[]},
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
