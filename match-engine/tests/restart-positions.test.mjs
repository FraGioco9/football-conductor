import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-deterministic-compat';
import {INITIAL_PLAYERS} from '../src/player-movement.mjs';
import {createModernSessionFromSelection} from '../src/canonical-scenario.mjs';
import {planNativeAimedRestartImpulse,planNativeAimedThrowImpulse} from '../src/native-restart-policy.mjs';
import {RESTART_CIRCLE_M,chooseRestartDelivery,planReleasedTaker,planRestartApproach,planRestartTargets,planWaitingThrower,
 restartPositionsLawful,restartTakerBehindBall} from '../src/restart-positions.mjs';
await R.init();

const formation=polarity=>INITIAL_PLAYERS.map(p=>({id:p.id,team:p.team,role:p.role,x:polarity*p.x,y:p.y}));
const baseOf=players=>Object.fromEntries(players.map(p=>[p.id,{x:p.x,y:p.y}]));
const spots=(team,polarity)=>{
 const dir=(team==='home'?1:-1)*polarity;
 return [['kickoff',{x:0,y:0,z:.11},team+'-10'],['goal-kick',{x:-dir*47,y:5.5,z:.11},team+'-1'],
  ...[1,-1].flatMap(side=>[['corner',{x:dir*51.9,y:side*33.4,z:.11},team+'-11'],
   ['throw-in',{x:dir*20,y:side*33.9,z:.11},team+'-8'],['throw-in',{x:0,y:side*33.9,z:.11},team+'-8']])];
};

test('The planned places are lawful for every restart, team, end and side of the pitch',()=>{
 for(const polarity of [1,-1])for(const team of ['home','away'])for(const [kind,spot,takerId] of spots(team,polarity)){
  const players=formation(polarity),request={kind,team,takerId,spot,players,attackPolarity:polarity};
  const targets=planRestartTargets({...request,base:baseOf(players)});
  assert.equal(Object.keys(targets).length,21);
  const placed=players.map(p=>({...p,...(p.id===takerId?spot:targets[p.id])}));
  assert.ok(placed.every(p=>p.id===takerId||Math.abs(p.x)<=52.06&&Math.abs(p.y)<=33.56),kind+' stays on the pitch');
  assert.ok(restartPositionsLawful({...request,players:placed,marginM:.1}),[kind,team,polarity].join());
  // Players standing in each other's place cannot settle.
  const spacing=Math.min(...placed.flatMap((p,i)=>placed.slice(i+1).map(q=>Math.hypot(p.x-q.x,p.y-q.y))));
  assert.ok(spacing>.8,kind+' spacing '+spacing);
 }
});

test('One player standing where the law forbids it holds the restart',()=>{
 const check=(kind,spot,takerId,id,at)=>restartPositionsLawful({kind,team:'home',takerId,spot,attackPolarity:1,
  players:[{id:takerId,team:'home',...spot},{id,team:id.split('-')[0],...at}]});
 const centre={x:0,y:0},corner={x:51.9,y:33.4},goalKick={x:-47,y:5.5};
 assert.equal(check('kickoff',centre,'home-10','away-10',{x:9.1,y:0}),false);
 assert.equal(check('kickoff',centre,'home-10','away-10',{x:RESTART_CIRCLE_M,y:0}),true);
 assert.equal(check('kickoff',centre,'home-10','home-9',{x:.2,y:9}),false,'team-mate in the opposing half');
 assert.equal(check('kickoff',centre,'home-10','home-9',{x:-1,y:3}),true);
 assert.equal(check('corner',corner,'home-11','away-4',{x:46,y:28}),false);
 assert.equal(check('corner',corner,'home-11','home-4',{x:46,y:28}),true);
 assert.equal(check('goal-kick',goalKick,'home-1','away-9',{x:-37,y:0}),false);
 assert.equal(check('goal-kick',goalKick,'home-1','away-9',{x:-37,y:20.5}),true);
 assert.equal(check('goal-kick',goalKick,'home-1','home-4',{x:-40,y:0}),true,'team-mates may stay in the area');
 assert.equal(check('throw-in',{x:0,y:34},'home-8','away-8',{x:0,y:32.5}),false);
});

test('The taker aims at a real team-mate and the kick leaves towards that player',()=>{
 for(const polarity of [1,-1])for(const team of ['home','away'])for(const [kind,spot,takerId] of spots(team,polarity)){
  const start=formation(polarity),targets=planRestartTargets({kind,team,takerId,spot,players:start,base:baseOf(start),attackPolarity:polarity});
  const players=start.map(p=>({...p,...(p.id===takerId?spot:targets[p.id])}));
  for(let tick=0;tick<40;tick++){
   const placement={kind,assignedTeam:team,takerId,spot,tick};
   const delivery=chooseRestartDelivery({placement,players,attackPolarity:polarity});
   assert.deepEqual(chooseRestartDelivery({placement,players:[...players].reverse(),attackPolarity:polarity}),delivery,'same choice in any player order');
   const mate=players.find(p=>p.id===delivery?.recipientId);
   assert.ok(mate&&mate.team===team&&mate.id!==takerId&&mate.role!=='goalkeeper',kind);
   const impulse=kind==='throw-in'?planNativeAimedThrowImpulse({target:delivery.target,origin:{...spot,z:1.8},velocity:{x:0,y:0,z:0},massKg:.43}):planNativeAimedRestartImpulse({delivery,spot,velocity:{x:0,y:0,z:0},massKg:.43,rollDecelerationMps2:.8});
   const dx=mate.x-spot.x,dy=mate.y-spot.y;
   assert.ok(Math.abs(impulse.x*dy-impulse.y*dx)<1e-9*Math.hypot(dx,dy)&&impulse.x*dx+impulse.y*dy>0,kind+' direction');
   assert.equal(delivery.style==='throw',kind==='throw-in');
   if(kind!=='throw-in')assert.ok(delivery.style==='long'?impulse.z>1:impulse.z<=.05,kind+' '+delivery.style);
  }
 }
});

test('A corner taker lines up behind the ball for every delivery and never kicks it into himself',()=>{
 for(const polarity of [1,-1])for(const team of ['home','away'])for(const [kind,spot,takerId] of spots(team,polarity)){
  if(kind!=='corner')continue;
  const {direction,runUpM}=planRestartApproach({kind,team,spot,attackPolarity:polarity});
  const behind={x:spot.x-direction.x*runUpM,y:spot.y-direction.y*runUpM},ahead={x:spot.x+direction.x*runUpM,y:spot.y+direction.y*runUpM};
  assert.ok(Math.abs(behind.x)<=52.5&&Math.abs(behind.y)<=34,'the run-up fits beside the line');
  const start=formation(polarity),targets=planRestartTargets({kind,team,takerId,spot,players:start,base:baseOf(start),attackPolarity:polarity});
  const players=start.map(p=>({...p,...(p.id===takerId?spot:targets[p.id])}));
  for(let tick=0;tick<20;tick++){
   const delivery=chooseRestartDelivery({placement:{kind,assignedTeam:team,takerId,spot,tick},players,attackPolarity:polarity});
   assert.equal(restartTakerBehindBall({taker:behind,ball:spot,delivery}),true);
   assert.equal(restartTakerBehindBall({taker:ahead,ball:spot,delivery}),false);
  }
 }
});

test('The taker who has played the ball never walks into it',()=>{
 const base={x:-20,y:0};
 for(let angle=0;angle<360;angle+=15)for(const distance of [.4,1.5,4])for(const velocity of [{x:0,y:0},{x:6,y:0},{x:-3,y:3}]){
  const ball={x:0,y:0},taker={x:distance*Math.cos(angle*Math.PI/180),y:distance*Math.sin(angle*Math.PI/180)};
  const target=planReleasedTaker({taker,ball,velocity,base});
  const dx=target.x-taker.x,dy=target.y-taker.y,length=Math.hypot(dx,dy);
  const t=length?Math.max(0,Math.min(1,-(taker.x*dx+taker.y*dy)/length**2)):0;
  const nearest=Math.hypot(taker.x+t*dx,taker.y+t*dy);
  assert.ok(nearest>=Math.min(distance*.7,2.4),[angle,distance,velocity.x,nearest].join());
 }
});

// #963 (2026-12-29): firmer passes changed the course of every match; these two
// games have goal kicks, throw-ins and a corner in their first two and a half minutes.
test('In the 11v11 every restart is taken only from lawful positions, goal kicks by the goalkeeper',()=>{
 const seen={},again=[],lost=[];
 for(const [side,variantIndex] of [['home',2],['away',1]]){
  const session=createModernSessionFromSelection(R,'full-field-native',{side,variantIndex});
  let state=session.snapshot(),pending=null,taken=null;
  while(state.tick<9000&&state.phase!=='full-time'){
   state=state.phase==='dead-ball-awaiting-native-restart'?session.placeRestart():
    state.phase==='dead-ball-placed-awaiting-native-take'?session.advanceRestart():session.step();
   const touch=state.referee?.lastVerifiedTouch;
   if(taken&&touch?.playerId&&touch.tick>taken.tick+3){if(touch.playerId===taken.takerId)again.push(taken.kind);taken=null;}
   if(taken?.kind==='corner'&&state.phase!=='second-half'&&state.phase!=='first-half'&&state.tick-taken.tick<30)lost.push(state.tick);
   if(state.phase==='dead-ball-placed-awaiting-native-take'){pending={placement:state.physicalRestart,players:state.players};continue;}
   if(!pending)continue;
   const {placement,players}=pending;pending=null;
   if(!placement?.spot)continue;
   const {kind,assignedTeam:team,takerId,spot,attackPolarity=1}=placement;
   seen[kind]=(seen[kind]??0)+1;taken={kind,takerId,tick:state.tick};
   // The last frame before the ball was played: a tenth of a metre at most is walked in one tick.
   if(kind!=='throw-in')assert.ok(restartPositionsLawful({kind,team,takerId,spot,players,attackPolarity,marginM:-.13}),kind+' at '+state.tick);
   assert.equal(kind==='goal-kick',players.find(p=>p.id===takerId).role==='goalkeeper',kind+' taker');
  }
 }
 assert.ok((seen['goal-kick']??0)>0&&Object.values(seen).reduce((a,b)=>a+b,0)>=4,JSON.stringify(seen));
 assert.deepEqual(again,[],'nobody plays his own restart twice');
 assert.deepEqual(lost,[],'corners stay on the pitch');
});

test('The thrower opens the way out for an opponent shut in beside the ball, and otherwise waits behind it',()=>{
 // Taken from a full match: ball by the corner flag, home-6 between it, the goal line and the thrower.
 for(const sx of [1,-1])for(const sy of [1,-1])for(const [team,taker,shut] of [['away','away-8','home-6'],['home','home-8','away-6']]){
  const at=(x,y)=>({x:x*sx,y:y*sy}),spot={...at(51.354,33.89),z:.11},placement={kind:'throw-in',assignedTeam:team,takerId:taker,tick:100,spot};
  const body=(id,x,y)=>({id,team:id.split('-')[0],role:'midfielder',...at(x,y)});
  const plan=(tick,...players)=>planWaitingThrower({placement,players:[body(taker,51.35,32.29),...players],tick});
  const opened=plan(101,body(shut,51.65,33.25));
  assert.ok(Math.abs(opened.x)<=49&&Math.hypot(opened.x-spot.x,opened.y-spot.y)>2.2,'the thrower stayed in the way');
  assert.ok(Math.hypot(opened.x-51.65*sx,opened.y-33.25*sy)>2.2,'no lane for a body');
  // Nobody there, or only a team-mate: he waits just behind the ball.
  const mate=body(shut,51.65,33.25);mate.team=team;
  for(const waiting of [plan(101),plan(101,body(shut,47,33)),plan(101,mate)]){
   assert.ok(Math.abs(waiting.x-spot.x)<1e-9&&Math.abs(Math.abs(waiting.y-spot.y)-1.6)<1e-9);
  }
  // Away from the flag an opponent has room to leave; only if he does not, the thrower makes more.
  const open={...placement,spot:{...at(10,33.9),z:.11}},near=body(shut,10.8,33);
  const wait=tick=>planWaitingThrower({placement:open,players:[near],tick});
  assert.ok(Math.abs(wait(399).x-open.spot.x)<1e-9);
  assert.ok(Math.abs((wait(400).x-open.spot.x)*sx+2.4)<1e-9,'away from the opponent');
 }
});
