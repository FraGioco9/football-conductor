/** PC-F1 I5.3 offline historical receipt reconstruction.
 * Never a Worker entrypoint, authority token, or live replay path. The
 * exporter must independently prove the complete source and scope.
 */
import {createHash} from 'node:crypto';
import {canonicalJson as canonical} from '../src/catalogue-snapshot.ts';
import {ledgerLinesV1,encodeLedgerIntentV1,payrollCompletionV1} from '../src/economic-evidence-codec.mjs';
import {planContractClaims,allocateClubPayroll} from '../src/payroll-plan.mjs';
import clubs from '../../data/clubs.json' with {type:'json'};
export const hash=v=>createHash('sha256').update(canonical(v),'utf8').digest('hex');
const bytesHash=v=>createHash('sha256').update(v,'utf8').digest('hex');
const require=(ok,code)=>{if(!ok)throw Error(code)};
const int=(n,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const money=n=>int(n,0,1e12);
const eq=(a,b)=>canonical(a)===canonical(b);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const text=x=>typeof x==='string'&&x.length>0;
const sorted=(xs,key)=>[...xs].sort((a,b)=>cmp(key(a),key(b)));
const unique=(xs,key)=>new Set(xs.map(key)).size===xs.length;
const period=r=>(r.season-1)*56+r.day;
const sum=xs=>{let n=0;for(const x of xs){require(int(x),'invalid amount');n+=x;require(int(n),'sum overflow')}return n};
export const clubKeys=Object.freeze(clubs.map(c=>c.countryId+'-'+c.clubId).sort());
require(clubKeys.length===320&&new Set(clubKeys).size===320,'invalid canonical club catalogue');
function claimsFor(r,source){
 const hi=period(r),lo=hi-28,out=[];
 require(source&&Object.keys(source).sort().join(',')==='contracts,mandates'&&Array.isArray(source.contracts)&&Array.isArray(source.mandates),'missing source');
 require(unique(source.contracts,c=>c[0])&&unique(source.mandates,m=>m[0]),'duplicate source');
 require(eq(source.contracts,sorted(source.contracts,c=>c[0]))&&eq(source.mandates,sorted(source.mandates,m=>m[0])),'source order');
 for(const c of source.contracts){
  const [id,pid,g,club,start,end,wage]=c;
  require(c.length===7&&int(id,1)&&int(pid,1)&&g===r.generation&&club===r.clubKey&&int(start)&&int(end,start)&&start<hi&&end>lo&&money(wage)&&wage>0,'source contract');
  const ms=source.mandates.filter(m=>m[1]===pid);
  for(const m of ms)require(m.length===6&&int(m[0],1)&&m[2]===g&&text(m[3])&&int(m[4])&&m[4]<hi&&(m[5]===null||int(m[5],m[4])&&m[5]>lo),'source mandate');
  const actual=planContractClaims({id,playerId:pid,generation:g,clubKey:club,startTick:start,endTick:end},
   ms.map(([id,playerId,generation,accountId,startTick,endTick])=>({id,playerId,generation,accountId,startTick,endTick})),r.season,r.day,wage);
  for(const a of actual)out.push({id:a.id,contractId:a.contractId,mandateId:a.mandateId,recipientId:a.accountId===null?'reserve':'user:'+a.accountId,fromTick:a.fromTick,toTick:a.toTick,annualSalaryCc:a.annualSalaryBaseCc,dueCc:a.dueBaseCc});
 }
 require(source.mandates.every(m=>source.contracts.some(c=>c[1]===m[1])),'unscoped mandate');
 return sorted(out,c=>c.id);
}
function verifyPayment(r,a,c,p,paid){
 const t=p.transaction,amount=p.amountCc;
 require(t&&text(t.id)&&money(amount)&&amount>0&&t.source_id===a.id&&t.generation===r.generation&&t.season===r.season&&t.day===r.day&&t.config_version===r.policyVersion&&t.actor_kind==='system'&&t.actor_id==='payroll-settlement-v1'&&t.purpose===(c.mandateId===null?'PAYROLL_AI':'PAYROLL_HUMAN')&&t.reversal_of===null&&t.hold_id===null&&p.reversed===false,'journal scope');
 require(t.business_key===a.id+':'+paid&&t.request_key===t.business_key,'journal key');
 const lines=sorted([{accountId:'club:'+r.clubKey,amountCc:-amount},{accountId:c.recipientId,amountCc:amount}],l=>l.accountId);
 require(eq(p.entries,lines)&&t.lines_json===JSON.stringify(ledgerLinesV1(lines)),'journal lines');
 const i={businessKey:t.business_key,requestKey:t.request_key,purpose:t.purpose,actorKind:t.actor_kind,actorId:t.actor_id,configVersion:t.config_version,sourceId:t.source_id,generation:t.generation,season:t.season,day:t.day,reversalOf:t.reversal_of,holdId:t.hold_id,lines};
 require(bytesHash(encodeLedgerIntentV1(i))===t.request_hash,'journal hash');
 return {id:t.id,business_key:t.business_key,request_hash:t.request_hash,allocation_id:a.id};
}
/** Complete chronological club export only. Unknown original preimages fail
 * closed. No version dispatch or legacy data used by operational readers. */
export function convertClubHistory({generation,clubKey,expectedRunIds,runs,allPayrollTransactionIds}){
 require(text(generation)&&clubKeys.includes(clubKey)&&Array.isArray(runs)&&Array.isArray(expectedRunIds)&&eq(runs.map(r=>r.id),expectedRunIds)&&unique(runs,r=>r.id),'run coverage');
 const claims=new Map(),origins=new Map(),paidByClaim=new Map(),txIds=new Set(),proofs=[];let previous=-1;
 for(const r of runs){
  require(r.generation===generation&&r.clubKey===clubKey&&int(r.season,1)&&[28,56].includes(r.day)&&int(period(r))&&period(r)>previous&&int(r.worldRevision)&&text(r.policyVersion)&&r.id===['payroll',generation,r.season,r.day,clubKey].join(':'),'run scope');previous=period(r);
  require(r.source&&hash(r.source)===r.sourceHash,'source preimage unavailable or mismatched');
  require(eq(sorted(r.claims,c=>c.id),claimsFor(r,r.source)),'claim mismatch');
  for(const c of r.claims){require(!claims.has(c.id),'duplicate claim');const term=r.source.contracts.find(t=>t[0]===c.contractId);require(term,'missing claim term');claims.set(c.id,c);origins.set(c.id,{season:r.season,day:r.day,playerId:term[1]});paidByClaim.set(c.id,0)}
  const dueIds=sorted([...claims.values()].filter(c=>paidByClaim.get(c.id)<c.dueCc),c=>c.id).map(c=>c.id);
  require(unique(r.allocations,a=>a.id)&&unique(r.allocations,a=>a.claimId)&&eq(sorted(r.allocations,a=>a.claimId).map(a=>a.claimId),dueIds),'allocation coverage');
  const allocs=sorted(r.allocations,a=>a.id);
  require(hash({sourceHash:r.sourceHash,allocations:allocs.map(a=>[a.id,a.claimId,a.plannedCc])})===r.seal,'seal mismatch');
  // Total actually allocated reproduces the old planner's effective budget.
  // This is not a reconstruction of historical treasury availability.
  const input=allocs.map(a=>{const c=claims.get(a.claimId),origin=origins.get(c.id),prior=paidByClaim.get(c.id);require(money(a.plannedCc)&&a.plannedCc<=c.dueCc-prior,'allocation mismatch');
   return {id:c.id,generation,clubKey,contractId:c.contractId,playerId:origin.playerId,season:origin.season,day:origin.day,fromTick:c.fromTick,toTick:c.toTick,annualSalaryBaseCc:c.annualSalaryCc,mandateId:c.mandateId,accountId:c.mandateId===null?null:c.recipientId.slice(5),dueBaseCc:c.dueCc,previousPaidBaseCc:prior};});
  const plan=allocateClubPayroll(clubKey,input,sum(allocs.map(a=>a.plannedCc)),r.season,r.day,generation);
  const planned=new Map(plan.allocations.map(a=>[a.id,a.paidBaseCc]));
  require(allocs.every(a=>planned.get(a.claimId)===a.plannedCc),'allocation priority mismatch');
  const receipts=[],facts=[];
  for(const a of allocs){
   const c=claims.get(a.claimId),entry=c.dueCc-paidByClaim.get(c.id);let paid=0;
   require(a.id==='payroll-allocation:'+hash([r.id,c.id])&&money(a.plannedCc)&&a.plannedCc<=entry,'allocation mismatch');
   // Numeric cumulative offset, not lexicographic transport order.
   const pending=[...a.payments];while(pending.length){const idx=pending.findIndex(p=>p.transaction.business_key===a.id+':'+paid);require(idx>=0,'payment chain gap');const p=pending.splice(idx,1)[0];const receipt=verifyPayment(r,a,c,p,paid);require(!txIds.has(receipt.id),'duplicate transaction');txIds.add(receipt.id);receipts.push(receipt);paid+=p.amountCc;require(paid<=a.plannedCc,'overpayment')}
   require(paid===a.plannedCc,'incomplete payment');paidByClaim.set(c.id,paidByClaim.get(c.id)+paid);
   facts.push({id:a.id,claimId:c.id,contractId:c.contractId,mandateId:c.mandateId,recipientId:c.recipientId,fromTick:c.fromTick,toTick:c.toTick,annualSalaryCc:c.annualSalaryCc,claimDueCc:c.dueCc,outstandingAtEntryCc:entry,plannedCc:a.plannedCc,paidCc:paid,arrearsCc:entry-paid});
  }
  const plannedCc=sum(facts.map(f=>f.plannedCc)),paidCc=sum(facts.map(f=>f.paidCc)),arrearsCc=sum(facts.map(f=>f.arrearsCc));
  receipts.sort((a,b)=>cmp(a.business_key,b.business_key));
  require(unique(receipts,t=>t.business_key)&&hash(payrollCompletionV1({runId:r.id,seal:r.seal,plannedCc,paidCc,arrearsCc,receipts}))===r.completed,'completion mismatch');
  const proof={schema:'payroll-proof-v2',run:{id:r.id,generation,season:r.season,day:r.day,clubKey,worldRevision:r.worldRevision,policyVersion:r.policyVersion},anchors:{source:r.sourceHash,seal:r.seal,completion:r.completed},plannedCc,paidCc,arrearsCc,allocations:facts,receipts:receipts.map(t=>({id:t.id,businessKey:t.business_key,requestHash:t.request_hash,allocationId:t.allocation_id}))};
  proofs.push({run_id:r.id,proof_json:canonical(proof),proof_digest:hash(proof)});
 }
 require(Array.isArray(allPayrollTransactionIds)&&new Set(allPayrollTransactionIds).size===allPayrollTransactionIds.length&&eq([...txIds].sort(),[...allPayrollTransactionIds].sort()),'orphan/missing payroll transaction');
 return proofs;
}
export function convertWorldHistory({generation,expectedPaydays,clubs,allPayrollTransactionIds}){
 require(Array.isArray(expectedPaydays)&&Array.isArray(clubs)&&eq(sorted(clubs,c=>c.clubKey).map(c=>c.clubKey),clubKeys),'world club coverage');
 let prev=-1;for(const p of expectedPaydays){require(int(p.season,1)&&[28,56].includes(p.day)&&int(period(p))&&period(p)>prev,'payday coverage');prev=period(p)}
 const proofs=[],ids=[],paydayScopes=new Map();
 for(const c of sorted(clubs,c=>c.clubKey)){
  const expectedRunIds=expectedPaydays.map(p=>['payroll',generation,p.season,p.day,c.clubKey].join(':'));
  require(c.generation===generation,'world generation mismatch');
  for(const r of c.runs){const k=period(r),scope=[r.worldRevision,r.policyVersion];if(paydayScopes.has(k))require(eq(paydayScopes.get(k),scope),'world payday revision/policy mismatch');else paydayScopes.set(k,scope)}
  proofs.push(...convertClubHistory({...c,expectedRunIds}));ids.push(...c.allPayrollTransactionIds);
 }
 require(unique(ids,x=>x)&&Array.isArray(allPayrollTransactionIds)&&eq([...ids].sort(),[...allPayrollTransactionIds].sort()),'world transaction coverage');
 proofs.sort((a,b)=>cmp(a.run_id,b.run_id));
 return {proofs,manifestDigest:hash({schema:'payroll-conversion-manifest-v1',generation,expectedPaydays,proofs:proofs.map(p=>[p.run_id,p.proof_digest])})};
}
