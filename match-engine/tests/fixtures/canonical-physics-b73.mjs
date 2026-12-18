// Frozen B.73 test-only descriptor dispatch, original construction inputs.
// Baseline 113f852f6759c96e0c4c5f5572e2a48b8bb80a74. Never imported by match-engine/src.
import {createControlledActionLab,resolveInlineActionLabOptions} from '../../src/action-labs.mjs';
import {createNativeFullFieldSession} from '../../src/full-field-session.mjs';
import {createControlledMovementLab} from '../../src/movement-labs.mjs';
export function createB73ScenarioSession(RAPIER,descriptor){
 if(!Object.isFrozen(descriptor)||!Object.isFrozen(descriptor.intent))throw new TypeError('Frozen historical descriptor required');
 const {kind,fixtureId,side,variantIndex,intent,attributes}=descriptor;
 if(kind==='movement')return createControlledMovementLab(RAPIER,fixtureId,{side});
 if(kind==='full-field')return createNativeFullFieldSession(RAPIER,{side,variantIndex});
 return createControlledActionLab(RAPIER,fixtureId,{
  shotSide:side,variantIndex,shotProfile:intent.shotProfile??'power',
  firstTimeShot:intent.firstTime,movingGroundReceiver:intent.movingReceiver,
  ...resolveInlineActionLabOptions(fixtureId,{archiveMode:false,duelTackleProfile:intent.defensiveProfile}),
  carryRunwayStart:fixtureId==='carry-solo',
  bodyRelativeCarryStance:intent.carryMovement!==null,
  nativeSoleBrakeTrial:intent.carryMovement==='brake',
  soloCarryLockedPhase:intent.carryPhase,soloCarryPlayerAttributes:attributes
 });
}

