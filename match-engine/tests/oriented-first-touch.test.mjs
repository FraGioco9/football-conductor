import test from 'node:test';
import assert from 'node:assert/strict';
import {
 chooseReceivingDirection,clearsOwnLegs,openReceivingFacingPoint,planAerialDropFollow,planOpenAerialStance,planOpenReceivingStance
} from '../src/oriented-first-touch.mjs';

const receiver={id:'home-9',team:'home',x:0,y:0,facingRad:Math.PI/2};
const goalward={x:1,y:0};

test('free receiver goes towards goal and a blocked lane sends him around it',()=>{
 const free=chooseReceivingDirection({receiver,opponents:[],attackPolarity:1});
 assert.ok(free.x>.99&&Math.abs(free.y)<.01);
 const blocked=chooseReceivingDirection({receiver,opponents:[{x:3,y:0}],attackPolarity:1});
 assert.ok(Math.abs(blocked.y)>.2);
 assert.ok(chooseReceivingDirection({receiver,opponents:[],attackPolarity:-1}).x<-.99);
});

test('waiting stance is finite and the ball never has to cross the legs',()=>{
 const stance=planOpenReceivingStance({receiver,meeting:{x:.2,y:0},ballVelocity:{x:0,y:-8},direction:goalward});
 for(const v of [stance.target.x,stance.target.y])assert.ok(Number.isFinite(v));
 assert.equal(clearsOwnLegs({x:-.4,y:0},goalward),false);
 assert.equal(clearsOwnLegs({x:-.2,y:.4},goalward),true);
});

test('body opens half way between the ball and the wanted direction',()=>{
 const p=openReceivingFacingPoint({receiver,ball:{x:0,y:5},direction:goalward});
 assert.ok(Math.abs(Math.atan2(p.y,p.x)-Math.PI/4)<1e-9);
});

test('a ball arriving from behind is met beside its line',()=>{
 const t=planOpenAerialStance({drop:{x:0,y:0},ballVelocity:{x:9,y:0,z:-4},direction:goalward});
 const p=t.target??t;
 assert.ok(Math.abs(p.y)>.4&&Math.abs(p.x)<.1);
});

test('after an aerial control the player lets the ball pass, then follows it',()=>{
 const velocity={x:1.4,y:0,z:-1},plan=ball=>planAerialDropFollow({player:receiver,ball,velocity,direction:goalward});
 assert.deepEqual({...plan({x:-.4,y:.5,z:.9}).target},{x:0,y:0});
 const follow=plan({x:.4,y:.5,z:.5}).target;
 assert.ok(follow.x<0&&Math.abs(follow.y-.5)<1e-9);
 assert.equal(plan({x:.4,y:.1,z:.25}),null,'ordinary carry takes a low ball in front');
 assert.equal(plan({x:2,y:0,z:.9}),null,'out of reach');
 assert.equal(planAerialDropFollow({player:receiver,ball:{x:.4,y:.5,z:.5},velocity:{x:-1,y:0,z:0},direction:goalward}),null,'wrong way');
});
