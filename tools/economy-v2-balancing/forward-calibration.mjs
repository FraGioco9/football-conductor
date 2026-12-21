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
//  - Rollover v2 (certified primitives): each season's wage obligations are booked
//    as claims that raise club debt (as lifecycle addClaim does), then settled with
//    C.paymentPlan (old-by-due before current); unpaid remainder persists as debt
//    and is paid first next season. Academy paid introductions are gated by the
//    certified C.coverage guard (status must be COVERED, spend from currentSpendable
//    only), mirroring lifecycle guardIngress; one free introduction per season.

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
// Calibration BASELINE (owner decision): the D1 domestic pool is 500M per nation.
// It replaces the C1 480M pool as the reference for the forward campaign; there is
// no 480M comparison arm. Final parameter approval remains Phase C. The frozen C1
// config.js is NOT modified (it still anchors the S0 genesis oracles), so the pool
// is derived from it, preserving the 30/30/40 participation/points/placement shape:
// 500/480 = 25/24, so the 144/144/192M pools become 150/150/200M per nation.
const D1_POOL_BASELINE=500_000_000n, D1_POOL_C1=480_000_000n;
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

// ---- D1 baseline pool scaler with EXACT total preservation ----
// floor(amount*25/24) per row loses <1 CC each; the exact remainder (scaled pool
// total minus the sum of floors) is handed back deterministically by the
// largest-remainder (Hamilton) method — the rows rounded down most get +1 CC each,
// ties broken by id. The scaled per-stream pool total is exact (the certified
// 144M/144M/192M pools are multiples of 24), so the D1 nation total is exactly 500M
// with no truncation drift (the former per-row floor lost ~15 CC per nation).
export function scaleStreamD1(stream){
 const exact=stream.reduce((t,x)=>t+x.amount,0n)*D1_POOL_BASELINE/D1_POOL_C1;
 const out=stream.map(x=>({id:x.id,amount:x.amount*D1_POOL_BASELINE/D1_POOL_C1,rem:(x.amount*D1_POOL_BASELINE)%D1_POOL_C1}));
 let gap=exact-out.reduce((t,x)=>t+x.amount,0n);
 const order=[...out].sort((a,b)=>a.rem!==b.rem?(b.rem>a.rem?1:-1):(a.id<b.id?-1:a.id>b.id?1:0));
 for(let k=0;gap>0n&&k<order.length;k++){order[k].amount+=1n;gap-=1n;}
 return out;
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
  const streams=Number(division)===1
   ?[scaleStreamD1(r.participation),scaleStreamD1(r.points.alloc),scaleStreamD1(r.placement.alloc)] // D1 500M baseline (exact-total, derived from C1 480M)
   :[r.participation,r.points.alloc,r.placement.alloc];
  for(const s of streams)for(const x of s)add(x.id,x.amount);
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

// ---- certified financial-health guard (mirror of lifecycle coverage/guardIngress) ----
// O0 = current obligations (this coming season's roster wages), G0 = guaranteed
// participation; O1/G1 = next-season forecast (static market => same roster wages)
// plus the S+1 D2 stress input. Returns the C.coverage verdict for the club.
function clubCoverage(club,division,wageForecast){
 const G0=C.participation(division);
 const G1=C.participation(division)+C.participation(2); // + S+1 D2 stress (nextActive)
 const O0=wageForecast,O1=wageForecast;
 const prefixes=[
  {order:0,seasonOffset:0,obligation:O0,guaranteed:G0},
  {order:1,seasonOffset:1,obligation:O1,guaranteed:G1},
 ];
 return C.coverage({C:club.cash,H:club.held,O0,O1,G0,G1,debt:club.debt,prefixes});
}

// ---- R4: academy intake to refill rosters, gated by the certified coverage guard ----
// One free introduction per season (no intro cost); further paid introductions only
// while the club stays COVERED and can fund the intro cost from currentSpendable.
async function academyIntake(state,club,roster,target,seed){
 const status=club.status;// 0..4
 const cost=BigInt(ECON.academyCosts[status]);
 // Intra-band quality draw: the generated player is ALWAYS within the club's own
 // tier band, but NOT at a fixed midpoint. Lower values are more probable than
 // higher ones (e.g. tier 1 [82,85]: P=40/30/20/10%), replicating the certified
 // genesis/runtime 'academy-tier-target' triangular draw (runtime.mjs
 // academyPrepared): over [lo,hi], P(lo)=2/(n+1) .. P(hi)=1/(n(n+1)/2), n=hi-lo+1.
 // Drawn per candidate inside the loop (not a fixed centre).
 const [lo,hi]=ECON.tierBounds[status];const n=hi-lo+1;
 const added=[];let introductions=0;
 // running wage forecast for the coverage guard (existing roster + new intakes)
 let wageForecast=0n;for(const p of roster)if(p.contract)wageForecast+=BigInt(p.contract.annual);
 while(roster.length+added.length<target&&roster.length+added.length<ECON.physicalCap){
  const free=introductions===0;
  // build the candidate first (its wage enters the obligation)
  const numericId=state.nextNumericId++;
  // certified triangular intra-band target (mirror of runtime.mjs academyPrepared)
  const slot=club.id+':'+state.season+':'+(free?'free':String(introductions));
  let draw=await C.bounded(seed,'academy-tier-target',[slot],0,n*(n+1)/2),targetQ=lo;
  while(draw>=hi-targetQ+1){draw-=hi-targetQ+1;targetQ++;}
  const seedText=await hashText(seed,'academy',[club.id,state.season,numericId]);
  const raw=generateAcademyCandidate(club.id,targetQ,seedText);
  const p=newPlayerFromCanonical(raw,club,numericId);
  // R3 for intake: draw a retirement age (conditioned on the age-16 entry) so new
  // players are not retired next season by the age>=retirementAge check (null->0).
  p.retirementAge=await drawRetirementAge(seed,numericId,p.age);
  p.privateProgression=await initializeSynthetic(p,{originGeneration:'academy:'+state.season,playerId:numericId},seed);
  const factor=await seasonalFactor(seed,p.id,state.season);p.salaryFactor=factor;
  const annual=C.salaryRequest({suitability:String(suit(p).toFixed(3)),factor:String(factor),term:3,kind:'academy'});
  p.contract={annual,term:3,startSeason:state.season};
  const forecast=wageForecast+annual;
  if(free){
   // one free introduction is always allowed (R4), adds its wage obligation.
   wageForecast=forecast;added.push(p);introductions++;continue;
  }
  // paid introduction: must remain COVERED and fund the intro cost from spendable.
  const cv=clubCoverage(club,club.division,forecast);
  if(cv.status!=='COVERED'||cv.currentSpendable<cost){state.nextNumericId--;break;}
  club.cash-=cost; // intro cost sink
  wageForecast=forecast;added.push(p);introductions++;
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
 const state={seed,season:1,clubs:state0.clubs.map(c=>({...c,cash:BigInt(c.cash),debt:BigInt(c.debt),held:0n,claims:[]})).filter(c=>c.active),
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
  // 4) wages recompute (R2 growth feeds salary; renewal ratchets upward)
  let wageSink=0n;const wageByClub=new Map();
  for(const p of state.players){
   if(!p.contract)continue;
   const factor=p.salaryFactor??await seasonalFactor(seed,p.id,season);p.salaryFactor=factor;
   const annual=C.salaryRequest({suitability:String(suit(p).toFixed(3)),factor:String(factor),term:p.contract.term??3,kind:'renewal',previous:BigInt(p.contract.annual??0)});
   p.contract.annual=annual;wageSink+=annual;
   wageByClub.set(p.sportingClub,(wageByClub.get(p.sportingClub)||0n)+annual);
  }
  // 5) economy close: credit issuance (rights) to cash, distributed by suitability
  const dom=domesticIssuance(state.clubs,rosters);
  const cup=cupIssuance(state.clubs,rosters);
  let issuance=0n;
  for(const club of state.clubs){
   const got=(dom.get(club.id)||0n)+(cup.get(club.id)||0n);
   issuance+=got;club.cash+=got;
  }
  // 6) rollover (certified): reclassify carried claims to old, book current wage
  //    obligations as debt, then settle with C.paymentPlan (old-by-due, then current).
  const dueAt=C.instant(season,56);
  let paidTotal=0n;
  for(const club of state.clubs){
   for(const x of club.claims)x.kind='old';
   const w=wageByClub.get(club.id)||0n;
   if(w>0n){club.claims.push({id:'w:'+season+':'+club.id,kind:'current',due:dueAt,amount:w});club.debt+=w;}
   const plan=C.paymentPlan(club.cash,club.held,club.claims.map(x=>({id:x.id,kind:x.kind,due:x.due,amount:x.amount})));
   const by=new Map(plan.paid.map(x=>[x.id,x.amount]));
   for(const x of club.claims){const p=by.get(x.id)||0n;x.amount-=p;club.debt-=p;paidTotal+=p;}
   club.cash=plan.cash;club.claims=club.claims.filter(x=>x.amount>0n);
  }
  // 7) metrics
  const suits=state.players.map(suit);
  const cashes=state.clubs.map(c=>c.cash);
  const unpaid=state.clubs.reduce((a,c)=>a+c.claims.reduce((t,x)=>t+x.amount,0n),0n);
  metrics.push(seasonMetrics({season,players:state.players.length,retirements,intake,
   issuance,wageSink,wagesPaid:paidTotal,unpaidWages:unpaid,meanSuit:suits.reduce((a,b)=>a+b,0)/suits.length,
   totalCash:state.clubs.reduce((a,c)=>a+c.cash,0n),totalDebt:state.clubs.reduce((a,c)=>a+c.debt,0n),
   insolvent:state.clubs.filter(c=>c.debt>0n).length,giniCash:gini(cashes)}));
  if(onSeason)onSeason(metrics[metrics.length-1]);
 }
 return {metrics,state};
}

function seasonMetrics(m){return {...m,issuance:m.issuance.toString(),wageSink:m.wageSink.toString(),wagesPaid:m.wagesPaid.toString(),unpaidWages:m.unpaidWages.toString(),totalCash:m.totalCash.toString(),totalDebt:m.totalDebt.toString(),meanSuit:+m.meanSuit.toFixed(3),giniCash:+m.giniCash.toFixed(4)};}
function gini(values){
 const v=values.map(Number).sort((a,b)=>a-b);const n=v.length;if(n===0)return 0;
 let cum=0;for(let i=0;i<n;i++)cum+=(2*(i+1)-n-1)*v[i];
 const sum=v.reduce((a,b)=>a+b,0);return sum===0?0:cum/(n*sum);
}
