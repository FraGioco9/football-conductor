import {performance, PerformanceObserver} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import {writeFileSync,renameSync} from 'node:fs';
const key=Symbol.for('football-conductor.ecov2.opt01');
const anchors={
 'core.js':[['async function streamDigest(seed,domain,keys,index){','rng'],['function matching(players,slots=cfg.formation){','matching'],['function reconcileLedger({before,after,issuance,sinks,newDebt,paidDebt}){','ledger']],
 'domain.js':[['function serialize(x){','serialize'],['function validateState(s){','domainInvariant']],
 'lifecycle.js':[['function verifyState(s){','lifecycleInvariant'],['function dispatch(state,event,prepared=null){','dispatch'],['function publicView(s,id){','publicView']],
 'genesis.mjs':[['export async function digest(value){','digest']],
 'runtime.mjs':[['async function dailyPrepared(s,e){','dailyPrepared'],["export function prepareManagementAlternatives(state,clubId,at,order,mode='weekly'){",'aiAlternatives']],
 'policy.mjs':[['function scouting(player,role){','scouting'],['function matchingFacts(players){','aiMatching']],
 'canonical-adapters.mjs':[['export async function dailySynthetic(player,initialSuitability,privateState,day,training,seed){','progression'],['export function administrativeB1(player,initialSuitability,proof){','administrativeB1']]
};
export const instrumentedFiles=Object.freeze(Object.keys(anchors));
const call=name=>'globalThis[Symbol.for("football-conductor.ecov2.opt01")]?.hit('+JSON.stringify(name)+');';
export function instrument(name,source){
 for(const [anchor,counter] of anchors[name]??[]){
  if(source.split(anchor).length!==2)throw Error('Missing/ambiguous OPT-01 anchor: '+name+'/'+counter);
  source=source.replace(anchor,anchor+call(counter)+(counter==='rng'?'globalThis[Symbol.for(\"football-conductor.ecov2.opt01\")]?.rng(seed,domain,keys,index);':''));
 }
 // Count only actual structuredClone call sites in the isolated copy.
 if(['domain.js','lifecycle.js','genesis.mjs'].includes(name)){
  if(!source.includes('structuredClone('))throw Error('Missing clone sites '+name);
  source=source.replaceAll('structuredClone(','(globalThis[Symbol.for("football-conductor.ecov2.opt01")]?.hit("clone"),structuredClone)(');
 }
 // Count the direct canonical suitability calls without changing arguments.
 if(['runtime.mjs','genesis.mjs','canonical-adapters.mjs'].includes(name)){
  if(!source.includes('calculatePositionSuitability('))throw Error('Missing suitability sites '+name);
  source=source.replaceAll('calculatePositionSuitability(','(globalThis[Symbol.for("football-conductor.ecov2.opt01")]?.hit("suitability"),calculatePositionSuitability)(');
 }
 return source;
}
const names=[...Object.values(anchors).flatMap(rows=>rows.map(([,name])=>name)),'clone','suitability'];
export function startProbe(mode,output){
 if(!['baseline','profile'].includes(mode)||!output||globalThis[key])throw Error('Invalid OPT-01 probe context');
 const counters=Object.fromEntries(names.map(name=>[name,0]));
 const rows=[],samples=[],gc={count:0,durationMs:0};
 let heapPeak=0,rssPeak=0;
 const start=performance.now(),cpu=process.cpuUsage(),rngHash=createHash('sha256');
 let witnessing=false,hits=0,lastCheckpoint=start;
 function memory(){
  const m=process.memoryUsage();
  heapPeak=Math.max(heapPeak,m.heapUsed);rssPeak=Math.max(rssPeak,m.rss);
  return {heapUsed:m.heapUsed,rss:m.rss};
 }
 memory();
 let observer,timer;
 function checkpoint(status='PARTIAL',reportSha256=null){
  memory();
  const body={mode,status,variant:process.env.ECOV2_OPT_VARIANT??'reference',reportSha256,wallMs:performance.now()-start,cpu:process.cpuUsage(cpu),heapPeakObservedBytes:heapPeak,
    rssPeakObservedBytes:rssPeak,maxRssBytes:process.resourceUsage().maxRSS*1024,
    gc:mode==='profile'?gc:null,counters:mode==='profile'?counters:null,samples,rows};
  const tmp=output+'.tmp';writeFileSync(tmp,JSON.stringify(body,null,2));renameSync(tmp,output);
  lastCheckpoint=performance.now();
 }
 globalThis[key]={hit(name){if(!Object.hasOwn(counters,name))throw Error('Unknown counter');if(!witnessing){
  if(mode==='profile')counters[name]++;
  if(++hits%1024===0&&performance.now()-lastCheckpoint>=5000)checkpoint();
 }},rng(...args){rngHash.update(JSON.stringify(args)+'\n');}};
 checkpoint();
 if(mode==='profile'){
  observer=new PerformanceObserver(list=>{for(const entry of list.getEntries()){gc.count++;gc.durationMs+=entry.duration;}});
  observer.observe({entryTypes:['gc']});
  timer=setInterval(memory,100);timer.unref();
 }
 const hash=value=>createHash('sha256').update(globalThis.ECOV2_EXT.serialize(value)).digest('hex');
 async function witness(stage,state){
  const before=performance.now();witnessing=true;
  // Full digest covers all fields, including progression, offers, receipts and RNG-derived state.
  // Additional independently named projections make mismatches attributable.
  const row={stage,season:state.season,day:state.day,revision:state.revision,
   rng:rngHash.copy().digest('hex'),state:hash(state),clubs:hash(state.clubs),players:hash(state.players),fixtures:hash(state.fixtures),
   results:hash(state.results),receipts:hash(state.receipts),rights:hash(state.rights),
   market:hash([state.pending,state.offers,state.negotiations,state.auctions]),
   finance:hash([state.accrued,state.indemnities,state.claims,state.otherPaymentDeadlines]),
   flags:hash([state.dayAccrued,state.resultsComplete,state.rewardsComplete,state.accountingClosed]),
   clock:hash([state.lastAt,state.lastOrder,state.revision])};
  rows.push(row);witnessing=false;
  samples.push({stage,season:state.season,day:state.day,elapsedMs:before-start,witnessMs:performance.now()-before,...memory()});checkpoint();
 }
 async function finish(reportSha256){
  clearInterval(timer);observer?.disconnect();delete globalThis[key];memory();
  checkpoint('FINISHED',reportSha256);
 }
 return {witness,finish};
}
