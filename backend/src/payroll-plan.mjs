/** #778 isolated payroll planning. Trusted persistence adapters must certify all inputs. No writes. */
import {competitionRewards,REWARDS_VERSION} from '../../assets/competition-rewards.mjs';
import {rewardParticipationAtPayday} from './reward-settlement-plan.mjs';
import { earnedBetween, canAffordNextPayday, CONTRACT_POLICY } from './player-contract-policy.ts';
const DAYS=CONTRACT_POLICY.earningDays, LIMIT=1_000_000_000_000;
function integer(n,min=0,max=LIMIT){if(!Number.isSafeInteger(n)||n<min||n>max)throw new RangeError('invalid_payroll_integer');return n;}
function id(n){return integer(n,1,Number.MAX_SAFE_INTEGER);}
function key(s){if(typeof s!=='string'||!s.length||s.length>160)throw new TypeError('invalid_payroll_key');return s;}
function compare(a,b){return a<b?-1:a>b?1:0;}
function total(values){return integer(values.reduce((s,n)=>s+integer(n),0),0,Number.MAX_SAFE_INTEGER);}
function period(season,day){id(season);if(day!==28&&day!==56)throw new RangeError('invalid_payday');const first=integer((season-1)*DAYS,0,Number.MAX_SAFE_INTEGER-DAYS);return {first,start:first+day-28,end:first+day};}
export function planContractClaims(contract,season,day,effectiveAnnualSalary){
 const {first,start,end}=period(season,day);
 id(contract.id);id(contract.playerId);key(contract.clubKey);key(contract.generation);
 integer(contract.startTick,0,Number.MAX_SAFE_INTEGER);integer(contract.endTick,contract.startTick,Number.MAX_SAFE_INTEGER);
 const wage=integer(effectiveAnnualSalary,1);
 const origin=Math.max(first,contract.startTick),from=Math.max(start,origin),to=Math.min(end,contract.endTick);
 if(from>=to)return [];
 const due=earnedBetween(wage,from-origin,to-origin);
 if(due===0)return [];
 return [{id:`payroll:${contract.generation}:${contract.id}:${season}:${day}:${from}:${to}`,generation:contract.generation,contractId:contract.id,playerId:contract.playerId,clubKey:contract.clubKey,season,day,fromTick:from,toTick:to,annualSalaryBaseCc:wage,dueBaseCc:due,previousPaidBaseCc:0}];
}
export function allocateClubPayroll(clubKey,claims,cashBaseCc,season,day,generation){
 key(clubKey);key(generation);integer(cashBaseCc);
 const current=period(season,day).end, seen=new Set();
 const rows=claims.map(c=>{
  key(c.id);if(['annualSalaryArc','dueArc','previousPaidArc','paidArc','arrearsArc'].some(k=>Object.hasOwn(c,k)))throw new TypeError('invalid_payroll_claim');integer(c.dueBaseCc,1);integer(c.previousPaidBaseCc,0,c.dueBaseCc);
  const due=period(c.season,c.day).end;
  if(c.clubKey!==clubKey||c.generation!==generation||due>current||seen.has(c.id))throw new Error('invalid_payroll_claim_scope');
  seen.add(c.id);return {...c,dueTick:due,outstanding:c.dueBaseCc-c.previousPaidBaseCc,paidBaseCc:0};
 }).sort((a,b)=>a.dueTick-b.dueTick||compare(a.id,b.id));
 let remaining=cashBaseCc;
 for(let i=0;i<rows.length;){
  let j=i+1;while(j<rows.length&&rows[j].dueTick===rows[i].dueTick)j++;
  const group=rows.slice(i,j),sum=total(group.map(x=>x.outstanding)),budget=Math.min(remaining,sum);
  if(budget>0){
   let allocated=0;
   const ranked=group.map(row=>{
    const product=BigInt(row.outstanding)*BigInt(budget);
    row.paidBaseCc=Number(product/BigInt(sum));allocated+=row.paidBaseCc;
    return {row,remainder:product%BigInt(sum)};
   }).sort((a,b)=>a.remainder===b.remainder?compare(a.row.id,b.row.id):a.remainder>b.remainder?-1:1);
   for(let k=0;k<budget-allocated;k++)ranked[k].row.paidBaseCc++;
   remaining-=budget;
  }
  i=j;
 }
 const allocations=rows.map(({dueTick,outstanding,...row})=>({...row,arrearsBaseCc:outstanding-row.paidBaseCc}));
 return {clubKey,generation,season,day,cashBaseCc,remainingCashBaseCc:remaining,dueBaseCc:total(rows.map(x=>x.outstanding)),paidBaseCc:total(allocations.map(x=>x.paidBaseCc)),arrearsBaseCc:total(allocations.map(x=>x.arrearsBaseCc)),allocations};
}
export function nextPaydayAffordability({uncommittedCash,uncreditedGuaranteedParticipation,committedUncoveredWages,arrears,newDue}){
 const input={uncommittedCash,uncreditedGuaranteedParticipation,committedUncoveredWages,arrears,newDue};
 for(const n of Object.values(input))integer(n);
 const required=total([committedUncoveredWages,newDue]);
 const signable=canAffordNextPayday(input);
 return {signable,requiredBaseCc:required,additionalCashHoldBaseCc:signable?Math.min(uncommittedCash,required):0};
}

/** Only use with authoritative, confirmed entrants and an independently guarded funded hold.
 * The official Rewards module owns the amounts and split, not payroll. */
export function guaranteedParticipationForClub(bindings,clubKey,day,rewardVersion=REWARDS_VERSION){
 if(day!==28&&day!==56)throw new RangeError('invalid_payday');
 const seen=new Set();
 let amount=0;
 for(const b of bindings){
  if(seen.has(b.competitionId))throw new Error('duplicate_reward_competition');
  seen.add(b.competitionId);
  const rule=competitionRewards(b.competitionId);
  if(!rule||b.clubIds.length!==rule.capacity||new Set(b.clubIds).size!==b.clubIds.length)throw new Error('invalid_reward_entrants');
  if(b.clubIds.includes(clubKey))amount+=rewardParticipationAtPayday(rule.id,day,rewardVersion);
 }
 return integer(amount);
}
