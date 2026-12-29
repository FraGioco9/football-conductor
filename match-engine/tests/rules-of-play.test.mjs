import test from 'node:test';
import assert from 'node:assert/strict';
import {cp,mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {BALL_RADIUS} from '../src/core.mjs';
import {resolveB05BoundaryRestart} from '../src/basic-match-referee-b05.mjs';
import {createNativeRestartMask,nativeRestartAllowed} from '../src/native-restart-policy.mjs';
import {planRestartTargets,restartPositionsLawful,chooseRestartDelivery} from '../src/restart-positions.mjs';
import {INITIAL_PLAYERS} from '../src/player-movement.mjs';
import {advanceBackPass,advanceKeeperHands,advanceRestartPhase,beginRestartPhase,defendingTeamAt,directGoalCounts,indirectFreeKick,isSecondTouch,undecidedTouchTeam} from '../src/rules-of-play.mjs';

const take={tick:100,type:'corner',team:'home',actorId:'home-7'};
const touch=(playerId,tick)=>({playerId,tick,team:playerId.split('-')[0]});

test('the taker may not play the ball again before somebody else touches it',()=>{
 let phase=beginRestartPhase(take);
 // Several contacts of the same kick are still one touch.
 phase=advanceRestartPhase(phase,{touchingIds:['home-7'],takerDistanceM:.4});
 assert.equal(isSecondTouch(phase,touch('home-7',101)),false);
 phase=advanceRestartPhase(phase,{touchingIds:[],takerDistanceM:1.4});
 assert.equal(isSecondTouch(phase,undefined),false);
 assert.equal(isSecondTouch(phase,touch('home-7',130)),true);
 assert.equal(isSecondTouch(phase,touch('home-8',130)),false);
 assert.equal(advanceRestartPhase(phase,{touchingIds:['home-7','away-3'],takerDistanceM:2}),null);
 assert.equal(isSecondTouch(null,touch('home-7',140)),false);
});

test('a goal straight from a restart counts only where the laws allow it',()=>{
 for(const kind of ['kickoff','corner','goal-kick'])assert.equal(directGoalCounts({kind,team:'home'},'home'),true,kind);
 for(const kind of ['throw-in','indirect-free-kick'])assert.equal(directGoalCounts({kind,team:'home'},'home'),false,kind);
 for(const kind of ['kickoff','corner','goal-kick','throw-in','indirect-free-kick'])assert.equal(directGoalCounts({kind,team:'home'},'away'),false,kind);
 // Into the opponents' goal it is a goal kick, into the taker's own a corner.
 const award=(side,lastTouchTeam)=>resolveB05BoundaryRestart({edge:'goal-line',side,intersection:{x:side*52.6,y:1,z:1},lastTouchTeam,attackPolarity:1});
 assert.deepEqual([award(1,'home').type,award(1,'home').team],['goal-kick','away']);
 assert.deepEqual([award(-1,'home').type,award(-1,'home').team],['corner','away']);
});

test('an undecided last touch gives the ball to the defending team',()=>{
 for(const polarity of [1,-1])for(const side of [1,-1]){
  const goalLine={axis:'x',side,intersection:{x:side*52.6,y:20,z:.11}},defenders=defendingTeamAt(goalLine,polarity);
  const award=resolveB05BoundaryRestart({edge:'goal-line',side,intersection:goalLine.intersection,lastTouchTeam:undecidedTouchTeam(goalLine,polarity),attackPolarity:polarity});
  assert.equal(award.type,'goal-kick');assert.equal(award.team,defenders);assert.equal(award.ready,true);
  const touchline={axis:'y',side:1,intersection:{x:side*30,y:34.1,z:.11}};
  const throwIn=resolveB05BoundaryRestart({edge:'touchline',side:1,intersection:touchline.intersection,lastTouchTeam:undecidedTouchTeam(touchline,polarity),attackPolarity:polarity});
  assert.equal(throwIn.type,'throw-in');assert.equal(throwIn.team,defenders);assert.equal(throwIn.ready,true);
 }
});

test('hands on a deliberate back-pass are punished only until somebody else plays the ball',()=>{
 const sent={tick:10,passerId:'home-4',keeperId:'home-1'};
 let pass=advanceBackPass(null,{sent,touchingIds:['home-4']});
 pass=advanceBackPass(pass,{touchingIds:['home-4']});pass=advanceBackPass(pass,{touchingIds:['home-1']});
 assert.deepEqual(pass,sent);
 assert.equal(advanceBackPass(pass,{touchingIds:['away-9']}),null);
});

test('a keeper who let the ball go may take it in his hands again only after somebody else touched it',()=>{
 for(const keeperId of ['home-1','away-1']){
  let hands=advanceKeeperHands(null,{tick:10,holderId:keeperId,touchingIds:[keeperId]});
  assert.deepEqual(hands,{keeperId,releaseTick:null});
  // A disputed contact neither proves a hold nor its end.
  assert.equal(advanceKeeperHands(hands,{tick:11,holderId:undefined,touchingIds:[]}),hands);
  hands=advanceKeeperHands(hands,{tick:12,holderId:null,touchingIds:[keeperId]});
  hands=advanceKeeperHands(hands,{tick:40,holderId:null,touchingIds:[]});
  assert.deepEqual(hands,{keeperId,releaseTick:12},'his own touches do not free his hands');
  assert.equal(advanceKeeperHands(hands,{tick:41,holderId:null,touchingIds:['away-9']}),null);
  assert.equal(advanceKeeperHands(hands,{tick:41,holderId:null,touchingIds:['home-4']}),null);
 }
});

test('an indirect free kick is taken where it happened, never inside the offender\'s goal area',()=>{
 const kick=indirectFreeKick({x:12,y:-8,z:1.4},'home',1);
 assert.deepEqual({...kick.spot},{x:12,y:-8,z:BALL_RADIUS});assert.equal(kick.team,'away');assert.equal(kick.ready,true);
 assert.equal(indirectFreeKick({x:-50,y:3,z:.11},'home',1).spot.x,-47);
 assert.equal(indirectFreeKick({x:50,y:3,z:.11},'home',1).spot.x,50);
 assert.equal(indirectFreeKick({x:50,y:3,z:.11},'home',-1).spot.x,47);
 const corner=indirectFreeKick({x:52.4,y:-33.9,z:.11},'home',1).spot;
 assert.ok(Math.abs(corner.x)<52&&Math.abs(corner.y)<34);
});

test('every free-kick spot lets opponents stand 9.15 m away and gives the taker a team-mate',()=>{
 for(const spot of [{x:47,y:0},{x:-47,y:0},{x:50.5,y:33},{x:-50.5,y:-33},{x:0,y:0},{x:47,y:9}])for(const team of ['home','away']){
  const players=INITIAL_PLAYERS.map(p=>({id:p.id,team:p.team,role:p.role,x:p.x,y:p.y,vx:0,vy:0}));
  const takerId=players.find(p=>p.team===team&&p.role!=='goalkeeper').id,placement={kind:'indirect-free-kick',team,assignedTeam:team,takerId,spot,tick:7};
  const base=Object.fromEntries(players.map(p=>[p.id,{x:p.x,y:p.y}]));
  const targets=planRestartTargets({kind:'indirect-free-kick',team,takerId,spot,players,base,attackPolarity:1});
  const settled=players.map(p=>targets[p.id]?{...p,...targets[p.id]}:p);
  assert.equal(restartPositionsLawful({kind:'indirect-free-kick',team,takerId,spot,players:settled,attackPolarity:1,marginM:.1}),true,JSON.stringify([spot,team]));
  const delivery=chooseRestartDelivery({placement,players:settled,attackPolarity:1});
  assert.ok(delivery&&delivery.recipientId.startsWith(team)&&delivery.recipientId!==takerId);
 }
});

test('indirect free kicks exist only in matches played by the current rules',()=>{
 assert.equal(nativeRestartAllowed(createNativeRestartMask({fullField:true}),'indirect-free-kick'),false);
 assert.equal(nativeRestartAllowed(createNativeRestartMask({fullField:true,rulesOfPlay:true}),'indirect-free-kick'),true);
 assert.equal(nativeRestartAllowed(createNativeRestartMask({kickoffEnabled:true,rulesOfPlay:true}),'indirect-free-kick'),false);
});

// Nobody breaks these rules often enough to wait for it in a normal match, so
// copies of the engine get one careless habit each. Whistle, ledger, ball
// placement, distances and the free kick stay the real ones.
const RAPIER_MODULE='@dimforge/rapier3d-deterministic-compat',GUARD='small-sided-native-body-guard.mjs',PLAY='player-ball-uniform-autonomous-action.mjs';
const HABITS={
 // Every later touch by the last taker is called an offence.
 strictTaker:[['rules-of-play.mjs','if(!phase||touchingIds.some(id=>id!==phase.takerId))return null;','if(!phase)return null;']],
 // A keeper drops the ball at his feet and takes hold of it again, allowed or not.
 carelessKeeper:[[GUARD,'&&!handsBarredIds?.includes(keeper.id)',''],
  [GUARD,'const candidate=shotCandidate??danger?','const grab=handsBarredIds?.includes(keeper.id)?planNativeKeeperChallenge(actor,attacker,ball,attackPolarity,{unopposed:true}):null,candidate=grab??(shotCandidate??danger?'],
  [GUARD,'highCandidate??challenge;','highCandidate??challenge);'],
  [GUARD,'const magnitude=Math.hypot(delta.x,delta.y,delta.z)','delta.x*=.12;delta.y*=.12;delta.z=0;const magnitude=Math.hypot(delta.x,delta.y,delta.z)']],
};
// Team-mates look for that keeper first, from further away and with an opponent nearer.
HABITS.carelessTeam=[...HABITS.carelessKeeper,
 [PLAY,'recipientInfo=chooseFullFieldSupportPass(player,ballPosition,receivers,attackPolarity,hurried)??',
  "recipientInfo=chooseFullFieldSupportPass(player,ballPosition,receivers.filter(p=>p.team!==player.team||p.role==='goalkeeper'),attackPolarity,hurried)??chooseFullFieldSupportPass(player,ballPosition,receivers,attackPolarity,hurried)??"],
 [PLAY,'p.distanceM<=R.supportMaxM&&p.lane',"p.distanceM<=(p.player.role==='goalkeeper'?45:R.supportMaxM)&&p.lane"],
 [PLAY,'(p.nearestOpponentM<10||p.laneClearanceM<2.5)','p.nearestOpponentM<4']];
async function carelessEngine(t,habit){
 const engine=fileURLToPath(new URL('..',import.meta.url)),copy=await mkdtemp(join(tmpdir(),'fc-rules-'));
 t.after(()=>rm(copy,{recursive:true,force:true}));
 await cp(join(engine,'src'),join(copy,'src'),{recursive:true});await cp(join(engine,'package.json'),join(copy,'package.json'));
 await symlink(join(engine,'node_modules'),join(copy,'node_modules'),'dir');
 for(const [file,own,careless] of HABITS[habit]){
  const path=join(copy,'src',file),source=await readFile(path,'utf8'),changed=source.replace(own,()=>careless);
  assert.notEqual(changed,source);await writeFile(path,changed);
 }
 const {createModernSessionFromSelection}=await import(pathToFileURL(join(copy,'src','canonical-scenario.mjs')));
 const {restartPositionsLawful}=await import(pathToFileURL(join(copy,'src','restart-positions.mjs')));
 return {createModernSessionFromSelection,restartPositionsLawful};
}
// #963 (2026-12-29): firmer passes and settled first touches changed the course
// of every match, so the witnesses are other games in which the same offence
// happens by itself. Passes back to the keeper are now rare enough that the
// team needs the careless habit too; the offence and the whistle stay real.
for(const [habit,rule,matches] of [
 ['strictTaker','second-touch',[['home',0],['away',2]]],
 ['carelessKeeper','keeper-second-handling',[['home',10],['away',5]]],
 ['carelessTeam','keeper-handled-back-pass',[['away',6]]],
])test(`a whistled ${rule} restarts the real match with an indirect free kick`,{timeout:120000},async t=>{
 const RAPIER=(await import(RAPIER_MODULE)).default;await RAPIER.init();
 const {createModernSessionFromSelection,restartPositionsLawful:lawful}=await carelessEngine(t,habit);
 for(const [side,variantIndex] of matches){
  const session=createModernSessionFromSelection(RAPIER,'full-field-native',{side,variantIndex});
  let frame=session.snapshot(),offence=null,take=null;
  while(frame.tick<12000&&!take){
   const before=frame;
   frame=before.phase==='dead-ball-awaiting-native-restart'?session.placeRestart():
    before.phase==='dead-ball-placed-awaiting-native-take'?session.advanceRestart():session.step();
   if(frame.referee?.lastEvent?.kind==='offence')offence??=frame.referee.lastEvent;
   if(offence&&before.phase==='dead-ball-placed-awaiting-native-take'&&frame.phase!==before.phase){
    take=frame.restartTake;
    assert.equal(lawful({kind:'indirect-free-kick',team:take.team,takerId:take.actorId,spot:offence.restart.spot,players:before.players,attackPolarity:1}),true);
   }
  }
  assert.ok(offence&&take,'the offence is whistled and play restarts');
  assert.equal(offence.offence.rule,rule);
  assert.equal(take.type,'indirect-free-kick');assert.equal(take.team,offence.restart.team);assert.notEqual(take.team,offence.offence.team);
  assert.ok(frame.timeline.events===undefined||frame.timeline.events.some(e=>e.type==='offence'));
 }
});
