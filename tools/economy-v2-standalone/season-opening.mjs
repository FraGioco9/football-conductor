import approval from '../../backend/catalogues/season-1.approval.json' with {type:'json'};
import {buildSeasonCalendarEvidence} from './calendar-adapter.ts';
import {buildTrustedSeasonSchedule} from './schedule-adapter.ts';
import {canonicalHash} from './source-hash.ts';
import {digest,openingSport,seasonalFactor} from './genesis.mjs';
import {clubUnits,compareRanked,domesticUnits,internationalUnits} from '../../backend/src/domain/qualification/coefficients.ts';

const scope='synthetic-CC-only';
const countries=['IT','ENG','ES','DE','FR','PT','NL','BR'];
const need=(valid,message)=>{if(!valid)throw Error(message);};
const hold=(reason,details)=>({status:'HOLD',reason,details});

export function projectMembership(close){
 need(close?.scope===scope&&close.domestic?.length===16&&close.cups?.length===2,'sealed season evidence');
 const tables=new Map(close.domestic.map(d=>[d.id,d.rows]));
 const ties=new Map(close.resolutions);
 need(tables.size===16&&ties.size===close.resolutions.length,'duplicate competition or tie evidence');
 const divisions=[],imbalances=[];
 const cups=new Map([['int-1',[]],['int-2',[]]]);
 const holders=new Map(close.cups.map(cup=>[cup.id,cup.titleholder]));
 need(holders.size===2&&[...cups.keys()].every(id=>holders.has(id)),'sealed cup finals');
 for(const cup of close.cups){
  const final=ties.get(cup.id+':final:final');
  need(final&&['DECIDED','DOUBLE_ELIMINATION','NO_ADVANCER'].includes(final.kind)&&
   final.winner===cup.titleholder,'sealed cup title outcome');
  const members=new Set(cup.rows.map(row=>row.id));
  const ranks=new Set(cup.rows.map(row=>row.rank));
  need(cup.rows.length===24&&members.size===24&&ranks.size===24&&cup.rows.every(row=>
   typeof row.id==='string'&&countries.includes(row.id.split('-')[0])&&
   Number.isInteger(row.rank)&&row.rank>=1&&row.rank<=24&&Number.isInteger(row.band)&&row.band>=0&&row.band<=5),
   'sealed cup member inventory');
  need(Array.isArray(final.opponents)&&final.opponents.every(id=>members.has(id)),'sealed cup finalist membership');
  const champions=cup.rows.filter(row=>row.band===0);
  need(final.kind==='DECIDED'?
   typeof final.winner==='string'&&final.opponents.length===2&&new Set(final.opponents).size===2&&
   final.opponents.includes(final.winner)&&champions.length===1&&champions[0].id===final.winner:
   final.winner===null&&champions.length===0&&
   final.opponents.length===(final.kind==='DOUBLE_ELIMINATION'?2:0)&&new Set(final.opponents).size===final.opponents.length,
   'sealed cup champion evidence');
 }
 for(const country of countries){
  const first=tables.get(country+'-1'),second=tables.get(country+'-2');
  need(first?.length===16&&second?.length===16,'sealed domestic tables');
  const rank=rows=>[...rows].sort((a,b)=>a.rank-b.rank).map((row,i)=>{
   need(row.rank===i+1&&row.id.startsWith(country+'-'),'domestic rank identity');return row.id;
  });
  const a=rank(first),b=rank(second);
  need(new Set([...a,...b]).size===32,'domestic overlap');
  const playout=ties.get(country+'-1:playout:playout');
  const playoff=ties.get(country+'-2:promotionPlayoffs:final');
  need(playout&&playoff&&['DECIDED','DOUBLE_ELIMINATION'].includes(playout.kind)&&
   ['DECIDED','BYE','DOUBLE_ELIMINATION','NO_ADVANCER'].includes(playoff.kind),'unresolved domestic outcomes');
  const playoutSides=a.slice(12,14);
  need(playout.opponents.length===2&&playoutSides.every(id=>playout.opponents.includes(id)),'playout pairing');
  need(playout.kind==='DOUBLE_ELIMINATION'?playout.winner===null:playoutSides.includes(playout.winner),'playout winner');
  const playoffSides=b.slice(2,6);
  const expectedOpponents=playoff.kind==='NO_ADVANCER'?0:playoff.kind==='BYE'?1:2;
  need(playoff.opponents.length===expectedOpponents&&new Set(playoff.opponents).size===expectedOpponents&&
   playoff.opponents.every(id=>playoffSides.includes(id)),'promotion playoff pairing');
  need(playoff.kind==='DECIDED'||playoff.kind==='BYE'?
   playoff.opponents.includes(playoff.winner):playoff.winner===null,'promotion playoff winner');
  const down=new Set([...a.slice(14),...playoutSides.filter(id=>id!==playout.winner)]);
  const up=new Set([...b.slice(0,2),...(playoff.winner?[playoff.winner]:[])]);
  const top=[...a.filter(id=>!down.has(id)),...up];
  const secondTier=[...b.filter(id=>!up.has(id)),...down];
  if(top.length!==16||secondTier.length!==16)imbalances.push({country,D1:top.length-16,D2:secondTier.length-16});
  divisions.push({competitionId:country+'-1',clubIds:top},{competitionId:country+'-2',clubIds:secondTier});
  cups.get('int-1').push(...a.slice(0,3));
  cups.get('int-2').push(...a.slice(3,6));
 }
 if(imbalances.length)return hold('domestic vacancies or excess under D01E',imbalances);
 const eligible=new Set(divisions.flatMap(d=>d.clubIds)), titleholders=[...holders.values()].filter(id=>id!==null);
 need(new Set(titleholders).size===titleholders.length,'duplicate titleholder');
 const protectedIds=new Set(titleholders.filter(id=>eligible.has(id)));
 const moves=[];
 const placement=titleholders.length===1
  ?new Map([['int-1',titleholders[0]],['int-2',null]])
  :holders;
 for(const [id,target] of cups){
  const holder=placement.get(id);
  if(holder===null||!eligible.has(holder)||target.includes(holder))continue;
  const otherId=id==='int-1'?'int-2':'int-1',other=cups.get(otherId);
  const displaced=target.filter(club=>club.split('-')[0]===holder.split('-')[0]&&!protectedIds.has(club)).at(-1);
  if(!displaced)return hold('holder quota conflict',{id,holder});
  const old=other.indexOf(holder);
  target[target.indexOf(displaced)]=holder;
  if(old>=0)other[old]=displaced;
  moves.push({competitionId:id,holder,displaced,source:old>=0?otherId:null});
 }
 need(new Set([...cups.values()].flat()).size===48&&[...cups.values()].every(group=>
  group.length===24&&countries.every(country=>group.filter(id=>id.startsWith(country+'-')).length===3)),'cup quotas');
 return {status:'PROJECTED',season:close.season+1,moves,bindings:[...divisions,...[...cups].map(([competitionId,clubIds])=>({competitionId,clubIds}))]};
}

function verifyClosingMembership(state,close){
 need(close.season===state.season,'closing season identity');
 const active=new Map(state.clubs.filter(c=>c.active).map(c=>[c.id,c]));
 const domestic=close.domestic.flatMap(table=>table.rows.map(row=>({id:row.id,table:table.id})));
 need(active.size===256&&domestic.length===256&&new Set(domestic.map(row=>row.id)).size===256&&
  domestic.every(row=>{const c=active.get(row.id);return c&&row.table===c.country+'-'+c.division;}),
  'closing domestic membership authority');
 const international=close.cups.flatMap(cup=>cup.rows.map(row=>row.id));
 need(international.length===48&&new Set(international).size===48&&international.every(id=>active.has(id))&&
  close.cups.every(cup=>countries.every(country=>cup.rows.filter(row=>active.get(row.id).country===country).length===3)),
  'closing international membership authority');
 // The ordinary runtime has the league schedule. Compare the sealed cup
 // inventory to that source too, not merely to a country quota. Isolated
 // closing fixtures without a league schedule remain limited fixture evidence.
 const league=state.fixtures.filter(f=>f.season===state.season&&f.competitionId.startsWith('int-')&&/^I0[1-6]$/.test(f.marker));
 if(league.length)for(const cup of close.cups){
  const games=league.filter(f=>f.competitionId===cup.id),members=new Set(games.flatMap(f=>[f.home,f.away]));
  need(games.length===72&&new Set(games.map(f=>f.id)).size===72&&members.size===24&&cup.rows.every(row=>members.has(row.id)),
   'closing international schedule membership');
 }
}

// Re-derive the exact initial-league fixtures and marker coverage for the
// admitted season. The prior G1 projection owns later-season participants.
export async function verifyLeagueInventory(state){
 const C=globalThis.ECOV2,E=globalThis.ECOV2_EXT;
 let expected;
 if(state.season===1)expected=await openingSport(state.seed);
 else{
  const authority=state.leagueAuthority;
  need(authority?.season===state.season&&authority.source===state.lastSeasonClose?.openingDigest&&
   authority.rulesHash===approval.manifest.rulesHash,'opening league authority');
  const bindings=authority.bindings.map(binding=>{
   const rule=approval.manifest.bindings.find(row=>row.competitionId===binding.competitionId);
   need(rule,'league binding rule');return {...binding,rulesVersion:rule.rulesVersion};
  });
  const participantsHash=await canonicalHash([...bindings].sort((a,b)=>a.competitionId<b.competitionId?-1:1)
   .map(row=>({competitionId:row.competitionId,clubIds:[...row.clubIds].sort()})));
  need(participantsHash===authority.participantsHash,'league participants hash');
  const seed=Array.from(await C.streamDigest(state.seed,'sport-fixtures',[state.season],0),b=>b.toString(16).padStart(2,'0')).join('');
  const schedule=await buildTrustedSeasonSchedule({bindings,participantsHash,rulesHash:authority.rulesHash},seed,state.season);
  const calendar=await buildSeasonCalendarEvidence(state.season);
  need(schedule.calendarHash===authority.calendarHash&&calendar.calendarHash===authority.calendarHash,'league calendar authority');
  expected={fixtures:schedule.fixtures.map(f=>({id:f.id,scope,season:state.season,day:f.day,competitionId:f.competitionId,marker:f.marker,round:f.round,home:f.homeClubId,away:f.awayClubId,mode:'regulation',neutral:false})),
   coverageByDay:JSON.parse(calendar.calendarJson).days.map(day=>({day:day.day,complete:day.events.every(e=>/^(?:N(?:0[1-9]|[12][0-9]|30)|I0[1-6])$/.test(e.marker)),markers:day.events.map(e=>e.marker)}))};
 }
 const actual=state.fixtures.filter(f=>f.season===state.season&&f.mode==='regulation');
 const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
 need(E.serialize([...actual].sort(byId))===E.serialize([...expected.fixtures].sort(byId))&&
  E.serialize(state.coverageByDay)===E.serialize(expected.coverageByDay),'authoritative league fixture inventory');
 return expected;
}

export async function prepareNextSeason(state,close){
 verifyClosingMembership(state,close);
 const membership=projectMembership(close);
 if(membership.status==='HOLD'){
  const deficits=Array.isArray(membership.details)?membership.details.filter(row=>row.D2<0):[];
  if(!deficits.length)return membership;
  const ranks=openingRanks(state,close),clubs=new Map(state.clubs.map(c=>[c.id,c]));
  const review=deficits.map(row=>({country:row.country,vacancies:-row.D2,division:2,
   candidates:ranks.filter(rank=>clubs.get(rank.id)?.country===row.country&&!clubs.get(rank.id).active)
    .map(rank=>({id:rank.id,rank:rank.rank}))}));
  return {...membership,reactivationReview:{scope,season:close.season+1,source:close.digest,review,
   status:'SPORTING_APPROVAL_REQUIRED'}};
 }
 const {season}=membership;
 const bindings=membership.bindings.map(binding=>{
  const original=approval.manifest.bindings.find(row=>row.competitionId===binding.competitionId);
  need(original,'canonical competition rules');
  return {...binding,rulesVersion:original.rulesVersion};
 });
 const participantsHash=await canonicalHash([...bindings].sort((a,b)=>a.competitionId<b.competitionId?-1:1)
  .map(row=>({competitionId:row.competitionId,clubIds:[...row.clubIds].sort()})));
 const bytes=await globalThis.ECOV2.streamDigest(state.seed,'sport-fixtures',[season],0);
 const seed=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 const schedule=await buildTrustedSeasonSchedule({bindings,participantsHash,rulesHash:approval.manifest.rulesHash},seed,season);
 const calendar=await buildSeasonCalendarEvidence(season);
 need(schedule.calendarHash===calendar.calendarHash,'opening calendar identity');
 const coverageByDay=JSON.parse(calendar.calendarJson).days.map(day=>({day:day.day,
  complete:day.events.every(e=>/^(?:N(?:0[1-9]|[12][0-9]|30)|I0[1-6])$/.test(e.marker)),
  markers:day.events.map(e=>e.marker),
 }));
 const hazardByAge=[2,5,12,25,45,70,90,100];
 const tenure=await Promise.all(state.players.filter(p=>p.active).map(async p=>{
  const age=p.age+1;
  need(Number.isSafeInteger(age)&&age>=17,'opening career age');
  const hazard=age<33?0:hazardByAge[Math.min(age,40)-33];
  const retires=hazard===100||(hazard>0&&
   await globalThis.ECOV2.bounded(state.seed,'career-retirement',[p.id,season],0,100)<hazard);
  const expires=p.contract!==null&&p.contract.endSeason<season;
  const renewal=expires&&p.deferredRenewal?.startSeason===season?p.deferredRenewal:null;
  return {id:p.id,age,retires,salaryFactor:retires?null:await seasonalFactor(state.seed,p.id,season),
   contract:expires?renewal:p.contract,owner:expires&&!renewal?null:p.owner,
   loanEnding:p.loan!==null&&p.loan.endSeason<season,exercisedOption:p.loan?.option?.exercised===true};
 }));
 const participation=bindings.filter(binding=>!binding.competitionId.startsWith('int-')).flatMap(binding=>
  binding.clubIds.map(club=>({club,amount:globalThis.ECOV2.participation(Number(binding.competitionId.at(-1)))})));
 const body={scope,season,source:close.digest,membership,participantsHash,calendarHash:calendar.calendarHash,
  schedule,coverageByDay,participation,tenure,status:'PROJECTED',activation:'REQUIRES_OPEN_SEASON'};
 return {...body,digest:await digest(body)};
}

export function openingRanks(state,close){
 const domestic=new Map(),international=new Map();
 for(const table of close.domestic)for(const row of table.rows){
  need(!domestic.has(row.id),'duplicate domestic coefficient');
  domestic.set(row.id,domesticUnits(Number(table.id.at(-1)),row.rank));
 }
 const fixtures=new Map(state.fixtures.filter(f=>f.season===state.season).map(f=>[f.id,f]));
 const internationalScores=new Map();
 for(const result of state.results){
  const fixture=fixtures.get(result.fixtureId);
  if(!fixture?.competitionId.startsWith('int-'))continue;
  if(result.kind==='double-forfeit')continue;
  need(['home-forfeit','away-forfeit'].includes(result.kind)&&[fixture.home,fixture.away].includes(result.winner),'coefficient result authority');
  internationalScores.set(result.winner,(internationalScores.get(result.winner)??0)+1);
 }
 for(const cup of close.cups)for(const row of cup.rows){
  need(!international.has(row.id),'duplicate cup coefficient');
  international.set(row.id,internationalUnits(cup.id,internationalScores.get(row.id)??0,0,5-row.band,row.rank<=4));
 }
 const windowLength=Math.min(state.season,5),zero={numerator:0n,denominator:1n};
 const rows=state.clubs.map(c=>{
  const current=domestic.has(c.id)||international.has(c.id)?clubUnits(domestic.get(c.id)??0,international.get(c.id)??0):null;
  const evidence=[current,...(c.coefficientHistory??[])].slice(0,5);
  need(evidence.length===windowLength,'economic coefficient history incomplete');
  const bootstrap=(Number(c.id.split('-')[1])-1)*8+countries.indexOf(c.country);
  return {id:c.id,evidence,bootstrap,seasons:evidence.map(row=>row??zero),participated:evidence.some(row=>row!==null)};
 });
 rows.sort((a,b)=>a.participated===b.participated?(a.participated?compareRanked(a,b):a.bootstrap-b.bootstrap):a.participated?-1:1);
 return rows.map(({id,evidence},i)=>({id,evidence,rank:i+1,status:i<16?0:i<48?1:i<112?2:i<208?3:4}));
}
