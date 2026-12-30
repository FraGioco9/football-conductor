// Authored only; DO NOT RUN without separate owner approval.
"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
require("./config.js");require("./core.js");
const C=globalThis.ECOV2,O=require("./oracle.cjs");
test("D03 salary anchors and raw-band half-up, preserve off-grid floor",()=>{
 assert.equal(C.roundCc(C.salaryBase("45")),17750n);
 assert.equal(C.roundCc(C.salaryBase("99")),25000000n);
 for(const [x,y] of [["20124",20000n],["20125",20250n],["24874",24750n],["24875",25000n],["25249",25000n],["25250",25500n],["49749",49500n],["49750",50000n],["50499",50000n],["50500",51000n],["99499",99000n],["99500",100000n],["101249",100000n],["101250",102500n]])assert.equal(C.roundCc(C.decimal(x)),y);
 assert.equal(C.salaryRequest({suitability:"45",factor:"1",term:1,kind:"renewal",previous:100123n}),100123n);
 assert.throws(()=>C.salaryRequest({suitability:"45",factor:"1",term:2,kind:"academy"}));
});
test("approved CC scale: every band limit, half-up, band chosen before rounding",()=>{
 const bands=[[0n,250n],[25000n,500n],[50000n,1000n],[100000n,2500n],[250000n,5000n],[500000n,10000n],[1000000n,50000n],[5000000n,100000n],[10000000n,250000n],[25000000n,500000n],[50000000n,1000000n],[1000000000n,10000000n]];
 const q=(n,d=1n)=>C.roundCc({n,d});
 bands.forEach(([from,step],k)=>{
  assert.equal(q(from),from);assert.equal(q(from+step/2n-1n),from);assert.equal(q(from+step/2n),from+step);assert.equal(q(from+step),from+step);
  if(k){const before=bands[k-1][1];assert.equal(q(from-1n),from);assert.equal(q(from-before/2n),from);assert.equal(q(from-before/2n-1n),from-before);assert.equal(q(2n*from-1n,2n),from);}
 });
 // Examples in docs/cc-rounding.md.
 for(const [x,y] of [[12380n,12500n],[31260n,31500n],[73400n,73000n],[137600n,137500n],[437600n,440000n],[723000n,720000n],[1237000n,1250000n],[6440000n,6400000n],[14680000n,14750000n],[37260000n,37500000n],[117578759n,118000000n],[1234000000n,1230000000n]])assert.equal(q(x),y);
 assert.equal(q(62500n),63000n);assert.ok(C.onScale(63000n)&&!C.onScale(62500n)); // a 5% share of 1.25M stays 62,500: shares never use the scale
});
test("D04E TIME split and half-up conserve annual group",()=>{
 const a=C.wageUnits(20500n,28,11),b=C.wageUnits(20500n,28,9);
 assert.equal(a,O.payroll(20500n,28,11).numerator);
 const parts=C.consolidateWages([{id:"a",units:a},{id:"b",units:b}]);
 assert.equal(parts[0].amount+parts[1].amount,O.rounded(a+b,1100n));
 assert.equal(C.wageUnits(20500n,55),20500n*1100n);
 assert.throws(()=>C.wageUnits(100n,56));
});
test("D04 domestic prizes match the approved ranks with no points prize",()=>{
 const rows=Array.from({length:16},(_,j)=>({id:"c"+j,rank:j+1,points:BigInt(j*2)}));
 const amounts=[
  [100,80,65,50,40,30,25,20,15,14,13,12,11,10,8,7],
  [8,7,6,5,4,3.2,2.7,2.3,2,1.8,1.6,1.5,1.4,1.3,1.2,1],
 ];
 for(const division of [1,2]){
  const expected=amounts[division-1].map(n=>BigInt(Math.round(n*1e6)));
  const result=C.domesticRewards(division,rows);
  assert.deepEqual(result.participation.map((r,j)=>r.amount+result.placement.alloc[j].amount),expected);
  assert.ok(result.participation.every(r=>r.amount===expected.at(-1)));
  assert.equal(result.placement.alloc.at(-1).amount,0n);
  assert.equal(expected.reduce((n,x)=>n+x,0n),division===1?500000000n:50000000n);
  assert.throws(()=>C.domesticRewards(division,rows.slice(1)));
 }
});
test("D04 cup prizes use final band and league wins or draws",()=>{
 const bands=[0,1,2,2,3,3,3,3,4,4,4,4,...Array(12).fill(5)];
 const rows=bands.map((band,j)=>({id:"c"+j,rank:j+1,band,leagueWins:j<12?4:0,leagueDraws:2}));
 const sovereign=C.cupRewards("sovereign",rows);
 assert.equal(sovereign.alloc[0].amount,80000000n);
 assert.equal(sovereign.alloc.at(-1).amount,3000000n);
 assert.equal(sovereign.unissued,0n);
 assert.equal(C.cupRewards("federation",rows).unissued,0n);
 const exceptional=rows.map((row,j)=>({...row,band:j===0?1:row.band}));
 assert.equal(C.cupRewards("sovereign",exceptional).unissued,30000000n);
 assert.throws(()=>C.cupRewards("sovereign",rows.map(x=>({...x,band:0}))));
 assert.throws(()=>C.cupRewards("sovereign",rows.map(x=>({...x,leagueWins:6}))));
});
test("D03 relegation salary is computed from the signed amount each season",()=>{
 const full=75003n;
 assert.equal(C.contractSalary(full,true,2),52502n);
 assert.equal(C.contractSalary(full,true,1),full);
 assert.equal(C.contractSalary(full,false,2),full);
});
test("D05 current and stress, protected funds",()=>{
 const x={C:20000000n,H:2000000n,O0:10000000n,G0:4000000n,O1:9000000n,G1:1500000n,debt:0n,prefixes:[]};
 const q=C.coverage(x),o=O.reserve(x.C,x.H,x.O0,x.O1,x.G0,x.G1);
 assert.equal(q.R,6000000n);assert.equal(q.spendable,12000000n);
 assert.equal(q.forecastReserve,o.r);assert.equal(q.forecastSpendable,o.spend);assert.equal(q.forecastSpendable,4500000n);
 assert.equal(C.coverage({...x,C:7999999n}).status,"UNDERCOVERED");
 assert.equal(C.coverage({...x,C:8000000n}).status,"COVERED");
 assert.equal(C.coverage({...x,C:8000000n}).forecastStatus,"STRESS");
 assert.equal(C.coverage({...x,debt:1n}).spendable,0n);
 const p=C.paymentPlan(10000000n,3000000n,[{id:"old",kind:"old",due:1,amount:2000000n},{id:"w",kind:"current",amount:6000000n},{id:"i",kind:"current",amount:1500000n}]);
 assert.equal(p.cash,3000000n);assert.equal(p.remaining.find(x=>x.id==="w").amount,2000000n);
});
test("TIME transitions, market boundaries, 55 Natural",()=>{
 assert.deepEqual(C.addSportDays(1,55,3),{season:2,day:3});
 assert.equal(C.instant(2,1)-C.instant(1,1),56*86400000);
 assert.equal(C.window(1,C.instant(1,13)),false);
 assert.equal(C.auctionDeadline(1,C.instant(1,34,1)),C.instant(1,35));
 assert.equal(Array.from({length:55},(_,j)=>C.naturalUnits(10003n,j+1)).reduce((a,b)=>a+b,0n),O.cumulative(10003n,55));
 assert.equal(Array.from({length:56},(_,j)=>j+1).filter(C.trainingDay).length,45);
});
test("B1 doubles are not draws, lawful outcome path fail-closed",()=>{
 assert.deepEqual(C.forfeit(10,9).points,[0,0]);
 assert.deepEqual(C.forfeit(11,10).score,[3,0]);
 assert.equal(C.forfeit(11,11).status,"BLOCKED");
});
test("F1 matching distinct players; absence of A3 cannot pass",()=>{
 assert.equal(C.matching([{id:"p",roles:["RB","LB"]}],["RB","LB"]).count,1);
 assert.equal(C.runCampaign().status,"BLOCKED");
 assert.equal(C.readiness().gate0,"HOLD");
 assert.equal(C.readiness().trace.length,68);
});
test("ledger rejects imbalance",()=>{
 const x={before:{cash:100n,debt:2n},after:{cash:110n,debt:3n},issuance:20n,sinks:10n,newDebt:4n,paidDebt:3n};
 assert.equal(C.reconcileLedger(x),true);assert.throws(()=>C.reconcileLedger({...x,sinks:11n}));
});

require("./domain.js");
const E=globalThis.ECOV2_EXT;
test("F1 exact comparison and legal no-op",()=>{
 const a=E.exactF1({core:[79],support:[79],before:10,after:11,age:20,cost:4n,minCost:3n,useful:2,unmet:5});
 assert.equal(E.compare(a.score,a.score),0);
 assert.equal(E.selectF1([{id:"a",guard:false,usefulGain:true,score:a.score,urgency:1,coverageUse:0n}]),null);
});
test("sealed auction exact relative increment, time tie",()=>{
 const a=E.auctionOrder([{club:"b",offer:11n,minimum:10n,priority:2},{club:"a",offer:22n,minimum:20n,priority:1}]);
 assert.equal(a[0].club,"a");
});
test("atomic replay mismatch and no mutation on BLOCKED",()=>{
 const s={scope:"synthetic-CC-only",revision:0,clubs:[{id:"c",cash:10n,held:0n,debt:0n}],players:[],receipts:{}};
 const e={scope:s.scope,id:"event",expectedRevision:0};
 assert.equal(E.transact(s,e,()=>({status:"BLOCKED",reason:"guard"})).state,s);
 const r=E.transact(s,e,()=>({issuance:0n,sinks:0n,newDebt:0n,paidDebt:0n}));
 assert.equal(r.state.revision,1);assert.equal(s.revision,0);
 assert.equal(E.transact(r.state,e,()=>{throw Error("must not invoke");}).status,"REPLAY");
 assert.throws(()=>E.transact(r.state,{...e,extra:true},()=>{}));
});
test("retained rights and matching fail closed",()=>{
 const p={id:"p",scope:"synthetic-CC-only",active:true,owner:null,contract:null,boundHistory:false,verified:true,identityDigest:"d",provenanceDigest:"p",portraitRef:"r",attributes:Object.fromEntries(Array.from({length:20},(_,i)=>["a"+i,50])),age:16,primaryRole:"GK"};
 assert.equal(E.retainedFirst([{id:"s",age:17,role:"GK"}],[p],()=>true).status,"BLOCKED");
 assert.equal(E.retainedFirst([{id:"s",age:16,role:"GK"}],[p],()=>true).slots[0].originTier,null);
});

test("retained matching maximizes covered above-cap slots and preserves all retained players",()=>{
 const base={scope:"synthetic-CC-only",active:true,owner:null,contract:null,boundHistory:false,verified:true,
  identityDigest:"d",provenanceDigest:"p",portraitRef:"r",attributes:Object.fromEntries(Array.from({length:20},(_,i)=>["a"+i,50])),
  age:24,primaryRole:"GK",originTier:null};
 const players=["flexible","limited","regular"].map(id=>({...base,id}));
 const slots=["a-regular","b-regular","c-required","d-required","e-required"].map(id=>({id,age:24,role:"GK"}));
 const edges={flexible:["a-regular","c-required","d-required"],limited:["c-required"],regular:["a-regular"]};
 const fits=(player,slot)=>edges[player.id].includes(slot.id);
 const required=new Set(slots.slice(2).map(s=>s.id));
 const match=E.retainedFirst(slots,players,fits,required);
 assert.equal(match.status,"MATCHED_NOT_ADMITTED");
 assert.deepEqual(match.slots.map(slot=>[slot.id,slot.player?.id??null]),[
  ["a-regular","regular"],["b-regular",null],["c-required","limited"],["d-required","flexible"],["e-required",null],
 ]);
 assert.deepEqual(E.retainedFirst([...slots].reverse(),[...players].reverse(),fits,required),match);
 assert.deepEqual(players.map(player=>player.originTier),[null,null,null]);
});

test("matching can change the retained player in a required slot to seat another retained player",()=>{
 const players=["flexible","only-required"].map(id=>({
  id,scope:"synthetic-CC-only",active:true,owner:null,contract:null,boundHistory:false,verified:true,
  identityDigest:"d",provenanceDigest:"p",portraitRef:"r",attributes:Object.fromEntries(Array.from({length:20},(_,i)=>["a"+i,50])),
  age:24,primaryRole:"GK",originTier:null,
 }));
 const slots=["a-regular","b-required"].map(id=>({id,age:24,role:"GK"}));
 const required=new Set(["b-required"]);
 const result=E.retainedFirst(slots,players,(player,slot)=>player.id==="flexible"||required.has(slot.id),required);
 assert.deepEqual(result.slots.map(slot=>slot.player.id),["flexible","only-required"]);
 assert.equal(E.retainedFirst(slots,players,(_,slot)=>required.has(slot.id),required).status,"BLOCKED");
});

// Connected source fixtures, authored only. NOT RUN.
require("./lifecycle.js");
const W=globalThis.ECOV2_WORLD;
function worldFixture(){
 const club=(id)=>({id,active:true,management:"HUMAN",cash:10000000n,held:0n,debt:0n,nextActive:true,status:4,division:2});
 const p={id:"p",numericId:1,active:true,owner:"c",sportingClub:"c",contract:{annual:55000n,startSeason:1,startDay:1,endSeason:1,term:1},loan:null,registered:true,available:true,everContract:true,age:20,attributes:{speed:50},primaryRole:"ST",secondaryRoles:[],progressionIdentity:"fixture:1",introduced:{season:1,day:1},soldBy:[],rehireBan:{}};
 return {scope:"synthetic-CC-only",version:C.config.version,seed:12441,season:1,day:1,dayAccrued:false,revision:0,lastAt:C.instant(1,1),lastOrder:0,clubs:[club("c"),club("d")],players:[p],pending:[],auctions:[],offers:[],negotiations:[],accrued:[],indemnities:[],claims:[],rights:[],results:[],fixtures:[],coverageByDay:[{day:1,complete:true}],otherPaymentDeadlines:[],receipts:{}};
}
function command(s,kind,fields={}){return {scope:s.scope,seed:s.seed,id:"e"+(s.revision+1),expectedRevision:s.revision,kind,order:s.lastOrder+1,at:s.lastAt+1,actor:"HUMAN",...fields};}
test("D05 and TIME integrated renewal preserves salary before next cutoff",()=>{
 const s=worldFixture(),e=command(s,"OPEN_NEGOTIATION",{club:"c",player:"p",requestKind:"renewal"});
 const a=W.dispatch(s,e,{kind:"salary-requests",eventId:e.id,revision:s.revision,requests:{"2":60000n}});
 const b=W.dispatch(a.state,command(a.state,"RENEW",{club:"c",player:"p",term:2}));
 assert.equal(b.state.players[0].contract.annual,55000n);
 assert.equal(b.state.pending[0].contract.endSeason,O.ownershipEnd(1,2));
 assert.equal(s.pending.length,0);
 const d=command(b.state,"ADVANCE_DAY",{actor:"SYSTEM",at:C.instant(1,2)});
 const c=W.dispatch(b.state,d,{kind:"daily-progression",eventId:d.id,revision:b.state.revision,players:[{id:"p",beforeIdentity:"fixture:1",attributes:{speed:50},privateProgression:{}}]});
 assert.equal(c.state.players[0].contract.annual,60000n);
 assert.equal(c.state.accrued[0].units,55000n*20n);
});
test("D06/D05 no unilateral loan, no mutation on missing consent",()=>{
 const s=worldFixture();
 assert.throws(()=>W.dispatch(s,command(s,"LOAN_START",{club:"d",seller:"c",player:"p",offer:"missing",share:10,fee:0n})));
 assert.equal(s.players[0].sportingClub,"c");
});
test("D05 nonbinding offer does not reserve price; cancellation",()=>{
 const s=worldFixture(),a=W.dispatch(s,command(s,"TRANSFER_OFFER",{club:"d",player:"p",price:100000n,days:3}));
 assert.equal(a.state.clubs[1].held,0n);
 const b=W.dispatch(a.state,command(a.state,"OFFER_CANCEL",{club:"d",offer:a.state.offers[0].id}));
 assert.equal(b.state.offers.length,0);assert.equal(b.state.clubs[1].cash,10000000n);
});
test("D04B second-leg forfeit uses aggregate margin and no fake advance",async()=>{
 const fixture={id:"f",scope:"synthetic-CC-only",sealVerified:true,home:"c",away:"d",homeXI:[],awayXI:[],homeEligible:11,awayEligible:10,mode:"second-leg",firstLegHomeGoals:5,firstLegAwayGoals:0};
 const r=await E.outcomeOnly(12441,fixture);
 assert.deepEqual(r.score,[O.secondLegForfeit(0,5),0]);assert.equal(r.winner,"c");
});
test("D04/D1 missing scheduled result cannot advance snapshot",()=>{
 const s=worldFixture();s.fixtures=[{id:"f",season:1,day:1}];
 const e=command(s,"ADVANCE_DAY",{actor:"SYSTEM",at:C.instant(1,2)});
 assert.throws(()=>W.dispatch(s,e,{kind:"daily-progression",eventId:e.id,revision:0,players:[]}));
 assert.equal(s.day,1);assert.equal(s.accrued.length,0);
});

test("D05D/V2.27B connected reconstruction preserves older feasible bid, releases newer bid and records invalidation",()=>{
 const s=worldFixture(),p=s.players[0];
 s.players.push({...structuredClone(p),id:"f1",numericId:2,owner:null,sportingClub:null,contract:null,registered:false,everContract:false},{...structuredClone(p),id:"f2",numericId:3,owner:null,sportingClub:null,contract:null,registered:false,everContract:false});
 for(const [j,id] of ["f1","f2"].entries()){
  s.auctions.push({id:"a"+j,player:id,age:20,openedAt:s.lastAt,deadline:s.lastAt+86400000,minimums:{"2":2000000n},bids:[{club:"d",annual:2000000n,offer:2000000n,minimum:2000000n,term:2,priority:j+1,at:{season:1,day:3},delta0:C.wageUnits(2000000n,53),delta1:C.wageUnits(2000000n,55)}]});
 }
 // Synthetic input models a prior external coverage loss; no live source is invoked.
 s.clubs[1].cash=3500000n;s.lastOrder=2;
 s.rights.push({id:"right",club:"c",season:1,irrevocable:true,credited:false,availableAt:C.instant(1,1),amount:1n});
 const a=W.dispatch(s,command(s,"CREDIT_RIGHT",{actor:"SYSTEM",right:"right"}));
 assert.equal(a.status,"APPLIED");
 assert.deepEqual(a.state.auctions.map(x=>x.id),["a0"]);
 assert.equal(a.receipt.effect.invalidatedBids[0].auction,"a1");
 assert.equal(s.auctions.length,2);
 assert.equal(W.dispatch(a.state,command(s,"CREDIT_RIGHT",{actor:"SYSTEM",right:"right"})).status,"REPLAY");
});
test("V2.27B inactive club and AI above minimum release all incompatible bids",()=>{
 const s=worldFixture(),p=s.players[0];
 s.players.push({...structuredClone(p),id:"free",numericId:2,owner:null,sportingClub:null,contract:null,registered:false,everContract:false});
 s.clubs[0].active=false;s.clubs[1].management="AI";
 s.auctions=[{id:"auction",player:"free",age:20,openedAt:s.lastAt,deadline:s.lastAt+86400000,minimums:{"2":100000n},bids:[
 {club:"c",annual:100000n,offer:100000n,minimum:100000n,term:2,priority:1,at:{season:1,day:3},delta0:C.wageUnits(100000n,53),delta1:C.wageUnits(100000n,55)},
 {club:"d",annual:200000n,offer:200000n,minimum:100000n,term:2,priority:2,at:{season:1,day:3},delta0:C.wageUnits(200000n,53),delta1:C.wageUnits(200000n,55)}]}];
 s.lastOrder=2;s.rights.push({id:"right",club:"d",season:1,irrevocable:true,credited:false,availableAt:C.instant(1,1),amount:1n});
 const a=W.dispatch(s,command(s,"CREDIT_RIGHT",{actor:"SYSTEM",right:"right"}));
 assert.equal(a.state.auctions.length,0);
 assert.deepEqual(a.receipt.effect.invalidatedBids.map(x=>x.reason),["inactive","AI-not-at-minimum"]);
 assert.equal(W.reservedSlots(a.state,"d"),0);
});
test("D05D future roster counts mandatory returns and binding renewal without duplicate",()=>{
 const s=worldFixture(),p=s.players[0];
 p.contract.endSeason=2;p.loan={owner:"c",receiver:"d",share:10};p.sportingClub="d";
 s.pending.push({id:"renewal",club:"c",player:"p",binding:true,contract:{annual:55000n,startSeason:2,startDay:1,endSeason:3,term:2}});
 assert.equal(W.physical(s,"c"),0);
 assert.equal(W.futurePhysical(s,"c"),1);
 assert.equal(W.futurePhysical(s,"d"),0);
});

test("V2.25B cross-window agreement retains seller contract and reserves full price plus agent until G32",()=>{
 const s=worldFixture(),p=s.players[0];s.day=20;s.lastAt=C.instant(1,20);p.contract.endSeason=2;
 let r=W.dispatch(s,command(s,"TRANSFER_OFFER",{club:"d",player:"p",price:100000n,days:3}));let o=r.state.offers[0].id;
 r=W.dispatch(r.state,command(r.state,"ACCEPT_PRICE",{club:"c",player:"p",offer:o}));
 const e=command(r.state,"OPEN_NEGOTIATION",{club:"d",player:"p",offer:o,requestKind:"transfer"});
 r=W.dispatch(r.state,e,{kind:"salary-requests",eventId:e.id,revision:r.state.revision,requests:{"2":60000n}});
 r=W.dispatch(r.state,command(r.state,"CONFIRM_TRANSFER",{club:"d",player:"p",offer:o,term:2}));
 const x=r.state.pending[0];
 assert.equal(r.status,"APPLIED");assert.deepEqual(x.at,{season:1,day:32});assert.equal(x.lastDay,35);
 assert.equal(r.state.players[0].owner,"c");assert.equal(r.state.players[0].contract.annual,55000n);
 assert.equal(r.state.clubs[1].held,100000n+C.agentFee(60000n,24,2));assert.equal(W.reservedSlots(r.state,"d"),1);
 assert.equal(s.pending.length,0);
});
test("V2.25B individual limit targets next opening, not next winter",()=>{
 const s=worldFixture(),p=s.players[0];s.day=8;s.lastAt=C.instant(1,8);p.renewalSeason=1;
 assert.deepEqual(W.transferWindow(s,p,"d",s.lastAt),{at:{season:2,day:1},lastDay:13});
 p.renewalSeason=undefined;s.day=12;s.lastAt=C.instant(1,12);
 assert.deepEqual(W.transferWindow(s,p,"d",s.lastAt),{at:{season:1,day:13},lastDay:13});
});
test("V2.28 due transfer with debt cancels and releases H at its boundary",()=>{
 const s=worldFixture(),p=s.players[0];s.day=34;s.lastAt=C.instant(1,34);p.contract.endSeason=2;
 s.coverageByDay=[{day:34,complete:true}];const annual=60000n,price=100000n,agent=C.agentFee(annual,21,2);
 s.pending=[{id:"bound",kind:"transfer",player:"p",club:"d",seller:"c",at:{season:1,day:35},lastDay:35,order:1,contract:{annual,startSeason:1,startDay:35,endSeason:2,term:2},binding:true,slot:true,held:price+agent,price,academyRate:false,delta0:C.wageUnits(annual,21),delta1:C.wageUnits(annual,55)}];
 s.clubs[1].held=price+agent;s.clubs[1].debt=1n;s.claims=[{id:"old",club:"d",kind:"old",due:0,amount:1n}];s.lastOrder=1;
 const e=command(s,"ADVANCE_DAY",{actor:"SYSTEM",at:C.instant(1,35)});
 const r=W.dispatch(s,e,{kind:"daily-progression",eventId:e.id,revision:s.revision,players:[{id:"p",beforeIdentity:"fixture:1",attributes:{speed:50},privateProgression:{}}]});
 assert.equal(r.status,"APPLIED");assert.equal(r.state.pending.length,0);assert.equal(r.state.clubs[1].held,0n);
 assert.equal(r.state.players[0].owner,"c");assert.equal(r.receipt.effect.transfers[0].status,"CANCELLED");
 assert.equal(r.state.clubs[1].debt,0n);assert.equal(s.pending.length,1);
});

test("coverage distinguishes a current cash deadline from next season stress",()=>{
 const base={C:5n,H:0n,O0:6n,O1:6n,G0:6n,G1:6n,debt:0n};
 const debit={obligation:6n,guaranteed:0n},credit={obligation:0n,guaranteed:6n};
 const current=C.coverage({...base,prefixes:[{...debit,order:0},{...credit,order:1}]});
 assert.equal(current.R0,6n);assert.equal(current.status,"UNDERCOVERED");
 const next=C.coverage({...base,prefixes:[{...debit,order:0,seasonOffset:1},{...credit,order:1,seasonOffset:1}]});
 assert.equal(next.R0,0n);assert.equal(next.R,0n);assert.equal(next.status,"COVERED");
 assert.equal(next.forecastReserve,6n);assert.equal(next.forecastStatus,"STRESS");assert.equal(next.forecastDeficit,1n);assert.equal(next.spendable,5n);
});

test("exercising a CC loan option reserves price and agent for G1 without changing owner or loan salary",()=>{
 const s=worldFixture(),p=s.players[0];
 p.contract={...p.contract,endSeason:2,term:2};
 p.loan={owner:"c",receiver:"d",share:10,endSeason:1,option:{currency:"CC",price:125000n,exercised:false}};
 p.sportingClub="d";
 const e=command(s,"OPEN_NEGOTIATION",{club:"d",player:"p",requestKind:"option"});
 const opened=W.dispatch(s,e,{kind:"salary-requests",eventId:e.id,revision:s.revision,requests:{"2":60000n}});
 const exercise=command(opened.state,"EXERCISE_OPTION",{club:"d",player:"p",term:2});
 const done=W.dispatch(opened.state,exercise);
 assert.equal(done.status,"APPLIED");
 assert.equal(done.state.players[0].owner,"c");
 assert.equal(done.state.players[0].contract.annual,55000n);
 assert.equal(done.state.players[0].loan.option.receipt,exercise.id);
 assert.deepEqual(done.state.pending[0].at,{season:2,day:1});
 assert.equal(done.state.clubs[1].held,125000n+C.agentFee(60000n,55,2));
 assert.equal(W.reservedSlots(done.state,"d"),0);
 assert.equal(W.futurePhysical(done.state,"d"),1);
 assert.equal(opened.state.clubs[1].held,0n);
 assert.throws(()=>W.dispatch(done.state,command(done.state,"EXERCISE_OPTION",{club:"d",player:"p",term:2})));
});

test("a due payment consumes its deadline once and preserves held cash",()=>{
 const s=worldFixture(),when=C.instant(1,1,1);
 s.clubs[0].cash=100n;s.clubs[0].held=60n;
 s.pending.push({id:"binding",club:"c",player:"p",at:{season:2,day:1},binding:true,held:60n});
 s.otherPaymentDeadlines.push({id:"due",club:"c",season:1,dueAt:when,amount:50n});
 const event=command(s,"SETTLE_DEADLINE",{actor:"SYSTEM",at:when});
 const done=W.dispatch(s,event);
 assert.equal(done.status,"APPLIED");assert.equal(done.state.otherPaymentDeadlines.length,0);
 assert.equal(done.state.clubs[0].cash,60n);assert.equal(done.state.clubs[0].debt,10n);
 assert.equal(done.state.claims[0].due,when);
 assert.equal(W.dispatch(done.state,event).status,"REPLAY");
 assert.equal(s.otherPaymentDeadlines.length,1);
});

test("auction expiring at the daily cutoff is awarded before effective signings",()=>{
 const s=worldFixture(),p=s.players[0],when=C.instant(1,35);
 s.day=34;s.lastAt=C.instant(1,34);s.coverageByDay=[{day:34,complete:true}];
 s.players.push({...structuredClone(p),id:"free",numericId:2,owner:null,sportingClub:null,contract:null,
  registered:false,everContract:false,progressionIdentity:"fixture:2"});
 s.auctions.push({id:"cutoff",player:"free",openedAt:s.lastAt,deadline:when,bids:[{club:"d",annual:55000n,
  offer:55000n,minimum:55000n,term:1,priority:1,at:{season:1,day:35},delta0:C.wageUnits(55000n,21),delta1:0n}]});
 s.lastOrder=1;
 const event=command(s,"ADVANCE_DAY",{actor:"SYSTEM",at:when});
 const prepared={kind:"daily-progression",eventId:event.id,revision:s.revision,players:s.players.map(q=>({
  id:q.id,beforeIdentity:q.progressionIdentity,attributes:q.attributes,privateProgression:{},
 }))};
 const done=W.dispatch(s,event,prepared);
 assert.equal(done.status,"APPLIED");assert.equal(done.state.auctions.length,0);
 assert.equal(done.state.players.find(q=>q.id==="free").owner,"d");
 assert.equal(done.receipt.effect.auctions[0].winner,"d");
 assert.equal(s.players.find(q=>q.id==="free").owner,null);
});

function openingOptionFixture(insolvent){
 const s=worldFixture(),p=s.players[0],countries=["IT","ENG","ES","DE","FR","PT","NL","BR"];
 const owner="IT-1",buyer="IT-2",price=125000n,annual=60000n,held=price+C.agentFee(annual,55,2);
 const at={season:2,day:1};
 s.clubs=countries.flatMap(country=>Array.from({length:40},(_,i)=>({
  id:country+"-"+(i+1),country,active:i<32,nextActive:i<32,management:"HUMAN",
  division:i<16?1:i<32?2:null,status:4,cash:i<32?10000000n:0n,held:0n,debt:0n,
 })));
 const receiving=s.clubs.find(c=>c.id===buyer);receiving.held=held;
 if(insolvent){receiving.debt=40000000n;s.claims=[{id:"old",club:buyer,kind:"old",due:C.instant(1,56),amount:receiving.debt}];}
 Object.assign(p,{owner,sportingClub:buyer,loan:{owner,receiver:buyer,share:10,endSeason:1,
  option:{currency:"CC",price,exercised:true,receipt:"bound-option"}},contract:{...p.contract,endSeason:2,term:2}});
 s.day=56;s.lastAt=C.instant(1,56);s.accountingClosed=true;
 s.knockoutClose={digest:"sealed"};
 s.pending=[{id:"bound-option",kind:"option-transfer",club:buyer,seller:owner,player:p.id,price,held,slot:false,
  academyRate:false,at,lastDay:1,binding:true,order:1,contract:{annual,startSeason:2,startDay:1,endSeason:3,term:2}}];
 const bindings=countries.flatMap(country=>[1,2].map(division=>({competitionId:country+"-"+division,
  clubIds:s.clubs.filter(c=>c.country===country&&c.division===division).map(c=>c.id)})));
 s.nextSeasonProjection={status:"PROJECTED",season:2,digest:"opening",membership:{bindings},
  schedule:{fixtures:[]},coverageByDay:[],participation:s.clubs.filter(c=>c.active)
   .map(c=>({club:c.id,amount:c.division===1?7000000n:1000000n})),
  tenure:[{id:p.id,age:p.age+1,retires:false,salaryFactor:"1",exercisedOption:true}]};
 const event=command(s,"OPEN_SEASON",{actor:"SYSTEM",at:C.instant(2,1)});
 const prepared={kind:"season-opening",eventId:event.id,revision:s.revision,digest:"opening",
  ranks:s.clubs.map((c,i)=>({id:c.id,rank:i+1,status:4,evidence:[null]})),salaryRequests:{}};
 return {s,event,prepared,owner,buyer};
}

test("G1 settles a reserved option after mandatory returns and prevents duplicate opening",()=>{
 const {s,event,prepared,buyer}=openingOptionFixture(false);
 const done=W.dispatch(s,event,prepared);
 assert.equal(done.status,"APPLIED");
 assert.equal(done.state.day,1);assert.equal(done.state.season,2);
 assert.equal(done.state.players[0].owner,buyer);
 assert.equal(done.state.players[0].ownershipSeason,2);
 assert.equal(done.state.players[0].loan,null);
 assert.equal(done.state.clubs.find(c=>c.id===buyer).held,0n);
 assert.equal(done.receipt.effect.transfers[0].status,"SETTLED");
 assert.equal(W.dispatch(done.state,event).status,"REPLAY");
 assert.equal(s.day,56);assert.equal(s.pending.length,1);
});

test("G1 rejects an insolvent option at its deadline and never charges its sale fee",()=>{
 const {s,event,prepared,owner,buyer}=openingOptionFixture(true);
 const done=W.dispatch(s,event,prepared);
 assert.equal(done.status,"APPLIED");
 assert.equal(done.state.players[0].owner,owner);assert.equal(done.state.players[0].loan,null);
 assert.equal(done.state.clubs.find(c=>c.id===buyer).held,0n);
 assert.equal(done.receipt.effect.transfers[0].status,"CANCELLED");
 assert.equal(done.receipt.effect.transfers[0].reason,"INSOLVENT");
 assert.equal(done.state.pending.length,0);
});

test("G1 cancels a definitively ineligible option without aborting opening",()=>{
 const {s,event,prepared,owner,buyer}=openingOptionFixture(false);
 s.players[0].rehireBan[buyer]=2;
 const done=W.dispatch(s,event,prepared);
 assert.equal(done.status,"APPLIED");assert.equal(done.state.players[0].owner,owner);
 assert.equal(done.receipt.effect.transfers[0].reason,"rehire prohibition");
 assert.equal(done.state.clubs.find(c=>c.id===buyer).held,0n);
});

test("Rollover activates existing wages without a cash top-up and enforces new current coverage",()=>{
 const {s,event,prepared,owner,buyer}=openingOptionFixture(false);
 s.players[0].contract.annual=50000000n;
 s.players[0].rehireBan[buyer]=2; // existing option definitively ineligible
 const oldCash=s.clubs.find(c=>c.id===owner).cash;
 const done=W.dispatch(s,event,prepared);
 assert.equal(done.status,"APPLIED");assert.equal(done.state.season,2);
 assert.equal(done.state.players[0].owner,owner);assert.equal(done.state.players[0].contract.annual,50000000n);
 const c=done.state.clubs.find(c=>c.id===owner),cv=W.coverage(done.state,owner);
 assert.equal(c.cash,oldCash+7000000n);
 assert.equal(cv.status,"UNDERCOVERED");
 assert.equal(cv.currentDeficit,50000000n-c.cash);
 assert.equal(cv.spendable,0n);
 const reported=done.receipt.effect.openingCoverage.find(x=>x.club===owner);
 assert.equal(reported.status,"UNDERCOVERED");
 assert.equal(reported.deficit.$cc,String(cv.currentDeficit));
 const extra=command(done.state,"ACADEMY_INTRO",{club:owner,actor:"HUMAN",tier:5,free:false});
 assert.throws(()=>W.academyIntroductionTerms(done.state,extra),/academy cost/);
 assert.equal(W.dispatch(done.state,event).status,"REPLAY");
 assert.equal(s.season,1);
});

test("G1 requires a matching binding receipt for every exercised option",()=>{
 const {s,event,prepared}=openingOptionFixture(false);
 s.players[0].loan.option.receipt="different";
 assert.throws(()=>W.dispatch(s,event,prepared),/exercised option receipt authority/);
 assert.equal(s.season,1);assert.equal(s.pending.length,1);
});

test("D06H charges extra Academy against one 80% cycle balance",()=>{
 const s=worldFixture(),base=s.players[0],club=s.clubs[0];
 club.management="AI";
 for(let i=1;i<18;i++)s.players.push({...structuredClone(base),id:"owned-"+i,numericId:i+1,registered:false});
 const cost=BigInt(C.config.economy.academyCosts[4]),initial=cost*11n/5n;
 club.cash+=initial-W.coverage(s,"c").spendable;
 assert.equal(W.coverage(s,"c").spendable,initial);
 const introduce=(state,number)=>{
  const e=command(state,"ACADEMY_INTRO",{actor:"AI",club:"c",tier:5,free:false});
  const player={...structuredClone(base),id:"new-"+number,numericId:100+number,
   owner:null,sportingClub:null,contract:null,registered:false,everContract:false};
  return W.dispatch(state,e,{kind:"academy-introduction",eventId:e.id,revision:state.revision,player});
 };
 const first=introduce(s,1);
 assert.equal(first.status,"APPLIED");
 assert.equal(first.state.clubs[0].managementBudget.committed,cost);
 assert.throws(()=>introduce(first.state,2),/P4 cycle budget/);
 assert.equal(first.state.clubs[0].managementBudget.committed,cost);
 assert.equal(first.state.players.length,19);
 assert.equal(s.players.length,18);
});

test("Academy preflight permits the free slot despite debt and rejects stale or paid admissions",()=>{
 const s=worldFixture(),c=s.clubs[0];
 c.management="AI";c.debt=100n;s.claims=[{id:"old",club:c.id,kind:"old",due:0,amount:100n}];
 const e=command(s,"ACADEMY_INTRO",{actor:"AI",club:c.id,tier:c.status+1,free:true});
 assert.equal(W.academyIntroductionTerms(s,e).cost,0n);
 assert.throws(()=>W.academyIntroductionTerms(s,{...e,expectedRevision:9}),/academy receipt authority/);
 assert.throws(()=>W.academyIntroductionTerms(s,{...e,free:false}),/P4 cycle budget|academy cost/);
 assert.equal(c.academyCounters,undefined);
});

test("management changes cancel nonbinding H2H while preserving existing commitments and eligible bids",()=>{
 const s=worldFixture(),base=s.players[0];
 s.players.push({...structuredClone(base),id:"bid-player",numericId:2,owner:null,sportingClub:null,
  contract:null,registered:false,everContract:false});
 s.offers.push({id:"accepted",club:"d",seller:"c",player:"p",accepted:true,
  expiresAt:C.instant(1,3),negotiationEnd:C.instant(1,4)});
 s.negotiations.push({id:"quote",club:"d",player:"p",kind:"transfer",expiresAt:C.instant(1,4)});
 s.pending.push({id:"bound",club:"c",player:"p",kind:"renewal",at:{season:1,day:3},binding:true,held:10n,
  contract:{...base.contract,startDay:3},delta0:0n,delta1:0n});
 s.clubs[0].held=10n;
 s.auctions.push({id:"live-bid",player:"bid-player",openedAt:s.lastAt,deadline:C.instant(1,2),bids:[
  {club:"c",annual:55000n,offer:55000n,minimum:55000n,term:1,priority:1,
   at:{season:1,day:3},delta0:C.wageUnits(55000n,53),delta1:0n}
 ]});
 s.lastOrder=1;
 const event=command(s,"SET_MANAGEMENT",{actor:"SYSTEM",club:"c",management:"AI"});
 const changed=W.dispatch(s,event);
 assert.equal(changed.status,"APPLIED");
 assert.equal(changed.state.clubs[0].management,"AI");
 assert.equal(changed.state.clubs[0].held,10n);
 assert.equal(changed.state.pending[0].id,"bound");
 assert.equal(changed.state.auctions[0].bids[0].club,"c");
 assert.deepEqual(changed.receipt.effect.management.cancelledOffers,["accepted"]);
 assert.deepEqual(changed.receipt.effect.management.revokedNegotiations,["quote"]);
 assert.equal(W.dispatch(changed.state,event).status,"REPLAY");
 const restored=W.dispatch(changed.state,command(changed.state,"SET_MANAGEMENT",{actor:"SYSTEM",club:"c",management:"HUMAN"}));
 assert.equal(restored.state.clubs[0].management,"HUMAN");
 assert.equal(restored.state.offers.length,0);assert.equal(restored.state.negotiations.length,0);
 assert.equal(s.offers.length,1);
});

test("assigning a human to an inactive club does not activate its sporting membership",()=>{
 const s=worldFixture(),club=s.clubs[0];
 club.active=false;club.nextActive=false;club.management="AI";club.division=null;
 const before=structuredClone(s);
 assert.throws(()=>W.dispatch(s,command(s,"REACTIVATE_CLUB",{actor:"SYSTEM",club:"c"})),/synthetic manager authority/);
 assert.deepEqual(s,before);
 assert.equal(s.clubs[0].active,false);
 assert.equal(s.clubs[0].nextActive,false);
 const done=W.dispatch(s,command(s,"SET_MANAGEMENT",{actor:"SYSTEM",club:"c",management:"HUMAN"}));
 assert.equal(done.state.clubs[0].active,false);
 assert.equal(done.state.clubs[0].management,"AI");
 assert.equal(done.state.clubs[0].managementAssignment,"HUMAN");
 assert.equal(done.state.clubs[0].cash,club.cash);
 assert.equal(done.state.players[0].owner,"c");
 assert.equal(done.state.rights.length,0);
});

test("D07/D05A-C checks dated coverage against an independent cash forecast",()=>{
 const scenarios=[
  {name:"credit before payment",rightDay:2,flows:[[40n,-45n],[]]},
  {name:"credit at payment cutoff",rightDay:3,flows:[[40n,-45n],[]]},
  {name:"credit after payment",rightDay:4,flows:[[-45n,40n],[]]},
  {name:"revocable credit",rightDay:2,irrevocable:false,flows:[[-45n],[]]},
  {name:"already credited",rightDay:2,credited:true,flows:[[-45n],[]]},
  {name:"next season early payment",rightDay:2,nextBill:true,flows:[[40n,-45n],[-46n,1000000n]]},
  {name:"old debt freezes spendable",rightDay:2,debt:1n,flows:[[40n,-45n],[]]},
 ];
 for(const item of scenarios){
  const s=worldFixture(),c=s.clubs[0];
  s.players=[];
  c.cash=20n;c.held=10n;c.debt=item.debt??0n;c.nextActive=item.nextBill===true;
  s.pending.push({id:"binding",club:"c",player:"p",at:{season:2,day:1},binding:true,held:10n});
  if(c.debt)s.claims.push({id:"old",club:"c",kind:"old",due:0,amount:c.debt});
  s.rights.push({id:"right",club:"c",season:1,kind:"participation",amount:40n,
   irrevocable:item.irrevocable??true,credited:item.credited??false,availableAt:C.instant(1,item.rightDay)});
  s.otherPaymentDeadlines.push({id:"dated",club:"c",season:1,dueAt:C.instant(1,3),amount:45n});
  if(item.nextBill)s.otherPaymentDeadlines.push({id:"future",club:"c",season:2,dueAt:C.instant(2,2),amount:46n});
  const [current,future]=O.forecastCash(c.cash,c.held,item.flows);
  const lowest=current<future?current:future,actual=W.coverage(s,"c");
  assert.deepEqual(actual,{
   R0:c.cash-c.held-current,R:c.cash-c.held-current,
   currentDeficit:current<0n?-current:0n,deficit:current<0n?-current:0n,
   currentSpendable:!c.debt&&current>0n?current:0n,spendable:!c.debt&&current>0n?current:0n,
   status:c.debt?"INSOLVENT":current<0n?"UNDERCOVERED":"COVERED",
   forecastReserve:c.cash-c.held-lowest,forecastDeficit:lowest<0n?-lowest:0n,
   forecastSpendable:!c.debt&&lowest>0n?lowest:0n,
   forecastStatus:c.debt?"INSOLVENT":current<0n?"UNDERCOVERED":lowest<0n?"STRESS":"COVERED",
  },item.name);
 }
});

test("D07/D05H credits only eligible rights at the cutoff and preserves protected cash",()=>{
 const s=worldFixture(),c=s.clubs[0],at=C.instant(1,1,1);
 s.players=[];c.cash=20n;c.held=10n;c.debt=5n;
 s.claims.push({id:"old",club:"c",kind:"old",due:0,amount:5n});
 s.pending.push({id:"binding",club:"c",player:"p",at:{season:2,day:1},binding:true,held:10n});
 s.rights.push({id:"earned",club:"c",season:1,kind:"participation",availableAt:at,amount:25n,irrevocable:true,credited:false},
  {id:"later",club:"c",season:1,kind:"participation",availableAt:at+1,amount:150n,irrevocable:true,credited:false},
  {id:"estimate",club:"c",season:1,kind:"participation",availableAt:at,amount:150n,irrevocable:false,credited:false});
 s.otherPaymentDeadlines.push({id:"bill",club:"c",season:1,dueAt:at,amount:35n});
 const before=structuredClone(s);
 assert.throws(()=>W.dispatch(s,command(s,"SETTLE_DEADLINE",{actor:"SYSTEM",at:at+1})),/earliest payment deadline/);
 assert.deepEqual(s,before);
 const event=command(s,"SETTLE_DEADLINE",{actor:"SYSTEM",at});
 const result=W.dispatch(s,event),after=result.state.clubs[0];
 assert.equal(result.status,"APPLIED");
 assert.equal(after.cash,10n);
 assert.equal(after.held,10n);
 assert.equal(after.debt,5n);
 assert.deepEqual(result.state.claims.map(q=>[q.id,q.amount]),[["deadline:bill",5n]]);
 assert.deepEqual(result.state.rights.map(r=>r.credited),[true,false,false]);
 assert.equal(W.dispatch(result.state,event).status,"REPLAY");
 assert.deepEqual(s,before);
});

test("D07/D05D rejects two individually affordable bids when combined coverage fails",()=>{
 const s=worldFixture(),base=s.players[0],buyer=s.clubs[1];
 buyer.cash=3500000n;
 for(const [index,id] of ["first-free","second-free"].entries()){
  s.players.push({...structuredClone(base),id,numericId:index+2,owner:null,sportingClub:null,
   contract:null,registered:false,everContract:false});
 }
 const annual=2000000n,firstYear=(annual*53n+54n)/55n;
 const [one]=O.forecastCash(buyer.cash,0n,[[-firstYear],[1000000n,-annual]]);
 const [two]=O.forecastCash(buyer.cash,0n,[[-2n*firstYear],[1000000n,-2n*annual]]);
 assert.ok(one>=0n&&two<0n);
 const bid=(state,player)=>{
  const event=command(state,"AUCTION_BID",{club:"d",player,annual,term:2});
  const prepared={kind:"auction-minimums",eventId:event.id,revision:state.revision,requests:{"2":annual}};
  return W.dispatch(state,event,prepared);
 };
 assert.equal(bid(s,"second-free").status,"APPLIED");
 const accepted=bid(s,"first-free");
 assert.equal(accepted.status,"APPLIED");
 assert.equal(W.coverage(accepted.state,"d").spendable,one);
 // At a tighter current cash balance a single two-season bid is still legal,
 // even though the next-season forecast is negative.
 const tight=structuredClone(s);tight.clubs[1].cash=firstYear;
 const stressed=bid(tight,"first-free");assert.equal(stressed.status,"APPLIED");
 assert.equal(W.coverage(stressed.state,"d").spendable,0n);
 assert.equal(W.coverage(stressed.state,"d").forecastStatus,"STRESS");
 const snapshot=structuredClone(accepted.state);
 assert.throws(()=>bid(accepted.state,"second-free"),/financial guard UNDERCOVERED/);
 assert.deepEqual(accepted.state,snapshot);
 assert.equal(accepted.state.auctions.length,1);
 assert.equal(accepted.state.clubs[1].held,0n);
});

test("V2.28A combines current and deferred indemnities after a consensual early loan return",()=>{
 const initial=worldFixture(),original=initial.players[0];
 initial.coverageByDay.push({day:2,complete:true});
 original.sportingClub="d";
 original.loan={owner:"c",receiver:"d",share:10,endSeason:1,option:null};
 const open=command(initial,"OPEN_NEGOTIATION",{club:"c",player:"p",requestKind:"renewal"});
 let state=W.dispatch(initial,open,{kind:"salary-requests",eventId:open.id,revision:0,requests:{"2":60500n}}).state;
 const renew=command(state,"RENEW",{club:"c",player:"p",term:2});
 state=W.dispatch(state,renew).state;
 const signed=state.players[0].deferredRenewal;
 assert.equal(signed.startSeason,2);
 assert.throws(()=>W.dispatch(state,command(state,"TERMINATE",{club:"c",player:"p"})),/loan termination forbidden/);
 const proposal=command(state,"LOAN_RETURN_PROPOSAL",{club:"c",player:"p"});
 state=W.dispatch(state,proposal).state;
 state=W.dispatch(state,command(state,"LOAN_RETURN_ACCEPT",{club:"d",player:"p",offer:proposal.id})).state;
 state=W.dispatch(state,command(state,"LOAN_RETURN",{club:"c",player:"p",offer:proposal.id})).state;
 const advance=(state,day)=>{
  const e=command(state,"ADVANCE_DAY",{actor:"SYSTEM",at:C.instant(1,day)});
  return W.dispatch(state,e,{kind:"daily-progression",eventId:e.id,revision:state.revision,
   players:[{id:"p",beforeIdentity:"fixture:1",attributes:{speed:50},privateProgression:{}}]});
 };
 state=advance(state,2).state;
 assert.equal(state.players[0].sportingClub,"c");
 assert.deepEqual(state.players[0].deferredRenewal,signed);
 const invalid=structuredClone(state);
 invalid.pending.find(item=>item.id===renew.id).contract={...signed,annual:60501n};
 assert.throws(()=>W.dispatch(invalid,command(invalid,"TERMINATE",{club:"c",player:"p"})),/deferred renewal authority/);
 const terminate=command(state,"TERMINATE",{club:"c",player:"p"});
 const booked=W.dispatch(state,terminate).state;
 assert.equal(booked.players[0].owner,"c");
 assert.equal(booked.pending.length,2);
 assert.equal(booked.indemnities.length,0);
 const applied=advance(booked,3),after=applied.state,player=after.players[0];
 assert.equal(player.owner,null);
 assert.equal(player.deferredRenewal,null);
 assert.equal(player.rehireBan.c,3);
 assert.deepEqual(after.pending,[]);
 assert.deepEqual(after.indemnities.map(row=>[row.season,C.consolidateIndemnity(row.units)]),
  [[1,13250n],[2,15125n],[3,15125n]]);
 assert.deepEqual(after.accrued.map(row=>[row.club,row.units/1100n]),[["c",500n],["d",500n],["c",1000n]]);
 assert.equal(W.dispatch(after,terminate).status,"REPLAY");
 assert.equal(booked.players[0].owner,"c");
});

test("D06H freezes the cycle budget at the free Academy review and refreshes it at G8",()=>{
 const s=worldFixture(),base=s.players[0],club=s.clubs[0];
 club.management="AI";
 for(let i=1;i<18;i++)s.players.push({...structuredClone(base),id:"owned-"+i,numericId:i+1,registered:false});
 const cost=BigInt(C.config.economy.academyCosts[4]),initial=cost*6n/5n;
 s.coverageByDay=Array.from({length:7},(_,i)=>({day:i+1,complete:true}));
 s.rights.push({id:"income",club:"c",season:1,irrevocable:true,credited:false,
  availableAt:C.instant(1,1),amount:cost*3n});
 club.cash+=initial-W.coverage(s,"c").spendable;
 assert.equal(W.coverage(s,"c").spendable,initial);
 const introduce=(state,free)=>{
  const e=command(state,"ACADEMY_INTRO",{actor:"AI",club:"c",tier:5,free});
  const player={...structuredClone(base),id:free?"free-academy":"extra-academy",numericId:free?101:102,
   owner:null,sportingClub:null,contract:null,registered:false,everContract:false};
  return W.dispatch(state,e,{kind:"academy-introduction",eventId:e.id,revision:state.revision,player});
 };
 const first=introduce(s,true);
 assert.equal(first.status,"APPLIED");
 const credited=W.dispatch(first.state,command(first.state,"CREDIT_RIGHT",{actor:"SYSTEM",right:"income"}));
 assert.equal(credited.status,"APPLIED");
 assert.throws(()=>introduce(credited.state,false),/P4 cycle budget/);
 assert.deepEqual(credited.state.clubs[0].managementBudget,{season:1,day:1,initial,committed:0n});
 let current=credited.state;
 for(let day=1;day<8;day++){
  const e=command(current,"ADVANCE_DAY",{actor:"SYSTEM",at:C.instant(1,day+1)});
  const players=current.players.filter(p=>p.introduced.day<=day)
   .map(p=>({id:p.id,beforeIdentity:p.progressionIdentity,attributes:p.attributes,privateProgression:{}}));
  const result=W.dispatch(current,e,{kind:"daily-progression",eventId:e.id,revision:current.revision,players});
  assert.equal(result.status,"APPLIED");
  current=result.state;
 }
 const nextBudget=W.coverage(current,"c").spendable;
 const next=introduce(current,false);
 assert.equal(next.status,"APPLIED");
 assert.deepEqual(next.state.clubs[0].managementBudget,{season:1,day:8,initial:nextBudget,committed:cost});
});
