/* Additional standalone contracts. No execution on import. */
(function(root){
"use strict";
const C=root.ECOV2,cfg=C.config;
const need=(v,m)=>{if(!v)throw Error(m);},cmp=(a,b)=>a<b?-1:a>b?1:0;
const stable=x=>{need(typeof x==="string"&&x.length>0,"identity");return x;};
const integer=(x,a,b)=>{need(Number.isSafeInteger(x)&&x>=a&&x<=b,"integer domain");return x;};
const money=x=>{need(typeof x==="bigint"&&x>=0n,"money");return x;};
const sum=a=>a.reduce((x,y)=>x+y,0n);
const unique=a=>need(new Set(a).size===a.length,"duplicate");
const blocked=reason=>({status:"BLOCKED",reason});
const ratio=(n,d=1n)=>{need(d>0n,"denominator");return {n,d};};
const add=(a,b)=>ratio(a.n*b.d+b.n*a.d,a.d*b.d);
const mul=(a,b)=>ratio(a.n*b.n,a.d*b.d);
const compare=(a,b)=>cmp(a.n*b.d,b.n*a.d);
const max=(a,b)=>a>b?a:b,min=(a,b)=>a<b?a:b;
function exactF1({core,support,before,after,age,cost,minCost,useful,unmet}){
 need(core.length&&support.length,"required public attribute groups");
 const avg=a=>ratio(BigInt(a.reduce((s,v)=>s+integer(v,1,99),0)),BigInt(a.length));
 const means=mul(add(avg(core),avg(support)),ratio(1n,2n));
 const Q=mul(add(means,ratio(-1n)),ratio(100n,98n));
 integer(before,0,11);integer(after,0,11);integer(age,16,40);
 money(cost);money(minCost);need(minCost<=cost,"same-context cost");
 const N=ratio(100n*BigInt(Math.max(0,after-before)),BigInt(Math.max(1,11-before)));
 const Cc=minCost===0n?ratio(cost===0n?100n:0n):ratio(100n*minCost,cost);
 const A=ratio(100n*BigInt(Math.max(0,Math.min(24,40-age))),24n);
 integer(useful,0,14);integer(unmet,0,14);
 const V=unmet?ratio(100n*BigInt(Math.min(useful,unmet)),BigInt(unmet)):ratio(0n);
 const parts=[Q,N,Cc,A,V];
 return {parts,score:parts.reduce((s,x,j)=>add(s,mul(x,ratio(BigInt(cfg.F1.weights[j]),100n))),ratio(0n))};
}
function selectF1(rows){
 unique(rows.map(x=>stable(x.id)));
 const legal=rows.filter(x=>x.guard===true&&x.usefulGain===true);
 for(const x of legal){integer(x.urgency,0,Number.MAX_SAFE_INTEGER);money(x.coverageUse);}
 legal.sort((a,b)=>cmp(b.urgency,a.urgency)||-compare(a.score,b.score)||cmp(a.coverageUse,b.coverageUse)||cmp(a.id,b.id));
 return legal[0]??null;
}
// Explicit immutable slot schedule. Random ordering is keyed, never shared RNG.
async function keyedOrder(seed,domain,rows,key,context=[]){
 unique(rows.map(key));const v=await Promise.all(rows.map(async x=>({x,k:key(x),hash:Array.from(await C.streamDigest(seed,domain,[...context,key(x)],0),b=>b.toString(16).padStart(2,"0")).join("")})));
 return v.sort((a,b)=>cmp(a.hash,b.hash)||cmp(a.k,b.k)).map(x=>x.x);
}
const ageBand=a=>a<=18?0:a<=20?1:a<=25?2:a<=30?3:a<=34?4:5;
async function planSlots(seed,clubs){
 need(clubs.length===320,"320 clubs");unique(clubs.map(c=>stable(c.id)));
 const active=clubs.filter(c=>c.active===true);need(active.length===256&&clubs.filter(c=>c.active===false).length===64,"membership");
 const statusCounts=cfg.economy.activeStatusCounts;
 for(let j=0;j<5;j++)need(active.filter(c=>c.status===j).length===statusCounts[j],"status count");
 const slots=[];for(const c of [...active].sort((a,b)=>cmp(a.id,b.id))){
  integer(c.division,1,2);integer(c.status,0,4);let seq=0;
  for(const [role,n] of Object.entries(cfg.population.roles))for(let k=0;k<n;k++)slots.push({id:c.id+"/"+String(++seq).padStart(3,"0"),club:c.id,status:c.status,division:c.division,role});
 }
 need(slots.length===5888,"slot count");
 const ages=cfg.population.ageCounts.flatMap((n,j)=>Array.from({length:n},()=>16+j));
 need(ages.length===slots.length,"age quota");
 // Allocate exact global age counts across stable status/role strata; then
 // assign within each stratum by its own independent keyed ordering.
 const remaining=[...cfg.population.ageCounts];
 const strata=[...new Set(slots.map(s=>s.status+":"+s.role))].sort(cmp);
 for(const stratum of strata){
  const group=await keyedOrder(seed,"genesis-age",slots.filter(s=>s.status+":"+s.role===stratum),s=>s.id,[stratum]);
  const quotas=C.weighted(BigInt(group.length),remaining.map((n,j)=>({id:String(j).padStart(2,"0"),rank:j,weight:BigInt(n)}))).alloc;
  const assigned=[];
  for(const q of quotas){const j=Number(q.id),n=Number(q.amount);need(n<=remaining[j],"remaining age capacity");remaining[j]-=n;for(let k=0;k<n;k++)assigned.push(16+j);}
  need(assigned.length===group.length,"stratum age quota");group.forEach((s,j)=>s.age=assigned[j]);
 }
 need(remaining.every(n=>n===0),"unassigned ages");
 for(let st=0;st<5;st++){
  const group=await keyedOrder(seed,"genesis-tier",slots.filter(s=>s.status===st),s=>s.id,[st]);
  const tiers=cfg.population.tierCounts[st].flatMap((n,j)=>Array.from({length:n},()=>j+1));
  need(tiers.length===group.length,"tier quota");group.forEach((s,j)=>s.tier=tiers[j]);
 }
 for(let band=0;band<6;band++){
  const group=await keyedOrder(seed,"genesis-term",slots.filter(s=>ageBand(s.age)===band),s=>s.id,[band]);
  const q=C.weighted(BigInt(group.length),cfg.population.termWeights[band].map((w,j)=>({id:String(j+1),rank:j+1,weight:BigInt(w)}))).alloc;
  const terms=q.flatMap(x=>Array.from({length:Number(x.amount)},()=>Number(x.id)));
  need(terms.length===group.length,"term quota");group.forEach((s,j)=>s.term=terms[j]);
 }
 return {status:"PLANNED_NOT_ADMITTED",slots:slots.sort((a,b)=>cmp(a.id,b.id)),warning:"status/role age balance and retained compatibility require independent certification"};
}
function retainedFirst(slots,retained,compatibility,requiredSlots=new Set()){
 unique(slots.map(x=>stable(x.id)));unique(retained.map(x=>stable(x.id)));
 need(typeof compatibility==="function","explicit frozen compatibility authority");
 for(const p of retained){
  need(p.scope==="synthetic-CC-only"&&p.active===true&&p.owner===null&&p.contract===null&&p.boundHistory===false&&p.verified===true,"retained rights HOLD");
  need(p.identityDigest&&p.provenanceDigest&&p.portraitRef&&p.attributes&&Object.keys(p.attributes).length===20,"retained provenance");
 }
 const ordered=[...slots].sort((a,b)=>cmp(a.id,b.id));
 const players=[...retained].sort((a,b)=>cmp(a.id,b.id));
 const fits=(p,s)=>s.age===p.age&&s.role===p.primaryRole&&compatibility(p,s)===true;

 // First occupy as many slots requiring a retained player as compatibility allows.
 const reservedByPlayer=new Map();
 function reserve(s,seen){
  for(const p of players){
   if(seen.has(p.id)||!fits(p,s))continue;
   seen.add(p.id);
   const other=reservedByPlayer.get(p.id);
   if(!other||reserve(other,seen)){
    reservedByPlayer.set(p.id,s);
    return true;
   }
  }
  return false;
 }
 for(const s of ordered)if(requiredSlots.has(s.id))reserve(s,new Set());

 const owner=new Map();
 for(const p of players){
  const reserved=reservedByPlayer.get(p.id);
  if(reserved)owner.set(reserved.id,p);
 }
 // Complete the retained assignment. Augmenting can change a slot's player,
 // but it never empties an occupied slot.
 function augment(p,seen){
  for(const s of ordered){
   if(seen.has(s.id)||!fits(p,s))continue;
   seen.add(s.id);
   const other=owner.get(s.id);
   if(!other||augment(other,seen)){
    owner.set(s.id,p);
    return true;
   }
  }
  return false;
 }
 for(const p of players){
  if(!reservedByPlayer.has(p.id)&&!augment(p,new Set()))return blocked("retained unmatched: "+p.id);
 }
 return {status:"MATCHED_NOT_ADMITTED",slots:ordered.map(s=>owner.has(s.id)?{...s,source:"retained",player:owner.get(s.id),originTier:owner.get(s.id).originTier??null}:{...s,source:"new"})};
}
// Outcome-only, pinned arithmetic from temporary-lineup-v1, with distinct synthetic domain draws.
// Caller must supply the sealed XI and private sporting-strength inputs, never a manager selector.
function poisson(lambda,u,cap){let mass=Math.exp(-lambda),total=mass;for(let g=0;g<cap;g++){if(u<total)return g;mass*=lambda/(g+1);total+=mass;}return cap;}
async function outcomeOnly(seed,fixture){
 need(fixture.scope==="synthetic-CC-only"&&fixture.sealVerified===true&&fixture.home!==fixture.away,"frozen fixture");
 const {homeXI,awayXI}=fixture;need(Array.isArray(homeXI)&&Array.isArray(awayXI),"XI required");
 integer(fixture.homeEligible,0,25);integer(fixture.awayEligible,0,25);
 const f=C.forfeit(fixture.homeEligible,fixture.awayEligible);
 if(f.status!=="BLOCKED"){
  const double=f.kind==="double-forfeit",knockout=fixture.mode!=="regulation";
  const winner=double?null:f.kind==="away-forfeit"?fixture.home:fixture.away;
  let score=f.score;
  if(!double&&fixture.mode==="second-leg"){
   const priorHome=integer(fixture.firstLegAwayGoals,0,100),priorAway=integer(fixture.firstLegHomeGoals,0,100);
   score=winner===fixture.home?[Math.max(3,priorAway-priorHome+1),0]:[0,Math.max(3,priorHome-priorAway+1)];
  }
  return {...f,score,winner,advance:knockout&&!double&&fixture.mode!=="first-leg"?winner:null,doubleElimination:knockout&&double,scope:fixture.scope,fixtureId:fixture.id,official:false};
 }
 need(homeXI.length===11&&awayXI.length===11,"lawful XI");
 unique([...homeXI,...awayXI].map(x=>stable(x.id)));
 for(const p of [...homeXI,...awayXI])need(p.registered===true&&p.available===true&&p.affiliationVerified===true&&Number.isFinite(p.strength)&&p.strength>=1&&p.strength<=99,"lawful frozen player");
 need(["regulation","first-leg","single-knockout","second-leg"].includes(fixture.mode),"fixture context");
 const delta=(homeXI.reduce((s,p)=>s+p.strength,0)-awayXI.reduce((s,p)=>s+p.strength,0))/11;
 const clamp=x=>Math.max(.4,Math.min(2.8,x));
 const h=clamp((fixture.neutral===true?1.25:1.40)+delta/30),a=clamp((fixture.neutral===true?1.25:1.10)-delta/30);
 const draw=purpose=>C.uniform(seed,"sport-outcome",[stable(fixture.id),stable(fixture.sealDigest),purpose],0);
 let hg=poisson(h,await draw("home-regulation"),6),ag=poisson(a,await draw("away-regulation"),6);
 const regulation=[hg,ag];let et=null,penalties=null;
 const diff=()=>hg-ag+(fixture.mode==="second-leg"?integer(fixture.firstLegAwayGoals,0,100)-integer(fixture.firstLegHomeGoals,0,100):0);
 if((fixture.mode==="single-knockout"||fixture.mode==="second-leg")&&diff()===0){
  et=[poisson(h/3,await draw("home-extra-time"),2),poisson(a/3,await draw("away-extra-time"),2)];hg+=et[0];ag+=et[1];
  if(diff()===0){const n=3+Math.floor(await draw("penalties-size")*4);penalties=await draw("penalties-winner")<.5?[n,n-1]:[n-1,n];}
 }
 const result=penalties?penalties[0]-penalties[1]:diff();
 return {scope:fixture.scope,fixtureId:fixture.id,kind:"played-outcome-only",regulation,extraTime:et,penalties,score:[hg,ag],winner:result===0?null:result>0?fixture.home:fixture.away,ordinarySporting:blocked("A3 deferred"),official:false};
}
// Pure optimistic transaction shell. No commands or external writes on import.
function canonical(x){if(typeof x==="bigint")return {"$cc":x.toString()};if(Array.isArray(x))return x.map(canonical);if(x&&typeof x==="object")return Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));return x;}
function serialize(x){return JSON.stringify(canonical(x));}
function validateState(s){
 need(s.scope==="synthetic-CC-only"&&Number.isSafeInteger(s.revision)&&s.revision>=0,"state authority");unique(s.clubs.map(c=>stable(c.id)));unique(s.players.map(p=>stable(p.id)));
 for(const c of s.clubs){money(c.cash);money(c.held);money(c.debt);need(c.held<=c.cash,"protected hold");}
 for(const p of s.players){need(p.owner===null||s.clubs.some(c=>c.id===p.owner),"owner");need(p.sportingClub===null||s.clubs.some(c=>c.id===p.sportingClub),"affiliation");need(!p.registered||p.sportingClub!==null,"registration");}
 return true;
}
function transact(state,event,reducer){
 validateState(state);need(event.scope===state.scope&&typeof reducer==="function","scope");
 const key=stable(event.id),fingerprint=serialize(event),prior=state.receipts&&Object.hasOwn(state.receipts,key)?state.receipts[key]:null;
 if(prior){need(prior.fingerprint===fingerprint,"replay mismatch");return {status:"REPLAY",state,receipt:prior};}
 need(event.expectedRevision===state.revision,"stale revision");
 const draft=structuredClone(state);const effect=reducer(draft,event);
 if(effect?.status==="BLOCKED")return {status:"BLOCKED",state,reason:effect.reason};
 validateState(draft);need(draft.revision===state.revision,"reducer revision mutation");
 const before=C.ledgerSnapshot(state.clubs),after=C.ledgerSnapshot(draft.clubs);
 C.reconcileLedger({before,after,issuance:effect.issuance,sinks:effect.sinks,newDebt:effect.newDebt,paidDebt:effect.paidDebt});
 draft.revision++;const receipt={id:key,fingerprint,revision:draft.revision,effect:canonical(effect)};draft.receipts={...draft.receipts,[key]:receipt};
 return {status:"APPLIED",state:draft,receipt};
}
function auctionOrder(bids){
 unique(bids.map(b=>stable(b.club)));for(const b of bids){money(b.offer);money(b.minimum);need(b.minimum>0n&&b.offer>=b.minimum,"minimum");integer(b.priority,0,Number.MAX_SAFE_INTEGER);}
 return [...bids].sort((a,b)=>cmp(b.offer*a.minimum,a.offer*b.minimum)||cmp(a.priority,b.priority)||cmp(a.club,b.club));
}
function rosterFacts(state,club){
 const physical=state.players.filter(p=>p.active===true&&p.sportingClub===club);
 const registered=state.players.filter(p=>p.sportingClub===club&&p.registered);
 const eligible=registered.filter(p=>p.active===true&&p.available===true);
 return {physical:physical.length,registered:registered.length,eligible:eligible.length};
}
root.ECOV2_EXT=Object.freeze({exactF1,compare,selectF1,keyedOrder,planSlots,retainedFirst,outcomeOnly,canonical,serialize,validateState,transact,auctionOrder,rosterFacts});
})(globalThis);
