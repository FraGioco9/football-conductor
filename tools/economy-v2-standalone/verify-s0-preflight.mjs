import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const [seedArg,revision,output,...extra]=process.argv.slice(2);
assert.ok(['52841542','3943702941','1268400334','1100082976'].includes(seedArg));
assert.match(revision??'',/^[a-f0-9]{40}$/);assert.ok(output);assert.equal(extra.length,0);
assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),revision);
mkdirSync(dirname(output),{recursive:true});
const run=spawnSync(process.execPath,[fileURLToPath(new URL('./run-genesis-evidence.mjs',import.meta.url)),seedArg,revision,'--full-cohort'],{encoding:'utf8',maxBuffer:10*1024*1024});
if(run.stdout)writeFileSync(output,run.stdout);
if(run.stderr)process.stderr.write(run.stderr);
if(run.error)throw run.error;
assert.ok(run.status===0||run.status===2,'S0 runner did not produce an admissible structural audit');
const r=JSON.parse(readFileSync(output,'utf8'));
const {evidenceDigest,...body}=r;
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
assert.equal(createHash('sha256').update(JSON.stringify(canonical(body))).digest('hex'),evidenceDigest);
assert.equal(r.schema,'ecov2-s0-evidence-v4');
assert.equal(r.scope,'synthetic-CC-only');
assert.equal(r.revision,revision);
assert.equal(r.seed,Number(seedArg));
assert.equal(r.certification,'NOT_CERTIFIED');
assert.equal(r.preparation.stage,'ADMISSION');
assert.deepEqual(r.structuralReadback,{status:'PASS',players:5888,retained:0,newPlayers:5888});
assert.equal(r.cohort.observations,5888);
assert.equal(r.cohort.maximumAge16GeneratorTarget,85);
assert.equal(r.cohort.strata.reduce((n,x)=>n+x.count,0),5888);
for(const d of [r.manifestDigest,r.cohort.digest,r.cohort.assignmentDigest,evidenceDigest])assert.match(d,/^[a-f0-9]{64}$/);
const money=x=>{assert.match(x?.$cc??'',/^(0|[1-9][0-9]*)$/);return BigInt(x.$cc);};
const max=(...xs)=>xs.reduce((a,b)=>a>b?a:b);
// Independent frozen C1 oracle. These digests bind every club's salary
// obligations/term buckets and the original empirical cohorts. Obligations and
// opening cash follow the owner-approved salary rounding bands (250/500/1,000/
// 10,000 CC); the values frozen under the previous bands are in Git history.
const historical={
  52841542:['23e12ab08f9c09aa61836895feae5bc6e9e858fa2859b62341f052a6f5edb7e4','4bae6d669420994343d512a1f68abd4f087b712cb8a422716bf6aa575f0abdda','26c8ede2d1384f5db3c03a0b5bffde9ee21190069c1b14f55721359d8f236753',4863459250n],
  3943702941:['1dc657ab35846c1bf0429a7815f0d8221cbc5521429bb4db4871785e0c8d66f4','22c0d43761aeafc62aa906ec15723438d94fdf744ba54a05455bd2cd6505cb78','c7334c0bb8eebc2d82af10747ece05da22cd9572196e7fae84abe171dee90c96',4871700500n],
  1268400334:['786cfdee43d590dc2b6a3641f19530f2977e08c36a01339594f2ed8711e4d8c6','f80417738ea4f79b60c024bb713ec55551ecf66f7dc27e5d1d1b25e377317cbd','14e7b8e7739fe46750c09c069234ed2999395f07d23708cae5961781f7c792a3',4857152500n],
  1100082976:['7d2bb1d2b8f8bb547ea6a1ef34e60198b3277587c25eff0a8e1912f04a76d224','8f45df0511e7ae7620f16962627f0441939d4880d78d9a4d37d50413bfb32816','124e9b9bd434e1e1d67dc6ec96b94c262a41f3214e41ff7ca7e3dece29fc3af7',4896024500n],
}[r.seed];
const budgets=[30000000n,16000000n,10000000n,8000000n,1500000n],counts=[16,32,64,96,48];
const rows=r.finance.rows;
assert.equal(r.finance.activeClubs,256);
assert.equal(rows.length,256);
assert.equal(new Set(rows.map(x=>x.id)).size,256);
assert.deepEqual(budgets.map((_,i)=>rows.filter(x=>x.clubStatus===i).length),counts);
assert.equal(r.cohort.digest,historical[1]);
assert.equal(r.cohort.assignmentDigest,historical[2]);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const obligationRows=[...rows].sort((a,b)=>cmp(a.id,b.id)).map(x=>[x.id,x.clubStatus,x.division,x.O0.$cc,x.O1.$cc,x.obligationsByExpiry.map(y=>y.annual.$cc)]);
const obligationDigest=createHash('sha256').update(JSON.stringify(obligationRows)).digest('hex');
assert.equal(obligationDigest,historical[0],'opening players and ordinary salary obligations must not be retuned');
const deficits=[],forecastClubs=[];let total=0n,forecastTotal=0n,cash=0n,wages=0n,free=0n,participation=0n;
for(const nation of ['IT','ENG','ES','DE','FR','PT','NL','BR'])for(const division of [1,2])
  assert.equal(rows.filter(x=>x.id.startsWith(nation+'-')&&x.division===division).length,16);
for(const x of rows){
  assert.equal(x.rosterCount,23);assert.equal(x.active,true);
  assert.equal(money(x.H),0n);assert.equal(money(x.debt),0n);
  assert.deepEqual(x.prefixes,[]);
  const g0=x.division===1?9000000n:1250000n,g1=1250000n;
  assert.equal(money(x.G0),g0);assert.equal(money(x.G1),g1);
  assert.deepEqual(x.obligationsByExpiry.map(y=>y.endSeason),[1,2,3]);
  const [a,b,c]=x.obligationsByExpiry.map(y=>money(y.annual)),O0=a+b+c,O1=b+c;
  assert.equal(money(x.O0),O0);assert.equal(money(x.O1),O1);
  const grant=O0-g0+budgets[x.clubStatus];
  assert.ok(grant>=0n,x.id);assert.equal(money(x.C),grant,x.id);
  const afterS1=grant+g0-O0,afterS2=afterS1+g1-O1;
  const currentDeficit=max(0n,-afterS1),forecast=max(0n,-afterS1,-afterS2);
  assert.equal(afterS1,budgets[x.clubStatus],x.id);
  assert.equal(money(x.openingSpendable),afterS1,x.id);
  assert.equal(money(x.R0),max(0n,O0-g0),x.id);assert.equal(money(x.R),money(x.R0),x.id);
  assert.equal(money(x.currentDeficit),currentDeficit,x.id);assert.equal(money(x.deficit),currentDeficit,x.id);
  const available=max(0n,afterS1<grant?afterS1:grant);
  assert.equal(money(x.currentSpendable),available,x.id);assert.equal(money(x.spendable),available,x.id);
  assert.equal(money(x.forecastReserve),max(0n,O0-g0,O0+O1-g0-g1),x.id);
  assert.equal(money(x.forecastDeficit),forecast,x.id);
  assert.equal(money(x.forecastSpendable),max(0n,grant-money(x.forecastReserve)),x.id);
  assert.equal(x.status,currentDeficit?'UNDERCOVERED':'COVERED',x.id);
  assert.equal(x.forecastStatus,currentDeficit?'UNDERCOVERED':forecast?'STRESS':'COVERED',x.id);
  if(currentDeficit){deficits.push(x.id);total+=currentDeficit;}
  if(forecast){forecastClubs.push(x.id);forecastTotal+=forecast;}
  cash+=grant;wages+=O0;free+=afterS1;participation+=g0;
}
assert.equal(cash,historical[3]);assert.equal(free,2472000000n);
assert.equal(participation,1312000000n);assert.equal(cash+participation,wages+free);
assert.equal(r.finance.coveredClubs,256);assert.deepEqual(deficits,[]);
assert.deepEqual(r.finance.deficitClubs,[]);assert.equal(money(r.finance.sumDeficit),0n);
assert.deepEqual(r.finance.forecastStressClubs,forecastClubs);assert.equal(money(r.finance.sumForecastDeficit),forecastTotal);
assert.equal(r.finance.status,'ADMISSION_ARITHMETIC_OK');assert.equal(r.preparation.status,'SYNTHETIC_ADMISSION_ARITHMETIC_OK');
assert.equal(run.status,0);
// Independently reconcile the read-only quality report with the certified
// roster counts, statuses, age quotas, per-club sums and bounds.
const q=r.quality,scale=1000000,bands=[[16,20],[21,25],[26,30],[31,35],[36,39]];
assert.equal(q.status,'AVAILABLE');assert.equal(q.scale,scale);
assert.equal(q.metric,'actual-primary-role-suitability-70-30-gk');
assert.deepEqual(q.ageBands,bands);assert.equal(q.byClub.length,256);
assert.equal(new Set(q.byClub.map(x=>x.club)).size,256);
const financeByClub=new Map(rows.map(x=>[x.id,x]));
const sum=(list,key)=>list.reduce((n,x)=>n+x[key],0);
const measures=['players','suitabilitySumMicros','ageSum'];
function checkBase(x,loAge,hiAge){
 for(const k of measures)assert.ok(Number.isSafeInteger(x[k])&&x[k]>=0,k);
 if(!x.players){assert.equal(x.suitabilitySumMicros,0);assert.equal(x.ageSum,0);assert.equal(x.minMicros,null);assert.equal(x.maxMicros,null);return;}
 assert.ok(Number.isSafeInteger(x.minMicros)&&Number.isSafeInteger(x.maxMicros)&&x.minMicros>=scale&&x.maxMicros<=99*scale&&x.minMicros<=x.maxMicros);
 assert.ok(x.suitabilitySumMicros>=x.players*x.minMicros&&x.suitabilitySumMicros<=x.players*x.maxMicros);
 assert.ok(x.ageSum>=loAge*x.players&&x.ageSum<=hiAge*x.players);
}
function reconcile(x,parts){
 for(const k of measures)assert.equal(x[k],sum(parts,k),k);
 const nonempty=parts.filter(p=>p.players);
 assert.equal(x.minMicros,nonempty.length?Math.min(...nonempty.map(p=>p.minMicros)):null);
 assert.equal(x.maxMicros,nonempty.length?Math.max(...nonempty.map(p=>p.maxMicros)):null);
}
function checkRow(x){
 checkBase(x,16,39);assert.equal(x.ageBands.length,5);
 for(const [i,b] of x.ageBands.entries()){
  assert.deepEqual([b.from,b.to],bands[i]);checkBase(b,b.from,b.to);
 }
 reconcile(x,x.ageBands);
 assert.equal(x.top11Players,x.clubs*11);
 assert.ok(Number.isSafeInteger(x.top11SumMicros)&&x.top11SumMicros>=x.top11Players*x.minMicros&&x.top11SumMicros<=x.top11Players*x.maxMicros);
 assert.ok(x.top11SumMicros*x.players>=x.suitabilitySumMicros*x.top11Players);
 assert.ok(x.suitabilitySumMicros-x.top11SumMicros>=(x.players-x.top11Players)*x.minMicros);
}
for(const x of q.byClub){
 const f=financeByClub.get(x.club);assert.ok(f);assert.equal(x.status,f.clubStatus);
 assert.equal(x.players,23);assert.equal(x.clubs,1);checkRow(x);
}
function checkGroup(group,parts,clubs){
 assert.equal(group.clubs,clubs);assert.equal(group.players,clubs*23);checkRow(group);
 reconcile(group,parts);
 assert.equal(group.top11Players,sum(parts,'top11Players'));assert.equal(group.top11SumMicros,sum(parts,'top11SumMicros'));
 group.ageBands.forEach((b,i)=>reconcile(b,parts.map(p=>p.ageBands[i])));
}
assert.equal(q.byStatus.length,5);
for(const [i,x] of q.byStatus.entries()){
 assert.equal(x.status,i);checkGroup(x,q.byClub.filter(c=>c.status===i),counts[i]);
}
checkGroup(q.total,q.byStatus,256);
assert.equal(q.total.players,5888);
const originalAgeCounts=[236,236,236,235,235,448,448,447,447,447,354,353,353,353,353,151,151,147,140,51,39,21,6,1];
assert.equal(q.total.ageSum,originalAgeCounts.reduce((n,v,i)=>n+v*(16+i),0));
assert.deepEqual(q.total.ageBands.map(b=>b.players),bands.map(([lo,hi])=>sum(originalAgeCounts.slice(lo-16,hi-15).map(players=>({players})),'players')));
const compact=q.byStatus.map(x=>({status:x.status,clubs:x.clubs,players:x.players,suitabilitySumMicros:x.suitabilitySumMicros,top11Players:x.top11Players,top11SumMicros:x.top11SumMicros,minMicros:x.minMicros,maxMicros:x.maxMicros,ageSum:x.ageSum,ageBands:x.ageBands}));
console.log('ECOV2_S0_ROSTER_QUALITY '+JSON.stringify({revision:r.revision,seed:r.seed,scale,byStatus:compact,total:q.total,evidenceDigest}));

console.log('ECOV2_S0_PREFLIGHT '+JSON.stringify({revision:r.revision,tree:execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8'}).trim(),seed:r.seed,structural:'PASS',players:5888,clubs:256,finance:r.finance.status,covered:r.finance.coveredClubs,currentDeficits:deficits.length,stressOnly:forecastClubs.length,sumDeficit:total.toString(),sumForecastDeficit:forecastTotal.toString(),openingCash:cash.toString(),freeBudget:free.toString(),obligationDigest,evidenceDigest,manifestDigest:r.manifestDigest,certification:r.certification}));
