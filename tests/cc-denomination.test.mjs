import test from 'node:test';
import assert from 'node:assert/strict';
import {CC_DENOMINATION,MAX_BASE_FOR_PUBLIC_CC,baseToCc,ccToBaseExact,nullableBaseToCc,ccRangeToBase} from '../assets/cc-denomination.mjs';
import {PUBLIC_CURRENCY,formatExactCc,formatCompactCc} from '../assets/cc-amount-format.mjs';

test('explicit denomination, exact signed round trips and baseline totals',()=>{
 assert.equal(CC_DENOMINATION.ccPerBase,1000);
 assert.equal(Object.isFrozen(CC_DENOMINATION),true);
 for(const base of [0,1,-1,20,40,752368,6198061,2400000,-4320000,10**12,MAX_BASE_FOR_PUBLIC_CC,-MAX_BASE_FOR_PUBLIC_CC]){
  assert.equal(ccToBaseExact(baseToCc(base)),base);
 }
 assert.equal(baseToCc(752368),752368000);
 assert.equal(baseToCc(6198061),6198061000);
 assert.equal(baseToCc(2400000),2400000000);
 assert.equal(baseToCc(-4320000),-4320000000);
 assert.equal(nullableBaseToCc(null),null);
 assert.equal(nullableBaseToCc(10),10000);
 assert.equal(Object.is(baseToCc(-0),0),true);
});

test('invalid, unsafe or nonrepresentable financial input fails closed',()=>{
 for(const value of [undefined,null,'1000',NaN,Infinity,1.2,Number.MAX_SAFE_INTEGER+1]){
  assert.throws(()=>baseToCc(value),RangeError);
  assert.throws(()=>ccToBaseExact(value),RangeError);
 }
 for(const value of [1,-1,999,-1001,1001])assert.throws(()=>ccToBaseExact(value),/cc_precision_not_supported/);
 for(const value of [MAX_BASE_FOR_PUBLIC_CC+1,-MAX_BASE_FOR_PUBLIC_CC-1])assert.throws(()=>baseToCc(value),/cc_conversion_overflow/);
 assert.throws(()=>nullableBaseToCc(undefined),RangeError);
});

test('inclusive public filter bounds preserve exact integer membership',()=>{
 assert.deepEqual(ccRangeToBase(),{min:undefined,max:undefined,empty:false});
 assert.deepEqual(ccRangeToBase(1001,3000),{min:2,max:3,empty:false});
 assert.deepEqual(ccRangeToBase(1001,1999),{min:2,max:1,empty:true});
 assert.deepEqual(ccRangeToBase(0,999),{min:0,max:0,empty:false});
 assert.deepEqual(ccRangeToBase(undefined,1999),{min:undefined,max:1,empty:false});
 assert.deepEqual(ccRangeToBase(1001),{min:2,max:undefined,empty:false});
 assert.deepEqual(ccRangeToBase(Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER),{min:MAX_BASE_FOR_PUBLIC_CC+1,max:MAX_BASE_FOR_PUBLIC_CC,empty:true});
 for(const [min,max] of [[-1,1000],[1001,1000],[null,1000],[1.5,1000],[0,Infinity]])assert.throws(()=>ccRangeToBase(min,max),RangeError);
});

test('old rounding first, then conversion: both paydays and full annual wage',()=>{
 const wage=101;
 const first=Math.floor(wage*28/56);
 const second=wage-first;
 assert.equal(baseToCc(first),50000);
 assert.equal(baseToCc(second),51000);
 assert.equal(baseToCc(first)+baseToCc(second),baseToCc(wage));
 assert.notEqual(Math.floor(baseToCc(wage)/2),baseToCc(first));
});

test('compact formatter is explicit, signed, threshold-aware and not a multiplier',()=>{
 for(const [n,out] of [[0,'0'],[999,'999'],[1000,'1K'],[100000,'100K'],[125500,'125.5K'],[999994,'999.99K'],[999995,'1M'],[1000000,'1M'],[1005000,'1.01M'],[999995000,'1B'],[2400000000,'2.4B'],[-125500,'-125.5K']]){
  assert.equal(formatCompactCc(n),out+' $CC');
 }
 assert.equal(formatExactCc(125500),'125,500 $CC');
 assert.equal(formatExactCc(-125500),'-125,500 $CC');
 assert.equal(formatCompactCc(baseToCc(100)),'100K $CC');
 assert.equal(formatCompactCc(100),'100 $CC');
 for(const value of [null,undefined,'1000',NaN,Infinity,1.2,Number.MAX_SAFE_INTEGER+1]){
  assert.equal(formatCompactCc(value),'—');
  assert.equal(formatExactCc(value),'—');
 }
});

test('all five locale suffixes and decimal separators; regional aliases',()=>{
 const expected={
 en:['100K','1.25M','2.4B'],
 it:['100 mila','1,25 mln','2,4 mld'],
 de:['100 Tsd.','1,25 Mio.','2,4 Mrd.'],
 es:['100 mil','1,25 M','2,4 mil M'],
 fr:['100 k','1,25 M','2,4 Md'],
 };
 for(const [locale,amounts] of Object.entries(expected)){
  [100000,1250000,2400000000].forEach((value,i)=>assert.equal(formatCompactCc(value,locale),amounts[i]+' $CC'));
  assert.equal(formatExactCc(1234567,locale),new Intl.NumberFormat(locale,{maximumFractionDigits:0,useGrouping:true}).format(1234567)+' $CC');
 }
 assert.equal(formatCompactCc(1250000,'it-IT'),'1,25 mln $CC');
 assert.equal(formatCompactCc(1250000,'unknown'),'1.25M $CC');
});

test('public currency branding is immutable and independent of denomination',()=>{
 assert.deepEqual(PUBLIC_CURRENCY,{name:'Conductor Credits',symbol:'$CC'});
 assert.ok(Object.isFrozen(PUBLIC_CURRENCY));
 assert.equal(baseToCc(101),101000);
 assert.equal(ccToBaseExact(101000),101);
 for(const locale of ['en','de','es','fr','it']){
  const expected=new Intl.NumberFormat(locale,{maximumFractionDigits:0,useGrouping:true}).format(-101000)+' $CC';
  assert.equal(formatExactCc(-101000,locale),expected);
 }
});

test('CC transport projects only explicit fields, preserves evidence and rejects scaled input',async()=>{
 const {projectCcPlayers,projectCcDetail,projectCcContractQuote,projectCcEconomyLedger,projectCcEconomySummary}=await import('../backend/src/cc-read-projection.mjs');
 const base={players:[{id:7,marketValueBaseCc:123},{id:8,marketValueBaseCc:null}],count:2};
 const snapshot=JSON.stringify(base);
 const expected={ccDenomination:'cc-denomination-v2',players:[{id:7,market_value_cc:123000},{id:8,market_value_cc:null}],count:2};
 assert.deepEqual(projectCcPlayers(base),expected);
 assert.equal(JSON.stringify(base),snapshot);
 assert.deepEqual(projectCcDetail({player:base.players[0],contract:{salaryPerSeasonBaseCc:101,paidThisSeasonBaseCc:50,status:'signed'}}),{player:{id:7,market_value_cc:123000},contract:{salaryPerSeasonCc:101000,paidThisSeasonCc:50000,status:'signed'}});
 assert.deepEqual(projectCcContractQuote({minimumBaseCc:40,annualSalaryBaseCc:null,quoteHash:'immutable'}),{ccDenomination:'cc-denomination-v2',minimumCc:40000,annualSalaryCc:null,quoteHash:'immutable'});
 assert.deepEqual(projectCcEconomyLedger({rows:[{amountBaseCc:'-1',purpose:'ARC_ACQUISITION',hash:'immutable'}]}),{ccDenomination:'cc-denomination-v2',rows:[{amountCc:'-1000',purpose:'ARC_ACQUISITION',hash:'immutable'}]});
 const summary=projectCcEconomySummary({accounts:[{balanceBaseCc:'-1',heldBaseCc:'0',availableBaseCc:null}],genesis:{plannedBaseCc:'1'},rewards:{rows:[{forecastBaseCc:'1',creditedBaseCc:null}]},payroll:{rows:[{earnedBaseCc:'1',paidBaseCc:'0',arrearsBaseCc:'0'}]}});
 assert.deepEqual(summary.accounts,[{balanceCc:'-1000',heldCc:'0',availableCc:null}]);
 assert.deepEqual(summary.payroll.rows,[{earnedCc:'1000',paidCc:'0',arrearsCc:'0'}]);
 assert.throws(()=>projectCcPlayers(expected));
 assert.throws(()=>projectCcPlayers({...base,arcDenomination:'arc-denomination-v2'}));
 assert.throws(()=>projectCcPlayers({...base,players:[{marketValueBaseCc:1,market_value_cc:1000}]}));
 const {parsePublicPlayerQuery}=await import('../backend/src/public-players-filters.mjs');
 assert.deepEqual(parsePublicPlayerQuery('?sort=market_value_cc&valueMin=1001'),{page:1,filters:{sort:'market_value_cc',order:'desc',valueMin:1001}});
 for(const q of ['?denomination=cc2','?denomination=cc2&denomination=arc2','?denomination=cc2&sort=market_value_arc','?denomination=arc2','?denomination=%63c2'])assert.throws(()=>parsePublicPlayerQuery(q));
});

test('#891 CC denomination contract is frozen with the approved factor',()=>{
 assert.deepEqual(CC_DENOMINATION,{version:'cc-denomination-v2',baseVersion:'cc-base-v1',ccPerBase:1000});
 assert.ok(Object.isFrozen(CC_DENOMINATION));
 assert.equal(MAX_BASE_FOR_PUBLIC_CC,Math.floor(Number.MAX_SAFE_INTEGER/1000));
});

test('#891 CC endpoints project canonical base amounts directly and reject marked data',async()=>{
 const p=await import('../backend/src/cc-read-projection.mjs');
 const list={count:2,players:[{id:1,marketValueBaseCc:123},{id:2,marketValueBaseCc:null}]};
 assert.deepEqual(p.projectCcPlayers(list),{count:2,players:[{id:1,market_value_cc:123000},{id:2,market_value_cc:null}],ccDenomination:'cc-denomination-v2'});
 assert.equal(list.players[0].marketValueBaseCc,123);
 for(const marked of [{...list,arcDenomination:'arc-denomination-v2'},{...list,ccDenomination:'cc-denomination-v2'}])assert.throws(()=>p.projectCcPlayers(marked));
 assert.deepEqual(p.projectCcDetail({player:list.players[0],contract:{status:'free_agent'}}),{player:{id:1,market_value_cc:123000},contract:{status:'free_agent'}});
 assert.deepEqual(p.projectCcDetail({player:list.players[0],contract:{status:'signed',salaryPerSeasonBaseCc:101,paidThisSeasonBaseCc:50}}).contract,{status:'signed',salaryPerSeasonCc:101000,paidThisSeasonCc:50000});
 assert.deepEqual(p.projectCcContractList({players:[{id:1,contract:{annualSalaryBaseCc:125}},{id:2,contract:null}]}).players,[{id:1,contract:{annualSalaryCc:125000}},{id:2,contract:null}]);
 assert.deepEqual(p.projectCcRosterContracts({players:[{...list.players[0],contract:{currentSeasonalSalaryBaseCc:125}}]}).players,[{id:1,market_value_cc:123000,contract:{currentSeasonalSalaryCc:125000}}]);
 assert.deepEqual(p.projectCcContractQuote({minimumBaseCc:40,annualSalaryBaseCc:125,quoteHash:'immutable'}),{minimumCc:40000,annualSalaryCc:125000,quoteHash:'immutable',ccDenomination:'cc-denomination-v2'});
 assert.deepEqual(p.projectCcDraft({candidates:list.players}).candidates,[{id:1,market_value_cc:123000},{id:2,market_value_cc:null}]);
 assert.deepEqual(p.projectCcEconomyLedger({rows:[{amountBaseCc:'-123',purpose:'ARC_ACQUISITION',hash:'immutable'}]}),{rows:[{amountCc:'-123000',purpose:'ARC_ACQUISITION',hash:'immutable'}],ccDenomination:'cc-denomination-v2'});
 assert.deepEqual(p.projectCcEconomyReconciliation({report:{stockBaseCc:'123',netIssuedBaseCc:'123'}}).report,{stockCc:'123000',netIssuedCc:'123000'});
 assert.deepEqual(p.projectCcEconomyClubs({rows:[{balanceBaseCc:'123',heldBaseCc:'3',availableBaseCc:'120'}]}).rows,[{balanceCc:'123000',heldCc:'3000',availableCc:'120000'}]);
 for(const value of ['01','1e3','1.5','9007199254740991',1])assert.throws(()=>p.projectCcEconomyLedger({rows:[{amountBaseCc:value}]}));
 assert.throws(()=>p.projectCcPlayers({players:[{marketValueBaseCc:1,market_value_cc:1000}]}));
 assert.throws(()=>p.projectCcPlayers({players:[{market_value_arc:1}]}));
 // #1159: provisional public salaries pass once, unscaled, and never beside a base amount.
 assert.deepEqual(p.projectCcContractList({players:[{id:1,contract:{annualSalaryProvisionalCc:20500}}]}).players,[{id:1,contract:{annualSalaryCc:20500}}]);
 assert.deepEqual(p.projectCcRosterContracts({players:[{id:1,contract:{currentSeasonalSalaryProvisionalCc:429000}}]}).players,[{id:1,contract:{currentSeasonalSalaryCc:429000}}]);
 assert.throws(()=>p.projectCcContractList({players:[{id:1,contract:{annualSalaryBaseCc:20,annualSalaryProvisionalCc:20500}}]}));
 assert.throws(()=>p.projectCcContractList({players:[{id:1,contract:{annualSalaryProvisionalCc:20.5}}]}));
 assert.throws(()=>p.projectCcDetail({player:{market_value_arc:1},contract:{}}));
 assert.throws(()=>p.projectCcDetail({player:list.players[0],contract:{salaryPerSeasonArc:1}}));
 assert.throws(()=>p.projectCcRosterContracts({players:[{...list.players[0],contract:{currentSeasonalSalaryArc:1}}]}));
 assert.throws(()=>p.projectCcContractList({players:[{id:1,contract:{annualSalaryArc:1}}]}));
 assert.throws(()=>p.projectCcContractQuote({minimumArc:40}));
 assert.throws(()=>p.projectCcEconomyLedger({rows:[{amountArc:'1'}]}));
 assert.throws(()=>p.projectCcEconomyReconciliation({report:{stockArc:'1'}}));
 assert.throws(()=>p.projectCcEconomyClubs({rows:[{balanceArc:'1'}]}));
 assert.throws(()=>p.projectCcEconomySummary({accounts:[],genesis:{plannedArc:'1'},rewards:{rows:[]},payroll:{rows:[]}}));
 assert.throws(()=>p.projectCcEconomySummary({accounts:[],genesis:{},rewards:{rows:[{creditedArc:'1'}]},payroll:{rows:[]}}));
 assert.throws(()=>p.projectCcEconomySummary({accounts:[],genesis:{},rewards:{rows:[]},payroll:{rows:[{paidArc:'1'}]}}));
});

test('#891 persisted V1 economic evidence retains exact ordered bytes and canonical payroll keys',async()=>{
 const {encodeLedgerIntentV1,encodeLedgerLinesV1,payrollCompletionV1,encodeOpeningContractQuoteV1}=await import('../backend/src/economic-evidence-codec.mjs');
 const legacy={businessKey:'fixture:1',requestKey:'fixture:1',purpose:'GENESIS_RESERVE',actorKind:'system',actorId:'fixture',
  configVersion:'legacy-policy',sourceId:'source',generation:null,season:null,day:null,reversalOf:null,holdId:null,
  lines:[{accountId:'issuance',amountArc:-100},{accountId:'reserve',amountArc:100}]};
 const cc={...legacy,lines:legacy.lines.map(({accountId,amountArc})=>({accountId,amountCc:amountArc}))};
 assert.equal(encodeLedgerLinesV1(cc.lines),JSON.stringify(legacy.lines));
 assert.equal(encodeLedgerIntentV1(cc),JSON.stringify(legacy));
 assert.equal(encodeLedgerIntentV1({...cc,unrelated:'not evidence'}),JSON.stringify(legacy));
 assert.deepEqual(cc.lines,[{accountId:'issuance',amountCc:-100},{accountId:'reserve',amountCc:100}]);
 const receipts=[{id:'posting',business_key:'key',request_hash:'a'.repeat(64),allocation_id:'allocation'}];
 assert.deepEqual(payrollCompletionV1({runId:'payroll',seal:'b'.repeat(64),plannedCc:50,paidCc:50,arrearsCc:0,receipts}),
  {runId:'payroll',seal:'b'.repeat(64),plannedArc:50,paidArc:50,arrearsArc:0,receipts});
 const quote={kind:'opening-contract-quote-v1',generation:'gen',revision:4,club:'IT-1',id:193,duration:2,
  playerPayloadHash:'a'.repeat(64),salaryFormulaVersion:'formula-v1',forecastVersion:'forecast-v1',expectedAnnualRewardsArc:1234,
  financeVersion:'finance-v1',bounds:{minimum:40,reference:100,maximum:200,aiDemand:125},newDue:62,committed:0,availableArc:1000};
 const {kind,expectedAnnualRewardsArc,availableArc,...terms}=quote;
 assert.equal(encodeOpeningContractQuoteV1({...terms,expectedAnnualRewardsCc:expectedAnnualRewardsArc,availableCc:availableArc}),JSON.stringify(quote));
});

test('#891 retired presentation facades and pre-scaled CC adapters stay absent',async()=>{
 const {existsSync,readdirSync,readFileSync}=await import('node:fs');
 const {join,relative}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const root=fileURLToPath(new URL('../',import.meta.url));
 const retiredFiles=['assets/arc-amount-format.mjs','assets/arc-amount-format.d.mts','assets/reward-arc-presentation.mjs','assets/arc-denomination.mjs','assets/arc-denomination.d.mts','backend/src/public-arc-players.ts','backend/src/arc-contract-projection.ts','backend/src/arc-economy-projection.ts'];
 for(const path of retiredFiles)assert.equal(existsSync(join(root,path)),false,path);
 const retired=/\b(?:ARC_LIMIT|formatExactArc|formatCompactArc|rewardBaseToPublicArc|toCc(?:Players|Detail|RosterContracts|ContractList|ContractQuote|Draft|EconomySummary|EconomyReconciliation|EconomyClubs|EconomyLedger))\b|arc-amount-format\.(?:mjs|d\.mts)|reward-arc-presentation\.mjs|arc-denomination\.(?:mjs|d\.mts)|(?:public-arc-players|arc-contract-projection|arc-economy-projection)\.ts/;
 const hits=[];
 function visit(path){
  for(const entry of readdirSync(path,{withFileTypes:true})){
   const full=join(path,entry.name),rel=relative(root,full).replaceAll('\\','/');
   if(entry.isDirectory()){
    if(!['node_modules','.git','.wrangler','dist','coverage','__pycache__'].includes(entry.name))visit(full);
   }else if(entry.isFile()&&/\.(?:[cm]?js|[cm]?ts|html)$/.test(entry.name)&&rel!=='tests/cc-denomination.test.mjs'){
    if(retired.test(readFileSync(full,'utf8')))hits.push(rel);
   }
  }
 }
 for(const dir of ['assets','backend/src','backend/tools','backend/tests','tools','tests','templates'])if(existsSync(join(root,dir)))visit(join(root,dir));
 assert.deepEqual(hits,[],'retired currency source references');
 const p=await import('../backend/src/cc-read-projection.mjs');
 assert.equal(Object.keys(p).some(key=>key.startsWith('toCc')),false);
});


test('#891 Rewards V1 manifest and completion digest preimages remain byte-equivalent',async()=>{
 const {rewardManifestV1,rewardCompletionV1}=await import('../backend/src/economic-evidence-codec.mjs');
 const plan={generation:'fixture',season:2,day:28,rewardVersion:'draft-5',evidenceHash:'a'.repeat(64),annualBudgetBaseCc:2400000,startingHoldBaseCc:2400000,totalBaseCc:676800,endingHoldBaseCc:1723200,rows:[{businessKey:'reward:fixture',competitionId:'IT-1',clubKey:'IT-1',component:'participation',amountBaseCc:1200}]};
 const legacy={schemaVersion:1,configVersion:'synthetic',plan:{generation:'fixture',season:2,day:28,rewardVersion:'draft-5',evidenceHash:'a'.repeat(64),annualBudgetArc:2400000,startingHoldArc:2400000,totalArc:676800,endingHoldArc:1723200,rows:[{businessKey:'reward:fixture',competitionId:'IT-1',clubKey:'IT-1',component:'participation',amountArc:1200}]}};
 const before=JSON.stringify(plan);
 assert.equal(JSON.stringify(rewardManifestV1('synthetic',plan)),JSON.stringify(legacy));
 assert.equal(JSON.stringify(plan),before);
 const scope={generation:'fixture',season:2,day:28,manifestHash:'b'.repeat(64),priorManifestHash:null,holdId:'hold'};
 const receipts=[{id:'posting',business_key:'reward:fixture',request_hash:'c'.repeat(64)}];
 const input={...scope,holdRemainingBaseCc:1723200,paidBaseCc:676800,receipts};
 const expected={schemaVersion:1,...scope,holdRemainingArc:1723200,paidArc:676800,receipts:[{id:'posting',businessKey:'reward:fixture',requestHash:'c'.repeat(64)}]};
 assert.equal(JSON.stringify(rewardCompletionV1(input)),JSON.stringify(expected));
 assert.equal(Object.hasOwn(plan,'totalArc'),false);
});


test('#891 first-paint wallet uses the canonical public currency symbol for text and accessible label',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../assets/role-navigation.js',import.meta.url),'utf8');
 assert.ok(source.includes("const currencySymbol='"+PUBLIC_CURRENCY.symbol+"';"));
 assert.ok(source.includes("wallet=item(w[10]+' · '+currencySymbol,null,'wallet')"));
 assert.ok(source.includes("wallet.lastElementChild.textContent=currencySymbol;"));
 assert.doesNotMatch(source,/\$ARC\b/);
});

test('#891 tracked repository currency reference inventory (read-only diagnostic)',async()=>{
 const {execFileSync}=await import('node:child_process');
 const {readFileSync,lstatSync}=await import('node:fs');
 const {join,extname}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const root=fileURLToPath(new URL('../',import.meta.url));
 // Only tracked paths: no local environment files, dependencies or credentials.
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024});
 const head=git('rev-parse','HEAD').trim();
 const paths=[...new Set(git('ls-files','-z').split('\0').filter(Boolean))].sort();
 assert.ok(paths.includes('assets/cc-denomination.mjs')&&paths.includes('backend/migrations/0051_conductor_credits_columns.sql'));
 const patterns={
  publicSymbol:/\$ARC\b/g,
  oldName:/\bArchitect Credits\b/gi,
  uppercase:/\bARC(?:_[A-Z0-9_]+)?\b/g,
  physical:/\b[A-Za-z0-9_]*_arc(?:_[A-Za-z0-9_]+)?\b/g,
  camel:/\b(?:[A-Za-z][A-Za-z0-9]*Arc[A-Za-z0-9]*|arc[A-Z][A-Za-z0-9]*)\b/g,
  transport:/\barc2\b|\barc-(?:denomination|amount-format|contract-projection|economy-projection)\b/gi,
  lowercase:/\barc\b/g
 };
 const binaryExtensions=new Set(['.png','.webp','.ico','.jpg','.jpeg','.gif','.woff','.woff2','.ttf','.zip','.pdf']);
 const skipped=[],rows=[];
 let scanned=0;
 for(const path of paths){
  const full=join(root,path),stat=lstatSync(full);
  if(!stat.isFile()||binaryExtensions.has(extname(path).toLowerCase())){skipped.push(path);continue;}
  const bytes=readFileSync(full);
  if(bytes.includes(0)){skipped.push(path);continue;}
  const source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  scanned++;
  const counts={},firstLines={};
  let lineNo=0;
  for(const line of source.split(/\r?\n/)){
   lineNo++;
   for(const [kind,pattern] of Object.entries(patterns)){
    pattern.lastIndex=0;
    let n=0;while(pattern.exec(line)!==null)n++;
    if(n){counts[kind]=(counts[kind]||0)+n;(firstLines[kind]??=[]);if(firstLines[kind].length<8)firstLines[kind].push(lineNo);}
   }
  }
  if(Object.keys(counts).length)rows.push({path,counts,firstLines});
 }
 // Never emit source lines or matched values. Categories overlap and include geometric arcs.
 for(const row of rows)console.log('CC_REFERENCE_INVENTORY '+JSON.stringify(row));
 console.log('CC_REFERENCE_INVENTORY_META '+JSON.stringify({head,tracked:paths.length,scanned,skipped,matchingFiles:rows.length,classification:'lexical candidates only; historical and noncurrency references require review'}));
 assert.equal(scanned+skipped.length,paths.length);
 assert.ok(rows.some(row=>row.path==='backend/src/economic-evidence-codec.mjs'),'historical evidence must be inventoried');
});
