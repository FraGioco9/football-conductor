import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {carryPaceExerciseFinished,keeperSingleShotFinished,carryMovementLabIntent} from '../src/lab-exercise-policy.mjs';

test('SE-03C presentation is not imported by runtime or modern scenario modules',()=>{
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 for(const name of ['core.mjs','player-movement.mjs','canonical-tick.mjs','canonical-runtime.mjs','full-field-session.mjs','canonical-scenario.mjs','action-labs.mjs','movement-labs.mjs']){
  const source=read(name);
  assert.doesNotMatch(source,/['"](?:\.\/|\/__fc_match_engine__\/)lab\.mjs['"]/);
  assert.doesNotMatch(source,/\bdocument\.getElementById\(|\brequestAnimationFrame\(|\.showModal\(/);
 }
 for(const name of ['lab-exercise-policy.mjs','lab-observation.mjs']){
  assert.doesNotMatch(read(name),/\.applyImpulse\(|\.setTranslation\(|\.setLinvel\(|\.step\(|createEngine\(/);
 }
});

test('SE-03C observation-only stop boundaries preserve existing thresholds and never mutate input',()=>{
 const frame=Object.freeze({physicsTick:239,blockAudit:Object.freeze({shotTick:0})});
 const modern={fixtureId:'defender-1v1'};
 assert.equal(keeperSingleShotFinished(frame,modern),false);
 assert.equal(keeperSingleShotFinished({...frame,physicsTick:240},modern),true);
 const keeper={fixtureId:'keeper-1v1'},rebound={physicsTick:43,keeperShotAudit:{shotTick:1,reboundTick:20}};
 assert.equal(keeperSingleShotFinished(rebound,keeper),false);
 assert.equal(keeperSingleShotFinished({...rebound,physicsTick:44},keeper),true);
 assert.equal(carryPaceExerciseFinished({physicsTick:899},'change-pace'),false);
 assert.equal(carryPaceExerciseFinished({physicsTick:900},'change-pace'),true);
 assert.equal(carryPaceExerciseFinished({physicsTick:900},'brake'),false);
 assert.equal(carryMovementLabIntent('brake','home',179).stop,false);
 assert.equal(carryMovementLabIntent('brake','home',180).stop,true);
 assert.equal(frame.physicsTick,239);
});

test('UNI-03 modern transitive imports never reach the LAB page or test fixtures',()=>{
 const seen=new Set(),pending=['canonical-scenario.mjs'];
 while(pending.length){
  const name=pending.pop();
  if(seen.has(name))continue;
  seen.add(name);
  assert.notEqual(name,'lab.mjs');
  const source=readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
  assert.doesNotMatch(source,/['"][^'"]*tests\/fixtures\//);
  for(const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"]\.\/([a-zA-Z0-9._-]+\.mjs)['"]/g))
   pending.push(match[1]);
 }
 for(const name of ['canonical-runtime.mjs','canonical-tick.mjs','core.mjs','action-labs.mjs','movement-labs.mjs','full-field-session.mjs'])
  assert.ok(seen.has(name),name);
 const ui=readFileSync(new URL('../src/lab.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(ui,/archive/i,'the LAB has a single mode');
 assert.doesNotMatch(ui,/createEngine|createPlayerMovement/,'the page only drives the canonical session');
});

test('UNI-03 modern admission is enforced at the presentation boundary and only the validated adapter issues it',()=>{
 const read=name=>readFileSync(new URL('../src/'+name,import.meta.url),'utf8');
 const scenario=read('canonical-scenario.mjs'),runtime=read('canonical-runtime.mjs'),ui=read('lab.mjs');
 assert.match(scenario,/if\(!validated\.has\(descriptor\)\)throw new TypeError/);
 assert.match(scenario,/return createExclusiveModernSession\(RAPIER,descriptor\)/);
 assert.match(scenario,/assertFreshModernAdmission\(modernAdmission,descriptor\)/);
 assert.match(runtime,/session=constructAdmittedModernAdapter\(RAPIER,descriptor,admission\)/);
 assert.match(runtime,/record\.expected!==descriptor/);
 assert.match(runtime,/admissions\.delete\(admission\)/);
 assert.match(runtime,/session!==record\.session/);
 assert.match(runtime,/modernSessions\.add\(session\)/);
 assert.match(ui,/if\(!isAdmittedModernSession\(next\)\)/);
 assert.match(ui,/if\(!isAdmittedModernSession\(activeLab\)\)/);
 assert.match(runtime,/modernSessions\.delete\(boundSession\)/);
 assert.match(ui,/failModernSession\(error\)/);
 for(const name of ['action-labs.mjs','movement-labs.mjs','full-field-session.mjs','core.mjs'])
  assert.doesNotMatch(read(name),/\bcreateExclusiveModernSession\s*\(/);
});
