/** #778 isolated payroll planning. Trusted persistence adapters must certify all inputs. No writes. */
import {competitionRewards,participationInstallments} from '../../assets/competition-rewards.mjs';
import { earnedBetween, canAffordNextPayday, CONTRACT_POLICY } from './player-contract-policy.ts';
const DAYS=CONTRACT_POLICY.earningDays, LIMIT=1_000_000_000_000;
function integer(n,min=0,max=LIMIT){if(!Number.isSafeInteger(n)||n<min||n>max)throw new RangeError('invalid_payroll_integer');return n;}
function id(n){return integer(n,1,Number.MAX_SAFE_INTEGER);}
function key(s){if(typeof s!=='string'||!s.length||s.length>160)throw new TypeError('invalid_payroll_key');return s;}
function compare(a,b){return a<b?-1:a>b?1:0;}
function total(values){return integer(values.reduce((s,n)=>s+integer(n),0),0,Number.MAX_SAFE_INTEGER);}
function period(season,day){id(season);if(day!==28&&day!==56)throw new RangeError('invalid_payday');const first=integer((season-1)*DAYS,0,Number.MAX_SAFE_INTEGER-DAYS);return {first,start:first+day-28,end:first+day};}
export function planContractClaims(contract,mandates,season,day,effectiveAnnualSalary){
 const {first,start,end}=period(season,day);
 id(contract.id);id(contract.playerId);key(contract.clubKey);key(contract.generation);
 integer(contract.startTick,0,Number.MAX_SAFE_INTEGER);integer(contract.endTick,contract.startTick,Number.MAX_SAFE_INTEGER);
 const wage=integer(effectiveAnnualSalary,1);
 const history=mandates.slice().sort((a,b)=>a.startTick-b.startTick||a.id-b.id);
 const seen=new Set();let previousEnd=-1;
 for(const m of history){
  id(m.id);key(m.accountId);integer(m.startTick,0,Number.MAX_SAFE_INTEGER);
  if(m.endTick!==null)integer(m.endTick,m.startTick,Number.MAX_SAFE_INTEGER);
  if(m.playerId!==contract.playerId||m.generation!==contract.generation||seen.has(m.id)||m.startTick<previousEnd)throw new Error('invalid_mandate_history');
  seen.add(m.id);previousEnd=m.endTick??Infinity;
 }
 const origin=Math.max(first,contract.startTick),from=Math.max(start,origin),to=Math.min(end,contract.endTick);
 if(from>=to)return [];
 const effective=history.filter(m=>m.endTick===null||m.endTick>m.startTick);
 const cuts=[...new Set([from,to,...effective.flatMap(m=>[m.startTick,m.endTick]).filter(t=>t!==null&&t>from&&t<to)])].sort((a,b)=>a-b);
 const claims=[];
 for(let i=1;i<cuts.length;i++){
  const a=cuts[i-1],b=cuts[i],m=effective.find(x=>x.startTick<=a&&(x.endTick===null||x.endTick>a));
  const due=earnedBetween(wage,a-origin,b-origin);
  if(due===0)continue;
  claims.push({id:`payroll:${contract.generation}:${contract.id}:${season}:${day}:${a}:${b}`,generation:contract.generation,contractId:contract.id,playerId:contract.playerId,clubKey:contract.clubKey,season,day,fromTick:a,toTick:b,annualSalaryBaseCc:wage,mandateId:m?.id??null,accountId:m?.accountId??null,dueBaseCc:due,previousPaidBaseCc:0});
 }
 return claims;
}
/** PC-F1 source-only accrual from independently certified daily seals.
 * Supply exactly one row for every entered day of this player's season,
 * including explicit free-agent/non-earning days. The caller must certify
 * identity, complete cutoff history, contract/mandate facts and effective
 * salary (including promotion floors) and consume all guards atomically.
 * No storage reads, financial authority, legacy conversion or posting. */
export function planSealedPlayerClaims(generation,playerId,season,day,days){
 key(generation);id(playerId);
 const {first,start,end}=period(season,day);
 if(!Array.isArray(days)||days.length!==day)throw new Error('incomplete_payroll_seals');
 const origins=new Map(),mandateAccounts=new Map(),claims=[];
 let segment=null;
 function flush(){
  if(!segment)return;
  const {contractId,clubKey,annualSalaryBaseCc,mandateId,accountId,fromTick,toTick,origin}=segment;
  const dueBaseCc=earnedBetween(annualSalaryBaseCc,fromTick-origin,toTick-origin);
  if(dueBaseCc>0)claims.push({id:`payroll:${generation}:${contractId}:${season}:${day}:${fromTick}:${toTick}`,generation,contractId,playerId,clubKey,season,day,fromTick,toTick,annualSalaryBaseCc,mandateId,accountId,dueBaseCc,previousPaidBaseCc:0});
  segment=null;
 }
 for(let i=0;i<day;i++){
  const row=days[i],tick=first+i;
  if(!row||row.tick!==tick||!Object.hasOwn(row,'contract')||!Object.hasOwn(row,'mandate'))throw new Error('invalid_payroll_seal');
  const c=row.contract,m=row.mandate;
  if(m!==null){
   if(!m||typeof m!=='object')throw new Error('invalid_payroll_mandate');
   id(m.id);key(m.accountId);
   if(mandateAccounts.has(m.id)&&mandateAccounts.get(m.id)!==m.accountId)throw new Error('inconsistent_payroll_mandate');
   mandateAccounts.set(m.id,m.accountId);
  }
  if(c===null){flush();continue;}
  if(!c||typeof c!=='object')throw new Error('invalid_payroll_contract');
  const contractId=id(c.id),clubKey=key(c.clubKey),annualSalaryBaseCc=integer(c.annualSalaryBaseCc,1);
  let term=origins.get(contractId);
  if(!term){term={origin:tick,last:tick,clubKey,annualSalaryBaseCc};origins.set(contractId,term);}
  else{
   if(term.last!==tick-1||term.clubKey!==clubKey||term.annualSalaryBaseCc!==annualSalaryBaseCc)throw new Error('inconsistent_payroll_term');
   term.last=tick;
  }
  if(tick<start)continue;
  const mandateId=m?.id??null,accountId=m?.accountId??null;
  if(segment&&(segment.contractId!==contractId||segment.mandateId!==mandateId||segment.accountId!==accountId||segment.toTick!==tick))flush();
  if(!segment)segment={contractId,clubKey,annualSalaryBaseCc,mandateId,accountId,fromTick:tick,toTick:tick+1,origin:term.origin};
  else segment.toTick=tick+1;
 }
 flush();
 if(claims.some(c=>c.fromTick<start||c.toTick>end))throw new Error('invalid_payroll_claim_scope');
 return claims;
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
export function guaranteedParticipationForClub(bindings,clubKey,day){
 if(day!==28&&day!==56)throw new RangeError('invalid_payday');
 const seen=new Set();
 let amount=0;
 for(const b of bindings){
  if(seen.has(b.competitionId))throw new Error('duplicate_reward_competition');
  seen.add(b.competitionId);
  const rule=competitionRewards(b.competitionId);
  if(!rule||b.clubIds.length!==rule.capacity||new Set(b.clubIds).size!==b.clubIds.length)throw new Error('invalid_reward_entrants');
  if(b.clubIds.includes(clubKey))amount+=participationInstallments(rule)[day===28?0:1];
 }
 return integer(amount);
}
