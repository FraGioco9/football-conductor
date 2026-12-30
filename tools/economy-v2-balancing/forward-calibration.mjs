// Economy V2 — Phase A forward calibration engine (option A).
//
// Deterministic neutral forward simulation over the certified S0 population,
// implementing calibration rules R1-R5 WITHOUT the C1 market-management policy
// (whose O(players^2) per-review cost makes a full forward C1 sim infeasible) and
// WITHOUT the certified match adapter (A3 deferred). It reuses ONLY the certified
// pure functions of the frozen standalone (progression XP, reward pools, salary,
// wage consolidation); it does not drive the stateful season-close machine, which
// requires a full fixture/result inventory that neutral Sporting (R2) does not
// produce. Placements come from a lightweight seeded sporting model driven by club
// best-XI suitability (./neutral-sporting.mjs): a little variance around squad
// strength, promotions/relegations, cup qualification and yearly club tiers.
//
// This engine computes economic trajectories for calibration study only. It does
// not modify C1, does not certify anything, and performs no I/O, push or campaign.
//
// Documented modelling defaults (owner-approved option A; flagged for review):
//  - R2 initialSuitability reference is the player's fixed genesis age-16 value
//    (p.initialSuitability), held constant across the career, matching genesis.
//  - R3 retirement_age drawn per-player from the repo hazard curve, CONDITIONED on
//    survival to the player's current age (no S0 player is born already retired).
//  - League points are real 3/1/0 totals; cup places are the canonical 3+3 clubs
//    per country with the titleholder rule. Pool totals stay fixed.
//  - R4 upgrade (owner rule): a club that can afford an Academy player of the tier
//    directly above its own buys that one first. Affordability is the C1 management
//    test: price + salary ceiling within 80% of the season's initial spendable, and
//    at most 4 paid introductions per season.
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

await S('config.js');await S('core.js');await S('player-price.js');
const C=globalThis.ECOV2,PRICE=globalThis.ECOV2_PRICE;
const CFG=JSON.parse(globalThis.ECOV2_CONFIG_JSON);
const ECON=CFG.economy;
const {calculatePositionSuitability,ATTRIBUTES,generateTrialWithCatalog}=await B('players-generator-core.mjs');
const {loadRuntimePlayerCatalog}=await B('players-catalog.mjs');
const {createNumericalProgressionRuleset,selectGrowthSlowdownAge,GROWTH_SLOWDOWN_AGES}=await B('domain/progression/numerical-rules.ts');
const {applyAttributeXP}=await B('domain/progression/attribute-xp.ts');
const {planSportingExperience}=await S('neutral-maturation-adapter.ts');
const {planDailyProgressionAllocations}=await S('daily-adapter.ts');
const {syntheticDraw,initializeSynthetic,generateAcademyCandidate}=await S('canonical-adapters.mjs');
const {seasonalFactor}=await S('genesis.mjs');
const {preferredContractTerms}=await S('runtime.mjs');
const {openingCups,playSeason,nextMembership,nextStatuses}=await import(new URL('./neutral-sporting.mjs',import.meta.url).href);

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
const career=p=>({playerId:p.numericId,careerStatus:'active',age:p.age,primaryPosition:p.primaryRole,secondaryPositions:p.secondaryRoles,developmentAptitude:p.developmentAptitude,growthSlowdownAge:slowdownAge(p),attributes:p.attributes});
// Private age at which growth slows (26-29), drawn once per player: never a silent default.
function slowdownAge(p){if(!GROWTH_SLOWDOWN_AGES.includes(p.growthSlowdownAge))throw Error('missing growth slowdown age');return p.growthSlowdownAge;}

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

// ---- prize curve B: calibration baseline split from 22 to 24 Dec 2026 (prizes:'B', kept
// for comparison) ----
// Final parameter approval stays in Phase C; C1 config.js is untouched. Same pools as
// the former C1-shaped split (prizes:'C1-split', kept for comparison), but steeper. D1 500M = 100M participation + 125M
// points + 275M placement with exponent 4. Cups: `band` is the amount for the round
// reached (champion, finalist, semi-final, quarter-final, playoff, league phase);
// every league-phase match also pays `match`: all to the winner, half each on a draw,
// nothing to the loser. The 72 matches per cup are funded by an equal cut to the flat
// part every entrant receives, so both cup totals stay exact (360M and 120M).
export const PRIZES_B=Object.freeze({
 d1:{participation:100_000_000n,points:125_000_000n,placement:275_000_000n,exponent:4n},
 cups:{
  'int-1':{match:1_000_000n,band:[74_600_000n,44_200_000n,28_800_000n,17_100_000n,7_200_000n,1_200_000n]},
  'int-2':{match:300_000n,band:[25_000_000n,14_800_000n,9_700_000n,5_800_000n,2_500_000n,500_000n]},
 },
});
// Calibration baseline split from 24 to 27 Dec 2026 (prizes:'B-overlap', kept for comparison): same pools and cups as B, but the last D1 places and the
// first D2 places overlap. D1 500M = 55M participation + 125M points + 320M placement
// (exponent 4); D2 50M = 12M + 10M + 28M (exponent 3, as in C1).
export const PRIZES_OVERLAP=Object.freeze({
 d1:{participation:55_000_000n,points:125_000_000n,placement:320_000_000n,exponent:4n},
 d2:{participation:12_000_000n,points:10_000_000n,placement:28_000_000n,exponent:3n},
});
// Round prizes (prizes:'round', the baseline of 27 Dec 2026 before 'tens'): same pools, one amount per final
// rank, no points prize. `floor` is guaranteed and part of `rank`; the rest is placement, so
// the last place gets nothing on top of its floor. In the cups the last `band` amount is
// guaranteed to every entrant, and the guards count it for the clubs qualified this season.
const M=x=>BigInt(Math.round(x*1e6));
export const PRIZES_ROUND=Object.freeze({
 d1:{floor:M(7),rank:[101,81,64,51,40,32,25,20,16,13,12,11,10,9,8,7].map(M)},
 d2:{floor:M(1),rank:[8,6.7,5.7,4.8,4.1,3.4,2.9,2.5,2.1,1.8,1.6,1.5,1.4,1.3,1.2,1].map(M)},
 cups:{
  'int-1':{match:M(1),band:[75,45,30,15,6,2].map(M)},
  'int-2':{match:M(.3),band:[25,15,10,5,2.5,.7].map(M)},
 },
});
// Calibration BASELINE prizes (prizes:'tens', owner decision, 27 Dec 2026): the round prizes
// with rounder amounts per division; same pools, floors and cups.
export const PRIZES_TENS=Object.freeze({
 d1:{floor:M(7),rank:[100,80,65,50,40,30,25,20,15,14,13,12,11,10,8,7].map(M)},
 d2:{floor:M(1),rank:[8,7,6,5,4,3.2,2.7,2.3,2,1.8,1.6,1.5,1.4,1.3,1.2,1].map(M)},
 cups:PRIZES_ROUND.cups,
});
// Curves with one amount per rank: cup floors and relegation risk apply to them only.
const PER_RANK=new Set(['round','tens']);
const DOMESTIC=Object.freeze({'B':{1:PRIZES_B.d1},'B-overlap':{1:PRIZES_OVERLAP.d1,2:PRIZES_OVERLAP.d2},'round':{1:PRIZES_ROUND.d1,2:PRIZES_ROUND.d2},'tens':{1:PRIZES_TENS.d1,2:PRIZES_TENS.d2}});
const CUPS=Object.freeze({'B':PRIZES_B.cups,'B-overlap':PRIZES_B.cups,'round':PRIZES_ROUND.cups,'tens':PRIZES_TENS.cups});
// Split of a division under a curve; undefined where C1 rules apply.
const splitOf=(division,prizes)=>DOMESTIC[prizes]?.[division];
function domesticSplit(rows,d){
 if(d.rank)return [rows.map(x=>({id:x.id,amount:d.rank[x.rank-1]}))];
 const w=(pool,weight)=>C.weighted(pool,rows.map(x=>({id:x.id,rank:x.rank,weight:weight(x)}))).alloc;
 return [rows.map(x=>({id:x.id,amount:d.participation/16n})),w(d.points,x=>BigInt(x.points)),w(d.placement,x=>BigInt(17-x.rank)**d.exponent)];
}
export function cupPrizesB(cup,prizes='B'){
 const {match,band}=CUPS[prizes][cup.id];
 return cup.rows.map(x=>({id:x.id,amount:band[x.band]+match*BigInt(x.leagueWins)+match/2n*BigInt(x.leagueDraws)}));
}
// Guaranteed yearly income used by the coverage guard.
const guaranteed=(division,prizes)=>{const d=splitOf(division,prizes);return d?d.floor??d.participation/16n:C.participation(division);};
// The same for a club, with the cup amount already guaranteed this season (set by setCupFloors).
// A club at risk of relegation (relegationRisk) counts only on the D2 amount.
const guaranteedTo=(club,prizes)=>guaranteed(club.atRisk?2:club.division,prizes)+(club.cupFloor??0n);
// relegationRisk (part of the baseline with the round prizes, owner decision, 27 Dec 2026): at risk is the weaker half of each D1, by
// strength of the best eleven when the season's market opens. The flag holds all season.
export const RISK_FROM_RANK=9;
function setRelegationRisk(clubs,strength){
 const leagues=new Map();
 for(const c of clubs){c.atRisk=false;if(c.division===1)leagues.set(c.country,[...(leagues.get(c.country)??[]),c]);}
 for(const x of leagues.values())x.sort((a,b)=>strength(b)-strength(a)||(a.id<b.id?-1:1)).slice(RISK_FROM_RANK-1).forEach(c=>{c.atRisk=true;});
}
// Under the round prizes only: the other curves keep ignoring it.
function setCupFloors(clubs,cups,prizes){
 if(!PER_RANK.has(prizes))return;
 const floor=new Map(Object.entries(cups).flatMap(([cup,ids])=>ids.map(id=>[id,CUPS[prizes][cup].band.at(-1)])));
 for(const c of clubs)c.cupFloor=floor.get(c.id)??0n;
}
const meanOf=x=>x.reduce((a,b)=>a+b,0n)/BigInt(x.length);
// Season prizes a club counts on: the mean of its last three, null before the first season.
// Under currentPrizes (baseline) `outlook` replaces it, see setOutlooks.
const expectedPrizes=club=>club.outlook??(club.prizes?.length?meanOf(club.prizes):null);
// Outlook for next season, set once divisions and club tiers are known: the mean of the prizes
// the club earned since it last changed division (three seasons at most). A club that has just
// changed division has none, so it counts on what clubs of its new division and tier earned on
// average in the season just played (the whole division when that tier had no club there).
function setOutlooks(clubs,earned){
 const by=new Map();
 for(const {division,tier,got} of earned)for(const k of [division+':'+tier,String(division)])by.set(k,[...(by.get(k)??[]),got]);
 for(const c of clubs){
  const run=[];for(const x of c.earned){if(x.division!==c.division)break;run.push(x.got);}
  c.outlook=meanOf(run.length?run:by.get(c.division+':'+c.status)??by.get(String(c.division)));
 }
}

// ---- economy: issuance distribution by season results ----
// Rewards follow the played season: real table points and final league rank.
function domesticIssuance(close,prizes){
 const issue=new Map();
 for(const t of close.domestic){
  const division=Number(t.id.at(-1));
  const split=splitOf(division,prizes);
  if(split){for(const x of domesticSplit(t.rows,split).flat())issue.set(x.id,(issue.get(x.id)||0n)+x.amount);continue;}
  const r=C.domesticRewards(division,t.rows.map(x=>({id:x.id,rank:x.rank,points:BigInt(x.points)})));
  const streams=[r.participation,r.points.alloc,r.placement.alloc].map(x=>division===1?scaleStreamD1(x):x); // D1 500M baseline
  for(const x of streams.flat())issue.set(x.id,(issue.get(x.id)||0n)+x.amount);
 }
 return issue;
}
function cupIssuance(close,prizes){
 const issue=new Map();
 for(const cup of close.cups)for(const x of DOMESTIC[prizes]?cupPrizesB(cup,prizes):C.cupRewards(cup.id,cup.rows.map(({id,rank,band})=>({id,rank,band}))).alloc)issue.set(x.id,(issue.get(x.id)||0n)+x.amount);
 return issue;
}

// Parachute (rule under test). A relegated club gets PARACHUTE_SHARES of its drop, the prizes
// of its last D1 season minus that season's mean D2 prizes: the first share when it goes
// down, the second a season later unless it went straight back up. A new relegation starts
// again. It is new money on top of the D1, D2 and cup prizes, which do not change; estimates
// of future prizes leave the parachute out.
// The money stays in cash but counts as `locked` for the first two seasons after the
// relegation: no spending guard sees it, and it only pays wages and debts that the
// club's other cash cannot. What is left is then ordinary cash.
const PARACHUTE_SHARES=[50n,25n],PARACHUTE_SEASONS=2;
const unlocked=club=>club.cash-(club.locked??0n);
// Returns club id -> payment.
function parachutes(clubs,division,dom,cup,season){
 const prize=c=>(dom.get(c.id)||0n)+(cup.get(c.id)||0n),d2=meanOf(clubs.filter(c=>c.division===2).map(prize)),pay=new Map();
 for(const c of clubs){
  const next=division.get(c.id);let amount=0n;
  if(c.division===1&&next===2){
   const drop=prize(c)>d2?prize(c)-d2:0n;
   amount=drop*PARACHUTE_SHARES[0]/100n;c.parachute={second:drop*PARACHUTE_SHARES[1]/100n,until:season+PARACHUTE_SEASONS};
   c.locked=0n; // what an earlier parachute left is due for release this season anyway
  }else if(c.parachute?.second){if(next===2)amount=c.parachute.second;c.parachute.second=0n;}
  if(amount)pay.set(c.id,amount);
 }
 return pay;
}

// ---- certified financial-health guard (mirror of lifecycle coverage/guardIngress) ----
// O0 = current obligations (this coming season's roster wages), G0 = guaranteed
// participation; O1/G1 = next-season forecast (static market => same roster wages)
// plus the S+1 D2 stress input. Returns the C.coverage verdict for the club.
function clubCoverage(club,wageForecast,prizes){
 const G0=guaranteedTo(club,prizes);
 const G1=G0+guaranteed(2,prizes); // + S+1 D2 stress (nextActive)
 const O0=wageForecast,O1=wageForecast;
 const prefixes=[
  {order:0,seasonOffset:0,obligation:O0,guaranteed:G0},
  {order:1,seasonOffset:1,obligation:O1,guaranteed:G1},
 ];
 return C.coverage({C:unlocked(club),H:club.held,O0,O1,G0,G1,debt:club.debt,prefixes});
}

// ---- R4: academy intake to refill rosters, gated by the certified coverage guard ----
// One free introduction per season (no intro cost); further paid introductions only
// while the club stays COVERED and can fund the intro cost from currentSpendable.
const MAX_PAID=4;
// C1 conservative salary plan: one salary at the tier ceiling and top factor.
// recalibratedSalaries (part of the baseline since the 50-season trial, owner decision,
// 30 Dec 2026): requested salaries follow a lower curve, C1's base times (8 + x^8)/9 with
// x = max(0, suitability - 50)/49. After rounding a one-season request is 20,000 CC at 50 and
// 25,000,000 at 99, the two fixed points; 45 and below ask 17,750. Season factor, term,
// renewal and Academy multipliers, the rounding scale and "never below the old salary" are C1's.
// The opening contracts are signed on the same curve, and each club's opening cash follows them
// by C1's own rule (wages - guaranteed prize + budget), so its free budget does not change.
let recalibrated=false; // set by runForward; runs with different settings cannot overlap
export function recalibratedBase(suitability){
 const s=C.decimal(String(suitability)),b=C.salaryBase(String(suitability)),over=s.n-50n*s.d;
 const x=(over>0n?over:0n)**8n,one=(49n*s.d)**8n;
 return {n:b.n*(8n*one+x),d:b.d*9n*one};
}
// C1's salaryRequest on a given base (parity with C1 is tested in salary-curve.test.mjs).
export function requestOn(base,{suitability,factor,term,kind,previous}){
 const b=base(suitability),f=C.decimal(factor);
 let n=b.n*f.n,d=b.d*f.d;
 if(kind==='academy')return C.roundCc({n:n*2n,d:d*3n});
 n*=[100n,105n,110n,120n,130n][term-1];d*=100n;
 if(kind==='renewal'){n*=9n;d*=10n;}
 const q=C.roundCc({n,d});
 return (kind==='renewal'||kind==='transfer')&&BigInt(previous)>q?BigInt(previous):q;
}
const salaryRequest=request=>{
 const c1=C.salaryRequest(request); // also validates the request
 return recalibrated?requestOn(recalibratedBase,request):c1;
};
function recalibrateOpening(state){
 const clubs=new Map(state.clubs.map(c=>[c.id,c]));
 for(const p of state.players){
  const old=BigInt(p.contract.annual),request={suitability:String(suit(p)),factor:p.salaryFactor,term:p.contract.term,kind:'genesis'};
  if(C.salaryRequest(request)!==old)throw Error('opening salary is not the C1 request: '+p.id);
  const annual=salaryRequest(request),club=clubs.get(p.owner);
  p.contract.annual=annual;club.cash-=old-annual;
 }
 for(const c of state.clubs)if(c.cash<0n)throw Error('negative opening cash: '+c.id);
}
const ceilingSalary=tier=>salaryRequest({suitability:String(ECON.tierBounds[tier-1][1]),factor:'1.15',term:3,kind:'academy',age:16});
// Release penalties falling due this season (contractExits; part of the baseline).
const penaltiesDue=(club,season)=>(club.penalties??[]).reduce((t,x)=>x.season===season?t+x.amount:t,0n);
// academyRoles (part of the baseline since the 50-season department-choice trial, owner
// decision, 23 Dec 2026): the club picks the department of the youngster to be
// generated; the exact role inside it is still drawn by the generator, with its own weights.
// Departments as in the game's training groups. In order of need:
//  1. the department with the fewest players for its formation places, when below them;
//  2. the first formation role that nobody can play, not even as a secondary role;
//  3. the department furthest below the opening squad composition (3 GK, 8 DF, 7 MF, 5 FW).
// Ties follow the order below. Everything else about the youngster is unchanged.
export const DEPARTMENTS=Object.freeze({GK:['GK'],DF:['RB','CB','LB','RWB','LWB'],MF:['DM','CM','AM','RM','LM'],FW:['RW','LW','ST']});
const DEPARTMENT_OF=new Map(Object.entries(DEPARTMENTS).flatMap(([d,x])=>x.map(role=>[role,d])));
const DEPARTMENT_SLOTS=new Map(Object.entries(DEPARTMENTS).map(([d,x])=>[d,CFG.formation.filter(role=>x.includes(role)).length]));
const DEPARTMENT_SQUAD=new Map(Object.entries(DEPARTMENTS).map(([d,x])=>[d,x.reduce((t,role)=>t+CFG.population.roles[role],0)]));
// Players per department and formation places left empty: by primary role only, and when
// every player may also fill a secondary role (largest possible assignment, one place each).
export function roleCoverage(roster){
 const departments={GK:0,DF:0,MF:0,FW:0},byRole=new Map();
 for(const p of roster){departments[DEPARTMENT_OF.get(p.primaryRole)]++;byRole.set(p.primaryRole,(byRole.get(p.primaryRole)??0)+1);}
 const primary=[];
 for(const role of CFG.formation){const n=byRole.get(role)??0;if(n)byRole.set(role,n-1);else primary.push(role);}
 const holder=new Map(),place=(i,seen)=>{
  for(const p of roster){
   if(seen.has(p)||p.primaryRole!==CFG.formation[i]&&!p.secondaryRoles?.includes(CFG.formation[i]))continue;
   seen.add(p);
   if(!holder.has(p)||place(holder.get(p),seen)){holder.set(p,i);return true;}
  }
  return false;
 };
 return {departments,primary,playable:CFG.formation.filter((_,i)=>!place(i,new Set()))};
}
// squadPlanning (part of the baseline since the 50-season planning trial, owner decision,
// 23 Dec 2026): clubs look one season ahead. A department is at risk when the chance that it
// opens next season below its formation places is above PLANNING_RISK. A player may be gone by then because he retires (public hazard for his age,
// never his private retirement age) or because the club could not pay his renewal (`leaving`,
// see the market). A department already short has chance 1.
// While one is at risk the club: signs for it first, among free agents good enough for its tier;
// then buys for it, when the player costs no more than a paid Academy place and is better than
// the youngster it could expect there; keeps its last place for it; and asks its Academy for
// that department, also at full roster (one place over the target). Unless forced to sell, it does
// not sell, release or let lapse by choice a player whose exit would put his department at risk.
const PLANNING_RISK=.1;
const exitChance=(p,leaving)=>leaving?.has(p)||p.age>=39?1:HAZARD[p.age+1]??0;
function shortChance(roster,department,leaving,without){
 const slots=DEPARTMENT_SLOTS.get(department);let dist=[1]; // dist[k]: chance that k players stay
 for(const p of roster){
  if(p===without||DEPARTMENT_OF.get(p.primaryRole)!==department)continue;
  const out=exitChance(p,leaving),next=Array(dist.length+1).fill(0);
  dist.forEach((x,k)=>{next[k]+=x*out;next[k+1]+=x*(1-out);});dist=next;
 }
 return dist.slice(0,slots).reduce((a,b)=>a+b,0);
}
// Departments at risk, the likeliest first; ties by the fewest players for their places.
function departmentsAtRisk(roster,leaving){
 const n=d=>roster.filter(p=>DEPARTMENT_OF.get(p.primaryRole)===d).length/DEPARTMENT_SLOTS.get(d);
 return Object.keys(DEPARTMENTS).map(d=>({d,risk:shortChance(roster,d,leaving),n:n(d)})).filter(x=>x.risk>PLANNING_RISK)
  .sort((a,b)=>a.n<1||b.n<1?a.n-b.n:b.risk-a.risk||a.n-b.n).map(x=>x.d);
}
// squadDepth (baseline, owner decision, 27 Dec 2026). Obligation: at least `rosterFloor` players, 18,
// with 2 GK, 6 DF, 6 MF and 4 FW. Goal: the full roster, 23.
//  - Academy: a club that cannot pay for its own tier may also buy from the lower ones. For each
//    place it takes the best youngster that still leaves the price and the ceiling salary of the
//    cheapest tier for every other place it can fill, the missing players first.
//  - A club with no debt that cannot fill the obligation with its own money sells its most valuable
//    player, starters included, at the calculator's low price or more; if nobody wants him, the
//    next one. Only a sale after which fewer players are missing counts.
//  - A club that fills the obligation but not the full roster may sell a player of its best
//    eleven, at the ordinary seller's price and without opening a formation role, if the money
//    buys at least two youngsters more.
//  - DEPTH_SALES of these sales a season at most; afterwards the club buys only free agents and
//    youngsters. No other sale may leave the club with missing players it cannot replace.
// Buyers, the guard on free money, the wage limits and the four paid places do not change.
// A club in debt stays under the forced-sale rules, because its money pays the debt first.
export const BALANCE=Object.freeze({GK:2,DF:6,MF:6,FW:4});
const DEPTH_SALES=2;
// freeDepth (baseline, owner decision, 28 Dec 2026): a club with fewer than
// `rosterFloor` players and no debt may sign free agents on a season salary of LOW_WAGE or less
// without first keeping the money for the youngsters it still misses, and chooses them before the
// clubs that have those players already. The wages already due, the wage limits and the
// expected prizes still apply.
const LOW_WAGE=75_000n;
// reserveQuality (baseline, owner decision, 29 Dec 2026): a club with `rosterFloor` players
// or more signs a free agent as a reserve only if he reaches the lower Academy bound of the tier
// below its own: 77 for tier 1, 70 for tier 2, 61 for tier 3; no minimum for tiers 4 and 5.
// Players who improve the eleven, cover an empty formation role or are already at the club do
// not change, and neither do clubs with fewer players.
const reserveMinimum=status=>status+2<LAST_TIER?ECON.tierBounds[status+1][0]:0;
const LAST_TIER=ECON.academyCosts.length;
// signingLevels (baseline, owner decision, 29 Dec 2026): free agents and purchases must
// fit the club and its division. A player is out of level only when he misses the tolerance on
// both means, taken at the opening of the market: the club's squad and all the players of the
// same division and country. Points allowed below and above:
//   Elite clubs 8 / no limit; other D1 clubs 8 / 10; D2 clubs at or above the division mean
//   10 / 12; D2 clubs below it 12 / 12.
//  - The reserve minimums above still apply. Academy youngsters are exempt.
//  - A club under `rosterFloor` players may take a weaker one only when it can afford nobody in
//    level, never a stronger one.
//  - Under 11 players the club takes only free agents on LOW_WAGE or less beyond its means; then
//    youngsters its cash pays in full; then any free agent, as the last possibility.
const levelRange=(club,own,league)=>{
 const [low,high]=club.status===0?[8,Infinity]:club.division===1?[8,10]:own>=league?[10,12]:[12,12];
 return {min:Math.min(own,league)-low,max:Math.max(own,league)+high};
};
const ANY_LEVEL=Object.freeze({min:-Infinity,max:Infinity});
const departmentGaps=(roster,without)=>{
 const n={...BALANCE};for(const p of roster)if(p!==without)n[DEPARTMENT_OF.get(p.primaryRole)]--;
 return n;
};
// Players missing to a balanced squad of `floor`.
export const missingPlayers=(roster,floor=18,without)=>Math.max(0,floor-roster.length+(without?1:0),Object.values(departmentGaps(roster,without)).reduce((t,x)=>t+(x>0?x:0),0));
// Youngsters a club could add with `cash` and `wages`: the free one of its own tier, then paid
// ones of the cheapest tier, all at the ceiling salary. `cap`: wages allowed from `floor` players on.
function fillable({club,size,missing,target,wages,cash,paid,cap,floor},prizes){
 const price=BigInt(ECON.academyCosts[LAST_TIER-1]),annual=ceilingSalary(LAST_TIER);
 let n=1,due=wages+ceilingSalary(club.status+1),left=cash;
 while(size+n<target||n<missing){
  if(size+n>=floor&&(paid+n-1>=MAX_PAID||cap!==null&&due+annual>cap))break;
  if(clubCoverage({...club,cash:left},due+annual,prizes).currentSpendable<price)break;
  left-=price;due+=annual;n++;
 }
 return n;
}
function neededDepartment(roster,leaving,depth){
 const {departments:n,playable}=roleCoverage(roster);
 const lowest=of=>Object.keys(DEPARTMENTS).reduce((a,d)=>n[d]/of.get(d)<n[a]/of.get(a)?d:a);
 const d=lowest(DEPARTMENT_SLOTS);
 if(n[d]<DEPARTMENT_SLOTS.get(d))return d;
 if(depth){const x=lowest(new Map(Object.entries(BALANCE)));if(n[x]<BALANCE[x])return x;}
 const risk=leaving?departmentsAtRisk(roster,leaving):[];
 if(risk.length)return risk[0];
 return playable.length?DEPARTMENT_OF.get(playable[0]):lowest(DEPARTMENT_SQUAD);
}
// generateAcademyCandidate with the primary role limited to one department.
let catalog;
function departmentCandidate(club,target,seed,department){
 const [countryId,clubId]=club.split('-');
 return generateTrialWithCatalog({count:1,seed,age:16,club:{countryId,clubId:Number(clubId)},allowedPositions:DEPARTMENTS[department],primarySuitability:target,secondaryPositionPolicy:'c01',positionRelationship:'c01',goalkeeperSuitability:'70-30',attributeDispersion:'marked',birthplaceEnabled:true},catalog??=loadRuntimePlayerCatalog()).candidates[0];
}
// `squad`: the roster the youngster joins, given only with academyRoles; `leaving` only with
// squadPlanning.
async function academyYoungster(state,club,tier,seed,numericId,slot,squad,leaving,depth){
 // Certified triangular intra-band draw (mirror of runtime.mjs academyPrepared):
 // always inside the bought tier's band, lower values more likely.
 const [lo,hi]=ECON.tierBounds[tier-1];const n=hi-lo+1;
 let draw=await C.bounded(seed,'academy-tier-target',[slot],0,n*(n+1)/2),targetQ=lo;
 while(draw>=hi-targetQ+1){draw-=hi-targetQ+1;targetQ++;}
 const seedText=await hashText(seed,'academy',[club.id,state.season,numericId]);
 const p=newPlayerFromCanonical(squad?departmentCandidate(club.id,targetQ,seedText,neededDepartment(squad,leaving,depth)):generateAcademyCandidate(club.id,targetQ,seedText),club,numericId,tier);
 // Retirement age is drawn at entry (R3), so intake is not retired next season.
 p.retirementAge=await drawRetirementAge(seed,numericId,p.age);
 p.growthSlowdownAge=selectGrowthSlowdownAge(await C.uniform(seed,'growth-slowdown-age',[numericId],0));
 p.privateProgression=await initializeSynthetic(p,{originGeneration:'academy:'+state.season,playerId:numericId},seed);
 const factor=await seasonalFactor(seed,p.id,state.season);p.salaryFactor=factor;
 const annual=salaryRequest({suitability:String(suit(p).toFixed(3)),factor:String(factor),term:3,kind:'academy'});
 p.contract=signed(annual,3,state.season);p.academy={firstSignSeason:state.season};
 return p;
}
async function academyIntake(state,club,roster,target,seed,{allowUpgrades=true,prudentUpgrades=false,academyRoles=false,prudentFloor=0,leaving,prizes,paid=0,extra:beyondPrizes=0n,squadDepth=false}={}){
 const added=[];let wageForecast=penaltiesDue(club,state.season),free=false,extra=paid,committed=0n,upgrades=0,spend=0n,lower=0;
 for(const p of roster)if(p.contract)wageForecast+=BigInt(p.contract.annual);
 const initial=clubCoverage(club,wageForecast,prizes).currentSpendable;
 const plan=tier=>BigInt(ECON.academyCosts[tier-1])+ceilingSalary(tier);
 // Prudent rule (diagnostic arm): cash net of debt, plus three seasons of expected prizes
 // (mean of the club's last three, or only the guaranteed part before any is known),
 // must cover the price and three seasons of wages including the new player.
 const expected=expectedPrizes(club)??guaranteedTo(club,prizes);
 const prudent=tier=>{const price=BigInt(ECON.academyCosts[tier-1]);return unlocked(club)-club.debt+3n*expected>=price+3n*(wageForecast+plan(tier)-price);};
 // prudentWages: above prudentFloor players a paid youngster must leave wages within expected prizes.
 const known=expectedPrizes(club),within=annual=>!prudentFloor||known===null||roster.length+added.length<prudentFloor||wageForecast+annual<=known+beyondPrizes;
 // squadPlanning: one place over the target while a department is at risk.
 const room=n=>n<target||!!leaving&&n===target&&departmentsAtRisk([...roster,...added],leaving).length>0;
 const lacking=()=>squadDepth?missingPlayers([...roster,...added],prudentFloor):0;
 while((room(roster.length+added.length)||lacking()>0)&&roster.length+added.length<ECON.physicalCap){
  const own=club.status+1;
  // squadDepth: places left to fill after this one and the free one, at the cheapest tier.
  const others=squadDepth?BigInt(Math.max(0,lacking()-(free?1:2),Math.min(target-roster.length-added.length-(free?0:1),MAX_PAID-extra)-1)):0n,kept=others*plan(LAST_TIER);
  const fits=tier=>plan(tier)+kept<=clubCoverage(club,wageForecast,prizes).currentSpendable&&within(ceilingSalary(tier)+others*ceilingSalary(LAST_TIER));
  const canUpgrade=allowUpgrades&&own>1&&extra<MAX_PAID&&plan(own-1)<=clubCoverage(club,wageForecast,prizes).currentSpendable&&committed+plan(own-1)<=initial*80n/100n&&(!prudentUpgrades||prudent(own-1))&&within(ceilingSalary(own-1))&&(!squadDepth||fits(own-1));
  const isFree=!canUpgrade&&!free;let tier=canUpgrade?own-1:own;
  if(squadDepth&&!canUpgrade&&!isFree)while(tier<LAST_TIER&&!fits(tier))tier++;
  if(!canUpgrade&&!isFree&&extra>=MAX_PAID)break;
  const cost=isFree?0n:BigInt(ECON.academyCosts[tier-1]);
  const numericId=state.nextNumericId++;
  const slot=club.id+':'+state.season+':'+(isFree?'free':String(extra+1));
  const p=await academyYoungster(state,club,tier,seed,numericId,slot,academyRoles?[...roster,...added]:undefined,leaving,squadDepth);
  const annual=p.contract.annual;
  if(isFree)free=true; // one free own-tier introduction per season is always allowed
  else{
   const cv=clubCoverage(club,wageForecast+annual,prizes);
   if(cv.status!=='COVERED'||cv.currentSpendable<cost||!within(annual)){state.nextNumericId--;break;}
   club.cash-=cost;spend+=cost;extra++;committed+=canUpgrade?plan(tier):cost+annual;if(canUpgrade)upgrades++;if(tier>own)lower++;
  }
  wageForecast+=annual;added.push(p);
 }
 return {added,upgrades,spend,paid:extra,lower};
}
// Cheapest of the free agents {p,annual,q}, whatever his role, or null.
const cheapest=open=>open.reduce((a,x)=>!a||x.annual<a.annual||x.annual===a.annual&&(x.q>a.q||x.q===a.q&&x.p.numericId<a.p.numericId)?x:a,null);
// Emergency intake (rosterFloor, see the market): clubs below `floor` players sign one
// player per turn, in the market's order, until they reach it or can cover no option.
// fieldEleven (also baseline): a club under 11 players that can afford no free agent signs
// the cheapest one, even in debt or beyond its income, until it has 11. These clubs
// choose before the others in the market (see freeAgents), while cheap players are there; this
// step only catches clubs still under 11 afterwards. Never an Academy player on credit.
async function emergencyIntake(state,rosters,floor,seed,prizes,paid,fieldEleven,academyRoles,leavers,fundedSignings=false,squadDepth=false,levels=null){
 const signings=[],academy=[],short=[];let spend=0n;
 const levelOf=club=>levels?.get(club.id)??ANY_LEVEL;
 for(const club of state.clubs)if(rosters.get(club.id).length<floor)short.push({club,roster:rosters.get(club.id),paid:paid.get(club.id)??0,
  wages:rosters.get(club.id).reduce((t,p)=>t+BigInt(p.contract.annual),penaltiesDue(club,state.season)),order:await C.uniform(seed,'transfer-order',[club.id,state.season],0)});
 short.sort((a,b)=>a.order-b.order||(a.club.id<b.club.id?-1:1));
 // Clubs with a full enough roster, by tier: their Academies serve others.
 const lenders=new Map();
 for(const club of state.clubs)if(rosters.get(club.id).length>=floor){
  const tier=club.status+1;if(!lenders.has(tier))lenders.set(tier,[]);
  lenders.get(tier).push({club,order:await C.uniform(seed,'transfer-order',[club.id,state.season],0)});
 }
 for(const x of lenders.values())x.sort((a,b)=>a.order-b.order||(a.club.id<b.club.id?-1:1));
 const turn=new Map(),lender=tier=>{const x=lenders.get(tier);return x?.[(turn.get(tier)??0)%x.length].club;};
 const free=state.players.filter(p=>!p.contract).map(p=>{
  const term=p.age<=18?3:preferredTerm(p.age);
  return {p,term,q:suit(p),price:0n,annual:salaryRequest({suitability:String(suit(p).toFixed(3)),factor:String(p.salaryFactor),term,kind:'free',age:p.age})};
 });
 const youngster=async(b,{from,tier,price},leaving)=>{
  const own=from===b.club,numericId=state.nextNumericId++;
  if(!own)turn.set(tier,(turn.get(tier)??0)+1);
  const p=await academyYoungster(state,from,tier,seed,numericId,from.id+':'+state.season+':'+(own?++b.paid:'claim:'+numericId),academyRoles?b.roster:undefined,leaving,squadDepth);
  p.owner=p.sportingClub=b.club.id;b.club.cash-=price;spend+=price;
  state.players.push(p);academy.push({player:p,tier,own:b.club.status+1,claimed:!own});
  return p;
 };
 for(let any=true;any;){
  any=false;
  for(const b of short){
   if(b.roster.length>=floor)continue;
   const level=levelOf(b.club),options=free.filter(x=>!x.p.contract&&x.q<=level.max&&!(x.p.rehireBan?.[b.club.id]>=state.season));
   const leaving=leavers?.get(b.club.id),risk=leaving?departmentsAtRisk(b.roster,leaving):[];
   for(let tier=b.club.status+1;tier<=ECON.tierBounds.length;tier++){
    const from=b.paid<MAX_PAID?b.club:lender(tier);if(!from)continue;
    const [lo,hi]=ECON.tierBounds[tier-1];
    options.push({tier,from,q:lo+(hi-lo)/3,price:BigInt(ECON.academyCosts[tier-1]),annual:ceilingSalary(tier)});
   }
   const spendable=clubCoverage(b.club,b.wages,prizes).currentSpendable;
   // Outside the guard, a club with no debt whose expected prizes still pay the wages is not in
   // an emergency: it refills anyway, with a price it has in cash.
   const expected=expectedPrizes(b.club);
   const sound=x=>b.club.debt===0n&&expected!==null&&b.wages+x.annual<=expected&&x.price<=unlocked(b.club);
   const covered=options.filter(x=>x.price+x.annual<=spendable);let all=covered.length||fundedSignings?covered:options.filter(sound);
   if(squadDepth&&all.length){
    // No free agent outside the short departments when every place left is needed there; then
    // money for the other places first, the cheapest option when there is not enough.
    const gaps=departmentGaps(b.roster),places=floor-b.roster.length;
    if(Object.values(gaps).reduce((t,x)=>t+(x>0?x:0),0)>=places)all=all.filter(x=>!x.p||gaps[DEPARTMENT_OF.get(x.p.primaryRole)]>0);
    if(levels&&all.some(x=>x.p&&x.q>=level.min))all=all.filter(x=>!x.p||x.q>=level.min);
    const kept=BigInt(places-1)*(BigInt(ECON.academyCosts[LAST_TIER-1])+ceilingSalary(LAST_TIER)),some=all.filter(x=>x.price+x.annual+kept<=spendable);
    all=some.length||!all.length?some:[all.reduce((a,x)=>x.price+x.annual<a.price+a.annual?x:a)];
   }
   // squadPlanning: the department at risk first, when an option serves it.
   const useful=risk.length?all.filter(x=>!x.p||DEPARTMENT_OF.get(x.p.primaryRole)===risk[0]):[],payable=useful.length?useful:all;
   if(!payable.length){b.why=b.club.debt>0n?'debt':expected!==null&&b.wages>expected?'wages':'cannotPay';continue;}
   const pick=payable.reduce((a,x)=>x.q>a.q?x:a);
   let p=pick.p;
   if(p){p.sportingClub=p.owner=b.club.id;p.contract=signed(pick.annual,pick.term,state.season);signings.push({player:p.numericId,club:b.club.id,annual:pick.annual,term:pick.term,suitability:pick.q,age:p.age,starter:false,emergency:true});}
   else{
    p=await youngster(b,pick,leaving);
   }
   p.emergency=true;b.wages+=p.contract.annual;b.roster.push(p);any=true;
  }
 }
 let eleven=0,elevenWages=0n;const beyondLevel={youngsters:0,last:0,lastWages:0n};
 // signingLevels: the best youngster the club's cash pays in full, keeping the cheapest price for
 // every other place up to 11; the cheapest one when there is not enough for all.
 const cashYoungster=b=>{
  const cash=unlocked(b.club)-b.club.held-b.club.debt,options=[];
  for(let tier=b.club.status+1;tier<=LAST_TIER;tier++){
   const from=b.paid<MAX_PAID?b.club:lender(tier),price=BigInt(ECON.academyCosts[tier-1]);
   if(from&&price<=cash)options.push({tier,from,price});
  }
  const others=BigInt(10-b.roster.length)*BigInt(ECON.academyCosts[LAST_TIER-1]);
  return options.find(x=>x.price+others<=cash)??options.at(-1);
 };
 if(fieldEleven)for(let any=true;any;){
  any=false;
  for(const b of short){
   if(b.roster.length>=11)continue;
   const open=free.filter(x=>!x.p.contract&&!(x.p.rehireBan?.[b.club.id]>=state.season));let x;
   if(levels){
    const {min,max}=levelOf(b.club),fit=open.filter(x=>x.q<=max),low=fit.filter(x=>x.annual<=LOW_WAGE);
    x=cheapest(low.filter(x=>x.q>=min))??cheapest(low);
    if(!x){
     const pick=cashYoungster(b);
     if(pick){const p=await youngster(b,pick,leavers?.get(b.club.id));p.emergency=true;b.wages+=p.contract.annual;b.roster.push(p);beyondLevel.youngsters++;any=true;continue;}
     x=cheapest(fit)??cheapest(open);
     if(x){beyondLevel.last++;beyondLevel.lastWages+=x.annual;}
    }
   }else x=cheapest(open);
   if(!x)continue;
   const {p,term,q,annual}=x;
   p.sportingClub=p.owner=b.club.id;p.contract=signed(annual,term,state.season);p.emergency=true;
   signings.push({player:p.numericId,club:b.club.id,annual,term,suitability:q,age:p.age,starter:false,emergency:true,eleven:true});
   b.wages+=annual;b.roster.push(p);eleven++;elevenWages+=annual;any=true;
  }
 }
 const shortWhy={debt:0,wages:0,cannotPay:0};
 for(const b of short)if(b.roster.length<floor)shortWhy[b.why]++;
 return {signings,academy,spend,eleven,elevenWages,beyondLevel,short:short.filter(b=>b.roster.length<floor).length,shortWhy};
}

// ---- transfer market: calibration BASELINE (owner decision, 22 Dec 2026; needs a
// prize curve measured in SLOPES). Final parameter approval stays in Phase C ----
// Runs once a season after retirements and before Academy intake.
// Price: every sale closes inside the low-high range of the shared calculator
// (economy-v2-standalone/player-price.js: suitability, age, extra roles). MARKET_SLOPE,
// the measured three-season prize gain (million CC) for +1 point of mean best-XI
// suitability by division and gap from the mean strength of the country's D1, decides
// who gains from the sale (paired simulations: same draws, one club at +1 and -1, prize
// curve B). Resale = the calculator's central value of the player expected at the end
// of the contract, net of C.sellerFee: the buyer gets it, the seller gives it up.
//  - buyer's ceiling: prize gain plus resale, minus the new salary and the agent fee;
//  - seller's floor: prize loss plus resale minus the salary saved, plus the Academy
//    cost of the replacement when it is not free, grossed up for C.sellerFee;
//  - they trade when max(floor, low) <= min(ceiling, high), at the midpoint of the
//    two, rounded to two significant digits (no sale when no such price fits).
// Gains and salaries count over the three-season contract, weighted by the public
// retirement hazard. Salary, agent fee and seller fee are C1 terms.
// A buyer has no debt, its mean prizes cover its wages also after the purchase, the
// player enters its best XI and its starters in their primary role (one place for a
// role outside the base formation), and the paid-introduction guards apply.
// A seller keeps enough players for each formation role and enough roster places for
// the Academy to refill (one free plus MAX_PAID introductions). Clubs buy one player
// per turn in a seeded order, largest surplus first, until nobody can trade. A player
// moves at most once a season.
// forcedSales (also baseline): a club in debt accepts the calculator's low price for any
// player it can release, whatever the sporting loss, until its cash plus expected prizes
// cover its debt and wages for the season; then its normal floor applies again.
//
// Also baseline since the 50-season contract-rules trial (owner decision, 22 Dec 2026):
// replacementSales: a club forced to sell may do it at its roster minimum when it signs an
// own-tier Academy player at once. The sale, net of the fee, must pay the Academy price
// and any extra salary; the signing counts as one of its MAX_PAID introductions.
// contractExits: a club under pressure (debt, or expected prizes below wages) renews for one
// season only, and a club that would be forced to sell can release players after trying to
// sell them, with the C1 penalty (C.indemnityUnits, 25% of the salary of every remaining
// season, due season by season). It does so only when the salary saved over the market
// horizon exceeds the penalty and the prizes lost, best saving first, keeping the formation
// roles; never in a contract's last season, which simply lapses (C1).
//
// fixedContracts (also baseline; needed by contractExits; when off, every salary is repriced
// every season): the C1 contract rules. A signed salary holds until expiry or renewal.
//  - Renewal: only the owner, in the last season, at C.salaryRequest 'renewal' (never below
//    the old salary). It is signed at the season's close, so it runs from the next opening.
//    Terms follow C1's preference by age. A club whose accounts do not balance lets lapse,
//    best saving first, players whose new salary exceeds the prizes lost, keeping the
//    formation roles and the roster minimum (below it, only the free Academy place).
//  - Free agents: a lapsed or released player stays in the game, without salary, until he
//    signs or retires. Every C1 AI bid equals the minimum ('free' request, any previous
//    salary ignored, three seasons up to age 18), so ties go by club order: clubs sign one
//    player per turn in the market's order, under the coverage guard, with no price or
//    agent fee. They take a player who enters the best XI at a gain or, below the roster
//    target, the best one costing no more than their own-tier Academy ceiling salary.
//    Lapsed players are offered before the transfer market, released ones after it.
//  - The salary factor of new requests is redrawn at every opening, as in C1.
//
// Also baseline since the 50-season eleven-player trial (owner decision, 23 Dec 2026):
// rosterFloor, payableRenewals, currentPrizes (see setOutlooks) and fieldEleven (see
// emergencyIntake). All four need fixedContracts. The parachute stays out.
// rosterFloor (18 players): after the market
// and the ordinary Academy intake, a club below this many players must refill to it with free
// agents or Academy players of its own tier or lower. After its own MAX_PAID paid places it
// claims from the Academies of clubs of that tier, at the same Academy cost; a claim uses none
// of the other club's paid places. It takes the best option its coverage guard allows, as in
// C1, and never on credit. With none, a club without debt whose expected prizes still pay its
// wages takes the best one it has the cash for. It stays below only in an emergency: debt,
// wages above expected prizes, or nothing it can pay for.
// Once the club is no longer under
// pressure, it sells at the calculator's low price the emergency signings whose suitability
// is below its own tier's Academy band, keeping the roster minimum and the formation roles
// (at the minimum only with an own-tier Academy replacement it can afford). Buyers are clubs
// that would start the player or, for depth, clubs with a free place in a tier he fits.
//
// payableRenewals: a club renews
// only what it can pay. Its wages, renewals included, must fit in its expected prizes plus
// the unlocked cash left after its debt. If they do not, it lets expiring players go even when
// their role has no spare or the roster is at its minimum, best saving first, and then keeps
// those that still fit. A club left short of a formation role this way, even in debt, may
// sign a free agent for that role within the same limit and its own tier's Academy ceiling
// salary. Contracts still running are not touched.
//
// prudentWages (part of the baseline, owner decision, 24 Dec 2026): above `rosterFloor` players a club may not
// renew, refill a formation role or pay for an Academy youngster when its season wages would
// pass its expected prizes; cash reserves no longer count. Up to `rosterFloor` players the
// baseline limits stay. Free agents and transfers already had this limit. The free Academy
// introduction, the emergency intake and season 1 (no expected prizes yet) are exempt.
//
// earlySales (rule under test, off by default): a club offers a player in his last contract
// season when it expects not to be able to pay his renewal at the next opening (`leaving`),
// without waiting for debt. He would leave for nothing, so his seller asks the calculator's low
// price or, if higher, what he is worth to it this season alone: a third of the three-season
// prizes lost, less his wages, plus an Academy replacement when a place is empty. Formation
// roles stay protected. At the roster minimum the sale must also pay for the own-tier Academy
// replacement, as in replacementSales. Buyers follow the ordinary market rules.
// fundedSignings (part of the baseline, owner decision, 27 Dec 2026): every signing must also fit in the club's
// free money, the coverage guard's currentSpendable: unlocked cash plus the guaranteed prize,
// less the wages and penalties already due this season; nothing with a debt. Transfers, ordinary
// free agents and paid Academy players already had this limit. It adds renewals, cover for a
// formation role and the emergency intake, where expected prizes alone no longer count. The
// earlier limits stay. Exempt: the free Academy introduction, the last resort under 11 players
// and the Academy replacement in a forced sale, which the sale itself pays for.
//
// cashSurplus: a club with no debt and more unlocked cash
// than SURPLUS_RESERVE times last season's wages may use 1/SURPLUS_SHARE of the excess in the
// season (`extra`). It is one amount for two uses: wages above its expected prizes (every limit
// set by them, this market and the Academy included) and the part of a transfer price above
// what the player is worth to it, never above the calculator's high price. When no purchase
// pays for itself, the club takes the best player it can reach this way. The other limits stay.
// Clubs without an excess, and season 1, follow the ordinary rules. `idle` counts why each club
// with an excess bought nothing more, by the last step its best candidate reached.
const SURPLUS_RESERVE=2n,SURPLUS_SHARE=2n;
const surplusOf=club=>{
 if(club.debt>0n||club.lastWages===undefined||expectedPrizes(club)===null)return 0n;
 const over=unlocked(club)-SURPLUS_RESERVE*club.lastWages;return over>0n?over/SURPLUS_SHARE:0n;
};
const ROLE_SLOTS=CFG.formation.reduce((m,x)=>m.set(x,(m.get(x)||0)+1),new Map());
const TRANSFER_TERM=3;
// First C1 preference (runtime.mjs preferredContractTerms) by age.
const preferredTerm=age=>preferredContractTerms(age)[0];
const signed=(annual,term,season)=>({annual,term,startSeason:season,endSeason:season+term-1});
// relegationClause (baseline, owner decision, 29 Dec 2026): every contract signed by a club
// in division 1 carries a clause. While that club plays in
// division 2 the salary is RELEGATION_CUT% lower; back in division 1 it is the full one
// again. The contract keeps the full salary (`full`), so the cut never compounds and the
// return is exact; `annual` is always the salary in force.
//  - The division is that of the club in the contract's first season: signed after a
//    relegation already decided means no clause. Opening contracts of division 1 clubs have it.
//  - Renewals and transfers are new contracts: they start from the salary in force in the new
//    season (also when the old contract has just expired) and follow the signing club's division.
//  - A release penalty is a share of the salary in force. Unpaid wages of past seasons stay whole.
//  - The cut is a percentage: exact to the CC, not on the rounding scale.
export const RELEGATION_CUT=30n;
export const clauseSalary=(full,division)=>division===1?full:(full*(100n-RELEGATION_CUT)+50n)/100n;
export const MARKET_SLOPE=Object.freeze({
 1:{from:-12,step:3,m:[1.01,2.03,3.45,6.76,11.57,22.65,27.34,26.51]},
 2:{from:-21,step:3,m:[.14,.20,.32,.91,1.89,2.85,4.37,6.42]},
});
// Same measurement on the split PRIZES_OVERLAP.
export const MARKET_SLOPE_OVERLAP=Object.freeze({
 1:{from:-12,step:3,m:[1.20,1.96,3.06,6.86,12.73,25.30,30.24,28.79]},
 2:{from:-21,step:3,m:[.12,.22,.40,1.13,2.00,2.67,4.23,7.10]},
});
// Round prizes: the values above plus the difference between the two curves, measured on the
// same paired simulations (4 seeds, seasons 11-50 of the baseline campaigns).
export const MARKET_SLOPE_ROUND=Object.freeze({
 1:{from:-12,step:3,m:[1.02,1.92,3.04,6.69,12.57,25.08,29.82,28.21]},
 2:{from:-21,step:3,m:[.09,.21,.39,1.13,2.05,2.71,4.17,6.86]},
});
// Prizes 'tens': the round values plus the difference between those two curves, measured the same way.
export const MARKET_SLOPE_TENS=Object.freeze({
 1:{from:-12,step:3,m:[1.07,2.13,3.25,6.47,12.08,24.94,29.74,28.00]},
 2:{from:-21,step:3,m:[.09,.20,.37,1.13,2.19,2.93,4.10,6.42]},
});
const SLOPES=Object.freeze({'B':MARKET_SLOPE,'B-overlap':MARKET_SLOPE_OVERLAP,'round':MARKET_SLOPE_ROUND,'tens':MARKET_SLOPE_TENS});
// Three-season prize change (CC) when a club moves from gap `g` by `d` mean points.
export function prizeGain(division,g,d,prizes='B'){
 const {from,step,m}=SLOPES[prizes][division],x=Math.min(m.length-1,Math.max(0,(g+d/2-from)/step)),i=Math.min(m.length-2,Math.floor(x));
 return (m[i]+(m[i+1]-m[i])*(x-i))*d*1e6;
}
// Expected seasons played within the contract, this one included.
function expectedSeasons(age){
 let alive=1,sum=1;
 for(let k=1;k<TRANSFER_TERM;k++){alive*=1-(age+k>40?1:HAZARD[age+k]??0);sum+=alive;}
 return sum;
}
// Calculator input: suitability in every role the player can cover.
const priceInput=p=>({age:p.age,suitabilities:[...new Set([p.primaryRole,...(p.secondaryRoles??[])])].map(role=>calculatePositionSuitability(p.attributes,role,'70-30'))});
// Chance of having retired before the end of the contract.
function expectedRetired(age){
 let alive=1;for(let k=1;k<=TRANSFER_TERM;k++)alive*=1-(age+k>40?1:HAZARD[age+k]??0);
 return 1-alive;
}
async function transferMarket(state,rosters,target,seed,prizes,{forcedSales=false,replacementSales=false,contractExits=false,fixedContracts=false,rosterFloor=0,payableRenewals=false,fieldEleven=false,academyRoles=false,squadPlanning=false,spreadReserves=false,earlySales=false,prudentWages=false,fundedSignings=false,cashSurplus=false,squadDepth=false,freeDepth=false,reserveQuality=false,signingLevels=false}={}){
 const moves=[];let fees=0n;
 const q=new Map(state.players.map(p=>[p,suit(p)]));
 const best=(a,b)=>q.get(b)-q.get(a)||a.numericId-b.numericId;
 const box=new Map(),refresh=b=>{
  b.leaving=null;b.offer=null;b.roster.sort(best);b.top=b.roster.slice(0,12).map(p=>q.get(p));b.mean=b.top.slice(0,11).reduce((x,y)=>x+y,0)/11;
  b.roles=new Map();for(const p of b.roster)b.roles.set(p.primaryRole,[...(b.roles.get(p.primaryRole)??[]),p]);
 };
 for(const club of state.clubs){
  const roster=rosters.get(club.id)??[];rosters.set(club.id,roster);
  const wages=roster.reduce((t,p)=>t+BigInt(p.contract?.annual??0),penaltiesDue(club,state.season));
  const expected=expectedPrizes(club); // unknown before the first season
  const b={club,roster,wages,expected,extra:cashSurplus?surplusOf(club):0n,committed:0n,paid:0,freed:0,depth:0,size:target.get(club.id)??roster.length,
   initial:clubCoverage(club,wages,prizes).currentSpendable,order:await C.uniform(seed,'transfer-order',[club.id,state.season],0)};
  refresh(b);box.set(club.id,b);
 }
 const levels=signingLevels?new Map():null;
 if(levels){
  const mean=players=>players.reduce((t,p)=>t+q.get(p),0)/players.length,league=club=>club.country+':'+club.division,all=new Map();
  for(const {club,roster} of box.values())all.set(league(club),[...(all.get(league(club))??[]),...roster]);
  for(const {club,roster} of box.values()){const x=mean(all.get(league(club)));levels.set(club.id,levelRange(club,roster.length?mean(roster):x,x));}
 }
 const levelOf=b=>levels?.get(b.club.id)??ANY_LEVEL;
 const tooLow=(b,v)=>v<levelOf(b).min&&b.roster.length>=rosterFloor; // under rosterFloor: see signingLevels
 const surplusOfStart=new Map([...box.values()].map(b=>[b,b.extra]));
 const d1=new Map();
 for(const b of box.values())if(b.club.division===1){const x=d1.get(b.club.country)??[];x.push(b.mean);d1.set(b.club.country,x);}
 const ref=new Map([...d1].map(([k,x])=>[k,x.reduce((a,b)=>a+b,0)/x.length]));
 const gain=(b,d)=>prizeGain(b.club.division,b.mean-ref.get(b.club.country),d,prizes);
 // Season wages the club may reach; cashSurplus adds what is left of its extra money.
 const wageCap=b=>b.expected+b.extra;
 const pressed=b=>b.club.debt>0n||b.expected!==null&&wageCap(b)<b.wages;
 const buyers=[...box.values()].sort((a,b)=>a.order-b.order||(a.club.id<b.club.id?-1:1));
 const lastSeason=p=>p.contract.endSeason??p.contract.startSeason+(p.contract.term??TRANSFER_TERM)-1;
 const mustSell=b=>forcedSales&&b.club.debt>0n&&b.club.cash+(b.expected??0n)<b.club.debt+b.wages;
 const atMinimum=b=>b.roster.length<=b.size-1-MAX_PAID;
 const neededInRole=(b,p)=>b.roles.get(p.primaryRole).length<=(ROLE_SLOTS.get(p.primaryRole)??0);
 const tooWeak=(b,p)=>!!p.emergency&&!pressed(b)&&b.roster.length>=rosterFloor&&q.get(p)<ECON.tierBounds[b.club.status][0];
 // Three-season prizes the club loses without the player.
 const lossOf=(b,p)=>q.get(p)>(b.top[11]??0)?-gain(b,((b.top[11]??0)-q.get(p))/11):0;
 // Season money for wages under payableRenewals.
 // spreadReserves (part of the baseline since the same trial as squadPlanning): the cash
 // behind a contract of N seasons is spread over them, so only 1/N of it counts for this one. With several renewals the longest rules.
 // prudentWages: with more than rosterFloor players (`size`, the choice at hand included) only expected prizes count.
 const income=(b,term,size)=>{if(prudentWages&&size>rosterFloor)return wageCap(b);const left=unlocked(b.club)-b.club.debt;return b.expected+(left>0n?left/BigInt(spreadReserves?term:1):0n);};
 // fundedSignings: the wages the free money can carry, those already due included.
 const funded=b=>b.club.debt>0n?0n:unlocked(b.club)-b.club.held+guaranteedTo(b.club,prizes);
 const means=(b,term=1,size=b.roster.length)=>{
  if(!fundedSignings)return income(b,term,size);
  const most=funded(b);if(b.expected===null)return most;
  const x=income(b,term,size);return x<most?x:most;
 };
 // squadPlanning: players in their last season whose renewal the club could not pay at the next
 // opening, at today's suitability, a neutral salary factor and today's prizes and cash.
 const leaving=b=>{
  if(b.leaving)return b.leaving;
  const out=b.leaving=new Set();if(b.expected===null||!payableRenewals)return out;
  const due=b.roster.filter(p=>p.contract&&lastSeason(p)===state.season&&p.age<39).map(p=>{
   const old=BigInt(p.contract.annual),term=contractExits&&pressed(b)?1:preferredTerm(p.age+1);
   const annual=salaryRequest({suitability:String((q.get(p)??suit(p)).toFixed(3)),factor:'1',term,kind:'renewal',previous:old});
   return {p,term,annual,old,net:Number(annual)-lossOf(b,p)/TRANSFER_TERM};
  }).sort((x,y)=>y.net-x.net||x.p.numericId-y.p.numericId);
  let wages=due.reduce((t,x)=>t+x.annual-x.old,b.wages);
  while(due.length&&wages>means(b,Math.max(...due.map(x=>x.term)),b.roster.length-out.size)){const x=due.shift();wages-=x.annual;out.add(x.p);}
  return out;
 };
 const atRisk=b=>squadPlanning?departmentsAtRisk(b.roster,leaving(b)):[];
 // The club can do without him: his exit does not put his department at risk.
 const opens=(b,p)=>squadPlanning&&shortChance(b.roster,DEPARTMENT_OF.get(p.primaryRole),leaving(b),p)>PLANNING_RISK;
 const holds=(b,p)=>!mustSell(b)&&opens(b,p);
 // earlySales: he would leave free at the next opening, so selling him now adds no department risk.
 const early=(b,p)=>earlySales&&!mustSell(b)&&leaving(b).has(p);
 const reliable=p=>exitChance(p)<=PLANNING_RISK;
 // squadDepth: money kept for the missing players, and for the two promised after a sale.
 const cheapestPlan=BigInt(ECON.academyCosts[LAST_TIER-1])+ceilingSalary(LAST_TIER);
 const kept=b=>squadDepth?BigInt(Math.max(0,missingPlayers(b.roster,rosterFloor)-1,b.depth?2:0))*cheapestPlan:0n;
 let renewals=0,lapsed=0,unpayable=0,cover=0;
 if(fixedContracts){
  for(const b of buyers){
   const due=new Map();
   for(const p of b.roster)if(lastSeason(p)<state.season){
    const old=BigInt(p.contract.annual),term=contractExits&&pressed(b)?1:preferredTerm(p.age);
    const annual=salaryRequest({suitability:String(q.get(p).toFixed(3)),factor:String(p.salaryFactor),term,kind:'renewal',previous:old});
    due.set(p,{annual,term,old});
   }
   for(const x of due.values())b.wages+=x.annual-x.old;
   while((mustSell(b)||b.expected!==null&&wageCap(b)<b.wages)&&!(atMinimum(b)&&b.freed)){
    let pick=null,saved=0;
    for(const [p,x] of due){
     if(neededInRole(b,p)||holds(b,p))continue;
     const net=Number(x.annual)-lossOf(b,p)/TRANSFER_TERM;
     if(net>saved){pick=p;saved=net;}
    }
    if(!pick)break;
    if(atMinimum(b))b.freed++;
    b.wages-=due.get(pick).annual;due.delete(pick);b.roster.splice(b.roster.indexOf(pick),1);refresh(b);
    pick.sportingClub=pick.owner=pick.contract=null;lapsed++;
   }
   if(payableRenewals&&(b.expected!==null||fundedSignings)&&b.wages>means(b,Math.max(1,...[...due.values()].map(x=>x.term)))){
    const worth=p=>Number(due.get(p).annual)-lossOf(b,p)/TRANSFER_TERM;
    // Season money with these renewals signed; without any, all the cash counts.
    const limit=(...more)=>means(b,Math.max(1,...[...due].filter(([p])=>!out.includes(p)).map(([,x])=>x.term),...more),b.roster.length-out.filter(p=>b.roster.includes(p)).length+more.length);
    const out=[],order=[...due.keys()].map(p=>({p,net:worth(p),opens:opens(b,p)})).sort((x,y)=>x.opens-y.opens||y.net-x.net||x.p.numericId-y.p.numericId).map(x=>x.p);
    for(const p of order){if(b.wages<=limit())break;b.wages-=due.get(p).annual;out.push(p);}
    for(const p of [...out].reverse()){
     if(b.wages+due.get(p).annual<=limit(due.get(p).term)){b.wages+=due.get(p).annual;out.splice(out.indexOf(p),1);continue;}
     due.delete(p);b.roster.splice(b.roster.indexOf(p),1);p.sportingClub=p.owner=p.contract=null;lapsed++;unpayable++;b.gap=true;
    }
    refresh(b);
   }
   if(fundedSignings&&due.size&&b.wages>funded(b))throw Error('renewal beyond the free money');
   for(const [p,x] of due){p.contract=signed(x.annual,x.term,state.season);renewals++;}
   b.leaving=null;
   b.initial=clubCoverage(b.club,b.wages,prizes).currentSpendable;
  }
  for(const p of state.players)p.salaryFactor=await seasonalFactor(seed,p.id,state.season);
 }
 const quotes=new Map();
 for(const p of state.players){
  if(!p.contract&&!fixedContracts)continue;
  const factor=p.salaryFactor??await seasonalFactor(seed,p.id,state.season),old=BigInt(p.contract?.annual??0),term=fixedContracts?preferredTerm(p.age):TRANSFER_TERM;
  const annual=salaryRequest({suitability:String(q.get(p).toFixed(3)),factor:String(factor),term,kind:'transfer',previous:old});
  const input=priceInput(p),later=PRICE.expectedLater(input,TRANSFER_TERM);
  const resale=later?PRICE.playerPrice(later).value*(1-Number(C.sellerFee(1_000_000n,false))/1e6)*(1-expectedRetired(p.age)):0;
  const start=p.academy?.firstSignSeason,early=Number.isSafeInteger(start)&&state.season<start+3;
  quotes.set(p,{old,annual,term,agent:C.agentFee(annual,55,term),early,rate:Number(C.sellerFee(1_000_000n,early))/1e6,years:expectedSeasons(p.age),range:PRICE.playerPrice(input),resale});
 }
 const moved=new Set();
 const replacing=[],exits=[],signings=[];
 // Players released with the penalty while the club's accounts do not balance.
 const release=b=>{
  while(mustSell(b)&&!(atMinimum(b)&&b.freed)){
   let pick=null,saved=0;
   for(const p of b.roster){
    if(moved.has(p)||!quotes.has(p)||neededInRole(b,p)||lastSeason(p)<=state.season||holds(b,p))continue;
    const x=quotes.get(p),left=lastSeason(p)-state.season+1;
    const net=Number(x.old)*(x.years-left/4)-lossOf(b,p)*x.years/TRANSFER_TERM;
    if(net>saved){pick=p;saved=net;}
   }
   if(!pick)return;
   const x=quotes.get(pick),end=lastSeason(pick),due=C.consolidateIndemnity(C.indemnityUnits(x.old,55));
   if(atMinimum(b))b.freed++;
   b.wages+=due-x.old;(pick.rehireBan??={})[b.club.id]=end;
   for(let y=state.season;y<=end;y++)(b.club.penalties??=[]).push({season:y,amount:due,player:pick.numericId});
   b.roster.splice(b.roster.indexOf(pick),1);refresh(b);moved.add(pick);
   pick.sportingClub=pick.owner=pick.contract=null;
   exits.push({player:pick.numericId,club:b.club.id,penalty:due*BigInt(end-state.season+1),annual:x.old,suitability:q.get(pick),age:pick.age});
  }
 };
 let eleven=0,elevenWages=0n;
 const low={count:0,wages:0n}; // freeDepth
 const planned={free:0,bought:0};
 const freeAgents=()=>{
  const free=state.players.filter(p=>!p.contract).sort(best);
  const request=new Map(free.map(p=>{
   const term=p.age<=18?3:quotes.get(p).term;
   return [p,{term,annual:salaryRequest({suitability:String(q.get(p).toFixed(3)),factor:String(p.salaryFactor),term,kind:'free',age:p.age})}];
  }));
  const starters=new Set(),forced=new Set();
  const affordable=(b,strict=false)=>{ // strict: only players in level
   const {min,max}=levelOf(b);
   const risk=pressed(b)?[]:atRisk(b);
   if(pressed(b)||b.roster.length>b.size)return null;
   const spendable=clubCoverage(b.club,b.wages,prizes).currentSpendable,cap=b.initial*80n/100n-b.committed,limit=(spendable<cap?spendable:cap)-kept(b);
   const last=b.top[10]??0,ceiling=ceilingSalary(b.club.status+1);let pick=null,surplus=0,depth=null;
   for(const d of risk)for(const p of free){ // the best one good enough for the club's tier
    if(q.get(p)<ECON.tierBounds[b.club.status][0]||q.get(p)<min)break;
    if(q.get(p)>max||DEPARTMENT_OF.get(p.primaryRole)!==d||!request.has(p)||!reliable(p)||p.rehireBan?.[b.club.id]>=state.season)continue;
    const {annual}=request.get(p);
    if(annual>limit||annual>ceiling||b.expected!==null&&b.wages+annual>wageCap(b))continue;
    planned.free++;return p;
   }
   const minimum=reserveQuality&&b.roster.length>=rosterFloor?reserveMinimum(b.club.status):0;
   const room=risk.length?b.size-1:b.size; // the last place waits for the department at risk
   if(risk.length&&b.roster.length>=b.size)return null;
   for(const p of free){
    if(!request.has(p)||p.rehireBan?.[b.club.id]>=state.season)continue;
    const v=q.get(p),{annual}=request.get(p),x=quotes.get(p);
    if(v<min&&(strict||tooLow(b,v)||pick||depth))break;
    if(v>max||annual>limit||b.expected!==null&&b.wages+annual>wageCap(b))continue;
    if(!depth&&b.roster.length<room&&annual<=ceiling&&v>=minimum)depth=p;
    const holder=b.roles.get(p.primaryRole)?.[(ROLE_SLOTS.get(p.primaryRole)??1)-1];
    if(v<=last||holder&&q.get(holder)>=v)continue;
    const net=gain(b,(v-last)/11)*x.years/TRANSFER_TERM+x.resale-Number(annual)*x.years;
    if(net>surplus){pick=p;surplus=net;}
   }
   if(pick)starters.add(pick);
   return pick??depth;
  };
  const lastResort=b=>{
   const open=free.filter(p=>request.has(p)&&!(p.rehireBan?.[b.club.id]>=state.season)).map(p=>({p,q:q.get(p),annual:request.get(p).annual}));
   const {min,max}=levelOf(b),low=open.filter(x=>x.q<=max&&x.annual<=LOW_WAGE);
   const x=signingLevels?cheapest(low.filter(x=>x.q>=min))??cheapest(low):cheapest(open);
   if(x){forced.add(x.p);eleven++;elevenWages+=x.annual;}
   return x?.p??null;
  };
  // freeDepth: the cheapest free agent that leaves fewer players missing.
  const cheapDepth=(b,below=false)=>{ // below: weaker than the club's level too
   if(pressed(b)||b.roster.length>=b.size)return null;
   const spendable=clubCoverage(b.club,b.wages,prizes).currentSpendable,cap=b.initial*80n/100n-b.committed,limit=spendable<cap?spendable:cap,missing=missingPlayers(b.roster,rosterFloor);
   const {min,max}=levelOf(b);
   const p=cheapest(free.filter(p=>request.has(p)&&q.get(p)<=max&&(below||q.get(p)>=min)&&!(p.rehireBan?.[b.club.id]>=state.season)).map(p=>({p,q:q.get(p),annual:request.get(p).annual}))
    .filter(({p,annual})=>annual<=LOW_WAGE&&annual<=limit&&(b.expected===null||b.wages+annual<=wageCap(b))&&missingPlayers([...b.roster,p],rosterFloor)<missing))?.p??null;
   if(p){low.count++;low.wages+=request.get(p).annual;}
   return p;
  };
  // With fieldEleven the clubs under 11 players choose first, while cheap players are there; with
  // freeDepth those under rosterFloor choose their cheap players next.
  for(let stage=fieldEleven?0:2,any=true;any||stage<2;){
   if(!any)stage=stage===0&&freeDepth?1:2;
   any=false;
   for(const b of buyers){
    if(stage===0&&b.roster.length>=11||stage===1&&b.roster.length>=rosterFloor)continue;
    if(b.gap){ // payableRenewals: refill the formation roles left empty
     const top=ceilingSalary(b.club.status+1),short=role=>(b.roles.get(role)?.length??0)<(ROLE_SLOTS.get(role)??0);
     const p=free.find(p=>request.has(p)&&short(p.primaryRole)&&q.get(p)<=levelOf(b).max&&!tooLow(b,q.get(p))&&!(p.rehireBan?.[b.club.id]>=state.season)&&request.get(p).annual<=top&&b.wages+request.get(p).annual<=means(b,request.get(p).term,b.roster.length+1));
     if(p){
      const {annual,term}=request.get(p);
      p.sportingClub=p.owner=b.club.id;p.contract=signed(annual,term,state.season);delete p.emergency;
      b.wages+=annual;b.committed+=annual;b.roster.push(p);refresh(b);request.delete(p);moved.add(p);any=true;cover++;
      signings.push({player:p.numericId,club:b.club.id,annual,term,suitability:q.get(p),age:p.age,starter:true});
      continue;
     }
    }
    const p=stage===1?cheapDepth(b)??(signingLevels?affordable(b,true)??cheapDepth(b,true):null):affordable(b)??(fieldEleven&&b.roster.length<11?lastResort(b):null);if(!p)continue;
    const {annual,term}=request.get(p);
    p.sportingClub=p.owner=b.club.id;p.contract=signed(annual,term,state.season);
    delete p.emergency;b.wages+=annual;b.committed+=annual;b.roster.push(p);refresh(b);request.delete(p);moved.add(p);any=true;
    signings.push({player:p.numericId,club:b.club.id,annual,term,suitability:q.get(p),age:p.age,starter:starters.has(p),...(forced.has(p)&&{emergency:true,eleven:true})});
    if(forced.has(p))p.emergency=true;
   }
  }
 };
 if(fixedContracts)freeAgents();
 const market=[...quotes.keys()].filter(p=>p.contract).sort(best);
 // Seller's floor (gross price, CC), or null when the player cannot leave.
 const refused=new Set(); // squadDepth: offered at the low price and wanted by nobody
 // squadDepth: youngsters the club could add now, or after selling `p` at `price`.
 const added=(b,p,price=0)=>{
  const x=p&&quotes.get(p);
  return fillable({club:b.club,size:b.roster.length-(p?1:0),missing:missingPlayers(b.roster,rosterFloor,p),target:b.size,wages:b.wages-(x?.old??0n),
   cash:b.club.cash+(x?BigInt(Math.floor(price*(1-x.rate)))-1n:0n),paid:b.paid,cap:b.expected===null?null:wageCap(b),floor:rosterFloor},prizes);
 };
 // Players still missing after those youngsters.
 const leftOut=(b,n,p)=>Math.max(0,missingPlayers(b.roster,rosterFloor,p)-n);
 // squadDepth: who the club offers beyond the ordinary sales, see BALANCE.
 const offer=b=>{
  if(b.offer)return b.offer;
  const o=b.offer={must:null,may:new Set()};
  if(!squadDepth||b.club.debt>0n||b.expected===null||b.depth>=DEPTH_SALES)return o;
  const n=added(b),short=leftOut(b,n),of=b.roster.filter(p=>quotes.has(p)&&!moved.has(p));
  if(short)o.must=of.filter(p=>!refused.has(p)).sort((a,c)=>quotes.get(c).range.value-quotes.get(a).range.value||a.numericId-c.numericId)
   .find(p=>leftOut(b,added(b,p,quotes.get(p).range.low),p)<short)??null;
  else if(b.roster.length+n<b.size)for(const p of of){
   if(q.get(p)<=(b.top[11]??0)||neededInRole(b,p))continue;
   const more=added(b,p,sellerPrice(b,p));
   if(more>=n+2&&!leftOut(b,more,p))o.may.add(p);
  }
  return o;
 };
 // An ordinary sale must not leave missing players the club cannot replace.
 const breaks=(s,p,price)=>squadDepth&&!mustSell(s)&&missingPlayers(s.roster,rosterFloor,p)>missingPlayers(s.roster,rosterFloor)&&leftOut(s,added(s,p,price),p)>0;
 // Ordinary price: what the player is worth to his club, never below the calculator's low price.
 const sellerPrice=(s,p)=>{
  const x=quotes.get(p),replacement=s.roster.length>=s.size?0:Number(ECON.academyCosts[s.club.status]);
  return Math.max(x.range.low,(lossOf(s,p)*x.years/TRANSFER_TERM-Number(x.old)*x.years+replacement+x.resale)/(1-x.rate));
 };
 const floorOf=p=>{
  const s=box.get(p.sportingClub),x=quotes.get(p);
  if(moved.has(p))return null;
  if(offer(s).must===p)return x.range.low;
  if(neededInRole(s,p))return null;
  if(offer(s).may.has(p))return sellerPrice(s,p);
  const going=early(s,p);
  if(!going&&holds(s,p))return null;
  if(atMinimum(s)){
   if(tooWeak(s,p)){ // sold only when the club can pay for an own-tier Academy replacement
    const tier=s.club.status+1,wages=s.wages-x.old+ceilingSalary(tier);
    return s.paid<MAX_PAID&&clubCoverage(s.club,wages,prizes).currentSpendable>=BigInt(ECON.academyCosts[tier-1])?x.range.low:null;
   }
   if(!replacementSales||!mustSell(s)&&!going||s.paid>=MAX_PAID)return null;
   const extra=ceilingSalary(s.club.status+1)-x.old;
   return Math.max(x.range.low,(ECON.academyCosts[s.club.status]+(extra>0n?Number(extra):0)+2)/(1-x.rate));
  }
  if(mustSell(s)||tooWeak(s,p))return breaks(s,p,x.range.low)?null:x.range.low;
  const loss=lossOf(s,p);
  const replacement=s.roster.length>=s.size?0:Number(ECON.academyCosts[s.club.status]);
  if(going)return Math.max(x.range.low,(loss/TRANSFER_TERM-Number(x.old)+replacement)/(1-x.rate));
  const price=sellerPrice(s,p);return breaks(s,p,price)?null:price;
 };
 const floors=new Map(market.map(p=>[p,floorOf(p)]));
 // What a better starter is worth to the buyer over the contract, before the price.
 const worthOf=(b,x,v,last)=>gain(b,(v-last)/11)*x.years/TRANSFER_TERM+x.resale-Number(x.annual)*x.years-Number(x.agent);
 // cashSurplus: the price when the club adds extra money to that worth, or null.
 const beyond=(b,x,floor,worth,limit)=>{
  const above=b.wages+x.annual-b.expected,left=b.extra-(above>0n?above:0n);if(left<0n)return null;
  const rounded=PRICE.salePrice(floor,Math.min(x.range.high,worth+Number(left)));if(rounded===null)return null;
  const price=BigInt(rounded),paid=rounded>worth?BigInt(Math.ceil(rounded-worth)):0n;
  return paid<=left&&price+x.agent+x.annual<=limit?{price,over:paid}:null;
 };
 const trade=async(b,pick,price,over=0n)=>{
  const x=quotes.get(pick),s=box.get(pick.sportingClub),weak=tooWeak(s,pick);
  const starter=q.get(pick)>(s.top[11]??0); // in the seller's best XI
  const fee=C.sellerFee(price,x.early),forced=mustSell(s),depth=offer(s).must===pick?'must':offer(s).may.has(pick)&&(atMinimum(s)||holds(s,pick))?'may':null,replaced=atMinimum(s)&&!depth,going=early(s,pick);
  if(depth)s.depth++;
  b.club.cash-=price+x.agent;s.club.cash+=price-fee;fees+=fee+x.agent;
  b.wages+=x.annual;s.wages-=x.old;b.committed+=price+x.agent+x.annual;
  s.roster.splice(s.roster.indexOf(pick),1);b.roster.push(pick);
  moves.push({player:pick.numericId,seller:s.club.id,buyer:b.club.id,price,low:x.range.low,high:x.range.high,starter,suitability:q.get(pick),age:pick.age,floor:BigInt(Math.round(floors.get(pick))),forced,replaced,weak,...(earlySales&&{early:going}),...(cashSurplus&&{over}),...(squadDepth&&{depth})});
  delete pick.emergency;
  pick.sportingClub=pick.owner=b.club.id;pick.contract=signed(x.annual,x.term,state.season);
  if(replaced){
   const tier=s.club.status+1,id=state.nextNumericId++;
   const p=await academyYoungster(state,s.club,tier,seed,id,s.club.id+':'+state.season+':'+(++s.paid),academyRoles?s.roster:undefined,squadPlanning?leaving(s):undefined,squadDepth);
   s.club.cash-=BigInt(ECON.academyCosts[tier-1]);
   if(s.club.cash<0n)throw Error('replacement not covered by the sale');
   s.wages+=p.contract.annual;q.set(p,suit(p));s.roster.push(p);state.players.push(p);replacing.push(p);
  }
  moved.add(pick);refresh(s);refresh(b);
  for(const p of [...s.roster,...b.roster])if(quotes.has(p))floors.set(p,floorOf(p));
 };
 // Emergency signings left unsold go, as depth, to clubs with a free place for whose tier
 // they are good enough; one player per turn, the best the club can afford.
 const sellWeak=async()=>{
  for(let any=true;any;){
   any=false;
   for(const b of buyers){
    if(pressed(b)||b.depth||b.roster.length>=b.size)continue;
    const spendable=clubCoverage(b.club,b.wages,prizes).currentSpendable,cap=b.initial*80n/100n-b.committed,limit=(spendable<cap?spendable:cap)-kept(b);
    for(const p of market){
     const s=box.get(p.sportingClub);
     if(!s||s===b||!tooWeak(s,p)||q.get(p)>levelOf(b).max||tooLow(b,q.get(p))||q.get(p)<ECON.tierBounds[b.club.status][0]||p.rehireBan?.[b.club.id]>=state.season)continue;
     const floor=floorOf(p);if(floor===null)continue;
     const x=quotes.get(p),rounded=PRICE.salePrice(floor,x.range.high);if(rounded===null)continue;
     const at=BigInt(rounded);
     if(at+x.agent+x.annual>limit||b.expected!==null&&b.wages+x.annual>wageCap(b))continue;
     await trade(b,p,at);any=true;break;
    }
   }
  }
 };
 // squadPlanning: purchases for a department at risk, one player per turn, the best the club can
 // afford at the seller's floor.
 if(squadPlanning)for(let any=true;any;){
  any=false;
  for(const b of buyers){
   if(pressed(b)||b.depth||b.roster.length>b.size)continue;
   const risk=atRisk(b);if(!risk.length)continue;
   const spendable=clubCoverage(b.club,b.wages,prizes).currentSpendable,cap=b.initial*80n/100n-b.committed,limit=(spendable<cap?spendable:cap)-kept(b);
   const [lo,hi]=ECON.tierBounds[b.club.status],cost=BigInt(ECON.academyCosts[b.club.status]),top=ceilingSalary(b.club.status+1);
   for(const p of market){
    if(q.get(p)<=lo+(hi-lo)/3||tooLow(b,q.get(p)))break;
    if(q.get(p)>levelOf(b).max)continue;
    const floor=floors.get(p);
    if(floor===null||p.sportingClub===b.club.id||!risk.includes(DEPARTMENT_OF.get(p.primaryRole))||!reliable(p)||p.rehireBan?.[b.club.id]>=state.season)continue;
    const x=quotes.get(p),rounded=PRICE.salePrice(floor,x.range.high);if(rounded===null)continue;
    const at=BigInt(rounded);
    if(at+x.agent>cost||x.annual>top||at+x.agent+x.annual>limit||b.expected!==null&&b.wages+x.annual>wageCap(b))continue;
    await trade(b,p,at);planned.bought++;any=true;break;
   }
  }
 }
 for(let traded=true;traded;){
  traded=false;
  for(const b of buyers){
   if(pressed(b)||b.depth||b.roster.length>b.size)continue; // one place over target, as C1's replacement slot
   if(b.roster.length===b.size&&atRisk(b).length)continue; // squadPlanning: that place is for the department at risk
   const spendable=clubCoverage(b.club,b.wages,prizes).currentSpendable,cap=b.initial*80n/100n-b.committed,limit=(spendable<cap?spendable:cap)-kept(b);
   const last=b.top[10]??0,level=levelOf(b);
   let pick=null,surplus=0,price=0n,over=0n,spare=null;
   for(const p of market){
    const v=q.get(p);
    if(v<=last||v<level.min&&(tooLow(b,v)||pick||spare))break;
    if(v>level.max)continue;
    const floor=floors.get(p);
    if(floor===null||p.sportingClub===b.club.id||p.rehireBan?.[b.club.id]>=state.season)continue;
    const holder=b.roles.get(p.primaryRole)?.[(ROLE_SLOTS.get(p.primaryRole)??1)-1];
    if(holder&&q.get(holder)>=v)continue;
    const x=quotes.get(p),worth=worthOf(b,x,v,last),ceiling=Math.min(x.range.high,worth);
    if(ceiling-floor<=surplus){
     if(b.extra>0n&&!pick){const at=beyond(b,x,floor,worth,limit);if(at){spare??={p,...at};}}
     continue;
    }
    const rounded=PRICE.salePrice(floor,ceiling);
    if(rounded===null)continue;
    const at=BigInt(rounded);
    if(at+x.agent+x.annual>limit||b.expected!==null&&b.wages+x.annual>wageCap(b))continue;
    pick=p;surplus=ceiling-floor;price=at;
   }
   if(!pick&&spare){pick=spare.p;price=spare.price;over=spare.over;}
   if(!pick)continue;
   b.extra-=over;await trade(b,pick,price,over);traded=true;
  }
  if(squadDepth&&!traded)for(const b of buyers){ // nobody took these players: the clubs offer the next ones
   const p=offer(b).must;if(!p)continue;
   refused.add(p);b.offer=null;for(const x of b.roster)if(quotes.has(x))floors.set(x,floorOf(x));
   if(offer(b).must)traded=true;
  }
 }
 const rich=[...box.values()].filter(b=>cashSurplus&&surplusOfStart.get(b)>0n);
 const idle={pressed:0,full:0,reserved:0,noBetter:0,notForSale:0,priceTop:0,tooDear:0,money:0};
 for(const b of rich){
  if(pressed(b)){idle.pressed++;continue;}
  if(b.roster.length>b.size){idle.full++;continue;}
  if(b.roster.length===b.size&&atRisk(b).length){idle.reserved++;continue;}
  const last=b.top[10]??0;let reached=0;
  for(const p of market){
   const v=q.get(p);if(v<=last||tooLow(b,v))break;
   if(v>levelOf(b).max)continue;
   const holder=b.roles.get(p.primaryRole)?.[(ROLE_SLOTS.get(p.primaryRole)??1)-1];
   if(p.sportingClub===b.club.id||p.rehireBan?.[b.club.id]>=state.season||holder&&q.get(holder)>=v)continue;
   const floor=floors.get(p),x=quotes.get(p);
   const step=floor===null?1:floor>x.range.high?2:floor>worthOf(b,x,v,last)+Number(b.extra)?3:4;
   if(step>reached)reached=step;
  }
  idle[['noBetter','notForSale','priceTop','tooDear','money'][reached]]++;
 }
 let weakKept=null;
 if(rosterFloor){
  await sellWeak();
  // Why the remaining emergency signings below their club's tier were not sold.
  weakKept={pressed:0,role:0,replacement:0,noBuyer:0};
  for(const b of box.values())for(const p of b.roster)if(p.emergency&&q.get(p)<ECON.tierBounds[b.club.status][0])
   weakKept[pressed(b)?'pressed':neededInRole(b,p)?'role':floorOf(p)===null?'replacement':'noBuyer']++;
 }
 if(contractExits){for(const b of buyers)release(b);freeAgents();}
 const surplus=cashSurplus?{clubs:rich.length,available:[...surplusOfStart.values()].reduce((t,x)=>t+x,0n),idle,left:new Map([...box].map(([id,b])=>[id,b.extra]))}:undefined;
 return {moves,fees,exits,signings,renewals,lapsed,unpayable,cover,eleven,elevenWages,low,replacing,weakKept,planned,surplus,levels,leavers:squadPlanning?new Map([...box].map(([id,b])=>[id,leaving(b)])):undefined,paid:new Map([...box].map(([id,b])=>[id,b.paid]))};
}
async function hashText(seed,domain,keys){
 const b=await C.streamDigest(seed,domain,keys,0);
 return Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
}
function newPlayerFromCanonical(raw,club,numericId,tier){
 return {
  numericId,id:'academy:'+club.id+':'+numericId,age:16,
  primaryRole:raw.primary_position,secondaryRoles:raw.secondary_positions,
  attributes:raw.attributes,developmentAptitude:raw.development_aptitude,
  nationality:raw.nationality,secondaryNationality:raw.secondary_nationality??null,
  initialSuitability:calculatePositionSuitability(raw.attributes,raw.primary_position,'70-30'),
  owner:club.id,sportingClub:club.id,originTier:tier,active:true,
  contract:null,privateProgression:null,retirementAge:null,
 };
}

// ---- top-level: run N seasons over a loaded S0 state, return per-season metrics ----
// The defaults are the calibration baseline: prizes 'tens' with relegationRisk, the transfer market priced
// with the shared calculator, forced sales for clubs in debt, the C1 contract rules,
// replacement sales, contract exits, the roster floor of 18, prizes expected in the current
// division, payable renewals, the eleven-player rule, the Academy department choice,
// squad planning, spread reserves, prudent wages, funded signings, cash surplus, squad depth (see BALANCE),
// cheap free agents (see LOW_WAGE), reserve quality (see reserveMinimum), signing levels (see
// levelRange), the relegation clause (see RELEGATION_CUT) and the recalibrated salary requests
// (see recalibratedBase).
// Comparison arms: recalibratedSalaries:false (the baseline before that curve, 30 Dec 2026; turning
// relegationClause off turns it off too, and every earlier baseline below needs it off),
// relegationClause:false (the baseline before that rule, 29 Dec 2026; turning
// signingLevels off turns it off too, and every earlier baseline below needs it off),
// signingLevels:false (the baseline before that rule, 29 Dec 2026; turning
// freeDepth or fieldEleven off turns it off too, and every earlier baseline below needs it off),
// reserveQuality:false (the baseline before that rule, 29 Dec 2026; turning
// squadDepth off turns it off too, and every earlier baseline below needs it off), freeDepth:false
// (the baseline before that rule, 28 Dec 2026; turning squadDepth
// or fieldEleven off turns it off too), prizes:'round' with squadDepth:false (the baseline before those two, 27 Dec
// 2026; the baselines below need 'round' unless they set another curve, and squadDepth off),
// cashSurplus:false (the baseline before that rule; also turns squadDepth off, 27 Dec 2026; every earlier
// baseline below needs it off too), prizes:'B-overlap' (the baseline before the round prizes, 27 Dec 2026; also
// turns relegationRisk off; the earlier baselines below need it too, unless they set another
// curve), relegationRisk:false (round prizes alone), fundedSignings:false (the baseline before that rule, 27 Dec 2026; the
// earlier baselines below need it off too), prizes:'B' (the baseline before the overlapping
// divisions, 24 Dec 2026; earlier baselines below need it too), allowUpgrades:false (R4 upgrade rule off), prudentUpgrades:true
// (three-season cover for upgrades), forcedSales:false (free market; also turns replacement
// sales and contract exits off), prudentWages:false (the baseline before that rule; the
// earlier baselines below need it off too), squadPlanning:false with spreadReserves:false
// (the baseline before those two rules), academyRoles:false with spreadReserves:false (the baseline before
// the department choice; also turns squadPlanning off), rosterFloor:0 with
// currentPrizes:false and payableRenewals:false (the baseline before the roster and renewal
// rules; also turns fieldEleven, academyRoles, squadPlanning, spreadReserves,
// prudentWages, fundedSignings and cashSurplus off),
// fixedContracts:false with replacementSales:false (the baseline before the contract
// rules; also turns contract exits and the ten later rules off), parachute:true (rule
// under test, see parachutes), earlySales:true (rule under test, see transferMarket),
// transfers:false (static market, which turns all of these off) and prizes:'C1-split'
// (former C1-shaped split of the same pools; static market, because transfer prices are
// not measured on it).
export async function runForward(state0,seasons,{onSeason,allowUpgrades=true,prudentUpgrades=false,prizes='tens',transfers=prizes in SLOPES,forcedSales=transfers,replacementSales=forcedSales,fixedContracts=transfers,contractExits=forcedSales&&fixedContracts,rosterFloor=fixedContracts?18:0,currentPrizes=fixedContracts,parachute=false,payableRenewals=fixedContracts,fieldEleven=rosterFloor>0,academyRoles=payableRenewals,squadPlanning=academyRoles,spreadReserves=payableRenewals,earlySales=false,prudentWages=payableRenewals&&rosterFloor>0,fundedSignings=payableRenewals,relegationRisk=PER_RANK.has(prizes),cashSurplus=prudentWages&&fundedSignings,squadDepth=cashSurplus&&squadPlanning,freeDepth=squadDepth&&fieldEleven,reserveQuality=squadDepth,signingLevels=freeDepth&&fieldEleven,relegationClause=signingLevels,recalibratedSalaries=relegationClause}={}){
 if(relegationClause&&!fixedContracts)throw Error('the relegation clause needs the contract rules');
 if(signingLevels&&!(freeDepth&&fieldEleven))throw Error('the signing levels rule needs the cheap free agents and eleven-player rules');
 if(reserveQuality&&!squadDepth)throw Error('the reserve quality rule needs the squad depth rule');
 if(freeDepth&&!(squadDepth&&fieldEleven))throw Error('the cheap free agents rule needs the squad depth rule');
 if(squadDepth&&!(cashSurplus&&squadPlanning))throw Error('the squad depth rule needs the baseline market rules');
 if(cashSurplus&&!(prudentWages&&fundedSignings))throw Error('the cash surplus rule needs prudent wages and funded signings');
 if(prudentWages&&!(payableRenewals&&rosterFloor))throw Error('prudent wages need payable renewals and the roster floor');
 if(fundedSignings&&!payableRenewals)throw Error('funded signings need payable renewals');
 if(earlySales&&!(payableRenewals&&replacementSales))throw Error('early sales need payable renewals and replacement sales');
 if(squadPlanning&&!academyRoles)throw Error('squad planning needs the Academy department choice');
 if(spreadReserves&&!payableRenewals)throw Error('spread reserves need payable renewals');
 if(fieldEleven&&!rosterFloor)throw Error('the eleven-player rule needs the roster floor');
 if(payableRenewals&&!fixedContracts)throw Error('payable renewals need the contract rules');
 if(rosterFloor&&!fixedContracts)throw Error('the roster floor needs the contract rules');
 if(fixedContracts&&!transfers)throw Error('contract rules need the transfer market');
 if(contractExits&&!fixedContracts)throw Error('contract exits need the contract rules');
 if((replacementSales||contractExits)&&!forcedSales)throw Error('rules for clubs in debt need forced sales');
 if(forcedSales&&!transfers)throw Error('forced sales need the transfer market');
 if(!DOMESTIC[prizes]&&prizes!=='C1-split')throw Error('unknown prize curve '+prizes);
 if(transfers&&!SLOPES[prizes])throw Error('no measured prize gains for prize curve '+prizes);
 const seed=Number(state0.seed);
 // working copy
 const state={seed,season:1,clubs:state0.clubs.map(c=>({...c,cash:BigInt(c.cash),debt:BigInt(c.debt),held:0n,claims:[]})).filter(c=>c.active),
  players:state0.players.filter(p=>p.active).map(p=>({...p,attributes:{...p.attributes},privateProgression:structuredClone(p.privateProgression),...(p.contract&&{contract:{...p.contract}})})),
  nextNumericId:Math.max(...state0.players.map(p=>p.numericId))+1};
 recalibrated=recalibratedSalaries;
 if(recalibratedSalaries)recalibrateOpening(state);
 // assign retirement ages conditioned on current age
 for(const p of state.players)p.retirementAge=await drawRetirementAge(seed,p.numericId,p.age);
 // per-club steady-state roster target = S0 active roster size
 const target=new Map();
 for(const p of state.players){target.set(p.sportingClub,(target.get(p.sportingClub)||0)+1);}
 const metrics=[];
 let cups=openingCups(state0);const coefficients=new Map();
 const pdraw=syntheticDraw(seed,'forward-progression');
 for(let season=1;season<=seasons;season++){
  state.season=season;setCupFloors(state.clubs,cups,prizes);
  // 1) progression (R2) for all active players
  for(const p of state.players)await progressOneSeason(p,pdraw);
  // 2) aging + R3 retirement
  let retirements=0;const survivors=[];
  for(const p of state.players){p.age+=1;if(p.age>=p.retirementAge){retirements++;}else survivors.push(p);}
  state.players=survivors;
  // 3) R4 academy intake per club
  const rosters=new Map();for(const p of state.players){if(p.sportingClub===null)continue;if(!rosters.has(p.sportingClub))rosters.set(p.sportingClub,[]);rosters.get(p.sportingClub).push(p);}
  if(relegationRisk)setRelegationRisk(state.clubs,c=>clubStrength(rosters.get(c.id)||[]));
  const market=transfers?await transferMarket(state,rosters,target,seed,prizes,{forcedSales,replacementSales,contractExits,fixedContracts,rosterFloor,payableRenewals,fieldEleven,academyRoles,squadPlanning,spreadReserves,earlySales,prudentWages,fundedSignings,cashSurplus,squadDepth,freeDepth,reserveQuality,signingLevels}):null;
  let intake=market?.replacing.length??0,upgrades=0,lowerTier=0,academySpend=(market?.replacing??[]).reduce((t,p)=>t+BigInt(ECON.academyCosts[p.originTier-1]),0n);
  const paid=new Map();
  for(const club of state.clubs){
   const roster=rosters.get(club.id)||[];
   const {added,upgrades:up,spend,paid:extra,lower}=await academyIntake(state,club,roster,target.get(club.id)||roster.length,seed,{allowUpgrades,prudentUpgrades,academyRoles,prudentFloor:prudentWages?rosterFloor:0,leaving:market?.leavers?.get(club.id),prizes,paid:market?.paid.get(club.id)??0,extra:market?.surplus?.left.get(club.id)??0n,squadDepth});
   upgrades+=up;lowerTier+=lower;academySpend+=spend;paid.set(club.id,extra);
   for(const np of added){state.players.push(np);roster.push(np);}
   rosters.set(club.id,roster);
   intake+=added.length;
  }
  const emergency=rosterFloor?await emergencyIntake(state,rosters,rosterFloor,seed,prizes,paid,fieldEleven,academyRoles,market.leavers,fundedSignings,squadDepth,market.levels):null;
  if(emergency){intake+=emergency.academy.length;academySpend+=emergency.spend;market.signings.push(...emergency.signings);}
  // 4) wages: the signed salary with fixedContracts; otherwise the former baseline's yearly
  // recompute (R2 growth feeds salary; renewal ratchets upward)
  let wageSink=0n;const wageByClub=new Map(),clause={contracts:0,reduced:0,saved:0n};
  const clubNow=relegationClause?new Map(state.clubs.map(c=>[c.id,c])):null;
  for(const p of state.players){
   if(!p.contract)continue;
   const factor=p.salaryFactor??await seasonalFactor(seed,p.id,season);p.salaryFactor=factor;
   const annual=fixedContracts?BigInt(p.contract.annual):salaryRequest({suitability:String(suit(p).toFixed(3)),factor:String(factor),term:p.contract.term??3,kind:'renewal',previous:BigInt(p.contract.annual??0)});
   p.contract.annual=annual;wageSink+=annual;
   if(relegationClause){ // new contracts of this season; in season 1 the opening ones too
    if((season===1||p.contract.startSeason===season)&&clubNow.get(p.sportingClub).division===1)p.contract.full=annual;
    if(p.contract.full!==undefined){clause.contracts++;if(annual<p.contract.full){clause.reduced++;clause.saved+=p.contract.full-annual;}}
   }
   wageByClub.set(p.sportingClub,(wageByClub.get(p.sportingClub)||0n)+annual);
  }
  // 5) play the season, then credit its rewards (rights) to cash
  const strengths=new Map(state.clubs.map(c=>[c.id,clubStrength(rosters.get(c.id)||[])/11]));
  const close=await playSeason({seed,season,clubs:state.clubs,cups,strengths});
  const dom=domesticIssuance(close,prizes),cup=cupIssuance(close,prizes);
  const next=nextMembership(close),aid=parachute?parachutes(state.clubs,next.division,dom,cup,season):null;
  let issuance=0n;const earned=[];
  for(const club of state.clubs){
   const got=(dom.get(club.id)||0n)+(cup.get(club.id)||0n);
   issuance+=got;club.cash+=got;club.prizes=[got,...(club.prizes??[])].slice(0,3);
   const help=aid?.get(club.id)??0n;
   if(help){issuance+=help;club.cash+=help;club.locked=(club.locked??0n)+help;}
   if(currentPrizes){const x={division:club.division,tier:club.status,got};earned.push(x);club.earned=[x,...(club.earned??[])].slice(0,3);}
  }
  // 6) rollover (certified): reclassify carried claims to old, book current wage
  //    obligations as debt, then settle with C.paymentPlan (old-by-due, then current).
  const dueAt=C.instant(season,56);
  let paidTotal=0n,penaltySink=0n;
  for(const club of state.clubs){
   for(const x of club.claims)x.kind='old';
   const w=wageByClub.get(club.id)||0n;if(cashSurplus)club.lastWages=w;
   if(w>0n){club.claims.push({id:'w:'+season+':'+club.id,kind:'current',due:dueAt,amount:w});club.debt+=w;}
   // Release penalties due this season rank with the season's wages.
   for(const x of club.penalties??[])if(x.season===season){club.claims.push({id:'i:'+season+':'+x.player,kind:'current',due:dueAt,amount:x.amount});club.debt+=x.amount;penaltySink+=x.amount;}
   if(club.penalties)club.penalties=club.penalties.filter(x=>x.season>season);
   const plan=C.paymentPlan(club.cash,club.held,club.claims.map(x=>({id:x.id,kind:x.kind,due:x.due,amount:x.amount})));
   const by=new Map(plan.paid.map(x=>[x.id,x.amount]));
   for(const x of club.claims){const p=by.get(x.id)||0n;x.amount-=p;club.debt-=p;paidTotal+=p;}
   club.cash=plan.cash;
   if(club.locked)club.locked=season>=club.parachute.until?0n:club.locked<club.cash?club.locked:club.cash;
   club.claims=club.claims.filter(x=>x.amount>0n);
  }
  // 7) metrics
  const clubById=new Map(state.clubs.map(c=>[c.id,c]));
  const contracted=state.players.filter(p=>p.contract),suits=contracted.map(suit);
  const cashes=state.clubs.map(c=>c.cash);
  const unpaid=state.clubs.reduce((a,c)=>a+c.claims.reduce((t,x)=>t+x.amount,0n),0n);
  if(recalibrated!==recalibratedSalaries)throw Error('runs with different salary curves overlap in one process');
  metrics.push(seasonMetrics({season,players:contracted.length,retirements,intake,upgrades,academySpend,
   issuance,wageSink,wagesPaid:paidTotal,unpaidWages:unpaid,meanSuit:suits.reduce((a,b)=>a+b,0)/suits.length,
   totalCash:state.clubs.reduce((a,c)=>a+c.cash,0n),totalDebt:state.clubs.reduce((a,c)=>a+c.debt,0n),
   insolvent:state.clubs.filter(c=>c.debt>0n).length,giniCash:gini(cashes),
   ...(market&&{transfers:market.moves.length,transferVolume:String(market.moves.reduce((t,x)=>t+x.price,0n)),transferFees:String(market.fees)}),
   ...(replacementSales&&{replacements:market.replacing.length}),
   ...(fixedContracts&&{renewals:market.renewals,lapsed:market.lapsed,signings:market.signings.length,freeAgents:state.players.length-contracted.length}),
   ...(fieldEleven&&{eleven:market.eleven+emergency.eleven,elevenLate:emergency.eleven,elevenWages:String(market.elevenWages+emergency.elevenWages)}),
   ...(payableRenewals&&{unpayable:market.unpayable,cover:market.cover}),
   ...(squadPlanning&&{planned:market.planned}),
   ...(earlySales&&{early:market.moves.filter(x=>x.early).length,earlyVolume:String(market.moves.reduce((t,x)=>t+(x.early?x.price:0n),0n))}),
   ...(cashSurplus&&{surplus:{clubs:market.surplus.clubs,available:String(market.surplus.available),idle:market.surplus.idle,bought:market.moves.filter(x=>x.over>0n).length,
    over:String(market.moves.reduce((t,x)=>t+x.over,0n)),wages:String(state.clubs.reduce((t,c)=>{const x=(wageByClub.get(c.id)||0n)-(expectedPrizes(c)??0n);return t+(market.surplus.left.get(c.id)>0n&&x>0n?x:0n);},0n))}}),
   ...(squadDepth&&{depth:{must:market.moves.filter(x=>x.depth==='must').length,may:market.moves.filter(x=>x.depth==='may').length,volume:String(market.moves.reduce((t,x)=>t+(x.depth?x.price:0n),0n)),
    lowerTier,balanced:state.clubs.filter(c=>!missingPlayers(rosters.get(c.id)??[],rosterFloor)).length}}),
   ...(freeDepth&&{cheapFree:{signings:market.low.count,wages:String(market.low.wages)}}),
   ...(signingLevels&&{levels:{signedBelow:market.signings.filter(x=>x.suitability<market.levels.get(x.club).min).length,signedAbove:market.signings.filter(x=>x.suitability>market.levels.get(x.club).max).length,
    boughtBelow:market.moves.filter(x=>x.suitability<market.levels.get(x.buyer).min).length,boughtAbove:market.moves.filter(x=>x.suitability>market.levels.get(x.buyer).max).length,
    cashYoungsters:emergency.beyondLevel.youngsters,last:emergency.beyondLevel.last,lastWages:String(emergency.beyondLevel.lastWages)}}),
   ...(relegationClause&&{clause:{contracts:clause.contracts,reduced:clause.reduced,saved:String(clause.saved)}}),
   ...(contractExits&&{exits:market.exits.length,penaltySink:String(penaltySink)}),
   ...(aid&&{parachutes:aid.size,parachutePaid:String([...aid.values()].reduce((a,b)=>a+b,0n)),locked:String(state.clubs.reduce((t,c)=>t+(c.locked??0n),0n))}),
   ...(emergency&&{emergencyFree:emergency.signings.length,emergencyAcademy:emergency.academy.length,emergencyLowerTier:emergency.academy.filter(x=>x.tier>x.own).length,
    emergencyClaimed:emergency.academy.filter(x=>x.claimed).length,stillShort:emergency.short,shortWhy:emergency.shortWhy,weakSales:market.moves.filter(x=>x.weak).length,weakKept:market.weakKept,weakUnsold:state.players.filter(p=>p.emergency&&p.contract&&suit(p)<ECON.tierBounds[clubById.get(p.sportingClub).status][0]).length})}));
  // 8) next season: divisions, cup places and club tiers
  const detail={close,moves:market?.moves??[],exits:market?.exits??[],signings:market?.signings??[],clubs:state.clubs.map(c=>({id:c.id,division:c.division,status:c.status,strength:strengths.get(c.id),wages:wageByClub.get(c.id)||0n,size:(rosters.get(c.id)??[]).length,coverage:roleCoverage(rosters.get(c.id)??[]),cash:c.cash,debt:c.debt,prize:(dom.get(c.id)||0n)+(cup.get(c.id)||0n),...(aid&&{parachute:aid.get(c.id)??0n,locked:c.locked??0n})}))};
  const statuses=nextStatuses(close,coefficients);
  for(const c of state.clubs){c.division=next.division.get(c.id);c.status=statuses.get(c.id);}
  if(relegationClause){const at=new Map(state.clubs.map(c=>[c.id,c.division]));for(const p of state.players)if(p.contract?.full!==undefined)p.contract.annual=clauseSalary(p.contract.full,at.get(p.sportingClub));}
  if(currentPrizes)setOutlooks(state.clubs,earned);
  cups=next.cups;
  if(onSeason)onSeason(metrics[metrics.length-1],detail);
 }
 return {metrics,state};
}

function seasonMetrics(m){return {...m,issuance:m.issuance.toString(),academySpend:m.academySpend.toString(),wageSink:m.wageSink.toString(),wagesPaid:m.wagesPaid.toString(),unpaidWages:m.unpaidWages.toString(),totalCash:m.totalCash.toString(),totalDebt:m.totalDebt.toString(),meanSuit:+m.meanSuit.toFixed(3),giniCash:+m.giniCash.toFixed(4)};}
function gini(values){
 const v=values.map(Number).sort((a,b)=>a-b);const n=v.length;if(n===0)return 0;
 let cum=0;for(let i=0;i<n;i++)cum+=(2*(i+1)-n-1)*v[i];
 const sum=v.reduce((a,b)=>a+b,0);return sum===0?0:cum/(n*sum);
}
