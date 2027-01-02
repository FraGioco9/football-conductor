import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeGoalSideBallTarget,nativeBallRollsHomeward,nativeMeetBallTarget,nativeCheckStrideTarget,nativeKeeperCarryTarget,
 nativeBallMeeting,nativeDroppingBallAtGoal,nativeKeeperFetchTarget,resolveNativeCollectiveKeeperIntent,nativeAlongsideBallPoint} from '../src/native-team-movement.mjs';
import {selectUniformAutonomousContactAction,FULL_FIELD_PASS_RACE,FULL_FIELD_PLAY,fullFieldPassMargin,chooseFullFieldCloseShot,chooseFullFieldSupportPass,passCrossesOwnGoalMouth,refineNativeGroundPassTarget,chooseLiveCrossRecipient,chooseNativeHeaderIntent,fullFieldHolderIsHurried,fullFieldTouchPaceMps,planFullFieldEscape,planObjectiveClearance} from '../src/player-ball-uniform-autonomous-action.mjs';
import {FULL_FIELD_KEEPER_PLAY,planFullFieldKeeperDistribution,planKeeperReachForDroppingBall,planNativeKeeperChallenge} from '../src/small-sided-native-body-guard.mjs';
import {keepUpWithCarriedBall} from '../src/solo-carry-phases.mjs';
import {planOpenCarryShoeTargets} from '../src/native-open-carry-cycle.mjs';
import {ballSpellContinues,groundPassClearsShoes,passClearsBodies} from '../src/private-physical-action-executor.mjs';
import {GROUND_PASS_PACE,nativeGroundPassDistanceScale} from '../src/native-ground-lead-pass.mjs';
import {chooseRestartDelivery} from '../src/restart-positions.mjs';
import {INITIAL_PLAYERS,PLAYER_KINEMATIC_LIMITS,PLAYER_VERSION} from '../src/player-movement.mjs';
import {FORMATION_LAYOUTS,planBlock} from '../src/team-shape.mjs';

// Everything is checked for the home team attacking right and, mirrored, for
// the away team: the same football for both.
const sides=[{team:'home',other:'away',dir:1},{team:'away',other:'home',dir:-1}];
const man=(id,x,y,extra={})=>({id,team:id.split('-')[0],role:'outfield',x,y,vx:0,vy:0,...extra});
const ground=(x,y)=>({x,y,z:.11}),still={x:0,y:0,z:0};

test('a ball on his own goal\'s side is met from behind it, not chased towards goal',()=>{
 for(const {team,dir} of sides){
  const player=man(team+'-4',0,0),ball=ground(-dir*1.5,0),target=nativeGoalSideBallTarget(player,ball,still,dir);
  assert.ok(target&&Math.abs(target.y)>.5,'goes round it');
  const beside=man(team+'-4',-dir*1.5,target.y);
  assert.equal(nativeGoalSideBallTarget({...beside,x:-dir*1.8},ball,still,dir),null,'once goal side the ordinary approach serves');
  assert.equal(nativeGoalSideBallTarget(player,ball,still,dir,{x:-dir*2,y:0}),null,'a nearer opponent is challenged at once');
  assert.equal(nativeBallRollsHomeward(player,ball,{x:-dir*2,y:0},dir),true);
  assert.equal(nativeBallRollsHomeward(player,ball,{x:dir*2,y:0},dir),false);
 }
});

test('a ball rolling at a player is met; one pushed along by his foot is let go first',()=>{
 for(const {team,dir} of sides){
  const player=man(team+'-6',dir*1.2,.1),target=nativeMeetBallTarget(player,ground(0,0),{x:dir*2,y:0});
  assert.ok(target.x*dir>0&&target.x*dir<1.2,'steps towards the ball');
  assert.equal(nativeMeetBallTarget(player,ground(0,0),{x:-dir*2,y:0}),null,'not when it rolls away');
  const sliding=nativeMeetBallTarget({...player,vy:3},ground(0,0),{x:dir*2,y:0});
  assert.ok(sliding.y<target.y,'brakes a sideways run before the line');
  const runner=man(team+'-6',0,0,{vx:dir*2});
  assert.deepEqual({...nativeCheckStrideTarget(runner,ground(dir*.4,0),{x:dir*2,y:0})},{x:0,y:0});
  assert.equal(nativeCheckStrideTarget({...runner,vx:dir*4},ground(dir*.4,0),{x:dir*2,y:0}),null,'keeps running when he gains on it');
 }
});

test('a goalkeeper holding the ball walks out, away from an opponent, inside his area',()=>{
 for(const {team,other,dir} of sides){
  const keeper=man(team+'-1',-dir*50,0,{role:'goalkeeper'});
  assert.ok((nativeKeeperCarryTarget(keeper,[],1).x-keeper.x)*dir>1);
  assert.ok(nativeKeeperCarryTarget(keeper,[man(other+'-9',-dir*49,2)],1).y<0,'steps away from him');
  const far=nativeKeeperCarryTarget({...keeper,x:-dir*37.2,y:14},[man(other+'-9',-dir*38,13)],1);
  assert.ok(Math.abs(far.x)>=36.99&&Math.abs(far.y)<=14);
  const context={control:{keeperHold:{keeperId:keeper.id}},players:[keeper],activeIds:new Set([keeper.id]),ball:keeper,ballPosition:{...ground(keeper.x,0),z:1},velocity:still,attackPolarity:1,baseline:()=>keeper};
  assert.deepEqual({...resolveNativeCollectiveKeeperIntent(keeper,context)},{kind:'hold-current'},'outside the full match nothing changes');
  assert.equal(resolveNativeCollectiveKeeperIntent(keeper,{...context,fullField:true}).kind,'destination');
 }
});

test('a goalkeeper goes back under a high ball that drops on his goal',()=>{
 for(const {team,dir} of sides){
  const keeper=man(team+'-1',-dir*45,0,{role:'goalkeeper'}),ball={x:-dir*38,y:0,z:6};
  const target=nativeDroppingBallAtGoal(keeper,ball,{x:-dir*12,y:0,z:1},1);
  assert.ok(target&&target.x*-dir>45&&target.x*-dir<=51.9);
  assert.equal(nativeDroppingBallAtGoal(keeper,ball,{x:dir*12,y:0,z:1},1),null,'not when it flies away');
  assert.equal(nativeDroppingBallAtGoal(keeper,{...ball,y:15},{x:-dir*12,y:0,z:1},1),null,'nor wide of his goal');
 }
});

test('a goalkeeper fetches a ball meant for him or lying loose, unless somebody else is on it',()=>{
 for(const {team,other,dir} of sides){
  const keeper=man(team+'-1',-dir*50,0,{role:'goalkeeper'}),ball=ground(-dir*44,2),far=man(other+'-9',0,0),fetch=(players,...rest)=>nativeKeeperFetchTarget(keeper,[keeper,...players],...rest);
  const target=fetch([far],ball,still);
  assert.ok(target&&(ball.x-target.x)*dir>0,'from his own goal side');
  assert.equal(fetch([man(other+'-9',-dir*42,2)],ball,still),null,'an opponent is there first');
  assert.equal(fetch([far,man(team+'-4',-dir*42,2)],ball,still),null,'a team-mate has it');
  assert.equal(fetch([far],ground(-dir*30,0),still),null,'outside his area');
  const pass={kind:'pass',team,recipientId:keeper.id},meant=ground(-dir*32,0),roll={x:-dir*7,y:0,z:0};
  assert.ok(fetch([far],meant,roll,pass),'a back-pass is met');
  assert.equal(fetch([far],ball,still,{...pass,recipientId:team+'-4'}),null,'a pass to somebody else is not');
  const context={control:null,players:[keeper,far],activeIds:new Set([keeper.id,far.id]),ball,ballPosition:ball,velocity:still,attackPolarity:1,baseline:()=>({x:-dir*50,y:0}),fullField:true};
  const goes=resolveNativeCollectiveKeeperIntent(keeper,context),waits=resolveNativeCollectiveKeeperIntent(keeper,{...context,mayTouch:false});
  assert.deepEqual({...goes.target},{...target});assert.notDeepEqual(waits,goes,'not after taking the restart himself');
 }
});

test('in the full match a goalkeeper picks up a loose ball nobody contests',()=>{
 for(const {team,other,dir} of sides){
  const keeper=man(team+'-1',-dir*46,0,{role:'goalkeeper'}),ball={position:ground(-dir*45.3,0),velocity:{x:0,y:0,z:0},linearVelocity:{x:0,y:0,z:0}},rival=man(other+'-9',-dir*30,0);
  assert.equal(planNativeKeeperChallenge(keeper,rival,ball,1),null);
  assert.ok(planNativeKeeperChallenge(keeper,rival,ball,1,{unopposed:true}));
 }
});

test('a goalkeeper plays to a free team-mate, waits when there is none, then kicks long',()=>{
 for(const {team,other,dir} of sides){
  const keeper=man(team+'-1',-dir*48,0,{role:'goalkeeper'}),hands={x:-dir*47.5,y:0,z:1},mate=man(team+'-3',-dir*32,12),plan=(players,heldTicks)=>planFullFieldKeeperDistribution(keeper,hands,[keeper,...players],1,null,{heldTicks});
  assert.deepEqual([plan([mate],0).kind,plan([mate],0).recipientId],['pass',mate.id]);
  const marked=[mate,man(other+'-9',mate.x,mate.y+1)];
  assert.equal(plan(marked,FULL_FIELD_KEEPER_PLAY.patienceTicks-1),null);
  const kick=plan(marked,FULL_FIELD_KEEPER_PLAY.patienceTicks);
  assert.equal(kick.kind,'clearance');assert.ok(kick.desiredVelocity.x*dir>15&&kick.desiredVelocity.z>10);
  const aside=plan([...marked,man(other+'-10',-dir*45,0)],FULL_FIELD_KEEPER_PLAY.patienceTicks);
  assert.ok(Math.abs(aside.desiredVelocity.y)>3,'not into the opponent in front of him');
 }
});

test('near goal he shoots, and never through a closed line or from no angle',()=>{
 for(const {team,other,dir} of sides){
  assert.ok(chooseFullFieldCloseShot(ground(dir*42,3),team,[],1));
  assert.equal(chooseFullFieldCloseShot(ground(dir*20,0),team,[],1),null);
  assert.equal(chooseFullFieldCloseShot(ground(dir*51,14),team,[],1),null);
  const wall=[-1,-.5,0,.5,1].map((y,i)=>man(`${other}-${i+2}`,dir*43.2,y));
  assert.equal(chooseFullFieldCloseShot(ground(dir*42,0),team,wall,1),null);
 }
});

test('a support pass finds a free team-mate and never crosses his own goal mouth',()=>{
 for(const {team,other,dir} of sides){
  const actor=man(team+'-6',0,0),free=man(team+'-8',-dir*8,8),pass=(players,hurried)=>chooseFullFieldSupportPass(actor,ground(0,0),[actor,...players],1,hurried)?.player.id??null;
  assert.equal(pass([free]),free.id);
  assert.equal(pass([free,man(other+'-6',-dir*4,4)]),null,'the line is closed');
  const keeper=man(team+'-1',-dir*20,0,{role:'goalkeeper'});
  assert.equal(pass([keeper]),keeper.id);assert.equal(pass([keeper,free]),free.id,'the goalkeeper is the last resort');
  const back=man(team+'-4',-dir*40,0);
  const deep=man(team+'-3',-dir*41,12);
  assert.equal(chooseFullFieldSupportPass(deep,deep,[deep,back],1),null);
  const tight=[man(team+'-8',-dir*8,8),man(other+'-6',-dir*8,9.8)];
  assert.equal(pass(tight),null);assert.equal(pass(tight,true),free.id,'an ordinary option is enough once he is hurried');
 }
});

test('a holder is hurried by time and pressure together',()=>{
 const {patienceTicks:p,maximumHoldTicks:m}=FULL_FIELD_PLAY;
 assert.equal(fullFieldHolderIsHurried(p-1,1),false);assert.equal(fullFieldHolderIsHurried(p,1),true);
 assert.equal(fullFieldHolderIsHurried(p,6),false);assert.equal(fullFieldHolderIsHurried(m,6),true);
 // Nobody keeps the ball for ever: the longest hold ends even with no opponent near.
 assert.equal(fullFieldHolderIsHurried(m,20),true);assert.equal(fullFieldHolderIsHurried(m-1,20),false);
});

test('when nothing else is left a narrow pass is tried, but never through an opponent',()=>{
 for(const {team,other,dir} of sides){
  const actor=man(team+'-6',0,0),free=man(team+'-8',dir*10,0),pass=(opponent,last)=>chooseFullFieldSupportPass(actor,ground(0,0),[actor,free,opponent],1,true,last)?.player.id??null;
  const beside=man(other+'-6',dir*5,.6),between=man(other+'-6',dir*5,.1);
  assert.equal(pass(beside,false),null);assert.equal(pass(beside,true),free.id);
  assert.equal(pass(between,true),null,'the line is closed');
 }
});

test('a touch that prepares a pass turns towards the team-mate he wants to find',()=>{
 for(const {team,other,dir} of sides){
  const player=man(team+'-6',0,0),players=[player,man(other+'-6',dir*8,8)];
  assert.ok(planFullFieldEscape(player,ground(0,0),players,dir).dx*dir>0,'forward by default');
  const back=planFullFieldEscape(player,ground(0,0),players,dir,null,{x:-dir*3,y:0});
  assert.ok(back.dx*dir<0,'round to the free man behind him');
 }
});

test('time on the ball goes on until somebody else has it or it is really gone',()=>{
 const spell={sinceTick:0,lastTick:100};
 assert.equal(ballSpellContinues(null,'home-6',100),false);assert.equal(ballSpellContinues({},'home-6',100),false);
 assert.equal(ballSpellContinues({'home-6':spell},'home-6',600),true,'nobody else touched it');
 assert.equal(ballSpellContinues({'home-6':spell},'home-6',701),false);
 const shared={'home-6':spell,'away-6':{sinceTick:150,lastTick:150}};
 assert.equal(ballSpellContinues(shared,'home-6',370),true,'a brush by an opponent is not enough');
 assert.equal(ballSpellContinues(shared,'home-6',371),false);
});

test('a carrier goes to touch a rolling ball again, and lets it get ahead when he is level with it',()=>{
 for(const {team,dir} of sides){
  const player=man(team+'-9',0,0,{vx:dir*2.5}),configuration={maxSpeedMps:3,accelerationMps2:2.5,brakingMps2:3.5},velocity={x:dir*2.5,y:0};
  const motion=Object.freeze({phase:'control',target:{x:dir*.9,y:0},configuration,cycle:{stage:'strike'}});
  const at=(gap,tick)=>keepUpWithCarriedBall(motion,{player,ball:ground(dir*gap,0),velocity,tick,witnessTick:100,previousCycle:{phase:'control',stage:'strike',witnessTick:100}});
  assert.equal(at(.5,110).configuration.maxSpeedMps,3,'right after a touch he keeps his pace');
  const again=at(.5,135);
  assert.ok(again.configuration.maxSpeedMps>3&&again.target.x*dir>.5,'then he quickens to reach it');
  assert.equal(at(.5,110).cycle,motion.cycle);
  assert.equal(at(.5,135).cycle.rollMps,undefined);
  assert.deepEqual(at(.5,150).cycle.rollMps,velocity,'and his boot allows for the roll');
  const level=at(.2,170);
  assert.ok(level.target.x*dir<at(.2,135).target.x*dir,'level with it for a while, he eases off');
  assert.ok(level.target.x*dir>0,'still going the same way');
  // The ball rolls along beside him, out of the way of either boot.
  for(const side of [-.35,.35])for(const cycle of [{stage:'acquire'},undefined]){
   const beside=keepUpWithCarriedBall({...motion,cycle},{player,ball:ground(dir*.1,side),velocity,tick:170,witnessTick:100});
   assert.ok(beside.target.y*side>.05,'he steps in behind it');
   assert.ok(beside.target.x*dir>0&&beside.target.x*dir<.9,'easing off, not stopping');
  }
 }
});

test('the boot meets a rolling ball where it will be, never further than a boot can swing',()=>{
 for(const facingRad of [0,Math.PI,Math.PI/2,-Math.PI/2]){
  const c=Math.cos(facingRad),s=Math.sin(facingRad),player={x:3,y:2,facingRad};
  const at=(f,l)=>({x:player.x+f*c-l*s,y:player.y+f*s+l*c,facingRad});
  const stance={left:at(-.04,.10),right:at(.04,-.10)};
  const boot=(rollMps,ahead=.4)=>{
   const {left}=planOpenCarryShoeTargets({player,ball:at(ahead,.04),stance,actualFeet:stance,profile:{halfLengthM:.105,halfWidthM:.052,roundingM:.02},
    radiusM:.11,forwardOffsetM:.22,foot:'left',cycle:{stage:'strike',strikeReady:true,...(rollMps?{rollMps}:{})}});
   return {ahead:(left.x-player.x)*c+(left.y-player.y)*s,side:-(left.x-player.x)*s+(left.y-player.y)*c};
  };
  const still=boot(null),rolling=boot({x:3*c,y:3*s}),across=boot({x:-1.2*s,y:1.2*c});
  assert.deepEqual(boot({x:0,y:0}),still,'a still ball changes nothing');
  assert.ok(Math.abs(rolling.ahead-still.ahead-3/60)<1e-9,'one step of roll further on');
  assert.ok(Math.abs(rolling.side-still.side)<1e-9);
  assert.ok(Math.abs(across.side-still.side-1.2/60)<1e-9,'and across when it rolls across');
  assert.ok(boot({x:9*c,y:9*s},.6).ahead<=.24+1e-9);
 }
});

test('long on the ball with nobody to pass to, he knocks it well into space',()=>{
 assert.equal(fullFieldTouchPaceMps(0,false),FULL_FIELD_PLAY.escapeMps);
 assert.equal(fullFieldTouchPaceMps(FULL_FIELD_PLAY.maximumHoldTicks,true),FULL_FIELD_PLAY.hurriedEscapeMps);
 for(const hurried of [true,false])assert.ok(fullFieldTouchPaceMps(FULL_FIELD_PLAY.knockTicks,hurried)>FULL_FIELD_PLAY.hurriedEscapeMps+2);
 for(const hurried of [true,false])assert.ok(fullFieldTouchPaceMps(FULL_FIELD_PLAY.knockTicks,hurried,true)<=FULL_FIELD_PLAY.hurriedEscapeMps,'never firmly towards his own goal');
});

test('crosses reach the goal line and marked team-mates only in the full match',()=>{
 for(const {team,other,dir} of sides){
  const actor=man(team+'-7',dir*49.5,20),ball=ground(dir*50,20),mate=man(team+'-9',dir*45,3),marker=man(other+'-4',dir*45,1.8),players=[actor,mate,marker];
  assert.equal(chooseLiveCrossRecipient(actor,ball,players,1),null);
  assert.ok(chooseLiveCrossRecipient(actor,ball,players,1,null,true));
 }
});

test('heading it away belongs to defending under pressure',()=>{
 for(const {team,other,dir} of sides){
  const actor=man(team+'-4',dir*15,0),rival=man(other+'-9',dir*16,1),ball={x:dir*15,y:0,z:1.9},down={x:dir*2,y:0,z:-2};
  const intent=(x,full,players=[rival])=>chooseNativeHeaderIntent({...actor,x:dir*x},{...ball,x:dir*x},down,[{...actor,x:dir*x},...players.map(p=>({...p,x:dir*(x+1)}))],1,null,{fullField:full})?.action??null;
  assert.equal(intent(15,true),null,'not in the opponents\' half');
  assert.match(intent(-35,true),/clearance/);assert.match(intent(15,false),/clearance/);
  assert.equal(intent(-35,true,[]),null,'nor with nobody near');
 }
});

// Played across the keeper's run-up, a short goal kick came back off his legs:
// an accidental second touch and a free kick to the opponents.
test('a short goal kick is only played to a team-mate in front of the taker',()=>{
 for(const {team,dir} of sides)for(let tick=0;tick<64;tick++){
  const spot={x:-dir*47,y:-5},taker=man(team+'-1',-dir*47.5,-5,{role:'goalkeeper'});
  const players=[taker,man(team+'-2',-dir*42.5,-14),man(team+'-3',-dir*36,-9),man(team+'-9',-dir*8,0)];
  const delivery=chooseRestartDelivery({placement:{kind:'goal-kick',assignedTeam:team,takerId:taker.id,spot,tick},players,attackPolarity:1});
  assert.ok([team+'-3',team+'-9'].includes(delivery.recipientId),JSON.stringify(delivery));
 }
});

test('with the ball out wide near goal two forwards run to the near and the far post',()=>{
 for(const [name,layout] of Object.entries(FORMATION_LAYOUTS))for(const wing of [1,-1]){
  const wide=planBlock(layout,{ballU:35,ballV:wing*25,attacking:true}),near=p=>p.u>=40&&Math.abs(p.v)<=6.1;
  assert.equal(wide.filter(near).length,2,name);
  assert.deepEqual(wide.filter(near).map(p=>Math.sign(p.v)).sort(),[-1,1],name);
  assert.equal(planBlock(layout,{ballU:35,ballV:wing*25,attacking:false}).filter(near).length,0,name);
 }
});

test('a keeper reaches for a dropping ball only when it is time to go',()=>{
 for(const {team,dir} of sides){
  const keeper=man(team+'-1',-dir*51.5,0,{role:'goalkeeper'});
  const falling=eta=>({position:{x:-dir*(52.3-6*eta),y:1.6,z:1.2+4.9*eta*eta},velocity:{x:-dir*6,y:0,z:0}});
  const reach=eta=>planKeeperReachForDroppingBall(keeper,falling(eta),1);
  const seen=[.2,.3,.4,.5,.6,.7,.8].map(eta=>Boolean(reach(eta)));
  assert.ok(seen.includes(true)&&!seen.at(-1),JSON.stringify(seen));
 }
});

test('a sideways clearance goes to the nearer touchline, never across his own goal',()=>{
 for(const {team,other,dir} of sides)for(const wing of [1,-1]){
  // He runs back towards his goal with the ball just ahead: only sideways is open.
  const ball=ground(-dir*29.9,wing*22.4),velocity={x:-dir*2.6,y:0,z:0};
  const player=man(team+'-2',-dir*29.4,wing*22.4),actors=[player,man(other+'-10',-dir*28.4,wing*22.1)];
  const kick=planObjectiveClearance(ball,velocity,dir,player,actors,{outsideOnly:true});
  assert.ok((kick.dy+velocity.y)*wing>15,'towards the touchline on his side');
  assert.ok((kick.dx+velocity.x)*dir>0,'and never towards his own goal');
 }
});

test('a loose ball is met where it will be, by whoever can get there first',()=>{
 for(const {team,dir} of sides){
  const rolling={x:dir*8,y:0},ball=ground(-dir*20,0),chaser=man(team+'-6',-dir*22,0),ahead=man(team+'-8',0,4);
  const met=nativeBallMeeting(ahead,ball,rolling);
  assert.equal(met.reachable,true);assert.ok(met.point.x*dir>-15,'runs to a point further along the roll');
  assert.ok(met.seconds<nativeBallMeeting(chaser,ball,rolling).seconds,'the man in front gets there before the one behind it');
  const near=nativeBallMeeting(man(team+'-6',-dir*19.9,.2),ball,rolling);
  assert.equal(near.seconds,0);assert.deepEqual({...near.point},{x:ball.x,y:ball.y});
  const out=nativeBallMeeting(man(team+'-6',-dir*30,0),ground(dir*50,0),{x:dir*12,y:0});
  assert.ok(Math.abs(out.point.x)<=52.5,'never beyond the pitch');
 }
});

test('a pass is not played where an opponent gets to the lane before the ball',()=>{
 for(const {team,other,dir} of sides){
  const actor=man(team+'-6',0,0),free=man(team+'-8',dir*16,0),far=man(other+'-6',dir*8,12),beside=man(other+'-6',dir*12,2.4);
  const margin=(...others)=>fullFieldPassMargin(ground(0,0),free,team,[actor,free,...others]);
  assert.equal(margin(),Infinity);assert.ok(margin(far)>0,'too far away to matter');
  assert.ok(margin(beside)<FULL_FIELD_PASS_RACE.marginS,'close to the end of the lane he is there first');
  assert.ok(margin({...far,vy:-6})<margin(far),'one already running at the lane counts for more');
  assert.equal(chooseFullFieldSupportPass(actor,ground(0,0),[actor,free,beside],1),null);
  assert.equal(chooseFullFieldSupportPass(actor,ground(0,0),[actor,free,far],1)?.player.id,free.id);
 }
});

test('the carrier runs with a ball that gets away from him, without touching it',()=>{
 for(const {team,dir} of sides){
  const player=man(team+'-9',0,0,{vx:dir*3}),configuration={maxSpeedMps:3,accelerationMps2:2.5,brakingMps2:3.5};
  const motion=Object.freeze({target:{x:dir*1.2857,y:0},configuration}),speedOf=m=>Math.min(m.configuration.maxSpeedMps,Math.sqrt(2*m.configuration.brakingMps2*Math.abs(m.target.x-player.x)));
  const near=keepUpWithCarriedBall(motion,{player,ball:ground(dir*.4,0),velocity:{x:dir*3,y:0}});
  assert.ok(Math.abs(speedOf(near)-speedOf(motion))<1e-9,'same requested pace while the ball is at his feet');
  const away=keepUpWithCarriedBall(motion,{player,ball:ground(dir*1.5,0),velocity:{x:dir*5,y:0}});
  assert.ok(speedOf(away)>5,'faster than the ball that rolls away');
  const struck=keepUpWithCarriedBall(motion,{player,ball:ground(dir*1.5,0),velocity:{x:dir*15,y:0}});
  assert.ok(Math.abs(speedOf(struck)-speedOf(motion))<1e-9,'a ball struck away is not chased as a carry');
 }
});

test('full-match ground passes arrive firmly and still below the limit of a clean touch',()=>{
 assert.ok(GROUND_PASS_PACE.arrivalMps>=6);
 assert.ok(GROUND_PASS_PACE.maxArrivalMps<=9);
});

test('a pass is only played when the ball gets past the kicker\'s own feet',()=>{
 const shoe={halfLengthM:.105,halfWidthM:.052,roundingM:.02},ballPosition={x:0,y:0,z:.11},R=.11;
 const clears=(impulse,...shoes)=>groundPassClearsShoes({choice:{action:'pass',impulseNs:impulse},shoes,shoe,ballPosition,ballRadiusM:R});
 const kicking={x:-.24,y:0,yaw:0};
 assert.equal(clears({x:5,y:0},kicking,{x:-.3,y:.25,yaw:0}),true,'away from both feet');
 assert.equal(clears({x:5,y:0},kicking,{x:.4,y:0,yaw:0}),false,'the other foot stands in the way');
 assert.equal(clears({x:-5,y:0},kicking),false,'never through the kicking foot');
 assert.equal(clears({x:5,y:0},kicking,{x:.4,y:.4,yaw:0}),true,'a foot beside the path is fine');
});

test('a pass is only played when it clears the bodies standing right there',()=>{
 const still={vx:0,vy:0},from={ballPosition:{x:0,y:0,z:.11},ballRadiusM:.11};
 const flat={x:15,y:0,z:0},high={x:11,y:0,z:8};
 assert.equal(passClearsBodies({...from,velocity:flat,players:[{x:.9,y:0,...still}]}),false);
 assert.equal(passClearsBodies({...from,velocity:high,players:[{x:.9,y:0,...still}]}),false);
 assert.equal(passClearsBodies({...from,velocity:flat,players:[{x:.9,y:1.2,...still},{x:-.5,y:0,...still}]}),true);
 assert.equal(passClearsBodies({...from,velocity:high,players:[{x:-.5,y:0,...still}]}),true);
});

test('a ball met in the instant it leaves over his own goal line is out, not a choice to make',()=>{
 const id='home-6',choose=x=>{
  const placed={[id]:[x+.35,20],'home-9':[-40,22],'away-4':[-47,20]};
  return selectUniformAutonomousContactAction({tick:1,contactStarted:[id],contactActive:[id],activePlayerIds:Object.keys(placed),
   allowPhysicalCarry:true,nativeActionPolicy:true,collectiveControl:Object.freeze({tick:0,officialPossession:false,kind:'loose'}),
   playerFrame:Object.freeze({version:PLAYER_VERSION,tick:1,players:Object.freeze(INITIAL_PLAYERS.map(p=>placed[p.id]?{...p,x:placed[p.id][0],y:placed[p.id][1],vx:0,vy:0}:{...p}))}),
   ballPosition:{x,y:20,z:.11},ballVelocity:{x:-3.9,y:0,z:0},ballRadiusM:.11});
 };
 assert.equal(choose(-52.58)?.actorId??choose(-52.58)?.playerId,id,'still touching the line: in play');
 assert.equal(choose(-52.65),null,'wholly over the line: out');
});

test('a loose ball rolling into his own goal is run round by the chaser and taken by the keeper',()=>{
 for(const [team,other,dir] of [['home','away',1],['away','home',-1]]){
  // The ball slows down between a defender behind it and the keeper on his line.
  const ball={x:-dir*47.56,y:-1.01,z:0.11},roll={x:-dir*2.73,y:1.04,z:0};
  const chaser=man(team+'-3',-dir*46.01,-1.17,{vx:-dir*5.02,vy:1.37}),far=man(other+'-11',-dir*43.13,1.35);
  const path=nativeBallMeeting(chaser,ball,roll).point,beside=nativeAlongsideBallPoint(chaser,ball,roll,path,dir);
  const speed=Math.hypot(roll.x,roll.y),off=p=>Math.abs((p.x-ball.x)*roll.y-(p.y-ball.y)*roll.x)/speed;
  assert.ok(off(path)<0.05,'the meeting point lies on the ball\'s own line');
  assert.ok(off(beside)>0.5,'he comes up beside the ball');
  assert.ok((path.x-beside.x)*dir>0.3,'and gets ahead of it');
  const ahead={...chaser,x:-dir*48.4};
  assert.equal(nativeAlongsideBallPoint(ahead,ball,roll,path,dir),path,'already on his own side he simply meets it');
  assert.equal(nativeAlongsideBallPoint(chaser,ball,{x:dir*3,y:0,z:0},path,dir),path,'a ball running upfield is met as before');
  const keeper=man(team+'-1',-dir*49.63,-0.59,{role:'goalkeeper'}),all=[keeper,chaser,far];
  assert.ok(nativeKeeperFetchTarget(keeper,all,ball,roll,null),'the keeper goes to it although a team-mate is close');
  assert.equal(nativeKeeperFetchTarget(keeper,all,ball,{x:-dir*0.2,y:1,z:0}),null,'one not going in is left to the team-mate');
 }
});

test('from beside his own goal nobody plays the ball through his own goal mouth',()=>{
 for(const {dir} of sides){
  const crosses=(from,to)=>passCrossesOwnGoalMouth(ground(dir*from[0],from[1]),{x:dir*to[0],y:to[1]},dir);
  assert.equal(crosses([-51,-26],[-51,0]),true,'along his own goal line to the goalkeeper');
  assert.equal(crosses([-50,-15],[-50,15]),true,'right across the goal');
  assert.equal(crosses([-51,-26],[-40,-20]),false,'out of the corner is fine');
  assert.equal(crosses([-30,-10],[-50,0]),false,'a back pass from further out is judged as before');
  assert.equal(crosses([-50,0],[-30,10]),false,'out of the goal mouth');
  assert.equal(crosses([-50,0],[-52,1]),true,'never further back');
 }
});

test('a pass longer than usual, or to the goalkeeper, is weighed too: never at full power',()=>{
 for(const {team,dir} of sides)for(const [distance,role] of [[10,'goalkeeper'],[24,'goalkeeper'],[25.8,'outfield'],[28,'outfield']]){
  const actor=man(team+'-6',0,0),receiver=man(team+'-8',-dir*distance,0,{role}),mass=.43,radius=.11;
  const choice={action:'pass',playerId:actor.id,impulseNs:{x:-dir*6,y:0,z:0},passTarget:{recipientId:receiver.id,distanceM:distance}};
  const refined=refineNativeGroundPassTarget(choice,{players:[actor,receiver],ball:ground(0,0),velocity:still,spin:still,
   limits:PLAYER_KINEMATIC_LIMITS,deceleration:1.2,ballMassKg:mass,ballRadiusM:radius,ballInertiaKgM2:.4*mass*radius*radius,weighted:true});
  assert.ok(refined.passTarget.leadTarget,'weighed: '+distance+' m');
  const speed=Math.hypot(refined.impulseNs.x,refined.impulseNs.y)*nativeGroundPassDistanceScale(refined.passTarget.leadTarget.distanceM)/mass;
  assert.ok(speed>5&&speed<20,distance+' m leaves at '+speed.toFixed(1)+' m/s');
 }
});
