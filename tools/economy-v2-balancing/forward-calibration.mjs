// Economy V2 — Phase A forward calibration engine (option A).
//
// Deterministic neutral forward simulation over the certified S0 population,
// implementing calibration rules R1-R5 WITHOUT the C1 market-management policy
// (whose O(players^2) per-review cost makes a full forward C1 sim infeasible) and
// WITHOUT the certified match adapter (A3 deferred). It reuses ONLY the certified
// pure functions of the frozen standalone (progression XP, reward pools, salary,
// wage consolidation); it does not drive the stateful season-close machine, which
// requires a full fixture/result inventory that neutral Sporting (R2) does not
// produce. Placements are derived from club best-XI suitability (owner choice A).
//
// This engine computes economic trajectories for calibration study only. It does
// not modify C1, does not certify anything, and performs no I/O, push or campaign.
//
// Documented modelling defaults (owner-approved option A; flagged for review):
//  - R2 initialSuitability reference is the player's fixed genesis age-16 value
//    (p.initialSuitability), held constant across the career, matching genesis.
//  - R3 retirement_age drawn per-player from the repo hazard curve, CONDITIONED on
//    survival to the player's current age (no S0 player is born already retired).
//  - Neutral league points schedule = 17 - rank (linear by suitability rank).
//    Affects intra-league distribution only; pool totals are fixed.
//  - Cup qualification/distribution by suitability rank (distribution only; the
//    sovereign/federation pools are fixed totals).
//  - Rollover v1: cash += issuance - wages - academyCosts; a negative balance
//    becomes debt (no interest). To be refined to the certified C.coverage model.

import {pathToFileURL} from 'node:url';
const ROOT=new URL('../../',import.meta.url);
const S=p=>import(new URL('tools/economy-v2-standalone/'+p,ROOT).href);
const B=p=>import(new URL('backend/src/'+p,ROOT).href);

await S('config.js');await S('core.js');
const C=globalThis.ECOV2;
const CFG=JSON.parse(globalThis.ECOV2_CONFIG_JSON);
const ECON=CFG.economy;
const {calculatePositionSuitability,ATTRIBUTES}=await B('players-generator-core.mjs');
const {createNumericalProgressionRuleset}=await B('domain/progression/numerical-rules.ts');
const {applyAttributeXP}=await B('domain/progression/attribute-xp.ts');
const {planSportingExperience}=await S('neutral-maturation-adapter.ts');
const {planDailyProgressionAllocations}=await S('daily-adapter.ts');
const {syntheticDraw,initializeSynthetic,generateAcademyCandidate}=await S('canonical-adapters.mjs');
const {seasonalFactor}=await S('genesis.mjs');

const HAZARD=Object.freeze({33:.02,34:.05,35:.12,36:.25,37:.45,38:.7,39:.9,40:1});
const RULES=createNumericalProgressionRuleset();
const suit=p=>calculatePositionSuitability(p.attributes,p.primaryRole,'70-30');
const career=p=>({playerId:p.numericId,careerStatus:'active',age:p.age,primaryPosition:p.primaryRole,secondaryPositions:p.secondaryRoles,developmentAptitude:p.developmentAptitude,attributes:p.attributes});

// ---- R3: per-player retirement age, conditioned on survival to current age ----
export async function drawRetirementAge(seed,numericId,currentAge){
 const u=await C.uniform(seed,'retirement-age',[numericId],0);
 const start=Math.max(33,currentAge);
 let surv=1,cum=0;
 for(let a=start;a<=40;a++){
  const p=HAZARD[a];cum+=surv*p;if(u<cum)return a;surv*=1-p;
 }
 return 40;
}

// ---- R2: one neutral season of progression applied to a single player ----
// Mutates player.attributes and player.privateProgression in place.
async function progressOneSeason(p,draw){
 let attrs=p.attributes, xp=p.privateProgression;
 const initial=p.initialSuitability;
 const work=career(p);
 for(let day=1;day<=55;day++){
  work.attributes=attrs;
  const plan=planDailyProgressionAllocations(work,initial,day,{kind:'eligible',program:'General Training',individual:{mode:'Position',position:p.primaryRole}});
  const amounts=Object.fromEntries(ATTRIBUTES.map(a=>[a,plan.components.reduce((t,c)=>t+c.allocated[a],0)]));
  let r=await applyAttributeXP(attrs,xp,amounts,RULES,draw);attrs=r.attributes;xp=r.state;
  if(Math.floor(day*25/55)>Math.floor((day-1)*25/55)){
   work.attributes=attrs;
   const own=calculatePositionSuitability(attrs,p.primaryRole,'70-30');
   const pm=planSportingExperience(work,initial,{kind:'played',position:p.primaryRole,minutes:88,opponentStartingXISuitability:own,rating:{kind:'rated',value:6}});
   r=await applyAttributeXP(attrs,xp,pm.allocated,RULES,draw);attrs=r.attributes;xp=r.state;
  }
 }
 p.attributes=attrs;p.privateProgression=xp;
}

// ---- club strength = sum of best-XI suitability (owner choice A) ----
function clubStrength(roster){
 return roster.map(suit).sort((a,b)=>b-a).slice(0,11).reduce((a,b)=>a+b,0);
}

// ---- economy: issuance distribution by suitability ranking ----
function domesticIssuance(clubs,rostersByClub){
 const leagues=new Map();
 for(const c of clubs){const k=c.country+'-'+c.division;if(!leagues.has(k))leagues.set(k,[]);leagues.get(k).push(c);}
 const issue=new Map();
 const add=(id,amt)=>issue.set(id,(issue.get(id)||0n)+amt);
 for(const [,members] of leagues){
  const division=members[0].division;
  const ranked=[...members].map(c=>({id:c.id,strength:clubStrength(rostersByClub.get(c.id)||[])})).sort((a,b)=>b.strength-a.strength);
  const rows=ranked.map((c,i)=>({id:c.id,rank:i+1,points:BigInt(17-(i+1))}));
  const r=C.domesticRewards(division,rows);
  for(const x of r.participation)add(x.id,x.amount);
  for(const x of r.points.alloc)add(x.id,x.amount);
  for(const x of r.placement.alloc)add(x.id,x.amount);
 }
 return issue;
}
// Cups: fixed pools, distributed by suitability rank across a qualified set.
// Qualification default: top-ranked active clubs by strength, 24 into sovereign
// (int-1) and the next 24 into federation (int-2). Distribution only; totals fixed.
function cupIssuance(clubs,rostersByClub){
 const ranked=[...clubs].map(c=>({id:c.id,strength:clubStrength(rostersByClub.get(c.id)||[])})).sort((a,b)=>b.strength-a.strength);
 const issue=new Map();const add=(id,amt)=>issue.set(id,(issue.get(id)||0n)+amt);
 const bandOf=i=>i<1?0:i<2?1:i<4?2:i<8?3:i<12?4:5; // cup threshold capacities [1,2,4,8,12,24]
 for(const [cup,pool] of [['int-1',ranked.slice(0,24)],['int-2',ranked.slice(24,48)]]){
  const rows=pool.map((c,i)=>({id:c.id,rank:i+1,band:bandOf(i)}));
  if(rows.length===0)continue;
  const alloc=C.cupRewards(cup,rows).alloc;
  for(const x of alloc)add(x.id,x.amount);
 }
 return issue;
}

// ---- R4: academy intake to refill rosters, gated by club finances ----
async function academyIntake(state,club,roster,target,seed){
 const status=club.status;// 0..4
 const cost=BigInt(ECON.academyCosts[status]);
 const bound=ECON.tierBounds[status];// [lo,hi] age-16 generation target
 const added=[];let introductions=0;
 while(roster.length+added.length<target&&roster.length+added.length<ECON.physicalCap){
  const free=introductions===0; // one free introduction per season
  if(!free){
   // paid introduction gate: club must afford intro cost plus the new wage.
   if(club.cash<cost)break;
  }
  const targetQ=bound[0]+Math.floor((bound[1]-bound[0])/2); // mid-tier target
  const idSeed=state.nextNumericId;
  const seedText=hashText(seed,'academy',[club.id,state.season,idSeed]);
  const raw=generateAcademyCandidate(club.id,targetQ,await seedText);
  const numericId=state.nextNumericId++;
  const p=newPlayerFromCanonical(raw,club,numericId);
  p.privateProgression=await initializeSynthetic(p,{originGeneration:'academy:'+state.season,playerId:numericId},seed);
  const factor=await seasonalFactor(seed,p.id,state.season);
  p.salaryFactor=factor;
  p.contract={annual:C.salaryRequest({suitability:String(suit(p).toFixed(3)),factor:String(factor),term:3,kind:'academy'}),term:3,startSeason:state.season};
  if(!free)club.cash-=cost; // intro cost sink
  added.push(p);introductions++;
 }
 return added;
}
async function hashText(seed,domain,keys){
 const b=await C.streamDigest(seed,domain,keys,0);
 return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
}
function newPlayerFromCanonical(raw,club,numericId){
 return {
  numericId,id:'academy:'+club.id+':'+numericId,age:16,
  primaryRole:raw.primary_position,secondaryRoles:raw.secondary_positions,
  attributes:raw.attributes,developmentAptitude:raw.development_aptitude,
  nationality:raw.nationality,secondaryNationality:raw.secondary_nationality??null,
  initialSuitability:calculatePositionSuitability(raw.attributes,raw.primary_position,'70-30'),
  owner:club.id,sportingClub:club.id,originTier:club.status+1,active:true,
  contract:null,privateProgression:null,retirementAge:null,
 };
}

// ---- top-level: run N seasons over a loaded S0 state, return per-season metrics ----
export async function runForward(state0,seasons,{onSeason}={}){
 const seed=Number(state0.seed);
 // working copy
 const state={seed,season:1,clubs:state0.clubs.map(c=>({...c,cash:BigInt(c.cash),debt:BigInt(c.debt)})).filter(c=>c.active),
  players:state0.players.filter(p=>p.active).map(p=>({...p,attributes:{...p.attributes},privateProgression:structuredClone(p.privateProgression)})),
  nextNumericId:Math.max(...state0.players.map(p=>p.numericId))+1};
 // assign retirement ages conditioned on current age
 for(const p of state.players)p.retirementAge=await drawRetirementAge(seed,p.numericId,p.age);
 // per-club steady-state roster target = S0 active roster size
 const target=new Map();
 for(const p of state.players){target.set(p.sportingClub,(target.get(p.sportingClub)||0)+1);}
 const metrics=[];
 const pdraw=syntheticDraw(seed,'forward-progression');
 for(let season=1;season<=seasons;season++){
  state.season=season;
  // 1) progression (R2) for all active players
  for(const p of state.players)await progressOneSeason(p,pdraw);
  // 2) aging + R3 retirement
  let retirements=0;const survivors=[];
  for(const p of state.players){p.age+=1;if(p.age>=p.retirementAge){retirements++;}else survivors.push(p);}
  state.players=survivors;
  // 3) R4 academy intake per club
  const rosters=new Map();for(const p of state.players){if(!rosters.has(p.sportingClub))rosters.set(p.sportingClub,[]);rosters.get(p.sportingClub).push(p);}
  let intake=0;
  for(const club of state.clubs){
   const roster=rosters.get(club.id)||[];
   const added=await academyIntake(state,club,roster,target.get(club.id)||roster.length,seed);
   for(const np of added){state.players.push(np);roster.push(np);}
   rosters.set(club.id,roster);
   intake+=added.length;
  }
  // 4) wages recompute (R2 growth feeds salary)
  let wageSink=0n;
  for(const p of state.players){
   if(!p.contract)continue;
   const factor=p.salaryFactor??await seasonalFactor(seed,p.id,season);p.salaryFactor=factor;
   const annual=C.salaryRequest({suitability:String(suit(p).toFixed(3)),factor:String(factor),term:p.contract.term??3,kind:'renewal',previous:BigInt(p.contract.annual??0)});
   p.contract.annual=annual;wageSink+=annual;
  }
  // 5) economy: issuance (domestic + cups), distributed by suitability ranking
  const dom=domesticIssuance(state.clubs,rosters);
  const cup=cupIssuance(state.clubs,rosters);
  let issuance=0n;
  for(const club of state.clubs){
   const got=(dom.get(club.id)||0n)+(cup.get(club.id)||0n);
   issuance+=got;club.cash+=got;
  }
  // 6) sinks + rollover v1
  // wage sink is charged per club by its roster's annual salaries
  const wageByClub=new Map();
  for(const p of state.players){if(!p.contract)continue;wageByClub.set(p.sportingClub,(wageByClub.get(p.sportingClub)||0n)+BigInt(p.contract.annual));}
  for(const club of state.clubs){
   const w=wageByClub.get(club.id)||0n;club.cash-=w;
   if(club.cash<0n){club.debt+=-club.cash;club.cash=0n;}
  }
  // 7) metrics
  const suits=state.players.map(suit);
  const cashes=state.clubs.map(c=>c.cash);
  metrics.push(seasonMetrics({season,players:state.players.length,retirements,intake,
   issuance,wageSink,meanSuit:suits.reduce((a,b)=>a+b,0)/suits.length,
   totalCash:state.clubs.reduce((a,c)=>a+c.cash,0n),totalDebt:state.clubs.reduce((a,c)=>a+c.debt,0n),
   giniCash:gini(cashes)}));
  if(onSeason)onSeason(metrics[metrics.length-1]);
 }
 return {metrics,state};
}

function seasonMetrics(m){return {...m,issuance:m.issuance.toString(),wageSink:m.wageSink.toString(),totalCash:m.totalCash.toString(),totalDebt:m.totalDebt.toString(),meanSuit:+m.meanSuit.toFixed(3),giniCash:+m.giniCash.toFixed(4)};}
function gini(values){
 const v=values.map(Number).sort((a,b)=>a-b);const n=v.length;if(n===0)return 0;
 let cum=0;for(let i=0;i<n;i++)cum+=(2*(i+1)-n-1)*v[i];
 const sum=v.reduce((a,b)=>a+b,0);return sum===0?0:cum/(n*sum);
}
