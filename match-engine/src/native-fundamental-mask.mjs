// Common action capability vocabulary. Configuration can deny a
// fundamental, never establish a contact, decision or result.
export const NATIVE_FUNDAMENTALS=Object.freeze(['carry','pass','cross','shot','save','tackle','interception','clearance','reception','aerial-control','header','volley','standing-tackle','sliding-tackle','shoulder-challenge','block','header-shot','header-pass','header-clearance']);
export function createNativeFundamentalMask(actions=null){
 if(actions===null)return NATIVE_FUNDAMENTALS;
 if(!Array.isArray(actions)||new Set(actions).size!==actions.length||actions.some(a=>!NATIVE_FUNDAMENTALS.includes(a)))throw new TypeError('Unique known native fundamentals required');
 return Object.freeze(NATIVE_FUNDAMENTALS.filter(a=>actions.includes(a)));
}
export function nativeFundamentalAllowed(mask,action){
 return NATIVE_FUNDAMENTALS.includes(action)&&Array.isArray(mask)&&mask.includes(action);
}
// Shared permission for a keeper to contest a live ground carrier. A
// shot/block-only or aerial-only exercise does not admit a carry challenge.
export function nativeKeeperCloseChallengeAllowed(mask){
 return nativeFundamentalAllowed(mask,'carry')&&nativeFundamentalAllowed(mask,'save');
}
// Translate exercise setup into capabilities at the configuration boundary.
// Open play and remaining unconstrained legacy exercises retain the full
// vocabulary. Per-actor, count, trajectory and contact gates still apply.
export function nativeLabFundamentalMask({id=null,collective=false,interceptionStart=false,blockStart=false,movingReceiver=false,keeperSingleShot=false,directedDribble=false,duelTackleProfile='mixed',commonRestrictedDuel=false,shootingObjective=false}={}){
 // Aerial exercises share collective decision/movement, not unrestricted
 // actions. Delivery and receiving/redirect permissions are separate.
 if(id==='header-pair')return createNativeFundamentalMask(['cross','header','header-shot','header-pass','header-clearance']);
 if(id==='chest-control')return createNativeFundamentalMask(['cross','aerial-control','carry']);
 if(id==='aerial-foot-control')return createNativeFundamentalMask(['aerial-control','carry']);
 // Once headed and on the ground, the ball is collected like any other.
 if(id==='aerial-duel')return createNativeFundamentalMask(['header','header-shot','header-pass','header-clearance','carry']);
 if(id==='volley-solo')return createNativeFundamentalMask(['cross','volley']);
 if(['lofted-pass','lofted-short','lofted-switch'].includes(id))return createNativeFundamentalMask(['pass','reception','aerial-control','carry']);
 if(['keeper-high-cross','keeper-high-intercept'].includes(id))return createNativeFundamentalMask(['cross','save','pass','clearance']);
 // A no-goalkeeper dribbling duel uses the common collective engine,
 // but may only perform the duel fundamentals, not unrestricted football.
 if(id==='carry-solo')return createNativeFundamentalMask(['carry']);
 if(collective&&id==='dribble-1v1')return createNativeDuelFundamentalMask(commonRestrictedDuel?duelTackleProfile:'mixed',{shot:shootingObjective&&!commonRestrictedDuel});
 // The crossing pair on the common policy: one cross, then the receiver
 // may control it in the air or on the ground and restart.
 if(collective&&id==='cross-pair')return createNativeFundamentalMask(['cross','reception','aerial-control','carry']);
 if(collective)return createNativeFundamentalMask();
 if(interceptionStart)return createNativeFundamentalMask(['pass','interception','carry','reception']);
 if(blockStart)return createNativeFundamentalMask(['shot','save','block']);
 // A receiver running onto the pass keeps running with the ball; the
 // standing exercise deliberately ends with the stopping touch.
 if(id==='pass-pair')return createNativeFundamentalMask(['pass','reception',...(movingReceiver?['carry']:[])]);
 if(id==='cross-pair')return createNativeFundamentalMask(['cross','reception']);
 if(id==='shot-solo')return createNativeFundamentalMask(['shot']);
 if(id==='dribble-1v1'){
  if(!directedDribble)return createNativeFundamentalMask(['carry']);
  return createNativeDuelFundamentalMask(duelTackleProfile);
 }
 if(keeperSingleShot)return createNativeFundamentalMask(['carry','shot','save']);
 return createNativeFundamentalMask();
}

export function nativeAerialSurfaceAllowed(mask,surface){
 if(surface==='head')return nativeFundamentalAllowed(mask,'header');
 if(surface==='chest')return nativeFundamentalAllowed(mask,'aerial-control');
 if(surface==='foot')return nativeFundamentalAllowed(mask,'aerial-control')||nativeFundamentalAllowed(mask,'volley');
 return false;
}

// A duel admits the shot only when its attacker has a shooting objective.
export function createNativeDuelFundamentalMask(profile='mixed',{shot=false}={}){
 const types={mixed:['standing-tackle','sliding-tackle','shoulder-challenge','interception'],standing:['standing-tackle'],sliding:['sliding-tackle'],shoulder:['shoulder-challenge'],interception:['interception']};
 if(!Object.hasOwn(types,profile))throw new TypeError('Known defensive profile required');
 const kinds=types[profile];
 return createNativeFundamentalMask(['carry','clearance',...(shot===true?['shot']:[]),...(kinds.some(k=>k.endsWith('-tackle'))?['tackle']:[]),...kinds]);
}
export function nativeDefensiveInterventionAllowed(mask,kind){
 if(kind==='standing-tackle'||kind==='sliding-tackle')return nativeFundamentalAllowed(mask,'tackle')&&nativeFundamentalAllowed(mask,kind);
 return ['shoulder-challenge','interception','block'].includes(kind)&&nativeFundamentalAllowed(mask,kind);
}
export function nativePhysicalActionAllowed(mask,choice){
 if(!choice||!nativeFundamentalAllowed(mask,choice.action))return false;
 if(choice.action==='tackle')return nativeDefensiveInterventionAllowed(mask,choice.defensiveTarget?.intervention??'standing-tackle');
 return true;
}

// An emitted aerial redirect uses shot/pass/clearance as its result kind,
// not the ground capability of that name. Permission does not prove contact.
export function nativeObservedActionAllowed(mask,action){
 if(!action)return false;
 if(action.nativeExclusiveHeadStart===true){
  return action.nativeExclusiveAerialControlStart!==true&&action.nativeVolley!==true&&
   ['shot','pass','clearance'].includes(action.action)&&nativeFundamentalAllowed(mask,'header')&&nativeFundamentalAllowed(mask,'header-'+action.action);
 }
 if(action.nativeVolley===true)return action.nativeExclusiveAerialControlStart===true&&action.action==='shot'&&action.surface==='foot'&&nativeFundamentalAllowed(mask,'volley');
 if(action.nativeExclusiveAerialControlStart===true)return action.action==='aerial-control'&&['chest','foot'].includes(action.surface)&&nativeFundamentalAllowed(mask,'aerial-control');
 if(action.action==='aerial-control'||action.action==='volley'||action.action==='header'||typeof action.action==='string'&&action.action.startsWith('header-'))return false;
 return nativePhysicalActionAllowed(mask,action);
}

// Generic bounded delivery exercise configuration; only the boundary
// translates a scenario into actor, recipient, profile and surface.
export function nativeLabAerialSequence({id,side}={},{collective=false}={}){
 // The cross keeps its original aim; the receiver may meet it with any
 // surface the mask permits, so the two are described separately.
 if(collective&&id==='cross-pair'){
  if(!['home','away'].includes(side))throw new TypeError('Known delivery team required');
  return Object.freeze({actorId:side+'-10',recipientId:side+'-9',team:side,kind:'cross',profile:null,surface:null,crossProfile:'landing'});
 }
 const surfaces={'header-pair':'head','chest-control':'chest','volley-solo':'foot','lofted-pass':'foot','lofted-short':'foot','lofted-switch':'foot','keeper-high-cross':'glove','keeper-high-intercept':'glove'};
 if(!Object.hasOwn(surfaces,id))return null;
 if(!['home','away'].includes(side))throw new TypeError('Known delivery team required');
 const profiles={'lofted-pass':'long','lofted-short':'short','lofted-switch':'switch'};
 return Object.freeze({actorId:side+'-10',recipientId:side+'-9',team:side,kind:profiles[id]?'pass':'cross',profile:profiles[id]??null,surface:surfaces[id],...(surfaces[id]==='glove'?{keeperId:(side==='home'?'away':'home')+'-1'}:{})});
}
export function nativeSequenceDeliveryAllowed(sequence,choice){
 if(sequence===null)return true;
 if(!choice||choice.playerId!==sequence.actorId||choice.team!==sequence.team||choice.action!==sequence.kind)return false;
 const target=choice.action==='cross'?choice.crossTarget:choice.passTarget;
 return target?.recipientId===sequence.recipientId&&(sequence.profile===null||target.deliveryProfile==='lofted'&&target.loftedProfile===sequence.profile);
}
export function nativeSequenceAerialAllowed(sequence,delivery,contact,tick){
 if(sequence===null)return true;
 return !!delivery&&delivery.actualPhysicsImpulseApplied===true&&delivery.kind===sequence.kind&&delivery.actorId===sequence.actorId&&
  delivery.recipientId===sequence.recipientId&&delivery.team===sequence.team&&
  (sequence.profile===null||delivery.profile===sequence.profile)&&
  Number.isSafeInteger(tick)&&Number.isSafeInteger(delivery.tick)&&tick>delivery.tick&&tick-delivery.tick<=180&&
  delivery.airborne===true&&contact?.actorId===sequence.recipientId&&contact.team===sequence.team&&
  (sequence.surface===null?['chest','foot'].includes(contact.surface):contact.surface===sequence.surface)&&contact.contactStarted===true&&contact.actualNativeSolverContact===true&&
  contact.sameOriginalRapierWorld===true&&contact.incomingVelocity?.z<0;
}
export function nativeSequenceGroundMask(mask,sequence,actorId,deliveryApplied){
 if(sequence===null)return mask;
 if(deliveryApplied)return nativeFollowOnCarryMask(mask,sequence,actorId);
 return actorId===sequence.actorId?createNativeFundamentalMask(mask.filter(k=>k===sequence.kind)):createNativeFundamentalMask([]);
}
// Once an exercise's single delivery has really happened, only its
// addressed recipient may act on the ground, and only by carrying where
// the mask already permits it. A second delivery stays impossible.
export function nativeFollowOnCarryMask(mask,delivery,actorId){
 return createNativeFundamentalMask(delivery?.recipientId!=null&&actorId===delivery.recipientId?mask.filter(k=>k==='carry'):[]);
}
export function nativeFollowOnCarryAllowed(mask,delivery,choice){
 return choice?.action==='carry'&&nativeFollowOnCarryMask(mask,delivery,choice.playerId).includes('carry');
}

// A keeper exercise consumes a witnessed delivery, not the LAB's identity.
export function nativeKeeperSequenceDeliveryAllowed(sequence,action,tick){
 return sequence?.surface==='glove'&&Number.isSafeInteger(tick)&&tick>=2&&action?.tick===tick-1&&
  action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true&&nativeSequenceDeliveryAllowed(sequence,action);
}
export function nativeKeeperSequenceClaimAllowed(sequence,keeperId,delivery,tick,{conflict=false}={}){
 if(sequence===null)return true;
 return sequence.surface==='glove'&&keeperId===sequence.keeperId&&!!delivery&&delivery.airborne===true&&
  Number.isSafeInteger(tick)&&Number.isSafeInteger(delivery.tick)&&tick>delivery.tick&&tick-delivery.tick<=180&&conflict===false;
}
export function nativeKeeperSequenceInterrupted(sequence,shoeStarts,shoeActive,bodyActive){
 if(sequence===null)return false;
 // A still-active launch shoe is not another START. Any later START
 // or another actor's active shoe/body contact interrupts the delivery.
 return shoeStarts.length>0||shoeActive.some(id=>id!==sequence.actorId)||bodyActive.length>0;
}

// One capability-to-surface mapping used for physical allocation and movement.
export const NATIVE_AERIAL_APPROACH_HEIGHTS=Object.freeze({head:1.95,chest:1.35,foot:0.85});
export function nativePermittedAerialSurfaces(mask,restriction='all',enabled=true){
 if(!['all','head','chest','foot'].includes(restriction)||typeof enabled!=='boolean')throw new TypeError('Known aerial surface configuration required');
 return Object.freeze(Object.keys(NATIVE_AERIAL_APPROACH_HEIGHTS).filter(surface=>enabled&&(restriction==='all'||surface===restriction)&&nativeAerialSurfaceAllowed(mask,surface)));
}

// Native movement consumes capabilities and explicit surface restrictions,
// never a scenario identifier. No new permission or physical authority.
export function resolveNativeMovementPolicy({defensiveMask,collective=false,aerialRestriction='all',crossSurface=null}={}){
 return Object.freeze({defensiveMask,aerialSurfaces:nativePermittedAerialSurfaces(defensiveMask,aerialRestriction,collective),crossSurface});
}

 // A cross profile expresses its intended receiving height; it does not
 // change the physics or guarantee the receiver's subsequent contact.
export const NATIVE_CROSS_PROFILES=Object.freeze(['landing','head','chest','foot']);
export function selectNativeCrossProfile(mask,requiredSurface=null){
 if(requiredSurface==='glove')return 'head';
 if(requiredSurface!==null){
  if(!NATIVE_CROSS_PROFILES.includes(requiredSurface)||requiredSurface!=='landing'&&!nativeAerialSurfaceAllowed(mask,requiredSurface))return null;
  return requiredSurface;
 }
 return nativePermittedAerialSurfaces(mask)[0]??'landing';
}
export function nativeCrossTargetHeight(profile,originZ){
 if(!NATIVE_CROSS_PROFILES.includes(profile)||!Number.isFinite(originZ))throw new TypeError('Known cross profile and finite origin required');
 return profile==='landing'?originZ:NATIVE_AERIAL_APPROACH_HEIGHTS[profile];
}

// A pending delivery can survive the launch shoe's continued contact,
// never a new intervening contact or an unbounded time window.
export function nativePendingDeliveryValid(delivery,tick,{shoeStarts=[],shoeActive=[],conflict=false}={}){
 if(!delivery||!Number.isSafeInteger(tick)||!Number.isSafeInteger(delivery.tick)||
    tick<=delivery.tick||tick-delivery.tick>180||conflict)return false;
 // A new shoe START consumes the delivery in the receiving branch below.
 // Without a START, only the original launch actor may remain in contact.
 return shoeStarts.length>0||shoeActive.every(id=>id===delivery.actorId);
}

// Update an existing real delivery from pre-solver flight evidence before
// evaluating a receiving START. A receiving impact can itself reverse vz;
// it must not manufacture or erase the incoming descending flight.
export function nativeDeliveryFlight(delivery,ball,ballRadiusM){
 if(!delivery||![ball?.position?.z,ball?.velocity?.z,ballRadiusM].every(Number.isFinite)||ballRadiusM<=0)return delivery;
 const airborne=delivery.airborne===true||ball.position.z-ballRadiusM>0.20;
 return {...delivery,airborne,descending:delivery.descending===true||airborne&&ball.velocity.z<0};
}
export function nativeDeliveryGroundReceptionEligible(delivery){
 return !!delivery&&delivery.actualPhysicsImpulseApplied===true&&
  (delivery.kind==='pass'&&!delivery.lofted||delivery.airborne===true&&delivery.descending===true);
}

// A hand release is a distinct physical source, not a ground shoe action.
// A previous confirmed hold and an authorized recipient/kind are mandatory.
export function nativeKeeperDistributionAllowed(mask,d,{tick,priorHold,players=[],activeIds=[]}={}){
 if(!d||!Number.isSafeInteger(tick)||d.tick!==tick||!nativeFundamentalAllowed(mask,'save')||
    !['pass','clearance'].includes(d.kind)||!nativeFundamentalAllowed(mask,d.kind)||
    d.appliedByRapier!==true||d.actualPhysicsImpulseApplied!==true||d.nativeGripReleased!==true||
    !Number.isSafeInteger(d.confirmedGripTick)||d.confirmedGripTick<1||d.confirmedGripTick>=tick||
    priorHold?.keeperId!==d.keeperId||priorHold.confirmedTick!==d.confirmedGripTick||
    !activeIds.includes(d.keeperId)||!players.some(p=>p.id===d.keeperId&&p.team===d.team&&p.role==='goalkeeper'))return false;
 return d.kind==='clearance'?d.recipientId===null:activeIds.includes(d.recipientId)&&d.recipientId!==d.keeperId&&
    players.some(p=>p.id===d.recipientId&&p.team===d.team&&p.role!=='goalkeeper');
}

// Internal modern route provenance, not a LAB or UI-selectable setting.
export const CANONICAL_BEHAVIOR_PROFILE=Object.freeze({version:'canonical-native-behavior-v1'});

// UME-05E: an experiment may restrict an existing decision, never create
// one. The restriction is generic actor/action/recipient/trajectory data;
// it neither knows a fixture ID nor grants native contact authority.
export function createNativeActionRestriction({action,actorId,recipientId=null,vertical='any',maxActions=1}={}){
 if(!['pass','cross','shot'].includes(action)||
    typeof actorId!=='string'||!actorId||
    !(recipientId===null||typeof recipientId==='string'&&recipientId&&recipientId!==actorId)||
    (action==='shot'?recipientId!==null:recipientId===null)||
    !['any','ground','lofted'].includes(vertical)||maxActions!==1)
  throw new TypeError('Bounded single native action restriction required');
 return Object.freeze({action,actorId,recipientId,vertical,maxActions});
}
export function evaluateNativeActionRestriction(restriction,choice,appliedActions){
 if(restriction===null)return true;
 if(!Number.isSafeInteger(appliedActions)||appliedActions<0||appliedActions>=restriction.maxActions||
    !choice||choice.action!==restriction.action||choice.playerId!==restriction.actorId)return false;
 if(restriction.recipientId!==null){
  const target=choice.action==='pass'?choice.passTarget:choice.crossTarget;
  if(target?.recipientId!==restriction.recipientId)return false;
 }
 if(restriction.vertical==='ground'&&choice.impulseNs?.z!==0)return false;
 if(restriction.vertical==='lofted'&&!(choice.impulseNs?.z>0))return false;
 return true;
}


// A terminal-action budget closes only the addressed actor's subsequent
// proposals, after a witnessed physical action. Passive contacts and
// other participants remain untouched. No fixture or clock enters it.
export function createNativeTerminalActionBudget({actorId,terminalAction='shot'}={}){
 if(typeof actorId!=='string'||!actorId||!NATIVE_FUNDAMENTALS.includes(terminalAction))
  throw new TypeError('Known native terminal action and actor required');
 let recordedTick=null;
 return Object.freeze({
  permitsActor:id=>id!==actorId||recordedTick===null,
  observe(action,tick){
   if(!Number.isSafeInteger(tick)||tick<1)throw new TypeError('Current native action tick required');
   if(action?.tick===tick&&action.playerId===actorId&&action.action===terminalAction&&
      action.appliedByRapier===true&&action.actualPhysicsImpulseApplied===true){
    if(recordedTick!==null)throw new Error('Native terminal action budget exhausted');
    recordedTick=tick;
   }
  },
  snapshot:()=>Object.freeze({actorId,terminalAction,recordedTick})
 });
}


// Bounded intent addresses real participants, not fixture or variant
// identifiers. It may restrict an existing live proposal, never authorize
// a contact or remove opponents from geometry.
export function createNativeContestRequest({kind,actorId,defenderId,recipientId=null,keeperId=null,phase='ready'}={}){
 const ids=[actorId,defenderId,...(recipientId===null?[]:[recipientId]),...(keeperId===null?[]:[keeperId])];
 if(!['shot','pass'].includes(kind)||ids.some(id=>typeof id!=='string'||!id)||
    new Set(ids).size!==ids.length||
    (kind==='shot'?(keeperId===null||recipientId!==null||!['ready','flight'].includes(phase)):
     (recipientId===null||keeperId!==null||!['ready','flight','intercepted','collected','received'].includes(phase))))
  throw new TypeError('Bounded native contested delivery intent required');
 return Object.freeze({kind,actorId,defenderId,recipientId,keeperId,phase});
}
export function createNativeCarryRequest({actorId,opponentId=null,directed=false}={}){
 if(typeof actorId!=='string'||!actorId||typeof directed!=='boolean'||
    (opponentId!==null&&(typeof opponentId!=='string'||!opponentId||opponentId===actorId))||
    directed&&opponentId===null)
  throw new TypeError('Bounded native Carry participants required');
 return Object.freeze({actorId,opponentId,directed});
}
