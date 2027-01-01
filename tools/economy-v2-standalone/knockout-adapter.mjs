import divisions from '../../data/divisions.json' with {type:'json'};
import cups from '../../data/international-competitions.json' with {type:'json'};
import calendarModel from '../../assets/world-calendar-model.js';
import {buildSeasonCalendarEvidence} from './calendar-adapter.ts';
import {rankLeagueTable} from './standings-adapter.ts';

const scope='synthetic-CC-only';
const need=(valid,message)=>{if(!valid)throw Error(message);};

export function leagueForfeitScore(fixture,receipt){
 need(receipt?.fixtureId===fixture.id&&receipt.scope===scope&&receipt.official===false&&
  typeof receipt.fixtureDigest==='string'&&Array.isArray(receipt.score)&&receipt.score.length===2,
  'league receipt authority');
 const [homeGoals,awayGoals]=receipt.score;
 const doubleForfeit=receipt.kind==='double-forfeit';
 const valid=doubleForfeit?homeGoals===0&&awayGoals===0&&receipt.winner===null:
  receipt.kind==='away-forfeit'?homeGoals===3&&awayGoals===0&&receipt.winner===fixture.home:
  receipt.kind==='home-forfeit'&&homeGoals===0&&awayGoals===3&&receipt.winner===fixture.away;
 need(valid&&receipt.advance===null&&receipt.doubleElimination===false,'league forfeit evidence');
 return {homeGoals,awayGoals,doubleForfeit};
}

export async function planKnockoutCalendar(season){
 const {calendarJson,calendarHash}=await buildSeasonCalendarEvidence(season);
 const days=JSON.parse(calendarJson).days;
 const events=new Map();
 for(const day of days)for(const event of day.events){
  need(!events.has(event.marker),'duplicate calendar marker');
  events.set(event.marker,{...event,day:day.day});
 }
 const ties=[];
 const domestic=divisions.map(division=>({...division,rules:{...division.rules,
  phases:division.rules.phases.map(phase=>({...phase,calendarEvents:calendarModel.domesticPhaseMarkers(division.id,phase.id)})),
 }}));
 const definitions=[...domestic,...cups];
 for(const competition of definitions){
  const keys=new Map();
  for(const phase of competition.rules.phases){
   if(phase.type!=='knockout')continue;
   for(const tie of phase.ties){
    need(!keys.has(tie.id)&&[1,2].includes(tie.legs)&&tie.participants.length===2,'invalid tie rule');
    need(['higherOriginalTableRank','neutral'].includes(tie.homePolicy)&&
     (tie.homePolicy!=='neutral'||tie.legs===1),'invalid home policy');
    const markers=phase.calendarEvents.length>tie.legs&&tie.participants.some(p=>p.tieId)
     ?phase.calendarEvents.slice(-tie.legs):phase.calendarEvents.slice(0,tie.legs);
    const slots=markers.map((marker,i)=>{
     const event=events.get(marker);
     need(event?.competitionIds.includes(competition.id)&&event.phase!=='league','marker authority');
     return {marker,day:event.day,leg:i+1,round:event.round??13};
    });
    need(slots.length===tie.legs&&slots.every((slot,i)=>i===0||slots[i-1].day<slot.day),'tie dates');
    const participants=tie.participants.map(slot=>{
     if(slot.tieId){
      const previous=keys.get(slot.tieId);
      need(previous&&previous.slots.at(-1).day<slots[0].day,'unresolved or cyclic feeder');
      return {tieKey:previous.key};
     }
     const limit=competition.id.startsWith('int-')?24:16;
     need(slot.phaseId==='league'&&Number.isInteger(slot.rank)&&slot.rank>=1&&slot.rank<=limit,'league seed');
     return {rank:slot.rank};
    });
    const row={key:competition.id+':'+phase.id+':'+tie.id,competitionId:competition.id,
     phaseId:phase.id,tieId:tie.id,homePolicy:tie.homePolicy,resolution:tie.resolution,slots,participants};
    keys.set(tie.id,row);
    ties.push(row);
   }
  }
 }
 need(ties.length===54&&ties.reduce((n,tie)=>n+tie.slots.length,0)===98,'canonical knockout coverage');
 return {scope,season,calendarHash,ties};
}

export function knockoutFixture(plan,tie,ranked,clubs,leg,firstReceipt){
 const slot=tie.slots[leg-1];
 need(slot&&clubs.length===2&&new Set(clubs).size===2,'fixture opponents');
 const ranks=clubs.map(id=>ranked.find(row=>row.clubId===id)?.rank);
 need(ranks.every(Number.isInteger)&&ranks[0]!==ranks[1],'original ranks');
 const best=ranks[0]<ranks[1]?0:1;
 const homeIndex=tie.homePolicy==='neutral'?0:tie.slots.length===2&&leg===1?1-best:best;
 const home=clubs[homeIndex],away=clubs[1-homeIndex];
 const mode=tie.slots.length===1?'single-knockout':leg===1?'first-leg':'second-leg';
 const fixture={id:'season:'+plan.season+':'+tie.competitionId+':'+slot.marker+':'+home+':'+away,
  scope,season:plan.season,day:slot.day,marker:slot.marker,round:slot.round,
  competitionId:tie.competitionId,tieKey:tie.key,leg,home,away,mode,neutral:tie.homePolicy==='neutral'};
 if(mode==='second-leg'){
  const firstSlot=tie.slots[0];
  const firstId='season:'+plan.season+':'+tie.competitionId+':'+firstSlot.marker+':'+away+':'+home;
  need(firstReceipt?.fixtureId===firstId&&firstReceipt.kind!=='double-forfeit'&&
   Array.isArray(firstReceipt.score)&&firstReceipt.score.length===2&&
   firstReceipt.score.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100),'admissible first leg required');
  [fixture.firstLegHomeGoals,fixture.firstLegAwayGoals]=firstReceipt.score;
 }
 return fixture;
}

const finalBands=new Map([['playoffs',4],['quarterfinals',3],['semifinals',2],['final',1]]);
const leagueMarker=/^(?:N(?:0[1-9]|[12][0-9]|30)|I0[1-6])$/;
const byText=(a,b)=>a<b?-1:a>b?1:0;

export async function resolveKnockoutDay(plan,state,seed,throughDay=state.day){
 need(plan.scope===scope&&state.scope===scope&&plan.season===state.season,'bracket scope');
 const tables=new Map(),resolutions=new Map(),fixtures=[],resolvedFixtures=[],reached=new Map();
 const results=new Map(state.results.map(r=>[r.fixtureId,r]));
 need(results.size===state.results.length,'duplicate result');
 async function table(id){
  if(tables.has(id))return tables.get(id);
  const games=state.fixtures.filter(f=>f.season===state.season&&f.competitionId===id&&leagueMarker.test(f.marker));
  const members=[...new Set(games.flatMap(f=>[f.home,f.away]))].sort(byText);
  need(members.length===(id.startsWith('int-')?24:16),'league membership');
  const scores=new Map();
  for(const game of games)scores.set(game.id,leagueForfeitScore(game,results.get(game.id)));
  const ranked=await rankLeagueTable(id,members,games.map(f=>({...f,homeClubId:f.home,awayClubId:f.away})),scores,seed);
  tables.set(id,ranked);
  return ranked;
 }
 for(const tie of plan.ties){
  if(tie.slots[0].day>throughDay)continue;
  const ranked=await table(tie.competitionId);
  const opponents=tie.participants.map(p=>{
   if(p.rank!==undefined)return ranked[p.rank-1].clubId;
   const feeder=resolutions.get(p.tieKey);
   need(feeder?.kind&&feeder.kind!=='PENDING','feeder evidence incomplete');
   return feeder.winner;
  }).filter(id=>id!==null);
  need(new Set(opponents).size===opponents.length,'duplicate opponents');
  const band=finalBands.get(tie.phaseId);
  if(tie.competitionId.startsWith('int-')){
   need(band!==undefined,'unknown reward phase');
   if(!reached.has(tie.competitionId))reached.set(tie.competitionId,new Map(ranked.map(row=>[row.clubId,5])));
   for(const id of opponents)reached.get(tie.competitionId).set(id,band);
  }
  let outcome={kind:'PENDING',winner:null};
  if(opponents.length<2)outcome=opponents.length===1?{kind:'BYE',winner:opponents[0]}:{kind:'NO_ADVANCER',winner:null};
  else {
   let first;
   for(const slot of tie.slots){
    if(slot.day>throughDay)break;
    const fixture=knockoutFixture(plan,tie,ranked,opponents,slot.leg,first);
    if(slot.day===throughDay)fixtures.push(fixture);
    const receipt=results.get(fixture.id);
    if(!receipt){need(slot.day===throughDay,'missing earlier knockout receipt');break;}
    resolvedFixtures.push(fixture);
    need(receipt.scope===scope&&receipt.official===false&&typeof receipt.fixtureDigest==='string','knockout receipt authority');
    need(Array.isArray(receipt.score)&&receipt.score.length===2,'knockout receipt score');
    const deciding=slot.leg===tie.slots.length;
    const [home,away]=receipt.score;
    if(receipt.kind==='double-forfeit'){
     need(home===0&&away===0&&receipt.winner===null&&receipt.advance===null&&receipt.doubleElimination===true,'double elimination evidence');
     outcome={kind:'DOUBLE_ELIMINATION',winner:null};
     break;
    }
    need(receipt.kind==='home-forfeit'||receipt.kind==='away-forfeit','ordinary Sporting A3 remains deferred');
    const homeWins=receipt.kind==='away-forfeit';
    const winner=homeWins?fixture.home:fixture.away;
    const margin=first?Math.max(3,homeWins?first.score[0]-first.score[1]+1:first.score[1]-first.score[0]+1):3;
    need((homeWins?home===margin&&away===0:home===0&&away===margin)&&
     receipt.winner===winner&&receipt.advance===(deciding?winner:null),'unilateral knockout evidence');
    if(deciding)outcome={kind:'DECIDED',winner};
    else first=receipt;
   }
  }
  resolutions.set(tie.key,{...outcome,opponents});
 }
 const completed=plan.ties.every(tie=>resolutions.has(tie.key)&&resolutions.get(tie.key).kind!=='PENDING');
 if(completed&&[...reached.keys()].some(id=>resolutions.get(id+':final:final')?.kind==='BYE')){
  return {fixtures,resolvedFixtures,resolutions:[...resolutions],completed:false,cups:[],holdReason:'final bye title authority unresolved'};
 }
 const cups=[];
 if(completed)for(const [id,bands] of reached){
  const final=resolutions.get(id+':final:final');
  need(final,'cup final evidence missing');
  if(final.winner)bands.set(final.winner,0);
  cups.push({id,titleholder:final.winner,rows:tables.get(id).map(row=>({id:row.clubId,rank:row.rank,band:bands.get(row.clubId),leagueWins:row.won,leagueDraws:row.drawn}))});
 }
 return {fixtures,resolvedFixtures,resolutions:[...resolutions],completed,cups};
}
