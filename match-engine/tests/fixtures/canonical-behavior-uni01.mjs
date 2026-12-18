// UNI-01 certified dispatch, test-only witness. No production import.
import {createControlledActionLab,resolveInlineActionLabOptions} from '../../src/action-labs.mjs';
import {createNativeFullFieldSession} from '../../src/full-field-session.mjs';
import {createControlledMovementLab} from '../../src/movement-labs.mjs';
import {CANONICAL_PHYSICS_PROFILE} from '../../src/core.mjs';

export function createUNI01ScenarioSession(RAPIER,descriptor){
 if(!Object.isFrozen(descriptor)||!Object.isFrozen(descriptor.intent))throw new TypeError('Validated modern scenario descriptor required');
 const {kind,fixtureId,side,variantIndex,intent,attributes}=descriptor;
 if(kind==='movement')return createControlledMovementLab(RAPIER,fixtureId,{side,canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE});
 if(kind==='full-field')return createNativeFullFieldSession(RAPIER,{side,variantIndex,canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE});
 return createControlledActionLab(RAPIER,fixtureId,{
  canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,
  shotSide:side,variantIndex,shotProfile:intent.shotProfile??'power',
  firstTimeShot:intent.firstTime,movingGroundReceiver:intent.movingReceiver,
  ...resolveInlineActionLabOptions(fixtureId,{archiveMode:false,duelTackleProfile:intent.defensiveProfile}),
  carryRunwayStart:fixtureId==='carry-solo',
  bodyRelativeCarryStance:intent.carryMovement!==null,
  nativeSoleBrakeTrial:intent.carryMovement==='brake',
  soloCarryLockedPhase:intent.carryPhase,soloCarryPlayerAttributes:attributes
 });
}

