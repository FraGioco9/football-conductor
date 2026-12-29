import test from 'node:test';
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import {createModernSessionFromSelection,describeModernScenario} from '../src/canonical-scenario.mjs';
import {advanceDangerousAttack,DANGEROUS_ATTACK_MAX_TICKS,drawOpeningTeam,matchClockPolicy,
 MATCH_HALF_TICKS,MIN_MATCH_HALF_TICKS,RESTART_ALLOWANCE_TICKS} from '../src/match-clock-policy.mjs';

await RAPIER.init();

function play(input){
 const session=createModernSessionFromSelection(RAPIER,'full-field-native',input),seen=[];
 try{
  let x=session.snapshot();
  while(x.phase!=='full-time'){
   assert.ok(x.tick<20000,'the match must finish');
   assert.notEqual(x.phase,'diagnostic-clock-blocked');
   if(x.phase==='dead-ball-placed-awaiting-native-take'){
    const placed=x.physicalRestart;x=session.advanceRestart();
    if(x.phase!=='dead-ball-placed-awaiting-native-take')seen.push({kind:placed.periodRestart??placed.kind,team:placed.assignedTeam});
   }else x=x.phase==='opening-awaiting-native-placement'?session.placeOpening():
    x.phase==='dead-ball-awaiting-native-restart'?session.placeRestart():
    x.phase==='half-time-awaiting-native-restart'?session.placeSecondHalf():session.step();
  }
  return {seen,periods:x.a3ClockComparison.state.periodReceipts,score:x.provisionalScore,tick:x.tick};
 }finally{session.dispose();}
}

test('RULES-CLOCK the opening draw is repeatable and even',()=>{
 let home=0;
 for(let i=0;i<4000;i++){
  const team=drawOpeningTeam('match-'+i);
  assert.equal(drawOpeningTeam('match-'+i),team);
  home+=team==='home';
 }
 assert.ok(home>1880&&home<2120,`home drawn ${home} of 4000`);
 assert.throws(()=>drawOpeningTeam(''),TypeError);
});

test('RULES-CLOCK one versioned policy covers every restart, for both teams alike',()=>{
 const policy=matchClockPolicy();
 assert.equal(policy.secondPeriodTicks,MATCH_HALF_TICKS);
 assert.equal(MATCH_HALF_TICKS,45*60*60);
 assert.deepEqual(Object.keys(RESTART_ALLOWANCE_TICKS).sort(),
  ['corner','free-kick','goal-kick','indirect-free-kick','kickoff','throw-in']);
 for(const bad of [0,MIN_MATCH_HALF_TICKS-1,MATCH_HALF_TICKS+1,1800.5])assert.throws(()=>matchClockPolicy(bad),RangeError);
});

test('RULES-CLOCK a dangerous attack keeps its start and ends when lost or cleared',()=>{
 const players=[{id:'home-10',team:'home'},{id:'away-10',team:'away'}];
 const at=(previous,tick,x,playerId,attackPolarity=1)=>advanceDangerousAttack(previous,{tick,players,attackPolarity,
  ball:{position:{x,y:0,z:0.11}},control:playerId?{kind:'controlled',playerId}:{kind:'loose',playerId:null}});
 assert.equal(at(null,1,40,null),null,'nobody has controlled the ball yet');
 let a=at(null,10,10,'home-10');
 assert.equal(a.threat,null,'midfield possession is not dangerous');
 a=at(a,20,30,'home-10');
 assert.equal(a.threat.startedAtTick,20);
 const b=at(a,30,44,null);
 assert.equal(b.threat,a.threat,'a loose ball or shot is still the same attack');
 assert.equal(at(b,40,44,'away-10').threat,null,'the defenders won it');
 assert.equal(at(b,40,5,null).threat,null,'the ball left the danger area');
 assert.equal(at(null,50,-40,'home-10',-1).threat.startedAtTick,50,'after the change of ends');
 assert.equal(at(null,50,40,'home-10',-1).threat,null);
});

test('RULES-CLOCK a match is asked for explicitly and only on the full field',()=>{
 const staged=describeModernScenario('full-field-native',{side:'home',variantIndex:0});
 assert.equal('matchHalfTicks' in staged,false,'the staged LAB situation is unchanged');
 assert.equal(describeModernScenario('full-field-native',{side:'home',variantIndex:0,matchHalfTicks:1800}).matchHalfTicks,1800);
 assert.throws(()=>describeModernScenario('full-field-native',{side:'home',variantIndex:0,matchHalfTicks:10}),RangeError);
 assert.throws(()=>describeModernScenario('action:dribble-1v1',{side:'home',variantIndex:0,matchHalfTicks:1800}),RangeError);
});

// Two whole matches with very short halves, one for each result of the draw.
for(const [variantIndex,first,second,matchHalfTicks] of [[0,'home','away',1800],[17,'away','home',2000]])
 test(`RULES-CLOCK ${first} opens, ${second} starts the second half, and the match reaches full time`,{timeout:120000},()=>{
  assert.equal(drawOpeningTeam('full-field-native|home|'+variantIndex),first);
  const match=play({side:'home',variantIndex,matchHalfTicks});
  assert.deepEqual(match.seen[0],{kind:'opening',team:first});
  assert.deepEqual(match.seen.find(r=>r.kind==='second-half'),{kind:'second-half',team:second});
  assert.equal(match.periods.length,2);
  for(const period of match.periods){
   assert.equal(period.nominalTicks,matchHalfTicks);
   assert.equal(period.initialAnnouncedMinutes,Math.floor((period.qualifyingLossTicks-period.additionalRecoveryLossTicks)/3600+0.5));
   assert.ok(period.sportingTicks>=period.minimumTargetTicks,'never whistled early');
   assert.ok(period.sportingTicks<=period.minimumTargetTicks+DANGEROUS_ATTACK_MAX_TICKS+1,'a late attack is bounded');
  }
  // In this match the last attack is allowed to finish past the time (variant
  // 17 since #963, 2026-12-29: the earlier ones now end with no attack under way).
  if(variantIndex===17)assert.ok(match.periods[1].sportingTicks>match.periods[1].minimumTargetTicks+60);
 });
