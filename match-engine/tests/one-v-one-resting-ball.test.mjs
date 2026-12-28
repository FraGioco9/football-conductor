import test from 'node:test';
import assert from 'node:assert/strict';
import {planNativeOpposedCarryMotion} from '../src/isolated-dribble-touches.mjs';
import {isRestingGroundBall,bodyScreensBall,nativeLineBallBodyLimits,nativeStepOffBallTarget,planNativeFootballMovement} from '../src/native-team-movement.mjs';
import {nativeCarryActionGeometry} from '../src/player-ball-uniform-autonomous-action.mjs';

const at=(id,team,x,y,vx=0,vy=0)=>({id,team,role:'player',x,y,vx,vy,facingRad:0});
const still={x:0,y:0,z:0},ball={x:0,y:0,z:.11};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

test('only a slow ball on the ground counts as resting',()=>{
 assert.equal(isRestingGroundBall(ball,still),true);
 assert.equal(isRestingGroundBall(ball,{x:2,y:0,z:0}),false);
 assert.equal(isRestingGroundBall({...ball,z:1},still),false);
});

test('a body screens the ball only from between it and the opponent',()=>{
 const opponent={x:1,y:0};
 assert.equal(bodyScreensBall({x:.4,y:0},opponent,ball),true);
 assert.equal(bodyScreensBall({x:-.4,y:0},opponent,ball),false);
 assert.equal(bodyScreensBall({x:.4,y:.6},opponent,ball),false);
});

test('a pressed holder turns to a resting ball and plays it away from the opponent, both ways round',()=>{
 for(const attack of [1,-1]){
  const team=attack===1?'home':'away',other=attack===1?'away':'home';
  const args={player:at('a',team,0,attack*.4),opponent:at('b',other,0,attack*1.0),ball,velocity:still,attackPolarity:1};
  const motion=planNativeOpposedCarryMotion({...args,contestRestingBall:true});
  assert.equal(motion.faceBall,true);
  assert.ok(distance(motion.target,args.opponent)>distance(ball,args.opponent));
  // The historical diagnostic path keeps its recorded behaviour.
  assert.equal(planNativeOpposedCarryMotion(args)?.faceBall,undefined);
 }
});

test('a ball under the body is stepped off, never waited over',()=>{
 const player=at('a','home',0,.05),opponent=at('b','away',0,1);
 const {target}=planNativeOpposedCarryMotion({player,opponent,ball,velocity:still,contestRestingBall:true});
 assert.ok(distance(target,ball)>=.36);
});

test('a player with room keeps the ball instead of clearing it, on either side',()=>{
 for(const attack of [1,-1]){
  const wide={ball:{x:attack*38,y:25},velocity:still,attack,liveRanking:true,playerId:'a',tick:1};
  assert.equal(nativeCarryActionGeometry({...wide,nearestOpponentM:1.0}),false);
  assert.equal(nativeCarryActionGeometry({...wide,nearestOpponentM:2.5}),true);
  assert.equal(nativeCarryActionGeometry({...wide,nearestOpponentM:2.5,velocity:{x:9,y:0}}),false);
  assert.equal(nativeCarryActionGeometry({...wide,nearestOpponentM:2.5,liveRanking:false}),false);
 }
});

test('a player standing right over a resting ball steps off it while the rival waits',()=>{
 const runner=at('a','home',0,.05),rival=at('b','away',0,1.6);
 const step=nativeStepOffBallTarget(runner,rival,ball);
 assert.ok(distance(step,ball)>=.36);
 const plan=planNativeFootballMovement([runner,rival],ball,still,null,[],1,{contestRestingBall:true});
 assert.ok(distance(plan.a.target,ball)>=.36);
});

test('a ball resting on a line can be reached by stepping onto that line, no further',()=>{
 for(const spot of [{x:10,y:34},{x:10,y:-34},{x:52.4,y:12},{x:-52.4,y:-12}]){
  const resting={...spot,z:.11},sx=Math.sign(spot.x),sy=Math.sign(spot.y);
  const runner=at('a','home',spot.x-(Math.abs(spot.x)>50?sx:0),spot.y-(Math.abs(spot.y)>30?sy:0));
  const rival=at('b','away',runner.x-3*sx,runner.y-3*sy);
  const args=[[runner,rival],resting,still,null,[],1];
  const {target}=planNativeFootballMovement(...args,{contestRestingBall:true}).a;
  assert.ok(distance(target,resting)<.38,'out of reach at '+JSON.stringify(spot));
  assert.ok(Math.abs(target.x)<=52.5&&Math.abs(target.y)<=34);
  // A rolling ball and the historical planner keep the usual limits.
  for(const plan of [planNativeFootballMovement(...args),
   planNativeFootballMovement([runner,rival],resting,{x:2,y:0,z:0},null,[],1,{contestRestingBall:true})])
   for(const id of ['a','b'])if(plan[id])assert.ok(Math.abs(plan[id].target.x)<=51.99&&Math.abs(plan[id].target.y)<=33.49);
 }
});

test('there is no extra room beside a post or away from the lines',()=>{
 assert.equal(nativeLineBallBodyLimits({x:51,y:3.66},{x:52.4,y:3.5}),null);
 assert.equal(nativeLineBallBodyLimits({x:10,y:10},{x:10,y:10}),null);
});
