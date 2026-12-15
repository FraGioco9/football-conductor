// SE-03A: one validated modern scenario boundary, not a new physics engine.
// Existing adapters are transitional until SE-03B/D and SE-04.
import {createControlledActionLab,resolveInlineActionLabOptions} from './action-labs.mjs';
import {CANONICAL_PHYSICS_PROFILE} from './core.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from './native-fundamental-mask.mjs';
import {createNativeFullFieldSession} from './full-field-session.mjs';
import {CARRY_MOVEMENT_LABS} from './lab-exercise-policy.mjs';
import {createControlledMovementLab} from './movement-labs.mjs';
import {RUNNING_LAB_SCENARIOS} from './running-capacity.mjs';
import {SOLO_CARRY_PHASES} from './solo-carry-phases.mjs';
import {LAB_SHOT_PROFILES,LAB_SHOT_LABELS} from './lab-shot-calibration.mjs';
import {uniformSoloCarryAttributes} from './solo-carry-attribute-calibration.mjs';
import {SMALL_SIDED_VARIANT_COUNT} from './small-sided-lab-scenarios.mjs';

export const SCENARIO_DESCRIPTOR_VERSION='se-03a-scenario-v1';
const freezeGroups=groups=>Object.freeze(groups.map(([name,entries])=>
 Object.freeze([name,Object.freeze(entries.map(entry=>Object.freeze(entry)))])));
export const MODERN_LAB_GROUPS=freezeGroups([
 ['Movement',RUNNING_LAB_SCENARIOS.map(s=>['movement:'+s.id,'Movement · '+s.title])],
 ['Carry phases',[
  ['action:carry-solo:control','Carry · Control'],
  ['action:carry-solo:moderate','Carry · Moderate'],
  ['action:carry-solo:sprint','Carry · Sprint'],
  ...CARRY_MOVEMENT_LABS.map(s=>['action:carry-solo:'+s.id,'Carry · '+s.title])
 ]],
 ['Passing',[
  ['action:pass-pair','Pass · Ground'],
  ['action:pass-pair:moving','Pass · Ground (moving)'],
  ['action:cross-pair','Cross · Lofted'],
  ['action:lofted-short','Pass · Lofted short'],
  ['action:lofted-pass','Pass · Lofted long'],
  ['action:lofted-switch','Pass · Switch of play'],
  ['action:chest-control','Control · Chest'],
  ['action:aerial-foot-control','Control · Aerial foot']
 ]],
 ['Shooting',[
  ...LAB_SHOT_PROFILES.map(p=>[p==='power'?'action:shot-solo':'action:shot-solo:'+p,'Shot · '+LAB_SHOT_LABELS[p]]),
  ...LAB_SHOT_PROFILES.map(p=>['action:shot-solo:'+p+':first-time','First-time · '+LAB_SHOT_LABELS[p]]),
  ['action:header-pair','Header · Aerial'],['action:volley-solo','Shot · Volley']
 ]],
 ['Goalkeeping',[
  ['action:keeper-1v1','1v1 · goalkeeper'],
  ['action:keeper-high-cross','Goalkeeper · High cross'],
  ['action:keeper-high-intercept','Goalkeeper · High interception']
 ]],
 ['Dribbling & defending',[
  ['action:dribble-1v1','1v1 · autonomous duel'],
  ['action:dribble-1v1:standing','Standing tackle'],
  ['action:dribble-1v1:sliding','Sliding tackle'],
  ['action:dribble-1v1:shoulder','Shoulder challenge'],
  ['action:aerial-duel','Aerial duel · 1v1'],
  ['action:pass-pair:interception','Interception'],
  ['action:defender-1v1:block','Block']
 ]],
 ['Collective situations',[
  ['action:defender-1v1','1v1 + goalkeeper · autonomous play'],
  ['action:overload-2v1','2v1 · autonomous play'],
  ['action:duel-2v2','2v2 · autonomous play'],
  ['action:duel-3v3','3v3 · autonomous play']
 ]]
]);
export const MODERN_LAB_SELECTIONS=Object.freeze(MODERN_LAB_GROUPS.flatMap(([,entries])=>entries.map(([key])=>key)));
const visible=new Set(MODERN_LAB_SELECTIONS);
if(visible.size!==MODERN_LAB_SELECTIONS.length)throw new Error('Duplicate modern scenario');
const validated=new WeakSet();

// Metadata stays outside the descriptor. fixtureId is the transitional
// initial-state lookup; later slices must remove its mechanics dependence.
export function describeModernScenario(selection,input={}){
 if(!input||Object.getPrototypeOf(input)!==Object.prototype||
    Reflect.ownKeys(input).some(k=>!['side','variantIndex','carryRating'].includes(k)))
  throw new TypeError('Unknown modern scenario input');
 const {side='home',variantIndex=0,carryRating=null}=input;
 if(!['home','away'].includes(side)||!Number.isSafeInteger(variantIndex)||
    variantIndex<0||variantIndex>=SMALL_SIDED_VARIANT_COUNT)
  throw new RangeError('Invalid modern side or variant');
 const fullField=selection==='full-field-native';
 if(!fullField&&!visible.has(selection))throw new RangeError('Unknown modern scenario selection');
 const [kind,fixtureId,profile=null,shotMode=null]=fullField?
  ['full-field','full-field-native']:selection.split(':');
 if(kind==='movement'&&variantIndex!==0)throw new RangeError('Ball-free movement has no variant');
 const carryPhase=fixtureId==='carry-solo'&&SOLO_CARRY_PHASES.includes(profile)?profile:null;
 if(carryRating!==null&&carryPhase===null)throw new RangeError('Carry rating requires a locked Carry phase');
 const carryMovement=fixtureId==='carry-solo'&&CARRY_MOVEMENT_LABS.some(s=>s.id===profile)?profile:null;
 const defensiveProfile=fixtureId==='defender-1v1'&&profile==='block'?'block':
  fixtureId==='pass-pair'&&profile==='interception'?'interception':
  fixtureId==='dribble-1v1'?(profile??'mixed'):'mixed';
 const descriptor=Object.freeze({
  schema:SCENARIO_DESCRIPTOR_VERSION,kind,fixtureId,side,variantIndex,
  intent:Object.freeze({
   carryPhase,carryMovement,
   shotProfile:fixtureId==='shot-solo'?(profile??'power'):null,
   firstTime:shotMode==='first-time',
   movingReceiver:fixtureId==='pass-pair'&&profile==='moving',
   defensiveProfile
  }),
  attributes:carryPhase===null?null:uniformSoloCarryAttributes(carryRating??50)
 });
 validated.add(descriptor);
 return descriptor;
}

// Single modern construction boundary, explicitly delegating to current
// adapters. Direct research/archive APIs remain intact. No physical
// overrides accepted here. Shared live step extraction is SE-03B.
export function createCanonicalScenarioSession(RAPIER,descriptor){
 if(!validated.has(descriptor))throw new TypeError('Validated modern scenario descriptor required');
 const {kind,fixtureId,side,variantIndex,intent,attributes}=descriptor;
 if(kind==='movement')return createControlledMovementLab(RAPIER,fixtureId,{side,canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE});
 if(kind==='full-field')return createNativeFullFieldSession(RAPIER,{side,variantIndex,canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE});
 return createControlledActionLab(RAPIER,fixtureId,{
  canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE,
  shotSide:side,variantIndex,shotProfile:intent.shotProfile??'power',
  firstTimeShot:intent.firstTime,movingGroundReceiver:intent.movingReceiver,
  ...resolveInlineActionLabOptions(fixtureId,{archiveMode:false,duelTackleProfile:intent.defensiveProfile}),
  carryRunwayStart:fixtureId==='carry-solo',
  bodyRelativeCarryStance:intent.carryMovement!==null,
  nativeSoleBrakeTrial:intent.carryMovement==='brake',
  soloCarryLockedPhase:intent.carryPhase,soloCarryPlayerAttributes:attributes
 });
}

// UI projection only. Parsing the modern selection belongs to the validated
// descriptor, not to a second copy of profile rules in the DOM adapter.
export function describeModernInlineScene(selection){
 const d=describeModernScenario(selection);
 if(d.kind==='full-field')throw new RangeError('Full-field is not an inline LAB');
 return Object.freeze({kind:d.kind,id:d.fixtureId,soloCarryLockedPhase:d.intent.carryPhase,
  carryMovementLab:d.intent.carryMovement,shotProfile:d.intent.shotProfile,
  firstTimeShot:d.intent.firstTime,duelTackleProfile:d.intent.defensiveProfile,
  movingGroundReceiver:d.intent.movingReceiver,selection});
}
