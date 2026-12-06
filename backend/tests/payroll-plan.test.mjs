import test from 'node:test';
import {baseToCc} from '../../assets/cc-denomination.mjs';
import {planContractClaims,planSealedPlayerClaims,allocateClubPayroll,nextPaydayAffordability,guaranteedParticipationForClub} from '../src/payroll-plan.mjs';
function assert(ok,msg){if(!ok)throw new Error(msg);}
function same(a,b){assert(JSON.stringify(a)===JSON.stringify(b),`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);}
function rejects(fn){let failed=false;try{fn()}catch{failed=true}assert(failed,'expected rejection');}
function suite(){
 const c={id:1,playerId:7,clubKey:'IT-1',generation:'fixture',startTick:0,endTick:112};
 const m={id:1,playerId:7,generation:'fixture',accountId:'agent-a',startTick:14,endTick:28};
 const n={...m,id:2,accountId:'agent-b',startTick:28,endTick:null};
 const mk=(id,dueBaseCc,season=1,day=28,previousPaidBaseCc=0)=>({id,clubKey:c.clubKey,generation:c.generation,dueBaseCc,season,day,previousPaidBaseCc});
 const alloc=(claims,cash,season=1,day=56)=>allocateClubPayroll(c.clubKey,claims,cash,season,day,c.generation);
 same(planContractClaims(c,[],1,28,101).map(x=>x.dueBaseCc),[50]);
 same(planContractClaims(c,[],1,56,101).map(x=>x.dueBaseCc),[51]);
 same([28,56].map(day=>planContractClaims(c,[],1,day,101).reduce((sum,x)=>sum+baseToCc(x.dueBaseCc),0)),[50000,51000]);
 same(planContractClaims({...c,startTick:14},[],1,28,1000).map(x=>x.dueBaseCc),[250]);
 same(planContractClaims({...c,startTick:14},[],1,56,1000).map(x=>x.dueBaseCc),[500]);
 same(planContractClaims(c,[n,m],1,28,1120).map(x=>[x.accountId,x.dueBaseCc]),[[null,280],['agent-a',280]]);
 same(planContractClaims(c,[m,n],1,56,1120).map(x=>[x.accountId,x.dueBaseCc]),[['agent-b',560]]);
 same(planContractClaims({...c,endTick:20},[m],1,56,101),[]);
 same(planContractClaims(c,[],2,28,40).map(x=>x.dueBaseCc),[20]);
 rejects(()=>planContractClaims(c,[m,{...n,startTick:27}],1,28,101));
 rejects(()=>planContractClaims(c,[{...m,generation:'other'}],1,28,101));
 const claims=[mk('a',500),mk('b',300),mk('c',200)];
 same(alloc(claims,600).allocations.map(x=>[x.paidBaseCc,x.arrearsBaseCc]),[[300,200],[180,120],[120,80]]);
 same(alloc(claims.slice().reverse(),600),alloc(claims,600));
 same(alloc([mk('b',1),mk('a',1),mk('c',1)],2).allocations.map(x=>x.paidBaseCc),[1,1,0]);
 same(alloc([mk('new',100,2,28),mk('old',100,1,56,40)],80,2,28).allocations.map(x=>x.paidBaseCc),[60,20]);
 same(alloc(claims,0).arrearsBaseCc,1000);
 same(alloc(claims,2000).remainingCashBaseCc,1000);
 same(alloc([mk('a',1e12),mk('b',1e12)],1e12).allocations.map(x=>x.paidBaseCc),[5e11,5e11]);
 rejects(()=>alloc([mk('a',1),mk('a',2)],10));
 rejects(()=>alloc([mk('a',1,2,28)],10));
 rejects(()=>alloc([{...mk('a',1),clubKey:'other'}],10));
 const f={uncommittedCash:2000,uncreditedGuaranteedParticipation:3000,committedUncoveredWages:3500,arrears:0,newDue:500};
 same(nextPaydayAffordability(f),{signable:true,requiredBaseCc:4000,additionalCashHoldBaseCc:2000});
 same(nextPaydayAffordability({...f,arrears:1}).signable,false);
 same(nextPaydayAffordability({...f,newDue:1600}),{signable:false,requiredBaseCc:5100,additionalCashHoldBaseCc:0});
 same(planContractClaims(c,[{...m,startTick:14,endTick:14}],1,28,101),planContractClaims(c,[],1,28,101));
 for(let i=1;i<=100;i++){
  const rows=Array.from({length:25},(_,j)=>mk(`p${j}`,1+(i*7919+j*1297)%999));
  const result=alloc(rows,i*67);
  same(result.dueBaseCc,result.paidBaseCc+result.arrearsBaseCc);
  same(result.cashBaseCc,result.paidBaseCc+result.remainingCashBaseCc);
  assert(result.allocations.every(x=>x.paidBaseCc>=0&&x.arrearsBaseCc>=0),'negative allocation');
 }
}
test('payroll accrual, routing, priority, exact allocation and affordability',suite);

test('affordability counts canonical participation only, with both installments and inactive club',()=>{
 const domestic={competitionId:'IT-1',clubIds:Array.from({length:16},(_,i)=>'IT-'+(i+1))};
 const cup={competitionId:'int-1',clubIds:['IT-1',...Array.from({length:23},(_,i)=>'DE-'+(i+1))]};
 same(guaranteedParticipationForClub([domestic,cup],'IT-1',28),5800);
 same(guaranteedParticipationForClub([domestic,cup],'IT-1',56),5800);
 same(guaranteedParticipationForClub([domestic,cup],'IT-40',28),0);
 rejects(()=>guaranteedParticipationForClub([domestic,domestic],'IT-1',28));
 rejects(()=>guaranteedParticipationForClub([{...domestic,clubIds:['IT-1']}],'IT-1',28));
});


test('ordered daily seal accrual preserves exact legacy claim IDs, routing and cumulative rounding',()=>{
 const generation='fixture',playerId=7;
 for(const season of [1,2])for(const day of [28,56])for(const wage of [1,2,40,101,1120,1e12]){
  const first=(season-1)*56;
  for(const [a,b] of [[0,56],[1,56],[14,45],[28,56],[55,56],[0,20]]){
   const c={id:1,playerId,clubKey:'IT-1',generation,startTick:first+a,endTick:first+b};
   const mandates=[{id:1,playerId,generation,accountId:'agent-a',startTick:first+14,endTick:first+28},{id:2,playerId,generation,accountId:'agent-b',startTick:first+28,endTick:null}];
   const days=Array.from({length:day},(_,i)=>{
    const tick=first+i,m=mandates.find(m=>m.startTick<=tick&&(m.endTick===null||tick<m.endTick));
    return {tick,contract:tick>=c.startTick&&tick<c.endTick?{id:c.id,clubKey:c.clubKey,annualSalaryBaseCc:wage}:null,mandate:m?{id:m.id,accountId:m.accountId}:null};
   });
   same(planSealedPlayerClaims(generation,playerId,season,day,days),planContractClaims(c,mandates,season,day,wage));
  }
 }
});
test('ordered seals route same-day changes only from next cutoff and never rewrite old claims',()=>{
 const generation='fixture',playerId=7;
 const A={id:1,clubKey:'IT-1',annualSalaryBaseCc:101},B={id:2,clubKey:'IT-2',annualSalaryBaseCc:103};
 const agent={id:1,accountId:'agent-a'},next={id:2,accountId:'agent-b'};
 // Release/transfer after tick 27 cutoff: old club and old agent still
 // earn tick 27. Free agent at tick 28, successor first earns tick 29.
 const days=Array.from({length:56},(_,tick)=>({tick,contract:tick<28?A:tick===28?null:B,mandate:tick<28?agent:next}));
 const before=planSealedPlayerClaims(generation,playerId,1,28,days.slice(0,28));
 same(before.map(c=>[c.contractId,c.accountId,c.fromTick,c.toTick,c.dueBaseCc]),[[1,'agent-a',0,28,50]]);
 const after=planSealedPlayerClaims(generation,playerId,1,56,days);
 same(after.map(c=>[c.contractId,c.accountId,c.fromTick,c.toTick,c.dueBaseCc]),[[2,'agent-b',29,56,49]]);
 same(planSealedPlayerClaims(generation,playerId,1,28,days.slice(0,28)),before);
 // Mandate changes do not reset the contract's cumulative earning origin.
 const continuous=Array.from({length:56},(_,tick)=>({tick,contract:A,mandate:tick<28?agent:next}));
 same(planSealedPlayerClaims(generation,playerId,1,56,continuous).map(c=>[c.accountId,c.dueBaseCc]),[['agent-b',51]]);
 const bad=(i,patch)=>days.map((r,j)=>i===j?{...r,...patch}:r);
 rejects(()=>planSealedPlayerClaims(generation,playerId,1,56,days.slice(1)));
 rejects(()=>planSealedPlayerClaims(generation,playerId,1,56,bad(29,{tick:28})));
 rejects(()=>planSealedPlayerClaims(generation,playerId,1,56,bad(30,{contract:{...B,annualSalaryBaseCc:104}})));
 rejects(()=>planSealedPlayerClaims(generation,playerId,1,56,bad(30,{contract:A})));
 rejects(()=>planSealedPlayerClaims(generation,playerId,1,56,bad(30,{mandate:{...next,accountId:'other'}})));
});
