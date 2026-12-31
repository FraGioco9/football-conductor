import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {ATTRIBUTES} from '../../backend/src/players-generator-core.mjs';
import {applyAttributeXP} from '../../backend/src/domain/progression/attribute-xp.ts';
import {createNumericalProgressionRuleset,seasonProgressionBudgets,PROGRESSION_ROLE_WEIGHTS} from '../../backend/src/domain/progression/numerical-rules.ts';
import {allocatePositionExperience} from '../../backend/src/domain/progression/position-allocation.ts';
import {LINEUP_XP_MODE,LINEUP_XP_POLICY,LINEUP_XP_VERSION} from './diagnostic-feed.mjs';
import {patchCore,patchDomain,patchKnockout,patchLifecycle,patchRuntime} from './diagnostic-shadow.mjs';

test('a managed day credits both starting XIs once and advances after the score is recorded',async t=>{
 const source=new URL('../economy-v2-standalone/',import.meta.url);
 const directory=await mkdtemp(new URL('../.ecov2-lineup-test-',import.meta.url).pathname);
 const shadow=pathToFileURL(directory+'/');
 t.after(()=>rm(shadow,{recursive:true,force:true}));
 await cp(source,shadow,{recursive:true});
 const manifest=JSON.parse(await readFile(new URL('manifest.json',source),'utf8'));
 manifest.version=LINEUP_XP_VERSION;
 await writeFile(new URL('config.js',shadow),'globalThis.ECOV2_CONFIG_JSON = '+JSON.stringify(JSON.stringify(manifest))+';\n');
 for(const [name,patch] of Object.entries({
  'core.js':patchCore,'domain.js':patchDomain,'runtime.mjs':patchRuntime,
  'lifecycle.js':patchLifecycle,'knockout-adapter.mjs':patchKnockout,
 })){
  const file=new URL(name,shadow);
  await writeFile(file,patch(await readFile(file,'utf8'),true));
 }
 const {advanceManagedDay,dispatchSynthetic,replaySynthetic}=await import(new URL('runtime.mjs',shadow));
 const {runManagedDay}=await import(new URL('policy.mjs',shadow));
 const {digest}=await import(new URL('genesis.mjs',shadow));
 const {initializeSynthetic,syntheticDraw}=await import(new URL('canonical-adapters.mjs',shadow));
 const C=globalThis.ECOV2,scope='synthetic-CC-only',seed=52841542,season=1,day=20;
 const clubs=['home','away'].map(id=>({id,active:true,management:'AI',cash:50000000n,held:0n,debt:0n}));
 const players=[],roles=new Map();
 for(const {id:club} of clubs){
  for(const [slot,role] of C.config.formation.entries()){
   const numericId=players.length+1,id='p'+String(numericId).padStart(2,'0');
   const alternate=club==='home'&&slot===0;
   const player={id,numericId,active:true,registered:true,available:true,age:24,
    owner:club,sportingClub:club,introduced:{season,day:1},
    contract:{annual:55000n,startSeason:1,startDay:1,endSeason:2},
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
  clubs,players,fixtures:[fixture],coverageByDay:[{day,complete:true,markers:[]}],pending:[],auctions:[],offers:[],negotiations:[],accrued:[],
  indemnities:[],claims:[],rights:[],results:[],otherPaymentDeadlines:[],receipts:{}};
 const baseline=await digest(initial);
 const missingResult=await advanceManagedDay(initial);
 assert.equal(missingResult.status,'BLOCKED');
 assert.match(missingResult.reason,/scheduled result evidence incomplete/);
 assert.equal(await digest(missingResult.state),baseline);
 const managed=await runManagedDay(initial,{reviewAt:C.instant(season,day,9*3600000),
  resultAt:C.instant(season,day,18*3600000)});
 assert.equal(managed.status,'COMPLETE',managed.reason);
 assert.equal(managed.state.day,day+1);
 assert.deepEqual(managed.commands.map(command=>command.kind),['RECORD_RESULT','ADVANCE_DAY']);
 assert.equal(managed.state.results.length,1);
 assert.equal(managed.state.accrued.length,players.length);
 assert.ok(managed.state.accrued.every(row=>row.units===C.wageUnits(55000n,1)));
 assert.notDeepEqual(managed.state.players.at(-1).privateProgression,bench.privateProgression);
 assert.equal(await digest(initial),baseline);

 const [event]=managed.commands;
 const applied=await dispatchSynthetic(initial,event);
 assert.equal(applied.status,'APPLIED',applied.reason);
 assert.deepEqual(applied.state.results,managed.state.results);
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
 const finalDigest=await digest(managed.state);
 assert.equal((await replaySynthetic(initial,[event,...managed.commands],finalDigest)).status,'MATCH');
 await assert.rejects(dispatchSynthetic(applied.state,{...event,id:'another-command',order:2,expectedRevision:1}),/fixture identity/);
 assert.equal(await digest(applied.state),committed);
});
