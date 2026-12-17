import test from 'node:test';
import assert from 'node:assert/strict';
import {openingSport} from './genesis.mjs';
import {dispatchSynthetic} from './runtime.mjs';
import {leagueForfeitScore,planKnockoutCalendar,resolveKnockoutDay} from './knockout-adapter.mjs';

const scope='synthetic-CC-only';
const seed=52841542;
const C=globalThis.ECOV2;
const tableSeed=Array.from(await C.streamDigest(seed,'sport-fixtures',[1],0),byte=>byte.toString(16).padStart(2,'0')).join('');
const award=(fixture,kind)=>({
 fixtureId:fixture.id,scope,official:false,fixtureDigest:'synthetic-fixture',
 kind,score:kind==='double-forfeit'?[0,0]:[fixture.mode==='second-leg'?4:3,0],winner:kind==='double-forfeit'?null:fixture.home,
 advance:kind==='double-forfeit'||fixture.mode==='regulation'||fixture.mode==='first-leg'?null:fixture.home,
 doubleElimination:kind==='double-forfeit'&&fixture.mode!=='regulation',
});

async function openingCup(all=false){
 const league=await openingSport(seed);
 const canonical=await planKnockoutCalendar(1);
 const fixtures=all?league.fixtures:league.fixtures.filter(fixture=>fixture.competitionId==='int-1');
 const plan=all?canonical:{...canonical,ties:canonical.ties.filter(tie=>tie.competitionId==='int-1')};
 return {plan,state:{scope,season:1,fixtures,results:fixtures.map(fixture=>award(fixture,'double-forfeit'))}};
}
async function resolveCup(plan,state,doubleTies){
 for(const day of [...new Set(plan.ties.flatMap(tie=>tie.slots.map(slot=>slot.day)))].sort((a,b)=>a-b)){
  const projection=await resolveKnockoutDay(plan,state,tableSeed,day);
  for(const fixture of projection.fixtures){
   state.results.push(award(fixture,doubleTies.has(fixture.tieKey)?'double-forfeit':'away-forfeit'));
  }
 }
 return resolveKnockoutDay(plan,state,tableSeed,55);
}

test('D07/D04B rejects a malformed administrative league receipt before seeding',async()=>{
 const {plan,state}=await openingCup();
 const fixture=state.fixtures[0], receipt=award(fixture,'away-forfeit');
 assert.deepEqual(leagueForfeitScore(fixture,receipt),{homeGoals:3,awayGoals:0,doubleForfeit:false});
 assert.throws(()=>leagueForfeitScore(fixture,{...receipt,winner:fixture.away}),/forfeit evidence/);
 assert.throws(()=>leagueForfeitScore(fixture,{...receipt,advance:fixture.home}),/forfeit evidence/);
 state.results[0]={...receipt,score:[0,0]};
 await assert.rejects(resolveKnockoutDay(plan,state,tableSeed,36),/forfeit evidence/);
});

test('D07/D04C preserves bye advancement and both finalist rewards without a title',async()=>{
 const {plan,state}=await openingCup();
 const eliminated='int-1:playoffs:p512',final='int-1:final:final';
 const result=await resolveCup(plan,state,new Set([eliminated,final]));
 assert.equal(result.completed,true);
 const ties=new Map(result.resolutions);
 assert.equal(ties.get(eliminated).kind,'DOUBLE_ELIMINATION');
 const firstLeg=plan.ties.find(tie=>tie.key===eliminated).slots[0].marker;
 const secondLeg=plan.ties.find(tie=>tie.key===eliminated).slots[1].marker;
 const legs=state.results.filter(receipt=>{
  const [home,away]=receipt.fixtureId.split(':').slice(-2);
  return ties.get(eliminated).opponents.includes(home)&&ties.get(eliminated).opponents.includes(away);
 }).map(receipt=>receipt.fixtureId.split(':')[3]).filter(marker=>marker===firstLeg||marker===secondLeg);
 assert.deepEqual(legs,[firstLeg]);
 const bye=plan.ties.find(tie=>tie.participants.some(slot=>slot.tieKey===eliminated));
 assert.equal(ties.get(bye.key).kind,'BYE');
 assert.equal(ties.get(bye.key).opponents.length,1);
 assert.equal(ties.get(final).kind,'DOUBLE_ELIMINATION');
 const [cup]=result.cups;
 assert.equal(cup.titleholder,null);
 assert.deepEqual(cup.rows.filter(row=>row.band===1).map(row=>row.id).sort(),[...ties.get(final).opponents].sort());
 assert.equal(cup.rows.some(row=>row.band===0),false);
 for(const id of ties.get(eliminated).opponents)assert.equal(cup.rows.find(row=>row.id===id).band,4);
 const {alloc,unissued}=globalThis.ECOV2.cupRewards(cup.id,cup.rows);
 const finalists=alloc.filter(row=>ties.get(final).opponents.includes(row.id));
 assert.equal(finalists.length,2);
 assert.ok(finalists[0].amount-finalists[1].amount<=1n&&finalists[1].amount-finalists[0].amount<=1n);
 assert.equal(alloc.reduce((total,row)=>total+row.amount,unissued),450000000n);
});

test('D07/D04C rejects malformed scores on deciding knockout receipts',async()=>{
 const final='int-1:final:final';
 for(const double of [false,true]){
  const {plan,state}=await openingCup();
  const sealed=await resolveCup(plan,state,new Set(double?[final]:[]));
  assert.equal(sealed.completed,true);
  const {marker}=plan.ties.find(row=>row.key===final).slots[0];
  const index=state.results.findIndex(row=>row.fixtureId.startsWith('season:1:int-1:'+marker+':'));
  assert.notEqual(index,-1);
  const receipt=state.results[index];
  for(const score of [[...receipt.score,9],null]){
   state.results[index]={...receipt,score};
   await assert.rejects(resolveKnockoutDay(plan,state,tableSeed,55),/knockout receipt score/);
  }
 }
});

test('D07/D01E keeps a final bye on HOLD without inferring the title',async()=>{
 const {plan,state}=await openingCup(true);
 const result=await resolveCup(plan,state,new Set(['int-1:semifinals:s1']));
 assert.equal(result.completed,false);
 assert.equal(result.holdReason,'final bye title authority unresolved');
 assert.equal(new Map(result.resolutions).get('int-1:final:final').kind,'BYE');
 assert.deepEqual(result.cups,[]);
 Object.assign(state,{version:C.config.version,seed,day:55,revision:0,dayAccrued:false,
  lastAt:C.instant(1,55),lastOrder:0,clubs:[],players:[],pending:[],auctions:[],offers:[],
  negotiations:[],accrued:[],indemnities:[],claims:[],rights:[],otherPaymentDeadlines:[],
  receipts:{},coverageByDay:[{day:55,complete:false}]});
 const event={scope,seed,id:'advance-g56',kind:'ADVANCE_DAY',actor:'SYSTEM',
  at:C.instant(1,56),order:1,expectedRevision:0};
 const blocked=await dispatchSynthetic(state,event);
 assert.equal(blocked.status,'BLOCKED');
 assert.equal(blocked.reason,result.holdReason);
 assert.equal(blocked.state,state);
 assert.equal(state.day,55);
 assert.deepEqual(state.receipts,{});
});
