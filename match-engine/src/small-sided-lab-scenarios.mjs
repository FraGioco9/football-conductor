import {LAB_SHOT_PROFILES} from './lab-shot-calibration.mjs';
import {nativeLabFundamentalMask,resolveNativeMovementPolicy,nativeLabAerialSequence,nativePermittedAerialSurfaces} from './native-fundamental-mask.mjs';
import {resolveNativeCarryReceiptPhase} from './native-movement-receipts.mjs';
import {attackDirection,validateAttackPolarity} from './match-directions.mjs';
import {resolveNativeCollectiveKeeperIntent,planNativeKeeperCloseDown} from './native-team-movement.mjs';
export {planNativeSupport,planNativeDefense,planNativeFootballMovement,planCollectiveSupport,planCollectiveDefense,planCollectiveApproaches,planNativeKeeperHighIntercept,planNativeKeeperCloseDown,NATIVE_HIGH_HAND_MAX_Z} from './native-team-movement.mjs';
// Compatibility exports; live aerial geometry has no fixture dependency.
export {planNativeAerialContest,planNativePermittedAerialContest,planNativeDescendingDeliveryTarget} from './native-aerial-movement.mjs';
// #628 LAB-SMALL-01: bounded small-sided exercises, never a 11v11 match.
// Twenty-two canonical mover identities stay available to the existing
// engine, but ONLY these selected 2–7 players receive actual Rapier shoe
// colliders, participate in action policy or appear in the exercise.
// All initial positions are staged BEFORE tick zero; no in-play teleport.
const freeze=Object.freeze;
// Thirty replayable pre-tick-zero physical starting geometries per situation.
// V01 is the original fixture; variations never use Math.random, never move
// actors during play and never create an authoritative action/outcome.
export const SMALL_SIDED_VARIANT_COUNT=30;
function seededGeometry(id,variantIndex){
 let state=2166136261;
 for(const char of id+'#'+variantIndex){
  state=Math.imul(state^char.charCodeAt(0),16777619)>>>0;
 }
 return ()=>{
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  return state/4294967296;
 };
}
function physicallySeparated(players,minimumM){
 for(let i=0;i<players.length;i++){
  const p=players[i];
  if(Math.abs(p.x)>51.99||Math.abs(p.y)>33.49)return false;
  for(let j=i+1;j<players.length;j++){
   const q=players[j];
   if(Math.hypot(p.x-q.x,p.y-q.y)<minimumM-1e-8)return false;
  }
 }
 return true;
}

const ids=freeze(['dribble-1v1','keeper-1v1','defender-1v1','overload-2v1','duel-2v2','duel-3v3','carry-solo','pass-pair','cross-pair','shot-solo']);
const definitions=freeze([
 freeze({id:ids[0],nativeOpenPlay:true,title:'Dribbling · 1v1 (no goalkeeper)',
  attackers:freeze([10]),defenders:freeze([2]),includeGoalkeeper:false,
  description:'Real attacker vs defender and the original Rapier ball; only attacker genuine shoe STARTs can trigger variable carry touches. No shot/pass/automatic tackle, possession or dribble success.'}),
 freeze({id:ids[1],nativeOpenPlay:true,title:'1v1 · Attacker vs goalkeeper',
  attackers:freeze([10]),defenders:freeze([]),
  description:'One forward faces a real opponent goalkeeper. Original Rapier shoe contact and keeper movement; observe shot, physical parry attempt or actual full-ball exit. No automatic goal or save.'}),
 freeze({id:ids[2],nativeOpenPlay:true,title:'1v1 + goalkeeper',
  attackers:freeze([10]),defenders:freeze([2]),
  description:'One forward, one real defender and the goalkeeper. Watch genuine pressure, shot selection, shoe contact and ball travel; no inferred tackle or possession.'}),
 freeze({id:ids[3],nativeOpenPlay:true,title:'2v1 + goalkeeper',
  attackers:freeze([10,9]),defenders:freeze([2]),
  description:'Two forwards against one defender and a goalkeeper. Observe live pass options, overlapping runs and native player-ball actions; no completed pass or goal without physical evidence.'}),
 freeze({id:ids[4],nativeOpenPlay:true,title:'2v2 + goalkeeper',
  attackers:freeze([10,9]),defenders:freeze([2,3]),
  description:'Two forwards against two defenders and a goalkeeper. Original 60 Hz movement, individual shoe collisions, pressure and shot/pass selection, not an 11v11 simulation.'}),
 freeze({id:ids[5],nativeOpenPlay:true,title:'3v3 + goalkeeper',
  attackers:freeze([10,9,11]),defenders:freeze([2,3,4]),
  description:'Three forwards face three defenders and a goalkeeper. Keep the same Rapier world and canonical physics; inspect live support, blocked lanes and genuinely resulting actions.'}),
 freeze({id:ids[6],nativeOpenPlay:true,title:'Carry · solo',attackers:freeze([10]),
  defenders:freeze([]),includeGoalkeeper:false,
  description:'One original Rapier player carries the ball by genuine shoe START/END and physical impulses. No defender, goalkeeper or other active player.'}),
 freeze({id:ids[7],title:'Pass · ground',attackers:freeze([10,9]),
  defenders:freeze([]),includeGoalkeeper:false,
  description:'Two teammates only. One distance-calibrated ground impulse after a genuine exclusive shoe START; first receiving contact may use a bounded native cushion; control is measured, never assumed.'}),
 freeze({id:ids[8],title:'Cross · lofted',attackers:freeze([10,9]),
  defenders:freeze([]),includeGoalkeeper:false,
  description:'Two teammates only. One original M33 lofted cross after a genuine exclusive shoe START; observe flight and arrival, not aerial control.'}),
 freeze({id:ids[9],title:'Shot · Empty goal',attackers:freeze([10]),
  defenders:freeze([]),includeGoalkeeper:false,
  description:'One genuine shooter, stationary ball and empty goal. Observe actual flight and full-ball goal-line crossing; no official result.'})
]);
const headerDefinition=freeze({id:'header-pair',nativeOpenPlay:true,title:'Header · from cross',
 attackers:freeze([10,9]),defenders:freeze([]),includeGoalkeeper:false,
 description:'A grounded ball and two canonical teammates in crossing geometry. The shared policy selects a real lofted cross, then a reachable physical header; no staged airborne ball or awarded outcome.'});
const chestDefinition=freeze({...headerDefinition,id:'chest-control',title:'Control · Chest',description:'Real cross from a teammate, then a physically reachable chest cushion. No automatic control.'});
const footDefinition=freeze({...headerDefinition,id:'aerial-foot-control',title:'Control · Aerial foot',attackers:freeze([10]),description:'One player receives a descending ball with a reachable raised foot. No automatic control.'});
const aerialDuelDefinition=freeze({...headerDefinition,id:'aerial-duel',title:'Aerial duel · 1v1',attackers:freeze([10]),defenders:freeze([2]),
 description:'Two opposing canonical outfield players contest one descending physical ball. Neither side is assigned a winner.'});
const loftedPassDefinition=freeze({...headerDefinition,id:'lofted-pass',title:'Pass · Lofted',description:'Two separated teammates, a genuine long lofted pass and physical receiving opportunity.'});
const volleyDefinition=freeze({...headerDefinition,id:'volley-solo',title:'Shot · Volley from cross',description:'Two teammates with a grounded ball and open crossing geometry. A real cross precedes an exclusive raised-foot first-time shot.'});
const highClaimDefinition=freeze({...headerDefinition,id:'keeper-high-cross',title:'Goalkeeper · High cross',includeGoalkeeper:true,description:'Two attacking teammates and an opposing goalkeeper. A real cross offers a high interception, grip or deflection opportunity.'});
const highInterceptDefinition=freeze({...highClaimDefinition,id:'keeper-high-intercept',title:'Goalkeeper · High interception',description:'A deeper near-side cross and a keeper starting closer to the delivery lane, to investigate interception before the intended receiver. Real pressure and outcomes are measured, not assigned.'});
const shortLoftDefinition=freeze({...loftedPassDefinition,id:'lofted-short',title:'Pass · Lofted short',defenders:freeze([2]),description:'Two teammates and one middle-lane opponent. A live blocked ground lane offers a short lofted pass.'});
const switchDefinition=freeze({...loftedPassDefinition,id:'lofted-switch',title:'Pass · Switch of play',description:'Two teammates on opposite flanks, outside ordinary ground-pass range.'});
const byId=new Map([...definitions,headerDefinition,chestDefinition,footDefinition,aerialDuelDefinition,loftedPassDefinition,volleyDefinition,highClaimDefinition,highInterceptDefinition,shortLoftDefinition,switchDefinition].map(s=>[s.id,s]));
// Private full-field research fixture: initial geometry only. Not in the
// visible LAB catalog until the full native participant path is certified.
byId.set('full-field-native',freeze({id:'full-field-native',nativeOpenPlay:true,fullField:true}));
// Keeper 1v1: deterministic source-only 60Hz tactical targets, never a
// physical impulse, teleport, scripted save, possession or match result.
const bounded=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
// COL-01: live outfield approach and support are geometric movement
// proposals only. The nearest approach reference is NOT ball possession.
// Each team can pursue the same ball; shirt numbers never select a runner.
// COL-04: choose a reachable useful support waypoint from actual open
// passing lanes. The target is movement intent, never a pass or reception.

// AERIAL-04: symmetric live intercept pursuit for loose descending balls.
// Select the most reachable outfielder independently on each team. A
// predicted reach is only movement intent, not a jump/contact award.

// COL-05: approach from the goal side when the opponent has observed
// control. Keep the second defender in a distinct cover lane. These
// are bounded movement proposals; the original mover still owns contact.


// Historical names remain aliases, not separate movement implementations.
function requireKeeperVariant(side,index){
 if(!['home','away'].includes(side)||!Number.isSafeInteger(index)||
    index<0||index>=SMALL_SIDED_VARIANT_COUNT)
  throw new TypeError('Valid 1v1 goalkeeper side and variant required');
}
export function keeperDuelAttackerTarget(side,index,attacker,ball){
 requireKeeperVariant(side,index);
 if(!attacker||attacker.id!==side+'-10'||!ball||
    ![attacker.x,attacker.y,ball.x,ball.y].every(Number.isFinite))
  throw new TypeError('Actual live 1v1 attacker and ball required');
 const dir=side==='home'?1:-1;
 const ballAhead=(ball.x-attacker.x)*dir;
 // Drive through the real ball instead of decelerating at a target 8 cm
 // behind it. When overrun, recover via original capped kinematics.
 return freeze({
  x:bounded(ball.x+dir*(ballAhead>=-0.10?1.35:-0.32),-51.99,51.99),
  y:bounded(ball.y,-33.49,33.49)
 });
}
// GK-06: pursuit of a witnessed loose ball only. Forecast a short
// interception from the actual current velocity, then continue through the
// contact point in the approach direction. No direct player or ball move.
export function keeperDuelReboundTarget(side,index,attacker,ball,velocity){
 requireKeeperVariant(side,index);
 if(!attacker||attacker.id!==side+'-10'||
    ![attacker.x,attacker.y,ball?.x,ball?.y,velocity?.x,velocity?.y].every(Number.isFinite))
  throw new TypeError('Actual live rebound and original attacker required');
 const distance=Math.hypot(ball.x-attacker.x,ball.y-attacker.y);
 const horizon=bounded(distance/14,0,0.35);
 const bx=bounded(ball.x+velocity.x*horizon,-51.75,51.75);
 const by=bounded(ball.y+velocity.y*horizon,-33.25,33.25);
 const dx=bx-attacker.x,dy=by-attacker.y,gap=Math.hypot(dx,dy);
 const dir=side==='home'?1:-1;
 const ux=gap>0.05?dx/gap:dir,uy=gap>0.05?dy/gap:0;
 return freeze({x:bounded(bx+0.65*ux,-51.99,51.99),
  y:bounded(by+0.65*uy,-33.49,33.49)});
}
// Active single-shot LAB: close a controllable live ball in the penalty
// area instead of stopping just outside the existing glove's reach.
// Return a movement target only; no contact or successful tackle claim.
export function keeperDuelCloseDownTarget(side,keeper,attacker,ball,velocity){
 if(!['home','away'].includes(side)||keeper?.id!==(side==='home'?'away':'home')+'-1'||
    attacker?.id!==side+'-10'||![keeper.x,keeper.y,attacker.x,attacker.y,
     ball?.x,ball?.y,ball?.z,velocity?.x,velocity?.y,velocity?.z].every(Number.isFinite))
  throw new TypeError('Live keeper close-down needs original players and ball');
 return planNativeKeeperCloseDown({...keeper,team:side==='home'?'away':'home'},{...attacker,team:side},ball,velocity);
}
// Open play and the isolated keeper experiment share this geometry.
// AERIAL-07: same live ballistic prediction for keeper movement and
// hand reach. Only descending points inside the keeper's own box qualify.
// Reuse the existing 2.45 m dive height envelope; a high claim can
// meet the underside of a descending ball rather than waiting at 2.05 m.


export function keeperDuelGoalkeeperTarget(side,index,attacker,ball,baseline){
 requireKeeperVariant(side,index);
 if(!attacker||attacker.id!==side+'-10'||!ball||!baseline||
    ![attacker.x,attacker.y,ball.x,ball.y,baseline.x,baseline.y]
     .every(Number.isFinite))
  throw new TypeError('Actual live attacker, ball and keeper baseline required');
 const dir=side==='home'?1:-1;
 // V01 preserves original positioning. V02+ alternate three degrees
 // of genuine keeper advance driven by CURRENT attacker/ball separation.
 const style=index===0?0:1+(index-1)%3;
 const gap=Math.hypot(ball.x-attacker.x,ball.y-attacker.y);
 const threat=bounded((1.8-gap)/1.2,0,1);
 const available=Math.max(0,(baseline.x-ball.x)*dir-1.5);
 const advance=Math.min(available,style*1.1*threat);
 return freeze({
  x:bounded(baseline.x-dir*advance,-51.99,51.99),
  y:bounded(baseline.y+bounded(ball.y-baseline.y,-4,4)*style*0.06*threat,
   -33.49,33.49)
 });
}
export const SMALL_SIDED_LAB_SCENARIOS=freeze(definitions.map(s=>
 freeze({...s,mode:'situation',goal:'situation',
  initial:freeze({preset:'roll',seed:'me-small-'+s.id+'-home',
   x:s.id==='pass-pair'?-12:30,y:s.id==='pass-pair'?8:s.id==='cross-pair'?24:0,z:0,vx:0,vy:0,vz:0}),
  focus:freeze([...s.attackers.map(n=>'home-'+n),
   ...s.defenders.map(n=>'away-'+n),...(s.includeGoalkeeper===false?[]:['away-1'])]),
  source:'original-rapier-selected-shoe-colliders-only',
  officialResult:false})
));
// Keep grounded baseline matrix stable; aerial fixtures have their own
// contact-source assertions while sharing the same scenario registry.
export const AERIAL_LAB_SCENARIOS=freeze([headerDefinition,chestDefinition,footDefinition,aerialDuelDefinition,loftedPassDefinition,volleyDefinition,highClaimDefinition,highInterceptDefinition,shortLoftDefinition,switchDefinition].map(d=>freeze({...d,mode:'situation',goal:'situation',
 initial:freeze({preset:d.id==='aerial-foot-control'?'drop':'roll',seed:'me-small-'+d.id+'-home',x:d.id==='aerial-foot-control'?17:27,y:d.id==='aerial-foot-control'?0:26,z:d.id==='aerial-foot-control'?1.6:0,vx:0,vy:0,vz:d.id==='aerial-foot-control'?-2:0}),
 focus:freeze([...d.attackers.slice().sort((a,b)=>a-b).map(n=>'home-'+n),...(d.includeGoalkeeper?['away-1']:[]),...d.defenders.map(n=>'away-'+n)]),source:'original-rapier-selected-aerial-and-shoe-colliders',officialResult:false})));
export function getSmallSidedScenario(id){
 const d=byId.get(id);
 if(!d)throw new RangeError('Unknown private small-sided situation');
 return d;
}
// Only the fixture adapter declares whether an isolated exercise can run
// unrestricted native football. This metadata never enters the action scores.
export function supportsNativeOpenPlay(id){return byId.get(id)?.nativeOpenPlay===true;}
export function smallSidedSetup(id,side,canonicalPlayers,{
 variantIndex=0,carryRunwayStart=false,tapInStart=false,firstTimeShot=false,shoulderStart=false,interceptionStart=false,blockStart=false,movingGroundReceiver=false
}={}){
 const d=getSmallSidedScenario(id);
 if(typeof movingGroundReceiver!=='boolean'||movingGroundReceiver&&(id!=='pass-pair'||interceptionStart))throw new TypeError('Moving receiver requires isolated ground pass pair');
 if(typeof blockStart!=='boolean'||blockStart&&(id!=='defender-1v1'||shoulderStart||interceptionStart))throw new TypeError('Block requires three original players');
 if(typeof interceptionStart!=='boolean'||(interceptionStart&&(id!=='pass-pair'||shoulderStart)))throw new TypeError('Interception start requires isolated rolling 1v1');
 if(typeof shoulderStart!=='boolean'||(shoulderStart&&id!=='dribble-1v1'))
  throw new TypeError('Shoulder start requires isolated 1v1');
 if(typeof firstTimeShot!=='boolean'||(firstTimeShot&&id!=='shot-solo'))
  throw new TypeError('First-time start requires isolated shooter');
 if(typeof tapInStart!=='boolean'||(tapInStart&&id!=='shot-solo'))
  throw new TypeError('Tap-in start requires isolated shooter');
 if(typeof carryRunwayStart!=='boolean'||
    (carryRunwayStart&&id!=='carry-solo'))
  throw new TypeError('Long runway is restricted to pre-kickoff Solo Carry research');
 if(!Number.isSafeInteger(variantIndex)||variantIndex<0||
    variantIndex>=SMALL_SIDED_VARIANT_COUNT)
  throw new RangeError('Small-sided variant index must be 0–29');
 if(!['home','away'].includes(side)||!Array.isArray(canonicalPlayers)||
    canonicalPlayers.length!==22||canonicalPlayers.some(p=>!p||
     typeof p.id!=='string'||!['home','away'].includes(p.team)))
  throw new TypeError('Small-sided exercise needs real canonical ordered 22-player identities');
 const opponent=side==='home'?'away':'home',dir=side==='home'?1:-1;
 if(d.fullField){
  if(carryRunwayStart||tapInStart||firstTimeShot||shoulderStart||interceptionStart||blockStart)throw new TypeError('Full field cannot use isolated experiment overrides');
  // UME-06B: reuse accepted pre-tick-zero geometry, never the restricted
  // exercise action policy. All 22 players (including both keepers) remain
  // native and active even when a particular local challenge is staged.
  const geometry=variantIndex===0?null:smallSidedSetup(
   ['keeper-1v1','duel-3v3','defender-1v1'][(variantIndex-1)%3],
   side,canonicalPlayers,{variantIndex:Math.floor((variantIndex-1)/3)});
  const staged=geometry?.staged??freeze(canonicalPlayers.map(p=>p.id===side+'-10'?freeze({...p,x:-dir*0.35,y:0,baseX:-dir*0.35,baseY:0}):p));
  const activeIds=freeze(staged.map(p=>p.id));
  if(new Set(activeIds).size!==22||!physicallySeparated(staged,1.15))throw new TypeError('Full field requires 22 distinct separated canonical participants');
  return freeze({id,side,opponent,variantIndex,activeIds,staged,fullField:true,
   ball:freeze({preset:'roll',seed:'me-native-full-field-'+side+'-'+variantIndex,x:geometry?.ball.x??0,y:geometry?.ball.y??0,z:0,vx:0,vy:0,vz:0}),genuinePhysicalPlayers:22,officialMatchResult:null});
 }
 const activeIds=freeze(canonicalPlayers.filter(p=>
   (d.includeGoalkeeper!==false&&p.id===opponent+'-1')||
   d.attackers.some(n=>p.id===side+'-'+n)||
   (d.defenders.some(n=>p.id===opponent+'-'+n)||(interceptionStart&&p.id===opponent+'-2'))
 ).map(p=>p.id));
 if(activeIds.length!==d.attackers.length+d.defenders.length+(interceptionStart?1:0)+
    (d.includeGoalkeeper===false?0:1)||
    new Set(activeIds).size!==activeIds.length)
  throw new TypeError('Every real small-sided attacker/defender/keeper must have a canonical identity');
 // Identical seed and relative coordinates for HOME/AWAY; only attacking
 // X is mirrored. Inactive canonical players are also included in the 0.98 m
 // separation guard, even though only selected players have Rapier shoes.
 function stage(positions){
  return freeze(canonicalPlayers.map(p=>{
   if(!activeIds.includes(p.id))return p;
   const [x,y]=positions.get(p.id);
   return freeze({...p,x:dir*x,y:y,baseX:dir*x,baseY:y,
    vx:0,vy:0,blockedBy:null,...(shoulderStart?{facingRad:dir===1?0:Math.PI}:{})});
  }));
 }
 // AERIAL-02 LAB: before-tick-zero placement only. All action choices
 // are made by the same live native policy; no heading intent override.
 if(id==='header-pair'||id==='chest-control'||id==='volley-solo'){
  const random=seededGeometry(id,variantIndex);
  for(let attempt=0;attempt<96;attempt++){
   const flank=variantIndex%2===0?1:-1;
   const bx=27+random()*2,by=flank*(25+random()*2);
   // Deeper delivery across the goal area towards the far-post runner.
   // A volley receiver starts around the penalty spot, leaving room to
   // pursue the lower descending interception of the same cross trajectory.
   const rx=id==='volley-solo'?39+random()*3:46+random()*2,ry=-flank*(4+random()*2);
   const staged=freeze(stage(new Map([[side+'-10',[bx-0.30,by]],[side+'-9',[rx,ry]]])).map(p=>p.id===side+'-9'?
    freeze({...p,facingRad:Math.atan2(by-ry,dir*(bx-rx))}):p));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,
    ball:freeze({preset:'roll',seed:'me-small-'+id+'-v'+variantIndex+'-'+side,
     x:dir*bx,y:by,z:0,vx:0,vy:0,vz:0}),aerialSurface:id==='header-pair'?'head':id==='volley-solo'?'foot':'chest',genuinePhysicalPlayers:2,officialMatchResult:null});
  }
  throw new RangeError('No collision-free original aerial header setup');
 }
 if(id==='aerial-foot-control'){
  const random=seededGeometry(id,variantIndex);
  for(let attempt=0;attempt<96;attempt++){
   // Isolate receiving well outside the live shooting lane. Keep the
   // same seeded relative geometry and unrestricted shared action policy.
   const x=10+random()*10,y=-12+random()*24,gap=0.35+random()*0.12;
   const staged=stage(new Map([[side+'-10',[x,y]]]));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,aerialSurface:'foot',
    ball:freeze({preset:'drop',seed:'me-small-foot-v'+variantIndex+'-'+side,x:dir*(x+gap),y,z:1.5+random()*0.3,vx:-dir*0.4,vy:0,vz:-2}),
    genuinePhysicalPlayers:1,officialMatchResult:null});
  }
  throw new RangeError('No collision-free original raised foot setup');
 }
 if(id==='aerial-duel'){
  const random=seededGeometry(id,variantIndex);
  for(let attempt=0;attempt<96;attempt++){
   const x=18+random()*15,y=-11+random()*22;
   const near=0.70+random()*0.20,far=1.15+random()*0.35;
   const left=variantIndex%2===0?near:far,right=variantIndex%2===0?far:near;
   const staged=stage(new Map([[side+'-10',[x-left,y]],[opponent+'-2',[x+right,y]]]));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,aerialSurface:'head',
    ball:freeze({preset:'drop',seed:'me-small-aerial-duel-v'+variantIndex+'-'+side,x:dir*x,y,z:3.4+random()*0.4,vx:dir*(random()-0.5)*0.7,vy:0,vz:-0.4}),
    genuinePhysicalPlayers:2,officialMatchResult:null});
  }
  throw new RangeError('No collision-free original aerial duel setup');
 }
 if(id==='lofted-pass'){
  const random=seededGeometry(id,variantIndex);
  for(let attempt=0;attempt<96;attempt++){
   const x=-23+random()*8,y=-8+random()*16,distance=32+random()*10,dy=(random()-0.5)*14;
   const staged=stage(new Map([[side+'-10',[x-0.30,y]],[side+'-9',[x+distance,y+dy]]]));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,aerialSurface:'foot',
    ball:freeze({preset:'roll',seed:'me-small-lofted-pass-v'+variantIndex+'-'+side,x:dir*x,y,z:0,vx:0,vy:0,vz:0}),
    genuinePhysicalPlayers:2,officialMatchResult:null});
  }
  throw new RangeError('No collision-free original lofted pass setup');
 }
 if(id==='lofted-short'||id==='lofted-switch'){
  const random=seededGeometry(id,variantIndex),flank=variantIndex%2===0?1:-1;
  for(let attempt=0;attempt<96;attempt++){
   const short=id==='lofted-short';
   const x=-22+random()*7,y=short?-8+random()*16:flank*(17+random()*4);
   const dx=short?13+random()*5:1+random()*5,dy=short?(random()-0.5)*5:-flank*(34+random()*8);
   const distance=Math.hypot(dx,dy);
   // Place the passer behind the stationary ball along the delivery
   // direction, rather than asking a planted east/west shoe to launch
   // an almost perpendicular cross-field ball through the lower leg.
   const positions=new Map([[side+'-10',short?[x-0.30,y]:[x-0.30*dx/distance,y-0.30*dy/distance]],[side+'-9',[x+dx,y+dy]]]);
   // A blocked short lane, not a contested receiving point. Keep the
   // opponent inside the existing middle-lane obstruction envelope,
   // with enough starting separation for a genuine receiving opportunity.
   // The opponent retains normal movement and every permitted contact.
   if(short){
    const flankOffset=(random()-.5)*.5;
    positions.set(opponent+'-2',[x+dx*.30,y+dy*.30+(flankOffset>=0?1:-1)*(.85+Math.abs(flankOffset))]);
   }
   const staged=freeze(stage(positions).map(p=>!short&&p.id===side+'-10'?
    freeze({...p,facingRad:Math.atan2(dy,dir*dx)}):p));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,aerialSurface:'foot',
    ball:freeze({preset:'roll',seed:'me-small-'+id+'-v'+variantIndex+'-'+side,x:dir*x,y,z:0,vx:0,vy:0,vz:0}),
    genuinePhysicalPlayers:short?3:2,officialMatchResult:null});
  }
  throw new RangeError('No collision-free original lofted pass setup');
 }
 if(id==='keeper-high-cross'||id==='keeper-high-intercept'){
  const intercept=id==='keeper-high-intercept';
  const random=seededGeometry(id,variantIndex);
  for(let attempt=0;attempt<96;attempt++){
   const flank=variantIndex%2===0?1:-1;
   // The short near-side delivery may never supply a descending high
   // hand opportunity. Give this exercise a genuine deeper flight path.
   const bx=intercept?34+random()*2:29+random()*2,by=flank*(intercept?28+random()*2:25+random()*2);
   const rx=intercept?46+random()*2:41+random()*2,ry=flank*(intercept?4+random()*2:-(2+random()*3));
   // Keeper is offset from the original passing lane; normal movement
   // and the existing reach planner decide if he gets there first.
   const gx=intercept?rx-3.2-random()*0.8:49+random()*1.2,
    gy=flank*(intercept?Math.abs(ry)+1+random():random()*1.2);
   const staged=stage(new Map([[side+'-10',[bx-0.30,by]],[side+'-9',[rx,ry]],[opponent+'-1',[gx,gy]]]));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,aerialSurface:'head',
    ball:freeze({preset:'roll',seed:'me-small-keeper-high-v'+variantIndex+'-'+side,x:dir*bx,y:by,z:0,vx:0,vy:0,vz:0}),
    genuinePhysicalPlayers:3,officialMatchResult:null});
  }
  throw new RangeError('No collision-free original keeper high cross setup');
 }
 // PASS-01: before-tick-zero geometry only. No opponent or keeper.
 if(id==='pass-pair'){
  const random=seededGeometry(id,variantIndex);
  const distanceM=movingGroundReceiver?[6,8,10][Math.floor(variantIndex/3)%3]:[6,12,20][variantIndex%3];
  for(let attempt=0;attempt<96;attempt++){
   const bx=variantIndex===0?-12:-16+random()*5;
   const by=variantIndex===0?8:5+random()*7;
   const angle=variantIndex===0?0:(random()-0.5)*0.52;
   const rx=bx+distanceM*Math.cos(angle),ry=by+distanceM*Math.sin(angle);
   const positions=new Map([[side+'-10',[bx-(movingGroundReceiver?1.15:0.30),by]],[side+'-9',[rx,ry]]]);
   if(interceptionStart){
    const fraction=0.40+0.20*random(),lateral=(variantIndex%2===0?1:-1)*(0.75+random()*0.65);
    positions.set(opponent+'-2',[bx+fraction*(rx-bx)-Math.sin(angle)*lateral,by+fraction*(ry-by)+Math.cos(angle)*lateral]);
   }
   const motion=movingGroundReceiver?['forward','lateral','diagonal'][variantIndex%3]:null;
   const lateral=variantIndex%2===0?1:-1;
   const runX=motion==='forward'?8:motion==='diagonal'?5.66:0,runY=motion==='lateral'?8*lateral:motion==='diagonal'?5.66*lateral:0;
   const run=motion?freeze({kind:motion,receiverId:side+'-9',target:freeze({x:dir*(rx+runX),y:ry+runY})}):null;
   const staged=freeze(stage(positions).map(p=>p.id===side+'-9'?
    freeze({...p,facingRad:run?Math.atan2(runY,dir*runX):Math.atan2(by-ry,dir*(bx-rx))}):p));
   if(!physicallySeparated(staged,1.15)){
    if(variantIndex===0&&!interceptionStart)break;
    continue;
   }
   return freeze({id,side,opponent,variantIndex,activeIds,staged,...(interceptionStart?{interceptionStart:true}:{}),...(run?{movingGroundReceiver:run}:{}),
    ball:freeze({preset:'roll',seed:'me-small-pass-pair-v'+variantIndex+'-'+side+(run?'-moving':''),
     x:dir*bx,y:by,z:0,vx:0,vy:0,vz:0}),
    genuinePhysicalPlayers:interceptionStart?3:2,officialMatchResult:null});
  }
  throw new RangeError('No collision-free isolated pass setup');
 }
 // CROSS-01: stationary penalty-area target, native wide actor.
 if(id==='cross-pair'){
  const random=seededGeometry(id,variantIndex);
  for(let attempt=0;attempt<96;attempt++){
   const bx=variantIndex===0?30:28+random()*8;
   const by=variantIndex===0?24:22+random()*6;
   const rx=variantIndex===0?42:39+random()*6;
   const ry=variantIndex===0?4:1+random()*8;
   const positions=new Map([[side+'-10',[bx-0.30,by]],[side+'-9',[rx,ry]]]);
   const staged=freeze(stage(positions).map(p=>p.id===side+'-9'?
    freeze({...p,facingRad:Math.atan2(by-ry,dir*(bx-rx))}):p));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,
    ball:freeze({preset:'roll',seed:'me-small-cross-pair-v'+variantIndex+'-'+side,
     x:dir*bx,y:by,z:0,vx:0,vy:0,vz:0}),
    genuinePhysicalPlayers:2,officialMatchResult:null});
  }
  throw new RangeError('No collision-free isolated cross setup');
 }
 // SHOT-05: a rolling ball approaches the original stationary shoe
 // from six directions and five speed bands. Stage only before tick zero.
 if(id==='shot-solo'&&firstTimeShot){
  const random=seededGeometry('shot-first-time',variantIndex);
  const angles=[Math.PI/2,-Math.PI/2,Math.PI/3,-Math.PI/3,2*Math.PI/3,-2*Math.PI/3];
  const angle=angles[variantIndex%angles.length];
  const speed=4+Math.floor(variantIndex/angles.length)*0.75;
  const ux=Math.cos(angle),uy=Math.sin(angle),travel=1.05;
  for(let attempt=0;attempt<96;attempt++){
   const contactX=tapInStart?48.0+random()*2.7:26+random()*12;
   const contactY=tapInStart?-1.7+random()*3.4:-10+random()*20;
   // Existing native shoe centre is 0.22m ahead of the player.
   const staged=stage(new Map([[side+'-10',[contactX-0.22,contactY]]]));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,firstTimeShot:true,
    ball:freeze({preset:'roll',seed:'me-small-shot-first-time-'+(tapInStart?'tap-in-':'')+'v'+variantIndex+'-'+side,
     x:dir*(contactX-travel*ux),y:contactY-travel*uy,z:0,vx:dir*speed*ux,vy:speed*uy,vz:0}),
    genuinePhysicalPlayers:1,officialMatchResult:null});
  }
  throw new RangeError('No collision-free first-time shot setup');
 }
 // SHOT-01: one original physical shooter and a stationary ball.
 if(id==='shot-solo'){
  const random=seededGeometry(id,variantIndex);
  for(let attempt=0;attempt<96;attempt++){
   const fixed=variantIndex===0&&attempt===0;
   const bx=tapInStart?52.5-(fixed?3:1+random()*4.5):variantIndex===0?30:24+random()*17;
   const by=tapInStart?(fixed?1.8:-2.25+random()*4.5):variantIndex===0?0:-14+random()*28;
   const staged=stage(new Map([[side+'-10',[bx-0.30,by]]]));
   if(!physicallySeparated(staged,1.15))continue;
   return freeze({id,side,opponent,variantIndex,activeIds,staged,
    ball:freeze({preset:'roll',seed:'me-small-shot-solo-'+(tapInStart?'tap-in-':'')+'v'+variantIndex+'-'+side,
     x:dir*bx,y:by,z:0,vx:0,vy:0,vz:0}),
    genuinePhysicalPlayers:1,officialMatchResult:null});
  }
  throw new RangeError('No collision-free isolated shot setup');
 }
 const original=new Map([
  [side+'-10',[(id==='dribble-1v1'||id==='carry-solo')?29.45:id==='keeper-1v1'?29.50:29.72,0]],
  [side+'-9',[32,-6]],
  [side+'-11',[32,7]],
  [opponent+'-2',[34,2.7]],
  [opponent+'-3',[38,-5.7]],
  [opponent+'-4',[39,7.7]],
  [opponent+'-1',[48,0]]
 ]);
 let staged,ballX=30,ballY=0;
 if(blockStart){
  const random=seededGeometry(id,variantIndex);let accepted=false;
  for(let attempt=0;attempt<96&&!accepted;attempt++){
   const bx=34+random()*6,by=(variantIndex%2===0?1:-1)*(1.0+random()*3.5);
   const dx=2.0+random()*3.0,aimY=Math.sign(by)*2.65;
   const laneY=by+(aimY-by)*dx/(52.5-bx);
   const offset=(variantIndex%4<2?1:-1)*(variantIndex%3===0?0.15:variantIndex%3===1?0.65:1.25);
   const positions=new Map([[side+'-10',[bx-0.30,by]],[opponent+'-2',[bx+dx,laneY+offset]],[opponent+'-1',[50,0]]]);
   const candidate=stage(positions);
   if(physicallySeparated(candidate,1.15)){staged=candidate;ballX=bx;ballY=by;accepted=true;}
  }
  if(!accepted)throw new RangeError('No collision-free shot-block setup');
 }else if(shoulderStart){
  // Dedicated shoulder fixture: both actors start in the same running
  // direction, already alongside. No retreat or lateral chase to set up contact.
  const random=seededGeometry(id,variantIndex);
  let accepted=false;
  for(let attempt=0;attempt<96&&!accepted;attempt++){
   const fixed=variantIndex===0&&attempt===0;
   const bx=fixed?30:27+random()*6,by=fixed?0:-6+random()*12;
   const ax=bx-(fixed?0.55:0.50+random()*0.15);
   const lateral=(variantIndex%2===0?1:-1)*(fixed?1.16:1.15+random()*0.10);
   const longitudinal=fixed?0:(random()-0.5)*0.30;
   const positions=new Map([[side+'-10',[ax,by]],[opponent+'-2',[ax+longitudinal,by+lateral]]]);
   const candidate=stage(positions);
   if(physicallySeparated(candidate,1.15)){staged=candidate;ballX=bx;ballY=by;accepted=true;}
  }
  if(!accepted)throw new RangeError('No collision-free paired shoulder start');
 }else if(variantIndex===0){
  staged=stage(original);
 }else{
  const random=seededGeometry(id,variantIndex);
  let accepted=false;
  for(let attempt=0;attempt<96&&!accepted;attempt++){
   const bx=27+random()*6,by=-6+random()*12;
   const positions=new Map([
    [side+'-10',(id==='dribble-1v1'||id==='carry-solo')?
     [bx-0.50-random()*0.17,by+(random()-0.5)*0.20]:
     id==='keeper-1v1'?
     [bx-0.50-random()*0.22,by+(random()-0.5)*0.38]:
     [bx-0.25-random()*0.26,by+(random()-0.5)*0.20]],
    [side+'-9',[bx+1.8+random()*2.4,by-4.8-random()*2.8]],
    [side+'-11',[bx+1.8+random()*2.4,by+4.8+random()*2.8]],
    [opponent+'-2',id==='dribble-1v1'?
     [bx+2.2+random()*2.2,by-2.2+random()*4.4]:
     [bx+3.2+random()*2.5,by-1+random()*4]],
    [opponent+'-3',[bx+7+random()*2.7,by-4.6-random()*2.7]],
    [opponent+'-4',[bx+8+random()*2.7,by+4.6+random()*2.7]],
    [opponent+'-1',[46.7+random()*2.2,
      Math.max(-4,Math.min(4,by*0.35+(random()-0.5)*1.8))]]
   ]);
   const candidate=stage(positions);
   if(physicallySeparated(candidate,1.15)){
    staged=candidate;ballX=bx;ballY=by;accepted=true;
   }
  }
  if(!accepted)throw new RangeError('No collision-free seeded small-sided start');
 }
 // An opt-in 10s experiment starts 30m further back. Move only the
 // original active runner and the initial ball BEFORE tick zero; the ball,
 // both native shoe colliders and all subsequent 60Hz motion remain Rapier.
 // No post-kickoff teleport, goal-line interception or artificial wall.
 if(carryRunwayStart){
  const startX=staged.find(p=>p.id===side+'-10').x;
  const offsetX=-dir*30;
  staged=freeze(staged.map(p=>p.id!==side+'-10'?p:
   freeze({...p,x:startX+offsetX,baseX:p.baseX+offsetX})));
  ballX-=30;
 }
 if(!physicallySeparated(staged,0.98))
  throw new RangeError('Original 22-player hard separation must hold at tick zero');
 return freeze({
  id,side,opponent,variantIndex,activeIds,staged,
  ...(carryRunwayStart?{carryRunwayStart:true}:{}),
  ...(shoulderStart?{shoulderStart:true}:{}),
  ...(blockStart?{blockStart:true}:{}),
  ball:freeze({preset:'roll',
   seed:'me-small-'+id+(variantIndex===0?'':'-v'+variantIndex)+'-'+side,
   x:dir*ballX,y:ballY,z:0,vx:0,vy:0,vz:0}),
  genuinePhysicalPlayers:activeIds.length,
  officialMatchResult:null
 });
}

// Choose at most one reachable aerial approach per side. Higher surfaces
// are considered first; if unreachable, a lower permitted surface can be
// chosen. The physical jump/control controllers still own actual contact.


// SE-04B.1: fixture boundary translates the accepted isolated delivery
// setup into ordinary destination requests. A request never writes motion,
// creates contact, or grants reception. Live reception keeps its exact
// existing planner target object (also used by the movement receipt).
export function createIsolatedDeliveryIntentProvider(fixture){
 if(!fixture||fixture.interceptionStart||!['pass-pair','cross-pair','shot-solo'].includes(fixture.id))return ()=>null;
 const holdBase=freeze({kind:'hold-base'}),holdCurrent=freeze({kind:'hold-current'});
 const initiator=fixture.side+'-10';
 const start=freeze({kind:'destination',target:freeze({x:fixture.ball.x+(fixture.side==='home'?0.10:-0.10),y:fixture.ball.y})});
 const moving=fixture.movingGroundReceiver;
 const run=moving?freeze({kind:'destination',target:moving.target}):null;
 return (player,{released=false,liveDelivery=null}={})=>{
  if(fixture.firstTimeShot)return holdBase;
  if(fixture.id==='pass-pair'&&liveDelivery?.kind==='ground-receive-approach')
   return freeze({kind:'destination',target:liveDelivery.plan.target});
  if(moving&&player.id===moving.receiverId)return released?holdCurrent:run;
  return player.id===initiator?start:holdBase;
 };
}

// SE-04B.2: contested delivery fixtures supply destination requests through
// the same boundary. Live intervention and recovery geometry remain owned
// by the original shared planners. No new phase or contact is inferred.
export function createDeliveryDestinationIntentProvider(fixture){
 const isolated=createIsolatedDeliveryIntentProvider(fixture);
 if(!fixture||!fixture.blockStart&&!fixture.interceptionStart)return isolated;
 const holdBase=freeze({kind:'hold-base'}),holdCurrent=freeze({kind:'hold-current'});
 const initiator=fixture.side+'-10',defender=fixture.opponent+'-2';
 const destination=target=>freeze({kind:'destination',target});
 const start=destination(freeze({x:fixture.ball.x+(fixture.side==='home'?0.10:-0.10),y:fixture.ball.y}));
 return (player,{blockPhase,interceptionPhase,defensiveKind,blockTarget,interceptionTarget,recover}={})=>{
  if(fixture.blockStart){
   if(player.id===initiator)return blockPhase==='ready'?start:holdCurrent;
   if(player.id===defender){
    const live=defensiveKind==='block'?blockTarget:null;
    return live!=null?destination(live):blockPhase==='blocked'?destination(recover()):holdCurrent;
   }
   // The goalkeeper still uses its ordinary downstream planner.
   return null;
  }
  if(player.id===defender){
   if(['intercepted','collected'].includes(interceptionPhase))return destination(recover());
   if(interceptionPhase==='flight'){
    const live=defensiveKind==='interception'?interceptionTarget:null;
    return destination(live??recover());
   }
   return holdBase;
  }
  return player.id===initiator&&interceptionPhase==='ready'?start:holdBase;
 };
}

// SE-04B.3: keeper destination intent shares the established live
// interception/close-down geometry. Isolated variant positioning and
// default polarity remain explicit compatibility at this boundary.
export function resolveNativeKeeperDestinationIntent(player,{fixture,collective,control,players,activeIds,ball,ballPosition,velocity,attackPolarity,closeDown,baseline}={}){
 const destination=target=>freeze({kind:'destination',target});
 if(collective&&player.role==='goalkeeper')return resolveNativeCollectiveKeeperIntent(player,{control,players,activeIds,ball,ballPosition,velocity,attackPolarity,baseline});
 if(!fixture||player.id!==fixture.opponent+'-1')return null;
 const base=baseline(player.team,ball);
 if(collective)return destination(base);
 const attacker=players.find(a=>a.id===fixture.side+'-10');
 if(closeDown){
  const challenge=keeperDuelCloseDownTarget(fixture.side,player,attacker,ballPosition,velocity);
  if(challenge)return destination(challenge);
 }
 return destination(fixture.id==='keeper-1v1'?keeperDuelGoalkeeperTarget(fixture.side,fixture.variantIndex,attacker,ball,base):base);
}
export function resolveKeeperDuelAttackerIntent(fixture,player,{rebound,ball,velocity}={}){
 if(fixture?.id!=='keeper-1v1'||player.id!==fixture.side+'-10')return null;
 return freeze({kind:'destination',target:rebound?
  keeperDuelReboundTarget(fixture.side,fixture.variantIndex,player,ball,velocity):
  keeperDuelAttackerTarget(fixture.side,fixture.variantIndex,player,ball)});
}

// SE-04B.4: the original live descending delivery geometry. The caller
// supplies the accepted surface height; no LAB ID or result authority.

// Remaining fixed fallback requests belong to the fixture boundary, not
// the mover. Retain the old explicit slot assignment and offsets until
// their separate replacement is validated; never synthesize an action.
export function createFallbackMovementIntentProvider(fixture,limits){
 if(!fixture)return ()=>null;
 const attack=fixture.side==='home'?1:-1,initiator=fixture.side+'-10';
 const destination=target=>freeze({kind:'destination',target});
 const boundedTarget=(x,y)=>freeze({x:bounded(x,-limits.maxX,limits.maxX),y:bounded(y,-limits.maxY,limits.maxY)});
 return (player,{ball,velocity,rebound,carryOffset}={})=>{
  if(player.team===fixture.side){
   if(player.id===initiator)return resolveKeeperDuelAttackerIntent(fixture,player,{rebound,ball,velocity})??
    destination(freeze({x:ball.x+attack*(fixture.id==='carry-solo'?carryOffset:fixture.id==='dribble-1v1'?-0.40:-0.08),y:ball.y}));
   const wing=player.id.endsWith('-9')?-1:1;
   return destination(boundedTarget(ball.x-attack*3,ball.y+wing*5));
  }
  const lane=player.id.endsWith('-3')?-3:player.id.endsWith('-4')?4:0;
  return destination(boundedTarget(ball.x+attack*1.2,ball.y+lane));
 };
}
// A moving receiver request may end only after the same authentic prior
// pass receipt. Share its approach classification with pace and journal.
export function advanceMovingReceiverRelease(fixture,released,action,tick){
 return released||!!(fixture?.movingGroundReceiver&&action?.tick===tick&&action.action==='pass'&&
  action.playerId===fixture.side+'-10'&&action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true);
}
export function isMovingReceiverApproach(fixture,playerId,released){
 return playerId===fixture?.movingGroundReceiver?.receiverId&&!released;
}

// SE-04B.6: fixture classification belongs at the LAB boundary. A
// pre-bound engine mask always wins, exactly as in the direct mover.
export function resolveLabMovementPolicy(fixture,{boundNativeFundamentals=null,collective=false,directedDribble=false,duelTackleProfile='mixed'}={}){
 const defensiveMask=boundNativeFundamentals??nativeLabFundamentalMask({
  id:fixture?.id,collective,interceptionStart:fixture?.interceptionStart,
  blockStart:fixture?.blockStart,directedDribble,duelTackleProfile});
 return resolveNativeMovementPolicy({defensiveMask,collective,aerialRestriction:fixture?.aerialSurface??'all',
  crossSurface:nativeLabAerialSequence(fixture??{})?.surface??null});
}

// SE-04B.23: the physical construction adapter translates the original
// exercise into immutable capabilities, restrictions and sequence descriptors.
// These descriptors do not prove any contact or grant action authority.
export function resolveLabPhysicalActionPolicy(fixture,{collective=false,keeperSingleShot=false,directedDribble=false,duelTackleProfile='mixed'}={}){
 const nativeFundamentals=nativeLabFundamentalMask({id:fixture?.id,collective,
  interceptionStart:fixture?.interceptionStart,blockStart:fixture?.blockStart,
  keeperSingleShot,directedDribble,duelTackleProfile});
 const aerialSequence=nativeLabAerialSequence(fixture??{});
 const aerialRestriction=fixture?.aerialSurface??'all';
 const aerialSurfaces=nativePermittedAerialSurfaces(nativeFundamentals,aerialRestriction,collective);
 return freeze({nativeFundamentals,aerialSequence,aerialRestriction,aerialSurfaces,
  nativeAerialEnabled:aerialSurfaces.length>0,keeperSequence:aerialSequence?.surface==='glove'?aerialSequence:null});
}

// SE-04B.24: isolated executor configuration belongs to the LAB adapter.
// The physical executor still owns validation, contact, action and result gates.
export function resolveLabExecutorContext(fixture,{keeperSingleShot=false,autonomousCarry=false,
 isolatedCarry=false,collective=false,directedDribble=false,isolatedShotProfile='power',firstTimeShot=false}={}){
 return freeze({
  keeperSingleShotSide:keeperSingleShot?fixture.side:null,
  blockShotSide:fixture?.blockStart?fixture.side:null,
  allowPhysicalCarry:autonomousCarry||isolatedCarry||collective||keeperSingleShot||
   (fixture?.variantIndex>0&&!['pass-pair','cross-pair','shot-solo'].includes(fixture.id)),
  ...(fixture?.id==='pass-pair'?(fixture.interceptionStart?{interceptionPassSide:fixture.side}:{isolatedPassSide:fixture.side}):{}),
  ...(fixture?.id==='cross-pair'?{isolatedCrossSide:fixture.side}:{}),
  ...(fixture?.id==='shot-solo'?{isolatedShotSide:fixture.side,isolatedShotProfile,firstTimeShot}:{}),
  ...(fixture?{activePlayerIds:fixture.activeIds}:{}),
  ...(isolatedCarry?{isolatedDribbleContext:freeze({
   situationId:fixture.id,attackingSide:fixture.side,variantIndex:fixture.variantIndex,
   ...(directedDribble?{directed:true}:{})})}:{}),
  ...(!collective&&fixture?.variantIndex>0&&!fixture.blockStart&&!['pass-pair','cross-pair','shot-solo'].includes(fixture.id)?{
   smallSidedDecisionContext:freeze({situationId:fixture.id,variantIndex:fixture.variantIndex,attackingSide:fixture.side})}:{})
 });
}

// SE-04B.25: translate the fixture's keeper construction scope only.
 // Actor objects and roster ordering are retained; physical dives, grip,
 // contact and per-tick authority stay in their existing native owners.
export function resolveLabKeeperConstructionContext(fixture,stagedPlayers,{bodyGuardEnabled=false,collective=false}={}){
 const nativeKeeperActors=bodyGuardEnabled?(collective?
  stagedPlayers.filter(p=>fixture.activeIds.includes(p.id)&&p.role==='goalkeeper'):
  (fixture?.id==='keeper-1v1'||fixture?.blockStart)?
   stagedPlayers.filter(p=>p.id===fixture.opponent+'-1'):[]):[];
 return freeze({nativeKeeperActors,nativeOpenPlayIds:collective&&nativeKeeperActors.length?fixture.activeIds:null});
}

// SE-04B.26: only translate the prevalidated LAB observer construction scope.
// Native observers retain participant validation, tick sequencing, physical
// contact witnesses, action policy and all transition/state ownership.
export function resolveLabObserverConstructionContext(fixture,stagedPlayers,{collective=false,directedDribble=false}={}){
 const collectiveContext=collective?freeze({activeIds:fixture.activeIds,
  outfieldIds:stagedPlayers.filter(p=>fixture.activeIds.includes(p.id)&&p.role!=='goalkeeper').map(p=>p.id)}):null;
 return freeze({collectiveContext,directedDuelSide:directedDribble?fixture.side:null});
}

// SE-04B.27: only resolve the prevalidated LAB body-guard construction scope.
// Native collider creation, masks, feedback and physical witnesses remain native.
export function resolveLabBodyGuardConstructionContext(fixture,{bodyGuardEnabled=false}={}){
 return bodyGuardEnabled?freeze({activeIds:fixture.activeIds,fullFieldNative:fixture.fullField===true}):null;
}

// SE-04B.28: translate only the prevalidated fixture-specific shoe options.
// Physical constants, research tuning and the shared Rapier queue are still
// supplied by the existing core; contact creation and authority stay native.
export function resolveLabShoeConstructionContext(fixture,{pairedShoeBridge=false,isolatedCarry=false,
 firstTimeShot=false,isolatedShotProfile='power',directedDribble=false,ballRadius,
 historicalCarryPhysics,soloTuning,intentDrivenSoloCarry}={}){
 return freeze({
  ...(pairedShoeBridge&&fixture.id==='carry-solo'?{pairedCarryReadoutId:fixture.side+'-10',...soloTuning}:{}),
  ...(fixture?{activePlayerIds:fixture.activeIds,fullFieldNative:fixture.fullField===true}:{}),
  ...(firstTimeShot&&isolatedShotProfile!=='tap-in'?{firstTimeShotReleaseId:fixture.side+'-10'}:{}),
  ...(isolatedCarry&&!pairedShoeBridge?{
   isolatedGroundDribbleBallCentreZ:ballRadius,historicalCarryMaterial:historicalCarryPhysics,
   dribbleAttackerId:fixture.side+'-10',
   ...(directedDribble?{sharedDuelStride:true}:{}),
   soloCarry:fixture.id==='carry-solo',
   ...(fixture.id==='carry-solo'?{...soloTuning,intentDrivenSoloCarry}:{})
  }:{})
 });
}

// SE-04B.29: translate prevalidated fixture scope used during native execution.
// No authority is granted here: referee construction, genuine contact/shot
// witnesses, restart suppression and canonical shielding gates remain in core.
export function resolveLabRuntimeContext(fixture,{collective=false,keeperSingleShot=false}={}){
 return freeze({
  refereeEnabled:!!(fixture?.fullField&&collective),
  crossGroundContactEnabled:fixture?.id==='cross-pair',
  keeperSingleShotActorId:keeperSingleShot?fixture.side+'-10':null,
  shieldParticipantIds:fixture?fixture.activeIds:null
 });
}

// SE-04B.30: only translate fixture construction scope and diagnostic presence.
// Native material selection, paired-shoe policy, ordinary lineup fallback and
// actual snapshot producers stay with their existing core owners.
export function resolveLabInitialContext(fixture,{collective=false}={}){
 return freeze({
  fixturePresent:!!fixture,
  isolatedCarry:!collective&&(fixture?.id==='dribble-1v1'||fixture?.id==='carry-solo'),
  activePlayerIds:fixture?.activeIds,
  stagedPlayers:fixture?fixture.staged:null
 });
}

// SE-04B.33: classify early research admission predicates, without authority.
 // Keep strict equality (including null versus unknown IDs); all error order,
 // opt-in validation and native world construction remain in core.
export function resolveLabResearchAdmissionScope(situation){
 return freeze({
  ordinary:situation===null,
  isolatedShot:situation==='shot-solo',
  passPair:situation==='pass-pair',
  soloCarry:situation==='carry-solo',
  dribbleDuel:situation==='dribble-1v1'
 });
}

// SE-04B.32: exercise classification for existing admission guards only.
 // Preserve exact legacy predicates, including unknown IDs; this is not a
 // validation result. Core still validates flags, authority, and fixture setup.
export function resolveLabAdmissionScope(situation){
 return freeze({
  bodyGuardEligible:!(situation===null||['pass-pair','cross-pair','shot-solo'].includes(situation)),
  collectiveEligible:supportsNativeOpenPlay(situation),
  fullField:situation==='full-field-native',
  directedDribble:situation==='dribble-1v1',
  block:situation==='defender-1v1',
  interception:situation==='pass-pair',
  keeperSingleShot:situation==='keeper-1v1'
 });
}

// SE-04B.31: translate diagnostic fixture options at the LAB boundary.
 // Keep both original setup calls, their order, and all validation in core.
 // This mapping does not validate a request, select a mechanic or grant authority.
export function resolveLabSetupOptions(situation,{variantIndex,carryRunwayStart,bodyRelativeCarryStance,
 isolatedShotProfile,firstTimeShot,duelTackleProfile,movingGroundReceiver}){
 return {variantIndex,carryRunwayStart,rotatedCarryDuel:bodyRelativeCarryStance&&situation==='dribble-1v1',
  tapInStart:isolatedShotProfile==='tap-in',firstTimeShot,shoulderStart:duelTackleProfile==='shoulder',
  interceptionStart:duelTackleProfile==='interception',blockStart:duelTackleProfile==='block',movingGroundReceiver};
}

// SE-04B.34: fixture construction adapters; never grant gameplay authority.
 // Null alone denotes an ordinary world. Keep both original core call sites
 // (admission and construction), their order, and special shot validation.
export function resolveLabFixture(situation,side,canonicalPlayers,options){
 return situation===null?null:smallSidedSetup(situation,side,canonicalPlayers,resolveLabSetupOptions(situation,options));
}

export function resolveLabShotStart(side,canonicalPlayers,{variantIndex,isolatedShotProfile,firstTimeShot}){
 return smallSidedSetup('shot-solo',side,canonicalPlayers,{
  variantIndex,tapInStart:isolatedShotProfile==='tap-in',firstTimeShot
 }).ball;
}

// SE-04B.35: exclusive source compatibility, not permission to construct a world.
 // Preserve truthiness and strict null semantics; core still owns admission
 // order, the exact error, and all prior and subsequent authority checks.
export function labFixtureExclusiveSourceAllowed({feet,actions,bodyColliders,sharedContact,
 halftimeTick,nativeShotSide,openingKickoff,goalRestart,basicRestart,basicRestartSource,
 researchShotAttacker,researchDefensiveSide,researchControlReceiver,researchCarrySide,researchKeeperSide}){
 return !( !feet||!actions||bodyColliders||sharedContact||
  halftimeTick!==null||nativeShotSide!==null||openingKickoff||goalRestart||
  basicRestart||basicRestartSource!==null||researchShotAttacker!==null||
  researchDefensiveSide!==null||researchControlReceiver||researchCarrySide!==null||
  researchKeeperSide!==null);
}

// SE-04B.36: one immutable raw fixture request, shared by admission and
// construction; no fixture caching, normalization, permission or physical state.
// Keep the original exact-shot selector truthiness and raw option values.
export function bindLabFixtureRequest({variantIndex,carryRunwayStart,bodyRelativeCarryStance,
 isolatedShotProfile,firstTimeShot,duelTackleProfile,movingGroundReceiver}){
 return freeze({
  options:freeze({variantIndex,carryRunwayStart,bodyRelativeCarryStance,
   isolatedShotProfile,firstTimeShot,duelTackleProfile,movingGroundReceiver}),
  requiresExactShotStart:isolatedShotProfile==='tap-in'||firstTimeShot
 });
}

// SE-04B.37: isolate the legacy exercise material request from native core.
// This is only the original admission predicate and mode selector. The core
// retains the rejection, physical material profile, paired-shoe bridge and world.
export function resolveLabCarryMaterialRequest(isolatedCarry,{historicalCarryPhysics,intentDrivenSoloCarry}){
 return freeze({
  invalidHistoricalRequest:typeof historicalCarryPhysics!=='boolean'||historicalCarryPhysics&&!isolatedCarry,
  historicalCarryPhysics:isolatedCarry&&(historicalCarryPhysics||intentDrivenSoloCarry)
 });
}

// SE-04B.38: legacy tackle-profile admission only. Preserve the original
// strict profile enumeration and raw truthiness; core still owns guard order,
// exact error, physical action permission and world construction.
export function labTackleProfileInvalid({block,interception},{profile,bodyGuard,directedDribble}){
 return !['mixed','standing','sliding','shoulder','interception','block'].includes(profile)||
  (profile==='block'?(!block||!bodyGuard||directedDribble):
   profile==='interception'?(!interception||directedDribble):profile!=='mixed'&&!directedDribble);
}

// SE-04B.39: classify the three original ground-delivery research requests.
// This is admission metadata, not pass selection, reception or action authority.
// Preserve raw truthiness; core still owns ordered rejection and native physics.
export function resolveLabGroundDeliveryAdmission({ordinary,passPair},{latest,feet,collective,lead,control,moving,tackle}){
 return freeze({
  invalidLead:typeof lead!=='boolean'||(lead&&(!latest||!feet||(!collective||ordinary)&&!passPair)),
  invalidControl:!['legacy','motion','cushion'].includes(control)||control!=='legacy'&&!lead,
  invalidMoving:typeof moving!=='boolean'||moving&&(!lead||!passPair||tackle!=='mixed'||collective)
 });
}

// SE-04B.40: isolated exercise admission metadata only. Core retains the
// original directed/tackle/keeper rejection order and all native authority.
export function resolveLabIsolatedExerciseAdmission({directedDribble,keeperSingleShot},{directed,keeper,bodyGuard}){
 return freeze({
  invalidDirected:typeof directed!=='boolean'||(directed&&(!directedDribble||!bodyGuard)),
  invalidKeeper:typeof keeper!=='boolean'||(keeper&&(!keeperSingleShot||!bodyGuard))
 });
}

// SE-04B.41: LAB body/feedback admission metadata only. Preserve strict
// feedback guard identity and raw source truthiness; no collision authority.
export function resolveLabBodyAdmission({bodyGuardEligible},{feedback,guard,feet,actions,bodyColliders,sharedContact}){
 return freeze({
  invalidFeedback:typeof feedback!=='boolean'||(feedback&&guard!==true),
  invalidGuard:typeof guard!=='boolean'||(guard&&(!bodyGuardEligible||!feet||!actions||bodyColliders||sharedContact))
 });
}

// SE-04B.42: collective and aerial LAB admission metadata only. The core
// keeps original error priority, physical authority and full-field clock guards.
export function resolveLabCollectiveAdmission({collectiveEligible},{collective,aerial,guard,feedback,keeper,directed,tackle}){
 return freeze({
  invalidCollective:typeof collective!=='boolean'||(collective&&(!collectiveEligible||!guard||!feedback||keeper||directed||tackle!=='mixed')),
  invalidAerial:typeof aerial!=='boolean'||aerial&&(!collective||!feedback)
 });
}

// SE-04B.43: private full-field period admission metadata only. Never
// invoke the authority or change clock, opening, referee or restart execution.
export function resolveLabPeriodAdmission({fullField},{halfTicks,collective,opening,authority}){
 return freeze({
  invalidHalf:halfTicks!==null&&(!Number.isSafeInteger(halfTicks)||halfTicks<120||halfTicks>162000||!fullField||!collective),
  invalidOpening:typeof opening!=='boolean'||opening&&halfTicks===null,
  invalidAuthority:authority!==null&&(typeof authority!=='function'||!opening)
 });
}

// SE-04B.44: isolated shot research admission only, not shot selection or
// execution. Keep raw flags, exact roll fraction and the canonical profile list.
export function resolveLabShotAdmission({isolatedShot},{firstTime,latest,profile,rollFraction}){
 return freeze({
  invalidFirstTime:typeof firstTime!=='boolean'||(firstTime&&(!latest||!isolatedShot||rollFraction!==1)),
  invalidProfile:!LAB_SHOT_PROFILES.includes(profile)||(profile!=='power'&&(!latest||!isolatedShot))
 });
}

// SE-04B.45: legacy pairing and Carry staging admission only. No movement,
// fixture construction, contact authority or numerical policy is selected.
export function resolveLabCarryStagingAdmission({ordinary,soloCarry,dribbleDuel},{
 side,runway,stance,variant,collective,guard,directed,feet,actions,historical,intent,fixed}){
 return freeze({
  invalidPair:ordinary!==(side===null),
  invalidRunway:typeof runway!=='boolean'||(runway&&!soloCarry),
  invalidStance:typeof stance!=='boolean'||stance&&
   (!(soloCarry&&runway||dribbleDuel&&collective&&guard&&!directed)||
    !feet||!actions||historical||intent||fixed),
  invalidVariant:ordinary&&variant!==0
 });
}

// SE-04B.46: isolated Sprint experiment admission metadata only. No
// gait, shoe, release, movement or physical authority is selected here.
export function resolveLabSprintResearchAdmission({soloCarry},{release,longStride,fixed,cadence,lateral,guard}){
 return freeze({
  invalidRelease:![0,0.06,0.1].includes(release)||
   (release!==0&&(!fixed||longStride||!soloCarry||cadence!==1||lateral!==1||guard)),
  invalidLongStride:typeof longStride!=='boolean'||
   (longStride&&(!fixed||!soloCarry||cadence!==0.9||lateral!==1||guard))
 });
}

// SE-04B.47: isolated fixed Carry and intent SOLO admission metadata only.
// Preserve raw opt-ins and unit-scale constraints without selecting movement.
export function resolveLabSoloCarryResearchAdmission({soloCarry},{
 fixed,runway,intent,feet,actions,guard,width,length,recovery,cadence,lateral}){
 return freeze({
  invalidFixed:typeof fixed!=='boolean'||(fixed&&(!soloCarry||!runway||intent||!feet||!actions||guard)),
  invalidIntent:typeof intent!=='boolean'||(intent&&(!soloCarry||!feet||!actions||guard||
   width!==1||length!==1||recovery!==1||cadence!==1||lateral!==1))
 });
}

// SE-04B.48: scale admission only; no collider, gait or recovery tuning.
// Preserve all exact values, original truthiness and the long-stride exception.
export function resolveLabSoloScaleAdmission({soloCarry},{width,length,recovery,cadence,lateral,feet,actions,guard,longStride}){
 return freeze({
  invalidWidth:![0.9,1,1.1].includes(width)||
   (width!==1&&
   (!soloCarry||
   !feet||
   !actions||
   !guard)),
  invalidLongitudinal:![0.9,1,1.05,1.075,1.1].includes(length)||
   ![0.85,0.925,1,1.15].includes(recovery)||
   ((length!==1||
   recovery!==1)&&
   (!soloCarry||
   !feet||
   !actions||
   !guard)),
  invalidGait:![0.9,1,1.1].includes(cadence)||
   ![0.9,1,1.1].includes(lateral)||
   ((cadence!==1||
   lateral!==1)&&
   (!soloCarry||
   !feet||
   !actions||
   !(guard||
   (longStride&&
   cadence===0.9&&
   lateral===1))))
 });
}

// SE-04B.49: remaining small-sided dynamics/full-field admission predicates.
// Keep independent call sites in the original rejection order. These
// predicates do not grant action authority or select a physical mechanic.
export function labLatestDynamicsInvalid({latest,actions}){
 return typeof latest!=='boolean'||(latest&&!actions);
}

export function labFullFieldCollectiveInvalid({fullField},{collective}){
 return fullField&&!collective;
}

// SE-04B.50: the legacy LAB flag selects an existing native surface mode.
// This is called after the original strict dynamics admission, never grants
// action authority and does not own any physical dimensions.
export function resolveLabGroundSurfaceMode(latest){
 return latest?'extended':'legacy';
}

// SE-04B.51: choose only the existing keeper readout contract after admission.
// Construction, snapshots, contact handling and physical authority stay native.
export function resolveLabKeeperReceiptMode(collective){
 return collective?'collective':'isolated';
}

// SE-04B.52: translate only the prevalidated block witness context.
// The native recorder still requires canonical decisions and actual contact.
export function resolveLabBlockWitnessMode(collective){
 return collective?'collective':'isolated';
}

// SE-04B.53: translate prevalidated legacy delivery/receiving options only.
// Retain raw values and disabled nulls; the native executor owns validation,
// motion, action selection, actual contact and impulse application.
export function resolveLabExecutorDeliveryContext({lead,deceleration,control,cushion,decision,tap,side}){
 return freeze({
  groundLeadDecelerationMps2:lead?deceleration:null,
  groundControlMode:control,
  researchReceivingCushionSide:cushion?side:null,
  researchReceivingDecisionSide:decision?side:null,
  researchReceiverTapSide:tap?side:null
 });
}

// SE-04B.54: translate immutable legacy delivery options into evidence
// admission flags only. Native tick/restart gates, snapshots and physical
// decisions remain at the original call sites and retain lazy evaluation.
export function resolveLabRuntimeDeliveryEvidenceContext({firstTimeShot,shotProfile,groundControlMode}){
 return freeze({
  previousStrike:!!firstTimeShot&&shotProfile!=='tap-in',
  priorVelocity:!!firstTimeShot,
  reception:groundControlMode!=='legacy'
 });
}

// SE-04B.55: translate the isolated keeper exercise lifecycle only.
// The native core still owns the original actual shoe-start suppression,
// current-tick shot/actor/impulse witness and the recorded tick mutation.
export function resolveLabKeeperSingleShotPhase(enabled,recordedTick){
 return !enabled?'disabled':recordedTick===null?'pending':'recorded';
}

// SE-04B.56: legacy B06b exercise interruption predicate only.
// Native restart, sole-brake and keeper shoe-start gates remain in core.
export function labB06bOriginalActionSuppressed(nativeShotSide,goalPending,halftimePlacement,kickoff){
 return nativeShotSide!==null&&(goalPending!==null||(halftimePlacement!==null&&kickoff===null));
}

// SE-04B.57: immutable LAB admission for the curled-shot flight exercise.
// Force computation, actual contact/shot witnesses and mutable flight state remain native.
export function labCurledShotFlightEnabled(shotProfile){
 return shotProfile==='curled';
}

// SE-04B.58: translate only the original private mini-match shot admission.
// Native opening, restart, halftime validation and execution stay at their original call sites.
export function labB06bNativeShotAdmissionInvalid({nativeShotSide,halftimeTick,goalRestart,openingKickoff,
 actions,carry,shotAttacker,blockedLane,wideCross}){
 return nativeShotSide!==null&&(
     !['home','away'].includes(nativeShotSide)||
     halftimeTick===null||
     halftimeTick===162000||
     !goalRestart||
     openingKickoff||
     !actions||
     carry||
     shotAttacker!==nativeShotSide||
     blockedLane||wideCross);
}

// SE-04B.59: private B06b opening and goal-restart option admission only.
// Keep these independent, in the original guard order, without native authority.
export function labB06bOpeningAdmissionInvalid(openingKickoff,halftimeTick){
 return typeof openingKickoff!=='boolean'||(openingKickoff&&halftimeTick===null);
}
export function labB06bGoalRestartAdmissionInvalid(goalRestart,halftimeTick,openingKickoff){
 return typeof goalRestart!=='boolean'||(goalRestart&&(halftimeTick===null||openingKickoff));
}

// SE-04B.60: private B06b halftime option admission only; no clock or native authority.
export function labB06bHalftimeAdmissionInvalid({halftimeTick,feet,actions,nativeShotSide,carry,basicRestart,bodies,shared,shotAttacker,controlReceiver,defensiveSide,keeperSide}){
 return (
    !Number.isSafeInteger(halftimeTick)||
    halftimeTick<120||
    halftimeTick>162000||
    !feet||
    (actions&&
     nativeShotSide===null)||
    carry||
    basicRestart||
    bodies||
    shared||
    (shotAttacker!==null&&
     shotAttacker!==nativeShotSide)||
    controlReceiver||
    defensiveSide!==null||
    keeperSide!==null);
}

// SE-04B.61: private B05b authentic restart option binding only.
// This neither grants a restart nor changes referee or physical execution.
export function labB05bRestartSourceAdmissionInvalid(source,attackSide,enabled){
 return (source===null)!==
     (attackSide===null)||
     (source!==null&&(
      !enabled||
      !['throw-in','corner','goal-kick'].includes(source)||
      !['home','away'].includes(attackSide)));
}

// SE-04B.62: private B05 restart option admission only; no native restart authority.
export function labB05RestartAdmissionInvalid({enabled,feet,actions,bodies,shared,shotAttacker,controlReceiver,carrySide,defensiveSide,keeperSide}){
 return typeof enabled!=='boolean'||
     (enabled&&(
       !feet||
       actions||
       bodies||
       shared||
       shotAttacker!==null||
       controlReceiver||
       carrySide!==null||
       defensiveSide!==null||
       keeperSide!==null));
}

// SE-04B.63: private physical-action option admission only; no native shoe authority.
export function labPhysicalActionAdmissionInvalid(actions,carry,feet){
 return typeof actions!=='boolean'||
     typeof carry!=='boolean'||
     (actions&&!feet)||
     (carry&&!actions);
}

// SE-04B.64: private M8 body-encounter admission only; no contact authority.
export function labM8BodyEncounterAdmissionInvalid(encounter,bodies,feet,shared,actions){
 return typeof encounter!=='boolean'||
     (encounter&&
      (!bodies||
       (feet&&
        !shared)||
       actions));
}

// SE-04B.65: private M13 unstaged feedback admission only; no gameplay authority.
export function labM13UnstagedBodyFeedbackAdmissionInvalid(feedback,bodies,feet,shared,encounter,actions,carry,shot,receiver,carrySide){
 return typeof feedback!=='boolean'||
    (feedback&&(
     !bodies||
     !feet||
     !shared||
     encounter||
     actions||
     carry||
     shot!==null||
     receiver||
     carrySide!==null));
}

// SE-04B.66: private research shot admission only; no action authority.
export function labResearchShotAdmissionInvalid(shot,feet,actions,carry){
 return shot!==null&&(
    !['home','away'].includes(shot)||
    !feet||
    !actions||
    carry);
}

// SE-04B.67: private research shot blocked-lane admission only; no action authority.
export function labResearchShotBlockedLaneAdmissionInvalid(blocked,shot){
 return typeof blocked!=='boolean'||
    (blocked&&shot===null);
}

// SE-04B.68: private research shot wide-cross admission only; no action authority.
export function labResearchShotWideCrossAdmissionInvalid(wide,shot,blocked,feet,actions){
 return typeof wide!=='boolean'||
    (wide&&(
     shot===null||
     blocked||
     !feet||
     !actions));
}

// SE-04B.69: private B03 defensive admission only; no action authority.
export function labResearchDefensiveAdmissionInvalid(side,kind,feet,actions,carry,shot,save,receiver,carrySide){
 return side!==null&&(
    !['home','away'].includes(side)||
    !['tackle','interception'].includes(kind)||
    !feet||
    !actions||
    carry||
    shot!==null||
    save!==null||
    receiver||
    carrySide!==null);
}

// SE-04B.70: private B03 orphan kind admission only; no action authority.
export function labResearchDefensiveKindAdmissionInvalid(side,kind){
 return side===null&&kind!==null;
}

// SE-04B.71: private goalkeeper SAVE admission only; no action authority.
export function labResearchGoalkeeperSaveAdmissionInvalid(side,feet,actions,carry,shot,receiver,carrySide){
 return side!==null&&(
    !['home','away'].includes(side)||
    !feet||
    !actions||
    carry||
    shot!==null||
    receiver||
    carrySide!==null);
}

// SE-04B.72: private CONTROL side admission only; no action authority.
export function labResearchControlSideAdmissionInvalid(side,receiver,opponentFirst){
 return !['home','away'].includes(side)||
    (side==='away'&&
     (!receiver||
      opponentFirst));
}

// SE-04B.73: private bounded CONTROL opponent admission only; no action authority.
export function labResearchControlOpponentAdmissionInvalid(opponentFirst,receiver){
 return typeof opponentFirst!=='boolean'||
    (opponentFirst&&
     !receiver);
}

// Legacy fallback receipt labels are compatibility metadata only. Live
// intent selection and target identity have already been resolved upstream.
export function resolveLabMovementReceiptKind(fixture,player,{blockPhase,interceptionPhase,
 duelActors,gettingUp=false,duelShoulder,duelInterception,duelProfile,duelBallKind,
 carrying=false,receivingApproach=false}={}){
 if(fixture.blockStart&&player.id===fixture.opponent+'-2')return blockPhase==='blocked'?'press-ball':'block-shot';
 if(fixture.interceptionStart&&player.id===fixture.opponent+'-2')
  return interceptionPhase==='flight'?'intercept-ball':['intercepted','collected'].includes(interceptionPhase)?'carry-ball':'press-ball';
 if(duelActors)return gettingUp?'getting-up':
  duelShoulder?.actorId===player.id&&duelShoulder.sideOn?'shoulder-challenge':
  duelInterception?.actorId===player.id?'intercept-ball':
  duelProfile==='mixed'&&duelBallKind==='loose'?'press-ball':
  player.id===duelActors.attacker.id?'carry-ball':'press-ball';
 if(player.id===fixture.opponent+'-1')return 'goalkeeping';
 if(player.team!==fixture.side)return 'press-ball';
 if(player.id===fixture.side+'-10')return fixture.id==='dribble-1v1'||fixture.id==='carry-solo'||carrying?'carry-ball':'approach-ball';
 return receivingApproach?'support-run':['pass-pair','cross-pair','shot-solo'].includes(fixture.id)?'hold-pass-target':'support-run';
}

// Legacy carry receipt fallback selects only the observed phase label.
// Shared open/opposed carry proposals retain precedence and no contact is inferred.
export function resolveLabCarryReceiptPhase(fixture,{collective=false,openCarry,opposedCarry,soloPhase,observeDribblePhase}={}){
 if(openCarry?.carryIntent)return {carryPhase:openCarry.phase};
 if(!collective&&fixture.id==='carry-solo')return {carryPhase:soloPhase};
 if(openCarry||opposedCarry)return resolveNativeCarryReceiptPhase({openCarry,opposedCarry});
 if(!collective&&fixture.id==='dribble-1v1'){
  const phase=observeDribblePhase();
  if(phase!==null)return {carryPhase:phase};
 }
 return {};
}

// SE-04B.5: a session owns its immutable LAB request providers. Only a
// factory-issued binding with the exact canonical construction inputs
// can be used by the mover; no caller-supplied target/physics override.
// Direct legacy mover callers use the same factory via explicit fallback.
// The original small-sided option guard belongs to the compatibility
// adapter. Preserve short-circuit order, own-key accounting and all gates.
// The native caller supplies the existing Carry phase vocabulary.
export function hasInvalidSmallSidedMovementOptions(options,soloCarryPhases){
 return (options.researchSmallSidedSituation!==undefined&&(
      options.researchB06bHalftimeTick!==undefined||
      options.researchShotAttacker!==undefined||
      options.researchBodyEncounter!==undefined||
      Reflect.ownKeys(options).length!==
       (options.researchSmallSidedVariantIndex===undefined?2:3)+
        (options.researchCollectiveApproaches===true?1:0)+
        (options.researchShoulderStart===true?1:0)+
        (options.researchInterceptionStart===true?1:0)+
        (options.researchBlockStart===true?1:0)+
        (options.researchMovingGroundReceiver===true?1:0)+
        (options.researchTapInStart===true?1:0)+
         (options.researchFirstTimeShot===true?1:0)+
        (options.researchSmallSidedBodyFeedback===true?1:0)+
        (options.researchSoloCarryLockedPhase===undefined?0:1)+
        (options.researchSoloCarryPlayerAttributes===undefined?0:1)+
        (options.researchNativeFundamentals===undefined?0:1)+
        (options.researchArchiveObstacleCompatibility===true?1:0)+
        (options.researchCarryRunwayStart===true?1:0)+
        (options.researchNativeFixedCarry===true?1:0)+
        (options.researchHistoricalCarryMotion===true?1:0)+
        (options.researchNativeSoleBrakeTrial===true?1:0)+
        (options.researchSoloSprintPursuitLeadM===undefined?0:1)))||
    ((options.researchSmallSidedSituation===undefined)!==
     (options.researchSmallSidedSide===undefined))||
    (options.researchSoloCarryLockedPhase!==undefined&&(
     options.researchSmallSidedSituation!=='carry-solo'||
     !soloCarryPhases.includes(options.researchSoloCarryLockedPhase)))||
    (options.researchSoloCarryPlayerAttributes!==undefined&&
      options.researchSoloCarryLockedPhase===undefined&&!(
       options.researchSmallSidedSituation==='carry-solo'&&options.researchCarryRunwayStart===true&&
       options.researchCollectiveApproaches===true&&options.researchSmallSidedBodyFeedback===true&&
       options.researchNativeFixedCarry===undefined&&options.researchHistoricalCarryMotion===undefined&&
       options.researchNativeSoleBrakeTrial===undefined))||
    (options.researchSoloSprintPursuitLeadM!==undefined&&(
     options.researchSoloSprintPursuitLeadM!==0.25||
     options.researchNativeFixedCarry!==true||
     options.researchSoloCarryLockedPhase!=='sprint'||
     options.researchCarryRunwayStart!==true))||
    (options.researchCollectiveApproaches!==undefined&&(options.researchCollectiveApproaches!==true||!supportsNativeOpenPlay(options.researchSmallSidedSituation)||options.researchSmallSidedBodyFeedback!==true||options.researchBlockStart!==undefined||options.researchShoulderStart!==undefined||options.researchInterceptionStart!==undefined))||
    (options.researchMovingGroundReceiver!==undefined&&(options.researchMovingGroundReceiver!==true||options.researchSmallSidedSituation!=='pass-pair'||options.researchInterceptionStart!==undefined||options.researchCollectiveApproaches!==undefined))||
    (options.researchBlockStart!==undefined&&(options.researchBlockStart!==true||options.researchSmallSidedSituation!=='defender-1v1'||options.researchSmallSidedBodyFeedback!==true))||
    (options.researchInterceptionStart!==undefined&&(options.researchInterceptionStart!==true||options.researchShoulderStart!==undefined||options.researchSmallSidedSituation!=='pass-pair'))||
    (options.researchShoulderStart!==undefined&&(options.researchShoulderStart!==true||options.researchSmallSidedSituation!=='dribble-1v1'||options.researchSmallSidedBodyFeedback!==true))||
    (options.researchFirstTimeShot!==undefined&&(options.researchFirstTimeShot!==true||options.researchSmallSidedSituation!=='shot-solo'))||
    (options.researchTapInStart!==undefined&&(options.researchTapInStart!==true||options.researchSmallSidedSituation!=='shot-solo'))||
    (options.researchArchiveObstacleCompatibility!==undefined&&(options.researchArchiveObstacleCompatibility!==true||options.researchSmallSidedSituation===undefined))||
    (options.researchSmallSidedVariantIndex!==undefined&&
     options.researchSmallSidedSituation===undefined)||
    (options.researchCarryRunwayStart!==undefined&&
     (options.researchCarryRunwayStart!==true||
      options.researchSmallSidedSituation!=='carry-solo'))||
    (options.researchHistoricalCarryMotion!==undefined&&(options.researchHistoricalCarryMotion!==true||options.researchSmallSidedSituation!=='carry-solo'))||
    (options.researchNativeSoleBrakeTrial!==undefined&&(
     options.researchNativeSoleBrakeTrial!==true||
     options.researchSmallSidedSituation!=='carry-solo'||
     options.researchCarryRunwayStart!==true||
     options.researchCollectiveApproaches!==true||
     options.researchSmallSidedBodyFeedback!==true||
     options.researchNativeFixedCarry!==undefined||
     options.researchHistoricalCarryMotion!==undefined||
     options.researchSoloCarryLockedPhase!==undefined))||
    (options.researchNativeFixedCarry!==undefined&&
     (options.researchNativeFixedCarry!==true||
      options.researchSoloCarryLockedPhase===undefined||
      options.researchCarryRunwayStart!==true||
      options.researchSmallSidedSituation!=='carry-solo'))||
    (options.researchSmallSidedBodyFeedback!==undefined&&
     (options.researchSmallSidedBodyFeedback!==true||
      options.researchSmallSidedSituation===undefined));
}
// SE-04B.15: bind only the original fixture's participant/phase request.
// The native selector still owns the intervention geometry, capability checks
// and proposal. This adapter cannot choose, apply or certify an action.
function createDefensiveDeliveryRequestProvider(fixture){
 return ({players,interceptionState,blockState,ballPosition,ballVelocity,attackPolarity,allowedFundamentals})=>{
  if(!((fixture?.interceptionStart&&interceptionState?.phase==='flight')||
       (fixture?.blockStart&&blockState?.phase==='flight')))return null;
  const defender=players.find(p=>p.id===fixture.opponent+'-2');
  const attacker=players.find(p=>p.id===fixture.side+'-10');
  const recipient=players.find(p=>p.id===fixture.side+'-9');
  return {attacker,recipient,defender,ballPosition,ballVelocity,
   context:fixture.blockStart?'shot':'pass',attackPolarity,allowedFundamentals};
 };
}
// SE-04B.16: fixture-only duty classification. The native kinematic
// resolver still owns numerical limits and priority; no action is selected.
function createKinematicDutyProvider(fixture){
 const activeIds=new Set(fixture.activeIds);
 return (player,{collective,duelActors,ball})=>({
  recoveringDribbleBall:!collective&&(fixture.id==='dribble-1v1'||fixture.id==='carry-solo')&&
   (duelActors?player.id===duelActors.attacker.id:player.id===fixture.side+'-10')&&
   Math.hypot(ball.x-player.x,ball.y-player.y)>1.5,
  isolatedCarry:!collective&&fixture.id==='carry-solo'&&activeIds.has(player.id),
  isolatedDuel:!collective&&fixture.id==='dribble-1v1'&&activeIds.has(player.id),
  interceptionChase:fixture.interceptionStart&&player.id===fixture.opponent+'-2'
 });
}
// SE-04B.17: translate only legacy fixture keeper orientation duties.
 // The ordinary movement and post-solver feedback predicates differ:
 // block-start faces the ball during movement, but only keeper-1v1
 // preserves that turn through legacy measured body reconciliation.
function createKeeperFacingDutyProvider(fixture){
 return player=>(fixture.id==='keeper-1v1'||fixture.blockStart)&&player.id===fixture.opponent+'-1';
}
function createKeeperFeedbackFacingDutyProvider(fixture){
 return player=>fixture.id==='keeper-1v1'&&player.id===fixture.opponent+'-1';
}
const movementSessionBindings=new WeakMap();
function movementFixtureConfiguration(options){
 return options.researchSmallSidedSituation===undefined?null:{
  id:options.researchSmallSidedSituation,side:options.researchSmallSidedSide,
  setup:{variantIndex:options.researchSmallSidedVariantIndex??0,
   carryRunwayStart:options.researchCarryRunwayStart===true,tapInStart:options.researchTapInStart===true,
   firstTimeShot:options.researchFirstTimeShot===true,shoulderStart:options.researchShoulderStart===true,
   interceptionStart:options.researchInterceptionStart===true,blockStart:options.researchBlockStart===true,
   movingGroundReceiver:options.researchMovingGroundReceiver===true}
 };
}
export function createSmallSidedMovementSession(options,canonicalPlayers,limits){
 const config=movementFixtureConfiguration(options);
 if(config===null)return null;
 const fixture=smallSidedSetup(config.id,config.side,canonicalPlayers,config.setup);
 // SE-04B.18: the fixture binds the original solo actor once. This is
 // only an identity, not ownership, a movement command or contact authority.
 const binding=freeze({fixture,soloCarryActorId:fixture.id==='carry-solo'?fixture.side+'-10':null,
  // SE-04B.19: only fixture eligibility; the mover still validates
  // the live sample, phase, previous tick and original physical state.
  exerciseCapabilities:freeze({block:!!fixture.blockStart,interception:!!fixture.interceptionStart,
   directedDribble:fixture.id==='dribble-1v1',keeperDuel:fixture.id==='keeper-1v1'}),
  // SE-04B.20: immutable original exercise inputs, not live decisions or authority.
  directedDuelContext:fixture.id==='dribble-1v1'?freeze({side:fixture.side,
   activeIds:freeze([...fixture.activeIds]),variantIndex:fixture.variantIndex}):null,
  keeperDuelRunnerId:fixture.id==='keeper-1v1'?fixture.side+'-10':null,
  // SE-04B.21: world shape and legacy solo presentation/obstacle eligibility.
  // Neither flag supplies a restart, physical sample or movement authority.
  worldCapabilities:freeze({fullField:!!fixture.fullField,soloCarry:fixture.id==='carry-solo'}),
  // SE-04B.22: preserve canonical participant order and initial staging;
  // the roster alone grants no live contact, action or solver authority.
  participantContext:freeze({activeIds:fixture.activeIds,staged:fixture.staged}),
  delivery:createDeliveryDestinationIntentProvider(fixture),
  fallback:createFallbackMovementIntentProvider(fixture,limits),
  defensiveDeliveryRequest:createDefensiveDeliveryRequestProvider(fixture),
  kinematicDuty:createKinematicDutyProvider(fixture),
  keeperFacingDuty:createKeeperFacingDutyProvider(fixture),
  keeperFeedbackFacingDuty:createKeeperFeedbackFacingDutyProvider(fixture),
  advanceRelease:(released,action,tick)=>advanceMovingReceiverRelease(fixture,released,action,tick),
  receivingApproach:(playerId,released)=>isMovingReceiverApproach(fixture,playerId,released),
  keeperDestination:(player,context)=>resolveNativeKeeperDestinationIntent(player,{...context,fixture}),
  receiptKind:(player,context)=>resolveLabMovementReceiptKind(fixture,player,context),
  carryReceiptPhase:context=>resolveLabCarryReceiptPhase(fixture,context),
  movementPolicy:context=>resolveLabMovementPolicy(fixture,context)});
 movementSessionBindings.set(binding,{key:JSON.stringify(config),canonicalPlayers,limits});
 return binding;
}
export function resolveSmallSidedMovementSession(options,canonicalPlayers,limits,binding){
 if(binding===undefined)return createSmallSidedMovementSession(options,canonicalPlayers,limits);
 const config=movementFixtureConfiguration(options);
 if(config===null&&binding===null)return null;
 const source=movementSessionBindings.get(binding);
 if(!source||source.key!==JSON.stringify(config)||source.canonicalPlayers!==canonicalPlayers||source.limits!==limits)
  throw new TypeError('Matching canonical movement session binding required');
 return binding;
}
