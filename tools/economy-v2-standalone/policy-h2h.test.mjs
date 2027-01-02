import assert from 'node:assert/strict';
import test from 'node:test';
import {ATTRIBUTES} from '../../backend/src/players-generator-core.mjs';
import {advanceManagedDay,dispatchSynthetic,drainDueSynthetic,prepareBilateralReview,prepareManagementAlternatives,replaySynthetic,recordManagedFixtures} from './runtime.mjs';
import {scoreObservableAlternatives,departureIsCovered,reviewAndApply,reviewBilateralAndApply,reviewRegistrationAndApply,reviewOrder,reviewOptionAndApply,runManagementCycle,runUrgentManagement,runBilateralCycle,runManagedDay,runManagedSequence,selectBilateralAlternative} from './policy.mjs';

import {digest} from './genesis.mjs';

const C=globalThis.ECOV2;
function fixture(){
 const at=C.instant(1,8,1),base={active:true,management:'HUMAN',cash:50000000n,held:0n,debt:0n,
  nextActive:true,status:4,division:2};
 const formation=C.config.formation;
 const players=[...formation,...formation,'ST'].map((role,i)=>({
  id:'p'+String(i).padStart(2,'0'),numericId:i+1,active:true,available:true,age:24,
  owner:'seller',sportingClub:'seller',registered:true,contract:{annual:55000n,startSeason:1,startDay:1,endSeason:2,term:2},
  loan:null,everContract:true,primaryRole:role,secondaryRoles:[],salaryFactor:'1',
  attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,52])),soldBy:[],rehireBan:{},
 }));
 return {clock:{at,order:1},state:{scope:'synthetic-CC-only',version:C.config.version,seed:12441,
  season:1,day:8,dayAccrued:false,revision:0,lastAt:C.instant(1,8),lastOrder:0,
  clubs:[{...base,id:'buyer'},{...base,id:'seller'}],players,pending:[],auctions:[],offers:[],negotiations:[],
  accrued:[],indemnities:[],claims:[],rights:[],results:[],fixtures:[],otherPaymentDeadlines:[],receipts:{}}};
}

test('H2H proxy confirms a lawful transfer with an independent seller check',async()=>{
 const {state,clock}=fixture();
 const result=await reviewBilateralAndApply(state,'buyer','seller',clock,'transfer');
 assert.equal(result.status,'APPLIED');
 assert.deepEqual(result.commands.map(command=>command.kind),
  ['TRANSFER_OFFER','ACCEPT_PRICE','OPEN_NEGOTIATION','CONFIRM_TRANSFER']);
 assert.equal(result.state.pending[0].price,55000n);
 assert.equal(state.pending.length,0);
 const shallow=structuredClone(state);shallow.players.pop();
 assert.equal((await reviewBilateralAndApply(shallow,'buyer','seller',clock,'transfer')).status,'NO_OP');
});

test('H2H proxy loan option fixes zero fee, half wage and one salary price',async()=>{
 const {state,clock}=fixture();
 const result=await reviewBilateralAndApply(state,'buyer','seller',clock,'loan-option');
 assert.equal(result.status,'APPLIED');
 assert.equal(result.state.pending[0].fee,0n);
 assert.equal(result.state.pending[0].share,10);
 assert.deepEqual(result.state.pending[0].option,{currency:'CC',price:55000n,exercised:false});
 assert.ok(result.state.players.every(p=>p.owner==='seller'));
});

test('private aptitude and progression perturbations leave equal guard inputs and policy decisions unchanged',()=>{
 const {state,clock}=fixture();
 const variant=structuredClone(state);
 for(const p of variant.players){p.developmentAptitude=99;p.privateProgression={hidden:'changed'};}
 const original=prepareBilateralReview(state,'buyer','seller',clock,'transfer');
 const changed=prepareBilateralReview(variant,'buyer','seller',clock,'transfer');
 for(const key of ['buyerView','sellerView','candidates'])assert.deepEqual(changed[key],original[key]);
 assert.deepEqual(selectBilateralAlternative(changed.buyerView,changed.sellerView,changed.candidates),
  selectBilateralAlternative(original.buyerView,original.sellerView,original.candidates));
 variant.clubs[1].management='AI';
 assert.throws(()=>prepareBilateralReview(variant,'buyer','seller',clock,'transfer'),/H2H proxy authority/);
});

test('D07/D03B freezes the ordinary transfer salary with its previous-wage floor',async()=>{
 const {state,clock}=fixture(),player=state.players[0];
 player.attributes=Object.fromEntries(ATTRIBUTES.map(key=>[key,45]));
 player.contract.annual=20500n;
 async function apply(s,kind,club,fields={}){
  const command={scope:s.scope,seed:s.seed,id:'salary:'+kind,kind,actor:'HUMAN',club,player:player.id,
   at:clock.at,order:s.lastOrder+1,expectedRevision:s.revision,...fields};
  const result=await dispatchSynthetic(s,command);
  assert.equal(result.status,'APPLIED');
  return result.state;
 }
 const offered=await apply(state,'TRANSFER_OFFER','buyer',{price:100000n,days:2});
 const accepted=await apply(offered,'ACCEPT_PRICE','seller',{offer:'salary:TRANSFER_OFFER'});
 const quoted=await apply(accepted,'OPEN_NEGOTIATION','buyer',{offer:'salary:TRANSFER_OFFER',requestKind:'transfer'});
 // The signed 20,500 CC floor exceeds the approved one-, two- and three-season requests.
 assert.deepEqual(quoted.negotiations[0].requests,{'1':20500n,'2':20500n,'3':20500n,'4':21250n,'5':23000n});
 const changed=structuredClone(quoted);
 changed.players[0].salaryFactor='1.15';
 const confirmed=await apply(changed,'CONFIRM_TRANSFER','buyer',{offer:'salary:TRANSFER_OFFER',term:2});
 assert.equal(confirmed.pending[0].contract.annual,20500n);
 assert.equal(confirmed.players[0].contract.annual,20500n);
 assert.equal(confirmed.players[0].owner,'seller');
});

test('a relegated selling club quotes the wage in force without altering the signed salary',async()=>{
 const {state,clock}=fixture(),player=state.players[0];
 player.attributes=Object.fromEntries(ATTRIBUTES.map(key=>[key,45]));
 player.contract.annual=100000n;
 player.contract.relegationClause=true;
 state.clubs.find(c=>c.id==='seller').division=2;
 const run=async (snapshot,id,kind,club,fields={})=>{
  const result=await dispatchSynthetic(snapshot,{scope:snapshot.scope,seed:snapshot.seed,id,kind,
   actor:'HUMAN',club,player:player.id,at:clock.at,order:snapshot.lastOrder+1,expectedRevision:snapshot.revision,...fields});
  assert.equal(result.status,'APPLIED');
  return result.state;
 };
 const offered=await run(state,'relegation-offer','TRANSFER_OFFER','buyer',{price:100000n,days:2});
 const accepted=await run(offered,'relegation-accept','ACCEPT_PRICE','seller',{offer:'relegation-offer'});
 const quoted=await run(accepted,'relegation-quote','OPEN_NEGOTIATION','buyer',{offer:'relegation-offer',requestKind:'transfer'});
 assert.deepEqual(Object.values(quoted.negotiations[0].requests),Array(5).fill(70000n));
 assert.equal(quoted.players[0].contract.annual,100000n);
});

test('D07/D06G only books a beneficial exit with existing positional cover',async()=>{
 const {state,clock}=fixture(),club=state.clubs[1],outgoing=state.players.at(-1);
 club.management='AI';
 club.academyCounters={season:1,free:true,extra:4};
 outgoing.age=37;
 outgoing.attributes=Object.fromEntries(ATTRIBUTES.map(key=>[key,40]));
 const before=structuredClone(state);
 const selected=await reviewAndApply(state,'seller',clock);
 assert.equal(selected.status,'APPLIED');
 assert.deepEqual(selected.decision,{kind:'TERMINATE',id:'exit:'+outgoing.id});
 assert.deepEqual(selected.state.pending.map(item=>[item.kind,item.player]),[['termination',outgoing.id]]);
 assert.equal(selected.state.players.find(p=>p.id===outgoing.id).owner,'seller');
 assert.deepEqual(state,before);

 const expiring=structuredClone(state);
 expiring.players.at(-1).contract={...outgoing.contract,term:1,endSeason:1};
 assert.equal((await reviewAndApply(expiring,'seller',clock)).status,'NO_OP');
 const missingReplacement=structuredClone(state);
 for(const p of missingReplacement.players)if(p.primaryRole==='ST'&&p.id!==outgoing.id)p.available=false;
 const uncovered=await reviewAndApply(missingReplacement,'seller',clock);
 assert.equal(uncovered.status,'NO_OP');
 assert.deepEqual(uncovered.state.pending,[]);
});

test('D07/D06G reserves positional depth for a binding exit',async()=>{
 const {state,clock}=fixture(),club=state.clubs[1];
 club.management='AI';
 club.academyCounters={season:1,free:true,extra:4};
 const strikers=state.players.filter(p=>p.primaryRole==='ST');
 assert.equal(strikers.length,3);
 for(const player of strikers.slice(0,2))
  player.attributes=Object.fromEntries(ATTRIBUTES.map(key=>[key,40]));
 const first=await reviewAndApply(state,'seller',clock);
 assert.equal(first.status,'APPLIED');
 assert.equal(first.state.pending[0].kind,'termination');
 const second=await reviewAndApply(first.state,'seller',{...clock,order:2});
 assert.equal(second.status,'NO_OP');
 assert.equal(second.state.pending.length,1);
});

test('D07/D06A protects seller depth across binding transfers and loans',async()=>{
 for(const kind of ['transfer','loan','loan-option']){
  const {state,clock}=fixture();
  const first=await reviewBilateralAndApply(state,'buyer','seller',clock,kind);
  assert.equal(first.status,'APPLIED',kind);
  const second=await reviewBilateralAndApply(first.state,'buyer','seller',
   {...clock,order:first.state.lastOrder+1},'transfer');
  assert.equal(second.status,'NO_OP',kind);
  assert.equal(second.state,first.state);
 }
});

test('D07/D06A protects seller depth across a binding early loan return',async()=>{
 const {state,clock}=fixture(),borrowed=state.players.at(-1);
 state.clubs.push({...state.clubs[0],id:'lender'});
 borrowed.owner='lender';
 borrowed.loan={owner:'lender',receiver:'seller',share:10,endSeason:1,option:null};
 let current=state;
 for(const [kind,club] of [['LOAN_RETURN_PROPOSAL','lender'],['LOAN_RETURN_ACCEPT','seller'],['LOAN_RETURN','lender']]){
  const result=await dispatchSynthetic(current,{
   id:'return:'+kind,kind,club,player:borrowed.id,offer:'return:LOAN_RETURN_PROPOSAL',
   actor:'HUMAN',scope:state.scope,seed:state.seed,at:clock.at,
   order:current.lastOrder+1,expectedRevision:current.revision,
  });
  assert.equal(result.status,'APPLIED');
  current=result.state;
 }
 assert.equal(current.pending[0].kind,'loan-return');
 const review=await reviewBilateralAndApply(current,'buyer','seller',
  {...clock,order:current.lastOrder+1},'transfer');
 assert.equal(review.status,'NO_OP');
 assert.equal(review.state,current);
});

test('D07/D06A protects legal XI across a binding deregistration',async()=>{
 const {state,clock}=fixture();
 state.players.forEach((p,index)=>{p.registered=index<11||index===state.players.length-1;});
 const booked=await dispatchSynthetic(state,{
  id:'registration:remove',kind:'REGISTER',club:'seller',player:state.players.at(-1).id,registered:false,
  actor:'HUMAN',scope:state.scope,seed:state.seed,at:clock.at,order:1,expectedRevision:0,
 });
 assert.equal(booked.status,'APPLIED');
 assert.equal(booked.state.players.filter(p=>p.registered).length,12);
 const review=await reviewBilateralAndApply(booked.state,'buyer','seller',{...clock,order:2},'transfer');
 assert.equal(review.status,'APPLIED');
 const player=booked.state.players.find(p=>p.id===review.state.pending.at(-1).player);
 assert.equal(player.registered,false);
});

test('D07/D06A protects registered role coverage even with eleven players remaining',()=>{
 const {state}=fixture();
 const keeper=state.players.find(p=>p.primaryRole==='GK');
 const extra=state.players.at(-1);
 const reserveStriker=state.players.find((p,index)=>index>=11&&p.primaryRole==='ST');
 extra.primaryRole='GK';
 state.players.forEach((p,index)=>{p.registered=index<11||p===reserveStriker;});
 const view=globalThis.ECOV2_WORLD.publicView(state,'seller');
 assert.equal(view.players.filter(p=>p.registered&&p.id!==keeper.id).length,11);
 assert.equal(departureIsCovered(view,keeper.id),false);
});

test('D07/D06F scores all contract seasons while keeping the coverage horizon',()=>{
 const {state,clock}=fixture(),player=state.players.pop();
 state.clubs[0].management='AI';
 state.players.push({...player,owner:null,sportingClub:null,contract:null,registered:false});
 const review=prepareManagementAlternatives(state,'buyer',clock.at,clock.order);
 const five=review.alternatives.find(row=>row.term===5);
 assert.ok(five);
 // On day 8 this bid starts at G10, leaving 46 paid days and four full seasons.
 assert.equal(five.cost,(five.annual*266n+54n)/55n);
 assert.ok(five.coverageUse<five.cost);
 // The F1 comparator uses G10–G55 and S2, not the remaining three years.
 assert.equal(five.comparableCost,(five.annual*46n+54n)/55n+five.annual);
});

test('D07/D06F prefers the age-band term only on equivalent offers',()=>{
 const {state}=fixture(),player=state.players[0];
 const view=globalThis.ECOV2_WORLD.publicView(state,'buyer');
 const short={id:'a',kind:'free',player:player.id,term:1,cost:100n,coverageUse:100n};
 const preferred={...short,id:'z',term:3};
 assert.equal(scoreObservableAlternatives(view,[short,preferred]).id,'z');
 assert.equal(scoreObservableAlternatives(view,[short]).id,'a');
 assert.equal(scoreObservableAlternatives(view,[short,{...preferred,cost:200n}]).id,'a');
});

test('D07/G0-R-F1 normalizes incremental cost without replacing full-term exposure',()=>{
 const {state}=fixture(),player=state.players[0];
 const view=globalThis.ECOV2_WORLD.publicView(state,'buyer');
 const a={id:'a',kind:'free',player:player.id,term:3,cost:300n,comparableCost:200n,coverageUse:200n};
 const b={...a,id:'b',term:5,cost:500n};
 const result=scoreObservableAlternatives(view,[b,a]);
 assert.equal(result.id,'a');
 const lower={...b,comparableCost:100n};
 assert.equal(scoreObservableAlternatives(view,[a,lower]).id,'b');
 assert.equal(scoreObservableAlternatives(view,[a,{...b,cost:100n}]).id,'a');
});


test('D07/D06D projects binding acquisitions and loan returns without counting auction hopes',async()=>{
 for(const kind of ['transfer','loan','loan-option']){
  const {state,clock}=fixture();
  const first=await reviewBilateralAndApply(state,'buyer','seller',clock,kind);
  assert.equal(first.status,'APPLIED');
  const player=first.state.pending[0].player;
  const next=prepareBilateralReview(first.state,'buyer','seller',{...clock,order:first.state.lastOrder+1},'transfer');
  assert.equal(next.buyerView.prospectivePlayers.some(p=>p.id===player),kind==='transfer');
  assert.equal(next.sellerView.prospectivePlayers.some(p=>p.id===player),kind!=='transfer');
  assert.ok(next.buyerView.players.every(p=>p.sportingClub!=='buyer'));
  assert.ok(next.buyerView.prospectivePlayers.every(p=>!Object.hasOwn(p,'developmentAptitude')&&!Object.hasOwn(p,'salaryFactor')));
 }
 const {state,clock}=fixture(),returning=state.players.at(-1);
 returning.sportingClub='buyer';returning.loan={owner:'seller',receiver:'buyer',share:10,endSeason:1,option:null};
 const next=prepareBilateralReview(state,'buyer','seller',clock,'transfer');
 assert.ok(next.sellerView.prospectivePlayers.some(p=>p.id===returning.id));
 assert.ok(!next.buyerView.prospectivePlayers.some(p=>p.id===returning.id));
 const free=state.players.find(p=>p.id!==returning.id);free.owner=null;free.sportingClub=null;free.contract=null;free.registered=false;
 const review=prepareManagementAlternatives(state,'buyer',clock.at,clock.order);
 const quote=review.alternatives.find(row=>row.kind==='free'&&row.player===free.id&&row.term===2);
 assert.ok(quote);
 const bid=await dispatchSynthetic(state,review.commands.get(quote.id)[0]);
 assert.equal(bid.status,'APPLIED');
 assert.equal(bid.state.auctions[0].player,free.id);
 const auction=prepareBilateralReview(bid.state,'buyer','seller',{...clock,order:bid.state.lastOrder+1},'transfer');
 assert.ok(!auction.buyerView.prospectivePlayers.some(p=>p.id===free.id));
});

test('D07/D06D protects next-season depth separately from current loan cover',async()=>{
 const {state,clock}=fixture();
 const strikers=state.players.filter(p=>p.primaryRole==='ST');
 for(const p of strikers.slice(0,2))p.contract={...p.contract,endSeason:1,term:1};
 const remaining=strikers.at(-1);
 const view=prepareBilateralReview(state,'buyer','seller',clock,'transfer').sellerView;
 assert.equal(departureIsCovered(view,remaining.id,false),true);
 assert.equal(departureIsCovered(view,remaining.id),false);
 assert.deepEqual(view.prospectivePlayers.filter(p=>p.primaryRole==='ST').map(p=>p.id),[remaining.id]);
 remaining.age=39;
 const knownRetirement=prepareBilateralReview(state,'buyer','seller',clock,'transfer').sellerView;
 assert.ok(!knownRetirement.prospectivePlayers.some(p=>p.id===remaining.id));
 assert.ok(knownRetirement.players.some(p=>p.id===remaining.id));
 const renewal=prepareManagementAlternatives(state,'seller',clock.at,clock.order);
 const option=renewal.alternatives.find(row=>row.kind==='renewal'&&row.player===strikers[0].id&&row.term===2);
 assert.ok(option);
 let renewed=state;
 for(const command of renewal.commands.get(option.id)){
  const result=await dispatchSynthetic(renewed,command);
  assert.equal(result.status,'APPLIED');renewed=result.state;
 }
 const future=prepareManagementAlternatives(renewed,'seller',clock.at,renewed.lastOrder+1).view.prospectivePlayers;
 assert.ok(future.some(p=>p.id===strikers[0].id));
 assert.ok(!future.some(p=>p.id===remaining.id));
});


test('D07/D06D registers missing roles without treating pending registrations as current eligibility',async()=>{
 const {state,clock}=fixture(),club=state.clubs[1];
 club.management='AI';club.academyCounters={season:1,free:true,extra:4};
 state.players.forEach((p,i)=>{p.registered=i>0&&i<11;});
 const original=structuredClone(state);
 const first=await reviewAndApply(state,'seller',clock);
 assert.equal(first.status,'APPLIED');assert.equal(first.decision.kind,'REGISTER');
 assert.equal(state.players.find(p=>p.id===first.decision.id).primaryRole,'GK');
 assert.equal(first.state.players.filter(p=>p.registered).length,10);
 assert.equal(first.state.pending[0].kind,'registration');
 assert.equal(first.state.pending[0].registered,true);
 assert.equal(first.state.clubs[1].managementBudget.committed,0n);
 const second=await reviewRegistrationAndApply(first.state,'seller',{...clock,order:2});
 assert.equal(second.status,'APPLIED');assert.notEqual(second.decision.id,first.decision.id);
 assert.equal(second.state.pending.length,2);
 assert.deepEqual(state,original);
 assert.equal((await dispatchSynthetic(first.state,first.commands[0])).status,'REPLAY');
});

test('D07/D06D keeps registration windows and Academy exceptions authoritative',async()=>{
 const {state}=fixture();state.day=22;state.lastAt=C.instant(1,22);state.clubs[1].management='AI';
 const clock={at:state.lastAt+1,order:1};
 state.players.forEach((p,i)=>{p.registered=i>0&&i<11;});
 const denied=await reviewRegistrationAndApply(state,'seller',clock);
 assert.equal(denied.status,'NO_OP');assert.equal(denied.state,state);
 const keeper=state.players[0];keeper.academy={originClub:'seller',firstSignSeason:1,firstExclusiveSigning:true};
 const allowed=await reviewRegistrationAndApply(state,'seller',clock);
 assert.equal(allowed.status,'APPLIED');assert.equal(allowed.decision.id,keeper.id);
 assert.equal(allowed.state.players.filter(p=>p.registered).length,10);
 assert.equal((await reviewRegistrationAndApply(allowed.state,'seller',{...clock,order:2})).status,'NO_OP');
});

test('D07/D06E prioritizes a useful free Academy signing without compelling it',async()=>{
 const {state,clock}=fixture(),club=state.clubs[0];club.management='AI';club.academyCounters={season:1,free:true,extra:4};
 const [academy,agent]=state.players;
 for(const p of [academy,agent]){p.owner=null;p.sportingClub=null;p.contract=null;p.registered=false;p.everContract=false;}
 academy.age=16;academy.academy={originClub:'buyer',originTier:5,exclusiveUntil:28,firstSignSeason:null,freeIntroduction:true};
 academy.attributes=Object.fromEntries(ATTRIBUTES.map(key=>[key,45]));
 agent.attributes=Object.fromEntries(ATTRIBUTES.map(key=>[key,65]));
 const chosen=await reviewAndApply(state,'buyer',clock);
 assert.equal(chosen.status,'APPLIED');assert.equal(chosen.state.pending[0].kind,'academy-sign');
 assert.equal(chosen.state.pending[0].player,academy.id);assert.equal(chosen.state.auctions.length,0);
 const unavailable=structuredClone(state);unavailable.players[0].available=false;
 const fallback=await reviewAndApply(unavailable,'buyer',clock);
 assert.equal(fallback.status,'APPLIED');assert.equal(fallback.state.auctions[0].player,agent.id);
});


test('D07/D06H runs one deterministic replayable review per active club without resetting its budget',async()=>{
 const {state,clock}=fixture();
 state.clubs[0].active=false;state.clubs[0].nextActive=false;state.clubs[0].management='AI';
 const seller=state.clubs[1];seller.management='AI';seller.academyCounters={season:1,free:true,extra:4};
 state.players.forEach((p,i)=>{p.registered=i>0&&i<11;});
 const original=structuredClone(state),first=await runManagementCycle(state,clock.at);
 assert.equal(first.status,'COMPLETE');assert.deepEqual(first.order,['seller']);
 assert.deepEqual(first.visits.map(v=>v.club),['seller']);
 assert.equal(first.commands[0].kind,'BEGIN_MANAGEMENT_REVIEW');
 assert.equal(first.commands.at(-1).kind,'COMPLETE_MANAGEMENT_REVIEW');
 assert.ok(first.visits[0].decisions.length>1);
 assert.ok(first.visits[0].decisions.every(d=>d.kind==='REGISTER'));
 assert.equal(first.state.clubs[1].managementBudget.committed,0n);
 assert.equal(first.state.players.filter(p=>p.registered).length,10);
 assert.equal(first.state.pending.length,12);
 const again=await runManagementCycle(first.state,clock.at);
 assert.equal(again.status,'COMPLETE');assert.equal(again.commands.length,0);assert.equal(again.state,first.state);
 const prefix=first.commands.slice(0,3);let partial=state;
 for(const command of prefix)partial=(await dispatchSynthetic(partial,command)).state;
 const resumed=await runManagementCycle(partial,clock.at);
 assert.equal(resumed.status,'COMPLETE');assert.deepEqual(resumed.state,first.state);
 assert.equal((await replaySynthetic(state,first.commands,await digest(first.state))).status,'MATCH');
 assert.deepEqual(state,original);
 assert.deepEqual(await reviewOrder(state.seed,1,8,[...state.clubs].reverse()),first.order);
});

test('D07/D06H settles financial and auction cutoffs in order before voluntary review',async()=>{
 const {state,clock}=fixture(),free=state.players[0];
 free.owner=null;free.sportingClub=null;free.contract=null;free.registered=false;free.everContract=false;
 state.coverageByDay=[{day:8,complete:true,markers:[]}];
 const due=C.instant(1,9,1),later=due+1;
 state.otherPaymentDeadlines=[{id:'payment',club:'buyer',season:1,dueAt:due,amount:100000n}];
 state.rights=[{id:'right',club:'buyer',season:1,kind:'participation',availableAt:due,amount:200000n,irrevocable:true,credited:false},
  {id:'later',club:'seller',season:1,kind:'participation',availableAt:later,amount:30000n,irrevocable:true,credited:false}];
 const review=prepareManagementAlternatives(state,'buyer',clock.at,clock.order),quote=review.alternatives.find(a=>a.kind==='free'&&a.player===free.id&&a.term===2);
 assert.ok(quote);const command=review.commands.get(quote.id)[0],bid=await dispatchSynthetic(state,command);
 assert.equal(bid.status,'APPLIED');assert.equal(bid.state.auctions[0].deadline,due);
 const advanced=await advanceManagedDay(bid.state);assert.equal(advanced.status,'APPLIED');assert.equal(advanced.state.day,9);
 assert.equal(advanced.state.auctions.length,1);
 const blocked=structuredClone(advanced.state);blocked.lastAt=later;
 const overdue=await drainDueSynthetic(blocked,later);assert.equal(overdue.status,'BLOCKED');assert.equal(overdue.commands.length,0);
 const settled=await drainDueSynthetic(advanced.state,later);assert.equal(settled.status,'DRAINED');
 assert.deepEqual(settled.commands.map(c=>c.kind),['CREDIT_RIGHT','SETTLE_DEADLINE','CLOSE_AUCTION','CREDIT_RIGHT']);
 assert.ok(settled.state.rights.every(r=>r.credited));assert.equal(settled.state.otherPaymentDeadlines.length,0);
 assert.equal(settled.state.auctions.length,0);assert.equal(settled.state.pending.find(p=>p.player===free.id).kind,'free-sign');
 assert.equal(settled.state.clubs[0].cash,state.clubs[0].cash+100000n);
 assert.equal(settled.state.clubs[1].cash,state.clubs[1].cash+30000n);
 assert.equal((await replaySynthetic(state,[command,...advanced.commands,...settled.commands],await digest(settled.state))).status,'MATCH');
});

test('D07/D06G limits AI acquisitions at the flexible target without changing human legal limits',()=>{
 const {state,clock}=fixture(),free=state.players[0];
 free.owner=null;free.sportingClub=null;free.contract=null;free.registered=false;free.everContract=false;
 free.attributes=Object.fromEntries(ATTRIBUTES.map(key=>[key,80]));
 const extra=structuredClone(state.players[1]);extra.id='extra';extra.numericId=100;state.players.push(extra);
 const candidates=prepareManagementAlternatives(state,'seller',clock.at,clock.order);
 const rows=candidates.alternatives.filter(r=>r.kind==='free');assert.ok(rows.length);
 assert.equal(scoreObservableAlternatives(candidates.view,rows).kind,'PROPOSED');
 const ai={...candidates.view,club:{...candidates.view.club,management:'AI'}};
 assert.equal(ai.rosterPhysical,23);assert.equal(scoreObservableAlternatives(ai,rows).kind,'NO_OP');
 const replace=structuredClone(ai);replace.plannedPlayers.find(p=>p.primaryRole===free.primaryRole).age=37;
 assert.equal(scoreObservableAlternatives(replace,rows).kind,'PROPOSED');
 assert.equal(scoreObservableAlternatives({...replace,rosterPhysical:24},rows).kind,'NO_OP');
});


test('D07/TIMEE expires nonbinding talks at the original deadline and permits a fresh lawful offer',async()=>{
 const {state,clock}=fixture(),p=state.players[0];
 state.coverageByDay=[{day:8,complete:true,markers:[]}];
 const old={id:'old-offer',kind:'TRANSFER_OFFER',scope:state.scope,seed:state.seed,actor:'HUMAN',club:'buyer',player:p.id,price:0n,days:1,at:clock.at,order:1,expectedRevision:0};
 const offered=await dispatchSynthetic(state,old);assert.equal(offered.status,'APPLIED');
 const advanced=await advanceManagedDay(offered.state);assert.equal(advanced.status,'APPLIED');
 const due=C.instant(1,9,1),expired=await drainDueSynthetic(advanced.state,due);
 assert.equal(expired.status,'DRAINED');assert.equal(expired.commands[0].kind,'EXPIRE_NONBINDING');
 assert.equal(expired.state.offers.length,0);assert.equal(expired.state.players[0].owner,'seller');
 const again=await dispatchSynthetic(expired.state,{...old,id:'fresh-offer',at:due,order:expired.state.lastOrder+1,expectedRevision:expired.state.revision});
 assert.equal(again.status,'APPLIED');assert.equal(again.state.offers[0].expiresAt,C.instant(1,10,1));
});

test('D07/D06E handles last-day Academy rights off-cycle and continuous free auctions',async()=>{
 const {state}=fixture();state.day=20;state.lastAt=C.instant(1,20);state.coverageByDay=[{day:20,complete:true,markers:[]}];
 const p=state.players[0];p.owner=null;p.sportingClub=null;p.contract=null;p.registered=false;p.everContract=false;p.age=16;
 p.academy={originClub:'buyer',originTier:5,exclusiveUntil:21,firstSignSeason:null,freeIntroduction:true};
 state.clubs[0].management='AI';state.clubs[0].academyCounters={season:1,free:true,extra:4};
 const at=state.lastAt+1,urgent=await runUrgentManagement(state,at);
 assert.equal(urgent.status,'COMPLETE');assert.equal(urgent.state.pending.find(x=>x.player===p.id).kind,'academy-sign');
 assert.equal(urgent.state.players[0].owner,null);assert.equal(urgent.state.auctions.length,0);
 const advanced=await advanceManagedDay(urgent.state);assert.equal(advanced.status,'APPLIED');assert.equal(advanced.state.players[0].owner,'buyer');
 const ordinary=structuredClone(state);ordinary.players[0].academy=null;ordinary.day=22;ordinary.lastAt=C.instant(1,22);
 const quote=prepareManagementAlternatives(ordinary,'buyer',ordinary.lastAt+1,1);
 assert.ok(quote.alternatives.some(a=>a.kind==='free'&&a.player===p.id));
 const closed=structuredClone(ordinary);closed.day=36;closed.lastAt=C.instant(1,36);
 assert.ok(!prepareManagementAlternatives(closed,'buyer',closed.lastAt+1,1).alternatives.some(a=>a.kind==='free'));
});

test('D07/D06A integrates explicit H2H plans deterministically and excludes AI counterparts',async()=>{
 const {state,clock}=fixture(),pairs=[{buyer:'buyer',seller:'seller',kind:'transfer'}];
 const result=await runBilateralCycle(state,clock.at,pairs);
 assert.equal(result.status,'COMPLETE');assert.equal(result.state.pending.length,1);
 assert.equal(result.commands.at(-1).kind,'COMPLETE_BILATERAL_REVIEW');
 assert.equal((await replaySynthetic(state,result.commands,await digest(result.state))).status,'MATCH');
 assert.equal((await runBilateralCycle(result.state,clock.at,pairs)).commands.length,0);
 const ai=structuredClone(state);ai.clubs[1].management='AI';
 await assert.rejects(runBilateralCycle(ai,clock.at,pairs),/bilateral plan authority/);
});

test('D07/D07E managed day stops on missing sporting authority and replays lawful daily prefix',async()=>{
 const {state}=fixture();state.day=20;state.lastAt=C.instant(1,20);state.coverageByDay=[{day:20,complete:true,markers:[]}];
 const at=state.lastAt+1,done=await runManagedDay(state,{reviewAt:at,resultAt:at+1});
 assert.equal(done.status,'COMPLETE');assert.equal(done.state.day,21);
 assert.equal((await replaySynthetic(state,done.commands,await digest(done.state))).status,'MATCH');
 const missing=structuredClone(state);missing.coverageByDay=[];
 const hold=await runManagedDay(missing,{reviewAt:at,resultAt:at+1});assert.equal(hold.status,'BLOCKED');assert.equal(hold.state.day,20);
 assert.match(hold.reason,/calendar marker authority/);
 const played=structuredClone(state);played.fixtures=[{id:'ordinary',scope:state.scope,season:1,day:20,home:'seller',away:'buyer',mode:'regulation'}];
 const roster=played.players.slice(0,11).map((p,i)=>({...structuredClone(p),id:'buyer-'+i,numericId:100+i,owner:'buyer',sportingClub:'buyer'}));played.players.push(...roster);
 const before=await digest(played);
 const blocked=await recordManagedFixtures(played,at);
 assert.equal(blocked.status,'BLOCKED');
 assert.match(blocked.reason,/ordinary Sporting A3 deferred/);
 assert.deepEqual(blocked.commands,[]);
 assert.equal(await digest(blocked.state),before);
 const day=await advanceManagedDay(played);
 assert.equal(day.status,'BLOCKED');
 assert.match(day.reason,/scheduled result evidence incomplete/);
 assert.deepEqual(day.commands,[]);
 assert.equal(await digest(day.state),before);
});


test('D07/D06F exercises an existing human option through a guarded forward-roster decision',async()=>{
 const {state,clock}=fixture();state.coverageByDay=[{day:8,complete:true,markers:[]}];
 const loan=await reviewBilateralAndApply(state,'buyer','seller',clock,'loan-option');assert.equal(loan.status,'APPLIED');
 const p=loan.state.pending[0].player,advanced=await advanceManagedDay(loan.state);assert.equal(advanced.status,'APPLIED');
 const work=advanced.state,at=C.instant(1,9,1),choice=await reviewOptionAndApply(work,'buyer',{at,order:work.lastOrder+1});
 assert.equal(choice.status,'APPLIED');assert.equal(choice.state.pending.find(x=>x.player===p).kind,'option-transfer');
 assert.equal(choice.state.players.find(q=>q.id===p).loan.option.exercised,true);
 assert.equal(work.players.find(q=>q.id===p).owner,'seller');
 const ai=structuredClone(work);ai.clubs[0].management='AI';
 await assert.rejects(reviewOptionAndApply(ai,'buyer',{at,order:ai.lastOrder+1}),/option review authority/);
 assert.equal((await replaySynthetic(state,[...loan.commands,...advanced.commands,...choice.commands],await digest(choice.state))).status,'MATCH');
});


test('D07/D06F consensual early return protects borrower depth and applies only at the next snapshot',async()=>{
 const {state,clock}=fixture();state.coverageByDay=[{day:8,complete:true,markers:[]}];
 // A borrower with two complete elevens can release a redundant loanee.
 const roster=state.players.slice(0,22).map((p,i)=>({...structuredClone(p),id:'b'+i,numericId:100+i,owner:'buyer',sportingClub:'buyer'}));
 state.players.push(...roster);
 const extra=state.players.find(p=>p.id==='p22');extra.attributes=Object.fromEntries(ATTRIBUTES.map(key=>[key,80]));
 const loan=await reviewBilateralAndApply(state,'buyer','seller',clock,'loan');assert.equal(loan.status,'APPLIED');
 const advanced=await advanceManagedDay(loan.state);assert.equal(advanced.status,'APPLIED');
 const work=advanced.state,p=work.players.find(q=>q.id===loan.state.pending[0].player);
 assert.equal(p.owner,'seller');assert.equal(p.sportingClub,'buyer');assert.equal(p.registered,false);
 // Isolated G15 review boundary: the continuing loan and public role facts
 // are preserved; no elapsed wage or progression claim is made by this fixture.
 const review=structuredClone(work);review.day=15;review.lastAt=C.instant(1,15);review.coverageByDay=[{day:15,complete:true,markers:[]}];
 const returned=await reviewBilateralAndApply(review,'seller','buyer',{at:review.lastAt+1,order:review.lastOrder+1},'loan-return');
 assert.equal(returned.status,'APPLIED');assert.deepEqual(returned.commands.map(e=>e.kind),['LOAN_RETURN_PROPOSAL','LOAN_RETURN_ACCEPT','LOAN_RETURN']);
 assert.equal(returned.state.players.find(q=>q.id===p.id).sportingClub,'buyer');
 const effective=await advanceManagedDay(returned.state);assert.equal(effective.status,'APPLIED');
 assert.equal(effective.state.players.find(q=>q.id===p.id).sportingClub,'seller');assert.equal(effective.state.players.find(q=>q.id===p.id).loan,null);
});


test('D07/D07E finite managed sequence returns the exact committed prefix on HOLD',async()=>{
 const {state}=fixture();state.day=20;state.lastAt=C.instant(1,20);
 state.coverageByDay=[20,21].map(day=>({day,complete:true,markers:[]}));
 const steps=[20,21,22].map(day=>({season:1,day,reviewAt:C.instant(1,day,1),resultAt:C.instant(1,day,2)}));
 const result=await runManagedSequence(state,steps);
 assert.equal(result.status,'BLOCKED');assert.deepEqual(result.blockedAt,{season:1,day:22});
 assert.deepEqual(result.completed,[{season:1,day:20},{season:1,day:21}]);assert.equal(result.state.day,22);
 assert.equal((await replaySynthetic(state,result.commands,await digest(result.state))).status,'MATCH');
 await assert.rejects(runManagedSequence(state,[steps[0],steps[2]]),/sequence continuity/);
});
