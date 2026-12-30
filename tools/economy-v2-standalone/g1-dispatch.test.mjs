import assert from 'node:assert/strict';
import test from 'node:test';
import participants from '../../backend/catalogues/season-1.participants.json' with {type:'json'};
import {bootstrapClubs,digest} from './genesis.mjs';
import {dispatchSynthetic,replaySynthetic,runManagedTransition} from './runtime.mjs';
import {projectMembership,verifyLeagueInventory} from './season-opening.mjs';

const C=globalThis.ECOV2;
const scope='synthetic-CC-only';

async function fixture(){
 const clubs=bootstrapClubs();
 // Explicit funding of this isolated lifecycle fixture (not the S0 allocator).
 for(const c of clubs)if(c.active)c.cash=[75000000n,40000000n,20000000n,10000000n,5000000n][c.status];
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
  id:b.competitionId,titleholder:b.clubIds[0],rows:b.clubIds.map((id,i)=>({id,rank:i+1,leagueWins:i<12?4:0,leagueDraws:2,band:i===0?0:i===1?1:i<4?2:i<8?3:i<12?4:5})),
 }));
 for(const cup of cups)resolutions.push([cup.id+':final:final',{
  kind:'DECIDED',winner:cup.titleholder,opponents:cup.rows.slice(0,2).map(row=>row.id),
 }]);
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
 const inactive=next.clubs.filter(club=>!club.active);
 assert.equal(inactive.length,64);
 assert.ok(inactive.every(club=>club.cash===0n&&club.division===null&&club.management==='AI'));
 const inactiveIds=new Set(inactive.map(club=>club.id));
 assert.ok(next.rights.every(right=>!inactiveIds.has(right.club)));

 assert.equal((await dispatchSynthetic(next,open)).status,'REPLAY');
 const replay=await replaySynthetic(state,[settle,open],await digest(next));
 assert.equal(replay.status,'MATCH');
 assert.equal(state.season,1);assert.equal(state.accrued.length,1);
});

test('D07E G1 retirement clears future salary and registration exactly once',async()=>{
 const {state,owner}=await fixture(),player=state.players[0];
 player.age=39;
 player.contract={...player.contract,endSeason:3,term:3};
 const settle=event(state,'SETTLE_ANNUAL',C.instant(1,56));
 const closed=await dispatchSynthetic(state,settle);
 assert.equal(closed.status,'APPLIED');
 assert.equal(closed.receipt.effect.sinks.$cc,'55000');
 assert.equal(closed.state.nextSeasonProjection.tenure[0].retires,true);
 const open=event(closed.state,'OPEN_SEASON',C.instant(2,1));
 const opened=await dispatchSynthetic(closed.state,open);
 assert.equal(opened.status,'APPLIED');
 const retired=opened.state.players[0];
 assert.deepEqual({
  age:retired.age,active:retired.active,available:retired.available,registered:retired.registered,
  owner:retired.owner,sportingClub:retired.sportingClub,contract:retired.contract,salaryFactor:retired.salaryFactor,
 },{
  age:40,active:false,available:false,registered:false,
  owner:null,sportingClub:null,contract:null,salaryFactor:null,
 });
 assert.equal(globalThis.ECOV2_WORLD.obligations(opened.state,owner,2),0n);
 assert.equal((await dispatchSynthetic(opened.state,open)).status,'REPLAY');
 assert.equal((await replaySynthetic(state,[settle,open],await digest(opened.state))).status,'MATCH');
 assert.equal(state.players[0].age,39);
 assert.equal(state.players[0].owner,owner);
});

function withoutTitle(close,id){
 const cup=close.cups.find(row=>row.id===id);
 const final=close.resolutions.find(([key])=>key===id+':final:final')[1];
 const previousChampion=cup.rows.find(row=>row.band===0);
 previousChampion.band=1;
 cup.titleholder=null;
 Object.assign(final,{kind:'DOUBLE_ELIMINATION',winner:null});
}

test('D07/D01E honors domestic 3+3 and the sole eligible holder without inventing a title',async()=>{
 const {state}=await fixture(),close=structuredClone(state.knockoutClose);
 withoutTitle(close,'int-1');
 withoutTitle(close,'int-2');
 const ordinary=projectMembership(close);
 const bindings=new Map(ordinary.bindings.map(row=>[row.competitionId,row.clubIds]));
 const domestic=close.domestic.filter(row=>row.id.endsWith('-1'));
 assert.equal(ordinary.status,'PROJECTED');
 assert.deepEqual(ordinary.moves,[]);
 for(const {id,rows} of domestic){
  const national=ids=>ids.filter(club=>club.startsWith(id.slice(0,-1)));
  assert.deepEqual(national(bindings.get('int-1')),rows.slice(0,3).map(row=>row.id));
  assert.deepEqual(national(bindings.get('int-2')),rows.slice(3,6).map(row=>row.id));
 }

 const italy=domestic.find(row=>row.id==='IT-1').rows.map(row=>row.id),holder=italy[3];
 const federation=close.cups.find(row=>row.id==='int-2');
 assert.ok(federation.rows.some(row=>row.id===holder));
 const previousFinalists=federation.rows.filter(row=>row.band===1);
 for(const row of previousFinalists)row.band=2;
 federation.rows.find(row=>row.id===holder).band=0;
 federation.titleholder=holder;
 Object.assign(close.resolutions.find(([key])=>key==='int-2:final:final')[1],{
  kind:'DECIDED',winner:holder,opponents:[holder,federation.rows.find(row=>row.id!==holder).id],
 });
 const projected=projectMembership(close);
 assert.deepEqual(projected.moves,[{competitionId:'int-1',holder,displaced:italy[2],source:'int-2'}]);
 const clubs=id=>projected.bindings.find(row=>row.competitionId===id).clubIds;
 assert.deepEqual(clubs('int-1').filter(id=>id.startsWith('IT-')),[italy[0],italy[1],holder]);
 assert.deepEqual(clubs('int-2').filter(id=>id.startsWith('IT-')),[italy[2],italy[4],italy[5]]);
 assert.equal(new Set([...clubs('int-1'),...clubs('int-2')]).size,48);
});

test('D07/D01E rejects contradictory playoff and title evidence and holds a domestic vacancy',async()=>{
 const {state}=await fixture(),close=state.knockoutClose;
 const invalid=structuredClone(close);
 const invalidFinal=invalid.resolutions.find(([key])=>key==='IT-2:promotionPlayoffs:final')[1];
 invalidFinal.kind='DOUBLE_ELIMINATION';
 assert.throws(()=>projectMembership(invalid),/promotion playoff winner/);
 const invented=structuredClone(close);
 withoutTitle(invented,'int-1');
 invented.cups.find(row=>row.id==='int-1').titleholder=close.cups.find(row=>row.id==='int-1').titleholder;
 assert.throws(()=>projectMembership(invented),/sealed cup title outcome/);

 const {digest:previousDigest,...modified}=structuredClone(close);
 const final=modified.resolutions.find(([key])=>key==='IT-2:promotionPlayoffs:final')[1];
 Object.assign(final,{kind:'DOUBLE_ELIMINATION',winner:null});
 state.knockoutClose={...modified,digest:await digest(modified)};
 const settled=await dispatchSynthetic(state,event(state,'SETTLE_ANNUAL',C.instant(1,56)));
 assert.equal(settled.status,'APPLIED');
 assert.deepEqual(settled.state.nextSeasonProjection.details,[{country:'IT',D1:-1,D2:1}]);
 const blocked=await dispatchSynthetic(settled.state,event(settled.state,'OPEN_SEASON',C.instant(2,1)));
 assert.equal(blocked.status,'BLOCKED');
 assert.match(blocked.reason,/domestic vacancies or excess/);
 assert.equal(blocked.state,settled.state);
 assert.equal(blocked.state.season,1);
});

test('a binding deferred renewal activates once when the loan ends at G1',async()=>{
 const {state,owner}=await fixture(),player=state.players[0];
 const borrower=state.clubs.find(club=>club.active&&club.id!==owner).id;
 player.sportingClub=borrower;
 player.loan={owner,receiver:borrower,share:10,endSeason:1,option:null};
 player.deferredRenewal={annual:60500n,startSeason:2,startDay:1,endSeason:3,term:2};
 state.pending.push({id:'bound-deferred-renewal',player:player.id,club:owner,kind:'renewal',
  at:{season:2,day:1},binding:true,slot:false,held:0n,delta0:0n,delta1:60500n*1100n,
  contract:structuredClone(player.deferredRenewal)});
 state.accrued[0].units=27500n*1100n;
 state.accrued.push({id:'borrower-share',player:player.id,club:borrower,season:1,units:27500n*1100n});
 const settle=event(state,'SETTLE_ANNUAL',C.instant(1,56));
 const closed=await dispatchSynthetic(state,settle);
 assert.equal(closed.status,'APPLIED');
 assert.equal(closed.receipt.effect.sinks.$cc,'55000');
 assert.equal(closed.state.pending.length,1);
 const open=event(closed.state,'OPEN_SEASON',C.instant(2,1));
 const opened=await dispatchSynthetic(closed.state,open);
 assert.equal(opened.status,'APPLIED');
 const returned=opened.state.players[0];
 assert.equal(returned.owner,owner);
 assert.equal(returned.sportingClub,owner);
 assert.equal(returned.registered,false);
 assert.equal(returned.loan,null);
 assert.equal(returned.deferredRenewal,null);
 assert.deepEqual(returned.contract,player.deferredRenewal);
 assert.equal(opened.state.pending.length,0);
 assert.equal(globalThis.ECOV2_WORLD.obligations(opened.state,owner,2),60500n);
 assert.equal(globalThis.ECOV2_WORLD.obligations(opened.state,borrower,2),0n);
 const replay=await replaySynthetic(state,[settle,open],await digest(opened.state));
 assert.equal(replay.status,'MATCH');
 assert.equal(state.players[0].sportingClub,borrower);
});

test('a G55 termination settles at G1 without paying an expired term twice',async()=>{
 const {state:closing,owner}=await fixture(),player=closing.players[0];
 closing.clubs.find(club=>club.id===owner).management="HUMAN";
 const lastSportingDay={...closing,day:55,lastAt:C.instant(1,55),knockoutClose:null,accrued:[]};
 const command={...event(lastSportingDay,'TERMINATE',C.instant(1,55)+1),
  actor:'HUMAN',club:owner,player:player.id};
 const expired=structuredClone(lastSportingDay);
 await assert.rejects(dispatchSynthetic(expired,command),/contract expires before termination cutoff/);

 player.deferredRenewal={annual:60500n,startSeason:2,startDay:1,endSeason:3,term:2};
 lastSportingDay.pending=[{id:'bound-deferred-renewal',player:player.id,club:owner,kind:'renewal',
  at:{season:2,day:1},binding:true,slot:false,held:0n,delta0:0n,delta1:60500n*1100n,
  contract:structuredClone(player.deferredRenewal)}];
 const accepted=await dispatchSynthetic(lastSportingDay,command);
 assert.equal(accepted.status,'APPLIED');
 assert.deepEqual(accepted.state.pending.find(row=>row.kind==='termination').at,{season:2,day:1});
 assert.equal(accepted.state.players[0].owner,owner);
 assert.deepEqual(accepted.state.indemnities,[]);

 // Supply the independent sealed G56 fixture after the last day's accrual.
 const ready={...accepted.state,day:56,lastAt:C.instant(1,56),
  knockoutClose:closing.knockoutClose,accrued:closing.accrued};
 const settle=event(ready,'SETTLE_ANNUAL',C.instant(1,56));
 const closed=await dispatchSynthetic(ready,settle);
 assert.equal(closed.status,'APPLIED');
 assert.equal(closed.receipt.effect.sinks.$cc,'55000');
 assert.equal(closed.state.players[0].owner,owner);
 assert.deepEqual(closed.state.indemnities,[]);

 const open=event(closed.state,'OPEN_SEASON',C.instant(2,1));
 const opened=await dispatchSynthetic(closed.state,open);
 assert.equal(opened.status,'APPLIED');
 assert.equal(opened.receipt.effect.sinks.$cc,'0');
 assert.equal(opened.state.players[0].owner,null);
 assert.equal(opened.state.players[0].contract,null);
 assert.equal(opened.state.players[0].rehireBan[owner],3);
 assert.deepEqual(opened.state.pending,[]);
 assert.deepEqual(opened.state.indemnities.map(row=>[row.season,C.consolidateIndemnity(row.units)]),
  [[2,15125n],[3,15125n]]);
 const again=await dispatchSynthetic(opened.state,open);
 assert.equal(again.status,'REPLAY');
 const replay=await replaySynthetic(ready,[settle,open],await digest(opened.state));
 assert.equal(replay.status,'MATCH');

 const retiring=structuredClone(ready);
 retiring.players[0].age=39;
 const retiredClose=await dispatchSynthetic(retiring,settle);
 const retiredOpen=await dispatchSynthetic(retiredClose.state,open);
 assert.equal(retiredOpen.status,'APPLIED');
 assert.equal(retiredOpen.state.players[0].active,false);
 assert.deepEqual(retiredOpen.state.indemnities,[]);
 assert.deepEqual(retiredOpen.state.pending,[]);
});

test('a third-party transfer agreed during a simple loan settles after the G1 return',async()=>{
 const {state:closing,owner}=await fixture(),player=closing.players[0];
 const [borrower,buyer]=closing.clubs.filter(club=>club.active&&club.id!==owner).slice(0,2).map(club=>club.id);
 for(const club of closing.clubs)if([owner,borrower,buyer].includes(club.id))club.management='HUMAN';
 player.sportingClub=borrower;
 player.contract={...player.contract,endSeason:2,term:2};
 player.loan={owner,receiver:borrower,share:10,fee:20000n,endSeason:1,option:null};
 closing.accrued[0].units=27500n*1100n;
 closing.accrued.push({id:'borrower-share',player:player.id,club:borrower,season:1,units:27500n*1100n});
 const before={...closing,day:8,lastAt:C.instant(1,8),knockoutClose:null,accrued:[]};
 const send=(state,kind,club,fields={})=>{
  const e={...event(state,kind,state.lastAt+1),actor:'HUMAN',club,player:player.id,...fields};
  return {e,result:globalThis.ECOV2_WORLD.dispatch(state,e)};
 };
 const protectedLoan=structuredClone(before);
 protectedLoan.players[0].loan.option={currency:'CC',price:60000n,exercised:false};
 assert.throws(()=>send(protectedLoan,'TRANSFER_OFFER',buyer,{price:100000n,days:2}),/human transfer authority/);
 const price=100000n,annual=60000n;
 const offer=send(before,'TRANSFER_OFFER',buyer,{price,days:2});
 const accepted=send(offer.result.state,'ACCEPT_PRICE',owner,{offer:offer.e.id}).result.state;
 const negotiate={...event(accepted,'OPEN_NEGOTIATION',accepted.lastAt+1),actor:'HUMAN',
  club:buyer,player:player.id,offer:offer.e.id,requestKind:'transfer'};
 const quoted=globalThis.ECOV2_WORLD.dispatch(accepted,negotiate,{
  kind:'salary-requests',eventId:negotiate.id,revision:accepted.revision,requests:{'2':annual},
 }).state;
 const expiring=structuredClone(quoted);
 expiring.players[0].contract={...expiring.players[0].contract,endSeason:1,term:1};
 assert.throws(()=>send(expiring,'CONFIRM_TRANSFER',buyer,{offer:offer.e.id,term:2}),/seller contract coverage/);
 const confirmed=send(quoted,'CONFIRM_TRANSFER',buyer,{offer:offer.e.id,term:2}).result.state;
 const agreement=confirmed.pending[0],agent=6000n,fee=5000n;
 assert.deepEqual(agreement.at,{season:2,day:1});
 assert.equal(agreement.lastDay,13);
 assert.equal(agreement.held,price+agent);
 assert.equal(confirmed.players[0].owner,owner);
 assert.equal(confirmed.players[0].sportingClub,borrower);
 assert.equal(confirmed.players[0].loan.fee,20000n);
 assert.equal(agreement.delta0,0n);
 assert.equal(agreement.delta1,annual*1100n);

 // Supply the sealed G56 fixture after the loan wages have accrued.
 const ready={...confirmed,day:56,lastAt:C.instant(1,56),
  knockoutClose:closing.knockoutClose,accrued:closing.accrued};
 const settle=event(ready,'SETTLE_ANNUAL',C.instant(1,56));
 const closed=await dispatchSynthetic(ready,settle);
 assert.equal(closed.status,'APPLIED');
 assert.equal(closed.receipt.effect.sinks.$cc,'55000');
 assert.equal(closed.state.pending.length,1);
 const open=event(closed.state,'OPEN_SEASON',C.instant(2,1));
 const opened=await dispatchSynthetic(closed.state,open);
 assert.equal(opened.status,'APPLIED');
 assert.equal(opened.state.players[0].owner,buyer);
 assert.equal(opened.state.players[0].sportingClub,buyer);
 assert.equal(opened.state.players[0].loan,null);
 assert.equal(opened.state.players[0].contract.annual,annual);
 assert.equal(opened.state.players[0].contract.startSeason,2);
 assert.deepEqual(opened.state.pending,[]);
 assert.deepEqual(opened.state.indemnities,[]);
 assert.equal(opened.receipt.effect.sinks.$cc,String(agent+fee));
 const balance=(state,id)=>state.clubs.find(club=>club.id===id).cash;
 const participation=id=>opened.state.rights.find(right=>right.id==='S2:participation:'+id).amount;
 assert.equal(balance(opened.state,buyer)-balance(closed.state,buyer)-participation(buyer),-price-agent);
 assert.equal(balance(opened.state,owner)-balance(closed.state,owner)-participation(owner),price-fee);
 assert.equal(balance(opened.state,borrower)-balance(closed.state,borrower)-participation(borrower),0n);
 assert.equal((await replaySynthetic(ready,[settle,open],await digest(opened.state))).status,'MATCH');
});

test('D07/D01E rejects duplicate seals, duplicate cup members and outsiders in finals',async()=>{
 const {state}=await fixture(),original=state.knockoutClose;
 const duplicateTie=structuredClone(original);
 duplicateTie.resolutions.push(duplicateTie.resolutions[0]);
 assert.throws(()=>projectMembership(duplicateTie),/duplicate competition or tie evidence/);
 const duplicateTable=structuredClone(original);
 duplicateTable.domestic[1]=duplicateTable.domestic[0];
 assert.throws(()=>projectMembership(duplicateTable),/duplicate competition or tie evidence/);
 const duplicateMember=structuredClone(original);
 duplicateMember.cups[0].rows[2].id=duplicateMember.cups[0].rows[1].id;
 assert.throws(()=>projectMembership(duplicateMember),/sealed cup member inventory/);
 const outsider=structuredClone(original);
 const cup=outsider.cups[0];
 const final=outsider.resolutions.find(([key])=>key===cup.id+':final:final')[1];
 final.opponents[1]='IT-outsider';
 assert.throws(()=>projectMembership(outsider),/sealed cup finalist membership/);
 assert.equal(projectMembership(original).status,'PROJECTED');
});


test('D07/D01E rejects rehashed closing membership substitutions before accounting',async()=>{
 const {state}=await fixture();
 const check=async (mutate,pattern)=>{
  const variant=structuredClone(state),{digest:old,...close}=variant.knockoutClose;
  mutate(close);variant.knockoutClose={...close,digest:await digest(close)};
  const before=structuredClone(variant);
  await assert.rejects(dispatchSynthetic(variant,event(variant,'SETTLE_ANNUAL',C.instant(1,56))),pattern);
  assert.deepEqual(variant,before);
 };
 await check(close=>{close.season++;},/closing season identity/);
 await check(close=>{const [a,b]=close.domestic.filter(row=>row.id.startsWith('IT-'));[a.rows[0].id,b.rows[0].id]=[b.rows[0].id,a.rows[0].id];},/closing domestic membership authority/);
 await check(close=>{const [a,b]=close.cups;b.rows[0].id=a.rows[0].id;},/closing international membership authority/);
 await check(close=>{close.cups[0].rows[2].id=state.clubs.find(c=>!c.active).id;},/closing international membership authority/);
 // Rehashed substitution within the same country and active membership
 // passes the quota alone, but not the actual league schedule inventory.
 const cupMembers=new Set(state.knockoutClose.cups.flatMap(cup=>cup.rows.map(row=>row.id)));
 for(const cup of state.knockoutClose.cups){
  const rotation=cup.rows.map(row=>row.id);
  for(let round=1;round<=6;round++){
   for(let i=0;i<12;i++)state.fixtures.push({id:cup.id+':'+round+':'+i,season:1,competitionId:cup.id,
    marker:'I0'+round,home:rotation[i],away:rotation[23-i]});
   rotation.splice(1,0,rotation.pop());
  }
 }
 await check(close=>{
  const row=close.cups[0].rows[2],country=row.id.split('-')[0];
  row.id=state.clubs.find(c=>c.active&&c.country===country&&!cupMembers.has(c.id)).id;
 },/closing international schedule membership/);
});


test('D07/TIMEG integrated transition replays and rejects a rehashed career projection',async()=>{
 const {state}=await fixture(),done=await runManagedTransition(state);
 assert.equal(done.status,'COMPLETE');assert.equal(done.state.season,2);assert.equal(done.state.day,1);
 assert.deepEqual(done.commands.map(c=>c.kind),['SETTLE_ANNUAL','OPEN_SEASON']);
 assert.equal((await verifyLeagueInventory(done.state)).fixtures.length,3984);
 const badLeague=structuredClone(done.state);badLeague.leagueAuthority.participantsHash='wrong';
 await assert.rejects(verifyLeagueInventory(badLeague),/league participants hash/);
 assert.equal((await replaySynthetic(state,done.commands,await digest(done.state))).status,'MATCH');
 const closed=await dispatchSynthetic(state,done.commands[0]);
 const forged=structuredClone(closed.state),{digest:old,...body}=forged.nextSeasonProjection;
 body.tenure[0].age++;forged.nextSeasonProjection={...body,digest:await digest(body)};
 await assert.rejects(dispatchSynthetic(forged,done.commands[1]),/opening projection authority/);
 const altered=structuredClone(closed.state);altered.nextSeasonRoster.changes[0].age++;
 await assert.rejects(dispatchSynthetic(altered,done.commands[1]),/opening roster authority/);
});
