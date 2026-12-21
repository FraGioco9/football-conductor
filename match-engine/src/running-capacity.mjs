// #886 — shared reference-50 physical running capacities, independent of ball intent.
// LOC-04: owner-authorized human-reference candidate, all attributes = 50.
// LOC-05: speed-dependent acceleration and turn braking at reference 50.
// This is a provisional human-motion model, not ME-07 attribute mapping.
export const RUNNING_INTENSITIES=Object.freeze(['slow','moderate','sprint']);
const RUNNING_REFERENCE=Object.freeze({
 slow:Object.freeze({maxSpeedMps:3,accelerationMps2:2.5,brakingMps2:3.5}),
 moderate:Object.freeze({maxSpeedMps:4.7,accelerationMps2:3.5,brakingMps2:4.5}),
 sprint:Object.freeze({maxSpeedMps:8,accelerationMps2:4.8,brakingMps2:5.5})
});
// Frozen U-27 historical comparator, NOT an alternate live movement system.
const HISTORICAL_RUNNING_REFERENCE=Object.freeze({
 slow:Object.freeze({maxSpeedMps:3,accelerationMps2:6,brakingMps2:10}),
 moderate:Object.freeze({maxSpeedMps:4.7,accelerationMps2:9,brakingMps2:11}),
 sprint:Object.freeze({maxSpeedMps:7,accelerationMps2:14,brakingMps2:14})
});
export function historicalRunningCapacity(intensity){
 if(!Object.hasOwn(HISTORICAL_RUNNING_REFERENCE,intensity))throw new TypeError('Unknown historical running intensity');
 return HISTORICAL_RUNNING_REFERENCE[intensity];
}
export function referenceRunningCapacity(intensity){
 if(!Object.hasOwn(RUNNING_REFERENCE,intensity))throw new TypeError('Unknown running intensity');
 return RUNNING_REFERENCE[intensity];
}

// A 2cm provisional destination tolerance avoids discrete 60Hz limit cycles.
// This is an arrival criterion, not a displacement or a player attribute.
export const REFERENCE_RUNNING_ARRIVAL_TOLERANCE_M=0.02;
// Fraction of launch acceleration lost by the reference maximum speed.
export const REFERENCE_RUNNING_ACCELERATION_TAPER=0.65;
export const REFERENCE_RUNNING_PHYSICS=Object.freeze({accelerationTaper:REFERENCE_RUNNING_ACCELERATION_TAPER,turnBraking:true});
export function referenceRunningLimits(intensity,baseLimits){
 const c=referenceRunningCapacity(intensity);
 return Object.freeze({...baseLimits,maxSpeed:c.maxSpeedMps,
  acceleration:c.accelerationMps2,braking:c.brakingMps2,
  ...REFERENCE_RUNNING_PHYSICS,arrivalToleranceM:REFERENCE_RUNNING_ARRIVAL_TOLERANCE_M});
}

// Controlled ball-free inputs only; all physical integration remains in the canonical mover.
export const RUNNING_LABELS=Object.freeze({slow:'Jog',moderate:'Run',sprint:'Sprint'});
export const RUNNING_LAB_SCENARIOS=Object.freeze([
 ['running-jog','Jog'],['running-run','Run'],['running-sprint','Sprint'],
 ['running-brake','Brake'],['running-turn','Turn'],['running-pace','Change pace']
].map(([id,title])=>Object.freeze({id,title})));
export function runningLabIntent(id,side,tick){
 if(!RUNNING_LAB_SCENARIOS.some(s=>s.id===id)||!['home','away'].includes(side)||
  !Number.isSafeInteger(tick)||tick<0)throw new TypeError('Known running LAB, side and current tick required');
 const dir=side==='home'?1:-1;
 let intensity=id==='running-jog'?'slow':id==='running-run'?'moderate':'sprint';
 let x=25,y=0;
 if(id==='running-brake'&&tick>=180)x=0;
 if(id==='running-turn'&&tick>=180){x=0;y=20;}
 if(id==='running-pace')intensity=tick<180?'slow':tick<360?'moderate':tick<540?'sprint':'slow';
 return Object.freeze({intensity,target:Object.freeze({x:dir*x,y})});
}

// A destination is a request, never a velocity, contact or displacement.
export function validateRunningDestinationIntent(intent,actorId){
 if(!intent||Object.getPrototypeOf(intent)!==Object.prototype||
    Reflect.ownKeys(intent).some(k=>!['actorId','intensity','target'].includes(k))||
    typeof actorId!=='string'||intent.actorId!==actorId||!RUNNING_INTENSITIES.includes(intent.intensity)||
    !Number.isFinite(intent.target?.x)||!Number.isFinite(intent.target?.y))
  throw new TypeError('Current active running actor, intensity and finite destination required');
 return Object.freeze({intensity:intent.intensity,target:Object.freeze({x:intent.target.x,y:intent.target.y})});
}

// LOC-03: provisional pace selection from an EXISTING ordinary off-ball duty.
// No target selection, action authorization or new tactical policy here.
// A short destination uses Jog; routine support/cover uses Run; an urgent
// press uses Sprint. Short/long boundary is derived from the distance
// required to attain and stop from the reference Jog speed, not an attribute.
export function ordinaryOffBallRunningIntensity(kind,distanceM){
 if(!Number.isFinite(distanceM)||distanceM<0)throw new TypeError('Finite nonnegative destination distance required');
 if(!['support-run','cover-pass','press-ball'].includes(kind))return null;
 const jog=referenceRunningCapacity('slow');
 const k=REFERENCE_RUNNING_ACCELERATION_TAPER;
 // Integrate v/a(v) from zero to maximum, then add stopping distance.
 const shortDistance=jog.maxSpeedMps**2/jog.accelerationMps2*(-Math.log1p(-k)-k)/k**2+jog.maxSpeedMps**2/(2*jog.brakingMps2);
 return distanceM<=shortDistance?'slow':kind==='press-ball'?'sprint':'moderate';
}


// SE-04A: common capacity dispatch, retaining approved priority and values.
export function resolveRunningKinematicLimits({baseLimits,selectedLimits,
 runningIntensity=null,restart=false,ordinaryIntensity=null,receivingApproach=false}){
 if(runningIntensity!==null)return referenceRunningLimits(runningIntensity,baseLimits);
 if(restart)return baseLimits;
 if(ordinaryIntensity!==null)return referenceRunningLimits(ordinaryIntensity,selectedLimits);
 if(receivingApproach)return referenceRunningLimits('slow',selectedLimits);
 return selectedLimits;
}

// SE-04A: common physical-duty capacity owner. The historic base envelope
// remains the existing unclassified/contact-approach and restart default;
// it is NOT the approved ordinary Sprint reference. Actual recovery,
// slide, balance and Carry retain their separately accepted bounds.
// Target/intent production stays outside this resolver.
export function createPlayerDutyKinematicResolver(baseLimits,slideLimits){
 const close=Object.freeze({...baseLimits,maxSpeed:4,acceleration:6,braking:9});
 const chase=Object.freeze({...close,maxSpeed:6,acceleration:9,braking:12});
 const slide=Object.freeze({...close,maxSpeed:slideLimits.maxSpeed,
  acceleration:slideLimits.acceleration,braking:slideLimits.braking});
 const recovery=Object.freeze({...chase,maxSpeed:6.5,acceleration:15,braking:15});
 return function resolveDuty({gettingUp=false,balance=null,collecting=false,sliding=false,
  recovering=false,chasing=false,carry=null,looseBallChase=false,closeControl=false}={}){
  if(gettingUp)return {...close,braking:15};
  if(balance)return {...close,maxSpeed:balance.maxSpeed,acceleration:12,braking:32};
  if(collecting)return recovery;
  if(sliding)return slide;
  if(recovering)return recovery;
  if(chasing)return chase;
  if(carry){
   const phase=carry.configuration;
   return Object.freeze({...close,maxSpeed:phase.maxSpeedMps,
    acceleration:phase.accelerationMps2,braking:phase.brakingMps2,
    ...(carry.runningPhysics?REFERENCE_RUNNING_PHYSICS:{})});
  }
  if(looseBallChase)return chase;
  if(closeControl)return close;
  return baseLimits;
 };
}
