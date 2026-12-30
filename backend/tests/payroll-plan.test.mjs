import test from 'node:test';
import {baseToCc} from '../../assets/cc-denomination.mjs';
import {planContractClaims,allocateClubPayroll,nextPaydayAffordability,guaranteedParticipationForClub} from '../src/payroll-plan.mjs';
function assert(ok,msg){if(!ok)throw new Error(msg);}
function same(a,b){assert(JSON.stringify(a)===JSON.stringify(b),`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);}
function rejects(fn){let failed=false;try{fn()}catch{failed=true}assert(failed,'expected rejection');}
function suite(){
 const c={id:1,playerId:7,clubKey:'IT-1',generation:'fixture',startTick:0,endTick:112};
 const mk=(id,dueBaseCc,season=1,day=28,previousPaidBaseCc=0)=>({id,clubKey:c.clubKey,generation:c.generation,dueBaseCc,season,day,previousPaidBaseCc});
 const alloc=(claims,cash,season=1,day=56)=>allocateClubPayroll(c.clubKey,claims,cash,season,day,c.generation);
 same(planContractClaims(c,1,28,101).map(x=>x.dueBaseCc),[50]);
 same(planContractClaims(c,1,56,101).map(x=>x.dueBaseCc),[51]);
 same([28,56].map(day=>planContractClaims(c,1,day,101).reduce((sum,x)=>sum+baseToCc(x.dueBaseCc),0)),[50000,51000]);
 same(planContractClaims({...c,startTick:14},1,28,1000).map(x=>x.dueBaseCc),[250]);
 same(planContractClaims({...c,startTick:14},1,56,1000).map(x=>x.dueBaseCc),[500]);
 same(planContractClaims({...c,endTick:20},1,56,101),[]);
 same(planContractClaims(c,2,28,40).map(x=>x.dueBaseCc),[20]);
 same(planContractClaims(c,1,28,1120).map(x=>[x.id,x.fromTick,x.toTick,x.dueBaseCc]),[['payroll:fixture:1:1:28:0:28',0,28,560]]);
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
 const f={uncommittedCash:2000,uncreditedGuaranteedParticipation:3000,committedUncoveredWages:3500,arrears:0,newDue:500};
 same(nextPaydayAffordability(f),{signable:true,requiredBaseCc:4000,additionalCashHoldBaseCc:2000});
 same(nextPaydayAffordability({...f,arrears:1}).signable,false);
 same(nextPaydayAffordability({...f,newDue:1600}),{signable:false,requiredBaseCc:5100,additionalCashHoldBaseCc:0});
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
