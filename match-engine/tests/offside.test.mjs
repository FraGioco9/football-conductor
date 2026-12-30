import test from 'node:test';
import assert from 'node:assert/strict';
import {isOffsideOffence,judgeOffside,offsideExemptRestart,offsideLine,offsidePlayerIds,onsideLimits,withoutOffsideMates} from '../src/offside.mjs';
import {chooseRestartDelivery} from '../src/restart-positions.mjs';
import {planNativeFootballMovement,planNativeSupport} from '../src/native-team-movement.mjs';
import {createBasicMatchRefereeB05} from '../src/basic-match-referee-b05.mjs';

const at=(id,x,y=0)=>({id,team:id.split('-')[0],role:id.endsWith('-1')?'goalkeeper':'outfield',x,y,vx:0,vy:0,facing:0});
// Seen from the attacking side: the same scene for either team and either end.
const facing=(team,polarity,rows)=>{
 const direction=(team==='home'?1:-1)*polarity,rival=team==='home'?'away':'home';
 return rows.map(([mine,number,x,y=0])=>at((mine?team:rival)+'-'+number,direction*x,y));
};
const every=run=>{for(const team of ['home','away'])for(const polarity of [1,-1])run(team,polarity,(team==='home'?1:-1)*polarity);};
const DEFENCE=[[false,1,50],[false,5,30,-8],[false,4,33,8]];

test('the line is the furthest forward of halfway, ball and second-last opponent',()=>{
 every((team,attackPolarity,direction)=>{
  const line=(ballX,rows)=>offsideLine(team,{ball:{x:direction*ballX,y:0},players:facing(team,attackPolarity,rows),attackPolarity});
  assert.equal(line(10,DEFENCE),33);
  assert.equal(line(40,DEFENCE),40,'behind the ball is onside');
  assert.equal(line(-20,[[false,1,50],[false,5,-5],[false,4,-9]]),0,'nobody is offside in his own half');
  assert.equal(line(10,[[false,1,20],[false,5,45],[false,4,30]]),30,'the goalkeeper is an opponent like the others');
 });
});

test('only players beyond the line are offside, level is onside',()=>{
 every((team,attackPolarity,direction)=>{
  const players=facing(team,attackPolarity,[...DEFENCE,[true,8,10],[true,9,33],[true,10,33.5],[true,7,32]]),ball={x:direction*10,y:0};
  assert.deepEqual([...offsidePlayerIds(team,{ball,players,attackPolarity})],[team+'-10']);
  assert.deepEqual(withoutOffsideMates({id:team+'-8',team},ball,players,attackPolarity).map(p=>p.id),players.filter(p=>p.id!==team+'-10').map(p=>p.id),'opponents stay in the picture');
 });
});

test('the position counts when a team-mate plays the ball, the offence when the ball is touched',()=>{
 const scene={ball:{x:10,y:0},players:facing('home',1,[...DEFENCE,[true,8,10],[true,10,36]]),attackPolarity:1};
 const offside=judgeOffside('home-8','home',100,scene);
 assert.deepEqual([...offside.ids],['home-10']);
 const touch=(playerId,tick)=>({playerId,tick,team:playerId.split('-')[0]});
 assert.equal(isOffsideOffence(offside,touch('home-10',160)),true);
 assert.equal(isOffsideOffence(offside,touch('home-9',160)),false);
 assert.equal(isOffsideOffence(offside,touch('away-4',160)),false);
 assert.equal(isOffsideOffence(offside,touch('home-10',100)),false);
 assert.equal(isOffsideOffence(offside,undefined),false);
 assert.equal(judgeOffside('home-10','home',100,scene),null,'nobody is offside from his own touch');
 for(const kind of ['goal-kick','throw-in','corner'])assert.equal(offsideExemptRestart(kind),true,kind);
 for(const kind of ['kickoff','indirect-free-kick'])assert.equal(offsideExemptRestart(kind),false,kind);
});

test('an indirect free kick is never aimed at a team-mate in an offside position',()=>{
 every((team,attackPolarity,direction)=>{
  const players=facing(team,attackPolarity,[...DEFENCE,[true,8,20],[true,10,40,3],[true,9,28,2],[true,6,12,-4]]);
  const delivery=chooseRestartDelivery({placement:{kind:'indirect-free-kick',assignedTeam:team,takerId:team+'-8',spot:{x:direction*20,y:0},tick:1},players,attackPolarity});
  assert.notEqual(delivery.receiverId,team+'-10');
 });
});

test('team-mates looking for space stay behind the line, others are unchanged',()=>{
 every((team,attackPolarity,direction)=>{
  const players=facing(team,attackPolarity,[...DEFENCE,[true,8,28],[true,9,32.4,6],[true,10,31,-14]]),ball={x:direction*28,y:0};
  const limits=onsideLimits({ball,players,attackPolarity});
  assert.equal(limits[team],32.5);
  const opponents=players.filter(p=>p.team!==team&&p.role!=='goalkeeper'),player=players.find(p=>p.id===team+'-9');
  for(const runBeyond of [false,true]){
   const {target}=planNativeSupport({player,ball,opponents,attackPolarity,runBeyond,onsideLimit:limits[team]});
   assert.ok(direction*target.x<=32.5+1e-9,`${team} ${attackPolarity} ${runBeyond} ${target.x}`);
  }
  assert.deepEqual(planNativeSupport({player,ball,opponents,attackPolarity}),planNativeSupport({player,ball,opponents,attackPolarity,onsideLimit:Infinity}));
  const outfield=players.filter(p=>p.role!=='goalkeeper'),keepers=players.filter(p=>p.role==='goalkeeper');
  const plans=planNativeFootballMovement(outfield,ball,{x:0,y:0},{playerId:team+'-8',team},keepers,attackPolarity,{onside:limits});
  for(const p of outfield)if(p.team===team&&plans[p.id]?.kind?.startsWith('support'))assert.ok(direction*plans[p.id].target.x<=32.5+1e-9,p.id);
 });
});

test('the rule belongs to matches played by the current rules',()=>{
 assert.throws(()=>createBasicMatchRefereeB05({offsideRule:true}),TypeError);
 assert.equal(createBasicMatchRefereeB05({}).offsideIds(),null);
 assert.deepEqual([...createBasicMatchRefereeB05({sharedContactEvidence:true,offsideRule:true}).offsideIds()],[]);
});
