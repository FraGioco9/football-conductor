import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 CC_DENOMINATION,
 MAX_BASE_FOR_PUBLIC_CC,
 baseToCc,
 ccToBaseExact
} from '../../assets/cc-denomination.mjs';
import {
 projectCcPlayers,
 projectCcDetail,
 projectCcContractList,
 projectCcEconomyLedger,
 projectCcEconomyReconciliation
} from '../src/cc-read-projection.mjs';
import {
 planContractClaims,
 allocateClubPayroll,
 nextPaydayAffordability
} from '../src/payroll-plan.mjs';
import {
 PROGRESSION_ATTRIBUTES,
 initializeProgression,
 applyAttributeXP,
 type DrawWord
} from '../src/domain/progression/attribute-xp.ts';
import {
 createNumericalProgressionRuleset,
 seasonProgressionBudgets
} from '../src/domain/progression/numerical-rules.ts';
import {
 planDailyProgressionAllocations
} from '../src/domain/progression/daily-allocation.ts';
import {
 GENERATED_ATTRIBUTE_MAX,
 ATTRIBUTES,
 generateTrialWithCatalog
} from '../src/players-generator-core.mjs';
import {loadRuntimePlayerCatalog} from '../src/players-catalog.mjs';
import {projectPublicFootballerDirectoryRecord} from '../src/footballer-public-projection.ts';
import {rankLeagueTable,type FinalScore} from '../src/league-standings.ts';
import type {Fixture} from '../src/initial-schedule.ts';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..','..');
const DEFAULT_SEED=Number.parseInt(process.env.FC_PROPERTY_SEED||'20260707',10)||20260707;
const ROLES=['GK','RB','RWB','CB','LWB','LB','DM','RM','CM','LM','RW','AM','LW','ST'] as const;

// Deterministic Mulberry32 PRNG (zero external dependencies, exact seed replay)
function createRng(seed:number){
 let state=(seed>>>0)||1;
 return {
  seed:state,
  next():number{
   state=(state+0x6D2B79F5)>>>0;
   let t=Math.imul(state^(state>>>15),1|state);
   t=(t+Math.imul(t^(t>>>7),61|t))^t;
   return ((t^(t>>>14))>>>0)/4294967296;
  },
  int(min:number,max:number):number{
   return min+Math.floor(this.next()*(max-min+1));
  },
  pick<T>(items:readonly T[]):T{
   return items[this.int(0,items.length-1)];
  }
 };
}

function assertProperty(
 condition:boolean,
 meta:{seed:number|string;property:string;params:Record<string,unknown>;failedCase:unknown;testName:string}
){
 if(condition)return;
 const repro=`FC_PROPERTY_SEED=${meta.seed} node --experimental-strip-types --test --test-name-pattern=${JSON.stringify(meta.testName)} backend/tests/backend-invariants-property.test.ts`;
 assert.fail(
  `PROPERTY_VIOLATION: ${meta.property}\n`+
  `seed=${meta.seed}\n`+
  `params=${JSON.stringify(meta.params)}\n`+
  `failedCase=${JSON.stringify(meta.failedCase)}\n`+
  `reproduce=${repro}`
 );
}

// ============================================================================
// 1. Sporting World Structural Invariants (Canonical Registries)
// ============================================================================
test('structural sporting world invariants match approved canonical registries (8 countries, 16 divisions, 320 clubs = 256 active + 64 inactive, 30 rounds, 56 days)',()=>{
 const clubs=JSON.parse(readFileSync(resolve(ROOT,'data','clubs.json'),'utf8')) as Array<{countryId:string;clubId:number;abbr:string}>;
 const divisions=JSON.parse(readFileSync(resolve(ROOT,'data','divisions.json'),'utf8')) as Array<{id:string;countryId:string;tier:number;capacity:number}>;
 const intl=JSON.parse(readFileSync(resolve(ROOT,'data','international-competitions.json'),'utf8')) as Array<{id:string;name:string}>;
 const seasonOne=JSON.parse(readFileSync(resolve(ROOT,'backend','catalogues','season-1.participants.json'),'utf8')) as {
  countries:string[];
  bindings:Array<{competitionId:string;clubIds:string[]}>;
 };
 const calendarSource=readFileSync(resolve(ROOT,'assets','world-calendar-model.js'),'utf8');

 const countries=new Set(clubs.map(c=>c.countryId));
 assert.equal(countries.size,8,'Expected 8 canonical countries');
 assert.deepEqual([...seasonOne.countries].sort(),[...countries].sort(),'Season 1 countries must match canonical 8 countries');
 assert.equal(clubs.length,320,'Expected 320 club identities');
 assert.equal(new Set(clubs.map(c=>`${c.countryId}-${c.clubId}`)).size,320,'Club (countryId, clubId) identities must be unique');
 assert.equal(new Set(clubs.map(c=>c.abbr)).size,320,'Club 3-letter abbreviations must be unique');
 assert.equal(divisions.length,16,'Expected 16 domestic divisions (2 per country)');
 assert.equal(intl.length,2,'Expected 2 international cups');

 const byComp=new Map(seasonOne.bindings.map(b=>[b.competitionId,b.clubIds]));
 assert.equal(byComp.size,18,'Season 1 must bind 16 domestic divisions + 2 international cups');

 const activeClubs=new Set<string>();
 for(const countryId of countries){
  const countryDivs=divisions.filter(d=>d.countryId===countryId);
  assert.equal(countryDivs.length,2,`Country ${countryId} must have 2 domestic divisions`);
  for(const d of countryDivs){
   assert.equal(d.capacity,16,`Division ${d.id} must have capacity 16`);
   const rounds=(d.capacity-1)*2;
   assert.equal(rounds,30,`Division ${d.id} must have 30 double round-robin rounds`);
   const entrants=byComp.get(d.id);
   assert.ok(entrants&&entrants.length===16,`Division ${d.id} must have 16 Season 1 entrants`);
   for(const c of entrants){
    assert.equal(activeClubs.has(c),false,`Club ${c} assigned to multiple domestic divisions`);
    activeClubs.add(c);
   }
  }
 }
 assert.equal(activeClubs.size,256,'Expected 256 active domestic clubs');
 assert.equal(clubs.length-activeClubs.size,64,'Expected 64 inactive clubs');
 assert.equal(byComp.get('int-1')?.length,24,'Sovereign Cup must have 24 entrants');
 assert.equal(byComp.get('int-2')?.length,24,'Federation Cup must have 24 entrants');
 assert.match(calendarSource,/\b56\b/,'World calendar model must define 56 sporting days');
});

// ============================================================================
// 2. Player Progression Monotonicity, Caps & Determinism (Property-Based + Scenario 5)
// ============================================================================
export function verifyAttributeMonotonicity(
 before:Readonly<Record<string,number>>,
 after:Readonly<Record<string,number>>
){
 const decreased:Array<{attribute:string;before:number;after:number}>=[];
 for(const attr of PROGRESSION_ATTRIBUTES){
  if((after[attr]??0)<(before[attr]??0)){
   decreased.push({attribute:attr,before:before[attr],after:after[attr]});
  }
 }
 return {ok:decreased.length===0,decreased};
}

test('property-based: player attributes never decrease across seeded XP sequences, respect 1..99 cap, and replay deterministically',async()=>{
 const rng=createRng(DEFAULT_SEED);
 const ruleset=createNumericalProgressionRuleset();
 const draw:DrawWord=async()=>0x80000000;

 for(let trial=0;trial<30;trial++){
  const role=rng.pick(ROLES);
  const age=rng.int(16,38);
  const baseAttr=rng.int(30,95);
  const initialAttrs=Object.fromEntries(
   PROGRESSION_ATTRIBUTES.map(a=>[a,Math.min(99,Math.max(1,baseAttr+rng.int(-15,15)))])
  );
  const id={originGeneration:`prop-gen-${DEFAULT_SEED}`,playerId:trial+1};
  const state0=await initializeProgression(initialAttrs,id,ruleset,draw);

  // Deterministic replay check on initialization
  const state0Replay=await initializeProgression(initialAttrs,id,ruleset,draw);
  assertProperty(JSON.stringify(state0)===JSON.stringify(state0Replay),{
   seed:DEFAULT_SEED,
   property:'initializeProgression must be deterministic for identical inputs',
   params:{trial,role,age},
   failedCase:{state0,state0Replay},
   testName:'player attributes never decrease'
  });

  let curAttrs:Record<string,number>={...initialAttrs};
  let curState=state0;
  const budgets=seasonProgressionBudgets(Math.min(85,baseAttr),rng.int(20,99),age,role);
  assertProperty(budgets.natural+budgets.training+budgets.sporting===budgets.total,{
   seed:DEFAULT_SEED,
   property:'seasonProgressionBudgets components must sum to total',
   params:{trial,role,age},
   failedCase:budgets,
   testName:'player attributes never decrease'
  });

  // Apply 5 consecutive days of natural progression + random non-negative XP boosts
  for(let step=1;step<=5;step++){
   const day=rng.int(1,56);
   const plan=planDailyProgressionAllocations(
    {playerId:trial+1,age,careerStatus:'active',primaryPosition:role,secondaryPositions:[],attributes:curAttrs,developmentAptitude:50},
    Math.min(85,baseAttr),
    day,
    {kind:'ineligible'}
   );
   const xpPatch:Record<string,number>={...plan.naturalAllocation.allocated};
   const extraAttr=rng.pick(PROGRESSION_ATTRIBUTES);
   xpPatch[extraAttr]=(xpPatch[extraAttr]||0)+rng.int(0,40000);

   const next=await applyAttributeXP(curAttrs,curState,xpPatch,ruleset,draw);
   const replay=await applyAttributeXP(curAttrs,curState,xpPatch,ruleset,draw);
   assertProperty(JSON.stringify(next)===JSON.stringify(replay),{
    seed:DEFAULT_SEED,
    property:'applyAttributeXP must be deterministic for identical inputs',
    params:{trial,step,day,role},
    failedCase:{xpPatch},
    testName:'player attributes never decrease'
   });

   const mono=verifyAttributeMonotonicity(curAttrs,next.attributes);
   assertProperty(mono.ok,{
    seed:DEFAULT_SEED,
    property:'attributes must never decrease during progression',
    params:{trial,step,day,role,age},
    failedCase:mono.decreased,
    testName:'player attributes never decrease'
   });

   for(const attr of PROGRESSION_ATTRIBUTES){
    const val=next.attributes[attr];
    assertProperty(Number.isInteger(val)&&val>=1&&val<=99,{
     seed:DEFAULT_SEED,
     property:'progressed attribute must stay an integer in [1, 99]',
     params:{trial,step,attr},
     failedCase:{attr,val},
     testName:'player attributes never decrease'
    });
   }
   curAttrs={...next.attributes};
   curState=next.state;
  }
 }
});

test('negative fixture (Scenario 5): detects attribute regression and rejects negative XP',async()=>{
 const before=Object.fromEntries(PROGRESSION_ATTRIBUTES.map(a=>[a,70]));
 const regressed={...before,speed:69};
 const mono=verifyAttributeMonotonicity(before,regressed);
 assert.equal(mono.ok,false);
 assert.deepEqual(mono.decreased,[{attribute:'speed',before:70,after:69}]);

 const ruleset=createNumericalProgressionRuleset();
 const draw:DrawWord=async()=>0x80000000;
 const state=await initializeProgression(before,{originGeneration:'neg-s5',playerId:1},ruleset,draw);
 await assert.rejects(applyAttributeXP(before,state,{speed:-5},ruleset,draw),/allocation/);
});

// ============================================================================
// 3. Player Generation Invariants (Initial Cap 1..95, Determinism, Public Allowlist)
// ============================================================================
test('property-based: player generation respects 1..95 initial cap, valid positions, determinism, and private field boundary',()=>{
 const rng=createRng(DEFAULT_SEED+11);
 const catalog=loadRuntimePlayerCatalog();
 assert.equal(GENERATED_ATTRIBUTE_MAX,95,'Approved initial generated attribute cap must be 95 (#390)');

 for(let i=0;i<15;i++){
  const role=rng.pick(ROLES);
  const age=rng.int(16,19);
  const seed=`prop-gen-${DEFAULT_SEED}-${i}`;
  const opts={
   count:1,
   seed,
   age,
   primaryNationality:'ITA',
   primaryPosition:role,
   primarySuitability:rng.int(45,88),
   developmentAptitude:rng.int(20,99),
   goalkeeperSuitability:'70-30'
  };
  const first=generateTrialWithCatalog(opts,catalog).candidates[0];
  const second=generateTrialWithCatalog(opts,catalog).candidates[0];

  assertProperty(JSON.stringify(first)===JSON.stringify(second),{
   seed,
   property:'player generation must be deterministic for identical seed and options',
   params:opts,
   failedCase:{firstId:first.first_name,secondId:second.first_name},
   testName:'player generation respects 1..95'
  });

  assertProperty(first.primary_position===role,{
   seed,
   property:'generated primary_position must match requested role',
   params:opts,
   failedCase:first.primary_position,
   testName:'player generation respects 1..95'
  });

  for(const attr of ATTRIBUTES){
   const val=first.attributes[attr];
   assertProperty(Number.isInteger(val)&&val>=1&&val<=95,{
    seed,
    property:'initial generated sporting attribute must be integer in [1, 95]',
    params:{seed,role,attr},
    failedCase:{attr,val},
    testName:'player generation respects 1..95'
   });
  }

  const pub=projectPublicFootballerDirectoryRecord(first,{publicId:i+1,currentAge:age});
  const pubJson=JSON.stringify(pub);
  assert.equal(pubJson.includes('development_aptitude'),false);
  assert.equal(pubJson.includes('retirement_age'),false);
 }
});

// ============================================================================
// 4. Economic & Monetary Invariants (×1,000 Guard, Conservation, Duplicate Payment — Scenarios 4 & 11)
// ============================================================================
test('monetary denomination boundary & Scenario 4: independent ×1,000 expectations and double-conversion rejection',()=>{
 // Independent reference table (NOT computed from baseToCc):
 const knownCases:Array<[number,number]>=[
  [0,0],
  [20,20000],     // Division 2 minimum salary
  [40,40000],     // Division 1 minimum salary
  [101,101000],
  [2400000,2400000000],
  [-4320000,-4320000000]
 ];
 assert.equal(CC_DENOMINATION.ccPerBase,1000);
 for(const [base,expectedCc] of knownCases){
  assert.equal(baseToCc(base),expectedCc,`baseToCc(${base}) must equal ${expectedCc}`);
  assert.equal(ccToBaseExact(expectedCc),base,`ccToBaseExact(${expectedCc}) must round-trip to ${base}`);
 }

 // Scenario 4: double-converting a contract salary produces a ×1,000 error; public projection must reject already-scaled payloads
 const baseContract={player:{id:1,marketValueBaseCc:100},contract:{status:'signed',salaryPerSeasonBaseCc:40,paidThisSeasonBaseCc:20}};
 const projected=projectCcDetail(baseContract) as {contract:{salaryPerSeasonCc:number}};
 assert.equal(projected.contract.salaryPerSeasonCc,40000);
 assert.notEqual(projected.contract.salaryPerSeasonCc,40000000,'Must never scale by 1,000 twice');

 // Rejecting already-projected payloads (prevents silent ×1,000 inflation)
 const projectedList=projectCcPlayers({count:1,players:[{id:1,marketValueBaseCc:100}]});
 assert.throws(()=>projectCcPlayers(projectedList),'Double projection must throw');
 assert.throws(()=>projectCcContractList({players:[{id:1,contract:{annualSalaryBaseCc:40,annualSalaryProvisionalCc:40000}}]}),'Mixed base and public CC must throw');

 // Reject NaN, Infinity, non-integers, and overflow beyond MAX_BASE_FOR_PUBLIC_CC
 for(const invalid of [NaN,Infinity,-Infinity,1.5,MAX_BASE_FOR_PUBLIC_CC+1,-MAX_BASE_FOR_PUBLIC_CC-1]){
  assert.throws(()=>baseToCc(invalid),RangeError,`baseToCc must reject ${String(invalid)}`);
 }
 assert.throws(()=>ccToBaseExact(1001),/cc_precision_not_supported/);
 assert.throws(()=>projectCcEconomyLedger({rows:[{amountBaseCc:'NaN'}]}));
 assert.throws(()=>projectCcEconomyReconciliation({report:{stockBaseCc:'1.5',netIssuedBaseCc:'1.5'}}));
});

test('property-based: payroll & balance conservation (Final = Initial + Inflows - Outflows) and Scenario 11 duplicate claim rejection',()=>{
 const rng=createRng(DEFAULT_SEED+29);

 for(let trial=0;trial<40;trial++){
  const initialCash=rng.int(0,50000);
  const inflows=rng.int(0,30000);
  const claimCount=rng.int(1,25);
  const claims=Array.from({length:claimCount},(_,idx)=>{
   const dueBaseCc=rng.int(1,2000);
   const day=rng.pick([28,56] as const);
   return {
    id:`claim-${trial}-${idx}`,
    contractId:idx+1,
    playerId:idx+1,
    clubKey:'IT-1',
    generation:'prop-econ',
    season:1,
    day,
    fromTick:day===28?0:28,
    toTick:day,
    annualSalaryBaseCc:dueBaseCc*2,
    dueBaseCc,
    previousPaidBaseCc:0
   };
  });
  const availableBeforePayday=initialCash+inflows;
  const result=allocateClubPayroll('IT-1',claims,availableBeforePayday,1,56,'prop-econ');
  const replay=allocateClubPayroll('IT-1',[...claims].reverse(),availableBeforePayday,1,56,'prop-econ');

  // Order-independence & determinism
  assertProperty(JSON.stringify(result)===JSON.stringify(replay),{
   seed:DEFAULT_SEED+29,
   property:'payroll allocation must be deterministic and independent of input claim order',
   params:{trial,initialCash,inflows,claimCount},
   failedCase:{paidA:result.paidBaseCc,paidB:replay.paidBaseCc},
   testName:'payroll & balance conservation'
  });

  // Independent balance conservation: Final = Initial + Inflows - Outflows
  const expectedFinal=initialCash+inflows-result.paidBaseCc;
  assertProperty(result.remainingCashBaseCc===expectedFinal,{
   seed:DEFAULT_SEED+29,
   property:'Final balance must equal Initial + Inflows - Outflows',
   params:{trial,initialCash,inflows,outflows:result.paidBaseCc},
   failedCase:{expectedFinal,actualFinal:result.remainingCashBaseCc},
   testName:'payroll & balance conservation'
  });
  assertProperty(result.paidBaseCc+result.arrearsBaseCc===result.dueBaseCc,{
   seed:DEFAULT_SEED+29,
   property:'paid + arrears must equal total due',
   params:{trial},
   failedCase:{paid:result.paidBaseCc,arrears:result.arrearsBaseCc,due:result.dueBaseCc},
   testName:'payroll & balance conservation'
  });
  assertProperty(result.allocations.every(a=>Number.isSafeInteger(a.paidBaseCc)&&a.paidBaseCc>=0&&a.arrearsBaseCc>=0),{
   seed:DEFAULT_SEED+29,
   property:'allocations must be non-negative safe integers',
   params:{trial},
   failedCase:result.allocations,
   testName:'payroll & balance conservation'
  });

  // Contract split over both paydays conserves exact annual salary
  const annualBase=rng.int(20,5000);
  const c={id:trial+1,playerId:trial+1,clubKey:'IT-1',generation:'prop-econ',startTick:0,endTick:56};
  const d28=planContractClaims(c,1,28,annualBase).reduce((s,x)=>s+x.dueBaseCc,0);
  const d56=planContractClaims(c,1,56,annualBase).reduce((s,x)=>s+x.dueBaseCc,0);
  assertProperty(d28+d56===annualBase,{
   seed:DEFAULT_SEED+29,
   property:'payday 28 + payday 56 claims must equal exact annual base salary',
   params:{trial,annualBase},
   failedCase:{d28,d56,sum:d28+d56},
   testName:'payroll & balance conservation'
  });
 }

 // Scenario 11: duplicate payment/claim ID must be rejected
 assert.throws(()=>{
  allocateClubPayroll('IT-1',[
   {id:'dup-payment-1',contractId:1,playerId:1,clubKey:'IT-1',generation:'g',dueBaseCc:100,annualSalaryBaseCc:200,fromTick:0,toTick:28,season:1,day:28,previousPaidBaseCc:0},
   {id:'dup-payment-1',contractId:1,playerId:1,clubKey:'IT-1',generation:'g',dueBaseCc:100,annualSalaryBaseCc:200,fromTick:0,toTick:28,season:1,day:28,previousPaidBaseCc:0}
  ],500,1,28,'g');
 });

 // Affordability rejects signing when club has arrears
 assert.equal(nextPaydayAffordability({uncommittedCash:5000,uncreditedGuaranteedParticipation:5000,committedUncoveredWages:100,arrears:1,newDue:50}).signable,false);
});

// ============================================================================
// 5. Competitions & Standings Invariants (Property-Based + Scenarios 9, 10, 12)
// ============================================================================
function buildMiniRoundRobin(competitionId:string,clubIds:string[]):Fixture[]{
 const fixtures:Fixture[]=[];
 let idx=1;
 for(let i=0;i<clubIds.length;i++){
  for(let j=0;j<clubIds.length;j++){
   if(i===j)continue;
   fixtures.push({
    id:`${competitionId}-f-${idx}`,
    competitionId,
    round:1+((idx-1)%Math.max(1,2*(clubIds.length-1))),
    day:13+(idx%15),
    homeClubId:clubIds[i],
    awayClubId:clubIds[j]
   } as Fixture);
   idx++;
  }
 }
 return fixtures;
}

export function verifyStandingsConsistency(
 rows:readonly {clubId:string;rank:number;played:number;won:number;drawn:number;lost:number;goalsFor:number;goalsAgainst:number;goalDifference:number;points:number}[]
){
 const errors:string[]=[];
 let totalGf=0,totalGa=0;
 for(let i=0;i<rows.length;i++){
  const r=rows[i];
  if(r.rank!==i+1)errors.push(`rank_mismatch:${r.clubId}`);
  if(r.won+r.drawn+r.lost!==r.played)errors.push(`played_mismatch:${r.clubId}`);
  if(r.won*3+r.drawn!==r.points)errors.push(`points_mismatch:${r.clubId}`);
  if(r.goalsFor-r.goalsAgainst!==r.goalDifference)errors.push(`gd_mismatch:${r.clubId}`);
  if(i>0&&r.points>rows[i-1].points)errors.push(`points_order_inverted:${r.clubId}`);
  totalGf+=r.goalsFor;
  totalGa+=r.goalsAgainst;
 }
 if(totalGf!==totalGa)errors.push(`global_goals_imbalance:${totalGf}!=${totalGa}`);
 return {ok:errors.length===0,errors};
}

test('property-based: standings invariants, deterministic tie-breaks (Scenario 12), self-match rejection (Scenario 9), and inconsistent table detection (Scenario 10)',async()=>{
 const rng=createRng(DEFAULT_SEED+47);
 const clubs=['IT-1','IT-2','IT-3','IT-4'];
 const fixtures=buildMiniRoundRobin('IT-1',clubs);
 const seedStr=`standings-seed-${DEFAULT_SEED}-abcdef`;

 for(let trial=0;trial<20;trial++){
  const scores=new Map<string,FinalScore>();
  for(const f of fixtures){
   scores.set(f.id,{homeGoals:rng.int(0,5),awayGoals:rng.int(0,5)});
  }
  const tableA=await rankLeagueTable('IT-1',clubs,fixtures,scores,seedStr);
  const tableB=await rankLeagueTable('IT-1',clubs,[...fixtures].reverse(),scores,seedStr);

  // Scenario 12: determinism regardless of fixture iteration order
  assertProperty(JSON.stringify(tableA)===JSON.stringify(tableB),{
   seed:DEFAULT_SEED+47,
   property:'rankLeagueTable must be deterministic for identical scores and seed',
   params:{trial},
   failedCase:{a:tableA.map(r=>r.clubId),b:tableB.map(r=>r.clubId)},
   testName:'standings invariants'
  });

  const check=verifyStandingsConsistency(tableA);
  assertProperty(check.ok,{
   seed:DEFAULT_SEED+47,
   property:'standings rows must satisfy points=3W+D, GD=GF-GA, sum(GF)=sum(GA), monotonic points',
   params:{trial},
   failedCase:check.errors,
   testName:'standings invariants'
  });
 }

 // Scenario 9: self-match fixture (homeClubId === awayClubId) must be rejected by rankLeagueTable
 const selfFixtures=fixtures.map((f,i)=>i===0?{...f,awayClubId:f.homeClubId}:f);
 const validScores=new Map<string,FinalScore>(fixtures.map(f=>[f.id,{homeGoals:1,awayGoals:0}]));
 await assert.rejects(rankLeagueTable('IT-1',clubs,selfFixtures,validScores,seedStr),/standings_incomplete/);

 // Scenario 10: inconsistent standings (tampered points or goal totals) detected immediately
 const cleanTable=await rankLeagueTable('IT-1',clubs,fixtures,validScores,seedStr);
 const tampered=cleanTable.map((r,i)=>i===0?{...r,points:r.points+99}:r);
 const tamperedCheck=verifyStandingsConsistency(tampered);
 assert.equal(tamperedCheck.ok,false);
 assert.ok(tamperedCheck.errors.some(e=>e.startsWith('points_mismatch:')));
});
