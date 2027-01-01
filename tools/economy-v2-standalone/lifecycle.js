/* ECOV2-CC-SYN-01 — closed synthetic lifecycle. No invocation on import.
 * A bounded state machine, not official authority. Unsupported combinations
 * return BLOCKED and preserve the original state. Never use as a live writer.
 */
(function(root){
"use strict";
const C=root.ECOV2,E=root.ECOV2_EXT,cfg=C.config;
const scope="synthetic-CC-only",DAY=86400000;
const need=(v,m)=>{if(!v)throw Error(m);};
const hold=reason=>({status:"BLOCKED",reason});
const sum=a=>a.reduce((s,x)=>s+x,0n);
const max=(a,b)=>a>b?a:b,min=(a,b)=>a<b?a:b;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const money=x=>{need(typeof x==="bigint"&&x>=0n,"money");return x;};
// The interface shows a typed offer already rounded; the engine only accepts amounts on the scale.
const offer=x=>{need(C.onScale(money(x)),"offer scale");return x;};
const integer=(x,a,b)=>{need(Number.isSafeInteger(x)&&x>=a&&x<=b,"integer");return x;};
const stable=x=>{need(typeof x==="string"&&x.length>0&&x.length<=256,"identity");return x;};
const unique=a=>need(new Set(a).size===a.length,"duplicate identity");
const find=(arr,id)=>{const v=arr.find(x=>x.id===id);need(v,"missing "+id);return v;};
const club=(s,id)=>find(s.clubs,id),player=(s,id)=>find(s.players,id);
const active=(s,id)=>{const c=club(s,id);need(c.active===true,"inactive club");return c;};
const owner=(s,p,id)=>{need(p.active&&p.owner===id&&p.contract,"not owned");return p;};
const effects=()=>({issuance:0n,sinks:0n,newDebt:0n,paidDebt:0n});
function epochDay(t){need(Number.isSafeInteger(t)&&t>=C.instant(1,1),"time");const n=Math.floor((t-C.instant(1,1))/DAY);return {season:Math.floor(n/56)+1,day:n%56+1};}
function nextSnapshot(s,t){
 const d=epochDay(t);need(d.season===s.season&&d.day===s.day&&d.day<=55,"receipt outside active snapshot");
 return d.day===55?{season:d.season+1,day:1}:{season:d.season,day:d.day+1};
}
function atOrBefore(a,b){return a.season<b.season||(a.season===b.season&&a.day<=b.day);}
const seasonEnd=s=>({season:s,day:55});
function contract(annual,start,term,relegationClause=false){
 money(annual);need(annual>0n,"positive salary");integer(term,1,5);
 need(typeof relegationClause==="boolean","relegation clause");
 return {annual,startSeason:start.season,startDay:start.day,endSeason:start.season+term-1,term,relegationClause};
}
const effectiveSalary=(s,ct,ownerId)=>C.contractSalary(ct.annual,ct.relegationClause,club(s,ownerId).division);
const signingContract=(s,ownerId,annual,start,term)=>contract(annual,start,term,club(s,ownerId).division===1);
function coveredAt(p,season){return p.contract&&p.contract.startSeason<=season&&p.contract.endSeason>=season;}
function physical(s,id){return s.players.filter(p=>p.active&&p.sportingClub===id).length;}
function reservedSlots(s,id){return s.pending.filter(x=>x.club===id&&x.slot===true).length+s.auctions.reduce((n,a)=>n+a.bids.filter(b=>b.club===id).length,0);}
function availableRegistered(s,id){return s.players.filter(p=>p.active&&p.sportingClub===id&&p.registered===true&&p.available===true);}
function checkSlots(s,id,extra=0){need(physical(s,id)+reservedSlots(s,id)+extra<=35,"physical cap including reservations");}
// S+1 includes mandatory loan returns and all irrevocable inbound contracts;
 // do not subtract a hoped-for sale or retirement. Expiring contracts do not
 // carry over unless a binding renewal exists. A set prevents double counting.
 function futurePhysical(s,id){
  const next=s.season+1,ids=new Set(s.players.filter(p=>p.active&&p.owner===id&&coveredAt(p,next)).map(p=>p.id));
  for(const x of s.pending)if(x.club===id&&x.binding&&x.contract&&x.contract.startSeason<=next&&x.contract.endSeason>=next)ids.add(x.player);
  for(const a of s.auctions)for(const b of a.bids)if(b.club===id&&b.at.season<=next&&b.at.season+b.term-1>=next)ids.add(a.player);
  return ids.size;
 }
 function checkFutureSlots(s,id){need(futurePhysical(s,id)<=35,"future physical cap including mandatory returns");}
function obligations(s,id,season){
 const by=new Map();
 const push=(p,units)=>by.set(p,(by.get(p)||0n)+money(units));
 for(const a of s.accrued.filter(a=>a.club===id&&a.season===season))push(a.player,a.units);
 for(const p of s.players){
  if(!p.active||!coveredAt(p,season))continue;
  const start=Math.max(season===s.season?s.day+Number(s.dayAccrued===true):1,p.contract.startSeason===season?p.contract.startDay:1);
  const days=Math.max(0,56-start);
  if(p.loan&&season===s.season){
   const annual=effectiveSalary(s,p.contract,p.owner);
   if(p.owner===id)push(p.id,C.wageUnits(annual,days,20-p.loan.share));
   if(p.sportingClub===id)push(p.id,C.wageUnits(annual,days,p.loan.share));
  }else if(p.owner===id)push(p.id,C.wageUnits(effectiveSalary(s,p.contract,p.owner),days));
 }
 for(const p of s.pending){
  if(p.club!==id)continue;
  const a=season===s.season?p.delta0:season===s.season+1?p.delta1:0n;
  if(a!==undefined)push(p.player,a);
 }
 for(const a of s.auctions)for(const b of a.bids)if(b.club===id){
  const units=season===s.season?b.delta0:season===s.season+1?b.delta1:0n;push(a.player,units);
 }
 // Conservative ceil per player/club/season after aggregating wages.
 return sum([...by.values()].map(n=>C.ceil(n,1100n)))+
  sum(s.indemnities.filter(x=>x.club===id&&x.season===season).map(x=>C.half(x.units,1100n)));
}
function rightTime(r){
 return r.availableAt??C.instant(r.season,r.kind==="participation"?1:56);
}
function coverage(s,id){
 const c=club(s,id),rows=[],totals=[];
 for(const season of [s.season,s.season+1]){
  const seasonOffset=season-s.season,close=C.instant(season,56);
  const due=s.otherPaymentDeadlines.filter(x=>x.club===id&&x.season===season);
  const rights=seasonOffset===0?s.rights.filter(r=>r.club===id&&r.season===season&&r.irrevocable&&
   !r.credited&&rightTime(r)<=close):[];
  // S+1 minimum is a stress input, not a credited right or a prefunding source.
  const stress=seasonOffset===1&&c.nextActive===true?C.participation(2):0n;
  const annual=seasonOffset===0&&s.accountingClosed?0n:obligations(s,id,season);
  totals.push({owed:annual+sum(due.map(x=>money(x.amount))),guaranteed:sum(rights.map(x=>money(x.amount)))+stress});
  for(const x of due)rows.push({at:x.dueAt,phase:1,id:x.id,seasonOffset,obligation:x.amount,guaranteed:0n});
  for(const x of rights)rows.push({at:rightTime(x),phase:0,id:x.id,seasonOffset,obligation:0n,guaranteed:x.amount});
  if(stress)rows.push({at:close,phase:0,id:"stress",seasonOffset,obligation:0n,guaranteed:stress});
  rows.push({at:close,phase:1,id:"annual",seasonOffset,obligation:annual,guaranteed:0n});
 }
 rows.sort((a,b)=>a.at-b.at||a.phase-b.phase||cmp(a.id,b.id));
 return C.coverage({C:c.cash,H:c.held,O0:totals[0].owed,O1:totals[1].owed,G0:totals[0].guaranteed,
  G1:totals[1].guaranteed,debt:c.debt,prefixes:rows.map((row,order)=>({...row,order}))});
}
function guard(s,id){
 active(s,id);const c=coverage(s,id);need(c.status==="COVERED","financial guard "+c.status);
 checkSlots(s,id);return c;
}
function guardIngress(s,id){const c=guard(s,id);checkFutureSlots(s,id);return c;}
 function noConflict(s,p){need(!s.pending.some(x=>x.player===p.id&&x.binding),"binding pending operation");need(!s.auctions.some(x=>x.player===p.id),"active auction");}
function isFree(p){return p.active&&p.owner===null&&!p.contract&&!p.loan;}
function expiryIndex(p){return p.academy?.exclusiveUntil??null;}
function exclusive(s,p){const end=expiryIndex(p);return end!==null&&C.sportIndex(s.season,Math.min(55,s.day))<end;}
function academyWindow(p,season){return Number.isSafeInteger(p.academy?.firstSignSeason)&&season>=p.academy.firstSignSeason&&season<p.academy.firstSignSeason+3;}
function individualConflict(p,id,at,first=false){
 if(p.rehireBan?.[id]>=at.season)return "rehire prohibition";
 if(!first&&(p.ownershipSeason===at.season||p.renewalSeason===at.season))return "ownership limit";
 if(p.soldBy?.some(x=>x.club===id&&x.season===at.season))return "same-season reacquisition";
 return null;
}
function checkIndividual(s,p,id,at,first=false){
 const conflict=individualConflict(p,id,at,first);need(conflict===null,conflict);
}
// V2.25B: first eligible accounting snapshot. No new confirmations at
 // G13/G35 can execute in the closed window.
 function transferWindow(s,p,buyer,t){
  const next=nextSnapshot(s,t);
  const individualBlocked=p.ownershipSeason===s.season||p.renewalSeason===s.season||p.soldBy?.some(x=>x.club===buyer&&x.season===s.season)||p.rehireBan?.[buyer]>=s.season;
  // A third-party agreement cannot bring forward the end of a simple loan.
  if(p.loan||individualBlocked||s.day>=35)return {at:{season:s.season+1,day:1},lastDay:13};
  if(s.day>=13&&s.day<32)return {at:{season:s.season,day:32},lastDay:35};
  return {at:next,lastDay:s.day<=12?13:35};
 }
 function remainingDays(at,season){return at.season>season?0:at.season<season?55:56-at.day;}
function commitment(s,p,ct,at,clubId,replaceSameOwner=false){
 function delta(season){
  if(season<ct.startSeason||season>ct.endSeason)return 0n;
  const days=remainingDays(at,season),n=C.wageUnits(effectiveSalary(s,ct,clubId),days);
  if(!replaceSameOwner||!coveredAt(p,season))return n;
  return max(0n,n-C.wageUnits(effectiveSalary(s,p.contract,p.owner),days));
 }
 return {delta0:delta(s.season),delta1:delta(s.season+1)};
}
function book(s,e,p,kind,id,at,ct,extra={}){
 const x={id:e.id,kind,player:p.id,club:id,at,contract:ct,binding:true,slot:!["renewal","termination","loan-return"].includes(kind),held:0n,...(ct?commitment(s,p,ct,at,id,kind==="renewal"):{}),...extra};
 s.pending.push(x);if(x.held)club(s,id).held+=x.held;return x;
}
function release(s,x){if(x.held){const c=club(s,x.club);need(c.held>=x.held,"hold underflow");c.held-=x.held;}s.pending=s.pending.filter(a=>a.id!==x.id);}
function deferredRenewalBinding(s,p){
 if(!p.deferredRenewal)return null;
 const when=s.season+1;
 const matches=s.pending.filter(x=>x.player===p.id&&x.kind==="renewal"&&x.binding&&x.club===p.owner&&
  x.at.season===when&&x.at.day===1&&E.serialize(x.contract)===E.serialize(p.deferredRenewal));
 need(p.contract.endSeason===s.season&&p.deferredRenewal.startSeason===when&&matches.length===1,
  "deferred renewal authority");
 return matches[0];
}
function registrationVacancy(s,p,at,reason){
 if(!p.registered||!p.sportingClub)return;const c=club(s,p.sportingClub),inWindow=(at.day>=1&&at.day<=13)||(at.day>=32&&at.day<=35);
 if(!inWindow&&["termination","loan-return"].includes(reason))c.blockedRegistrationVacancies=(c.blockedRegistrationVacancies??0)+1;
 if(!inWindow&&reason==="retirement")c.retiredRegistrationVacancies=(c.retiredRegistrationVacancies??0)+1;
}
function continuity(p,id,at,receipt){
 if(p.sportingClub!==id){p.sportingClub=id;p.registered=false;p.continuity=id===null?null:{id:p.id+":"+receipt,club:id,from:at};}
}
function verifyState(s){
 need(s.scope===scope&&s.version===cfg.version&&cfg.historicalSeeds.concat(cfg.newSeeds).includes(s.seed),"synthetic authority");
 integer(s.season,1,1000000);integer(s.day,1,56);integer(s.revision,0,Number.MAX_SAFE_INTEGER);
 for(const k of ["clubs","players","pending","auctions","offers","negotiations","accrued","indemnities","claims","rights","results","otherPaymentDeadlines"])need(Array.isArray(s[k]),"missing state "+k);
 unique(s.clubs.map(c=>stable(c.id)));unique(s.players.map(p=>stable(p.id)));unique(s.pending.map(x=>stable(x.id)));unique(s.claims.map(x=>stable(x.id)));unique(s.rights.map(x=>stable(x.id)));unique(s.auctions.map(a=>stable(a.id)));unique(s.auctions.map(a=>a.player));
 need(s.receipts&&typeof s.receipts==="object","receipts");
 unique(s.otherPaymentDeadlines.map(x=>stable(x.id)));
 for(const x of s.otherPaymentDeadlines){
  club(s,x.club);money(x.amount);
  integer(x.season,s.season,s.season+1);
  integer(x.dueAt,C.instant(x.season,1),C.instant(x.season,56)-1);
 }
 for(const x of s.rights)integer(rightTime(x),C.instant(x.season,1),C.instant(x.season,56));
 E.validateState(s);
 for(const c of s.clubs){
  need(["AI","HUMAN"].includes(c.management)&&typeof c.active==="boolean","club authority");
  if(c.managementAssignment!==undefined)need(["AI","HUMAN"].includes(c.managementAssignment)&&
   c.management===(c.active?c.managementAssignment:"AI"),"effective management assignment");
  need(c.held===sum(s.pending.filter(x=>x.club===c.id).map(x=>money(x.held??0n))),"hold ledger mismatch");
  need(c.debt===sum(s.claims.filter(x=>x.club===c.id).map(x=>money(x.amount))),"debt ledger mismatch");
  need(s.players.filter(p=>p.sportingClub===c.id&&p.registered).length<=25,"registered cap");
  // A mandatory return may exceed 35; voluntary admissions enforce checkSlots.
 }
 for(const p of s.players){
  need(typeof p.active==="boolean"&&typeof p.registered==="boolean"&&typeof p.available==="boolean","player flags");
  need((p.owner===null)===(p.contract===null),"owner/contract mismatch");
  if(p.owner!==null){money(p.contract.annual);need(p.contract.annual>0n&&p.contract.endSeason>=p.contract.startSeason,"contract");}
  if(p.loan){need(p.owner===p.loan.owner&&p.sportingClub===p.loan.receiver&&p.owner!==p.sportingClub,"loan affiliation");integer(p.loan.share,0,20);}
  else need(p.owner===p.sportingClub,"owner/sporting affiliation mismatch");
  if(p.registered)need(p.active&&p.sportingClub!==null,"invalid registration");
  if(!p.active)need(p.owner===null&&p.sportingClub===null,"retired affiliation");
 }
 return true;
}
function publicView(s,id){
 const c=club(s,id);
 return {club:{id:c.id,active:c.active,management:c.management,cash:c.cash,held:c.held,debt:c.debt},players:s.players.filter(p=>p.active).map(p=>({id:p.id,age:p.age,attributes:{...p.attributes},primaryRole:p.primaryRole,secondaryRoles:[...p.secondaryRoles],owner:p.owner,sportingClub:p.sportingClub,registered:p.registered,available:p.available,annual:p.contract?effectiveSalary(s,p.contract,p.owner):null,endSeason:p.contract?.endSeason??null})),ownCoverage:coverage(s,id),season:s.season,day:s.day};
}
function matureDay(s){
 need(s.day<=55&&!s.dayAccrued,"duplicate daily accrual");
 for(const p of s.players){
  if(!p.active||!coveredAt(p,s.season)||p.contract.startSeason===s.season&&p.contract.startDay>s.day)continue;
  const parts=p.loan?[[p.owner,20-p.loan.share],[p.sportingClub,p.loan.share]]:[[p.owner,20]];
  for(const [id,k] of parts)if(k)s.accrued.push({id:s.season+":"+s.day+":"+p.id+":"+id,player:p.id,club:id,season:s.season,day:s.day,units:C.wageUnits(effectiveSalary(s,p.contract,p.owner),1,k)});
 }
 s.dayAccrued=true;
}
function payDebt(s,c,fx){
 const claims=s.claims.filter(x=>x.club===c.id&&x.amount>0n);
 const plan=C.paymentPlan(c.cash,c.held,claims.map(x=>({id:x.id,kind:x.kind,due:x.due,amount:x.amount})));
 for(const p of plan.paid){const q=find(s.claims,p.id);q.amount-=p.amount;c.debt-=p.amount;fx.paidDebt+=p.amount;fx.sinks+=p.amount;}
 c.cash=plan.cash;s.claims=s.claims.filter(x=>x.amount>0n);
}
function creditRight(s,r,fx,at){
 need(r.irrevocable===true&&!r.credited&&r.season===s.season&&at>=rightTime(r),"reward right");
 const c=club(s,r.club);c.cash+=r.amount;fx.issuance+=r.amount;r.credited=true;payDebt(s,c,fx);
}
function addClaim(s,id,p,c,kind,amount,fx,due=C.instant(s.season,56)){
 money(amount);if(amount===0n)return;
 need(!s.claims.some(x=>x.id===id),"duplicate claim");
 s.claims.push({id,player:p,club:c,kind,due,amount});club(s,c).debt+=amount;fx.newDebt+=amount;
}
// Run mandatory career and affiliation changes on a private copy. Opening
// status, options and financial activation are independent admission gates.
function prepareOpeningRoster(s,opening,receipt){
 const draft=structuredClone(s),at={season:opening.season,day:1},changes=[];
 const activeIds=s.players.filter(p=>p.active).map(p=>p.id).sort(cmp);
 const supplied=opening.tenure.map(row=>row.id).sort(cmp);
 need(JSON.stringify(activeIds)===JSON.stringify(supplied),"complete opening career evidence");
 const options=s.pending.filter(x=>x.kind==="option-transfer");
 const exercised=new Map(s.players.filter(p=>p.loan?.option?.exercised).map(p=>[p.id,p]));
 need(options.length===exercised.size,"opening option obligations");
 unique(options.map(x=>x.player));
 for(const x of options){
  const p=exercised.get(x.player);
  need(p&&x.id===p.loan.option.receipt&&x.club===p.loan.receiver&&x.seller===p.owner&&
   x.at.season===at.season&&x.at.day===1&&x.price===p.loan.option.price&&x.binding&&
   x.contract?.startSeason===at.season&&x.contract.startDay===1,"exercised option receipt authority");
 }
 const terminations=draft.pending.filter(x=>x.kind==="termination"&&x.at.season===at.season&&x.at.day===1);
 unique(terminations.map(x=>x.player));
 const terminationByPlayer=new Map(terminations.map(x=>[x.player,x]));
 for(const x of terminations)need(x.binding&&activeIds.includes(x.player),"opening termination authority");
 for(const row of opening.tenure){
  const p=player(draft,row.id);
  need(row.age===p.age+1&&typeof row.retires==="boolean"&&row.exercisedOption===exercised.has(p.id),"opening career identity");
  const prior={owner:p.owner,sportingClub:p.sportingClub,registered:p.registered};
  p.age=row.age;
  const termination=terminationByPlayer.get(p.id);
  if(row.retires){
   need(row.salaryFactor===null,"retired factor");
   p.active=false;p.available=false;p.registered=false;p.owner=null;p.contract=null;p.loan=null;p.deferredRenewal=null;
   continuity(p,null,at,receipt);
  }else{
   need(typeof row.salaryFactor==="string","opening salary factor");p.salaryFactor=row.salaryFactor;
   if(termination){
    applyTermination(draft,p,termination,at);
   }else{
    const expired=p.contract!==null&&p.contract.endSeason<at.season;
    if(expired){
     const renewal=p.deferredRenewal?.startSeason===at.season?p.deferredRenewal:null;
     if(renewal)release(draft,deferredRenewalBinding(draft,p));
     p.contract=renewal;p.deferredRenewal=null;
     if(!renewal)p.owner=null;
    }
    if(expired||p.loan&&p.loan.endSeason<at.season){
     p.loan=null;continuity(p,p.owner,at,receipt);
    }
   }
  }
  if(!p.active||p.owner!==prior.owner||p.sportingClub!==prior.sportingClub){
   cancelNonbinding(draft,p);
   // Settlement of any invalidated binding promise is part of G1 admission.
   // Preserve the actual holds until that transaction is authorized.
  }
  changes.push({id:p.id,age:p.age,active:p.active,available:p.available,salaryFactor:row.salaryFactor,
   owner:p.owner,sportingClub:p.sportingClub,registered:p.registered,contract:p.contract,
   loan:p.loan,continuity:p.continuity??null,deferredRenewal:p.deferredRenewal??null,
   ...(termination&&!row.retires?{rehireBan:p.rehireBan}:{})});
 }
 const remaining=new Set(draft.pending.map(x=>x.id));
 const releasedRenewals=s.pending.filter(x=>x.kind==="renewal"&&!remaining.has(x.id)).map(x=>x.id);
 const careers=new Map(changes.map(row=>[row.id,row]));
 const invalidated=draft.pending.filter(x=>{
  const row=careers.get(x.player);
  return row&&(!row.active||
   (x.kind==="transfer"||x.kind==="option-transfer")&&row.owner!==x.seller||
   x.kind==="registration"&&row.sportingClub!==x.club);
 }).map(x=>({id:x.id,club:x.club,held:x.held}));
 const counts=new Map();
 for(const p of draft.players)if(p.active&&p.sportingClub!==null)
  counts.set(p.sportingClub,(counts.get(p.sportingClub)??0)+1);
 const overCapacity=[...counts].filter(([,count])=>count>35).map(([id,count])=>({id,physical:count}));
 return {status:"PROJECTED",changes,releasedRenewals,invalidated,overCapacity,
  completedTerminations:terminations.filter(x=>!remaining.has(x.id)).map(x=>x.id),
  openingIndemnities:draft.indemnities.slice(s.indemnities.length)};
}
function settleDeadline(s,e,fx){
 const when=s.otherPaymentDeadlines.reduce((first,row)=>Math.min(first,row.dueAt),Infinity);
 need(e.actor==="SYSTEM"&&when===e.at&&epochDay(when).season===s.season,"earliest payment deadline");
 const rows=s.otherPaymentDeadlines.filter(row=>row.dueAt===when);
 const clubs=[...new Set(rows.map(row=>row.club))].sort(cmp);
 for(const id of clubs)for(const right of s.rights.filter(r=>r.club===id&&r.season===s.season&&
  r.irrevocable&&!r.credited&&rightTime(r)<=when))creditRight(s,right,fx,when);
 for(const claim of s.claims)claim.kind="old";
 for(const row of rows)addClaim(s,"deadline:"+row.id,row.player??null,row.club,"current",row.amount,fx,when);
 s.otherPaymentDeadlines=s.otherPaymentDeadlines.filter(row=>row.dueAt!==when);
 for(const id of clubs)payDebt(s,club(s,id),fx);
}
function settleAnnual(s,e,prepared,fx){
 need(s.day===56&&s.dayAccrued===false&&!s.accountingClosed,"transition only");
 need(!s.otherPaymentDeadlines.some(x=>x.season===s.season),"current payment deadlines must be settled");
 const close=s.knockoutClose;
 need(close?.scope===scope&&close.season===s.season&&close.domestic?.length===16&&close.cups?.length===2&&
  prepared?.kind==="annual-close"&&prepared.eventId===e.id&&prepared.revision===s.revision&&
  prepared.digest===close.digest,"certified synthetic close missing");
 unique(close.domestic.map(d=>d.id));
 unique(close.cups.map(c=>c.id));
 function award(competition,kind,allocation){
  for(const entry of allocation){
   const c=active(s,entry.id),id="S"+s.season+":"+competition+":"+kind+":"+c.id;
   need(!s.rights.some(right=>right.id===id),"duplicate closing right");
   s.rights.push({id,club:c.id,season:s.season,kind,amount:money(entry.amount),irrevocable:true,credited:false});
  }
 }
 for(const table of close.domestic){
  const [country,division]=table.id.split("-");
  const members=s.clubs.filter(c=>c.active&&c.country===country&&c.division===Number(division));
  need(members.length===16&&table.rows.every(row=>members.some(c=>c.id===row.id)),"domestic closing membership");
  const rewards=C.domesticRewards(Number(division),table.rows);
  award(table.id,"placement",rewards.placement.alloc);
 }
 for(const cup of close.cups)award(cup.id,"cup-placement",C.cupRewards(cup.id,cup.rows).alloc);
 // Consolidate issuance before prioritizing claims across the transition.
 for(const right of s.rights.filter(x=>x.season===s.season&&x.irrevocable&&!x.credited)){
  const c=club(s,right.club);c.cash+=money(right.amount);fx.issuance+=right.amount;right.credited=true;
 }
 s.resultsComplete=true;
 s.rewardsComplete=true;
 // Existing debts first; new wage and indemnity obligations equal priority.
 for(const a of s.claims)a.kind="old";
 const ids=[...new Set(s.accrued.filter(x=>x.season===s.season).map(x=>x.player))].sort(cmp);
 for(const id of ids){
  const rows=s.accrued.filter(x=>x.season===s.season&&x.player===id),groups=[...new Set(rows.map(x=>x.club))].sort(cmp);
  const amounts=C.consolidateWages(groups.map(c=>({id:c,units:sum(rows.filter(x=>x.club===c).map(x=>x.units))})));
  for(const x of amounts)addClaim(s,"w:"+s.season+":"+id+":"+x.id,id,x.id,"current",x.amount,fx);
 }
 const due=s.indemnities.filter(x=>x.season===s.season);
 for(const x of due)addClaim(s,"i:"+x.id,x.player,x.club,"current",C.consolidateIndemnity(x.units),fx);
 s.accrued=s.accrued.filter(x=>x.season!==s.season);s.indemnities=s.indemnities.filter(x=>x.season!==s.season);
 for(const c of s.clubs)payDebt(s,c,fx);
 const opening=prepared.opening;
 need(opening?.status==="HOLD"||opening?.status==="PROJECTED"&&opening.source===close.digest&&opening.season===s.season+1,"opening projection evidence");
 s.nextSeasonProjection=structuredClone(opening);
 if(opening.status==="PROJECTED")s.nextSeasonRoster=prepareOpeningRoster(s,opening,e.id);
 s.accountingClosed=true;
}
function transferEffect(s,p,x,at,fx){
   owner(s,p,x.seller);need(!p.loan,"loan transfer blocked");
   const buyer=club(s,x.club),seller=club(s,x.seller),actualAgent=C.agentFee(x.contract.annual,remainingDays(at,at.season),x.contract.term);
   need(actualAgent+x.price<=x.held&&buyer.cash>=x.price+actualAgent,"transfer held cash");
   const fee=C.sellerFee(x.price,x.academyRate);buyer.cash-=x.price+actualAgent;seller.cash+=x.price-fee;fx.sinks+=fee+actualAgent;
   p.soldBy=[...(p.soldBy??[]),{club:x.seller,season:at.season}];
   newSigning(s,p,x,at);release(s,x);payDebt(s,seller,fx);
 }
 function transferEvent(fx,x,status,reason,at){(fx.transfers??=[]).push({id:x.id,player:x.player,status,reason,season:at.season,day:at.day});}
 function cancelTransfer(s,x,at,fx,reason){
  release(s,x);payDebt(s,club(s,x.club),fx);transferEvent(fx,x,"CANCELLED",reason,at);
 }
 function postponeTransfer(s,p,x,at,fx,reason){
  if(at.day>=x.lastDay){cancelTransfer(s,x,at,fx,reason);return;}
  x.at={season:at.season,day:at.day+1};
  x.contract={...x.contract,startDay:x.at.day};
  Object.assign(x,commitment(s,p,x.contract,x.at,x.club));
  transferEvent(fx,x,"SUSPENDED",reason,at);
 }
 function executeDueTransfer(s,p,x,at,fx){
  if(!p.active||p.owner!==x.seller||!coveredAt(p,at.season)){cancelTransfer(s,x,at,fx,"definitive-player-or-contract-impossibility");return;}
  if(p.loan)return hold("loan still active at transfer cutoff");
  if(x.at.season!==at.season||at.day>x.lastDay)return hold("transfer deadline authority mismatch");
  const conflict=individualConflict(p,x.club,at);
  if(conflict){cancelTransfer(s,x,at,fx,conflict);return;}
  const buyer=club(s,x.club),projected=structuredClone(s),q=player(projected,p.id),y=find(projected.pending,x.id);
  if(buyer.debt>0n){postponeTransfer(s,p,x,at,fx,"INSOLVENT");return;}
  // Exact prospective check after replacing the binding reservation by
  // ownership and the actual pro-rata fee. No double-count of held cash.
  transferEffect(projected,q,y,at,effects());
  const cv=coverage(projected,x.club);
  const reason=cv.status!=="COVERED"?cv.status:physical(projected,x.club)+reservedSlots(projected,x.club)>35?"physical-cap":futurePhysical(projected,x.club)>35?"future-physical-cap":null;
  if(reason){postponeTransfer(s,p,x,at,fx,reason);return;}
  transferEffect(s,p,x,at,fx);transferEvent(fx,x,"SETTLED",null,at);
 }
 function newSigning(s,p,x,at){
 checkIndividual(s,p,x.club,at,!p.everContract);p.contract=x.contract;p.owner=x.club;
 continuity(p,x.club,at,x.id);
 if(p.everContract)p.ownershipSeason=at.season;
 p.everContract=true;
 if(x.kind==="academy-sign"){p.academy.firstSignSeason=at.season;p.academy.firstExclusiveSigning=true;p.academy.exclusiveUntil=null;}
}
function applyTermination(s,p,x,at){
 owner(s,p,x.club);need(!p.loan,"loan termination");
 const renewal=deferredRenewalBinding(s,p);
 const terms=renewal?[p.contract,renewal.contract]:[p.contract];
 for(const ct of terms)for(let y=Math.max(at.season,ct.startSeason);y<=ct.endSeason;y++){
  const days=remainingDays(at,y);
  s.indemnities.push({id:x.id+":"+y+":"+ct.startSeason,player:p.id,club:x.club,season:y,
   units:C.indemnityUnits(effectiveSalary(s,ct,x.club),days)});
 }
 if(renewal)release(s,renewal);
 registrationVacancy(s,p,at,"termination");
 p.rehireBan={...p.rehireBan,[x.club]:Math.max(...terms.map(t=>t.endSeason))};
 p.contract=null;p.deferredRenewal=null;p.owner=null;
 continuity(p,null,at,x.id);
 release(s,x);
}
function applyPending(s,at,fx){
 const due=s.pending.filter(x=>atOrBefore(x.at,at)).sort((a,b)=>cmp(a.order,b.order)||cmp(a.cutoffAt??0,b.cutoffAt??0)||cmp(a.id,b.id));
 for(const x of due){
  const p=player(s,x.player);
  if(x.kind==="registration"){
   need(p.active&&p.sportingClub===x.club,"effective registration affiliation");p.registered=x.registered;release(s,x);
  }else if(x.kind==="academy-sign"||x.kind==="free-sign"){
   need(isFree(p),"bound signing invalid");
   newSigning(s,p,x,at);release(s,x);
  }else if(x.kind==="renewal"){
   owner(s,p,x.club);p.contract=x.contract;p.deferredRenewal=null;release(s,x);
  }else if(x.kind==="termination"){
   applyTermination(s,p,x,at);
  }else if(x.kind==="loan-start"){
   owner(s,p,x.seller);need(!p.loan,"already on loan");const buyer=club(s,x.club),seller=club(s,x.seller);
   need(buyer.cash>=x.fee&&buyer.held>=x.fee,"loan hold");
   buyer.cash-=x.fee;seller.cash+=x.fee;payDebt(s,seller,fx);
   p.loan={owner:x.seller,receiver:x.club,share:x.share,fee:x.fee,endSeason:at.season,option:x.option??null};
   continuity(p,x.club,at,x.id);release(s,x);
  }else if(x.kind==="loan-return"){
   need(p.loan&&p.owner===x.club,"return authority");registrationVacancy(s,p,at,"loan-return");p.loan=null;continuity(p,p.owner,at,x.id);release(s,x);
  }else if(x.kind==="transfer"){
   const result=executeDueTransfer(s,p,x,at,fx);if(result?.status==="BLOCKED")return result;
  }else return hold("pending kind requires unresolved lifecycle authority: "+x.kind);
 }
 return {status:"OK"};
}
// V2.27B / D05D: rebuild the jointly feasible nonbinding bid set in
 // original admission order, after every successful state transition. Binding
 // agreements and other pre-existing obligations stay untouched.
 function bidEligibility(s,a,b){
  const p=player(s,a.player),c=club(s,b.club);
  if(!isFree(p)||exclusive(s,p)||s.pending.some(x=>x.player===p.id&&x.binding))return "player-ineligible";
  if(!c.active)return "inactive";
  if(c.management==="AI"&&b.annual!==b.minimum)return "AI-not-at-minimum";
  if(p.rehireBan?.[c.id]>=b.at.season)return "rehire-prohibition";
  if(p.everContract&&(p.ownershipSeason===b.at.season||p.renewalSeason===b.at.season))return "ownership-limit";
  if(p.soldBy?.some(x=>x.club===c.id&&x.season===b.at.season))return "same-season-reacquisition";
  return null;
 }
 function rebuildBids(s){
  const rows=s.auctions.flatMap(a=>a.bids.map(b=>({a,b}))).sort((x,y)=>cmp(x.b.priority,y.b.priority)||cmp(x.a.id,y.a.id)||cmp(x.b.club,y.b.club));
  for(const a of s.auctions)a.bids=[];
  const invalidated=[];
  for(const {a,b} of rows){
   let reason=bidEligibility(s,a,b);
   if(!reason){
    a.bids.push(b);
    const cov=coverage(s,b.club);
    reason=cov.status!=="COVERED"?cov.status:physical(s,b.club)+reservedSlots(s,b.club)>35?"physical-cap":futurePhysical(s,b.club)>35?"future-physical-cap":null;
    if(reason)a.bids.pop();
   }
   if(reason)invalidated.push({auction:a.id,player:a.player,club:b.club,priority:b.priority,reason});
  }
  s.auctions=s.auctions.filter(a=>a.bids.length);
  return invalidated;
 }
 function cancelNonbinding(s,p){
 s.offers=s.offers.filter(o=>o.player!==p.id);
 s.negotiations=s.negotiations.filter(n=>n.player!==p.id);
}
function frozenRequest(s,id,pid,kind,term){
 const n=s.negotiations.find(x=>x.club===id&&x.player===pid&&x.kind===kind&&x.expiresAt>s.lastAt);
 need(n,"no frozen valid request");const annual=n.requests[String(term)];money(annual);need(annual>0n,"term not available");return annual;
}
function openSeason(s,e,prepared,fx){
 const plan=s.nextSeasonProjection;
 const at={season:s.season+1,day:1};
 need(e.actor==="SYSTEM"&&s.day===56&&s.accountingClosed&&e.at===C.instant(at.season,1),"opening cutoff");
 need(plan?.status==="PROJECTED"&&plan.season===at.season&&
  prepared?.kind==="season-opening"&&prepared.eventId===e.id&&prepared.revision===s.revision&&
  prepared.digest===plan.digest,"opening authority");
 const roster=prepareOpeningRoster(s,plan,e.id);
 if(roster.status!=="PROJECTED")return hold(roster.reason);
 if(s.otherPaymentDeadlines.some(x=>x.season<at.season)||s.auctions.length)
  return hold("prior-season deadlines missing cutoff receipts");
 const divisions=new Map();
 for(const binding of plan.membership.bindings.filter(b=>!b.competitionId.startsWith("int-"))){
  const [country,division]=binding.competitionId.split("-");
  need(binding.clubIds.length===16,"opening division size");
  for(const id of binding.clubIds){
   need(!divisions.has(id)&&club(s,id).country===country,"opening division identity");
   divisions.set(id,integer(Number(division),1,2));
  }
 }
 need(divisions.size===256&&s.clubs.length===320,"opening membership coverage");
 const ranks=new Map(prepared.ranks.map(row=>[row.id,row]));
 unique(prepared.ranks.map(row=>integer(row.rank,1,320)));
 need(ranks.size===320,"opening rank coverage");
 for(const c of s.clubs){
  const ranked=ranks.get(c.id);need(ranked,"missing opening rank");
  c.rank=ranked.rank;c.status=integer(ranked.status,0,4);c.coefficientHistory=structuredClone(ranked.evidence);
  const wasActive=c.active;
  c.active=divisions.has(c.id);c.nextActive=c.active;c.division=divisions.get(c.id)??null;
  c.managementAssignment=c.managementAssignment??c.management;
  c.management=c.active?c.managementAssignment:"AI";
  if(wasActive!==c.active)(fx.sportingMembership??=[]).push({club:c.id,active:c.active,division:c.division});
  c.academyCounters={season:at.season,free:false,extra:0};
  delete c.managementBudget;
  c.blockedRegistrationVacancies=0;c.retiredRegistrationVacancies=0;
 }
 const changes=new Map(roster.changes.map(row=>[row.id,row]));
 need(changes.size===s.players.filter(p=>p.active).length,"opening roster coverage");
 for(const p of s.players.filter(q=>q.active)){
  const row=changes.get(p.id);need(row&&row.age===p.age+1,"opening player revision");
  const {id,...fields}=row;
  Object.assign(p,structuredClone(fields));
  if(p.academy?.exclusiveUntil!=null&&(!club(s,p.academy.originClub).active||
   p.academy.exclusiveUntil<=C.sportIndex(at.season,1)))p.academy.exclusiveUntil=null;
 }
 s.season=at.season;s.day=1;s.dayAccrued=false;s.accountingClosed=false;
 for(const id of roster.releasedRenewals)release(s,find(s.pending,id));
 for(const id of roster.completedTerminations)release(s,find(s.pending,id));
 s.indemnities.push(...roster.openingIndemnities);
 for(const item of roster.invalidated){
  const x=find(s.pending,item.id);
  if(x.kind==="option-transfer"||x.kind==="transfer")cancelTransfer(s,x,at,fx,"definitive-player-or-contract-impossibility");
  else release(s,x);
 }
 s.offers=s.offers.filter(o=>{
  const p=player(s,o.player);
  return o.kind!=="loan"&&o.kind!=="loan-return"&&p.active&&p.owner===o.seller&&
   [club(s,o.club),club(s,o.seller)].every(c=>c.active&&c.management==="HUMAN")&&
   (o.accepted?o.negotiationEnd:o.expiresAt)>e.at;
 });
 s.negotiations=s.negotiations.filter(n=>n.kind==="transfer"&&n.expiresAt>e.at&&
  s.offers.some(o=>o.accepted&&o.club===n.club&&o.player===n.player&&o.negotiationEnd===n.expiresAt));
 for(const n of s.negotiations){
  const requests=prepared.salaryRequests[n.player];need(requests,"opening salary request authority");
  n.requests=structuredClone(requests);
 }
 for(const x of s.pending){
  if(x.contract)Object.assign(x,commitment(s,player(s,x.player),x.contract,x.at,x.club,x.kind==="renewal"));
  else {x.delta0=x.delta1??0n;x.delta1=0n;}
 }
 need(plan.participation.length===divisions.size,"opening participation coverage");
 unique(plan.participation.map(entry=>entry.club));
 for(const entry of plan.participation){
  const c=active(s,entry.club),id="S"+s.season+":participation:"+c.id;
  need(entry.amount===C.participation(c.division)&&!s.rights.some(r=>r.id===id),"opening participation authority");
  const right={id,club:c.id,season:s.season,kind:"participation",amount:money(entry.amount),irrevocable:true,credited:false};
  s.rights.push(right);creditRight(s,right,fx,e.at);
 }
 if(s.otherPaymentDeadlines.some(x=>x.dueAt===e.at))settleDeadline(s,e,fx);
 for(const c of s.clubs)payDebt(s,c,fx);
 settleOpeningOptions(s,at,fx);
 const settled=applyPending(s,at,fx);
 if(settled.status==="BLOCKED")return settled;
 s.fixtures.push(...plan.schedule.fixtures.map(f=>({id:f.id,scope,season:s.season,day:f.day,
  competitionId:f.competitionId,marker:f.marker,round:f.round,home:f.homeClubId,away:f.awayClubId,
  mode:"regulation",neutral:false})));
 s.coverageByDay=structuredClone(plan.coverageByDay);
 s.lastSeasonClose={season:at.season-1,competitionDigest:s.knockoutClose.digest,openingDigest:plan.digest};
 s.leagueAuthority={season:at.season,source:plan.digest,bindings:structuredClone(plan.membership.bindings),participantsHash:plan.participantsHash,rulesHash:plan.schedule.rulesHash,calendarHash:plan.calendarHash};
 s.knockoutClose=null;s.nextSeasonProjection=null;s.nextSeasonRoster=null;
 s.resultsComplete=false;s.rewardsComplete=false;s.accountingClosed=false;
 // A mandatory rollover is not refused for undercoverage; report it and
 // enforce the new current-season guard on discretionary commitments.
 fx.openingCoverage=s.clubs.filter(c=>c.active).map(c=>{const v=coverage(s,c.id);return {club:c.id,status:v.status,deficit:v.currentDeficit,spendable:v.currentSpendable,forecastStatus:v.forecastStatus,forecastDeficit:v.forecastDeficit};});
 return {status:"OK"};
}
function loanOption(p,terms,season){
 need(terms.currency==="CC"&&p.contract?.endSeason>season,"option currency or contract expiry");
 return {currency:"CC",price:offer(terms.price),exercised:false};
}
function settleOpeningOptions(s,at,fx){
 const due=s.pending.filter(x=>x.kind==="option-transfer"&&atOrBefore(x.at,at))
  .sort((a,b)=>cmp(a.order,b.order)||cmp(a.id,b.id));
 for(const x of due){
  const p=player(s,x.player);
  const conflict=individualConflict(p,x.club,at);
  if(!p.active||p.loan||p.owner!==x.seller||!coveredAt(p,at.season)||
   x.at.season!==at.season||x.at.day!==1||conflict){
   cancelTransfer(s,x,at,fx,conflict??"option-definitive-impossibility");continue;
  }
  const trial=structuredClone(s),q=player(trial,p.id),y=find(trial.pending,x.id);
  transferEffect(trial,q,y,at,effects());
  const status=coverage(trial,x.club).status;
  if(status!=="COVERED"||physical(trial,x.club)+reservedSlots(trial,x.club)>35||futurePhysical(trial,x.club)>35){
   cancelTransfer(s,x,at,fx,status!=="COVERED"?status:"option-capacity");continue;
  }
  transferEffect(s,p,x,at,fx);transferEvent(fx,x,"SETTLED",null,at);
 }
}
function offerDeadline(o){return o.kind==="loan-return"?null:o.kind==="loan"?o.windowEnd:o.accepted?o.negotiationEnd:o.expiresAt;}
function nonbindingDeadline(s){
 const times=[...s.offers.map(offerDeadline),...s.negotiations.map(n=>n.expiresAt)].filter(Number.isSafeInteger);
 return times.length?Math.min(...times):null;
}
function expireNonbinding(s,at,fx){
 const offers=s.offers.filter(o=>Number.isSafeInteger(offerDeadline(o))&&offerDeadline(o)<=at);
 const ids=new Set(offers.map(o=>o.id));
 const negotiations=s.negotiations.filter(n=>n.expiresAt<=at||n.kind==="transfer"&&offers.some(o=>o.club===n.club&&o.player===n.player));
 const talks=new Set(negotiations.map(n=>n.id));
 s.offers=s.offers.filter(o=>!ids.has(o.id));s.negotiations=s.negotiations.filter(n=>!talks.has(n.id));
 if(ids.size||talks.size)fx.expiredNonbinding={offers:[...ids].sort(cmp),negotiations:[...talks].sort(cmp)};
}
function earliestAuction(s){
 return [...s.auctions].sort((a,b)=>a.deadline-b.deadline||a.openedAt-b.openedAt||cmp(a.id,b.id))[0];
}
function closeAuction(s,a,fx,order){
 const q=player(s,a.player),ranked=E.auctionOrder(a.bids);
 const result={id:a.id,at:a.deadline,winner:null};
 s.auctions=s.auctions.filter(x=>x.id!==a.id);
 if(isFree(q))for(const bid of ranked){
  const draft=structuredClone(s),p=player(draft,a.player);
  try{
   need(!bidEligibility(draft,a,bid),"invalid bid");
   active(draft,bid.club);checkIndividual(draft,p,bid.club,bid.at,!p.everContract);checkSlots(draft,bid.club,1);
   book(draft,{id:a.id},p,"free-sign",bid.club,bid.at,signingContract(draft,bid.club,bid.annual,bid.at,bid.term),
    {order,cutoffAt:a.deadline});
   guardIngress(draft,bid.club);
  }catch(_){continue;}
  s.pending=draft.pending;s.clubs=draft.clubs;cancelNonbinding(s,q);result.winner=bid.club;break;
 }
 (fx.auctions??=[]).push(result);
}
function academyIntroductionTerms(s,e){
 need(e.expectedRevision===s.revision&&e.at>=s.lastAt&&Number.isSafeInteger(e.order)&&e.order>s.lastOrder,
  "academy receipt authority");
 return academyTerms(s,e);
}
function academyTerms(s,e){
 const c=active(s,e.club),at=epochDay(e.at);
 need(e.actor===c.management&&s.day<=55&&typeof e.free==="boolean"&&at.season===s.season&&at.day===s.day,
  "academy actor/snapshot");
 need(!s.otherPaymentDeadlines.some(x=>x.dueAt<=e.at)&&!s.auctions.some(x=>x.deadline<=e.at),
  "academy prior cutoff");
 const tier=integer(e.tier,1,5);
 const counters={...(c.academyCounters??{season:s.season,free:false,extra:0})};
 need(counters.season===s.season,"opening counter authority");
 if(e.free){
  need(!counters.free&&tier===c.status+1,"free tier and counter");
  return {club:c,counters,cost:0n};
 }
 need(counters.extra<4,"extra counter");
 const before=managementBudgetBefore(s,e),cost=BigInt(cfg.economy.academyCosts[tier-1]);
 if(before){
  need(c.status!==0||tier<=2||tier===3&&before.emergency,"Elite tier");
  const limit=before.emergency?before.budget.initial:before.budget.initial*80n/100n;
  need(before.budget.committed+cost<=limit,"P4 cycle budget");
 }
 need(cost<=coverage(s,c.id).spendable,"academy cost");checkSlots(s,c.id);
 return {club:c,counters,cost};
}
function setManagement(s,e,fx){
 need(e.actor==="SYSTEM"&&["AI","HUMAN"].includes(e.management),"management assignment authority");
 const c=club(s,e.club),previous=c.management,assigned=c.managementAssignment??previous;
 need(assigned!==e.management,"unchanged management assignment");
 c.managementAssignment=e.management;
 // The sporting roster is independent of manager assignment.
 c.management=c.active?e.management:"AI";
 const cancelled=new Set(),revoked=[];
 if(previous==="HUMAN"&&c.management==="AI"){
  for(const offer of s.offers)if(offer.club===c.id||offer.seller===c.id){
   cancelled.add(offer.id);
  }
  const removed=s.offers.filter(o=>cancelled.has(o.id));
  s.offers=s.offers.filter(o=>!cancelled.has(o.id));
  s.negotiations=s.negotiations.filter(n=>{
   const linked=n.kind==="transfer"&&removed.some(o=>o.club===n.club&&o.player===n.player&&o.negotiationEnd===n.expiresAt);
   if(n.club===c.id||linked){revoked.push(n.id);return false;}
   return true;
  });
 }
 fx.management={club:c.id,previous,management:c.management,assignment:e.management,
  cancelledOffers:[...cancelled].sort(cmp),revokedNegotiations:revoked.sort(cmp)};
}
function applyCommand(s,e,prepared){
 const fx=effects(),p=e.player===undefined?null:player(s,e.player);
 const voluntary=!["ADVANCE_DAY","OPEN_SEASON","SETTLE_ANNUAL","SETTLE_DEADLINE","CREDIT_RIGHT","CLOSE_AUCTION","RECORD_RESULT","SET_MANAGEMENT","BEGIN_MANAGEMENT_REVIEW","COMPLETE_MANAGEMENT_REVIEW","COMPLETE_BILATERAL_REVIEW","EXPIRE_NONBINDING"].includes(e.kind);
 if(s.generation?.startsWith((cfg.generationVersion??cfg.version)+":")&&s.season===1&&s.day===1&&
   (voluntary||["BEGIN_MANAGEMENT_REVIEW","COMPLETE_MANAGEMENT_REVIEW","COMPLETE_BILATERAL_REVIEW","ADVANCE_DAY"].includes(e.kind)))
  need(!s.rights.some(r=>r.season===1&&r.kind==="participation"&&r.irrevocable&&!r.credited),"opening participation before discretionary activity");
 if(voluntary){
  const c=club(s,e.club);
  need((c.active||e.kind==="TERMINATE"&&e.actor==="AI")&&e.actor===c.management,"synthetic manager authority");
  need(s.day<=55,"transition closed");
 }
 if(!["SETTLE_DEADLINE","CREDIT_RIGHT","OPEN_SEASON"].includes(e.kind))
  need(!s.otherPaymentDeadlines.some(x=>x.dueAt<e.at||x.dueAt===e.at&&e.kind!=="ADVANCE_DAY"),"earliest financial cutoff");
 const auction=earliestAuction(s);
 if(!["CLOSE_AUCTION","ADVANCE_DAY","OPEN_SEASON"].includes(e.kind)&&auction)
  need(auction.deadline>e.at||["SETTLE_DEADLINE","CREDIT_RIGHT"].includes(e.kind)&&auction.deadline===e.at,"earliest auction cutoff");
 const at=()=>nextSnapshot(s,e.at);
 const mark=(x)=>{x.order=e.order;return x;};
 switch(e.kind){
 case "SET_MANAGEMENT":setManagement(s,e,fx);break;
 case "EXPIRE_NONBINDING":{
  need(e.actor==="SYSTEM"&&nonbindingDeadline(s)===e.at,"nonbinding expiry authority");
  expireNonbinding(s,e.at,fx);break;
 }
 case "COMPLETE_BILATERAL_REVIEW":{
  const buyer=active(s,e.club),seller=active(s,e.seller);
  need(e.actor==="SYSTEM"&&buyer!==seller&&buyer.management==="HUMAN"&&seller.management==="HUMAN"&&
   [1,8,15,22,29,36,43,50].includes(s.day)&&["transfer","loan","loan-option","loan-return"].includes(e.operation)&&
   e.id==="bilateral-review:"+s.season+":"+s.day+":"+buyer.id+":"+seller.id+":"+e.operation,"bilateral review authority");
  fx.bilateralReview={buyer:buyer.id,seller:seller.id,operation:e.operation};break;
 }
 case "BEGIN_MANAGEMENT_REVIEW":
 case "COMPLETE_MANAGEMENT_REVIEW":{
  const c=active(s,e.club),begin="management-review:"+s.season+":"+s.day+":"+c.id+":begin";
  const start=e.kind==="BEGIN_MANAGEMENT_REVIEW";
  need(e.actor==="SYSTEM"&&[1,8,15,22,29,36,43,50].includes(s.day)&&
   e.id===(start?begin:begin.replace(/:begin$/,":complete")),"management cycle authority");
  need(start?!Object.hasOwn(s.receipts,begin):Object.hasOwn(s.receipts,begin),"management cycle start");
  if(start&&c.management==="AI"){
   const snapshot=managementBudgetBefore(s,{...e,actor:"AI",kind:"REGISTER"});
   c.managementBudget={...snapshot.budget};
  }
  fx.managementReview={club:c.id,day:s.day,stage:start?"BEGIN":"COMPLETE"};break;
 }
 case "ACADEMY_INTRO":{
  need(prepared?.kind==="academy-introduction"&&prepared.eventId===e.id&&prepared.revision===s.revision,"canonical prepared introduction required");
  const {club:c,counters,cost}=academyTerms(s,e),q=structuredClone(prepared.player);
  need(!s.players.some(x=>x.id===q.id)&&q.owner===null&&q.sportingClub===null&&q.contract===null&&q.active,"candidate identity");
  if(e.free)counters.free=true;
  else {c.cash-=cost;fx.sinks+=cost;counters.extra++;guard(s,c.id);}
  c.academyCounters=counters;q.academy={originClub:c.id,originTier:e.tier,exclusiveUntil:C.sportIndex(s.season,s.day)+28,firstSignSeason:null,freeIntroduction:e.free};q.introduced=at();q.registered=false;q.available=true;
  s.players.push(q);break;
 }
 case "OPEN_NEGOTIATION":{
  need(prepared?.kind==="salary-requests"&&prepared.eventId===e.id&&prepared.revision===s.revision,"authoritative salary requests required");
  need(["academy","renewal","transfer","option"].includes(e.requestKind),"negotiation kind");
  if(e.requestKind==="academy")need(isFree(p)&&exclusive(s,p)&&p.academy.originClub===e.club,"academy rights");
  if(e.requestKind==="renewal")need(p.owner===e.club&&p.contract?.endSeason===s.season&&!p.loan?.option&&p.renewalSeason!==s.season,"renewal rights");
  if(e.requestKind==="option")need(e.actor==="HUMAN"&&p.loan?.receiver===e.club&&p.loan.option&&!p.loan.option.exercised&&
   p.loan.endSeason===s.season&&p.contract?.endSeason>s.season,"option negotiation authority");
  if(e.requestKind==="transfer"){const o=find(s.offers,e.offer);need(o.accepted&&o.club===e.club&&o.player===p.id&&o.negotiationEnd>e.at,"accepted offer");}
  need(!s.negotiations.some(n=>n.club===e.club&&n.player===p.id&&n.kind===e.requestKind&&n.expiresAt>e.at),"live negotiation immutable");
  const exclusiveIndex=p.academy?.exclusiveUntil;
  const exclusiveEnd=Number.isSafeInteger(exclusiveIndex)?C.instant(Math.floor((exclusiveIndex-1)/55)+1,(exclusiveIndex-1)%55+1):null;
  const expiresAt=e.requestKind==="transfer"?find(s.offers,e.offer).negotiationEnd:e.requestKind==="option"?C.instant(s.season,56):
   e.requestKind==="academy"?min(exclusiveEnd,C.instant(s.season+1,1)):C.instant(s.season+1,1);
  s.negotiations=s.negotiations.filter(n=>!(n.club===e.club&&n.player===p.id&&n.kind===e.requestKind));
  s.negotiations.push({id:e.id,club:e.club,player:p.id,kind:e.requestKind,requests:structuredClone(prepared.requests),expiresAt});break;
 }
 case "ACADEMY_SIGN":{
  need(isFree(p)&&exclusive(s,p)&&p.academy.originClub===e.club,"academy exclusivity");noConflict(s,p);
  const annual=frozenRequest(s,e.club,p.id,"academy",3),when=at(),ct=signingContract(s,e.club,annual,when,3);
  checkIndividual(s,p,e.club,when,!p.everContract);checkSlots(s,e.club,1);mark(book(s,e,p,"academy-sign",e.club,when,ct));guardIngress(s,e.club);cancelNonbinding(s,p);break;
 }
 case "RENEW":{
  owner(s,p,e.club);noConflict(s,p);need(p.contract.endSeason===s.season&&p.renewalSeason!==s.season,"renewal window");need(!p.loan?.option,"option loan renewal forbidden");
  const annual=frozenRequest(s,e.club,p.id,"renewal",e.term),when=p.loan?{season:s.season+1,day:1}:at(),ct=signingContract(s,e.club,annual,when,e.term);
  const x=mark(book(s,e,p,"renewal",e.club,when,ct));x.slot=false;if(p.loan)p.deferredRenewal=ct;p.renewalSeason=s.season;guard(s,e.club);cancelNonbinding(s,p);break;
 }
 case "TERMINATE":{
  owner(s,p,e.club);need(!p.loan,"loan termination forbidden");
  const renewal=deferredRenewalBinding(s,p);
  need(!s.pending.some(x=>x.player===p.id&&x.binding&&x!==renewal)&&
   !s.auctions.some(x=>x.player===p.id),"binding pending operation");
  const before=coverage(s,e.club),when=at();
  need(coveredAt(p,when.season)||renewal,"contract expires before termination cutoff");
  const x=mark(book(s,e,p,"termination",e.club,when,null));
  const projected=structuredClone(s),q=player(projected,p.id);
  // Preserve the wage from the current pre-cutoff day in the projection.
  if(!s.dayAccrued)projected.accrued.push({id:"projection:"+e.id,player:q.id,club:e.club,season:s.season,day:s.day,units:C.wageUnits(effectiveSalary(s,q.contract,q.owner),1)});
  applyTermination(projected,q,find(projected.pending,x.id),when);
  const after=coverage(projected,e.club);need(after.currentDeficit<=before.currentDeficit,"termination not financially beneficial");cancelNonbinding(s,p);break;
 }
 case "REGISTER":{
  need(p.active&&p.sportingClub===e.club,"registration affiliation");noConflict(s,p);
  const c=club(s,e.club),within=C.window(s.season,e.at);
  need(typeof e.registered==="boolean"&&p.registered!==e.registered,"registration change");
  if(!within){
   need(e.registered===true,"outside-window deregistration");
   const academy=p.academy?.firstSignSeason===s.season&&p.academy.originClub===e.club&&p.academy.firstExclusiveSigning===true;
   if(!academy&&!((c.retiredRegistrationVacancies??0)>0))return hold("outside-window registration requires eligible exclusive Academy or retired-player replacement");
   if(!academy)c.retiredRegistrationVacancies--;
  }
  if(e.registered){const count=s.players.filter(q=>q.sportingClub===e.club&&q.registered).length+s.pending.filter(x=>x.kind==="registration"&&x.club===e.club&&x.registered).length;
   need(count+(within?0:c.blockedRegistrationVacancies??0)<25,"usable registration cap");}
  const when=at();mark(book(s,e,p,"registration",e.club,when,null,{slot:false,registered:e.registered}));break;
 }
 case "TRANSFER_OFFER":{
  need(e.actor==="HUMAN"&&p.owner&&p.owner!==e.club&&club(s,p.owner).management==="HUMAN"&&!p.loan?.option,"human transfer authority");
  need(!s.pending.some(x=>x.player===p.id&&x.binding),"bound player");offer(e.price);
  need(e.price<=coverage(s,e.club).currentSpendable,"nonbinding price guard");
  integer(e.days,1,7);need(!s.offers.some(x=>x.club===e.club&&x.player===p.id),"one active offer");
  const end=C.addSportDays(s.season,s.day,e.days),offset=e.at-C.instant(s.season,s.day);
  s.offers.push({id:e.id,club:e.club,seller:p.owner,player:p.id,price:e.price,expiresAt:C.instant(end.season,end.day,offset),accepted:false});break;
 }
 case "OFFER_CANCEL":{
  const o=find(s.offers,e.offer);need(o.kind!=="loan"&&o.kind!=="loan-return"&&(o.club===e.club||o.seller===e.club),"nonbinding offer authority");
  s.offers=s.offers.filter(x=>x.id!==o.id);s.negotiations=s.negotiations.filter(x=>!(x.player===o.player&&x.club===o.club&&x.kind==="transfer"));break;
 }
 case "ACCEPT_PRICE":{
  const o=find(s.offers,e.offer);need(o.kind!=="loan"&&o.kind!=="loan-return"&&o.seller===e.club&&o.expiresAt>e.at&&p.id===o.player&&p.owner===o.seller,"offer authority");
  need(!o.accepted,"already accepted");o.accepted=true;const end=C.addSportDays(s.season,s.day,3);o.negotiationEnd=C.instant(end.season,end.day,e.at-C.instant(s.season,s.day));break;
 }
 case "CONFIRM_TRANSFER":{
  const o=find(s.offers,e.offer);need(o.kind!=="loan"&&o.kind!=="loan-return"&&o.club===e.club&&o.accepted&&o.negotiationEnd>e.at&&p.id===o.player&&p.owner===o.seller,"accepted offer");noConflict(s,p);
  need(!p.loan||(!p.loan.option&&p.loan.receiver!==e.club&&p.loan.endSeason===s.season),
   "protected loan or unsupported buyer");
  need(e.actor==="HUMAN"&&active(s,o.seller).management==="HUMAN","new H2H only");
  const window=transferWindow(s,p,e.club,e.at),when=window.at;checkIndividual(s,p,e.club,when);
  need(coveredAt(p,when.season),"seller contract coverage");
  const ct=signingContract(s,e.club,frozenRequest(s,e.club,p.id,"transfer",e.term),when,e.term),agent=C.agentFee(ct.annual,remainingDays(when,when.season),ct.term);
  checkSlots(s,e.club,1);const x=mark(book(s,e,p,"transfer",e.club,when,ct,{seller:o.seller,price:o.price,held:o.price+agent,academyRate:academyWindow(p,s.season),lastDay:window.lastDay}));
  need(club(s,e.club).cash>=club(s,e.club).held,"cash hold");guardIngress(s,e.club);cancelNonbinding(s,p);break;
 }
 case "AUCTION_BID":{
  need(isFree(p)&&!exclusive(s,p)&&!s.pending.some(x=>x.player===p.id),"free-agent eligibility");
  need(e.at<C.instant(s.season,35),"auction closed");
  let a=s.auctions.find(x=>x.player===p.id);
  if(!a){need(prepared?.kind==="auction-minimums"&&prepared.eventId===e.id&&prepared.revision===s.revision,"canonical frozen minimums");a={id:e.id,player:p.id,age:p.age,openedAt:e.at,deadline:C.auctionDeadline(s.season,e.at),minimums:{...prepared.requests},bids:[]};s.auctions.push(a);}
  need(e.at<a.deadline,"exclusive deadline");const minimum=a.minimums[String(e.term)];money(minimum);offer(e.annual);need(minimum>0n&&e.annual>=minimum,"bid minimum");
  need(e.actor!=="AI"||e.annual===minimum,"AI bids minimum");
  const existing=a.bids.find(b=>b.club===e.club);
  if(existing)need(e.annual*existing.minimum>existing.annual*minimum,"bid must improve score");
  const cutoff=a.deadline===C.instant(s.season,35)?a.deadline-1:a.deadline;const awardDay=epochDay(cutoff);const when=awardDay.day===55?{season:awardDay.season+1,day:1}:{season:awardDay.season,day:awardDay.day+1};
  // Award may be processed at a later day; derive from the deadline itself.
  const ct=signingContract(s,e.club,e.annual,when,e.term);
  checkIndividual(s,p,e.club,when,!p.everContract);a.bids=a.bids.filter(b=>b.club!==e.club);
  checkSlots(s,e.club,1);a.bids.push({club:e.club,annual:e.annual,offer:e.annual,minimum,term:e.term,priority:e.order,at:when,...commitment(s,p,ct,when,e.club)});guardIngress(s,e.club);break;
 }
 case "AUCTION_WITHDRAW":{
  const a=find(s.auctions,e.auction);need(e.at<a.deadline&&a.bids.some(b=>b.club===e.club),"withdrawal authority");
  a.bids=a.bids.filter(b=>b.club!==e.club);if(!a.bids.length)s.auctions=s.auctions.filter(q=>q.id!==a.id);break;
 }
 case "CLOSE_AUCTION":{
  const auction=find(s.auctions,e.auction);
  need(e.actor==="SYSTEM"&&e.at===auction.deadline&&earliestAuction(s)?.id===auction.id,"auction deadline/order");
  closeAuction(s,auction,fx,e.order);break;
 }
 case "LOAN_PROPOSAL":{
  need(e.actor==="HUMAN"&&p.owner===e.seller&&active(s,e.seller).management==="HUMAN"&&p.owner!==e.club&&!p.loan&&!s.pending.some(x=>x.player===p.id),"bilateral loan proposal");
  need(C.window(s.season,e.at),"loan window");integer(e.share,0,20);offer(e.fee);
  const option=e.option==null?null:loanOption(p,e.option,s.season);
  need(!s.offers.some(x=>x.kind==="loan"&&x.club===e.club&&x.player===p.id),"one loan proposal");
  s.offers.push({id:e.id,kind:"loan",club:e.club,seller:e.seller,player:p.id,share:e.share,fee:e.fee,option,accepted:false,season:s.season,windowEnd:s.day<=12?C.instant(s.season,13):C.instant(s.season,35)});break;
 }
 case "LOAN_ACCEPT":{
  const o=find(s.offers,e.offer);need(o.kind==="loan"&&o.seller===e.club&&e.actor==="HUMAN"&&o.player===p.id&&p.owner===e.club&&o.windowEnd>e.at,"seller consent");o.accepted=true;break;
 }
 case "LOAN_START":{
  const o=find(s.offers,e.offer);need(o.kind==="loan"&&o.accepted&&o.club===e.club&&o.seller===e.seller&&o.player===p.id&&o.windowEnd>e.at&&o.share===e.share&&o.fee===e.fee,"binding bilateral loan terms");
  owner(s,p,e.seller);need(!p.loan,"already loaned");noConflict(s,p);
  need(e.actor==="HUMAN"&&active(s,e.seller).management==="HUMAN"&&e.seller!==e.club,"new H2H loan");
  need(C.window(s.season,e.at),"loan window");integer(e.share,0,20);offer(e.fee);
  const option=o.option??null;
  if(e.option!==undefined)need(E.serialize(e.option===null?null:loanOption(p,e.option,s.season))===E.serialize(option),"immutable option terms");
  if(option)need(p.contract.endSeason>s.season,"option loan at contract expiry");
  const outgoing=s.players.filter(q=>q.loan&&q.owner===e.seller).length+s.pending.filter(x=>x.kind==="loan-start"&&x.seller===e.seller).length;
  const incoming=s.players.filter(q=>q.loan&&q.sportingClub===e.club).length+s.pending.filter(x=>x.kind==="loan-start"&&x.club===e.club).length;
  const pair=s.players.filter(q=>q.loan&&q.owner===e.seller&&q.sportingClub===e.club).length+s.pending.filter(x=>x.kind==="loan-start"&&x.seller===e.seller&&x.club===e.club).length;
  need(outgoing<5&&incoming<5&&pair<2,"loan caps");need(!p.soldBy?.some(x=>x.club===e.club&&x.season===s.season),"same-season loan reacquisition");checkSlots(s,e.club,1);
  const when=at();need(when.season===s.season,"loan effective season");
  mark(book(s,e,p,"loan-start",e.club,when,null,{seller:e.seller,share:e.share,fee:e.fee,option,held:e.fee,delta0:C.wageUnits(effectiveSalary(s,p.contract,p.owner),remainingDays(when,s.season),e.share),delta1:0n}));
  guardIngress(s,e.club);cancelNonbinding(s,p);break;
 }
 case "EXERCISE_OPTION":{
  need(e.actor==="HUMAN"&&p.loan?.receiver===e.club&&p.loan.endSeason===s.season&&
   p.loan.option&&!p.loan.option.exercised&&e.at<C.instant(s.season,56)&&p.contract?.endSeason>s.season,"option exercise authority");
  noConflict(s,p);
  const when={season:s.season+1,day:1};
  checkIndividual(s,p,e.club,when);
  const ct=signingContract(s,e.club,frozenRequest(s,e.club,p.id,"option",e.term),when,e.term);
  const price=p.loan.option.price,held=price+C.agentFee(ct.annual,55,ct.term);
  // The borrower already occupies the current physical slot; reserve the
  // post-return player only on the next-season physical projection.
  mark(book(s,e,p,"option-transfer",e.club,when,ct,{seller:p.owner,price,held,slot:false,
   academyRate:academyWindow(p,s.season),lastDay:1}));
  need(club(s,e.club).cash>=club(s,e.club).held,"option hold cash");
  guardIngress(s,e.club);
  p.loan.option={...p.loan.option,exercised:true,receipt:e.id};
  cancelNonbinding(s,p);
  break;
 }
 case "LOAN_RETURN_PROPOSAL":{
  need(p.loan&&p.owner===e.club&&!p.loan.option?.exercised,"return proposal authority");
  need(!s.offers.some(x=>x.kind==="loan-return"&&x.player===p.id),"one return proposal");
  s.offers.push({id:e.id,kind:"loan-return",club:e.club,seller:p.sportingClub,player:p.id,accepted:false,season:s.season});break;
 }
 case "LOAN_RETURN_ACCEPT":{
  const o=find(s.offers,e.offer);need(o.kind==="loan-return"&&o.seller===e.club&&o.player===p.id&&p.loan&&p.sportingClub===e.club&&o.season===s.season,"borrower consent");o.accepted=true;break;
 }
 case "LOAN_RETURN":{
  const o=find(s.offers,e.offer);
  need(o.kind==="loan-return"&&o.accepted&&o.player===p.id&&o.club===e.club&&p.loan&&p.owner===e.club&&o.seller===p.sportingClub&&o.season===s.season&&!p.loan.option?.exercised,"consensual return authority");
  need(!s.pending.some(x=>x.player===p.id&&x.binding&&!(x.kind==="renewal"&&p.deferredRenewal&&x.at.season===s.season+1))&&!s.auctions.some(a=>a.player===p.id),"player conflict");
  const when=at();need(when.season===s.season,"return transition authority");
  mark(book(s,e,p,"loan-return",e.club,when,null,{slot:true,delta0:C.wageUnits(effectiveSalary(s,p.contract,p.owner),remainingDays(when,s.season),p.loan.share),delta1:0n}));guard(s,e.club);cancelNonbinding(s,p);break;
 }
 case "CREDIT_RIGHT":{
  need(e.actor==="SYSTEM"&&!s.otherPaymentDeadlines.some(x=>x.dueAt<e.at),"credit order");
  creditRight(s,find(s.rights,e.right),fx,e.at);break;
 }
 case "SETTLE_DEADLINE":settleDeadline(s,e,fx);break;
 case "ADVANCE_DAY":{
  need(e.actor==="SYSTEM"&&s.day<=55&&e.at===C.instant(s.season,s.day+1),"daily cutoff");
  // Advance may coincide with the market cutoff. Close already-due
  // auctions in authoritative deadline order before applying the snapshot.
  for(let auction=earliestAuction(s);auction&&auction.deadline<e.at;auction=earliestAuction(s)){
   need(epochDay(auction.deadline-1).season===s.season,"auction season mismatch");
   // If a payment shares this exact cutoff, defer auction closure until
   // the payment is settled on the new snapshot below.
   if(s.otherPaymentDeadlines.some(x=>x.dueAt===auction.deadline))break;
   closeAuction(s,auction,fx,e.order);
  }
  const coverage=s.coverageByDay?.find(x=>x.day===s.day);
  need(coverage&&s.fixtures.every(f=>f.season!==s.season||f.day!==s.day||s.results.some(r=>r.fixtureId===f.id)),"scheduled fixture coverage incomplete");
  need(prepared?.kind==="daily-progression"&&prepared.eventId===e.id&&prepared.revision===s.revision,"daily canonical preparation");
  if(!coverage.complete||s.day===55){
   const recorded=s.fixtures.filter(f=>f.season===s.season&&f.day===s.day&&f.tieKey).map(f=>f.id).sort(cmp);
   need(Array.isArray(prepared.knockoutIds)&&JSON.stringify(recorded)===JSON.stringify(prepared.knockoutIds),"knockout snapshot coverage");
  }
  const eligible=s.players.filter(q=>q.active&&q.introduced&&atOrBefore(q.introduced,{season:s.season,day:s.day})).map(q=>q.id).sort(cmp);
  const actual=prepared.players.map(q=>q.id).sort(cmp);need(JSON.stringify(eligible)===JSON.stringify(actual),"complete daily coverage");
  for(const x of prepared.players){const q=player(s,x.id);need(x.beforeIdentity===q.progressionIdentity,"progression identity");for(const [a,v] of Object.entries(q.attributes))need(Number.isInteger(x.attributes[a])&&x.attributes[a]>=v&&x.attributes[a]<=99,"attribute decline/cap");q.attributes=x.attributes;q.privateProgression=x.privateProgression;}
  matureDay(s);
  s.day++;s.dayAccrued=false;
  // Incoming rights at the ordinary snapshot precede same-time debits
  // and auction awards; G56 remains governed by consolidated settlement.
  if(s.day<56)for(const right of s.rights.filter(r=>r.season===s.season&&r.irrevocable&&!r.credited&&rightTime(r)===e.at).sort((a,b)=>cmp(a.id,b.id)))creditRight(s,right,fx,e.at);
  if(s.otherPaymentDeadlines.some(x=>x.dueAt===e.at))settleDeadline(s,e,fx);
  for(let auction=earliestAuction(s);auction&&auction.deadline===e.at;auction=earliestAuction(s))closeAuction(s,auction,fx,e.order);
  expireNonbinding(s,e.at,fx);
  if(s.day===56){
   const close=prepared.knockoutClose;
   need(close?.scope===scope&&close.season===s.season&&close.resolutions.length===54&&close.cups.length===2&&typeof close.digest==="string","knockout closing seal");
   s.knockoutClose=structuredClone(close);
   break;
  }
  if(s.day===32)for(const c of s.clubs){c.blockedRegistrationVacancies=0;c.retiredRegistrationVacancies=0;}const result=applyPending(s,{season:s.season,day:s.day},fx);if(result.status==="BLOCKED")return result;
  for(const q of s.players)if(q.academy?.exclusiveUntil!==null&&q.academy?.exclusiveUntil!==undefined&&C.sportIndex(s.season,s.day)>=q.academy.exclusiveUntil)q.academy.exclusiveUntil=null;
  break;
 }
 case "RECORD_RESULT":{
  need(e.actor==="SYSTEM"&&prepared?.kind==="fixture-result"&&prepared.eventId===e.id&&prepared.revision===s.revision,"fixture source authority");
  const f=prepared.fixture,r=prepared.result;
  const scheduled=s.fixtures.find(f=>f.id===e.fixture)??prepared.scheduled;
  need(scheduled?.id===e.fixture&&scheduled.season===s.season&&scheduled.day===s.day,"fixture schedule scope");
  if(!s.fixtures.some(f=>f.id===scheduled.id)){
   const coverage=s.coverageByDay?.find(x=>x.day===s.day);
   need(scheduled.scope===scope&&scheduled.tieKey&&coverage?.markers.includes(scheduled.marker),"derived knockout fixture");
   s.fixtures.push(structuredClone(scheduled));
  }
  need(f.scope===scope&&r.official===false&&f.id===e.fixture&&r.fixtureId===f.id&&!s.results.some(x=>x.fixtureId===f.id),"fixture identity");
  if(r.kind==="played-outcome-only")return hold("ordinary Sporting A3 absent; no compliant integrated result advancement");
  need(["home-forfeit","away-forfeit","double-forfeit","bye"].includes(r.kind),"administrative outcome");
  const winner=r.winner??null,allowed=winner===null?[]:[...f.winnerXI,...f.winnerBench].map(x=>x.id).sort(cmp);
  need(JSON.stringify(allowed)===JSON.stringify(prepared.players.map(x=>x.id).sort(cmp)),"B1 exact recipient coverage");
  for(const x of prepared.players){const q=player(s,x.id);need(q.sportingClub===winner&&q.active&&q.registered&&q.available&&q.progressionIdentity===x.beforeIdentity,"B1 eligible identity");for(const [a,v] of Object.entries(q.attributes))need(Number.isInteger(x.attributes[a])&&x.attributes[a]>=v&&x.attributes[a]<=99,"B1 attribute decline");q.attributes=x.attributes;q.privateProgression=x.privateProgression;}
  s.results.push({...r,fixtureDigest:f.digest,administrative:true,individualAppearances:null,playedMinutes:null});break;
 }
 case "OPEN_SEASON":{const opened=openSeason(s,e,prepared,fx);if(opened.status==="BLOCKED")return opened;break;}
 case "SETTLE_ANNUAL":need(e.actor==="SYSTEM","system authority");settleAnnual(s,e,prepared,fx);break;
 default:return hold("unsupported integrated command "+e.kind);
 }
 return fx;
}
const budgetedManagementKinds=new Set(["ACADEMY_INTRO","ACADEMY_SIGN","RENEW","AUCTION_BID","REGISTER"]);
function managementEmergency(s,id){
 return physical(s,id)<18&&futurePhysical(s,id)<18;
}
function managementBudgetBefore(s,e){
 if(e.actor!=="AI"||!budgetedManagementKinds.has(e.kind))return null;
 const c=club(s,e.club);
 const day=1+7*Math.floor((s.day-1)/7),spendable=coverage(s,c.id).spendable;
 const active=c.managementBudget;
 const budget=active?.season===s.season&&active.day===day?active:
  {season:s.season,day,initial:spendable,committed:0n};
 return {budget,spendable,cash:c.cash,emergency:managementEmergency(s,c.id)};
}
function chargeManagementBudget(s,e,before,fx){
 if(!before)return;
 const c=club(s,e.club),after=coverage(s,c.id).spendable;
 const used=max(0n,max(before.spendable-after,before.cash-c.cash));
 const committed=before.budget.committed+used;
 const limit=before.emergency?before.budget.initial:before.budget.initial*80n/100n;
 need(used===0n||committed<=limit,"P4 cycle budget");
 c.managementBudget={...before.budget,committed};
 fx.managementBudget={club:c.id,day:before.budget.day,used,committed,limit};
}
function dispatch(state,event,prepared=null){
 verifyState(state);need(event.scope===scope&&event.seed===state.seed,"event scope");
 if(state.fixtureKind==="ledger-only"&&event.kind!=="CREDIT_RIGHT")return {status:"BLOCKED",state,reason:"ledger-only fixture cannot enter the sporting or management runtime"};
 const key=stable(event.id),prior=Object.hasOwn(state.receipts,key)?state.receipts[key]:null;
 if(prior){need(prior.fingerprint===E.serialize(event),"replay mismatch");return {status:"REPLAY",state,receipt:prior};}
 integer(event.order,1,Number.MAX_SAFE_INTEGER);need(event.order>state.lastOrder&&event.at>=state.lastAt,"receipt order");
 const d=epochDay(event.at);
 if(event.kind!=="ADVANCE_DAY"&&event.kind!=="OPEN_SEASON")
  need(d.season===state.season&&d.day===state.day,"event outside snapshot");
 const draft=structuredClone(state);draft.lastAt=event.at;draft.lastOrder=event.order;
 // Use the closed reducer, never a caller-provided function or claimed cash effect.
 const result=E.transact(state,event,work=>{
  Object.assign(work,draft);
  const review=managementBudgetBefore(work,event);
  const effect=applyCommand(work,event,prepared);if(effect.status==="BLOCKED")return effect;
  // Charge before bid reconstruction: dropping a competing reservation
  // cannot fund the same operation or refill the cycle budget.
  chargeManagementBudget(work,event,review,effect);
  effect.invalidatedBids=rebuildBids(work);verifyState(work);return effect;
 });
 return result;
}
function createAdmittedWorld(manifest){
 need(manifest.scope===scope&&manifest.version===cfg.version&&manifest.status==="SYNTHETIC_ADMISSION_ARITHMETIC_OK","manifest not admitted");
 need(manifest.clubs.length===320&&manifest.players.length===5888,"S0 population");
 const state={scope,version:cfg.version,seed:manifest.seed,generation:manifest.generation,fixtureKind:manifest.fixtureKind??null,season:1,day:1,dayAccrued:false,revision:0,lastAt:C.instant(1,1),lastOrder:0,clubs:structuredClone(manifest.clubs),players:structuredClone(manifest.players),pending:[],auctions:[],offers:[],negotiations:[],accrued:[],indemnities:[],claims:[],rights:structuredClone(manifest.rights),results:[],fixtures:structuredClone(manifest.fixtures),coverageByDay:structuredClone(manifest.coverageByDay),otherPaymentDeadlines:[],receipts:{},resultsComplete:false,rewardsComplete:false,accountingClosed:false};
 verifyState(state);
 for(const c of state.clubs){need(c.held===0n&&c.debt===0n,"initial obligations");need(physical(state,c.id)===(c.active?23:0),"S0 roster");if(c.active)guard(state,c.id);else need(c.cash===0n,"inactive cash");}
 return state;
}
root.ECOV2_WORLD=Object.freeze({verifyState,createAdmittedWorld,dispatch,coverage,obligations,publicView,availableRegistered,epochDay,nextSnapshot,physical,reservedSlots,futurePhysical,contract,academyWindow,transferWindow,academyIntroductionTerms,nonbindingDeadline,prepareOpeningRoster});
})(globalThis);
