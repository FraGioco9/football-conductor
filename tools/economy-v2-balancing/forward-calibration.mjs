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
const {calculatePositionSuitability,ATTRIBUTES}=await B('players-generator-core.mjs');
const {createNumericalProgressionRuleset}=await B('domain/progression/numerical-rules.ts');
const {applyAttributeXP}=await B('domain/progression/attribute-xp.ts');
const {planSportingExperience}=await S('neutral-maturation-adapter.ts');
const {planDailyProgressionAllocations}=await S('daily-adapter.ts');
const {syntheticDraw,initializeSynthetic,generateAcademyCandidate}=await S('canonical-adapters.mjs');
const {seasonalFactor}=await S('genesis.mjs');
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

// ---- prize curve B: calibration BASELINE split (owner decision, 22 Dec 2026) ----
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
function domesticB(rows){
 const d=PRIZES_B.d1,w=(pool,weight)=>C.weighted(pool,rows.map(x=>({id:x.id,rank:x.rank,weight:weight(x)}))).alloc;
 return [rows.map(x=>({id:x.id,amount:d.participation/16n})),w(d.points,x=>BigInt(x.points)),w(d.placement,x=>BigInt(17-x.rank)**d.exponent)];
}
export function cupPrizesB(cup){
 const {match,band}=PRIZES_B.cups[cup.id];
 return cup.rows.map(x=>({id:x.id,amount:band[x.band]+match*BigInt(x.leagueWins)+match/2n*BigInt(x.leagueDraws)}));
}
// Guaranteed yearly income used by the coverage guard.
const guaranteed=(division,prizes)=>prizes==='B'&&division===1?PRIZES_B.d1.participation/16n:C.participation(division);

// ---- economy: issuance distribution by season results ----
// Rewards follow the played season: real table points and final league rank.
function domesticIssuance(close,prizes){
 const issue=new Map();
 for(const t of close.domestic){
  const division=Number(t.id.at(-1));
  if(prizes==='B'&&division===1){for(const x of domesticB(t.rows).flat())issue.set(x.id,(issue.get(x.id)||0n)+x.amount);continue;}
  const r=C.domesticRewards(division,t.rows.map(x=>({id:x.id,rank:x.rank,points:BigInt(x.points)})));
  const streams=[r.participation,r.points.alloc,r.placement.alloc].map(x=>division===1?scaleStreamD1(x):x); // D1 500M baseline
  for(const x of streams.flat())issue.set(x.id,(issue.get(x.id)||0n)+x.amount);
 }
 return issue;
}
function cupIssuance(close,prizes){
 const issue=new Map();
 for(const cup of close.cups)for(const x of prizes==='B'?cupPrizesB(cup):C.cupRewards(cup.id,cup.rows.map(({id,rank,band})=>({id,rank,band}))).alloc)issue.set(x.id,(issue.get(x.id)||0n)+x.amount);
 return issue;
}

// ---- certified financial-health guard (mirror of lifecycle coverage/guardIngress) ----
// O0 = current obligations (this coming season's roster wages), G0 = guaranteed
// participation; O1/G1 = next-season forecast (static market => same roster wages)
// plus the S+1 D2 stress input. Returns the C.coverage verdict for the club.
function clubCoverage(club,division,wageForecast,prizes){
 const G0=guaranteed(division,prizes);
 const G1=G0+C.participation(2); // + S+1 D2 stress (nextActive)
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
const MAX_PAID=4;
// C1 conservative salary plan: one salary at the tier ceiling and top factor.
const ceilingSalary=tier=>C.salaryRequest({suitability:String(ECON.tierBounds[tier-1][1]),factor:'1.15',term:3,kind:'academy',age:16});
// Release penalties falling due this season (contractExits arm; none in the baseline).
const penaltiesDue=(club,season)=>(club.penalties??[]).reduce((t,x)=>x.season===season?t+x.amount:t,0n);
async function academyYoungster(state,club,tier,seed,numericId,slot){
 // Certified triangular intra-band draw (mirror of runtime.mjs academyPrepared):
 // always inside the bought tier's band, lower values more likely.
 const [lo,hi]=ECON.tierBounds[tier-1];const n=hi-lo+1;
 let draw=await C.bounded(seed,'academy-tier-target',[slot],0,n*(n+1)/2),targetQ=lo;
 while(draw>=hi-targetQ+1){draw-=hi-targetQ+1;targetQ++;}
 const seedText=await hashText(seed,'academy',[club.id,state.season,numericId]);
 const p=newPlayerFromCanonical(generateAcademyCandidate(club.id,targetQ,seedText),club,numericId,tier);
 // Retirement age is drawn at entry (R3), so intake is not retired next season.
 p.retirementAge=await drawRetirementAge(seed,numericId,p.age);
 p.privateProgression=await initializeSynthetic(p,{originGeneration:'academy:'+state.season,playerId:numericId},seed);
 const factor=await seasonalFactor(seed,p.id,state.season);p.salaryFactor=factor;
 const annual=C.salaryRequest({suitability:String(suit(p).toFixed(3)),factor:String(factor),term:3,kind:'academy'});
 p.contract={annual,term:3,startSeason:state.season};p.academy={firstSignSeason:state.season};
 return p;
}
async function academyIntake(state,club,roster,target,seed,{allowUpgrades=true,prudentUpgrades=false,prizes,paid=0}={}){
 const added=[];let wageForecast=penaltiesDue(club,state.season),free=false,extra=paid,committed=0n,upgrades=0,spend=0n;
 for(const p of roster)if(p.contract)wageForecast+=BigInt(p.contract.annual);
 const initial=clubCoverage(club,club.division,wageForecast,prizes).currentSpendable;
 const plan=tier=>BigInt(ECON.academyCosts[tier-1])+ceilingSalary(tier);
 // Prudent rule (diagnostic arm): cash net of debt, plus three seasons of expected prizes
 // (mean of the club's last three, or only the guaranteed part before any is known),
 // must cover the price and three seasons of wages including the new player.
 const past=club.prizes??[];
 const expected=past.length?past.reduce((a,b)=>a+b,0n)/BigInt(past.length):guaranteed(club.division,prizes);
 const prudent=tier=>{const price=BigInt(ECON.academyCosts[tier-1]);return club.cash-club.debt+3n*expected>=price+3n*(wageForecast+plan(tier)-price);};
 while(roster.length+added.length<target&&roster.length+added.length<ECON.physicalCap){
  const own=club.status+1;
  const canUpgrade=allowUpgrades&&own>1&&extra<MAX_PAID&&plan(own-1)<=clubCoverage(club,club.division,wageForecast,prizes).currentSpendable&&committed+plan(own-1)<=initial*80n/100n&&(!prudentUpgrades||prudent(own-1));
  const tier=canUpgrade?own-1:own,isFree=!canUpgrade&&!free;
  if(!canUpgrade&&!isFree&&extra>=MAX_PAID)break;
  const cost=isFree?0n:BigInt(ECON.academyCosts[tier-1]);
  const numericId=state.nextNumericId++;
  const slot=club.id+':'+state.season+':'+(isFree?'free':String(extra+1));
  const p=await academyYoungster(state,club,tier,seed,numericId,slot);
  const annual=p.contract.annual;
  if(isFree)free=true; // one free own-tier introduction per season is always allowed
  else{
   const cv=clubCoverage(club,club.division,wageForecast+annual,prizes);
   if(cv.status!=='COVERED'||cv.currentSpendable<cost){state.nextNumericId--;break;}
   club.cash-=cost;spend+=cost;extra++;committed+=canUpgrade?plan(tier):cost+annual;if(canUpgrade)upgrades++;
  }
  wageForecast+=annual;added.push(p);
 }
 return {added,upgrades,spend};
}

// ---- transfer market: calibration BASELINE (owner decision, 22 Dec 2026; needs prize
// curve B). Final parameter approval stays in Phase C ----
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
// Two arms under test, both off in the baseline:
// replacementSales: a club forced to sell may do it at its roster minimum when it signs an
// own-tier Academy player at once. The sale, net of the fee, must pay the Academy price
// and any extra salary; the signing counts as one of its MAX_PAID introductions.
// contractExits: contracts run out. An expired one is renewed for one season when the club
// is under pressure (debt, or expected prizes below wages) and for its usual length
// otherwise. A club that would be forced to sell can also part with players: for nothing at
// expiry (before the market), or with the C1 penalty (C.indemnityUnits, 25% of the salary
// of every remaining season, due season by season) after trying to sell them. It does so
// only when the salary saved over the market horizon exceeds the penalty and the prizes
// lost, best saving first, keeping the formation roles; at the roster minimum only one
// player a season can leave, whose place goes to the free Academy player. Other clubs may
// then sign him for a salary alone, under the market's guards; the rest leave the game.
// Salaries are still repriced every season as in the baseline.
const ROLE_SLOTS=CFG.formation.reduce((m,x)=>m.set(x,(m.get(x)||0)+1),new Map());
const TRANSFER_TERM=3;
export const MARKET_SLOPE=Object.freeze({
 1:{from:-12,step:3,m:[1.01,2.03,3.45,6.76,11.57,22.65,27.34,26.51]},
 2:{from:-21,step:3,m:[.14,.20,.32,.91,1.89,2.85,4.37,6.42]},
});
// Three-season prize change (CC) when a club moves from gap `g` by `d` mean points.
export function prizeGain(division,g,d){
 const {from,step,m}=MARKET_SLOPE[division],x=Math.min(m.length-1,Math.max(0,(g+d/2-from)/step)),i=Math.min(m.length-2,Math.floor(x));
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
async function transferMarket(state,rosters,target,seed,prizes,{forcedSales=false,replacementSales=false,contractExits=false}={}){
 const moves=[];let fees=0n;
 const q=new Map(state.players.map(p=>[p,suit(p)]));
 const best=(a,b)=>q.get(b)-q.get(a)||a.numericId-b.numericId;
 const box=new Map(),refresh=b=>{
  b.roster.sort(best);b.top=b.roster.slice(0,12).map(p=>q.get(p));b.mean=b.top.slice(0,11).reduce((x,y)=>x+y,0)/11;
  b.roles=new Map();for(const p of b.roster)b.roles.set(p.primaryRole,[...(b.roles.get(p.primaryRole)??[]),p]);
 };
 for(const club of state.clubs){
  const roster=rosters.get(club.id)??[];rosters.set(club.id,roster);
  const wages=roster.reduce((t,p)=>t+BigInt(p.contract?.annual??0),penaltiesDue(club,state.season)),past=club.prizes??[];
  const expected=past.length?past.reduce((a,b)=>a+b,0n)/BigInt(past.length):null; // unknown before the first season
  const b={club,roster,wages,expected,committed:0n,paid:0,freed:0,size:target.get(club.id)??roster.length,
   initial:clubCoverage(club,club.division,wages,prizes).currentSpendable,order:await C.uniform(seed,'transfer-order',[club.id,state.season],0)};
  refresh(b);box.set(club.id,b);
 }
 const d1=new Map();
 for(const b of box.values())if(b.club.division===1){const x=d1.get(b.club.country)??[];x.push(b.mean);d1.set(b.club.country,x);}
 const ref=new Map([...d1].map(([k,x])=>[k,x.reduce((a,b)=>a+b,0)/x.length]));
 const gain=(b,d)=>prizeGain(b.club.division,b.mean-ref.get(b.club.country),d);
 const pressed=b=>b.club.debt>0n||b.expected!==null&&b.expected<b.wages;
 const buyers=[...box.values()].sort((a,b)=>a.order-b.order||(a.club.id<b.club.id?-1:1));
 const quotes=new Map();
 for(const p of state.players){
  if(!p.contract)continue;
  const factor=p.salaryFactor??await seasonalFactor(seed,p.id,state.season),old=BigInt(p.contract.annual);
  const annual=C.salaryRequest({suitability:String(q.get(p).toFixed(3)),factor:String(factor),term:TRANSFER_TERM,kind:'transfer',previous:old});
  const input=priceInput(p),later=PRICE.expectedLater(input,TRANSFER_TERM);
  const resale=later?PRICE.playerPrice(later).value*(1-Number(C.sellerFee(1_000_000n,false))/1e6)*(1-expectedRetired(p.age)):0;
  const start=p.academy?.firstSignSeason,early=Number.isSafeInteger(start)&&state.season<start+3;
  quotes.set(p,{old,annual,agent:C.agentFee(annual,55,TRANSFER_TERM),early,rate:Number(C.sellerFee(1_000_000n,early))/1e6,years:expectedSeasons(p.age),range:PRICE.playerPrice(input),resale});
 }
 const market=[...quotes.keys()].sort(best),moved=new Set();
 const mustSell=b=>forcedSales&&b.club.debt>0n&&b.club.cash+(b.expected??0n)<b.club.debt+b.wages;
 const atMinimum=b=>b.roster.length<=b.size-1-MAX_PAID;
 const neededInRole=(b,p)=>b.roles.get(p.primaryRole).length<=(ROLE_SLOTS.get(p.primaryRole)??0);
 // Three-season prizes the club loses without the player.
 const lossOf=(b,p)=>q.get(p)>(b.top[11]??0)?-gain(b,((b.top[11]??0)-q.get(p))/11):0;
 const replacing=[],exits=[],signings=[];
 const lastSeason=p=>p.contract.startSeason+(p.contract.term??TRANSFER_TERM)-1;
 // Players the club parts with while its accounts do not balance: `expired` ones for
 // nothing, the others with the penalty.
 const partWays=(b,expired)=>{
  while(mustSell(b)&&!(atMinimum(b)&&b.freed)){
   let pick=null,saved=0;
   for(const p of b.roster){
    if(moved.has(p)||!quotes.has(p)||neededInRole(b,p)||(lastSeason(p)<state.season)!==expired)continue;
    const x=quotes.get(p),left=expired?0:lastSeason(p)-state.season+1;
    const net=Number(x.old)*(x.years-left/4)-lossOf(b,p)*x.years/TRANSFER_TERM;
    if(net>saved){pick=p;saved=net;}
   }
   if(!pick)return;
   const x=quotes.get(pick),end=lastSeason(pick),due=C.consolidateIndemnity(C.indemnityUnits(x.old,55));
   if(atMinimum(b))b.freed++;
   b.wages-=x.old;
   if(!expired){
    b.wages+=due;(pick.rehireBan??={})[b.club.id]=end;
    for(let y=state.season;y<=end;y++)(b.club.penalties??=[]).push({season:y,amount:due,player:pick.numericId});
   }
   b.roster.splice(b.roster.indexOf(pick),1);refresh(b);moved.add(pick);
   pick.sportingClub=pick.owner=null;
   exits.push({player:pick.numericId,club:b.club.id,penalty:expired?0n:due*BigInt(end-state.season+1),annual:x.old,suitability:q.get(pick),age:pick.age,p:pick});
  }
 };
 if(contractExits)for(const b of buyers){
  const short=pressed(b);
  partWays(b,true);
  for(const p of b.roster)if(p.contract&&lastSeason(p)<state.season){
   const usual=p.contract.usual??p.contract.term??TRANSFER_TERM;
   p.contract={annual:p.contract.annual,term:short?1:usual,usual,startSeason:state.season};
  }
 }
 // Seller's floor (gross price, CC), or null when the player cannot leave.
 const floorOf=p=>{
  const s=box.get(p.sportingClub),x=quotes.get(p);
  if(moved.has(p)||neededInRole(s,p))return null;
  if(atMinimum(s)){
   if(!replacementSales||!mustSell(s)||s.paid>=MAX_PAID)return null;
   const extra=ceilingSalary(s.club.status+1)-x.old;
   return Math.max(x.range.low,(ECON.academyCosts[s.club.status]+(extra>0n?Number(extra):0)+2)/(1-x.rate));
  }
  if(mustSell(s))return x.range.low;
  const loss=lossOf(s,p);
  const replacement=s.roster.length>=s.size?0:Number(ECON.academyCosts[s.club.status]);
  return Math.max(x.range.low,(loss*x.years/TRANSFER_TERM-Number(x.old)*x.years+replacement+x.resale)/(1-x.rate));
 };
 const floors=new Map(market.map(p=>[p,floorOf(p)]));
 for(let traded=true;traded;){
  traded=false;
  for(const b of buyers){
   if(pressed(b)||b.roster.length>b.size)continue; // one place over target, as C1's replacement slot
   const spendable=clubCoverage(b.club,b.club.division,b.wages,prizes).currentSpendable,cap=b.initial*80n/100n-b.committed,limit=spendable<cap?spendable:cap;
   const last=b.top[10]??0;
   let pick=null,surplus=0,price=0n;
   for(const p of market){
    const v=q.get(p);
    if(v<=last)break;
    const floor=floors.get(p);
    if(floor===null||p.sportingClub===b.club.id||p.rehireBan?.[b.club.id]>=state.season)continue;
    const holder=b.roles.get(p.primaryRole)?.[(ROLE_SLOTS.get(p.primaryRole)??1)-1];
    if(holder&&q.get(holder)>=v)continue;
    const x=quotes.get(p),ceiling=Math.min(x.range.high,gain(b,(v-last)/11)*x.years/TRANSFER_TERM+x.resale-Number(x.annual)*x.years-Number(x.agent));
    if(ceiling-floor<=surplus)continue;
    const rounded=PRICE.salePrice(floor,ceiling);
    if(rounded===null)continue;
    const at=BigInt(rounded);
    if(at+x.agent+x.annual>limit||b.expected!==null&&b.wages+x.annual>b.expected)continue;
    pick=p;surplus=ceiling-floor;price=at;
   }
   if(!pick)continue;
   const x=quotes.get(pick),s=box.get(pick.sportingClub);
   const starter=q.get(pick)>(s.top[11]??0); // in the seller's best XI
   const fee=C.sellerFee(price,x.early),forced=mustSell(s),replaced=atMinimum(s);
   b.club.cash-=price+x.agent;s.club.cash+=price-fee;fees+=fee+x.agent;
   b.wages+=x.annual;s.wages-=x.old;b.committed+=price+x.agent+x.annual;
   s.roster.splice(s.roster.indexOf(pick),1);b.roster.push(pick);
   moves.push({player:pick.numericId,seller:s.club.id,buyer:b.club.id,price,low:x.range.low,high:x.range.high,starter,suitability:q.get(pick),age:pick.age,floor:BigInt(Math.round(floors.get(pick))),forced,replaced});
   pick.sportingClub=pick.owner=b.club.id;pick.contract={annual:x.annual,term:TRANSFER_TERM,startSeason:state.season};
   if(replaced){
    const tier=s.club.status+1,id=state.nextNumericId++;
    const p=await academyYoungster(state,s.club,tier,seed,id,s.club.id+':'+state.season+':'+(++s.paid));
    s.club.cash-=BigInt(ECON.academyCosts[tier-1]);
    if(s.club.cash<0n)throw Error('replacement not covered by the sale');
    s.wages+=p.contract.annual;q.set(p,suit(p));s.roster.push(p);state.players.push(p);replacing.push(p);
   }
   moved.add(pick);traded=true;refresh(s);refresh(b);
   for(const p of [...s.roster,...b.roster])if(quotes.has(p))floors.set(p,floorOf(p));
  }
 }
 if(contractExits){
  for(const b of buyers)partWays(b,false);
  // Released players: salary only, no price; largest gain first, clubs in the market's order.
  const free=new Set(exits.map(x=>x.p));
  for(let signed=true;signed;){
   signed=false;
   for(const b of buyers){
    if(pressed(b)||b.roster.length>b.size)continue;
    const spendable=clubCoverage(b.club,b.club.division,b.wages,prizes).currentSpendable,cap=b.initial*80n/100n-b.committed,limit=spendable<cap?spendable:cap;
    const last=b.top[10]??0;let pick=null,surplus=0,salary=0n;
    for(const p of free){
     const v=q.get(p),x=quotes.get(p),holder=b.roles.get(p.primaryRole)?.[(ROLE_SLOTS.get(p.primaryRole)??1)-1];
     if(v<=last||holder&&q.get(holder)>=v||p.rehireBan?.[b.club.id]>=state.season)continue;
     const annual=C.salaryRequest({suitability:String(v.toFixed(3)),factor:String(p.salaryFactor??await seasonalFactor(seed,p.id,state.season)),term:TRANSFER_TERM,kind:'free',age:p.age});
     const net=gain(b,(v-last)/11)*x.years/TRANSFER_TERM+x.resale-Number(annual)*x.years;
     if(net<=surplus||annual>limit||b.expected!==null&&b.wages+annual>b.expected)continue;
     pick=p;surplus=net;salary=annual;
    }
    if(!pick)continue;
    pick.sportingClub=pick.owner=b.club.id;pick.contract={annual:salary,term:TRANSFER_TERM,startSeason:state.season};
    b.wages+=salary;b.committed+=salary;b.roster.push(pick);refresh(b);free.delete(pick);signed=true;
    signings.push({player:pick.numericId,club:b.club.id,annual:salary});
   }
  }
  state.players=state.players.filter(p=>!free.has(p));
 }
 return {moves,fees,exits:exits.map(({p,...x})=>x),signings,replacing,paid:new Map([...box].map(([id,b])=>[id,b.paid]))};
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
// The defaults are the calibration baseline: prize curve B, the transfer market priced
// with the shared calculator, and forced sales for clubs in debt.
// Comparison arms: allowUpgrades:false (R4 upgrade rule off), prudentUpgrades:true
// (three-season cover for upgrades), forcedSales:false (free market only),
// replacementSales:true and contractExits:true (rules under test, see the market),
// transfers:false (static market, which also turns forced sales off) and
// prizes:'C1-split' (former C1-shaped split of the same pools; static market, because
// transfer prices are measured on curve B).
export async function runForward(state0,seasons,{onSeason,allowUpgrades=true,prudentUpgrades=false,prizes='B',transfers=prizes==='B',forcedSales=transfers,replacementSales=false,contractExits=false}={}){
 if((replacementSales||contractExits)&&!forcedSales)throw Error('rules for clubs in debt need forced sales');
 if(forcedSales&&!transfers)throw Error('forced sales need the transfer market');
 if(prizes!=='B'&&prizes!=='C1-split')throw Error('unknown prize curve '+prizes);
 if(transfers&&prizes!=='B')throw Error('transfer prices are measured on prize curve B');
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
 let cups=openingCups(state0);const coefficients=new Map();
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
  const market=transfers?await transferMarket(state,rosters,target,seed,prizes,{forcedSales,replacementSales,contractExits}):null;
  let intake=market?.replacing.length??0,upgrades=0,academySpend=(market?.replacing??[]).reduce((t,p)=>t+BigInt(ECON.academyCosts[p.originTier-1]),0n);
  for(const club of state.clubs){
   const roster=rosters.get(club.id)||[];
   const {added,upgrades:up,spend}=await academyIntake(state,club,roster,target.get(club.id)||roster.length,seed,{allowUpgrades,prudentUpgrades,prizes,paid:market?.paid.get(club.id)??0});
   upgrades+=up;academySpend+=spend;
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
  // 5) play the season, then credit its rewards (rights) to cash
  const strengths=new Map(state.clubs.map(c=>[c.id,clubStrength(rosters.get(c.id)||[])/11]));
  const close=await playSeason({seed,season,clubs:state.clubs,cups,strengths});
  const dom=domesticIssuance(close,prizes),cup=cupIssuance(close,prizes);
  let issuance=0n;
  for(const club of state.clubs){
   const got=(dom.get(club.id)||0n)+(cup.get(club.id)||0n);
   issuance+=got;club.cash+=got;club.prizes=[got,...(club.prizes??[])].slice(0,3);
  }
  // 6) rollover (certified): reclassify carried claims to old, book current wage
  //    obligations as debt, then settle with C.paymentPlan (old-by-due, then current).
  const dueAt=C.instant(season,56);
  let paidTotal=0n,penaltySink=0n;
  for(const club of state.clubs){
   for(const x of club.claims)x.kind='old';
   const w=wageByClub.get(club.id)||0n;
   if(w>0n){club.claims.push({id:'w:'+season+':'+club.id,kind:'current',due:dueAt,amount:w});club.debt+=w;}
   // Release penalties due this season rank with the season's wages.
   for(const x of club.penalties??[])if(x.season===season){club.claims.push({id:'i:'+season+':'+x.player,kind:'current',due:dueAt,amount:x.amount});club.debt+=x.amount;penaltySink+=x.amount;}
   if(club.penalties)club.penalties=club.penalties.filter(x=>x.season>season);
   const plan=C.paymentPlan(club.cash,club.held,club.claims.map(x=>({id:x.id,kind:x.kind,due:x.due,amount:x.amount})));
   const by=new Map(plan.paid.map(x=>[x.id,x.amount]));
   for(const x of club.claims){const p=by.get(x.id)||0n;x.amount-=p;club.debt-=p;paidTotal+=p;}
   club.cash=plan.cash;club.claims=club.claims.filter(x=>x.amount>0n);
  }
  // 7) metrics
  const suits=state.players.map(suit);
  const cashes=state.clubs.map(c=>c.cash);
  const unpaid=state.clubs.reduce((a,c)=>a+c.claims.reduce((t,x)=>t+x.amount,0n),0n);
  metrics.push(seasonMetrics({season,players:state.players.length,retirements,intake,upgrades,academySpend,
   issuance,wageSink,wagesPaid:paidTotal,unpaidWages:unpaid,meanSuit:suits.reduce((a,b)=>a+b,0)/suits.length,
   totalCash:state.clubs.reduce((a,c)=>a+c.cash,0n),totalDebt:state.clubs.reduce((a,c)=>a+c.debt,0n),
   insolvent:state.clubs.filter(c=>c.debt>0n).length,giniCash:gini(cashes),
   ...(market&&{transfers:market.moves.length,transferVolume:String(market.moves.reduce((t,x)=>t+x.price,0n)),transferFees:String(market.fees)}),
   ...(replacementSales&&{replacements:market.replacing.length}),
   ...(contractExits&&{exits:market.exits.length,signings:market.signings.length,penaltySink:String(penaltySink)})}));
  // 8) next season: divisions, cup places and club tiers
  const detail={close,moves:market?.moves??[],exits:market?.exits??[],signings:market?.signings??[],clubs:state.clubs.map(c=>({id:c.id,division:c.division,status:c.status,strength:strengths.get(c.id),wages:wageByClub.get(c.id)||0n,cash:c.cash,debt:c.debt,prize:(dom.get(c.id)||0n)+(cup.get(c.id)||0n)}))};
  const next=nextMembership(close),statuses=nextStatuses(close,coefficients);
  for(const c of state.clubs){c.division=next.division.get(c.id);c.status=statuses.get(c.id);}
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
