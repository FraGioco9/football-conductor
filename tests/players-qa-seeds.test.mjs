import test from 'node:test';
import assert from 'node:assert/strict';
import {playerQaCohort,playerQaCohortFromArgs} from '../tools/players-qa-seeds.mjs';
test('LEG-02 QA cohorts preserve V1 and select an independent canonical V2',()=>{
 const old=playerQaCohort('v1'),current=playerQaCohort();
 assert.deepEqual(old.audit,['fa-official-trial-01','fa-audit-independent-02','fa-audit-independent-03']);
 assert.deepEqual(old.phase1,['fa-official-trial-01','fa-phase1-independent-02','fa-phase1-independent-03']);
 assert.equal(current.official,'fc-official-trial-02');
 assert.equal(current.audit[0],current.official);
 assert.equal(current.phase1[0],current.official);
 for(const key of ['audit','phase1']){
  assert.equal(new Set(current[key]).size,3);
  assert.ok(current[key].every(seed=>seed.startsWith('fc-')&&!old[key].includes(seed)));
  assert.ok(Object.isFrozen(current[key]));
 }
 assert.equal(playerQaCohortFromArgs(['--cohort','v1']),old);
 assert.throws(()=>playerQaCohortFromArgs(['--cohort']));
 assert.throws(()=>playerQaCohortFromArgs(['--cohort','v3']));
 assert.throws(()=>playerQaCohortFromArgs(['--cohort','v1','--cohort','v2']));
});
