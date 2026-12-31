// Produces a temporary version-separated diagnostic copy, not a change to the canonical runtime.
import {cp,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {verifyEvidenceCheckout} from '../economy-v2-standalone/verify-evidence-checkout.mjs';
import {LINEUP_XP_MODE,LINEUP_XP_POLICY,LINEUP_XP_VERSION,MODE,VERSION} from './diagnostic-feed.mjs';
const toolsDir=fileURLToPath(new URL('../',import.meta.url));
const canonical=join(toolsDir,'economy-v2-standalone');
const workspace=join(toolsDir,'..'),diagnostics='tools/economy-v2-balancing';
const git=(...args)=>execFileSync('git',args,{cwd:workspace,encoding:'utf8'}).trim();
const sha=s=>createHash('sha256').update(s).digest('hex');
function exact(s,old,replacement){
 if(s.split(old).length!==2)throw Error('Missing/ambiguous diagnostic patch: '+old.slice(0,100));
 return s.replace(old,replacement);
}
export function patchRuntime(s,lineupXp=false){
 const version=lineupXp?LINEUP_XP_VERSION:VERSION;
 s="import {prepareLineupXp,tagDiagnosticOutcome} from '../economy-v2-balancing/diagnostic-feed.mjs';\n"+s;
 s=exact(s,"if(r.kind==='played-outcome-only')return {status:'BLOCKED',reason:'ordinary Sporting A3 deferred; outcome-only evidence is not integrated advancement'};",
 `if(r.kind==='played-outcome-only'){
  need(C.config.version==='${version}','diagnostic version');
  const result=tagDiagnosticOutcome(f,r,${lineupXp});
  const fixture={id:f.id,scope,winnerXI:[],winnerBench:[],digest:seal.sealDigest};
  const players=[];
  ${lineupXp?`fixture.starters=[...h.xi.map(x=>({...x,club:f.home})),...a.xi.map(x=>({...x,club:f.away}))];
  const draw=syntheticDraw(s.seed,'progression-state');
  for(const x of fixture.starters)players.push(await prepareLineupXp(find(s.players,x.id),x.role,draw));`:''}
  return stamp(s,e,'fixture-result',{fixture,result,players,scheduled:f});
 }`);
 // Deterministic-equivalent speedup: dispatchSynthetic attaches a per-event
 // {before,after} full-state digest to its returned `evidence` field. In the
 // diagnostic forward path (runManagedDay -> dispatchSynthetic, SETTLE_ANNUAL,
 // transition) that field is never read — only replaySynthetic consumes it,
 // and that is not on this path. Each digest is serialize(canonical(5888
 // players))+SHA (~0.5s), two per event, so skipping them removes the single
 // largest per-event cost without touching state: `result.state`,
 // `result.status`, receipts and the report's own snapshot digests are
 // unchanged. Applied to the temporary shadow copy only.
 return exact(s,
 ` const before=await digest(state),result=W.dispatch(state,event,prepared);
 return {...result,evidence:{scope,command:event.id,before,after:await digest(result.state),status:result.status}};`,
 ` const result=W.dispatch(state,event,prepared);
 return {...result,evidence:{scope,command:event.id,before:null,after:null,status:result.status}};`);
}
// Deterministic-equivalent performance optimization for local diagnostic runs
// only: replace the async WebCrypto SHA-256 in the stream draw with Node's
// synchronous SHA-256 over the identical preimage bytes. SHA-256 output is
// implementation-independent, so every draw word, attribute threshold and
// state digest stays bit-identical to the canonical runtime; only wall time
// changes. Applied to the temporary shadow copy only, never the approved
// source or the browser bundle. core.js loads as CommonJS (no type:module),
// so the sync hash is pulled in with require, not import.
export function patchCore(s){
 s="const {createHash:__nodeSha256}=require('node:crypto');\n"+s;
 return exact(s,'return new Uint8Array(await root.crypto.subtle.digest("SHA-256",bytes));',
 'return new Uint8Array(__nodeSha256("sha256").update(bytes).digest());');
}
// Deterministic-equivalent performance optimizations for local diagnostic runs
// only, applied to the temporary shadow copy's domain.js:
//  (A) replace structuredClone(state) inside the optimistic transaction with an
//      exact recursive deep clone over the plain-data/bigint state graph (no
//      Date/Map/Set is ever persisted in state), producing bit-identical values;
//  (B) validate player owner/affiliation against a precomputed club-id Set
//      instead of an O(players*clubs) linear .some() scan — same booleans.
// Neither changes any serialized value or state digest; only wall time. The
// canonical serializer sorts object keys, so clone key order is irrelevant.
export function patchDomain(s){
 s="function __ecov2FastClone(x){if(x===null||typeof x!=='object')return x;if(Array.isArray(x)){const n=x.length,r=new Array(n);for(let i=0;i<n;i++)r[i]=__ecov2FastClone(x[i]);return r;}const r={};for(const k in x)if(Object.prototype.hasOwnProperty.call(x,k))r[k]=__ecov2FastClone(x[k]);return r;}\n"+s;
 s=exact(s,'const draft=structuredClone(state);const effect=reducer(draft,event);',
  'const draft=__ecov2FastClone(state);const effect=reducer(draft,event);');
 return exact(s,'for(const p of s.players){need(p.owner===null||s.clubs.some(c=>c.id===p.owner),"owner");need(p.sportingClub===null||s.clubs.some(c=>c.id===p.sportingClub),"affiliation");need(!p.registered||p.sportingClub!==null,"registration");}',
  'const __clubIds=new Set(s.clubs.map(c=>c.id));for(const p of s.players){need(p.owner===null||__clubIds.has(p.owner),"owner");need(p.sportingClub===null||__clubIds.has(p.sportingClub),"affiliation");need(!p.registered||p.sportingClub!==null,"registration");}');
}
export function patchLifecycle(s,lineupXp=false){
 const version=lineupXp?LINEUP_XP_VERSION:VERSION;
 const mode=lineupXp?LINEUP_XP_MODE:MODE;
 const xpPolicy=lineupXp?LINEUP_XP_POLICY:'NOT_MODELLED';
 s=exact(s,` const draft=structuredClone(state);draft.lastAt=event.at;draft.lastOrder=event.order;
 // Use the closed reducer, never a caller-provided function or claimed cash effect.
 const result=E.transact(state,event,work=>{
  Object.assign(work,draft);`,
 ` // The optimistic transaction already deep-clones state into \`work\`; set the two
 // receipt-order fields on it directly instead of taking a second full clone.
 const result=E.transact(state,event,work=>{
  work.lastAt=event.at;work.lastOrder=event.order;`);
 s=exact(s,'need(s.scope===scope&&s.version===cfg.version&&cfg.historicalSeeds.concat(cfg.newSeeds).includes(s.seed),"synthetic authority");',
 `need(s.scope===scope&&s.version===cfg.version&&cfg.version==='${version}'&&cfg.historicalSeeds.concat(cfg.newSeeds).includes(s.seed),"diagnostic authority");`);
 return exact(s,'if(r.kind==="played-outcome-only")return hold("ordinary Sporting A3 absent; no compliant integrated result advancement");',
 `if(r.kind==="played-outcome-only"){
   need(cfg.version==='${version}'&&r.diagnosticMode==='${mode}'&&r.ordinarySportingXP==='${xpPolicy}'&&r.ordinarySporting?.status==='BLOCKED'&&r.administrative===false&&r.individualAppearances===null&&r.playedMinutes===null,"diagnostic result only");
   ${lineupXp?`const starters=f.starters;
   need(Array.isArray(starters)&&starters.length===22&&starters.filter(x=>x.club===scheduled.home).length===11&&starters.filter(x=>x.club===scheduled.away).length===11,"diagnostic lineup coverage");
   unique(starters.map(x=>x.id));
   need(E.serialize(starters.map(x=>x.id).sort(cmp))===E.serialize(prepared.players.map(x=>x.id).sort(cmp)),"diagnostic XP recipient coverage");
   const byId=new Map(starters.map(x=>[x.id,x]));
   for(const x of prepared.players){
    const q=player(s,x.id),starter=byId.get(x.id);
    need(q.active&&q.registered&&q.available&&q.sportingClub===starter.club&&q.progressionIdentity===x.beforeIdentity&&
     [q.primaryRole,...q.secondaryRoles].includes(starter.role),"diagnostic starter identity");
    for(const [a,v] of Object.entries(q.attributes))need(Number.isInteger(x.attributes[a])&&x.attributes[a]>=v&&x.attributes[a]<=99,"diagnostic attribute decline/cap");
    q.attributes=x.attributes;q.privateProgression=x.privateProgression;
   }`:'need(prepared.players.length===0,"diagnostic result only");'}
   s.results.push({...r,fixtureDigest:f.digest});break;
  }`);
}
export function patchKnockout(s,lineupXp=false){
 const version=lineupXp?LINEUP_XP_VERSION:VERSION;
 s="import {validateDiagnosticOutcome} from '../economy-v2-balancing/diagnostic-feed.mjs';\n"+s;
 s=exact(s,"const doubleForfeit=receipt.kind==='double-forfeit';",
 `if(receipt.kind==='played-outcome-only'){
  need(globalThis.ECOV2.config.version==='${version}'&&fixture.mode==='regulation','diagnostic league mode');
  validateDiagnosticOutcome(fixture,receipt,${lineupXp});
  return {homeGoals,awayGoals,doubleForfeit:false};
 }
 const doubleForfeit=receipt.kind==='double-forfeit';`);
 return exact(s,"need(receipt.kind==='home-forfeit'||receipt.kind==='away-forfeit','ordinary Sporting A3 remains deferred');",
 `if(receipt.kind==='played-outcome-only'){
     need(globalThis.ECOV2.config.version==='${version}','diagnostic bracket mode');
     const result=validateDiagnosticOutcome(fixture,receipt,${lineupXp});
     if(deciding){need(result.advance!==null,'diagnostic deciding winner');outcome={kind:'DECIDED',winner:result.advance};}
     else first=receipt;
     continue;
    }
    need(receipt.kind==='home-forfeit'||receipt.kind==='away-forfeit','ordinary Sporting A3 remains deferred');`);
}
export async function materializeDiagnosticShadow(expected,{lineupXp=false}={}){
 if(globalThis.ECOV2||globalThis.ECOV2_WORLD)throw Error('Fresh process required; do not load canonical and diagnostic runtimes together');
 const evidence=await verifyEvidenceCheckout(expected);
 if(git('status','--porcelain','--',diagnostics))throw Error('Require the approved runtime and clean diagnostics checkout');
 const diagnosticSourceSha256={};
 for(const name of ['annual-quality.mjs','diagnostic-feed.mjs','diagnostic-shadow.mjs','run-diagnostic.mjs']){
  const path=diagnostics+'/'+name;
  const bytes=await readFile(join(workspace,path));
  const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  if(blob!==git('rev-parse',expected+':'+path))throw Error('Diagnostic source byte mismatch: '+path);
  diagnosticSourceSha256[name]=sha(bytes);
 }
 if(evidence.manifest.version!=='ECOV2-CC-SYN-v3')throw Error('Use the active standalone economy revision');
 const root=await mkdtemp(join(toolsDir,'.ecov2-diagnostic-'));
 try{
  await cp(canonical,root,{recursive:true});
  const manifest={...evidence.manifest,generationVersion:evidence.manifest.version,version:lineupXp?LINEUP_XP_VERSION:VERSION,candidate:lineupXp?LINEUP_XP_MODE:MODE,status:'DIAGNOSTIC_ONLY/HOLD'};
  const json=JSON.stringify(manifest,null,2)+'\n';
  const patches={'manifest.json':json,'config.js':'globalThis.ECOV2_CONFIG_JSON = '+JSON.stringify(json)+';\n'};
  for(const [name,fn] of Object.entries({'core.js':patchCore,'domain.js':patchDomain,'runtime.mjs':patchRuntime,'lifecycle.js':patchLifecycle,'knockout-adapter.mjs':patchKnockout})){
   patches[name]=fn(await readFile(join(root,name),'utf8'),lineupXp);
  }
  const sources={};
  for(const [name,value] of Object.entries(patches)){
   await writeFile(join(root,name),value);
   sources[name]=sha(value);
  }
  const load=name=>import(pathToFileURL(join(root,name)).href);
  return {load,manifest,revision:expected,tree:evidence.tree,baseRevision:expected,diagnosticSourceSha256,patchedSourceSha256:sources,cleanup:()=>rm(root,{recursive:true,force:true})};
 }catch(e){await rm(root,{recursive:true,force:true});throw e;}
}
