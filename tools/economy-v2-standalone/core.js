/* ECOV2-CC-SYN-01 — isolated, draft/HOLD. No module-load work or I/O. */
(function(root){
"use strict";
const cfg=JSON.parse(root.ECOV2_CONFIG_JSON);
const freeze=x=>{if(x&&typeof x==="object"){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
freeze(cfg);
const need=(c,msg)=>{if(!c)throw new Error(msg);};
const blocked=(reason)=>freeze({status:"BLOCKED",reason});
const nat=(v,n="integer")=>{need(typeof v==="bigint"&&v>=0n,n);return v;};
const signed=v=>{need(typeof v==="bigint","expected bigint");return v;};
const i=(v,lo,hi)=>{need(Number.isSafeInteger(v)&&v>=lo&&v<=hi,"integer domain");return v;};
const id=v=>{need(typeof v==="string"&&/^[A-Za-z0-9._:-]+$/.test(v),"stable ID");return v;};
const max=(...x)=>x.reduce((a,b)=>a>b?a:b);
const min=(a,b)=>a<b?a:b;
const sum=x=>x.reduce((a,b)=>a+b,0n);
const unique=x=>need(new Set(x).size===x.length,"duplicate identity");
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const half=(n,d)=>{nat(n);need(d>0n,"denominator");return (2n*n+d)/(2n*d);};
const ceil=(n,d)=>{nat(n);need(d>0n,"denominator");return (n+d-1n)/d;};
const ratio=(n,d)=>{nat(n);need(d>0n,"denominator");return {n,d};};
const mul=(a,b)=>ratio(a.n*b.n,a.d*b.d);
function decimal(s){need(typeof s==="string"&&/^\d+(?:\.\d+)?$/.test(s),"exact decimal required");const [a,b=""]=s.split(".");return ratio(BigInt(a+b),10n**BigInt(b.length));}
function apportion(rows,den,target){
  nat(target);need(den>0n&&Array.isArray(rows),"apportion input");
  unique(rows.map(x=>id(x.id)));
  const list=rows.map(x=>{nat(x.n);i(x.rank,0,Number.MAX_SAFE_INTEGER);return {id:x.id,rank:x.rank,amount:x.n/den,rem:x.n%den};});
  const missing=target-sum(list.map(x=>x.amount));
  need(missing>=0n&&missing<=BigInt(list.filter(x=>x.rem>0n).length),"invalid remainder target");
  list.sort((a,b)=>cmp(b.rem,a.rem)||cmp(a.rank,b.rank)||cmp(a.id,b.id));
  for(let k=0;k<Number(missing);k++)list[k].amount++;
  return list.sort((a,b)=>cmp(a.id,b.id)).map(({id,amount})=>({id,amount}));
}
function weighted(pool,rows,den=null){
  nat(pool);const weights=sum(rows.map(x=>nat(x.weight)));
  if(den===null)den=weights;
  if(den===0n){need(weights===0n,"invalid zero denominator");return {alloc:rows.map(x=>({id:id(x.id),amount:0n})),unissued:pool};}
  need(den>0n&&weights<=den,"weight exceeds nominal denominator");
  const target=half(pool*weights,den);
  return {alloc:apportion(rows.map(x=>({...x,n:pool*x.weight})),den,target),unissued:pool-target};
}
function salaryBase(s){
 const t=decimal(s);need(t.n>=t.d&&t.n<=99n*t.d,"suitability domain");
 const x=max(0n,t.n-45n*t.d), d=54n*t.d, den=d**8n;
 const b=20000n*den+27000n*x*d**7n+24953000n*x**8n;
 const scale=(49n*t.d)**8n,over=max(0n,t.n-50n*t.d)**8n;
 return ratio(b*(8n*scale+over),den*9n*scale);
}
// Approved $CC scale (docs/cc-rounding.md) for salaries, offers and prizes: [below, multiple of].
// Percentages, balances, market values, budgets and Academy costs never use it.
const CC_SCALE=freeze([[25000n,250n],[50000n,500n],[100000n,1000n],[250000n,2500n],[500000n,5000n],[1000000n,10000n],
 [5000000n,50000n],[10000000n,100000n],[25000000n,250000n],[50000000n,500000n],[1000000000n,1000000n]]);
/** Half-up, with the band chosen on the unrounded ratio. Round once, at the end. */
function roundCc(v){
 const step=CC_SCALE.find(([below])=>v.n<below*v.d)?.[1]??10000000n;
 return half(v.n,v.d*step)*step;
}
const onScale=v=>roundCc(ratio(v,1n))===v;
function salaryRequest({suitability,factor,term,kind,previous,age}){
 const f=decimal(factor);need(f.n*100n>=85n*f.d&&f.n*100n<=115n*f.d,"seasonal factor");
 i(term,1,5);const base=mul(salaryBase(suitability),f);
 need(["academy","renewal","transfer","free","genesis"].includes(kind),"request kind");
 if(kind==="academy"){need(term===3,"exclusive academy term");return roundCc(mul(base,ratio(2n,3n)));}
 if(kind==="free"){i(age,16,39);need(age>18||term===3,"free agent term");}
 if(kind==="genesis")need(term<=3,"genesis term");
 let raw=mul(base,ratio([100n,105n,110n,120n,130n][term-1],100n));
 if(kind==="renewal")raw=mul(raw,ratio(9n,10n));
 const q=roundCc(raw);
 return ["renewal","transfer"].includes(kind)?max(nat(previous),q):q;
}
const wageUnits=(annual,days,share=20)=>nat(annual)*BigInt(i(days,0,55))*BigInt(i(share,0,20));
const indemnityUnits=(annual,days)=>nat(annual)*BigInt(i(days,0,55))*5n;
function consolidateWages(rows){need(rows.length>0,"empty wage group");unique(rows.map(x=>id(x.id)));const n=sum(rows.map(x=>nat(x.units)));return apportion(rows.map(x=>({id:x.id,rank:0,n:x.units})),1100n,half(n,1100n));}
const consolidateIndemnity=units=>half(nat(units),1100n);
function agentFee(annual,days,term){i(term,1,5);return ceil(wageUnits(annual,days)+annual*1100n*BigInt(term-1),22000n);}
function sellerFee(price,originalAcademyWindow){need(typeof originalAcademyWindow==="boolean","academy window evidence");return ceil(nat(price)*(originalAcademyWindow?15n:5n),100n);}
function participation(division){
 return BigInt(cfg.economy.domestic[i(division,1,2)].at(-1));
}
function openingCash(status,division,O0){
 const budget=BigInt(cfg.economy.freeBudgetByStatus[i(status,0,4)]);
 return nat(O0)-participation(division)+budget;
}
function domesticRewards(division,rows){
 const ranks=cfg.economy.domestic[i(division,1,2)],floor=participation(division);
 need(rows.length===16,"complete domestic standings");unique(rows.map(x=>id(x.id)));unique(rows.map(x=>i(x.rank,1,16)));
 for(const row of rows)nat(row.points);
 return {participation:rows.map(x=>({id:x.id,amount:floor})),placement:{alloc:rows.map(x=>({id:x.id,amount:BigInt(ranks[x.rank-1])-floor})),unissued:0n}};
}
function cupSchedule(cup){
 const key=cup==="int-1"?"sovereign":cup==="int-2"?"federation":cup;
 need(Object.hasOwn(cfg.economy.cups,key),"cup");
 return cfg.economy.cups[key];
}
function cupRewards(cup,rows){
 const {pool,match,bands}=cupSchedule(cup);
 need(rows.length<=24,"cup capacity");
 unique(rows.map(x=>id(x.id)));unique(rows.map(x=>i(x.rank,1,24)));
 // A final with two eliminated clubs pays the finalist prize to each.
 for(let j=0;j<6;j++)need(rows.filter(x=>i(x.band,0,5)<=j).length<=[1,2,4,8,12,24][j],"cup threshold capacity");
 const alloc=rows.map(x=>{
  const wins=i(x.leagueWins,0,6),draws=i(x.leagueDraws,0,6-wins);
  return {id:x.id,amount:BigInt(bands[x.band])+BigInt(match)*BigInt(wins)+BigInt(match/2)*BigInt(draws)};
 });
 const leagueAwards=rows.reduce((total,row)=>total+2*row.leagueWins+row.leagueDraws,0);
 const unissued=BigInt(pool)-sum(alloc.map(x=>x.amount));
 need(leagueAwards<=144&&unissued>=0n,"cup issuance");
 return {alloc,unissued};
}
function contractSalary(annual,hasRelegationClause,division){
 return hasRelegationClause&&division===2?half(nat(annual)*BigInt(cfg.economy.relegationSalaryPercent),100n):nat(annual);
}
function coverage({C,H,O0,O1,G0,G1,debt,prefixes}){
 [C,H,O0,O1,G0,G1,debt].forEach(v=>nat(v));need(H<=C,"unfunded hold");
 need(Array.isArray(prefixes),"explicit prefix evidence");
 let prefix=0n,currentPrefix=0n,running=0n,last=-1,phase=0;
 for(const p of prefixes){
  i(p.order,0,Number.MAX_SAFE_INTEGER);need(p.order>last,"prefix order");last=p.order;
  const offset=i(p.seasonOffset??0,0,1);need(offset>=phase,"prefix season order");phase=offset;
  running+=nat(p.obligation)-nat(p.guaranteed);
  prefix=max(prefix,running);if(phase===0)currentPrefix=max(currentPrefix,running);
 }
 const X=O0-G0,Y=O1-G1,R0=max(0n,X,currentPrefix),forecastReserve=max(R0,X+Y,prefix);
 const currentDeficit=max(0n,H+R0-C),forecastDeficit=max(0n,H+forecastReserve-C);
 const currentSpendable=debt?0n:max(0n,C-H-R0),forecastSpendable=debt?0n:max(0n,C-H-forecastReserve);
 const status=debt?"INSOLVENT":currentDeficit?"UNDERCOVERED":"COVERED";
 return {R0,R:R0,currentDeficit,deficit:currentDeficit,currentSpendable,spendable:currentSpendable,status,
  forecastReserve,forecastDeficit,forecastSpendable,forecastStatus:status==="COVERED"&&forecastDeficit?"STRESS":status};
}
function paymentPlan(cash,held,claims){
 nat(cash);nat(held);need(held<=cash,"hold");unique(claims.map(x=>id(x.id)));
 let available=cash-held,paid=[];
 const old=claims.filter(x=>x.kind==="old");const current=claims.filter(x=>x.kind==="current");
 need(old.length+current.length===claims.length,"claim class");
 const dates=[...new Set(old.map(x=>i(x.due,0,Number.MAX_SAFE_INTEGER)))].sort((a,b)=>a-b);
 for(const group of [...dates.map(d=>old.filter(x=>x.due===d)),current]){
  const owed=sum(group.map(x=>nat(x.amount))),pay=min(owed,available);
  if(owed>0n)paid.push(...weighted(pay,group.map(x=>({id:x.id,rank:0,weight:x.amount}))).alloc);
  else paid.push(...group.map(x=>({id:x.id,amount:0n})));
  available-=pay;
 }
 const by=new Map(paid.map(x=>[x.id,x.amount]));
 return {cash:held+available,paid,remaining:claims.map(x=>({...x,amount:x.amount-by.get(x.id)}))};
}
const epoch=Date.parse(cfg.epoch), DAY=86400000;
function instant(season,day,offset=0){i(season,1,Number.MAX_SAFE_INTEGER);i(day,1,56);i(offset,0,DAY-1);const t=epoch+((season-1)*56+day-1)*DAY+offset;need(Number.isSafeInteger(t)&&Number.isFinite(new Date(t).valueOf()),"time overflow");return t;}
function sportIndex(s,d){i(s,1,1000000);i(d,1,55);return (s-1)*55+d;}
function fromSportIndex(k){i(k,1,55000000);return {season:Math.floor((k-1)/55)+1,day:(k-1)%55+1};}
function addSportDays(s,d,n){i(n,0,1000000);return fromSportIndex(sportIndex(s,d)+n);}
function window(s,t){need(Number.isSafeInteger(t),"timestamp");return (t>=instant(s,1)&&t<instant(s,13))||(t>=instant(s,32)&&t<instant(s,35));}
function auctionDeadline(s,t){need(t>=instant(s,1)&&t<instant(s,35),"auction closed");return Math.min(t+DAY,instant(s,35));}
function academyExpiry(s,d){return addSportDays(s,d,28);}
function naturalUnits(budget,d){nat(budget);i(d,1,55);return budget*BigInt(d)/55n-budget*BigInt(d-1)/55n;}
function trainingDay(d){return Number.isSafeInteger(d)&&((d>=8&&d<=31)||(d>=34&&d<=54));}
function forfeit(home,away){
 i(home,0,25);i(away,0,25);
 if(home>=11&&away>=11)return blocked("P-FEED lawful-XI adapter not certified");
 if(home<11&&away<11)return {status:"SYNTHETIC",kind:"double-forfeit",score:[0,0],points:[0,0],appearance:false};
 return home>=11?{status:"SYNTHETIC",kind:"away-forfeit",score:[3,0],points:[3,0],appearance:false}:{status:"SYNTHETIC",kind:"home-forfeit",score:[0,3],points:[0,3],appearance:false};
}
function matching(players,slots=cfg.formation){
 unique(players.map(x=>id(x.id)));need(Array.isArray(slots),"slots");
 const ordered=[...players].sort((a,b)=>cmp(a.id,b.id));const assigned=new Map();
 function augment(slot,seen){for(const p of ordered){
  need(Array.isArray(p.roles)&&p.roles.every(x=>typeof x==="string"),"declared roles");
  if(seen.has(p.id)||!p.roles.includes(slots[slot]))continue;
  seen.add(p.id);const old=assigned.get(p.id);
  if(old===undefined||augment(old,seen)){assigned.set(p.id,slot);return true;}
 }return false;}
 for(let k=0;k<slots.length;k++)augment(k,new Set());
 return {count:assigned.size,assignments:[...assigned].map(([player,slot])=>({player,slot,role:slots[slot]})).sort((a,b)=>a.slot-b.slot)};
}
function F1({core,support,before,after,age,cost,minCost,useful,unmet}){
 need(core.length&&support.length,"missing scouting inputs");
 const mean=a=>a.reduce((t,v)=>t+i(v,1,99),0)/a.length;
 i(before,0,11);i(after,0,11);i(age,16,39);nat(cost);nat(minCost);need(minCost<=cost,"comparable cost");
 i(useful,0,14);i(unmet,0,14);
 // Display diagnostics only: a future exact rational comparator is required for policy decisions.
 const Q=100*((mean(core)+mean(support))/2-1)/98,N=100*Math.max(0,after-before)/Math.max(1,11-before);
 const C=minCost===0n?(cost===0n?100:0):Number(minCost*100000000n/cost)/1000000;
 const A=100*Math.max(0,Math.min(1,(40-age)/24)),V=unmet?Math.min(100,100*useful/unmet):0;
 return {Q,N,C,A,V,displayScore:(30*Q+25*N+25*C+15*A+5*V)/100,decision:blocked("F1 exact policy comparator/lifecycle not complete")};
}
function genesisAdmission(clubs){
 need(Array.isArray(clubs)&&clubs.length===320,"club manifest");unique(clubs.map(c=>id(c.id)));
 const active=clubs.filter(c=>c.active===true);need(active.length===256,"active membership");
 const inactive=clubs.filter(c=>c.active===false);need(inactive.length===64,"inactive membership");
 for(const c of inactive)need(c.C===0n&&c.rosterCount===0&&c.O0===0n&&c.O1===0n&&c.H===0n,"inactive genesis");
 need(active.every(c=>c.rosterCount===23),"roster size");
 const result=active.map(c=>{i(c.division,1,2);need(c.G0===participation(c.division)&&c.G1===participation(2),"genesis guaranteed rights");return {id:c.id,...coverage(c)};});
 return {status:result.every(x=>x.status==="COVERED")?"ADMISSION_ARITHMETIC_OK":"HOLD",rows:result,publication:blocked("canonical S0 identity/rights/manifest adapter not complete")};
}
function ledgerSnapshot(clubs){
 unique(clubs.map(c=>id(c.id)));return {cash:sum(clubs.map(c=>nat(c.cash))),debt:sum(clubs.map(c=>nat(c.debt)))};
}
function reconcileLedger({before,after,issuance,sinks,newDebt,paidDebt}){
 [before.cash,before.debt,after.cash,after.debt,issuance,sinks,newDebt,paidDebt].forEach(v=>nat(v));
 need(after.cash===before.cash+issuance-sinks,"cash conservation");
 need(after.debt===before.debt+newDebt-paidDebt,"debt conservation");return true;
}
function rootSeed(seed){need(cfg.historicalSeeds.includes(seed)||cfg.newSeeds.includes(seed),"unregistered seed");return seed;}
async function streamDigest(seed,domain,keys,index){
 rootSeed(seed);id(domain);i(index,0,Number.MAX_SAFE_INTEGER);
 need(Array.isArray(keys)&&keys.every(k=>typeof k==="string"||Number.isSafeInteger(k)),"typed stream keys");
 need(root.crypto&&root.crypto.subtle,"SHA256 unavailable; HOLD");
 const bytes=new TextEncoder().encode(JSON.stringify([cfg.streamVersion,seed,domain,...keys,index]));
 return new Uint8Array(await root.crypto.subtle.digest("SHA-256",bytes));
}
function first53(bytes){need(bytes.length===32,"digest size");let v=0n;for(let j=0;j<7;j++)v=(v<<8n)+BigInt(bytes[j]);return v>>3n;}
async function uniform(seed,domain,keys,index){return Number(first53(await streamDigest(seed,domain,keys,index)))/9007199254740992;}
async function bounded(seed,domain,keys,index,bound){
 i(bound,1,Number.MAX_SAFE_INTEGER);const b=BigInt(bound),range=1n<<53n,limit=range-range%b;
 for(let retry=0;retry<10000;retry++){const v=first53(await streamDigest(seed,domain,[...keys,"bounded",index],retry));if(v<limit)return Number(v%b);}
 throw new Error("BLOCKED: rejection limit");
}
function readiness(){return {candidate:cfg.candidate,scope:cfg.scope,gate0:"HOLD",gates:Array.from({length:7},(_,i)=>({gate:i+1,status:"NOT RUN"})),blocked:[...cfg.blocked],trace:cfg.trace};}
function runCampaign(){return blocked("candidate incomplete; A3 and canonical adapters/lifecycle unresolved; execution not authorized");}
root.ECOV2=freeze({config:cfg,decimal,half,ceil,apportion,weighted,salaryBase,roundCc,onScale,salaryRequest,wageUnits,indemnityUnits,consolidateWages,consolidateIndemnity,agentFee,sellerFee,participation,openingCash,domesticRewards,cupSchedule,cupRewards,contractSalary,coverage,paymentPlan,instant,sportIndex,fromSportIndex,addSportDays,window,auctionDeadline,academyExpiry,naturalUnits,trainingDay,forfeit,matching,F1,genesisAdmission,ledgerSnapshot,reconcileLedger,streamDigest,uniform,bounded,readiness,runCampaign});
})(globalThis);
