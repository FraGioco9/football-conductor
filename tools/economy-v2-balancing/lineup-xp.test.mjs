import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {ATTRIBUTES} from '../../backend/src/players-generator-core.mjs';
import {applyAttributeXP} from '../../backend/src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets,PROGRESSION_ROLE_WEIGHTS} from '../../backend/src/domain/progression/numerical-rules.ts';
import {allocatePositionExperience} from '../../backend/src/domain/progression/position-allocation.ts';
import {LINEUP_XP_MODE,LINEUP_XP_POLICY,LINEUP_XP_VERSION} from './diagnostic-feed.mjs';
import {patchKnockout,patchLifecycle,patchRuntime} from './diagnostic-shadow.mjs';

test('a score-only match credits both starting XIs once, using the role fielded',async t=>{
 const source=new URL('../economy-v2-standalone/',import.meta.url);
 const directory=await mkdtemp(new URL('../.ecov2-lineup-test-',import.meta.url).pathname);
 const shadow=pathToFileURL(directory+'/');
 t.after(()=>rm(shadow,{recursive:true,force:true}));
 await cp(source,shadow,{recursive:true});
 const manifest=JSON.parse(await readFile(new URL('manifest.json',source),'utf8'));
 manifest.version=LINEUP_XP_VERSION;
 await writeFile(new URL('config.js',shadow),'globalThis.ECOV2_CONFIG_JSON = '+JSON.stringify(JSON.stringify(manifest))+';\n');
 for(const [name,patch] of Object.entries({'runtime.mjs':patchRuntime,'lifecycle.js':patchLifecycle,'knockout-adapter.mjs':patchKnockout})){
  const file=new URL(name,shadow);
  await writeFile(file,patch(await readFile(file,'utf8'),true));
 }
 const {dispatchSynthetic,replaySynthetic}=await import(new URL('runtime.mjs',shadow));
 const {digest}=await import(new URL('genesis.mjs',shadow));
 const {initializeSynthetic,syntheticDraw}=await import(new URL('canonical-adapters.mjs',shadow));
 const C=globalThis.ECOV2,scope='synthetic-CC-only',seed=52841542,season=1,day=8;
 const clubs=['home','away'].map(id=>({id,active:true,management:'AI',cash:50000000n,held:0n,debt:0n}));
 const players=[],roles=new Map();
 for(const {id:club} of clubs){
  for(const [slot,role] of C.config.formation.entries()){
   const numericId=players.length+1,id='p'+String(numericId).padStart(2,'0');
   const alternate=club==='home'&&slot===0;
   const player={id,numericId,active:true,registered:true,available:true,age:24,
    owner:club,sportingClub:club,contract:{annual:55000n,startSeason:1,endSeason:2},
    primaryRole:alternate?'ST':role,secondaryRoles:alternate?[role]:[],
    initialSuitability:52,developmentAptitude:55,growthSlowdownAge:28,progressionIdentity:'test:'+numericId,
    attributes:Object.fromEntries(ATTRIBUTES.map(key=>[key,52]))};
   player.privateProgression=await initializeSynthetic(player,{originGeneration:'test',playerId:numericId},seed);
   players.push(player);
   roles.set(id,role);
  }
 }
 const bench={...players[0],id:'zz-bench',numericId:23,primaryRole:'ST',secondaryRoles:[],progressionIdentity:'test:23'};
 bench.privateProgression=await initializeSynthetic(bench,{originGeneration:'test',playerId:23},seed);
 players.push(bench);
 const fixture={id:'match',scope,season,day,home:'home',away:'away',mode:'regulation',neutral:false};
 const initial={scope,version:LINEUP_XP_VERSION,seed,season,day,revision:0,lastAt:C.instant(season,day),lastOrder:0,
  clubs,players,fixtures:[fixture],pending:[],auctions:[],offers:[],negotiations:[],accrued:[],
  indemnities:[],claims:[],rights:[],results:[],otherPaymentDeadlines:[],receipts:{}};
 const event={id:'record-match',scope,seed,kind:'RECORD_RESULT',actor:'SYSTEM',fixture:fixture.id,
  at:C.instant(season,day,18*3600000),order:1,expectedRevision:0};
 const baseline=await digest(initial);
 const applied=await dispatchSynthetic(initial,event);
 assert.equal(applied.status,'APPLIED',applied.reason);
 assert.equal(await digest(initial),baseline);
 assert.equal(applied.state.results.length,1);
 const [receipt]=applied.state.results;
 assert.equal(receipt.diagnosticMode,LINEUP_XP_MODE);
 assert.equal(receipt.ordinarySportingXP,LINEUP_XP_POLICY);
 assert.equal(receipt.playedMinutes,null);
 assert.equal(receipt.individualAppearances,null);
 const rules=createNumericalProgressionRuleset(),draw=syntheticDraw(seed,'progression-state');
 for(const after of applied.state.players){
  const before=players.find(p=>p.id===after.id),role=roles.get(after.id);
  if(!role){assert.deepEqual(after,before);continue;}
  const budget=seasonProgressionBudgets(before.initialSuitability,before.developmentAptitude,
   before.age,before.primaryRole,before.growthSlowdownAge).sporting;
  const {allocated}=allocatePositionExperience(Math.round(budget/25),before.attributes,role,PROGRESSION_ROLE_WEIGHTS);
  const expected=await applyAttributeXP(before.attributes,before.privateProgression,allocated,rules,draw);
  assert.notDeepEqual(after.privateProgression,before.privateProgression);
  assert.deepEqual(after.privateProgression,expected.state);
  assert.deepEqual(after.attributes,expected.attributes);
 }
 const committed=await digest(applied.state);
 assert.equal((await replaySynthetic(initial,[event,event],committed)).status,'MATCH');
 await assert.rejects(dispatchSynthetic(applied.state,{...event,id:'another-command',order:2,expectedRevision:1}),/fixture identity/);
 assert.equal(await digest(applied.state),committed);
});
