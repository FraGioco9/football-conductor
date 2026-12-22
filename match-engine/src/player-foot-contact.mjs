// ME-PB-03 — oriented, rounded low-profile Rapier foot proxy in isolated DEV.
// A tactical player's center/facing is not an anatomical pose; no possession.
import {INITIAL_PLAYERS,PLAYER_DT,PLAYER_VERSION,PLAYER_PITCH,
 PLAYER_MAX_SPEED_MPS,PLAYER_TURN_RAD_PER_S} from './player-movement.mjs';

export const FOOT_CONTACT_VERSION='me-pb-03-oriented-foot-contact-v1';
// Provisional, uncalibrated 25cm x 14.4cm x 11cm rounded shoe pad.
export const FOOT_CONTACT_HALF_LENGTH_M=0.105;
export const FOOT_CONTACT_HALF_WIDTH_M=0.052;
export const FOOT_CONTACT_HALF_HEIGHT_M=0.035;
export const FOOT_CONTACT_ROUNDING_M=0.020;
// Center ahead of tactical XY: response now depends on actual facing direction.
export const FOOT_CONTACT_FORWARD_OFFSET_M=0.22;
export const FOOT_CONTACT_CENTER_HEIGHT_M=0.09;
// #893 provisional shared sole-pose envelope, measured by the isolated
// ground-lift fixture. These are trajectory limits, not contact authority.
export const NATIVE_SHOE_MAX_CENTER_HEIGHT_M=.34;
export const NATIVE_SHOE_MAX_VERTICAL_MPS=1.5;
export const NATIVE_SHOE_MAX_TRANSLATION_MPS=7;
export const FOOT_CONTACT_RESTITUTION=0.12;
export const FOOT_CONTACT_FRICTION=0.65;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const STEP_TOLERANCE=1e-5;
const ANGLE_TOLERANCE=1e-5;
export const initialFootPositions=()=>Object.freeze(INITIAL_PLAYERS.map(p=>
 Object.freeze({x:p.x,y:p.y,facingRad:p.facingRad})));

// A pure transform, frozen and usable by deterministic geometry/unit tests.
// 3D RAPIER quaternion rotates the local long X axis about vertical Z.
export function footProxyTransform(p){
 if(!p||!finite(p.x)||!finite(p.y)||!finite(p.facingRad)||
   Math.abs(p.facingRad)>Math.PI+ANGLE_TOLERANCE)
  throw new TypeError('Finite canonical tactical facing required');
 const height=p.nativeShoeCenterHeightM===undefined?FOOT_CONTACT_CENTER_HEIGHT_M:p.nativeShoeCenterHeightM;
 if(!finite(height)||height<FOOT_CONTACT_CENTER_HEIGHT_M||height>NATIVE_SHOE_MAX_CENTER_HEIGHT_M)
  throw new RangeError('Bounded native shoe centre height required');
 const angle=p.facingRad;
 return Object.freeze({
  x:p.x+FOOT_CONTACT_FORWARD_OFFSET_M*Math.cos(angle),
  y:p.y+FOOT_CONTACT_FORWARD_OFFSET_M*Math.sin(angle),
  z:height,
  rotation:Object.freeze({x:0,y:0,z:Math.sin(angle/2),w:Math.cos(angle/2)})
 });
}

// Bound the actual proposed XYZ centre displacement, not the player or
// ball. Reserve the vertical component first, then spend the remaining
// original whole-shoe 7m/s budget on the requested horizontal step.
export function boundNativeShoeCenterStep(previous,desired,verticalMps=NATIVE_SHOE_MAX_VERTICAL_MPS){
 if(!previous||!desired||![previous.x,previous.y,previous.z,desired.x,desired.y,desired.z,verticalMps].every(finite)||
    verticalMps<=0||verticalMps>NATIVE_SHOE_MAX_VERTICAL_MPS)
  throw new TypeError('Finite bounded native shoe centre step required');
 const dx=desired.x-previous.x,dy=desired.y-previous.y,dz=desired.z-previous.z;
 const maxM=NATIVE_SHOE_MAX_TRANSLATION_MPS*PLAYER_DT-1e-6,maxZ=verticalMps*PLAYER_DT;
 const zStep=Math.max(-maxZ,Math.min(maxZ,dz));
 const planar=Math.hypot(dx,dy),budget=Math.sqrt(Math.max(0,maxM**2-zStep**2));
 if(Math.abs(dz)<=maxZ+1e-12&&planar<=budget)return Object.freeze({...desired});
 const ratio=planar>budget?budget/planar:1;
 return Object.freeze({x:previous.x+dx*ratio,y:previous.y+dy*ratio,z:previous.z+zStep});
}

// Only the private paired shoe target/previous pose can opt in. Ordinary
// ground targets retain identity and bit-for-bit XY behavior. On exit,
// return continuously to the normal height, never snap the raised shoe.
export function boundNativeShoeElevationStep(desired,previous){
 if(desired?.nativeShoeCenterHeightM===undefined&&previous?.nativeShoeCenterHeightM===undefined)return desired;
 const from=footProxyTransform(previous),to=footProxyTransform(desired);
 const center=boundNativeShoeCenterStep(from,to);
 const c=Math.cos(desired.facingRad),s=Math.sin(desired.facingRad);
 const result={...desired,x:center.x-FOOT_CONTACT_FORWARD_OFFSET_M*c,
  y:center.y-FOOT_CONTACT_FORWARD_OFFSET_M*s};
 if(center.z>FOOT_CONTACT_CENTER_HEIGHT_M+1e-12)result.nativeShoeCenterHeightM=Math.min(NATIVE_SHOE_MAX_CENTER_HEIGHT_M,center.z);
 else delete result.nativeShoeCenterHeightM;
 return Object.freeze(result);
}

export function validateFootContactFrame(frame,nextTick,previousPositions){
 if(!frame||frame.version!==PLAYER_VERSION||
    !Number.isInteger(nextTick)||nextTick<1||
    frame.tick!==nextTick||!finite(frame.timeS)||
    Math.abs(frame.timeS-nextTick*PLAYER_DT)>1e-9||
    !Array.isArray(frame.players)||frame.players.length!==INITIAL_PLAYERS.length||
    !Array.isArray(previousPositions)||previousPositions.length!==INITIAL_PLAYERS.length)
  throw new TypeError('Consecutive canonical 60Hz foot-contact frame required');
 const positions=[];
 for(let i=0;i<INITIAL_PLAYERS.length;i++){
  const original=INITIAL_PLAYERS[i],p=frame.players[i],previous=previousPositions[i];
  const turn= p&&previous&&finite(p.facingRad)&&finite(previous.facingRad)?
   Math.atan2(Math.sin(p.facingRad-previous.facingRad),
    Math.cos(p.facingRad-previous.facingRad)):NaN;
  if(!p||p.id!==original.id||p.team!==original.team||
    p.number!==original.number||p.role!==original.role||
    !finite(p.x)||!finite(p.y)||!finite(p.vx)||!finite(p.vy)||
    !previous||!finite(previous.x)||!finite(previous.y)||
    !finite(turn)||Math.abs(p.facingRad)>Math.PI+ANGLE_TOLERANCE||
    Math.abs(previous.facingRad)>Math.PI+ANGLE_TOLERANCE||
    Math.abs(turn)>PLAYER_TURN_RAD_PER_S*PLAYER_DT+ANGLE_TOLERANCE||
    Math.abs(p.x)>PLAYER_PITCH.lengthM/2||
    Math.abs(p.y)>PLAYER_PITCH.widthM/2||
    Math.hypot(p.x-previous.x,p.y-previous.y)>
      PLAYER_MAX_SPEED_MPS*PLAYER_DT+STEP_TOLERANCE)
   throw new TypeError('Valid bounded physical player step and facing required for foot contacts');
  positions.push(Object.freeze({x:p.x,y:p.y,facingRad:p.facingRad}));
 }
 return Object.freeze(positions);
}
