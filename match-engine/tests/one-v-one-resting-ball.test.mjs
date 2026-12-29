import test from 'node:test';
import assert from 'node:assert/strict';
import {planNativeOpposedCarryMotion} from '../src/isolated-dribble-touches.mjs';
import {isRestingGroundBall,bodyScreensBall,hasRoomBesideBall,nativeLineBallBodyLimits,nativeStepOffBallTarget,planNativeFootballMovement} from '../src/native-team-movement.mjs';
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

test('a ball in any corner can be reached with a boot, without standing over it',()=>{
 for(const sx of [1,-1])for(const sy of [1,-1])for(const [x,y] of [[52.15,33.6],[52.4,33.9],[52.5,33.5],[52.5,34]]){
  const corner={x:sx*x,y:sy*y,z:.11},{maxX=51.99,maxY=33.49}=nativeLineBallBodyLimits({x:sx*51.9,y:sy*33.4},corner)??{};
  assert.ok(maxX<=52.5&&maxY<=34);
  const gap=Math.hypot(x-Math.min(x,maxX),y-Math.min(y,maxY));
  assert.ok(gap>=.1&&gap<=.36,'corner gap '+gap+' at '+JSON.stringify(corner));
 }
});

test('the step off a ball by a line or in a corner stays on the pitch and off the ball',()=>{
 for(const sx of [1,-1])for(const sy of [1,-1])for(const [x,y] of [[52.15,33.6],[52.5,34],[10,33.9],[52.4,12]])
  for(const [ox,oy] of [[-1.2,0],[0,-1.2],[-.9,-.9]]){
   const resting={x:sx*x,y:sy*y,z:.11};
   const step=nativeStepOffBallTarget({x:sx*(x-.05),y:sy*(y-.05)},{x:sx*(x+ox),y:sy*(y+oy)},resting);
   const kept={x:Math.max(-51.99,Math.min(51.99,step.x)),y:Math.max(-33.49,Math.min(33.49,step.y))};
   assert.ok(distance(kept,resting)>=.36,JSON.stringify({resting,ox,oy,step}));
  }
});

test('a run-up without ground behind the ball is recognised by the lines only',()=>{
 assert.equal(hasRoomBesideBall({x:9.5,y:10},{x:10,y:10}),true);
 // Away from the lines he always keeps his own run-up, even a very short one.
 assert.equal(hasRoomBesideBall({x:9.9,y:10},{x:10,y:10}),true);
 assert.equal(hasRoomBesideBall({x:-52.6,y:34},{x:-52.13,y:33.61}),false);
 assert.equal(hasRoomBesideBall({x:-51.6,y:33.4},{x:-52.13,y:33.61}),true);
 // The way round behind this ball lies past the touchline: cut short, it would
 // leave him waiting beside the ball.
 assert.equal(hasRoomBesideBall({x:51.69,y:33.93},{x:52.01,y:33.66}),false);
});

test('a player always turns to a ball lying just past his usual limits',()=>{
 for(const s of [1,-1]){
  assert.deepEqual(nativeLineBallBodyLimits({x:s*51.8,y:s*33.4},{x:s*52.19,y:s*33.65}),{maxX:51.99,maxY:33.49});
  assert.deepEqual(nativeLineBallBodyLimits({x:s*10,y:s*33.2},{x:s*10,y:s*33.6}),{maxX:51.99,maxY:33.49});
 }
});

test('the ball holder may step onto the line too, never the opponent going to him',()=>{
 for(const [team,other] of [['home','away'],['away','home']]){
  const players=[at('a',team,51.97,33.49),at('b',other,51.7,31.7)],lineBall={x:51.97,y:33.77,z:.11};
  const plan=contestRestingBall=>planNativeFootballMovement(players,lineBall,still,
   {kind:'controlled',playerId:'a',team},[],1,{contestRestingBall});
  assert.equal(plan(true).a.kind,'carry-ball');
  assert.ok(plan(true).a.bodyLimits.maxY>33.49);
  assert.equal(plan(true).b.bodyLimits,undefined);
  assert.equal(plan(false).a.bodyLimits,undefined);
 }
});
