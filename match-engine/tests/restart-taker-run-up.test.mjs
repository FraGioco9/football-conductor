import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayerMovement,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS} from '../src/player-movement.mjs';
import {createSmallSidedMovementSession} from '../src/small-sided-lab-scenarios.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from '../src/native-fundamental-mask.mjs';

const options={researchSmallSidedSituation:'full-field-native',researchSmallSidedSide:'home',
 researchCollectiveApproaches:true,researchSmallSidedBodyFeedback:true};

// The mover alone never touches the ball, so every approach here is a missed one.
function trace(profile,kind,spot,ticks){
 const mover=profile===null?createPlayerMovement(options):createPlayerMovement(options,
  createSmallSidedMovementSession(options,INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,profile,null),Object.freeze({}));
 const placement={kind,assignedTeam:'home',takerId:'home-10',tick:0,spot,deadBallPlacementOnly:true};
 let previous=mover.snapshot().players.find(p=>p.id==='home-10');const gaps=[];
 for(let tick=0;tick<ticks;tick++){
  const frame=mover.step(spot,null,null,{x:0,y:0,z:0},null,false,false,null,null,null,
   {tick,kind:'loose',officialPossession:false},placement,1);
  // Undisturbed bodies: every player is exactly where the mover put them.
  mover.reconcileSmallSidedNativeBodyResponse({tick:frame.tick,version:'me-628-native-physical-body-guard-v1',
   oneOriginalRapierWorld:true,evidenceSource:'native-rapier-solver-manifold',
   selectedColliderIds:frame.players.map(p=>p.id),lowerLegBallContacts:[],nativeOpposingTorsoPairs:[],
   bodies:frame.players.map(p=>({id:p.id,team:p.team,position:{x:p.x,y:p.y},velocity:{x:0,y:0},originalCanonicalDriftM:0}))});
  const taker=frame.players.find(p=>p.id==='home-10');
  assert.ok(Math.hypot(taker.x-previous.x,taker.y-previous.y)<.25,'taker jumped at tick '+tick);
  previous=taker;gaps.push(Math.hypot(taker.x-spot.x,taker.y-spot.y));
 }
 return gaps;
}
// Each return to the ball after walking at least one metre away from it.
function approaches(gaps){
 let count=0,away=true;
 for(const gap of gaps){if(gap>=1)away=true;else if(away&&gap<=.2){count++;away=false;}}
 return count;
}

test('A taker standing over a placed ball without kicking it walks back and tries again',()=>{
 for(const [kind,spot] of [['goal-kick',{x:-47,y:5.5,z:.11}],['kickoff',{x:0,y:0,z:.11}],['corner',{x:51.9,y:33.4,z:.11}]]){
  const gaps=trace(CANONICAL_BEHAVIOR_PROFILE,kind,spot,2400);
  assert.ok(approaches(gaps)>=3,kind+' approached '+approaches(gaps)+' times');
 }
});
test('Throw-ins and the historical mover keep standing at the ball as before',()=>{
 // Once there, they stay there: the gap to the ball no longer changes.
 for(const [profile,kind,spot] of [[CANONICAL_BEHAVIOR_PROFILE,'throw-in',{x:10,y:33.9,z:.11}],[null,'goal-kick',{x:-47,y:5.5,z:.11}]]){
  const waiting=trace(profile,kind,spot,1800).slice(-900);
  assert.ok(Math.max(...waiting)<1&&Math.max(...waiting)-Math.min(...waiting)<.05,kind);
 }
});
