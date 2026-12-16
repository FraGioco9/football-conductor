import assert from 'node:assert/strict';
import test from 'node:test';
import {auditGenesisFinance,bootstrapClubs} from './genesis.mjs';

const scope='synthetic-CC-only';
function bindings(){
 const clubs=bootstrapClubs(),players=[],rights=[];
 for(const club of clubs.filter(c=>c.active)){
  rights.push({id:'S1:participation:'+club.id,club:club.id,season:1,kind:'participation',
   amount:club.division===1?7500000n:1500000n,irrevocable:true,credited:false});
  for(let i=0;i<23;i++){
   const numericId=players.length+1;
   players.push({id:'finance:'+numericId,numericId,scope,owner:club.id,sportingClub:club.id,active:true,loan:null,
    contract:{annual:55000n,startSeason:1,startDay:1,endSeason:2,term:2}});
  }
 }
 return {clubs,players,rights};
}

test('D05F reports all 256 independent club rows and catches one uncovered club',()=>{
 const fixture=bindings(),covered=auditGenesisFinance(fixture);
 assert.equal(covered.status,'ADMISSION_ARITHMETIC_OK');
 assert.equal(covered.coveredClubs,256);
 const weakest=fixture.clubs.find(c=>c.active&&c.status===4&&c.division===2);
 fixture.players.find(p=>p.owner===weakest.id).contract.annual=10000000n;
 const hold=auditGenesisFinance(fixture);
 assert.equal(hold.status,'HOLD');
 assert.equal(hold.coveredClubs,255);
 assert.deepEqual(hold.deficitClubs,[weakest.id]);
 assert.ok(hold.rows.find(row=>row.id===weakest.id).deficit>0n);
});

test('D05F rejects a duplicate player and a substituted participation guarantee',()=>{
 const duplicate=bindings();duplicate.players[1].numericId=duplicate.players[0].numericId;
 assert.throws(()=>auditGenesisFinance(duplicate),/player identity/);
 const rights=bindings();rights.rights[0].amount++;
 assert.throws(()=>auditGenesisFinance(rights),/participation authority/);
});

test('S0 canonical primary target witness leaves D05F unevaluated',async()=>{
 const {digest,prepareGenesis}=await import('./genesis.mjs');
 const {makeGenesisEvidence}=await import('./genesis-evidence.mjs');
 const seed=52841542,players=[];
 const inventory={scope,kind:'synthetic-retained-inventory',complete:true,players,inventoryDigest:await digest(players)};
 const result=await prepareGenesis(seed,inventory,{scope,slotIds:[]},{stopAtFirstTargetBlock:true});
 const evidence=await makeGenesisEvidence(seed,'fixture-revision',result);
 assert.equal(evidence.preparation.status,'BLOCKED');
 assert.equal(evidence.primaryTarget.maximum,90);
 assert.equal(evidence.primaryTarget.totalSlots,5888);
 assert.ok(evidence.primaryTarget.observedCount<5888);
 assert.ok(evidence.primaryTarget.referenceWitness.target>90);
 assert.equal(evidence.primaryTarget.unattainableSlots,null);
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
 setContracts(limit,1899500n,100000n,1000n); // Zero remaining cash after S2.
 setContracts(oneShort,1899500n,100000n,1001n);
 setContracts(current,950000n,50000n,4500001n);

 const admission=auditGenesisFinance(fixture);
 const report=await makeGenesisEvidence(52841542,'fixture-revision',{...fixture,admission,status:'HOLD'});
 const wallet=[75000000n,40000000n,20000000n,10000000n,5000000n];
 const actual=new Map(report.finance.rows.map(row=>[row.id,row]));
 let totalDeficit=0n;
 const expectedDeficitClubs=[];
 for(const club of fixture.clubs.filter(c=>c.active)){
  const endBySeason=[0n,0n,0n];
  let cash=wallet[club.status];
  let afterS1,afterS2;
  for(let season=1;season<=2;season++){
   cash+=season===1&&club.division===1?7500000n:1500000n;
   for(const p of fixture.players.filter(p=>p.owner===club.id)){
    if(season===1)endBySeason[p.contract.endSeason-1]+=p.contract.annual;
    if(p.contract.endSeason>=season)cash-=p.contract.annual;
   }
   if(season===1)afterS1=cash;
   else afterS2=cash;
  }
  const row=actual.get(club.id);
  const lowest=[wallet[club.status],afterS1,afterS2].sort((a,b)=>a<b?-1:a>b?1:0)[0];
  const deficit=lowest<0n?-lowest:0n;
  assert.equal(row.currentDeficit,afterS1<0n?-afterS1:0n,club.id);
  assert.equal(row.deficit,deficit,club.id);
  assert.equal(row.spendable,lowest>0n?lowest:0n,club.id);
  assert.equal(row.clubStatus,club.status,club.id);
  assert.equal(row.division,club.division,club.id);
  assert.deepEqual(row.obligationsByExpiry,endBySeason.map((annual,i)=>({endSeason:i+1,annual})),club.id);
  if(deficit>0n)expectedDeficitClubs.push(club.id);
  totalDeficit+=deficit;
 }
 assert.equal(actual.size,256);
 assert.equal(actual.get(stress.id).status,'STRESS');
 assert.equal(actual.get(stress.id).deficit,2300000n);
 assert.equal(actual.get(limit.id).status,'COVERED');
 assert.equal(actual.get(limit.id).spendable,0n);
 assert.equal(actual.get(oneShort.id).deficit,1n);
 assert.equal(actual.get(current.id).status,'UNDERCOVERED');
 assert.equal(actual.get(current.id).currentDeficit,1n);
 assert.equal(report.finance.status,'HOLD');
 assert.equal(report.finance.coveredClubs,253);
 assert.deepEqual(report.finance.deficitClubs,expectedDeficitClubs);
 assert.equal(report.finance.sumDeficit,totalDeficit);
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
