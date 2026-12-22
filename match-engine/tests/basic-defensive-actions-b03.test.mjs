// #628 ACTIONS-B03: first physical TACKLE and inbound INTERCEPTION
// ATTEMPTS only. No possession, ball recovery, or confirmed pass interception.
import test from 'node:test';
import assert from 'node:assert/strict';
import {INITIAL_PLAYERS,PLAYER_VERSION,PLAYER_MIN_SEPARATION_M} from '../src/player-movement.mjs';
import {STAGED_BALLS,stageDefender} from './fixtures/staged-lineups.mjs';
import {BASIC_DEFENSIVE_ACTION_VERSION,chooseBasicDefensiveAttempt} from '../src/basic-defensive-physical-actions-b03.mjs';
import {selectUniformAutonomousContactAction}
 from '../src/player-ball-uniform-autonomous-action.mjs';

function candidate(side,players,ball,active=[side+'-7'],started=active){
 return selectUniformAutonomousContactAction({
  tick:1,contactStarted:started,contactActive:active,
  playerFrame:{version:PLAYER_VERSION,tick:1,players},
  ballPosition:{x:ball.x,y:ball.y,z:0.11},
  ballVelocity:{x:ball.vx,y:ball.vy,z:ball.vz},
  ballRadiusM:0.11
 });
}
test('B03 selects distinct authentic physical TACKLE / INTERCEPTION intents on both teams',()=>{
 for(const kind of ['tackle','interception'])
  for(const side of ['home','away']){
   const ball=STAGED_BALLS[kind][side];
   const players=stageDefender(side,ball);
   assert.equal(players.length,22);
   assert.deepEqual(players.map(p=>p.id),INITIAL_PLAYERS.map(p=>p.id));
   for(let i=0;i<22;i++)for(let j=i+1;j<22;j++)
    assert.ok(Math.hypot(players[i].x-players[j].x,
     players[i].y-players[j].y)>=PLAYER_MIN_SEPARATION_M-1e-8);
   const defender=players.find(p=>p.id===side+'-7');
   const intent=chooseBasicDefensiveAttempt({
    actor:defender,players,ball,
    velocity:{x:ball.vx,y:ball.vy}
   });
   assert.equal(intent.kind,kind);
   assert.equal(intent.version,BASIC_DEFENSIVE_ACTION_VERSION);
   assert.equal(intent.actorId,side+'-7');
   assert.equal(intent.opponentId,(side==='home'?'away':'home')+'-10');
   assert.equal(intent.nativeRapierShoeStartRequired,true);
   assert.equal(intent.actualOpposingPlayerObserved,true);
   assert.equal(intent.tackleWon,false);
   assert.equal(intent.interceptionConfirmed,false);
   assert.equal(intent.officialPossession,false);
   const action=candidate(side,players,ball);
   assert.equal(action.action,kind);
   assert.equal(action.playerId,side+'-7');
   assert.equal(action.defensiveTarget.actorId,side+'-7');
   assert.equal(action.defensiveTarget.kind,kind);
   assert.equal(action.defensiveTarget.physicsTick,1);
   assert.equal(action.defensiveTarget.officialPossession,false);
   assert.equal(action.officialMatchAction,false);
   assert.equal(action.appliedByRapier,false);
   assert.ok(action.impulseNs.x*(side==='home'?1:-1)>0);
   assert.ok(action.impulseNs.z>0);
  }
});
test('B03 never invents a defensive action from velocity, proximity or absent native shoe START',()=>{
 const side='home',ball=STAGED_BALLS.tackle.home;
 const players=stageDefender(side,ball);
 assert.equal(candidate(side,players,ball,['home-7','away-10']),null);
 assert.equal(candidate(side,players,ball,[],[])?.action==='tackle',false);
 const wrongOpponent=players.map(p=>p.id==='away-10'?
   Object.freeze({...p,x:12,y:22}):p);
 assert.equal(chooseBasicDefensiveAttempt({
  actor:players.find(p=>p.id==='home-7'),players:wrongOpponent,
  ball,velocity:{x:ball.vx,y:ball.vy}
 }),null);
 const wrongSpeed=STAGED_BALLS.interception.home;
 assert.equal(chooseBasicDefensiveAttempt({
  actor:players.find(p=>p.id==='home-7'),players,ball:wrongSpeed,
  velocity:{x:2,y:0}
 }),null);
 const attacker=players.find(p=>p.id==='away-10');
 assert.equal(chooseBasicDefensiveAttempt({
  actor:attacker,players,ball,velocity:{x:0.2,y:0}
 }),null);
});
