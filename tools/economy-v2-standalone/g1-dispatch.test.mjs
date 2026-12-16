import assert from 'node:assert/strict';
import test from 'node:test';
import participants from '../../backend/catalogues/season-1.participants.json' with {type:'json'};
import {bootstrapClubs,digest} from './genesis.mjs';
import {dispatchSynthetic,replaySynthetic} from './runtime.mjs';

const C=globalThis.ECOV2;
const scope='synthetic-CC-only';

async function fixture(){
 const clubs=bootstrapClubs();
 const domestic=participants.bindings.filter(b=>!b.competitionId.startsWith('int-')).map(b=>({
  id:b.competitionId,rows:b.clubIds.map((id,i)=>({id,rank:i+1,points:BigInt(50-i)})),
 }));
 const resolutions=domestic.map(({id,rows})=>{
  const first=id.endsWith('-1');
  return [id+(first?':playout:playout':':promotionPlayoffs:final'),{kind:'DECIDED',
   opponents:first?rows.slice(12,14).map(r=>r.id):[rows[2].id,rows[3].id],
   winner:first?rows[12].id:rows[2].id}];
 });
 const cups=participants.bindings.filter(b=>b.competitionId.startsWith('int-')).map(b=>({
  id:b.competitionId,titleholder:b.clubIds[0],rows:b.clubIds.map((id,i)=>({id,rank:i+1,band:i===0?0:i===1?1:i<4?2:i<8?3:i<12?4:5})),
 }));
 const close={scope,season:1,calendarHash:'synthetic-fixture-calendar',resolutions,cups,domestic};
 const owner=domestic.find(row=>row.id==='IT-1').rows[0].id;
 const player={id:'fixture-player',numericId:1,age:20,active:true,owner,sportingClub:owner,registered:true,available:true,
  contract:{annual:55000n,startSeason:1,startDay:1,endSeason:1,term:1},loan:null,deferredRenewal:null,academy:null};
 const state={scope,version:C.config.version,seed:12441,season:1,day:56,dayAccrued:false,revision:0,
  lastAt:C.instant(1,56),lastOrder:0,clubs,players:[player],pending:[],auctions:[],offers:[],negotiations:[],
  accrued:[{id:'accrued-fixture',player:player.id,club:owner,season:1,units:C.wageUnits(55000n,55)}],indemnities:[],
  claims:[],rights:[],results:[],fixtures:[],otherPaymentDeadlines:[],receipts:{},coverageByDay:[],
  resultsComplete:false,rewardsComplete:false,accountingClosed:false,knockoutClose:{...close,digest:await digest(close)}};
 return {state,owner,relegated:domestic.find(row=>row.id==='IT-1').rows[14].id,promoted:domestic.find(row=>row.id==='IT-2').rows[0].id};
}

function event(s,kind,at){
 return {id:kind+':'+s.season,scope,seed:s.seed,kind,at,order:s.lastOrder+1,expectedRevision:s.revision,actor:'SYSTEM'};
}

test('sealed G56 settlement and exact G1 opening replay through the standalone dispatcher',async()=>{
 const {state,owner,relegated,promoted}=await fixture();
 const settle=event(state,'SETTLE_ANNUAL',C.instant(1,56));
 const broken=structuredClone(state);broken.knockoutClose.domestic[0].rows[0].points++;
 await assert.rejects(dispatchSynthetic(broken,settle),/competition seal digest/);
 const early=await dispatchSynthetic(state,event(state,'OPEN_SEASON',C.instant(2,1)));
 assert.equal(early.status,'BLOCKED');
 const accounting=await dispatchSynthetic(state,settle);
 assert.equal(accounting.status,'APPLIED');
 assert.equal(accounting.state.accountingClosed,true);
 assert.equal(accounting.state.accrued.length,0);
 assert.equal(accounting.receipt.effect.sinks.$cc,'55000');
 assert.ok(accounting.state.rights.some(r=>r.kind==='cup-placement'&&r.credited));
 assert.equal(accounting.state.nextSeasonProjection.status,'PROJECTED');
 assert.equal(accounting.state.nextSeasonProjection.schedule.fixtures.length,3984);
 const open=event(accounting.state,'OPEN_SEASON',C.instant(2,1));
 const late=await dispatchSynthetic(accounting.state,{...open,at:open.at+1});
 assert.equal(late.status,'BLOCKED');
 const opened=await dispatchSynthetic(accounting.state,open);
 assert.equal(opened.status,'APPLIED');
 const next=opened.state;
 assert.equal(next.season,2);assert.equal(next.day,1);
 assert.equal(next.clubs.find(c=>c.id===promoted).division,1);
 assert.equal(next.clubs.find(c=>c.id===relegated).division,2);
 assert.equal(next.clubs.find(c=>c.id===owner).coefficientHistory.length,1);
 assert.equal(next.players[0].age,21);assert.equal(next.players[0].owner,null);
 assert.equal(next.rights.filter(r=>r.season===2&&r.kind==='participation'&&r.credited).length,256);
 assert.equal(next.fixtures.filter(f=>f.season===2).length,3984);
 assert.equal((await dispatchSynthetic(next,open)).status,'REPLAY');
 const replay=await replaySynthetic(state,[settle,open],await digest(next));
 assert.equal(replay.status,'MATCH');
 assert.equal(state.season,1);assert.equal(state.accrued.length,1);
});
