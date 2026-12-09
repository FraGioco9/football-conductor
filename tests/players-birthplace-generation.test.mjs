import test from 'node:test';
test("Population weights and all club buckets",async()=>{
 const {default:assert}=await import('node:assert/strict');
 const {BIRTHPLACE_CATALOG:catalog,resolveClubGeography}=await import('../backend/src/player-birthplace-catalog.mjs');
 const {selectBirthplace}=await import('../backend/src/player-birthplace-selection.mjs');
 let state=271828;
 const rng=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 let draws=0,exact=0;
 for(const bank of catalog){
   const total=bank.cities.reduce((s,c)=>s+c.population**.75,0);
   let start=0;
   for(const c of bank.cities){
     const weight=c.population**.75;
     const r=selectBirthplace({primary:'ITA',country:bank.code,catalog,rng:()=> (start+weight/2)/total});
     assert.equal(r.id,c.id);
     start+=weight;exact++;
   }
 }
 for(const nation of ['BR','DE','ENG','ES','FR','IT','NL','PT'])for(let id=1;id<=40;id++){
   const club=resolveClubGeography(nation,id);
   const bank=catalog.find(b=>b.code===club.country);
   const weights=[20,40,35];
   const bucket=c=>c.id===club.id?0:c.region_id===club.region_id?1:2;
   const active=weights.map((w,i)=>bank.cities.some(c=>bucket(c)===i)?w:0);
   const total=active.reduce((a,b)=>a+b,0),counts=[0,0,0],n=2000;
   for(let i=0;i<n;i++){
     const c=selectBirthplace({primary:club.sportingCountry,country:club.country,club,catalog,rng});
     counts[bucket(c)]++;draws++;
   }
   for(let i=0;i<3;i++){
     const p=active[i]/total;
     assert(Math.abs(counts[i]/n-p)<=Math.max(.005,6*Math.sqrt(p*(1-p)/n)),JSON.stringify({nation,id,counts,active}));
   }
 }
 console.log('Exact population intervals PASS',exact,'Club bucket simulations PASS',draws);
});
test("Country probabilities and empty buckets",async()=>{
 const {default:assert}=await import('node:assert/strict');
 const {BIRTHPLACE_CATALOG:catalog,resolveClubGeography}=await import('../backend/src/player-birthplace-catalog.mjs');
 const {selectBirthplace}=await import('../backend/src/player-birthplace-selection.mjs');
 const it=resolveClubGeography('IT',1),mc=resolveClubGeography('FR',6);
 let state=98765;
 const rng=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 for(const [primary,secondary,club,expected] of [
   ['ITA',null,null,{ITA:95,other:5}],
   ['ITA','GER',null,{ITA:70,GER:25,other:5}],
   ['GER',null,it,{GER:80,ITA:15,other:5}],
   ['ITA','GER',it,{ITA:70,GER:25,other:5}],
   ['GER','ITA',it,{GER:70,ITA:25,other:5}],
   ['GER','FRA',it,{GER:60,FRA:20,ITA:15,other:5}],
   ['FRA',null,mc,{FRA:80,MCO:15,other:5}]
 ]){
   const counts={};
   for(let i=0;i<100000;i++){
     const r=selectBirthplace({primary,secondary,club,catalog,rng});
     const key=Object.hasOwn(expected,r.country)?r.country:'other';
     counts[key]=(counts[key]||0)+1;
     if(r.country==='MCO')assert.equal(club?.country,'MCO');
     if(r.country==='MCO')assert.equal(r.id,mc.id);
   }
   for(const [k,p] of Object.entries(expected))assert(Math.abs((counts[k]||0)/1000-p)<.8);
   console.log(primary,secondary,club?.country,JSON.stringify(counts));
 }
 const eligible=catalog.filter(b=>!['ITA','GER','FRA','MCO'].includes(b.code));
 for(let i=0;i<eligible.length;i++){
   const draws=[.99,(i+.5)/eligible.length,.5];
   const r=selectBirthplace({primary:'GER',secondary:'FRA',club:it,catalog,rng:()=>draws.shift()??.5});
   assert.equal(r.country,eligible[i].code);
 }
 console.log('Uniform alternative countries PASS',eligible.length);
 const bank=catalog.find(b=>b.code==='ITA');
 const local=bank.cities.find(c=>c.id===it.id),remote=bank.cities.find(c=>c.region_id!==it.region_id);
 const reduced=[{...bank,cities:[local,remote]}];
 let same=0;
 for(let i=0;i<100000;i++)same+=selectBirthplace({primary:'ITA',club:it,country:'ITA',catalog:reduced,rng}).id===it.id;
 assert(Math.abs(same/100000-20/55)<.008);
 console.log('Empty bucket normalization PASS',same);
});
test("Deterministic replay and overrides",async()=>{
 const {default:assert}=await import('node:assert/strict');
 const {generateTrialWithCatalog,COUNTRIES}=await import('../backend/src/players-generator-core.mjs');
 const {BIRTHPLACE_CATALOG:catalog,resolveClubGeography}=await import('../backend/src/player-birthplace-catalog.mjs');
 const {selectBirthplace}=await import('../backend/src/player-birthplace-selection.mjs');
 const pools={given:new Map(COUNTRIES.map(c=>[c.code,{total:1,cumulative:[1],values:['Test']} ])),surnames:new Map(COUNTRIES.map(c=>[c.code,['Name']])),surnameSource:'fixture'};
 for(const club of [undefined,{countryId:'IT',clubId:1},{countryId:'FR',clubId:6}]){
   for(const seed of ['birth-a','birth-b','birth-c']){
     const options={seed,count:100,club};
     const before=generateTrialWithCatalog(options,pools);
     const after=generateTrialWithCatalog({...options,birthplaceEnabled:true},pools);
     assert.deepEqual(after,generateTrialWithCatalog({...options,birthplaceEnabled:true},pools));
     const strip=v=>JSON.parse(JSON.stringify(v),(k,x)=>k==='birthplace'?undefined:x);
     assert.deepEqual(strip(after),strip(before));
   }
 }
 const club=resolveClubGeography('IT',1);
 const args={primary:'ITA',club,catalog,rng:()=>.5};
 assert.equal(selectBirthplace({...args,country:'ITA',cityId:club.id}).id,club.id);
 assert.equal(selectBirthplace({...args,country:'ITA',regionId:club.region_id}).region_id,club.region_id);
 assert.throws(()=>selectBirthplace({...args,cityId:club.id}));
 assert.throws(()=>selectBirthplace({...args,country:'GER',cityId:club.id}));
 assert.throws(()=>selectBirthplace({...args,country:'ITA',regionId:'invalid'}));
 console.log('Replay and overrides PASS');
});
test("Context nationality weights and overrides",async()=>{
 const {default:assert}=await import('node:assert/strict');
 const {readFileSync}=await import('node:fs');
 const {selectContextNationality,PLAYABLE_NATIONALITIES:playable}=await import('../backend/src/player-context-nationality.mjs');
 const {COUNTRIES}=await import('../backend/src/players-generator-core.mjs');
 const pairs=[...readFileSync('tools/players-generation-trial.mjs','utf8').match(/const relatedPairs=\[([\s\S]*?)\];/)[1].matchAll(/'([A-Z]{3})-([A-Z]{3})'/g)];
 const links=new Set(pairs.flatMap(([,a,b])=>[a+':'+b,b+':'+a]));
 const compatible=(a,b)=>links.has(a+':'+b);
 const codes=COUNTRIES.map(c=>c.code);
 for(const clubCountry of playable){
   const args={clubCountry,countries:COUNTRIES,compatible};
   for(const [category,first] of [[true,.85],[false,.95]]){
     const pool=codes.filter(c=>c!==clubCountry&&playable.includes(c)===category);
     const weights=pool.map(c=>compatible(c,clubCountry)?3:1);
     const total=weights.reduce((a,b)=>a+b,0);
     const counts=new Map();
     for(let i=0;i<total;i++){
       const draws=[first,(i+.5)/total,.99];
       const r=selectContextNationality({...args,rng:()=>draws.shift()??.99});
       counts.set(r.primary,(counts.get(r.primary)||0)+1);
     }
     pool.forEach((c,i)=>assert.equal(counts.get(c),weights[i]));
   }
   for(const secondary of codes){
     for(let i=0;i<100;i++){
       let state=i+1;
       const rng=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
       const r=selectContextNationality({...args,rng,secondary});
       assert.equal(r.secondary,secondary);
       assert.notEqual(r.primary,secondary);
     }
   }
   console.log(clubCountry,'exact 3:1 weights and fixed secondary PASS');
 }
});
test("Real compatibility matrix",async()=>{
 const {default:assert}=await import('node:assert/strict');
 const {readFileSync}=await import('node:fs');
 const {selectContextNationality,PLAYABLE_NATIONALITIES}=await import('../backend/src/player-context-nationality.mjs');
 const {COUNTRIES}=await import('../backend/src/players-generator-core.mjs');
 const source=readFileSync('tools/players-generation-trial.mjs','utf8');
 const pairs=[...source.match(/const relatedPairs=\[([\s\S]*?)\];/)[1].matchAll(/'([A-Z]{3})-([A-Z]{3})'/g)];
 const links=new Set(pairs.flatMap(([,a,b])=>[a+':'+b,b+':'+a]));
 const compatible=(a,b)=>links.has(a+':'+b);
 let state=456789;
 const rng=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 for(const clubCountry of PLAYABLE_NATIONALITIES){
   const args={clubCountry,countries:COUNTRIES,compatible};
   const counts={own:0,dual:0,foreignPlayable:0,foreignOther:0};
   for(let i=0;i<100000;i++){
     const r=selectContextNationality({...args,rng});
     counts.own+=r.primary===clubCountry;
     counts.dual+=r.secondary!==null;
     counts.foreignPlayable+=r.primary!==clubCountry&&PLAYABLE_NATIONALITIES.includes(r.primary);
     counts.foreignOther+=!PLAYABLE_NATIONALITIES.includes(r.primary);
     if(r.secondary)assert(compatible(r.primary,r.secondary));
   }
   assert(Math.abs(counts.own/100000-.7)<.008);
   for(const [category,draw] of [['own',.1],['mandatory',.75],['playable',.85],['other',.95]]){
     for(let i=0;i<1000;i++){
       let first=true;
       const r=selectContextNationality({...args,rng:()=>{if(first){first=false;return draw}return rng()}});
       if(category==='own')assert.equal(r.primary,clubCountry);
       if(category==='mandatory'){assert.equal(r.secondary,clubCountry);assert(compatible(r.primary,clubCountry))}
       if(category==='playable')assert(r.primary!==clubCountry&&PLAYABLE_NATIONALITIES.includes(r.primary));
       if(category==='other')assert(!PLAYABLE_NATIONALITIES.includes(r.primary));
     }
   }
   for(const primary of COUNTRIES.map(c=>c.code)){
     assert.deepEqual(selectContextNationality({...args,rng,primary,secondary:'none'}),{primary,secondary:null});
     const secondary=primary===clubCountry?'USA':clubCountry;
     assert.deepEqual(selectContextNationality({...args,rng,primary,secondary}),{primary,secondary});
   }
   console.log(clubCountry,JSON.stringify(counts));
 }
});
