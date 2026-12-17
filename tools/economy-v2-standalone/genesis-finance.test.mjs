import assert from 'node:assert/strict';
import test from 'node:test';
import {auditGenesisFinance,bootstrapClubs,initializeOpeningCash} from './genesis.mjs';

const scope='synthetic-CC-only',C=globalThis.ECOV2;
const budgets=[30000000n,16000000n,10000000n,8000000n,1500000n];
function bindings(){
 const clubs=bootstrapClubs(),players=[],rights=[];
 for(const club of clubs.filter(c=>c.active)){
  rights.push({id:'S1:participation:'+club.id,club:club.id,season:1,kind:'participation',
   amount:club.division===1?9000000n:1250000n,irrevocable:true,credited:false});
  for(let i=0;i<23;i++){
   const numericId=players.length+1;
   players.push({id:'finance:'+numericId,numericId,scope,owner:club.id,sportingClub:club.id,active:true,loan:null,
    contract:{annual:400000n,startSeason:1,startDay:1,endSeason:2,term:2}});
  }
 }
 assert.equal(initializeOpeningCash(clubs,players).status,'FUNDED');
 return {clubs,players,rights};
}

test('D05F reports all 256 independent club rows and catches one uncovered club',()=>{
 const fixture=bindings(),covered=auditGenesisFinance(fixture);
 assert.equal(covered.status,'ADMISSION_ARITHMETIC_OK');
 assert.equal(covered.coveredClubs,256);
 const weakest=fixture.clubs.find(c=>c.active&&c.status===4&&c.division===2);
 fixture.players.find(p=>p.owner===weakest.id).contract.annual=10000000n;
 assert.throws(()=>auditGenesisFinance(fixture),/individual initial cash/);
 // Independent arithmetic gate: a single uncovered current balance holds
 // admission, even though all other clubs are solvent.
 const inputs=fixture.clubs.map(c=>c.active?{...covered.rows.find(row=>row.id===c.id)}:
  {id:c.id,active:false,C:0n,H:0n,debt:0n,O0:0n,O1:0n,rosterCount:0});
 for(const row of inputs.filter(x=>x.active))if(row.id===weakest.id)row.O0=row.C+row.G0+1n;
 const hold=C.genesisAdmission(inputs);
 assert.equal(hold.status,'HOLD');
 assert.equal(hold.rows.filter(row=>row.status==='COVERED').length,255);
 assert.equal(hold.rows.find(row=>row.id===weakest.id).currentDeficit,1n);
});

test('D05F rejects a duplicate player and a substituted participation guarantee',()=>{
 const duplicate=bindings();duplicate.players[1].numericId=duplicate.players[0].numericId;
 assert.throws(()=>auditGenesisFinance(duplicate),/player identity/);
 const rights=bindings();rights.rights[0].amount++;
 assert.throws(()=>auditGenesisFinance(rights),/participation authority/);
});

test('S0 evidence preserves a preparation failure without claiming D05F',async()=>{
 const {digest}=await import('./genesis.mjs');
 const {makeGenesisEvidence}=await import('./genesis-evidence.mjs');
 const r={status:'BLOCKED',stage:'PLAYER_PROFILE',reason:'invalid canonical profile',slot:'BR-1/007'};
 const evidence=await makeGenesisEvidence(52841542,'fixture-revision',r);
 assert.equal(evidence.preparation.status,'BLOCKED');
 assert.equal(evidence.preparation.slot,'BR-1/007');
 assert.equal(evidence.finance.status,'NOT RUN');
 assert.equal(evidence.finance.rows,null);
 assert.equal(evidence.manifestDigest,null);
 const {evidenceDigest,...body}=evidence;
 assert.equal(evidenceDigest,await digest(body));
 assert.equal(Object.hasOwn(evidence,'players'),false);
});

test('D07/D05F compares every club to an independent opening cash forecast',async()=>{
 const {makeGenesisEvidence}=await import('./genesis-evidence.mjs');
 const fixture=bindings();
 const modest=fixture.clubs.filter(c=>c.active&&c.status===4&&c.division===2);
 const [stress,limit,oneShort,current]=modest;
 const setContracts=(club,first,second,expiringSalary)=>{
  const roster=fixture.players.filter(p=>p.owner===club.id);
  roster[0].contract={...roster[0].contract,term:1,endSeason:1,annual:expiringSalary};
  const continuing=roster.slice(1);
  continuing.forEach((p,i)=>{
   p.contract.annual=i===0?first:second;
  });
 };
 setContracts(stress,2400000n,100000n,1300000n); // S1 5.8M, S2 4.5M.
 setContracts(limit,1699500n,50000n,1000n); // S2 2.7495M.
 setContracts(oneShort,1700001n,50000n,1000n); // S2 2.750001M, one CC above B+G1.
 setContracts(current,950000n,50000n,4500001n);
 for(const club of fixture.clubs)club.cash=0n; // isolated new opening fixture, not a lifecycle top-up
 assert.equal(initializeOpeningCash(fixture.clubs,fixture.players).status,'FUNDED');
 const admission=auditGenesisFinance(fixture);
 const report=await makeGenesisEvidence(52841542,'fixture-revision',{...fixture,admission,status:'SYNTHETIC_ADMISSION_ARITHMETIC_OK'});
 const actual=new Map(report.finance.rows.map(row=>[row.id,row]));
 let totalForecast=0n;
 const expectedStress=[];
 for(const club of fixture.clubs.filter(c=>c.active)){
  const endBySeason=[0n,0n,0n];
  for(const p of fixture.players.filter(p=>p.owner===club.id))endBySeason[p.contract.endSeason-1]+=p.contract.annual;
  const [a,b,c]=endBySeason,g0=club.division===1?9000000n:1250000n;
  const expectedCash=a+b+c-g0+budgets[club.status];
  assert.equal(club.cash,expectedCash);
  const afterS1=expectedCash+g0-a-b-c,afterS2=afterS1+1250000n-b-c;
  const row=actual.get(club.id);
  const lowest=[expectedCash,afterS1,afterS2].sort((a,b)=>a<b?-1:a>b?1:0)[0];
  const forecast=lowest<0n?-lowest:0n;
  assert.equal(row.currentDeficit,0n,club.id);
  assert.equal(row.deficit,0n,club.id);
  assert.equal(row.openingSpendable,budgets[club.status],club.id);
  assert.equal(row.spendable,expectedCash<afterS1?expectedCash:afterS1,club.id);
  assert.equal(row.forecastDeficit,forecast,club.id);
  assert.equal(row.forecastSpendable,lowest>0n?lowest:0n,club.id);
  assert.equal(row.clubStatus,club.status,club.id);
  assert.equal(row.division,club.division,club.id);
  assert.deepEqual(row.obligationsByExpiry,endBySeason.map((annual,i)=>({endSeason:i+1,annual})),club.id);
  if(forecast>0n)expectedStress.push(club.id);
  totalForecast+=forecast;
 }
 assert.equal(actual.size,256);
 assert.equal(actual.get(stress.id).status,'COVERED');
 assert.equal(actual.get(stress.id).forecastStatus,'STRESS');
 assert.equal(actual.get(stress.id).forecastDeficit,1750000n);
 assert.equal(actual.get(limit.id).forecastStatus,'COVERED');
 assert.equal(actual.get(oneShort.id).forecastDeficit,1n);
 assert.equal(actual.get(current.id).status,'COVERED');
 assert.equal(report.finance.status,'ADMISSION_ARITHMETIC_OK');
 assert.equal(report.finance.coveredClubs,256);
 assert.deepEqual(report.finance.deficitClubs,[]);
 assert.equal(report.finance.sumDeficit,0n);
 assert.deepEqual(admission.forecastStressClubs,expectedStress);
 assert.equal(admission.sumForecastDeficit,totalForecast);
});

test('D07/D05F rejects a one-CC cash fault, a moved guarantee and an inactive opening balance',()=>{
 const cash=bindings();
 cash.clubs.find(c=>c.active).cash++;
 assert.throws(()=>auditGenesisFinance(cash),/individual initial cash/);
 const due=bindings();
 due.rights[0].availableAt=globalThis.ECOV2.instant(1,2);
 assert.throws(()=>auditGenesisFinance(due),/participation authority/);
 const inactive=bindings();
 inactive.clubs.find(c=>!c.active).cash=1n;
 assert.throws(()=>auditGenesisFinance(inactive),/inactive genesis/);
});

test('C1 opening funding rejects negative grants atomically and cannot top up funded clubs',()=>{
 const fixture=bindings();
 assert.throws(()=>initializeOpeningCash(fixture.clubs,fixture.players),/unfunded clubs/);
 const unfunded=bootstrapClubs(),club=unfunded.find(c=>c.active&&c.status===3&&c.division===1);
 assert.ok(club);
 const players=fixture.players.map(p=>p.owner===club.id?{...p,contract:{...p.contract,annual:1n}}:p);
 const before=structuredClone(unfunded);
 const rejected=initializeOpeningCash(unfunded,players);
 assert.equal(rejected.status,'HOLD');assert.equal(rejected.club,club.id);
 assert.deepEqual(unfunded,before);
});
