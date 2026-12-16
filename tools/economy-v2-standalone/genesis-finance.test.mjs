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
