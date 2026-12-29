// SE-03A: one validated modern scenario boundary, not a new physics engine.
// UNI-03: one admitted modern route; raw adapters remain explicit compatibility inputs.
import {resolveFormations} from './team-shape.mjs';
import {createControlledActionLab,resolveInlineActionLabOptions} from './action-labs.mjs';
import {CANONICAL_PHYSICS_PROFILE} from './core.mjs';
import {createExclusiveModernSession,assertFreshModernAdmission} from './canonical-runtime.mjs';
import {CANONICAL_BEHAVIOR_PROFILE} from './native-fundamental-mask.mjs';
import {createNativeFullFieldSession} from './full-field-session.mjs';
import {CARRY_MOVEMENT_LABS} from './lab-exercise-policy.mjs';
import {createControlledMovementLab} from './movement-labs.mjs';
import {RUNNING_LAB_SCENARIOS} from './running-capacity.mjs';
import {SOLO_CARRY_PHASES} from './solo-carry-phases.mjs';
import {LAB_SHOT_PROFILES,LAB_SHOT_LABELS} from './lab-shot-calibration.mjs';
import {uniformSoloCarryAttributes} from './solo-carry-attribute-calibration.mjs';
import {SMALL_SIDED_VARIANT_COUNT} from './small-sided-lab-scenarios.mjs';
import {drawOpeningTeam,matchClockPolicy} from './match-clock-policy.mjs';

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
// Read-only identity check for the shared admission owner; copies cannot
// obtain a token, and the token is never returned to a caller.
export function isValidatedModernScenario(descriptor){return validated.has(descriptor);}

// Metadata stays outside the descriptor. fixtureId is the transitional
// initial-state lookup; later slices must remove its mechanics dependence.
export function describeModernScenario(selection,input={}){
 if(!input||Object.getPrototypeOf(input)!==Object.prototype||
    Reflect.ownKeys(input).some(k=>!['side','variantIndex','carryRating','matchHalfTicks','formations'].includes(k)||
     !Object.hasOwn(Object.getOwnPropertyDescriptor(input,k),'value')||
     !Object.prototype.propertyIsEnumerable.call(input,k)))
  throw new TypeError('Unknown modern scenario input');
 // matchHalfTicks asks for a real match (draw, kick-off, two halves, added
 // time); without it the full field stays a staged open-play situation.
 const {side='home',variantIndex=0,carryRating=null,matchHalfTicks=null,formations=null}=input;
 if(!['home','away'].includes(side)||!Number.isSafeInteger(variantIndex)||
    variantIndex<0||variantIndex>=SMALL_SIDED_VARIANT_COUNT)
  throw new RangeError('Invalid modern side or variant');
 const fullField=selection==='full-field-native';
 if(!fullField&&!visible.has(selection))throw new RangeError('Unknown modern scenario selection');
 if(matchHalfTicks!==null){
  if(!fullField)throw new RangeError('A match requires the full field');
  matchClockPolicy(matchHalfTicks);
 }
 // Each team's formation; without it both teams line up in the default one.
 if(formations!==null&&!fullField)throw new RangeError('Formations require the full field');
 const teamFormations=formations===null?null:resolveFormations(formations);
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
  ...(matchHalfTicks===null?{}:{matchHalfTicks}),
  ...(teamFormations===null?{}:{formations:teamFormations}),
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

// A validated modern descriptor admits exactly one original runtime.
// Compatibility adapters cannot replace the admitted session or supply
// a legacy profile. No physical overrides are accepted at this boundary.
export function createCanonicalScenarioSession(RAPIER,descriptor){
 if(!validated.has(descriptor))throw new TypeError('Validated modern scenario descriptor required');
 return createExclusiveModernSession(RAPIER,descriptor);
}

// Internal fixed construction dispatch. Direct calls without the exact
// live admission are rejected before creating a native world.
export function constructAdmittedModernAdapter(RAPIER,descriptor,modernAdmission){
 assertFreshModernAdmission(modernAdmission,descriptor);
 const {kind,fixtureId,side,variantIndex,intent,attributes}=descriptor;
 if(kind==='movement')return createControlledMovementLab(RAPIER,fixtureId,{side,canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,modernAdmission});
 const matchHalfTicks=descriptor.matchHalfTicks??null;
 if(kind==='full-field')return createNativeFullFieldSession(RAPIER,{side,variantIndex,
  ...(descriptor.formations?{teamFormations:descriptor.formations}:{}),
  ...(matchHalfTicks===null?{}:{researchHalfTicks:matchHalfTicks,nativeOpeningRequired:true,
   openingTeam:drawOpeningTeam(fixtureId+'|'+side+'|'+variantIndex),diagnosticPeriodAuthorityPolicy:matchClockPolicy(matchHalfTicks)}),
  canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE,modernAdmission});
 return createControlledActionLab(RAPIER,fixtureId,{
  modernAdmission,
  canonicalPhysicalProfile:CANONICAL_PHYSICS_PROFILE,canonicalBehaviorProfile:CANONICAL_BEHAVIOR_PROFILE,
  shotSide:side,variantIndex,shotProfile:intent.shotProfile??'power',
  firstTimeShot:intent.firstTime,movingGroundReceiver:intent.movingReceiver,
  ...resolveInlineActionLabOptions(fixtureId,{duelTackleProfile:intent.defensiveProfile}),
  carryRunwayStart:fixtureId==='carry-solo',
  bodyRelativeCarryStance:intent.carryMovement!==null,
  soloCarryLockedPhase:intent.carryPhase,soloCarryPlayerAttributes:attributes
 });
}

// A non-UI modern consumer (including private 11v11) must use exactly the
// same descriptor admission, not raw diagnostic constructor options.
export function createModernSessionFromSelection(RAPIER,selection,input={}){
 return createCanonicalScenarioSession(RAPIER,describeModernScenario(selection,input));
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
