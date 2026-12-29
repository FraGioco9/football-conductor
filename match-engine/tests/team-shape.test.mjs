import test from 'node:test';
import assert from 'node:assert/strict';
import * as rapier from '@dimforge/rapier3d-deterministic-compat';
import {initializeRapier} from '../src/core.mjs';
import {createModernSessionFromSelection} from '../src/canonical-scenario.mjs';
import {FORMATION_LAYOUTS,createTeamShape,lineUp,planBlock,resolveFormations} from '../src/team-shape.mjs';
import {planNativeFootballMovement} from '../src/native-team-movement.mjs';
import {INITIAL_PLAYERS} from '../src/player-movement.mjs';

const RAPIER=await initializeRapier(rapier);
const NAMES=Object.keys(FORMATION_LAYOUTS),still={x:0,y:0};
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const spread=values=>Math.max(...values)-Math.min(...values);
const team=(places,name)=>Object.entries(places).filter(([id])=>id.startsWith(name+'-')).map(([,p])=>p);

test('three formations are available and only known ones are accepted',()=>{
 assert.deepEqual(NAMES,['4-3-3','4-4-2','3-5-2']);
 for(const layout of Object.values(FORMATION_LAYOUTS)){
  assert.equal(layout.length,10);
  for(const [depth,width] of layout)assert.ok(depth<0&&Math.abs(width)<34,'everybody kicks off in his own half');
  assert.ok(Math.abs(layout.reduce((sum,[,width])=>sum+width,0))<1e-9,'balanced left and right');
 }
 for(const input of [null,{},{home:'4-3-3'},{home:'4-3-3',away:'5-5-5'},{home:'4-3-3',away:'toString'},
  {home:'4-3-3',away:'4-4-2',extra:1}])assert.throws(()=>resolveFormations(input),RangeError);
 const {base}=createTeamShape();
 for(const p of INITIAL_PLAYERS)assert.deepEqual({x:base[p.id].x,y:base[p.id].y},{x:p.x,y:p.y},'the default is the line-up already in use');
});

test('every formation follows the ball, opens up with it and closes ranks without it',()=>{
 for(const home of NAMES)for(const away of NAMES)for(const attackPolarity of [1,-1]){
  const shape=createTeamShape({home,away});
  for(const x of [-40,-15,0,20,40])for(const y of [-28,0,28]){
   const ball={x,y},label=[home,away,attackPolarity,x,y].join(' ');
   const places=shape.places({ball,possessionTeam:'home',attackPolarity});
   assert.equal(Object.keys(places).length,20);
   const attack=team(places,'home'),defence=team(places,'away');
   for(const p of [...attack,...defence])assert.ok(Math.abs(p.x)<52.5&&Math.abs(p.y)<34,label);
   assert.ok(spread(attack.map(p=>p.y))>=35&&spread(attack.map(p=>p.y))<=45,label+' attacking width');
   assert.ok(spread(defence.map(p=>p.y))>=30&&spread(defence.map(p=>p.y))<=38,label+' defending width');
   assert.ok(spread(attack.map(p=>p.y))>spread(defence.map(p=>p.y)),label);
   for(const side of [attack,defence])for(const p of side)for(const q of side)
    if(p!==q)assert.ok(gap(p,q)>4,label+' nobody shares a place');
   // Nobody of the attacking team is sent beyond the last line, the ball and halfway.
   const own=attackPolarity,limit=Math.max(0,own*ball.x,...defence.map(p=>own*p.x));
   assert.ok(attack.every(p=>own*p.x<limit),label+' onside');
  }
  const at=x=>team(shape.places({ball:{x,y:0},possessionTeam:'home',attackPolarity}),'away').reduce((sum,p)=>sum+p.x,0);
  assert.ok(at(30)>at(0)&&at(0)>at(-30),'the block goes up and down with the ball');
  const across=y=>team(shape.places({ball:{x:0,y},possessionTeam:'home',attackPolarity}),'away').reduce((sum,p)=>sum+p.y,0);
  assert.ok(across(25)>across(0)&&across(0)>across(-25),'and across the pitch');
 }
});

test('places mirror for either team and either half',()=>{
 for(const name of NAMES){
  const shape=createTeamShape({home:name,away:name}),ball={x:17,y:9};
  const one=shape.places({ball,possessionTeam:'home',attackPolarity:1});
  const other=shape.places({ball:{x:-ball.x,y:ball.y},possessionTeam:'away',attackPolarity:1});
  const second=shape.places({ball:{x:-ball.x,y:ball.y},possessionTeam:'home',attackPolarity:-1});
  for(let shirt=2;shirt<=11;shirt++){
   const p=one['home-'+shirt];
   for(const q of [other['away-'+shirt],second['home-'+shirt]])assert.ok(Math.abs(p.x+q.x)<1e-9&&Math.abs(p.y-q.y)<1e-9,name+' '+shirt);
  }
 }
 const shape=createTeamShape();
 assert.throws(()=>shape.places({ball:{x:NaN,y:0}}),TypeError);
 assert.throws(()=>shape.places({ball:{x:0,y:0},attackPolarity:0}));
});

test('the block rule reads places only, so a made-up formation works too',()=>{
 const layout=[[-30,-20],[-30,20],[-28,0],[-22,-10],[-22,10],[-14,-20],[-14,0],[-14,20],[-6,-6],[-6,6]];
 const places=planBlock(layout,{ballU:0,ballV:0,attacking:false});
 assert.equal(places.filter(p=>p.lastLine).length,3);
 assert.ok(spread(places.map(p=>p.u))>=30&&spread(places.map(p=>p.v))>=30);
});

// Everybody stands exactly in his place; the ball carrier stands on the ball.
const stage=(formations,possessionTeam,ball,attackPolarity=1)=>{
 const places=createTeamShape(formations).places({ball,possessionTeam,attackPolarity});
 const players=INITIAL_PLAYERS.filter(p=>p.role!=='goalkeeper').map(p=>({...p,x:places[p.id].x,y:places[p.id].y,vx:0,vy:0}));
 const carrier=players.filter(p=>p.team===possessionTeam).sort((a,b)=>gap(a,ball)-gap(b,ball))[0];
 Object.assign(carrier,ball);
 const keepers=INITIAL_PLAYERS.filter(p=>p.role==='goalkeeper').map(p=>({...p,x:attackPolarity*p.x}));
 const control={kind:'controlled',playerId:carrier.id,team:possessionTeam};
 return {places,players,carrier,keepers,plan:(shape={possessionTeam,places},onBall=control)=>
  planNativeFootballMovement(players,ball,still,onBall,keepers,attackPolarity,{shape})};
};

test('with the ball two team-mates come to receive, one runs ahead and the rest keep their places',()=>{
 for(const name of NAMES)for(const polarity of [1,-1]){
  const ball={x:-6,y:4},{places,players,carrier,plan}=stage({home:name,away:'4-3-3'},'home',ball,polarity),plans=plan();
  const mates=players.filter(p=>p.team==='home'&&p!==carrier);
  assert.equal(mates.filter(p=>plans[p.id].support).length,2,name);
  const moved=mates.filter(p=>gap(plans[p.id].target,places[p.id])>.5);
  assert.ok(moved.length<=3,name+' '+moved.length);
  const runner=mates.filter(p=>!plans[p.id].support).sort((a,b)=>polarity*(plans[b.id].target.x-plans[a.id].target.x))[0];
  assert.ok(polarity*(plans[runner.id].target.x-ball.x)>=15,name+' forward run');
  for(const p of mates)assert.ok(gap(plans[p.id].target,ball)>=5,name+' nobody crowds the ball');
 }
});

test('without the ball one presses, one covers and the others guard their zones',()=>{
 for(const name of NAMES)for(const polarity of [1,-1]){
  const ball={x:8,y:-5},{places,players,plan}=stage({home:'4-3-3',away:name},'home',ball,polarity),plans=plan();
  const defence=players.filter(p=>p.team==='away');
  assert.equal(defence.filter(p=>gap(plans[p.id].target,ball)<4).length,1,name+' one presser');
  assert.ok(defence.filter(p=>gap(plans[p.id].target,ball)<8).length<=3,name+' no crowd');
  const marked=defence.map(p=>plans[p.id].markedOpponentId).filter(Boolean);
  assert.equal(new Set(marked).size,marked.length,name+' one man each');
  const zonal=defence.filter(p=>gap(plans[p.id].target,places[p.id])<=7+1e-9);
  assert.ok(zonal.length>=8,name+' '+zonal.length+' stay near their places');
  const line=zonal.filter(p=>places[p.id].lastLine);
  assert.ok(spread(line.map(p=>plans[p.id].target.x))<1e-9,name+' level last line');
 }
});

test('when the goalkeeper holds the ball his team opens up and nobody runs to him',()=>{
 const ball={x:-45,y:2},{players,plan,places}=stage({home:'4-4-2',away:'3-5-2'},'home',ball);
 const plans=plan({possessionTeam:'home',places},{kind:'controlled',playerId:'home-1',team:'home'});
 for(const p of players.filter(p=>p.team==='home'))assert.ok(gap(plans[p.id].target,ball)>=5,p.id);
});

test('the kick-off line-up moves outfielders only and leaves the taker on the ball',()=>{
 const staged=INITIAL_PLAYERS.map(p=>p.id==='home-10'?{...p,x:-.35,y:0}:p),line=lineUp(staged,{home:'3-5-2',away:'4-4-2'});
 const {base}=createTeamShape({home:'3-5-2',away:'4-4-2'});
 for(const p of line){
  const from=staged.find(q=>q.id===p.id);
  if(p.role==='goalkeeper'||p.id==='home-10')assert.equal(p,from);
  else assert.deepEqual([p.x,p.y,p.baseX,p.baseY],[base[p.id].x,base[p.id].y,base[p.id].x,base[p.id].y]);
 }
});

const session=(id,input)=>createModernSessionFromSelection(RAPIER,id,{side:'home',variantIndex:0,...input});
test('a match lines up in the chosen formations; LABs have none to choose',()=>{
 assert.throws(()=>session('duel-3v3',{formations:{home:'4-3-3',away:'4-4-2'}}),RangeError);
 assert.throws(()=>session('full-field-native',{formations:{home:'4-3-3',away:'9-0-1'}}),RangeError);
 const formations={home:'3-5-2',away:'4-4-2'},match=session('full-field-native',{matchHalfTicks:162000,formations});
 const frame=match.placeOpening();
 const {base}=createTeamShape(formations);
 // Only whoever stands near the centre circle moves for the kick-off (Law 8).
 const outside=INITIAL_PLAYERS.filter(p=>p.role!=='goalkeeper'&&Math.hypot(base[p.id].x,base[p.id].y)>10);
 assert.ok(outside.length>=12);
 const placed=frame.players.players??frame.players;
 for(const p of outside){
  const now=placed.find(q=>q.id===p.id);
  assert.ok(gap(now,base[p.id])<.5,p.id+' '+gap(now,base[p.id]).toFixed(2));
 }
});
