import {attackDirection} from './match-directions.mjs';
import {INDIRECT_FREE_KICK} from './rules-of-play.mjs';
import {calculateNativeLoftedPassImpulse} from './private-physical-action-executor.mjs';
// Dead-ball permissions are separate from open-play action capabilities.
export const NATIVE_RESTART_TYPES=Object.freeze(['kickoff','throw-in','corner','goal-kick']);
export function createNativeRestartMask({fullField=false,boundaryEnabled=false,boundaryType=null,kickoffEnabled=false,rulesOfPlay=false}={}){
 if(![fullField,boundaryEnabled,kickoffEnabled,rulesOfPlay].every(v=>typeof v==='boolean')||
    boundaryType!==null&&(!boundaryEnabled||!NATIVE_RESTART_TYPES.includes(boundaryType)||boundaryType==='kickoff'))throw new TypeError('Known restart configuration required');
 return Object.freeze([...NATIVE_RESTART_TYPES.filter(kind=>fullField||kind==='kickoff'&&kickoffEnabled||boundaryEnabled&&(boundaryType===null||kind===boundaryType)),
  ...(fullField&&rulesOfPlay?[INDIRECT_FREE_KICK]:[])]);
}
export function nativeRestartAllowed(mask,kind){
 return (NATIVE_RESTART_TYPES.includes(kind)||kind===INDIRECT_FREE_KICK)&&Array.isArray(mask)&&mask.includes(kind);
}
// Pure direction/geometry policy. Only the original executor can apply
// this impulse after an authenticated ticket and real shoe manifold.
export function planNativeGroundRestartImpulse({mask,kind,team,spot,attackPolarity=1}={}){
 if(!nativeRestartAllowed(mask,kind)||kind==='throw-in'||!['home','away'].includes(team)||
    ![spot?.x,spot?.y,spot?.z].every(Number.isFinite))return null;
 const dir=attackDirection(team,attackPolarity);
 if(kind==='kickoff'){
  if(spot.x!==0||spot.y!==0)return null;
  return Object.freeze({x:dir*0.65,y:0,z:0.04});
 }
 if(kind==='corner'){
  if(Math.sign(spot.y)===0)return null;
  return Object.freeze({x:-dir*1.85,y:-Math.sign(spot.y)*1.15,z:0.42});
 }
 return Object.freeze({x:dir*2.5,y:0,z:0.30});
}
// The same kick aimed at the team-mate chosen by the taker: rolling along the
// ground when short, the ordinary bounded lofted pass when long.
const SHORT_ARRIVAL_MPS=4,SHORT_MAX_MPS=13;
export function planNativeAimedRestartImpulse({delivery,spot,velocity,massKg,rollDecelerationMps2}={}){
 const target=delivery?.target;
 if(![target?.x,target?.y,spot?.x,spot?.y,spot?.z,velocity?.x,velocity?.y,velocity?.z,massKg,rollDecelerationMps2].every(Number.isFinite)||massKg<=0)return null;
 if(delivery.style==='long')return calculateNativeLoftedPassImpulse({origin:spot,velocity,massKg,
  target:{recipientX:target.x,recipientY:target.y,loftedProfile:'long'}})?.impulseNs??null;
 const dx=target.x-spot.x,dy=target.y-spot.y,distance=Math.hypot(dx,dy);
 if(distance<1)return null;
 const speed=Math.min(SHORT_MAX_MPS,Math.sqrt(SHORT_ARRIVAL_MPS**2+2*rollDecelerationMps2*distance));
 return Object.freeze({x:massKg*(dx/distance*speed-velocity.x),y:massKg*(dy/distance*speed-velocity.y),z:0.04});
}
// A two-handed throw towards a team-mate: it drops short of him and rolls on.
const THROW_MIN_MPS=5,THROW_MAX_MPS=13,THROW_LIFT_MPS=1.6,THROW_FLIGHT_SHARE=.75;
export function planNativeAimedThrowImpulse({target,origin,velocity,massKg}={}){
 if(![target?.x,target?.y,origin?.x,origin?.y,origin?.z,velocity?.x,velocity?.y,velocity?.z,massKg].every(Number.isFinite)||massKg<=0)return null;
 const dx=target.x-origin.x,dy=target.y-origin.y,distance=Math.hypot(dx,dy);
 if(distance<1)return null;
 const flightS=(THROW_LIFT_MPS+Math.sqrt(THROW_LIFT_MPS**2+2*9.81*Math.max(0,origin.z-.11)))/9.81;
 const speed=Math.min(THROW_MAX_MPS,Math.max(THROW_MIN_MPS,distance*THROW_FLIGHT_SHARE/flightS));
 return Object.freeze({x:massKg*(dx/distance*speed-velocity.x),y:massKg*(dy/distance*speed-velocity.y),z:massKg*(THROW_LIFT_MPS-velocity.z)});
}
export function nativeGroundRestartContactReady({mask,kind,tick,takerId,foot,solver,exclusive=false,otherBody=false}={}){
 return nativeRestartAllowed(mask,kind)&&kind!=='throw-in'&&Number.isSafeInteger(tick)&&tick>=1&&
  typeof takerId==='string'&&exclusive===true&&otherBody===false&&foot?.tick===tick&&solver?.tick===tick&&
  Array.isArray(foot.started)&&Array.isArray(foot.active)&&foot.started.length===1&&foot.active.length===1&&
  foot.started[0]===takerId&&foot.active[0]===takerId&&Array.isArray(solver.pairs)&&
  solver.pairs.some(pair=>pair.id===takerId&&pair.beganThisTick===true&&pair.collisionActive===true&&pair.manifolds?.some(m=>m.geometricContacts>0));
}
